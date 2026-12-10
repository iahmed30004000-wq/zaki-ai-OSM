import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — the seven counters over «التوزيع» (Part 6)
 *
 *  1. `stageCounts` carries the seven (NEW · NO_ANSWER · DEFERRED_DUE · DEFERRED_LATER · WINBACK · RETURNED · WITH_AGENTS), asked of the filters WITHOUT the stage.
 *  2. `?stage=` narrows the list by exactly that counter's where; an unknown stage is a 400, never a silent «all».
 *  3. «مؤجل حان» and «مؤجل لاحقاً» are each other's opposite: a postponed order is in exactly one of them (a date that came, or none = due).
 *  4. «مرتجع» is the returned parcel's replacement (the pull's own RETURNS definition); «جديد» and «استرجاع» leave it out so it is counted once.
 *  5. Read-only, supervisor-only (the door's old rules stand), and no phone or address in any answer.
 *
 * Blockers: no money, no order creation, no migration, no write.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, state } = vi.hoisted(() => {
  const db = {
    order: { count: vi.fn(async (..._a: unknown[]) => 3), findMany: vi.fn(async (..._a: unknown[]) => [] as unknown[]), groupBy: vi.fn(async () => []) },
    product: { findMany: vi.fn(async () => []) },
    region: { findMany: vi.fn(async () => []) },
    deliveryProvider: { findMany: vi.fn(async () => []) },
    orderContactAttempt: { groupBy: vi.fn(async () => []) },
    attendanceMark: { findMany: vi.fn(async () => []) },
    $queryRaw: vi.fn(async () => []),
  };
  return { db, state: { keys: new Set<string>(['confirmation.supervise']) } };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: { id: 'u1', role: 'X', status: 'ACTIVE' },
    companyId: 'c1',
    storeId: 's1',
    countryId: 'k1',
    country: { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '18:00', weekendDays: [5] },
  }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!state.keys.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'u1' };
  },
  getPermissionScope: () => ({ scope: 'ALL_COMPANY' }),
  can: (_u: unknown, k: string) => state.keys.has(k),
}));
vi.mock('@/lib/rbac', () => ({ applyQueueFilter: (_u: unknown, where: Record<string, unknown>) => ({ ...where }) }));
vi.mock('@/lib/confirmation-center/store-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-center/store-settings')>()),
  readStoreCenter: vi.fn(async () => ({ doc: null, unreadable: false })),
}));
vi.mock('@/lib/confirmation-rule-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-rule-settings')>()),
  confirmationRuleOnce: () => async () => ({ steps: [1, 2, 3, 4] }),
}));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: vi.fn(async () => []) }));

import { GET } from './route';
import { bucketWhere, stageWhere, type Where } from './query';
import { STAGES } from '@/components/confirmation/distribution/list/model';

const ask = (qs = '') => GET(new Request(`http://x/api/confirmation/distribution/orders${qs}`));
const NOW = new Date('2026-12-10T10:00:00Z');
const scope = { companyId: 'c1', storeId: 's1' };
const ctx = { lastAttemptIds: [], forced: { noAnswer: false, winback: false } };

beforeEach(() => {
  vi.clearAllMocks();
  state.keys = new Set(['confirmation.supervise']);
});

describe('the door: stageCounts and ?stage=', () => {
  it('carries the seven counts, one per counter', async () => {
    const body = await (await ask()).json();
    expect(Object.keys(body.stageCounts)).toEqual([...STAGES]);
    // the page's total (1) + «all» and the seven chips (8) + six smart (6) + seven stages (7).
    expect(db.order.count).toHaveBeenCalledTimes(1 + 8 + 6 + 7);
  });

  it('?stage= narrows the page and the total, but the seven counts are asked WITHOUT it', async () => {
    await ask('?stage=DEFERRED_DUE');
    const asked = db.order.count.mock.calls.map((c) => JSON.stringify(c[0]));
    const chosen = asked[0];
    expect(chosen).toContain('postponedUntil');
    // the first count is the narrowed total; at least one count (the «all» one) is not narrowed by the date split.
    expect(asked.slice(1).some((w) => !w.includes('"lte"') || !w.includes('postponedUntil'))).toBe(true);
    expect(JSON.stringify(db.order.findMany.mock.calls[0][0])).toContain('postponedUntil');
  });

  it('an unknown stage is a 400 and nothing is read', async () => {
    const res = await ask('?stage=NOPE');
    expect(res.status).toBe(400);
    expect(db.order.count).not.toHaveBeenCalled();
  });

  it('a confirmation agent still gets 403 with no read', async () => {
    state.keys = new Set(['confirmation.pull']);
    const res = await ask('?stage=NEW');
    expect(res.status).toBe(403);
    expect(db.order.count).not.toHaveBeenCalled();
  });
});

