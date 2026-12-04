import { World, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Selection } from './model';

/**
 * RET PROOF — THE RETURNS BUCKET OF THE PULL. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected.
 *
 * A parcel the courier brought back and the desk received drops into its own bucket after the store's «returns after N days» (`winback.returnsAfterDays`), counted from the
 * receipt. What the pull hands her is the replacement the existing creator raised from it — never the returned order itself. With the setting absent the returns ride on the
 * win-back buckets as before and RETURNS deals nothing; the shared queue never sees a returned parcel or its replacement.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const ids = async (w: World, agent: string, n: number): Promise<(string | null)[]> => {
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) out.push((await w.pull(route, agent)).id);
  return out;
};

const policy = (returnsAfterDays?: number) => ({ afterDays: 14, reasons: [], discounts: [], ...(returnsAfterDays === undefined ? {} : { returnsAfterDays }) });
const olderThan3Days: Selection = { op: 'AND', items: [{ field: 'order.age', operator: 'olderThan', value: 3 * 1440 }] };

/** A store whose rules act: the returns have their own wait, the win-back pull is on. */
const world = (returnsAfterDays: number | null = 3, agents: string[] = ['a1']): World => {
  const w = new World(agents);
  w.setCenter({ winback: policy(returnsAfterDays ?? undefined) });
  w.switchWinbackRules(true);
  w.switchWinbackPull(true);
  return w;
};

describe('(i) a returned parcel + a rule «RETURNS older than 3 days» ⇒ she is handed the oldest return; the rule OFF / the engine OFF ⇒ nothing changes', () => {
  it('the oldest return first, never the returned order itself, with a history line that says so', async () => {
    const w = world();
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.returned({ id: 'r-9', returnedDaysAgo: 9 });
    w.returned({ id: 'r-2', returnedDaysAgo: 2 });
    w.setEngine([rule('returns-old', { then: [pullFrom(['RETURNS'])] })]);
    expect(await ids(w, 'a1', 4)).toEqual(['r-9', 'r-5', 'r-2', null]);
    expect(w.line('r-9')).toMatchObject({ why: 'WINBACK_RETURN', engine: { bucket: 'RETURNS', rules: ['returns-old'] } });
    expect(w.mem.row('order', 'r-9')).toMatchObject({ claimedById: 'a1', confirmationStatus: 'IN_PROGRESS' });
    // The returned parcel is untouched: no claim, no status, no shipping change.
    expect(w.mem.row('order', 'src-r-9')).toMatchObject({ claimedById: null, confirmationStatus: 'CONFIRMED', shippingStatus: 'RETURNED' });
    expect(w.faults).toEqual([]);
  });

  it('«older than 3 days» counts from the return’s receipt, not from the order’s creation', async () => {
    const w = world();
    w.returned({ id: 'r-2', returnedDaysAgo: 2 }); // its source was made seven days ago — still not 3 days since the return
    w.returned({ id: 'r-4', returnedDaysAgo: 4 });
    w.setEngine([rule('older', { filters: olderThan3Days, then: [pullFrom(['RETURNS'])] })]);
    expect(await ids(w, 'a1', 2)).toEqual(['r-4', null]);
  });

  it('the rule off, then the engine off: the returns are not dealt (today’s pull has no returns bucket)', async () => {
    const w = world();
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.setEngine([rule('returns-old', { then: [pullFrom(['RETURNS'])] })]);
    w.switchRule('returns-old', false);
    expect((await w.pull(route, 'a1')).status).toBe(404);
    w.switchRule('returns-old', true);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).status).toBe(404);
    expect(w.mem.row('order', 'r-5').claimedById).toBeNull();
    w.switchEngine(true);
    expect((await w.pull(route, 'a1')).id).toBe('r-5');
  });

  it('with no «returns after N days» saved RETURNS deals nothing; the return stays in the win-back buckets as before', async () => {
    const w = world(null);
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.setEngine([rule('returns-old', { then: [pullFrom(['RETURNS'])] })]);
    expect((await w.pull(route, 'a1')).status).toBe(404);
    w.setEngine([rule('wb', { then: [pullFrom(['WINBACK_OLD', 'WINBACK_NEW'])] })]);
    expect((await w.pull(route, 'a1')).id).toBe('r-5');
    expect(w.line('r-5')).toMatchObject({ why: expect.stringMatching(/^WINBACK_(OLD|NEW)$/) });
  });
});

describe('(ii) the other buckets are unaffected, and a split win-back keeps its own rows', () => {
  it('NEW first, then the return; the win-back buckets no longer deal a return once it has its own bucket', async () => {
    const w = world();
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 60) });
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.winback({ id: 'wb-1', lostDaysAgo: 30 });
    w.mem.row('order', 'wb-1').winbackTerms = { v: 1, reason: 'PRICE', returned: false, productId: 'p1', selected: null };
    w.setEngine([rule('all', { then: [pullFrom(['NEW', 'WINBACK_OLD', 'WINBACK_NEW'])] })]);
    expect(await ids(w, 'a1', 3)).toEqual(['new-1', 'wb-1', null]); // the return is not a win-back row any more
    w.setEngine([rule('all', { then: [pullFrom(['NEW', 'RETURNS', 'WINBACK_OLD'])] })]);
    expect((await w.pull(route, 'a1')).id).toBe('r-5');
  });
});

