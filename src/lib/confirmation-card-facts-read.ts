import type { db as Db } from './db';
import type { Prisma } from '@prisma/client';
import { CONFIRMATION_STATUS_AR, CUSTOMER_CALLBACK_RESULT, NO_ANSWER_RESULTS } from './confirmation-workflow';
import { TWIN_ACTION, twinsFromMetadata } from './recent-twin-order';
import type { WinbackDeskFacts } from './type-badge';
import {
  callbackFacts,
  deferredFacts,
  lostOrderFacts,
  noAnswerFacts,
  withDuplicate,
  type AttemptFact,
  type CardFacts,
} from './confirmation-card-facts';

/**
 * THE ROWS BEHIND A CARD'S CASE LINES — three reads for the whole desk, never one per card (card v2, Part 4).
 *
 *   · the contact lines of the held orders («nobody reached», a sent WhatsApp, the customer's own call) — who, when, what came of it;
 *   · the line that put each postponed order off — who, when, the note;
 *   · the «مكرر؟» flag the order door wrote (`flagRecentTwins`) and the state of the twin it names (only when a flag exists).
 *
 * Names are an agent's and an order's number — no customer name, phone or address is read here. A failed read costs the lines, never the desk (the route catches it).
 */

type Client = typeof Db | Prisma.TransactionClient;

export interface HeldFactRow {
  id: string;
  confirmationStatus: string;
  postponedUntil: Date | null;
  postponePreferredTime: string | null;
  postponeCount: number;
  noAnswerCount: number;
  claimedAt: Date | null;
}

/** How many contact lines per card the read keeps: the newest few are all a card can say. */
const LINES_PER_CARD = 12;

export async function readCardFacts(
  client: Client,
  scope: { companyId: string },
  rows: readonly HeldFactRow[],
  ctx: { now: Date; timeZone: string; winbacks: ReadonlyMap<string, WinbackDeskFacts>; closesOnNext: ReadonlyMap<string, boolean> },
): Promise<Map<string, CardFacts>> {
  const out = new Map<string, CardFacts>();
  if (rows.length === 0) return out;
  const ids = rows.map((r) => r.id);
  const postponed = rows.filter((r) => r.confirmationStatus === 'POSTPONED').map((r) => r.id);

  const [attemptRows, postponeRows, flagRows] = await Promise.all([
    client.orderContactAttempt.findMany({
      where: { companyId: scope.companyId, orderId: { in: ids }, result: { in: [...NO_ANSWER_RESULTS, 'MESSAGE_SENT', CUSTOMER_CALLBACK_RESULT] } },
      orderBy: { createdAt: 'desc' },
      take: ids.length * LINES_PER_CARD,
      select: { orderId: true, result: true, contactMethod: true, createdAt: true, employee: { select: { name: true } } },
    }),
    postponed.length
      ? client.orderStatusLog.findMany({
          where: { companyId: scope.companyId, orderId: { in: postponed }, statusType: 'CONFIRMATION', newValue: 'POSTPONED' },
          orderBy: { createdAt: 'desc' },
          take: postponed.length * 3,
          select: { orderId: true, createdAt: true, note: true, changer: { select: { name: true } } },
        })
      : Promise.resolve([]),
    client.orderActivity.findMany({
      where: { companyId: scope.companyId, orderId: { in: ids }, action: TWIN_ACTION },
      orderBy: { createdAt: 'desc' },
      take: ids.length * 2,
      select: { orderId: true, metadata: true },
    }),
  ]);

  const attemptsOf = new Map<string, AttemptFact[]>();
  for (const a of attemptRows ?? []) {
    const list = attemptsOf.get(a.orderId) ?? [];
    list.push({ agent: a.employee?.name ?? null, at: new Date(a.createdAt), result: a.result, method: a.contactMethod });
    attemptsOf.set(a.orderId, list);
  }
  const postponedBy = new Map<string, { agent: string | null; at: Date; note: string | null }>();
  for (const p of postponeRows ?? []) {
    if (!postponedBy.has(p.orderId)) postponedBy.set(p.orderId, { agent: p.changer?.name ?? null, at: new Date(p.createdAt), note: p.note });
  }

  // The newest flag per order, and the state of the twin it names (one read, only when a flag exists).
  const twinOf = new Map<string, { id: string; orderNumber: string }>();
  for (const f of flagRows ?? []) {
    if (twinOf.has(f.orderId)) continue;
    const t = twinsFromMetadata(f.metadata)[0];
    if (t) twinOf.set(f.orderId, t);
  }
  const twinState = new Map<string, string>();
  if (twinOf.size) {
    const states = await client.order.findMany({
      where: { companyId: scope.companyId, id: { in: [...new Set([...twinOf.values()].map((t) => t.id))] } },
      select: { id: true, confirmationStatus: true, shippingStatus: true },
    });
    for (const s of states ?? []) {
      const dead = ['REJECTED', 'CANCELLED', 'FAILED'].includes(s.confirmationStatus) || ['RETURNED', 'CANCELLED'].includes(s.shippingStatus ?? '');
      if (!dead) twinState.set(s.id, CONFIRMATION_STATUS_AR[s.confirmationStatus as keyof typeof CONFIRMATION_STATUS_AR] ?? s.confirmationStatus);
    }
  }

  for (const r of rows) {
    const attempts = attemptsOf.get(r.id) ?? [];
    const callback = r.claimedAt
      ? attempts.find((a) => a.result === CUSTOMER_CALLBACK_RESULT && a.at.getTime() >= r.claimedAt!.getTime())
      : undefined;
    const winback = ctx.winbacks.get(r.id)?.card ?? null;
    let facts: CardFacts;
    if (callback) {
      // What it was before he rang: a retry that nobody reached, or an order nobody had rung yet. The agent is the one who rang last.
      const lastRung = attempts.filter((a) => a.result !== CUSTOMER_CALLBACK_RESULT && a.result in { NO_ANSWER: 1, BUSY: 1, UNREACHABLE: 1 })[0];
      facts = callbackFacts({ caseWord: r.noAnswerCount > 0 ? 'لا رد' : 'جديد', agent: lastRung?.agent ?? null });
    } else if (winback?.old) {
      const o = winback.old;
      facts = lostOrderFacts(
        {
          number: o.number,
          lostAt: o.lostAt ? new Date(o.lostAt) : null,
          reasonAr: o.reasonAr,
          lostBy: o.lostBy ?? null,
          returned: o.returned === true,
          courier: o.courier ?? null,
          courierSaid: o.courierSaid ?? null,
          backOnShelf: o.backOnShelf === true,
        },
        ctx,
      );
    } else if (r.confirmationStatus === 'POSTPONED') {
      facts = deferredFacts({ postponedUntil: r.postponedUntil, preferredTime: r.postponePreferredTime, postponeCount: r.postponeCount }, postponedBy.get(r.id) ?? null, ctx);
    } else if (r.noAnswerCount > 0 || r.confirmationStatus === 'NO_ANSWER') {
      facts = noAnswerFacts(attempts, { now: ctx.now, timeZone: ctx.timeZone, lastAttempt: ctx.closesOnNext.get(r.id) === true });
    } else {
      facts = { lines: [] };
    }
    const twin = twinOf.get(r.id);
    const twinStatus = twin ? twinState.get(twin.id) : undefined;
    facts = withDuplicate(facts, twin && twinStatus ? { id: twin.id, orderNumber: twin.orderNumber, statusAr: twinStatus } : null);
    if (facts.lines.length || facts.lastAttempt || facts.duplicate || facts.callback) out.set(r.id, facts);
  }
  return out;
}