/** A tiny evaluator for the date parts of a where — enough to prove the two deferred counters are opposites. */
function matches(where: Where, row: { postponedUntil: Date | null; nextFollowUpAt: Date | null }): boolean {
  const w = where as Record<string, unknown>;
  return Object.entries(w).every(([k, v]) => {
    if (k === 'OR') return (v as Where[]).some((x) => matches(x, row));
    if (k === 'AND') return (v as Where[]).every((x) => matches(x, row));
    if (k !== 'postponedUntil' && k !== 'nextFollowUpAt') return true; // status parts are not under test here
    const have = row[k];
    if (v === null) return have === null;
    const f = v as { lte?: Date; gt?: Date };
    if (have === null) return false;
    return (f.lte ? have <= f.lte : true) && (f.gt ? have > f.gt : true);
  });
}

describe('«مؤجل حان» and «مؤجل لاحقاً» split the postponed orders', () => {
  const hour = 3_600_000;
  const rows = [
    { name: 'date came', postponedUntil: new Date(NOW.getTime() - hour), nextFollowUpAt: null, due: true },
    { name: 'date later', postponedUntil: new Date(NOW.getTime() + hour), nextFollowUpAt: null, due: false },
    { name: 'no date at all', postponedUntil: null, nextFollowUpAt: null, due: true },
    { name: 'follow-up came', postponedUntil: null, nextFollowUpAt: new Date(NOW.getTime() - hour), due: true },
    { name: 'follow-up later', postponedUntil: null, nextFollowUpAt: new Date(NOW.getTime() + hour), due: false },
    { name: 'exactly now', postponedUntil: NOW, nextFollowUpAt: null, due: true },
  ];

  it.each(rows)('$name is in exactly one counter', (row) => {
    const due = matches(stageWhere('DEFERRED_DUE', NOW, scope, ctx), row);
    const later = matches(stageWhere('DEFERRED_LATER', NOW, scope, ctx), row);
    expect(due).toBe(row.due);
    expect(later).toBe(!row.due);
  });

  it('both are the postponed bucket and nothing wider', () => {
    for (const g of ['DEFERRED_DUE', 'DEFERRED_LATER'] as const) {
      expect(JSON.stringify(stageWhere(g, NOW, scope, ctx))).toContain(JSON.stringify(bucketWhere('POSTPONED')));
    }
  });
});

describe('«مرتجع» is counted once', () => {
  it('it is the returned parcel’s replacement, still open, in this store', () => {
    const w = JSON.stringify(stageWhere('RETURNED', NOW, scope, ctx));
    expect(w).toContain('"replaces"');
    expect(w).toContain('RETURNED');
    expect(w).toContain('"storeId":"s1"');
  });

  it('«جديد» and «استرجاع» leave the returned parcel’s replacement out', () => {
    for (const g of ['NEW', 'WINBACK'] as const) {
      const w = JSON.stringify(stageWhere(g, NOW, scope, ctx));
      expect(w).toContain('"replacesOrderId":null');
      expect(w).toContain('"NOT"');
    }
  });

  it('«بإيد البنات» is the smart filter itself, so its number is the same one', () => {
    expect(JSON.stringify(stageWhere('WITH_AGENTS', NOW, scope, ctx))).toContain('"claimedById":{"not":null}');
  });
});
