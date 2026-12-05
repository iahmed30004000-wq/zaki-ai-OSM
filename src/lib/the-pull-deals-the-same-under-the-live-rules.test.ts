import { describe, expect, it } from 'vitest';
import { zonedParts, zonedTimeToInstant } from './business-calendar';
import { pickNextCandidate, type PullStep } from './confirmation-queue';
import { returnsMode } from './no-answer-returns';
import { workClock } from './no-answer-rounds';
import { priorityBoostOf } from './priority-rules';
import { modesInMinutes } from './queue-modes-settings';
import { queueModeAt, wantsBacklog } from './queue-priority';
import { fallbackCut, routingRulesInForce, routingWhereFor } from './routing-rules';
import type { ConfirmationRuleRow } from './confirmation-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE SAME QUEUE, THE SAME SEQUENCE — UNDER THE SETTINGS THE LIVE SITE RUNS BY (the gate of the centre's stages 1–2, before the pull was wired).
 *
 * The snapshot below was WRITTEN BY THE CODE AS IT WAS BEFORE THE PULL TOOK A STORE'S OWN ORDER, and this file uses only what that code already had, so it runs
 * unchanged on both sides. A line that moves means the pick moved.
 *
 * The settings were read from the live site's own settings screens (reading only, nothing of a customer): the no-answer plan ON, queue priority ON with the two
 * time-of-day modes 10–12 and 12–16, the base numbers at their defaults (hand 3, idle 20, fresh 15), a backlog share of 31% on the day it was read, no priority
 * or numbers rule, ONE routing rule in force (every phase, 15:00–17:00, two named agents, everyone after 120 working minutes when neither can pull) and one stopped.
 * The people and the store are stand-ins: «ألف» and «باء» are the named two, «جيم» is anybody else.
 * ═══════════════════════════════════════════════════════════════════════
 */

const CAL = { workHoursStart: '09:00', workHoursEnd: '18:00', weekendDays: [5], timezone: 'Asia/Damascus' };
const at = (h: number, m = 0) => zonedTimeToInstant(CAL.timezone, 2026, 11, 29, h, m);
const scope = { companyId: 'c1', storeId: 's1' };

const LIVE = {
  cadenceSince: new Date('2026-11-17T10:12:10.952Z'),
  idleMinutes: 20,
  modes: { nightFrom: 10, nightTo: 12, peakFrom: 12, peakTo: 16 },
  backlogShare: 0.31,
};

const routingRow = (over: Partial<ConfirmationRuleRow>): ConfirmationRuleRow => ({
  id: 'r-live', companyId: scope.companyId, storeId: scope.storeId, name: 'مكتب 15–17', kind: 'ROUTING', userIds: null, productId: null, channelKind: null, phase: null,
  hoursFrom: '15:00', hoursTo: '17:00', effectiveFrom: new Date('2026-11-26T15:34:47.735Z'), effectiveTo: null, isActive: true,
  payload: { toUserIds: ['ألف', 'باء'], fallbackMinutes: 120 }, createdAt: new Date('2026-11-26T15:34:47.735Z'), ...over,
});
const LIVE_ROWS: ConfirmationRuleRow[] = [
  routingRow({}),
  routingRow({ id: 'r-stopped', isActive: false, effectiveFrom: new Date('2026-11-24T07:00:00.000Z'), payload: { toUserIds: ['ألف'], fallbackMinutes: 120 } }),
];

