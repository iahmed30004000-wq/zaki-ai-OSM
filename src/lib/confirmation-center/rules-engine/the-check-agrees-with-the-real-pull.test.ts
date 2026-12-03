import { World, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE3f PROOF — «افحص موظفة (بالمحرك)» TELLS THE TRUTH ABOUT THE PULL. The real chain: the rules door (`PUT …/rules-engine`) writes a rule, the read doors `…/rules-engine/check` and
 * `…/rules-engine/day-table` answer, and the real `POST /api/confirmation/pull` then deals — over the replay's strict database in memory, the clock injected. The proof is that the bucket
 * `check` announced is the bucket the first order dealt came from (the history line the pull itself wrote says which), for a rule, a one-off that ends, a spent quota, and the engine off;
 * and that the day table's cell for «now» says the same buckets. Asking writes nothing: the history, the settings and the audit are the same after every question.
 * (Not a `.proof.test.ts`: no registry entry is flipped by this file.)
 */
const { sink } = vi.hoisted(() => ({ sink: { audit: [] as Record<string, unknown>[] } }));
vi.mock('@/lib/audit', () => ({ logAudit: async (row: Record<string, unknown>) => void sink.audit.push(row) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));

let pullRoute: () => Promise<Response>;
let door: { PUT: (r: Request) => Promise<Response> };
let check: (r: Request) => Promise<Response>;
let dayTable: (r: Request) => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  door = await import('@/app/api/settings/confirmation-center/rules-engine/route');
  check = (await import('@/app/api/settings/confirmation-center/rules-engine/check/route')).GET;
  dayTable = (await import('@/app/api/settings/confirmation-center/rules-engine/day-table/route')).GET;
});
afterAll(() => vi.useRealTimers());
beforeEach(() => {
  sink.audit.length = 0;
});

const CHECK = '/api/settings/confirmation-center/rules-engine/check?agentId=a1';
const DAY = '/api/settings/confirmation-center/rules-engine/day-table';

