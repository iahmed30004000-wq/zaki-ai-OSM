import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { roundMinor } from './money';
import { readCourierWord, type CourierOutcome } from './couriers/words';
import { isAutomated } from './couriers';
import { isEmptyRule, type StatementRule } from './statement-rules';
import { statementRuleFor } from './statement-rules';
import { ruleSays } from './statement-rules-apply';
import { lineCarriesNoMoney } from './settlement-gates';
import { isManualDraftHash } from './manual-statement-rules';
import { REFUND_STATES } from './finance-workflow';
import { NOT_MENTIONED_ACTIVITY } from './not-mentioned';
import { EXCLUDED_RESULT } from './statement-open-lines';
import type { DifferencesSettings } from './differences-box-settings';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «الفروقات» — ONE BOX WITH EVERYTHING AFTER THE MATCHING THAT NEEDS A PERSON (item د of «تصليح المطابقة والحالات»).
 *
 * «صندوق واحد اسمه «الفروقات»: كل اللي بدّه شخص، مرتّب بالمبلغ، وكل نوع إله زر واحد.» It READS ONLY. Every button it draws is a door
 * that exists already (the statement line's own card, «أقرّ») or one of the three small doors of `differences-act.ts`; nothing here
 * writes, moves an order or a wallet, and the decision is the courier's code on the statement line — never a courier agent's note.
 *
 * Two sources:
 *   · the lines of the store's OPEN statements (matching not closed) still MISMATCHED with no answer — read from the rows the matching
 *     wrote, the courier's word through the one phrase table (`couriers/words`), the «أقرّ» tier through the courier's rule;
 *   · three facts about orders, each behind the owner's own number (empty = that kind is off): a return the courier handed back that the
 *     warehouse has not received; a parcel handed over that a LINKED courier never moved; a delivered order no statement names.
 *
 * A row whose button hands the work to somebody else (the warehouse, the courier) WAITS: it is drawn under «بانتظار غيرك» with the day
 * of the press, and is not counted — for as many days as the kind's own number — so the counter and the daily alert say only what is
 * still waiting for the person who reads them.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const DIFF_KINDS = [
  'FIX_RETURNED_DELIVERED',
  'FIX_RETURNED_PARTIAL',
  'UNDO_DELIVERY',
  'ACK',
  'EXPLAIN',
  'RETURN_NOT_RECEIVED',
  'NOT_PICKED_UP',
  'MISSING_STATEMENT',
] as const;
export type DiffKind = (typeof DIFF_KINDS)[number];

/** The kinds read from a statement's line; their button opens the line (or presses «أقرّ»). */
export const LINE_KINDS: ReadonlySet<DiffKind> = new Set(['FIX_RETURNED_DELIVERED', 'FIX_RETURNED_PARTIAL', 'UNDO_DELIVERY', 'ACK', 'EXPLAIN']);
/** The kinds read from an order; their button is a door of `differences-act.ts`. */
export type OrderKind = 'RETURN_NOT_RECEIVED' | 'NOT_PICKED_UP' | 'MISSING_STATEMENT';

/** What the box says about each kind, and the one button it offers. */
export const DIFF_WORDS: Record<DiffKind, { label: string; button: string }> = {
  FIX_RETURNED_DELIVERED: { label: 'عنا مرتجع والكشف مسلَّم', button: 'صلّح الطلب' },
  FIX_RETURNED_PARTIAL: { label: 'عنا مرتجع والكشف جزئي', button: 'صلّحه لتسليم جزئي' },
  UNDO_DELIVERY: { label: 'عنا مسلَّم والشركة رجّعته', button: 'تراجع عن التسليم' },
  ACK: { label: 'نقص ضمن حد الإقرار', button: 'أقرّ' },
  EXPLAIN: { label: 'فرق بالمبلغ بدّه قرار', button: 'رقمهم / رقمنا / قيد المراجعة' },
  RETURN_NOT_RECEIVED: { label: 'الشركة سلّمت المرتجع والمخزن ما استلم', button: 'مهمة للمخزن' },
  NOT_PICKED_UP: { label: 'بالدفعة والشركة ما استلمته', button: 'ما طلع مع الشركة' },
  MISSING_STATEMENT: { label: 'مسلَّم وما إجا بأي كشف', button: 'كشف ناقص؟' },
};

/** The `OrderActivity.action` a button that hands the work on writes — the mark the box reads to let the row wait. */
export const WAREHOUSE_TASK_ACTIVITY = 'RETURN_WAREHOUSE_TASK';
/** What a courier wrote about a parcel (moves it made, and words it said that did not move it). */
export const COURIER_ACTIVITIES = ['COURIER_STATUS_SYNCED', 'COURIER_SAID'] as const;

/** How many statement rows and how many orders of each kind one read takes — the box says when it stopped short. */
export const LINE_LIMIT = 2000;
export const ORDER_LIMIT = 500;

export interface DiffRow {
  kind: DiffKind;
  /** The row's own key: the statement row's id, or the kind and the order's id. */
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  /** What the order or the gap is worth, in the store's currency — the box is sorted by it, largest first. */
  amount: number;
  statement: { id: string; reference: string } | null;
  matchId: string | null;
  /** Since when it has been so (delivered, handed over, returned), when it is an order's fact. */
  since: string | null;
  /** The press that handed it on, while its days run: the row waits and is not counted. */
  waitingSince: string | null;
}

export interface DiffList {
  rows: DiffRow[];
  /** What is still waiting for a person — the counter and the alert. */
  count: number;
  /** A read stopped at its limit: there is more than the box shows. */
  truncated: boolean;
}

const RETURNISH = new Set(['RETURNED', 'RETURN_REQUESTED']);
const DELIVERED = new Set(['DELIVERED', 'PARTIALLY_DELIVERED']);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The kind of an open, unanswered MISMATCHED line — read from our status, the courier's word and the courier's rule. Pure. */
export function lineKind(p: {
  shippingStatus: string;
  word: CourierOutcome | null;
  /** What the courier's rule says about the gap (null with no rule). */
  says: 'ALLOW' | 'ACK' | 'RETURN_FEE' | null;
}): DiffKind {
  if (RETURNISH.has(p.shippingStatus) && p.word === 'DELIVERED') return 'FIX_RETURNED_DELIVERED';
  if (RETURNISH.has(p.shippingStatus) && p.word === 'PARTIAL') return 'FIX_RETURNED_PARTIAL';
  if (DELIVERED.has(p.shippingStatus) && p.word === 'RETURNED') return 'UNDO_DELIVERY';
  if (p.says === 'ACK') return 'ACK';
  return 'EXPLAIN';
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** The open, unanswered lines of the store's statements. */
async function lineRows(client: Client, p: { companyId: string; storeId: string; minorUnit: number }): Promise<{ rows: DiffRow[]; truncated: boolean }> {
  // The store's open statements first — a statement a person is still gathering by hand is not a statement yet — then their
  // unanswered rows by the matching's own index (company, statement, result).
  const open = (
    await client.courierStatement.findMany({
      where: { companyId: p.companyId, storeId: p.storeId, matchingClosedAt: null },
      select: { id: true, reference: true, deliveryProviderId: true, fileHash: true },
    })
  ).filter((s) => !isManualDraftHash(s.fileHash));
  if (open.length === 0) return { rows: [], truncated: false };
  const statements = new Map(open.map((s) => [s.id, s]));
  const found = await client.settlementMatch.findMany({
    where: {
      companyId: p.companyId,
      statementId: { in: [...statements.keys()] },
      result: 'MISMATCHED',
      resolution: null,
      appliedAt: null,
      orderId: { not: null },
      order: { companyId: p.companyId, storeId: p.storeId },
    },
    select: {
      id: true, orderId: true, expectedAmount: true, statementAmount: true, statementId: true,
      statementLine: { select: { status: true } },
      order: { select: { orderNumber: true, shippingStatus: true } },
    },
    orderBy: { createdAt: 'asc' },
    take: LINE_LIMIT,
  });
  // One rule per courier on these rows, asked together.
  const providers = [...new Set(found.map((m) => statements.get(m.statementId)?.deliveryProviderId ?? ''))];
  const rules = new Map<string, StatementRule>(
    await Promise.all(
      providers.map(async (key) => [key, await statementRuleFor(client, { companyId: p.companyId, providerId: key || null, storeId: p.storeId })] as const)
    )
  );
  const rows: DiffRow[] = [];
  for (const m of found) {
    const statement = statements.get(m.statementId);
    if (!m.order || !m.orderId || !statement) continue;
    const expected = num(m.expectedAmount);
    const stated = num(m.statementAmount);
    const status = m.statementLine?.status ?? null;
    const rule = rules.get(statement.deliveryProviderId ?? '')!;
    const says = isEmptyRule(rule)
      ? null
      : ruleSays(rule, { matchId: m.id, orderId: m.orderId, shippingStatus: m.order.shippingStatus, expected, stated, status }, p.minorUnit);
    rows.push({
      kind: lineKind({ shippingStatus: m.order.shippingStatus, word: readCourierWord(status)?.outcome ?? null, says }),
      id: m.id,
      orderId: m.orderId,
      orderNumber: m.order.orderNumber,
      amount: expected !== null && stated !== null ? Math.abs(roundMinor(expected - stated, p.minorUnit)) : Math.abs(expected ?? stated ?? 0),
      statement: { id: m.statementId, reference: statement.reference },
      matchId: m.id,
      since: null,
      waitingSince: null,
    });
  }
  return { rows, truncated: found.length === LINE_LIMIT };
}

/** The newest press of these activities on each order, inside the window. */
async function pressedSince(client: Client, companyId: string, orderIds: string[], actions: readonly string[], from: Date): Promise<Map<string, Date>> {
  const out = new Map<string, Date>();
  if (orderIds.length === 0) return out;
  const acts = await client.orderActivity.findMany({
    where: { companyId, orderId: { in: orderIds }, action: { in: [...actions] }, createdAt: { gte: from } },
    orderBy: { createdAt: 'desc' },
    select: { orderId: true, createdAt: true },
  });
  for (const a of acts) if (!out.has(a.orderId)) out.set(a.orderId, a.createdAt);
  return out;
}

/** The orders any statement line names (by our reference or the courier's barcode), or a person tied to a line by hand. */
export async function namedOnAStatement(
  client: Client,
  companyId: string,
  orders: Array<{ id: string; trackingNumber: string | null; merchantRef: string | null; deliveryProviderId?: string | null }>
): Promise<Set<string>> {
  const named = new Set<string>();
  if (orders.length === 0) return named;
  const refs = orders.flatMap((o) => [o.trackingNumber, o.merchantRef].filter(Boolean) as string[]);
  if (refs.length > 0) {
    // A barcode is unique only within the courier that issued it (the sweep's rule): read on these orders' couriers' statements.
    const couriers = [...new Set(orders.map((o) => o.deliveryProviderId).filter((id): id is string => !!id))];
    const select = { id: true, statementId: true, barcode: true, merchantRef: true } as const;
    const [byRef, byBarcode] = await Promise.all([
      client.statementLine.findMany({ where: { statement: { companyId }, merchantRef: { in: refs } }, select }),
      client.statementLine.findMany({
        where: { statement: { companyId, ...(couriers.length > 0 ? { deliveryProviderId: { in: couriers } } : {}) }, barcode: { in: refs } },
        select,
      }),
    ]);
    const lines = [...new Map([...byRef, ...byBarcode].map((l) => [l.id, l])).values()];
    // Their rows, by the matching's own index (company, statement) — never a load by line id, which has no index.
    const matchesOf = new Map<string, { result: string }[]>();
    if (lines.length > 0) {
      const ms = await client.settlementMatch.findMany({
        where: { companyId, statementId: { in: [...new Set(lines.map((l) => l.statementId))] }, statementLineId: { in: lines.map((l) => l.id) } },
        select: { statementLineId: true, result: true },
      });
      for (const m of ms) if (m.statementLineId) matchesOf.set(m.statementLineId, [...(matchesOf.get(m.statementLineId) ?? []), { result: m.result }]);
    }
    // A line written at zero for a parcel that came back or waits (EXCLUDED) carries no money and names nothing — the sweep's rule.
    const mentioned = new Set(
      lines.filter((l) => !lineCarriesNoMoney({ matches: matchesOf.get(l.id) ?? [] })).flatMap((l) => [l.barcode, l.merchantRef].filter(Boolean) as string[])
    );
    for (const o of orders) if ((o.trackingNumber && mentioned.has(o.trackingNumber)) || (o.merchantRef && mentioned.has(o.merchantRef))) named.add(o.id);
  }
  const tied = await client.settlementMatch.findMany({
    where: { companyId, orderId: { in: orders.map((o) => o.id) }, statementLineId: { not: null }, result: { not: EXCLUDED_RESULT } },
    select: { orderId: true },
  });
  for (const t of tied) if (t.orderId) named.add(t.orderId);
  return named;
}

/** The couriers of this company whose status the sweep asks by API — the only ones whose silence means anything. */
async function linkedCouriers(client: Client, companyId: string): Promise<string[]> {
  const providers = await client.deliveryProvider.findMany({
    where: { companyId, isActive: true, apiEnabled: true },
    select: { id: true, code: true, name: true, apiEnabled: true, adapterCode: true, apiConfig: true, apiCredentials: true },
  });
  return providers.filter((pr) => isAutomated(pr)).map((pr) => pr.id);
}

export interface OrderKindInput {
  companyId: string;
  storeId: string;
  settings: DifferencesSettings;
  now: Date;
  /** Only these orders (a door asking again about the one it is about to change). */
  orderIds?: string[];
}

/** «الشركة سلّمتنا المرتجع والمخزن ما استلم بعد يومين». */
export async function returnsNotReceived(client: Client, p: OrderKindInput): Promise<{ rows: DiffRow[]; truncated: boolean }> {
  const days = p.settings.returnHandoverDays;
  if (days === null) return { rows: [], truncated: false };
  const cut = new Date(p.now.getTime() - days * DAY);
  const orders = await client.order.findMany({
    where: {
      companyId: p.companyId, storeId: p.storeId,
      ...(p.orderIds ? { id: { in: p.orderIds } } : {}),
      // RETURNED: the courier says it came back to us (on its way back is RETURN_REQUESTED, not handed over yet).
      shippingStatus: 'RETURNED',
      returnReceipt: null,
      OR: [{ returnedAt: { lte: cut } }, { returnedAt: null, updatedAt: { lte: cut } }],
    },
    select: { id: true, orderNumber: true, totalAmount: true, returnedAt: true, updatedAt: true },
    orderBy: { updatedAt: 'asc' },
    take: ORDER_LIMIT,
  });
  const pressed = await pressedSince(client, p.companyId, orders.map((o) => o.id), [WAREHOUSE_TASK_ACTIVITY], cut);
  return {
    rows: orders.map((o) => ({
      kind: 'RETURN_NOT_RECEIVED' as const,
      id: `RETURN_NOT_RECEIVED:${o.id}`,
      orderId: o.id,
      orderNumber: o.orderNumber,
      amount: Number(o.totalAmount) || 0,
      statement: null,
      matchId: null,
      since: (o.returnedAt ?? o.updatedAt).toISOString(),
      waitingSince: pressed.get(o.id)?.toISOString() ?? null,
    })),
    truncated: orders.length === ORDER_LIMIT,
  };
}

/**
 * «دفعة مرّ عليها ٤٨ ساعة والشركة ما استلمت طرد منها». Handed over (SHIPPED, still) that long ago, to a LINKED courier, and since then the
 * courier wrote nothing about it — no move it made, no word it said — and no statement names it. A courier with no link says nothing
 * about any parcel, so its silence proves nothing: «شركة مش مربوطة: كل شي مثل اليوم».
 */
export async function notPickedUp(client: Client, p: OrderKindInput): Promise<{ rows: DiffRow[]; truncated: boolean }> {
  const hours = p.settings.pickupHours;
  if (hours === null) return { rows: [], truncated: false };
  const linked = await linkedCouriers(client, p.companyId);
  if (linked.length === 0) return { rows: [], truncated: false };
  const cut = new Date(p.now.getTime() - hours * HOUR);
  const orders = await client.order.findMany({
    where: {
      companyId: p.companyId, storeId: p.storeId,
      ...(p.orderIds ? { id: { in: p.orderIds } } : {}),
      shippingStatus: 'SHIPPED',
      shippedAt: { lte: cut },
      shippingBatchId: { not: null },
      // A parcel handed over with no barcode was never asked about: its silence is no word at all.
      trackingNumber: { not: null },
      deliveryProviderId: { in: linked },
      deliveredAt: null,
      returnedAt: null,
    },
    select: { id: true, orderNumber: true, totalAmount: true, shippedAt: true, trackingNumber: true, merchantRef: true, deliveryProviderId: true, courierPolledAt: true },
    orderBy: { shippedAt: 'asc' },
    take: ORDER_LIMIT,
  });
  const truncated = orders.length === ORDER_LIMIT;
  // And the poll asked the courier about it since the hand-over — silence nobody listened for proves nothing either.
  const asked = orders.filter((o) => !!o.shippedAt && !!o.courierPolledAt && o.courierPolledAt > o.shippedAt);
  if (asked.length === 0) return { rows: [], truncated };
  const oldest = asked.reduce((a, o) => (o.shippedAt && o.shippedAt < a ? o.shippedAt : a), p.now);
  const said = await client.orderActivity.findMany({
    where: { companyId: p.companyId, orderId: { in: asked.map((o) => o.id) }, action: { in: [...COURIER_ACTIVITIES] }, createdAt: { gte: oldest } },
    select: { orderId: true, createdAt: true },
  });
  const shippedOf = new Map(asked.map((o) => [o.id, o.shippedAt]));
  const heard = new Set(said.filter((a) => { const at = shippedOf.get(a.orderId); return !!at && a.createdAt >= at; }).map((a) => a.orderId));
  const named = await namedOnAStatement(client, p.companyId, asked.filter((o) => !heard.has(o.id)));
  return {
    rows: asked
      .filter((o) => !heard.has(o.id) && !named.has(o.id))
      .map((o) => ({
        kind: 'NOT_PICKED_UP' as const,
        id: `NOT_PICKED_UP:${o.id}`,
        orderId: o.id,
        orderNumber: o.orderNumber,
        amount: Number(o.totalAmount) || 0,
        statement: null,
        matchId: null,
        since: o.shippedAt ? o.shippedAt.toISOString() : null,
        waitingSince: null,
      })),
    truncated,
  };
}

/**
 * «مسلَّم من أكتر من ٧ أيام وما إجا بأي كشف». Delivered that long ago with a courier that sends this store statements, not settled (by a
 * statement or by hand), and no line of any statement names it — the not-mentioned sweep's own question, asked of the whole store and
 * not of one statement's period.
 */
export async function missingFromStatements(client: Client, p: OrderKindInput): Promise<{ rows: DiffRow[]; truncated: boolean }> {
  const days = p.settings.missingStatementDays;
  if (days === null) return { rows: [], truncated: false };
  const withStatements = (
    await client.courierStatement.findMany({
      where: { companyId: p.companyId, storeId: p.storeId },
      distinct: ['deliveryProviderId'],
      select: { deliveryProviderId: true },
    })
  ).map((s) => s.deliveryProviderId).filter((id): id is string => !!id);
  if (withStatements.length === 0) return { rows: [], truncated: false };
  const cut = new Date(p.now.getTime() - days * DAY);
  const orders = await client.order.findMany({
    where: {
      companyId: p.companyId, storeId: p.storeId,
      ...(p.orderIds ? { id: { in: p.orderIds } } : {}),
      shippingStatus: { in: [...DELIVERED] },
      // Settled, or refunded: nothing left to ask — filtered in the query, before the limit, so refunds never crowd the box out.
      settlementStatus: { notIn: ['SETTLED', ...REFUND_STATES] },
      deliveredAt: { lte: cut },
      deliveryProviderId: { in: withStatements },
    },
    select: { id: true, orderNumber: true, totalAmount: true, deliveredAt: true, trackingNumber: true, merchantRef: true, deliveryProviderId: true },
    orderBy: { deliveredAt: 'asc' },
    take: ORDER_LIMIT,
  });
  const named = await namedOnAStatement(client, p.companyId, orders);
  const left = orders.filter((o) => !named.has(o.id));
  const pressed = await pressedSince(client, p.companyId, left.map((o) => o.id), Object.values(NOT_MENTIONED_ACTIVITY), new Date(p.now.getTime() - days * DAY));
  return {
    rows: left.map((o) => ({
      kind: 'MISSING_STATEMENT' as const,
      id: `MISSING_STATEMENT:${o.id}`,
      orderId: o.id,
      orderNumber: o.orderNumber,
      amount: Number(o.totalAmount) || 0,
      statement: null,
      matchId: null,
      since: o.deliveredAt ? o.deliveredAt.toISOString() : null,
      waitingSince: pressed.get(o.id)?.toISOString() ?? null,
    })),
    truncated: orders.length === ORDER_LIMIT,
  };
}

export const ORDER_KIND_READERS: Record<OrderKind, (client: Client, p: OrderKindInput) => Promise<{ rows: DiffRow[]; truncated: boolean }>> = {
  RETURN_NOT_RECEIVED: returnsNotReceived,
  NOT_PICKED_UP: notPickedUp,
  MISSING_STATEMENT: missingFromStatements,
};

/** Largest first; the same amount, the oldest first; then by order number, so the list never shuffles between two reads. */
export function sortDifferences(rows: DiffRow[]): DiffRow[] {
  return [...rows].sort(
    (a, b) => b.amount - a.amount || (a.since ?? '').localeCompare(b.since ?? '') || (a.orderNumber ?? '').localeCompare(b.orderNumber ?? '') || a.id.localeCompare(b.id)
  );
}

/** The whole box for one store. Off: nothing at all is read. */
export async function listDifferences(
  client: Client,
  p: { companyId: string; storeId: string; minorUnit: number; settings: DifferencesSettings; now?: Date }
): Promise<DiffList> {
  if (!p.settings.enabled) return { rows: [], count: 0, truncated: false };
  const now = p.now ?? new Date();
  const input: OrderKindInput = { companyId: p.companyId, storeId: p.storeId, settings: p.settings, now };
  // Four reads that wait on nothing of each other. The counter's single flight keeps a burst of polls to one box per store.
  const parts = await Promise.all([lineRows(client, p), returnsNotReceived(client, input), notPickedUp(client, input), missingFromStatements(client, input)]);
  // An order with an open line is that line's question first: no second row (and no second count) with a button that says otherwise.
  const onALine = new Set(parts[0].rows.map((r) => r.orderId));
  const rows = sortDifferences([...parts[0].rows, ...parts.slice(1).flatMap((x) => x.rows.filter((r) => !onALine.has(r.orderId)))]);
  return { rows, count: rows.filter((r) => !r.waitingSince).length, truncated: parts.some((x) => x.truncated) };
}

/**
 * The counter of the home page and the header. The box is read at most once per store per three minutes, by ONE request at a time:
 * every poll that misses while a count is running waits on that count, and a count younger than ten minutes answers at once while a
 * fresh one runs behind it. A count that fails is never a broken header: the last count, or nothing.
 */
export const COUNT_CACHE_MS = 180_000;
export const COUNT_STALE_MS = 600_000;
const counted = new Map<string, { n: number; at: number }>();
const counting = new Map<string, Promise<number>>();

export async function differencesCount(
  client: Client,
  p: { companyId: string; storeId: string; minorUnit: number; settings: DifferencesSettings },
  nowMs: number = Date.now()
): Promise<number> {
  if (!p.settings.enabled) return 0;
  const key = `${p.companyId}:${p.storeId}`;
  const hit = counted.get(key);
  if (hit && nowMs - hit.at < COUNT_CACHE_MS) return hit.n;
  let run = counting.get(key);
  if (!run) {
    const mine: Promise<number> = listDifferences(client, { ...p, now: new Date(nowMs) })
      .then((list) => {
        if (counting.get(key) === mine) counted.set(key, { n: list.count, at: nowMs });
        return list.count;
      })
      .catch((e: unknown) => {
        // The store, never an order or a customer.
        console.error('[differences] count failed', { companyId: p.companyId, storeId: p.storeId, error: e instanceof Error ? e.message : String(e) });
        return counted.get(key)?.n ?? 0;
      })
      .finally(() => {
        if (counting.get(key) === mine) counting.delete(key);
      });
    counting.set(key, mine);
    run = mine;
  }
  if (hit && nowMs - hit.at < COUNT_STALE_MS) return hit.n;
  return run;
}

/** A full read of the box (the box's own screen, the daily job) is the freshest count there is. */
export function rememberDifferencesCount(companyId: string, storeId: string, n: number, nowMs: number = Date.now()): void {
  counted.set(`${companyId}:${storeId}`, { n, at: nowMs });
}

/** A press changed the box: the next poll counts again (a count already running is not trusted either). */
export function forgetDifferencesCount(companyId?: string, storeId?: string): void {
  if (companyId && storeId) {
    counted.delete(`${companyId}:${storeId}`);
    counting.delete(`${companyId}:${storeId}`);
  } else {
    counted.clear();
    counting.clear();
  }
}