/* ── a database that answers the filters' own text over rows (as `the-waiting-number-follows-the-plan.test.ts` does) ── */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Tri = true | false | null;
const all = (xs: Tri[]): Tri => (xs.includes(false) ? false : xs.includes(null) ? null : true);
const any = (xs: Tri[]): Tri => (xs.includes(true) ? true : xs.includes(null) ? null : false);
function tri(row: Row, where: Row): Tri {
  return all(
    Object.entries(where).map(([key, cond]): Tri => {
      if (key === 'AND') return all((cond as Row[]).map((w) => tri(row, w)));
      if (key === 'OR') return any((cond as Row[]).map((w) => tri(row, w)));
      // `NOT` as the database reads it: UNKNOWN stays unknown (the queue's «not a win-back order»).
      if (key === 'NOT') return all([cond as Row | Row[]].flat().map((w): Tri => ((t) => (t === null ? null : !t))(tri(row, w))));
      const value = row[key] ?? null;
      if (cond === null) return value === null;
      if (cond instanceof Date) return value === null ? null : (value as Date).getTime() === cond.getTime();
      if (typeof cond !== 'object') return value === null ? null : value === cond;
      return all(
        Object.entries(cond as Row).map(([op, arg]): Tri => {
          switch (op) {
            case 'not': return arg === null ? value !== null : value === null ? null : value !== arg;
            case 'in': return value === null ? null : (arg as unknown[]).includes(value);
            case 'gt': return value === null ? null : (value as Date).getTime() > (arg as Date).getTime();
            case 'lte': return value === null ? null : (value as Date).getTime() <= (arg as Date).getTime();
            case 'is': return arg === null ? value === null : value === null ? null : tri(value as Row, arg as Row);
            case 'none': return !(row[key] ?? []).some((c: Row) => tri(c, arg as Row) === true);
            case 'some': return (row[key] ?? []).some((c: Row) => tri(c, arg as Row) === true);
            default: throw new Error(`the evaluator does not know «${op}»`);
          }
        })
      );
    })
  );
}
const matches = (row: Row, where: Row) => tri(row, where) === true;
function dbOver(rows: Row[]) {
  const sorted = (xs: Row[], orderBy: Row | Row[] | undefined) =>
    [...xs].sort((a, b) => {
      for (const k of ([] as Row[]).concat(orderBy ?? [])) {
        const [field, dir] = Object.entries(k)[0] as [string, 'asc' | 'desc'];
        const x = a[field] ?? null;
        const y = b[field] ?? null;
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const d = x instanceof Date ? x.getTime() - y.getTime() : x < y ? -1 : 1;
        if (d !== 0) return dir === 'desc' ? -d : d;
      }
      return 0;
    });
  const project = (row: Row, select: Row): Row =>
    Object.fromEntries(
      Object.entries(select).map(([key, spec]) => {
        if (spec === true) return [key, row[key]];
        const kids = sorted((row[key] ?? []).filter((c: Row) => matches(c, spec.where ?? {})), spec.orderBy);
        return [key, (spec.take ? kids.slice(0, spec.take) : kids).map((c: Row) => project(c, spec.select))];
      })
    );
  return {
    order: {
      findMany: async (args: { where: Row; orderBy?: Row[]; take?: number; select: Row }) => {
        const hits = sorted(rows.filter((r) => matches(r, args.where)), args.orderBy);
        return (args.take ? hits.slice(0, args.take) : hits).map((r) => project(r, args.select));
      },
      findFirst: async (args: { where: Row; orderBy?: Row | Row[]; select: Row }) => {
        const hit = sorted(rows.filter((r) => matches(r, args.where)), args.orderBy)[0];
        return hit ? project(hit, args.select) : null;
      },
    },
  } as never;
}

