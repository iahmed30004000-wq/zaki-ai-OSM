import { describe, expect, it, vi } from 'vitest';
import { RETURNS_MODE, claimableWhere } from '@/lib/confirmation-queue';
import { BASKET_KEYS, basketFilter, basketsFor, narrowing } from '@/lib/queue-baskets';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE BASKETS ARE THE POOL, CUT (P6, the queue screen).
 *
 *  1. Every basket of every mode stands on the pull's own pool (`claimableWhere`: open, nobody holds it, not shipped, no win-back list row, no open issue) — read through the
 *     very predicates the card's number is counted over, so a number and its rows cannot disagree.
 *  2. The plan OFF has fresh · returned · due · postponed; the plan ON has fresh · promise · retry · rest · postponed. A basket of the other mode does not exist (null).
 *  3. The plan's `rest` is the pool minus the other three (NOT of each) and `promise`/`retry` carry the ids of the dated scan — nothing is lost and nothing is counted twice.
 *  4. The search and the status add AND-clauses and nothing else; an empty search and no status add nothing.
 * Blockers: no money, no order creation, no migration, no write.
 * ═══════════════════════════════════════════════════════════════════════
 */

const scope = { companyId: 'c1', storeId: 's1' };
const NOW = new Date('2026-12-06T10:00:00Z');
const PLAN = { ...RETURNS_MODE, cadence: { since: new Date('2026-11-10T08:00:00Z') } } as never;
const OFF = null;

const fake = (scan: Array<Record<string, unknown>> = []) => ({ order: { findMany: vi.fn(async () => scan) } }) as never;
const text = (v: unknown) => JSON.stringify(v);

describe('which baskets exist', () => {
  it('plan off: three and the postponed; plan on: four and the postponed', () => {
    expect(basketsFor(false)).toEqual(['fresh', 'returned', 'due', 'postponed']);
    expect(basketsFor(true)).toEqual(['fresh', 'promise', 'retry', 'rest', 'postponed']);
  });

  it.each(BASKET_KEYS)('%s: exists exactly in the mode that has it', async (key) => {
    expect((await basketFilter(fake(), scope, NOW, OFF, key)) !== null).toBe(basketsFor(false).includes(key));
    expect((await basketFilter(fake(), scope, NOW, PLAN, key)) !== null).toBe(basketsFor(true).includes(key));
  });
});

describe('every basket stands on the pool', () => {
  const pool = claimableWhere(scope);
  it.each([
    ['plan off', OFF, basketsFor(false)],
    ['plan on', PLAN, basketsFor(true)],
  ] as const)('%s', async (_n, mode, keys) => {
    for (const key of keys) {
      const f = await basketFilter(fake(), scope, NOW, mode, key);
      const t = text(f);
      expect(t, key).toContain('"claimedById":null');
      expect(t, key).toContain('"shippingStatus":"NOT_READY"');
      expect(t, key).toContain('"issues":{"none":{"status":"OPEN"}}');
      expect(t, key).not.toMatch(/CONFIRMED|CANCELLED|REJECTED/);
      expect(t, key).toContain('"companyId":"c1"');
      void pool;
    }
  });
});

describe('the plan’s four partition the pool', () => {
  it('«رest» excludes the others and the dated scan’s ids are the promise and the retry', async () => {
    const dated = [
      { id: 'p1', confirmationStatus: 'FOLLOW_UP_REQUIRED', postponedUntil: null, nextFollowUpAt: new Date(NOW.getTime() - 7_200_000), contactAttempts: [], _count: { contactAttempts: 0 } },
      { id: 'r1', confirmationStatus: 'POSTPONED', postponedUntil: new Date(NOW.getTime() - 3_600_000), nextFollowUpAt: null, contactAttempts: [{ createdAt: new Date(NOW.getTime() - 1_800_000) }], _count: { contactAttempts: 0 } },
    ];
    const promise = await basketFilter(fake(dated), scope, NOW, PLAN, 'promise');
    const retry = await basketFilter(fake(dated), scope, NOW, PLAN, 'retry');
    const rest = await basketFilter(fake(dated), scope, NOW, PLAN, 'rest');
    // the ids are ANDed with the pool again, so a race with a claim cannot put an owned order in a list
    expect(text(promise)).toContain('"id":{"in":["p1"]}');
    expect(text(promise)).toContain('"claimedById":null');
    expect(text(retry)).toContain('"id":{"in":["r1"]}');
    expect(text(retry)).not.toContain('"p1"');
    // rest = the pool, NOT fresh, NOT retry, NOT promise
    const r = rest as { AND: Array<Record<string, unknown>> };
    expect(r.AND).toHaveLength(4);
    expect(r.AND.slice(1).every((c) => 'NOT' in c)).toBe(true);
    expect(text(r.AND[3])).toContain('"p1"');
  });
});

describe('the search and the status', () => {
  it('nothing typed, nothing added', () => {
    expect(narrowing(null, null)).toEqual({});
    expect(narrowing('   ', '')).toEqual({});
  });
  it('a word is an order number, a name (case ignored) or a phone; a status is one clause; both are ANDed', () => {
    const n = narrowing(' ORD-7 ', 'NO_ANSWER') as { AND: Array<Record<string, unknown>> };
    expect(n.AND).toHaveLength(2);
    expect(text(n.AND[0])).toContain('"mode":"insensitive"');
    expect(text(n.AND[0])).toContain('"phone":{"contains":"ORD-7","mode":"insensitive"}');
    expect(n.AND[1]).toEqual({ confirmationStatus: 'NO_ANSWER' });
  });
  it('a long search is cut', () => {
    expect(text(narrowing('x'.repeat(500), null))).not.toContain('x'.repeat(61));
  });
});