describe('(iii) the refusals: closed-for-good · open issue · held by another are skipped', () => {
  it.each([
    ['a customer closed for good', 'closed-for-good'],
    ['a row with an open issue', 'open-issue'],
    ['a row somebody holds', 'held'],
  ] as const)('%s is skipped — the next return is dealt, else none', async (_name, state) => {
    const w = world();
    w.returned({ id: 'refused', returnedDaysAgo: 9, state });
    w.returned({ id: 'fine', returnedDaysAgo: 5 });
    w.setEngine([rule('returns', { then: [pullFrom(['RETURNS'])] })]);
    expect(await ids(w, 'a1', 2)).toEqual(['fine', null]);
  });

  it('a parcel that came back empty (a write-off) has no replacement bucket row: its replacement is not dealt', async () => {
    const w = world();
    w.returned({ id: 'lost', returnedDaysAgo: 9, written: 'off' });
    w.setEngine([rule('returns', { then: [pullFrom(['RETURNS'])] })]);
    expect((await w.pull(route, 'a1')).status).toBe(404);
  });

  it('an order already re-sent is not offered again: its replacement is the one row, and once she holds it nobody else is handed it', async () => {
    const w = world(3, ['a1', 'a2']);
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.setEngine([rule('returns', { then: [pullFrom(['RETURNS'])] })]);
    expect((await w.pull(route, 'a1')).id).toBe('r-5');
    expect((await w.pull(route, 'a2')).status).toBe(404);
  });
});

describe('(iv) never in the NEW queue', () => {
  it('the shared queue and its counts do not see a returned parcel or its replacement (`claimableWhere`)', async () => {
    const w = world();
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    const { readyToPullWhere, duePostponedWhere } = await import('@/lib/confirmation-queue');
    const counted = async (where: object) => (w.mem.client as unknown as { order: { count: (a: { where: object }) => Promise<number> } }).order.count({ where });
    expect(await counted({ ...readyToPullWhere(w.ids, 'a1', w.now), contactAttempts: { none: {} } })).toBe(0);
    expect(await counted(readyToPullWhere(w.ids, undefined, w.now))).toBe(0);
    expect(await counted(duePostponedWhere(w.ids, w.now))).toBe(0);
    // And the plain pull (no engine) hands her nothing from it.
    expect((await w.pull(route, 'a1')).status).toBe(404);
  });
});

describe('(v) the quota «20 returns» binds', () => {
  it('a quota of two: the third return waits', async () => {
    const w = world();
    for (const d of [9, 8, 7]) w.returned({ id: `r-${d}`, returnedDaysAgo: d });
    w.setEngine([
      rule('returns', {
        then: [pullFrom(['RETURNS']), { action: 'QUOTA', bucket: 'RETURNS', per: 'DAY', limit: 2 }],
      }),
    ]);
    const got = await ids(w, 'a1', 3);
    expect(got.slice(0, 2)).toEqual(['r-9', 'r-8']);
    expect(got[2]).toBeNull();
    expect(w.mem.row('order', 'r-7').claimedById).toBeNull();
  });
});

describe('(vi) the owner’s example validates and resolves', () => {
  it('«RETURNS · older than 3 days · 20 · tomorrow at 2 · oldest first · once» is a buildable rule', () => {
    // `rule()` runs the engine's own validator and throws on an invalid rule.
    const built = rule('owner-example', { filters: olderThan3Days, then: [pullFrom(['RETURNS']), { action: 'QUOTA', bucket: 'RETURNS', per: 'DAY', limit: 20 }] });
    expect(built.id).toBe('owner-example');
  });

  it('and it resolves: asked at the pull, she is handed a return older than 3 days under the quota of 20', async () => {
    const w = world();
    w.returned({ id: 'r-4', returnedDaysAgo: 4 });
    w.setEngine([rule('owner-example', { filters: olderThan3Days, then: [pullFrom(['RETURNS']), { action: 'QUOTA', bucket: 'RETURNS', per: 'DAY', limit: 20 }] })]);
    expect((await w.pull(route, 'a1')).id).toBe('r-4');
  });
});

describe('(vii) privacy: no customer in the sources that deal the returns', () => {
  it('the predicate, the pool pick and the engine’s window read no name, phone or address', () => {
    const root = join(__dirname, '../../../..');
    for (const file of ['src/lib/returns-from-courier.ts', 'src/lib/winback-pool-pull.ts', 'src/lib/confirmation-center/rules-engine/pull.ts']) {
      const text = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(text, file).not.toMatch(/fullName|rawPhone|\bphone\b|\baddress\b|deliveryAddress/i);
    }
  });
});