/* ── one queue, the same shape at every hour: its dates are measured back from the minute of the pull ── */
function queue(now: Date): Row[] {
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const day = 24 * 60;
  const line = (result: string, createdAt: Date, nextFollowUpAt: Date | null = null) => ({ createdAt, result, nextFollowUpAt, employeeId: 'جيم' });
  const order = (id: string, confirmationStatus: string, createdAt: Date, attempts: Row[] = [], over: Row = {}): Row => ({
    id, ...scope, createdAt, claimedById: null, shippingStatus: 'NOT_READY', confirmationStatus, postponedUntil: null, nextFollowUpAt: null,
    assignedToId: null, assignedAt: null, assignee: null, claimHistory: [{ action: 'RELEASED' }], contactAttempts: attempts, items: [], productId: null, channelId: null, channel: null, ...over,
  });
  // Listed with the kinds interleaved, so that no tier is simply the oldest block.
  return [
    order('retry-not-aged', 'IN_PROGRESS', ago(2 * day), [line('NO_ANSWER', ago(day), ago(30))]),
    order('new-old', 'NEW', ago(day)),
    order('retry-aged', 'IN_PROGRESS', ago(2 * day + 60), [line('NO_ANSWER', ago(day), ago(300))]),
    order('new-fresh', 'NEW', ago(5)),
    order('promise', 'FOLLOW_UP_REQUIRED', ago(3 * day), [line('ANSWERED', ago(day))], { nextFollowUpAt: ago(120) }),
    order('new-mid', 'NEW', ago(240)),
    order('postponed-due', 'POSTPONED', ago(3 * day + 60), [line('ANSWERED', ago(2 * day))], { postponedUntil: ago(60), nextFollowUpAt: ago(60) }),
    order('retry-aged-older', 'IN_PROGRESS', ago(2 * day + 120), [line('NO_ANSWER', ago(day), ago(600))]),
    order('new-young', 'NEW', ago(40)),
    order('rest', 'NO_ANSWER', ago(4 * day), [line('NO_ANSWER', ago(3 * day), ago(3 * day - 30))]),
    order('postponed-worked-after', 'POSTPONED', ago(4 * day + 60), [line('OPENED', ago(90))], { postponedUntil: ago(200), nextFollowUpAt: ago(200) }),
    order('new-with-a-date', 'NEW', ago(day + 60), [], { nextFollowUpAt: ago(10) }),
    order('retry-not-due', 'NO_ANSWER', ago(2 * day), [line('NO_ANSWER', ago(10), new Date(now.getTime() + 2 * 3_600_000))]),
    order('postponed-far', 'POSTPONED', ago(2 * day), [line('ANSWERED', ago(day))], { postponedUntil: new Date(now.getTime() + 9 * day * 60_000), nextFollowUpAt: new Date(now.getTime() + 9 * day * 60_000) }),
    order('confirmed', 'CONFIRMED', ago(2 * day), [line('ANSWERED', ago(day))]),
    order('claimed', 'NEW', ago(300), [], { claimedById: 'someone' }),
  ];
}

const SETTINGS = {
  'live': { plan: true, priority: true, rows: LIVE_ROWS },
  'live, no special rules': { plan: true, priority: true, rows: [] as ConfirmationRuleRow[] },
  'nothing switched on': { plan: false, priority: false, rows: [] as ConfirmationRuleRow[] },
};
/** Who pulls, and who of the company can pull (the roster the routing rules are judged against). */
const PULLERS = {
  'ألف (named)': { userId: 'ألف', staff: ['ألف', 'باء', 'جيم'] },
  'جيم, the named can pull': { userId: 'جيم', staff: ['ألف', 'باء', 'جيم'] },
  'جيم, neither named can pull': { userId: 'جيم', staff: ['جيم'] },
};
const HOURS = ['11:00', '13:00', '15:30', '16:30', '18:00'];

/** The queue drained one pull after the other, the inputs of each pull built by the same functions the live pull builds them with. */
async function drain(settings: (typeof SETTINGS)['live'], puller: (typeof PULLERS)['ألف (named)'], hour: string) {
  const [h, m] = hour.split(':').map(Number);
  const now = at(h, m);
  const rows = queue(now);
  const db = dbOver(rows);
  const returns = settings.plan ? returnsMode(now, workClock(CAL), LIVE.idleMinutes, LIVE.cadenceSince) : null;
  const inForce = routingRulesInForce(settings.rows, { companyId: scope.companyId, storeId: scope.storeId, now, timezone: CAL.timezone });
  const routing = routingWhereFor(inForce, { userId: puller.userId, staff: new Set(puller.staff), cutOf: fallbackCut(now, CAL) });
  const local = zonedParts(now, CAL.timezone);
  const mode = queueModeAt(local.hour * 60 + local.minute, modesInMinutes(LIVE.modes));
  const boost = priorityBoostOf(settings.rows, { companyId: scope.companyId, storeId: scope.storeId, now, timezone: CAL.timezone });
  const lanes: ('NEW' | 'BACKLOG')[] = [];
  const out: string[] = [];
  for (let i = 0; i < 40; i++) {
    const priority = !settings.priority ? null : { mode, backlogTurn: mode === 'NORMAL' && wantsBacklog(LIVE.backlogShare, lanes), freshMinutes: 15 /* the live site's recorded fresh age; the default is 120 since the one definition */, ...(boost ? { boost } : {}) };
    const told: { step?: PullStep } = {};
    const id = await pickNextCandidate(db, scope, now, puller.userId, { heldForHerAsked: true, returns, priority, told, ...(routing ? { routing } : {}) });
    if (!id) return out;
    out.push(`${id}:${told.step}`);
    const dealt = rows.find((r) => r.id === id)!;
    dealt.claimedById = 'taken';
    lanes.unshift(dealt.contactAttempts.length > 0 ? 'BACKLOG' : 'NEW');
  }
  throw new Error('the queue never drained');
}

