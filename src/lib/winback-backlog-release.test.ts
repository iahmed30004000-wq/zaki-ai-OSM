import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE2e — `releaseBacklogForStore`, the automatic backlog release. The planner is the REAL one; the reads, the quote, the creator and the ledger's storage are stand-ins that record
 * what they were asked. Pinned: nothing before the store's LOCAL time · oldest-first over the WHOLE ready view (no N-days window) · at most `max` a local day across ticks, read from
 * the ledger · the clamp of one run (BULK_MAX) · the destination (pool / private lists / nobody) · the creator is asked exactly as the auto-drop asks it (discount 0) ·
 * store-local time across zones and a DST day · a failed order is retried by the next tick, never counted.
 */
const m = vi.hoisted(() => ({
  release: null as { time: string; max: number } | null,
  pool: false,
  lines: [] as { localDate: string; released: number; drained: boolean }[],
  readCandidates: vi.fn(),
  customersWithALiveOrder: vi.fn(),
  customerWinbackVerdicts: vi.fn(),
  offerQuoter: vi.fn(),
  offerOne: vi.fn(),
  handToList: vi.fn(),
  where: vi.fn(),
}));

vi.mock('./db', () => ({ db: { country: { findUnique: async () => ({ orderPrefix: 'JO' }) } } }));
vi.mock('./product-fixed-cost', () => ({ fixedCostsOf: async () => new Map() }));
vi.mock('./winback-rule', async () => ({ winbackRule: async () => (await import('./winback')).DEFAULT_WINBACK_RULE }));
vi.mock('./winback-filters', async (orig) => ({
  ...(await orig<typeof import('./winback-filters')>()),
  baseWhere: (...a: unknown[]) => ({ base: a.length }),
  viewWhere: (...a: unknown[]) => (m.where(...a), { view: a[0] }),
}));
vi.mock('./winback-customer', () => ({ customerWinbackVerdicts: m.customerWinbackVerdicts }));
vi.mock('./winback-bulk', async (orig) => ({ ...(await orig<typeof import('./winback-bulk')>()), readCandidates: m.readCandidates, customersWithALiveOrder: m.customersWithALiveOrder }));
vi.mock('./winback-private-list', () => ({ handToList: m.handToList }));
vi.mock('./winback-creator', () => ({ offerOne: m.offerOne }));
vi.mock('./winback-quote', () => ({ offerQuoter: m.offerQuoter }));
vi.mock('./winback-shared-pool', () => ({ sharedPoolOn: async () => m.pool }));
vi.mock('./winback-backlog-release-switch', () => ({ backlogReleaseOf: async () => m.release }));
vi.mock('./winback-backlog-ledger', () => ({
  releaseDay: async (_s: unknown, localDate: string) => ({
    released: m.lines.filter((l) => l.localDate === localDate).reduce((n, l) => n + l.released, 0),
    drained: m.lines.some((l) => l.localDate === localDate && l.drained),
  }),
  writeReleaseLine: async (_s: unknown, line: { localDate: string; released: number; drained: boolean }) => void m.lines.push(line),
}));

import { BACKLOG_RELEASE_ACTOR_AR, localDateOf, reachedLocalTime, releaseBacklogForStore } from './winback-backlog-release';

const policy = { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' as const }], discounts: [] };
const store = (timezone: string) => ({ id: 's1', companyId: 'c1', countryId: 'k1', country: { minorUnit: 2, currencyCode: 'JOD', timezone, workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] } });
const takers = [{ id: 'a1', listOpen: 0 }, { id: 'a2', listOpen: 0 }];
const cand = (n: number, customer = `cu${n}`) => ({ orderId: `o${n}`, orderNumber: `N${n}`, customerId: customer, currency: 'JOD', lines: [{ productId: 'p1', quantity: 1, freeQuantity: 0 }], oldCost: 5, unitCost: 5 });
/** `n` candidates the reader hands out oldest first, skipping the ones a previous tick already raised (they are no longer in the ready view). */
const raised = new Set<string>();
const backlog = (n: number) => Array.from({ length: n }, (_, i) => cand(i + 1));

