import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { requireRulesEdit, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { findConflicts, type CenterAgent, type CenterConflict } from '@/lib/confirmation-center/conflicts';
import { readDeskBase, readOfferPrices } from '@/lib/confirmation-center/desk-context';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { readRoutingWindows } from '@/lib/confirmation-center/rules-view';
import { SEAT_RANGE, readSeats, seatAgents, validateSeats, writeSeats, type TurnSeat } from '@/lib/confirmation-center/turn-seats';

/**
 * GET/PUT /api/settings/confirmation-center/seats — the turns of the CURRENT STORE's desk and each turn's own rules (stage 1, part B). INERT: no pull, job or
 * screen reads them yet. Seen with `confirmation.rules_view`, changed with it and `confirmation.rules_edit`, as the centre's settings are.
 *
 *  · GET → the seats in force, and the desk as it sits in them.
 *  · PUT { seats } → the shape (400), whoever is seated is on this store's desk (400 `NOT_ON_DESK`), then the contradictions with the settings in force AND with a
 *    pending change (409 `RULE_CONFLICTS`; nothing written). Judged and written under the company's row lock — the one a settings save takes.
 * The old rows are stopped and kept. One audit row per change.
 */

const WRITES_PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const CONFLICTS_AR = 'في تعارض بالقواعد، فما انحفظ إشي. صلّح كل تعارض وجرّب.';
const NOT_ON_DESK_AR = 'في مقعد فيه حدا مش من مكتب هالمتجر (ما معه صلاحية السحب هون).';
const UNREADABLE_AR = 'إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة من النظام، فما بنقدر نفحص المقاعد عليها. راجع المبرمج.';

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

function limited(key: string) {
  const limit = rateLimit(key, WRITES_PER_WINDOW, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

/** Names only with `users.view`, else the turn's number — in the conflicts' sentences too. */
const asSeenBy = (agents: CenterAgent[], seesNames: boolean): CenterAgent[] =>
  seesNames ? agents : agents.map((a, i) => ({ ...a, name: `الموظفة رقم ${i + 1} بالدور` }));

const answer = (storeId: string, seats: TurnSeat[], agents: CenterAgent[]) => ({
  turnSeats: {
    storeId,
    seats,
    desk: agents.map((a) => ({ id: a.id, name: a.name, takesWinback: a.takesWinback, noAnswerHour: a.noAnswerHour, winbackHour: a.winbackHour })),
    range: SEAT_RANGE,
    actingYet: false,
  },
});

export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-center-seats:${user.id}`);
    if (slow) return slow;

    const seats = await readSeats(db, companyId, storeId);
    const desk = asSeenBy(seatAgents(await readDeskBase(companyId, storeId, country), seats), can(viewer, 'users.view'));
    return NextResponse.json({ ...answer(storeId, seats, desk), canEdit: can(viewer, 'confirmation.rules_edit') });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    const slow = limited(`confirmation-center-seats-save:${user.id}`);
    if (slow) return slow;

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const checked = validateSeats(body?.seats);
    if (!checked.ok) return refuse(400, 'INVALID_SEATS', checked.errorAr, { field: checked.field });

    const base = await readDeskBase(companyId, storeId, country);
    const onDesk = new Set(base.map((a) => a.id));
    if (checked.seats.some((s) => s.userId !== null && !onDesk.has(s.userId))) return refuse(400, 'NOT_ON_DESK', NOT_ON_DESK_AR, { field: 'seats' });
    const agents = asSeenBy(seatAgents(base, checked.seats), can(editor, 'users.view'));

    const now = new Date();
    const routing = await readRoutingWindows({ companyId, storeId, now, timezone: country.timezone });
    const outcome = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
      const stored = await readStoreCenter(tx, companyId, storeId);
      if (stored.unreadable) return { unreadable: true as const };
      const { rule: inForce, pending } = centerAt(stored.doc, now.getTime());
      const judged = [inForce, ...(pending ? [pending.rule] : [])];
      const offers = await readOfferPrices(companyId, judged.flatMap((s) => s.winback?.discounts.map((d) => d.offerId) ?? []));
      const conflicts: CenterConflict[] = judged.flatMap((settings) => findConflicts(settings, { agents, offers, routing }));
      if (conflicts.length > 0) return { conflicts };
      const before = await readSeats(tx, companyId, storeId);
      if (JSON.stringify(before) === JSON.stringify(checked.seats)) return { unchanged: true as const };
      await writeSeats(tx, { companyId, storeId, byUserId: user.id, seats: checked.seats, now });
      return { before };
    });
    if ('unreadable' in outcome) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    if ('conflicts' in outcome) return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts: outcome.conflicts });
    if ('before' in outcome) {
      await logAudit({
        companyId, userId: user.id, action: 'CONFIRMATION_SEATS_CHANGED', entity: 'Store', entityId: storeId,
        previousData: { seats: outcome.before }, newData: { seats: checked.seats },
      });
    }
    return NextResponse.json(answer(storeId, checked.seats, agents));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