describe('the pull under the live settings', () => {
  it('the live routing rule really acts in this queue: somebody not named gets nothing at 15:30 while the named can pull', async () => {
    expect(await drain(SETTINGS['live'], PULLERS['جيم, the named can pull'], '15:30')).toEqual([]);
    expect((await drain(SETTINGS['live, no special rules'], PULLERS['جيم, the named can pull'], '15:30')).length).toBeGreaterThan(8);
  });

  it('deals every queue in the same sequence, from the same steps, as before the pull took a store’s own order', async () => {
    const sequences: Record<string, string> = {};
    for (const [settingsName, settings] of Object.entries(SETTINGS)) {
      for (const [pullerName, puller] of Object.entries(PULLERS)) {
        for (const hour of HOURS) sequences[`${settingsName} · ${pullerName} · ${hour}`] = (await drain(settings, puller, hour)).join(' ');
      }
    }
    expect(sequences).toMatchInlineSnapshot(`
      {
        "live · ألف (named) · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · ألف (named) · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · ألف (named) · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · ألف (named) · 16:30": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live · ألف (named) · 18:00": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, neither named can pull · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, neither named can pull · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, neither named can pull · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, neither named can pull · 16:30": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, neither named can pull · 18:00": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, the named can pull · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, the named can pull · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live · جيم, the named can pull · 15:30": "",
        "live · جيم, the named can pull · 16:30": "",
        "live · جيم, the named can pull · 18:00": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · ألف (named) · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · ألف (named) · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · ألف (named) · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · ألف (named) · 16:30": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · ألف (named) · 18:00": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, neither named can pull · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, neither named can pull · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, neither named can pull · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, neither named can pull · 16:30": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, neither named can pull · 18:00": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, the named can pull · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, the named can pull · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, the named can pull · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW promise:PROMISE postponed-due:PROMISE postponed-worked-after:POSTPONED_DUE rest:RETRY_DUE retry-aged-older:RETRY_DUE retry-aged:RETRY_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, the named can pull · 16:30": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "live, no special rules · جيم, the named can pull · 18:00": "promise:PRIORITY postponed-due:PRIORITY new-with-a-date:PRIORITY new-fresh:PRIORITY rest:PRIORITY retry-aged-older:PRIORITY retry-aged:PRIORITY new-old:PRIORITY new-mid:PRIORITY new-young:PRIORITY postponed-worked-after:POSTPONED_DUE retry-not-aged:RETRY_DUE",
        "nothing switched on · ألف (named) · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · ألف (named) · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · ألف (named) · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · ألف (named) · 16:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · ألف (named) · 18:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, neither named can pull · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, neither named can pull · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, neither named can pull · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, neither named can pull · 16:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, neither named can pull · 18:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, the named can pull · 11:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, the named can pull · 13:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, the named can pull · 15:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, the named can pull · 16:30": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
        "nothing switched on · جيم, the named can pull · 18:00": "new-with-a-date:NEW new-old:NEW new-mid:NEW new-young:NEW new-fresh:NEW postponed-worked-after:POSTPONED_DUE postponed-due:POSTPONED_DUE rest:OLDEST promise:OLDEST retry-aged-older:OLDEST retry-aged:OLDEST retry-not-aged:OLDEST retry-not-due:OLDEST",
      }
    `);
  });
});
