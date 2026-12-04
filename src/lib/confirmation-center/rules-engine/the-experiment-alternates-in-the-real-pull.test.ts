import { World, at, pullFrom, rule, COUNTRY } from './pull-proof-world';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE5c2 PROOF — «تجربة» THROUGH THE REAL PULL. The real chain: the experiments door (`POST …/rules-engine/experiments`) plans the dated copies of two rules and saves them with the record in one
 * judgement, the real `POST /api/confirmation/pull` follows A on day 1, B on day 2, A on day 3 … (the history line of each pull names the generated rule that dealt it), the experiment ends BY ITSELF at its last
 * day (the pull is back to the base the day after, before any job has run), the real `rules-engine-ends` job writes the end down once, and «الغي» switches the generated rules off. The clock is injected.
 * (Not a `.proof.test.ts`: no registry entry is flipped — it proves the life of an experiment.)
 */

const { sink, store } = vi.hoisted(() => ({ sink: { audit: [] as Record<string, unknown>[] }, store: { companyId: '', id: '' } }));
vi.mock('@/lib/audit', () => ({ logAudit: async (row: Record<string, unknown>) => void sink.audit.push(row) }));
vi.mock('@/lib/notification', () => ({ createNotification: async () => 1 }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/jobs/definitions/shared', () => ({ activeStores: async () => [{ id: store.id, companyId: store.companyId, country: COUNTRY }] }));

let pullRoute: () => Promise<Response>;
let experiments: { POST: (r: Request) => Promise<Response> };
let engineDoor: { POST: (r: Request) => Promise<Response> };
let job: { run: (ctx: never) => Promise<{ processed: number; detail?: string }> };
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  experiments = await import('@/app/api/settings/confirmation-center/rules-engine/experiments/route');
  engineDoor = await import('@/app/api/settings/confirmation-center/rules-engine/route');
  job = (await import('@/lib/jobs/definitions/rules-engine-ends')).rulesEngineEnds as never;
});
afterAll(() => vi.useRealTimers());
beforeEach(() => void (sink.audit.length = 0));

type Stored = { current: { rules: { id: string; enabled: boolean }[]; experiments?: { id: string; status: string; endedAt?: string; armRuleIds: { a: string[]; b: string[] } }[] }; previous: unknown[] };