beforeEach(() => {
  vi.clearAllMocks();
  raised.clear();
  m.release = { time: '09:00', max: 100 };
  m.pool = true;
  m.lines.length = 0;
  m.readCandidates.mockResolvedValue([]);
  m.customersWithALiveOrder.mockResolvedValue(new Set());
  m.customerWinbackVerdicts.mockResolvedValue(new Map());
  m.offerQuoter.mockResolvedValue(() => ({ ok: true, price: 9, pieces: 1, oldPieces: 1 }));
  m.offerOne.mockImplementation(async (_c: unknown, a: { orderId: string }) => {
    raised.add(a.orderId);
    return { ok: true, body: { order: { id: `new-${a.orderId}` } } };
  });
  m.handToList.mockResolvedValue(true);
});

const serve = (all: ReturnType<typeof cand>[]) => m.readCandidates.mockImplementation(async () => all.filter((c) => !raised.has(c.orderId)));
const AMMAN_MORNING = new Date('2026-12-01T07:30:00Z'); // 10:30 in Amman (+03)

describe('the clock', () => {
  it('before the configured local time: nothing is read, nothing raised, nothing written', async () => {
    serve(backlog(5));
    const out = await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date('2026-12-01T05:59:00Z')); // 08:59 local
    expect(out).toEqual({ released: 0, noteAr: null });
    expect(m.readCandidates).not.toHaveBeenCalled();
    expect(m.offerOne).not.toHaveBeenCalled();
    expect(m.lines).toEqual([]);
  });

  it('at the configured local time: releases', async () => {
    serve(backlog(3));
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date('2026-12-01T06:00:00Z'))).released).toBe(3); // 09:00 local
  });

  it('a store AHEAD of the server clock and one BEHIND it, the same instant: each reads its own day', async () => {
    const instant = new Date('2026-12-01T20:00:00Z'); // Tokyo 05:00 on the 2nd; Honolulu 10:00 on the 1st
    expect(localDateOf(instant, 'Asia/Tokyo')).toBe('2026-12-02');
    expect(localDateOf(instant, 'Pacific/Honolulu')).toBe('2026-12-01');
    serve(backlog(2));
    expect((await releaseBacklogForStore(store('Asia/Tokyo'), policy, takers, instant)).released).toBe(0);
    const honolulu = await releaseBacklogForStore(store('Pacific/Honolulu'), policy, takers, instant);
    expect(honolulu.released).toBe(2);
    expect(m.lines).toEqual([expect.objectContaining({ localDate: '2026-12-01', released: 2 })]);
  });

  it('DST spring-forward day (02:30 does not exist in New York): released at the first local moment after it, once', async () => {
    m.release = { time: '02:30', max: 100 };
    serve(backlog(4));
    expect(reachedLocalTime(new Date('2026-03-08T06:59:00Z'), 'America/New_York', '02:30')).toBe(false); // 01:59 EST
    expect((await releaseBacklogForStore(store('America/New_York'), policy, takers, new Date('2026-03-08T06:59:00Z'))).released).toBe(0);
    expect((await releaseBacklogForStore(store('America/New_York'), policy, takers, new Date('2026-03-08T07:00:00Z'))).released).toBe(4); // 03:00 EDT
    expect(m.lines[0]?.localDate).toBe('2026-03-08');
  });

  it('DST fall-back day (01:15 happens twice): released the first time, the repeated hour releases nothing more', async () => {
    m.release = { time: '01:15', max: 3 };
    serve(backlog(10));
    expect((await releaseBacklogForStore(store('America/New_York'), policy, takers, new Date('2026-11-01T05:20:00Z'))).released).toBe(3); // 01:20 EDT
    expect((await releaseBacklogForStore(store('America/New_York'), policy, takers, new Date('2026-11-01T06:20:00Z'))).released).toBe(0); // 01:20 EST
    expect(m.lines.filter((l) => l.released > 0)).toHaveLength(1);
  });
});