/** Orders in all three shared buckets, the new one the OLDEST — so today's pull deals «new» first, and any other first bucket is the rule's doing. */
function world(): World {
  const w = new World(['a1', 'a2']);
  w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 900) });
  w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 700) });
  for (const n of [1, 2, 3]) w.order({ id: `na-${n}`, createdAt: minutesBefore(w.now, 800 - n), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'def-1', createdAt: minutesBefore(w.now, 400), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
  w.setEngine([], ['a1'], true);
  w.checkIn('a1');
  w.checkIn('a2');
  return w;
}
const settle = (w: World): void => w.goto(new Date(w.now.getTime() + 31_000));
const save = (w: World, r: ReturnType<typeof rule>, who = ['a1']) => w.door(door.PUT, 'PUT', { change: { kind: 'SAVE_RULE', rule: r, assignment: { userIds: who, roleIds: [] } }, when: 'NOW' });
const engineBucket = (w: World, orderId: string | null): string | undefined => (orderId ? (w.line(orderId)?.engine as { bucket?: string } | undefined)?.bucket : undefined);

describe('the bucket check announced is the bucket the real pull dealt from', () => {
  it('a rule saved through the door: check says NO_ANSWER_DUE, the pull deals a no-answer order, and the day table agrees', async () => {
    const w = world();
    expect((await save(w, rule('late-first', { then: [pullFrom(['NO_ANSWER_DUE', 'NEW'])] }))).status).toBe(200);
    settle(w);
    const before = { history: w.mem.rows('orderClaimHistory').length, settings: w.mem.row('company', w.ids.companyId).settings, audit: sink.audit.length };
    const told = await w.ask(check, CHECK);
    expect(told.status).toBe(200);
    expect(told.body).toMatchObject({ agentId: 'a1', stops: [], engineDeals: true, pullFrom: 'NO_ANSWER_DUE' });
    expect((told.body.buckets as { bucket: string; waiting: number }[]).map((b) => [b.bucket, b.waiting])).toEqual([['NO_ANSWER_DUE', 3], ['NEW', 2]]);
    expect((told.body.decidedBy as { ruleId: string }[]).map((d) => d.ruleId)).toEqual(['late-first']);
    // Asking changed nothing: not a line of history, not a byte of the settings, not an audit row.
    expect({ history: w.mem.rows('orderClaimHistory').length, settings: w.mem.row('company', w.ids.companyId).settings, audit: sink.audit.length }).toEqual(before);

    const today = await w.ask(dayTable, DAY);
    const minute = today.body.nowMinute as number;
    const rows = today.body.rows as { from: number; to: number }[];
    const cell = (today.body.seats as { id: string; cells: { buckets: string[]; wonBy: { ruleId: string }[] }[] }[])[0].cells[rows.findIndex((r) => r.from <= minute && minute < r.to)];
    expect(cell.buckets).toEqual((told.body.buckets as { bucket: string }[]).map((b) => b.bucket));
    expect(cell.wonBy.map((x) => x.ruleId)).toEqual(['late-first']);

    const dealt = await w.pull(pullRoute, 'a1');
    expect(dealt.id).toMatch(/^na-/);
    expect(engineBucket(w, dealt.id)).toBe(told.body.pullFrom);
    expect(w.faults).toEqual([]);
  });

  it('a girl no rule reaches: check says the base is what runs, and the pull deals today’s «new»', async () => {
    const w = world();
    await save(w, rule('hers', { then: [pullFrom(['NO_ANSWER_DUE'])] }), ['a1']);
    settle(w);
    const told = await w.ask(check, CHECK.replace('a1', 'a2'), 'a2');
    expect(told.body).toMatchObject({ engineDeals: false, stops: [] });
    expect((told.body.notes as string[]).join(' ')).toContain('بتسحب بالأساس');
    const dealt = await w.pull(pullRoute, 'a2');
    expect(dealt.id).toBe('new-1');
    expect(engineBucket(w, dealt.id)).toBeUndefined();
  });

  it('a one-off («عابرة») is announced while it runs, and when it ends by its count the base is what check says — and what the pull deals', async () => {
    const w = world();
    expect((await save(w, rule('once', { oneOff: true, end: { count: 2 }, then: [pullFrom(['NO_ANSWER_DUE'])] }))).status).toBe(200);
    settle(w);
    const running = await w.ask(check, CHECK);
    expect(running.body.pullFrom).toBe('NO_ANSWER_DUE');
    expect((running.body.notes as string[]).join(' ')).toContain('«قاعدة once» قاعدة عابرة');
    const cells = ((await w.ask(dayTable, DAY)).body.seats as { cells: { wonBy: { oneOff: boolean }[] }[] }[])[0].cells;
    expect(cells.some((c) => c.wonBy.some((x) => x.oneOff))).toBe(true);

    const first = await w.pull(pullRoute, 'a1');
    const second = await w.pull(pullRoute, 'a1');
    expect([engineBucket(w, first.id), engineBucket(w, second.id)]).toEqual(['NO_ANSWER_DUE', 'NO_ANSWER_DUE']);
    const after = await w.ask(check, CHECK);
    expect(after.body.pullFrom).toBe('NEW');
    expect((after.body.notes as string[]).join(' ')).not.toContain('عابرة');
    const third = await w.pull(pullRoute, 'a1');
    expect(third.id).toMatch(/^new-/);
  });

  it('a quota spent: check says so in one sentence, and the pull gives her nothing', async () => {
    const w = world();
    await save(w, rule('one-a-day', { limits: { perBucket: { NO_ANSWER_DUE: 1 } }, then: [pullFrom(['NO_ANSWER_DUE'])] }));
    settle(w);
    expect((await w.ask(check, CHECK)).body).toMatchObject({ stops: [], pullFrom: 'NO_ANSWER_DUE' });
    expect((await w.pull(pullRoute, 'a1')).id).toMatch(/^na-/);
    const spent = await w.ask(check, CHECK);
    expect(spent.body.pullFrom).toBeNull();
    expect(spent.body.stops as string[]).toHaveLength(1);
    expect((spent.body.stops as string[])[0]).toContain('خلّصتي حصتك');
    expect((await w.pull(pullRoute, 'a1')).id).toBeNull();
    const cell = (((await w.ask(dayTable, DAY)).body as { rows: { from: number; to: number }[]; nowMinute: number; seats: { cells: { quotaLeft: Record<string, number | null> }[] }[] }));
    const row = cell.rows.findIndex((r) => r.from <= cell.nowMinute && cell.nowMinute < r.to);
    expect(cell.seats[0].cells[row].quotaLeft.NO_ANSWER_DUE).toBe(0);
  });

  it('the engine off: check says the engine is off, and the pull is today’s', async () => {
    const w = world();
    await save(w, rule('late-first', { then: [pullFrom(['NO_ANSWER_DUE'])] }));
    w.switchEngine(false);
    const told = await w.ask(check, CHECK);
    expect(told.body.stops as string[]).toEqual(['محرك القواعد مطفي بهالمتجر — السحب بالإعدادات القديمة.']);
    expect(told.body.engineDeals).toBe(false);
    const dealt = await w.pull(pullRoute, 'a1');
    expect(dealt.id).toBe('new-1');
    expect(engineBucket(w, dealt.id)).toBeUndefined();
  });
});