/** Two girls (a1 holds the rules); six orders waiting in «no answer» and six «new» — A pulls the first kind, B the second, so every pull says which arm dealt it. */
function world(): World {
  const w = new World(['a1', 'a2']);
  store.companyId = w.ids.companyId;
  store.id = w.ids.storeId;
  for (let n = 1; n <= 6; n++) w.order({ id: `na-${n}`, createdAt: new Date(at(0).getTime() - (900 - n) * 60_000), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  for (let n = 1; n <= 6; n++) w.order({ id: `new-${n}`, createdAt: new Date(at(0).getTime() - (800 - n) * 60_000) });
  // The two sources are templates: OFF, so they deal nothing themselves — only their dated copies do.
  w.setEngine([rule('src-a', { then: [pullFrom(['NO_ANSWER_DUE'])], enabled: false }), rule('src-b', { then: [pullFrom(['NEW'])], enabled: false })], ['a1'], true);
  return w;
}
const stored = (w: World): Stored => (JSON.parse(w.mem.row('company', w.ids.companyId).settings as string) as { rulesEngine: { stores: Record<string, Stored> } }).rulesEngine.stores[w.ids.storeId];
const start = (w: World, over: Record<string, unknown> = {}) =>
  w.door(experiments.POST, 'POST', { action: 'start', id: 't1', nameAr: 'تجربة الصبح', ruleAId: 'src-a', ruleBId: 'src-b', startDate: '2026-12-01', days: 4, ...over });
/** One pull by a1 on a given day at 10:00; the generated rules the history line says dealt it. */
async function pullOn(w: World, day: number): Promise<{ id: string | null; by: string[] }> {
  if (day > 1) w.goto(at(10, 0, day)); // day 1 is today: the clock is already there (after the save)
  const got = await w.pull(pullRoute, 'a1');
  const engine = got.id ? (w.line(got.id)?.engine as { rules?: string[] } | undefined) : undefined;
  return { id: got.id, by: engine?.rules ?? [] };
}
const tick = async (w: World) => job.run({ now: w.now } as never);
const audited = (action: string) => sink.audit.filter((a) => a.action === action);

describe('the pull follows A on odd days and B on even days, ends by itself, and the job writes the end once', () => {
  it('four days from today', async () => {
    const w = world();
    const started = await start(w);
    expect(started.status).toBe(200);
    expect(stored(w).current.experiments).toMatchObject([{ id: 't1', status: 'RUNNING', armRuleIds: { a: ['exp-t1-d1-a', 'exp-t1-d3-a'], b: ['exp-t1-d2-b', 'exp-t1-d4-b'] } }]);
    expect(audited('RULES_ENGINE_EXPERIMENT_STARTED')).toHaveLength(1);
    w.advance(1);

    const days = [] as { id: string | null; by: string[] }[];
    for (const day of [1, 2, 3, 4]) days.push(await pullOn(w, day));
    expect(days.map((d) => d.by)).toEqual([['exp-t1-d1-a'], ['exp-t1-d2-b'], ['exp-t1-d3-a'], ['exp-t1-d4-b']]);
    expect(days.map((d) => d.id?.slice(0, 3))).toEqual(['na-', 'new', 'na-', 'new']);

    // Day 5: it stopped by itself — before any job ran. The base deals, and no generated rule is named.
    const after = await pullOn(w, 5);
    expect(after.id).not.toBeNull();
    expect(after.by.filter((r) => r.startsWith('exp-'))).toEqual([]);
    expect(stored(w).current.experiments?.[0].status).toBe('RUNNING');

    const versions = stored(w).previous.length;
    expect((await tick(w)).processed).toBe(1);
    expect(stored(w).current.experiments?.[0]).toMatchObject({ status: 'ENDED', endedAt: expect.any(String) });
    expect(audited('RULES_ENGINE_EXPERIMENT_ENDED')).toHaveLength(1);
    expect(stored(w).previous).toHaveLength(versions); // an end adds no version
    const written = w.mem.row('company', w.ids.companyId).settings;
    w.advance(1);
    expect((await tick(w)).processed).toBe(0); // idempotent
    expect(w.mem.row('company', w.ids.companyId).settings).toBe(written);
    expect(audited('RULES_ENGINE_EXPERIMENT_ENDED')).toHaveLength(1);
    expect(JSON.stringify(sink.audit)).not.toMatch(/phone|address|fullName/);
    expect(w.faults).toEqual([]);
  });

  it('never leaves a conflict', async () => {
    const w = world();
    await start(w, { days: 6 });
    w.advance(1);
    const checked = await w.door(engineDoor.POST, 'POST', { action: 'check' });
    expect(checked.status).toBe(200);
    expect(checked.body.conflicts).toEqual([]);
  });
});

describe('cancel stops it', () => {
  it('switches the generated rules off (never deletes) and the pull is the base again', async () => {
    const w = world();
    await start(w);
    w.advance(1);
    expect((await pullOn(w, 1)).by).toEqual(['exp-t1-d1-a']);
    const cancelled = await w.door(experiments.POST, 'POST', { action: 'cancel', id: 't1' });
    expect(cancelled.status).toBe(200);
    expect(audited('RULES_ENGINE_EXPERIMENT_CANCELLED')).toHaveLength(1);
    const doc = stored(w).current;
    expect(doc.experiments?.[0].status).toBe('CANCELLED');
    expect(doc.rules.filter((r) => r.id.startsWith('exp-'))).toHaveLength(4);
    expect(doc.rules.filter((r) => r.id.startsWith('exp-')).every((r) => !r.enabled)).toBe(true);
    w.advance(1);
    expect((await pullOn(w, 2)).by.filter((r) => r.startsWith('exp-'))).toEqual([]);
    expect((await w.door(experiments.POST, 'POST', { action: 'cancel', id: 't1' })).status).toBe(409); // not running any more
    expect((await tick(w)).processed).toBe(0); // a cancelled one is never «ended»
  });
});

describe('refusals', () => {
  it('a start in the past, the same rule twice, an unknown rule, too few or too many days, the engine OFF — each refused in Arabic and nothing written', async () => {
    const w = world();
    for (const over of [{ startDate: '2026-11-30' }, { ruleBId: 'src-a' }, { ruleBId: 'nope' }, { days: 1 }, { days: 40 }]) {
      const res = await start(w, over);
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(String(res.body.errorAr)).toMatch(/[؀-ۿ]/);
    }
    expect(stored(w).current.experiments).toBeUndefined();
    w.switchEngine(false);
    expect((await start(w)).status).toBe(409);
    expect(stored(w).current.experiments).toBeUndefined();
  });
});