describe('the order of the release (the owner’s option)', () => {
  it('«NEWEST» reads the backlog newest first; «OLDEST» and a store that never set it read oldest first', async () => {
    serve(backlog(3));
    m.release = { time: '09:00', max: 3, order: 'NEWEST' } as never;
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    expect(m.readCandidates.mock.calls[0]?.[2]).toBe('newest');
    m.readCandidates.mockClear();
    m.lines.length = 0;
    m.release = { time: '09:00', max: 3, order: 'OLDEST' } as never;
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    expect(m.readCandidates.mock.calls[0]?.[2]).toBe('oldest');
  });
});

describe('the day’s amount', () => {
  it('releases at most `max`, OLDEST first, and a second tick the same local day does nothing more', async () => {
    m.release = { time: '09:00', max: 3 };
    serve(backlog(10));
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING)).released).toBe(3);
    expect(m.offerOne.mock.calls.map((c) => c[1].orderId)).toEqual(['o1', 'o2', 'o3']);
    expect(m.readCandidates.mock.calls[0]?.[2]).toBe('oldest');
    m.readCandidates.mockClear();
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + 900_000))).released).toBe(0);
    expect(m.readCandidates).not.toHaveBeenCalled();
    expect(m.lines).toEqual([expect.objectContaining({ localDate: '2026-12-01', released: 3, remainingForToday: 0, drained: false })]);
  });

  it('the NEXT local day releases the next batch', async () => {
    m.release = { time: '09:00', max: 3 };
    serve(backlog(10));
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    const next = await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + 86_400_000));
    expect(next.released).toBe(3);
    expect(m.offerOne.mock.calls.map((c) => c[1].orderId)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6']);
  });

  it('a `max` above one run’s clamp is released over several ticks of the same day, and the day’s total is exactly `max`', async () => {
    m.release = { time: '09:00', max: 450 };
    serve(backlog(1000));
    const counts: number[] = [];
    for (let i = 0; i < 5; i++) counts.push((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + i * 900_000))).released);
    expect(counts).toEqual([200, 200, 50, 0, 0]);
    expect(raised.size).toBe(450);
  });

  it('a restart mid-day (nothing in memory) does not release again: the count is the ledger’s', async () => {
    m.release = { time: '09:00', max: 5 };
    serve(backlog(20));
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    // A restart keeps nothing but the ledger: a later tick has no memory of the first, only the line.
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + 3_600_000))).released).toBe(0);
    expect(raised.size).toBe(5);
  });

  it('the whole ready view is read — no N-days window — and the refusals are intact', async () => {
    const list = [cand(1, 'same'), cand(2, 'same'), cand(3, 'twice'), cand(4, 'live'), cand(5, 'noquote'), cand(6, 'fine'), cand(7, 'late')];
    serve(list);
    m.customerWinbackVerdicts.mockResolvedValue(new Map([['twice', { eligible: false, code: 'CUSTOMER_CANCELLED_TWICE', reason: 'x' }]]));
    m.customersWithALiveOrder.mockImplementation(async (_s: unknown, ids: string[]) => (ids.length === 1 ? new Set(ids.filter((i) => i === 'late')) : new Set(['live'])));
    m.offerQuoter.mockResolvedValue((c: { customerId: string }) => (c.customerId === 'noquote' ? { ok: false, code: 'NO_WINBACK_OFFER' } : { ok: true, price: 9, pieces: 1, oldPieces: 1 }));
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING)).released).toBe(2);
    expect(m.offerOne.mock.calls.map((c) => c[1].orderId)).toEqual(['o1', 'o6']);
    expect(m.where.mock.calls.map((c) => c[0])).toEqual(['ready']);
    for (const c of m.offerOne.mock.calls) {
      expect(c[1]).toEqual({ orderId: expect.any(String), discount: 0, note: BACKLOG_RELEASE_ACTOR_AR });
      expect(c[0].user).toEqual({ id: null, name: BACKLOG_RELEASE_ACTOR_AR });
    }
  });

  it('when everything left is refused the day is marked drained (no rescan every tick) — and a day with no candidates too', async () => {
    serve([cand(1, 'live')]);
    m.customersWithALiveOrder.mockResolvedValue(new Set(['live']));
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    expect(m.lines).toEqual([expect.objectContaining({ released: 0, drained: true })]);
    m.readCandidates.mockClear();
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + 900_000));
    expect(m.readCandidates).not.toHaveBeenCalled();
  });
});

