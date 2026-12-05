import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { apiErrorResponse } from '@/lib/api-error';
import { readReturnsMode } from '@/lib/confirmation-queue';
import { cadenceWorkWindow } from '@/lib/no-answer-cadence';
import { readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import { countersOf, queueOf, readsOf, runsOf } from '@/lib/confirmation-center/rules-engine/pull';
import { readConfirmationRule } from '@/lib/confirmation-rule-settings';
import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';
import { engineAt } from '@/lib/confirmation-center/rules-engine/storage';
import { openReadDoor } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * GET /api/settings/confirmation-center/rules-engine/world — «العالم» of the pro editor's canvas (RE4f): what the weekly timeline needs about the desk and today and the day-table door does not
 * hand over — the seats (one lane each: an opaque id, her working window, rest days, job roles, today's shift lines), the base rules as data, the queue facts, what each rule has run, what each seat did today,
 * the first day of the view and the store's timezone.
 *
 * Built from the very functions the day-table door uses (`readDoorContext` → the real desk, `queueOf`, `runsOf`, `countersOf`); there is no second copy of the engine here. Same guards as its siblings
 * (`openReadDoor`: `confirmation.rules_view` and nothing more, a rate limit, a store, a readable document). NAMES: a seat's name goes out ONLY with `users.view` — otherwise `names` is null and the name is not in the
 * JSON at all. Reads only: nothing is written, audited or cached, and no order, customer name, phone or address is read or sent.
 */
export async function GET() {
  try {
    const gate = await openReadDoor('world');
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, canEdit, seesNames } = gate.open;
    const { companyId, storeId, country } = ctx;
    const now = new Date();
    const document = engineAt(stored, now.getTime()).inForce;
    const moment = momentOf(now, country.timezone);
    const context = await readDoorContext({ companyId, storeId, country, seesNames, now });
    const scope = { companyId, storeId };
    const calendar = () => ({ workHoursStart: country.workHoursStart as string, workHoursEnd: country.workHoursEnd as string, weekendDays: country.weekendDays ?? [], timezone: country.timezone });
    const returns = (await readReturnsMode(db, companyId, { now, calendar })) ?? undefined;
    const fresh = readsOf(document).fresh ? (await readConfirmationRule(db, companyId, now.getTime())).freshMinutes : undefined;
    const queue = await queueOf(db, { scope, now, returns }, { counts: true, oldest: true, fresh });
    const runs = await runsOf(db, document, { companyId, storeId, now });
    const hours = cadenceWorkWindow(country.workHoursStart, country.workHoursEnd);
    const counters: Record<string, Awaited<ReturnType<typeof countersOf>>['counters']> = {};
    for (const seat of context.desk.agents) counters[seat.id] = (await countersOf(db, { companyId, storeId, userId: seat.id, now, timezone: country.timezone, runFromMs: seat.attendance.firstInAtMs })).counters;
    // The seats go out WITHOUT the display name the door context carries: the name is a separate, optional map.
    const seats = context.desk.agents.map(({ nameAr: _name, ...seat }) => seat);
    const names = seesNames ? Object.fromEntries(context.desk.agents.map((a) => [a.id, a.nameAr])) : null;
    return NextResponse.json({ storeId, viewerId: ctx.user.id, canEdit, seesNames, timezone: country.timezone, startDate: moment.date, nowMinute: moment.minute, storeHours: { from: hours.start, to: hours.end }, seats, names, base: context.base, queue, runs, counters });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