describe('the destination', () => {
  it('pool ON: raised through the creator, handed to no list, `pool` in the line', async () => {
    serve(backlog(3));
    await releaseBacklogForStore(store('Asia/Amman'), policy, [], AMMAN_MORNING);
    expect(m.offerOne).toHaveBeenCalledTimes(3);
    expect(m.handToList).not.toHaveBeenCalled();
    expect(m.lines[0]).toMatchObject({ pool: true, released: 3 });
  });

  it('pool OFF: dealt evenly to the takers’ private lists', async () => {
    m.pool = false;
    serve(backlog(3));
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    expect(m.handToList.mock.calls.map((c) => [c[1].orderId, c[1].agentId])).toEqual([['new-o1', 'a1'], ['new-o2', 'a2'], ['new-o3', 'a1']]);
  });

  it('NEGATIVE: no pool and nobody takes win-back → nothing is read or raised, and it says why', async () => {
    m.pool = false;
    serve(backlog(3));
    const out = await releaseBacklogForStore(store('Asia/Amman'), policy, [], AMMAN_MORNING);
    expect(out.released).toBe(0);
    expect(out.noteAr).toMatch(/[؀-ۿ]/);
    expect(m.readCandidates).not.toHaveBeenCalled();
    expect(m.lines).toEqual([]);
  });
});

describe('the switch and the failures', () => {
  it('OFF (no setting): nothing at all — not even a read of the store', async () => {
    m.release = null;
    serve(backlog(3));
    expect(await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING)).toEqual({ released: 0, noteAr: null });
    expect(m.readCandidates).not.toHaveBeenCalled();
    expect(m.lines).toEqual([]);
  });

  it('OFF mid-way: the next tick stops, and what was raised is untouched', async () => {
    m.release = { time: '09:00', max: 2 };
    serve(backlog(10));
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    const made = m.offerOne.mock.calls.length;
    m.release = null;
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + 86_400_000));
    expect(m.offerOne.mock.calls.length).toBe(made);
  });

  it('a creator that fails or throws for one order never stops the next, is counted as failed, and is NOT counted as released — the next tick takes it again', async () => {
    m.release = { time: '09:00', max: 3 };
    serve(backlog(3));
    m.offerOne.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'P2002' }));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING)).released).toBe(2);
    quiet.mockRestore();
    expect(m.lines).toEqual([expect.objectContaining({ released: 2, failed: 1, remainingForToday: 1 })]);
    expect((await releaseBacklogForStore(store('Asia/Amman'), policy, takers, new Date(AMMAN_MORNING.getTime() + 900_000))).released).toBe(1);
    expect([...raised].sort()).toEqual(['o1', 'o2', 'o3']);
  });

  it('the ledger line carries counts and the local date only — no customer field', async () => {
    serve(backlog(2));
    await releaseBacklogForStore(store('Asia/Amman'), policy, takers, AMMAN_MORNING);
    expect(Object.keys(m.lines[0]).sort()).toEqual(['cancelledSeen', 'drained', 'failed', 'localDate', 'pool', 'released', 'remainingForToday'].sort());
  });
});
