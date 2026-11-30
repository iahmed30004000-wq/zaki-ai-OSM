import { beforeEach, describe, expect, it, vi } from 'vitest';

/** THE SEATS' DOOR (stage 1, part B; inert): who may, what is refused with nothing written, and that a change stops the old rows instead of deleting them. */

type SeatRow = { id: string; companyId: string; storeId: string; kind: string; isActive: boolean; payload: unknown; effectiveTo?: Date | null };

const { state, db, tx, granted, logAudit } = vi.hoisted(() => {
  const state = { rows: [] as SeatRow[], center: undefined as Record<string, unknown> | undefined, desk: [] as { id: string; name: string }[], writes: [] as string[] };
  const confirmationRule = {
    findMany: async ({ where }: { where: Record<string, unknown> }) =>
      state.rows.filter((r) => r.companyId === where.companyId && r.storeId === where.storeId && r.kind === where.kind && r.isActive === where.isActive),
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<SeatRow> }) => {
      const hit = state.rows.filter((r) => r.companyId === where.companyId && r.storeId === where.storeId && r.kind === where.kind && r.isActive);
      for (const r of hit) Object.assign(r, data);
      if (hit.length) state.writes.push('updateMany');
      return { count: hit.length };
    },
    createMany: async ({ data }: { data: Omit<SeatRow, 'id' | 'isActive'>[] }) => {
      state.writes.push('createMany');
      for (const d of data) state.rows.push({ ...d, id: `row-${state.rows.length + 1}`, isActive: true });
      return { count: data.length };
    },
  };
  const company = { findUnique: async () => ({ settings: JSON.stringify({ confirmationCenter: state.center }) }) };
  const tx = { confirmationRule, company, $queryRaw: vi.fn(async () => []) };
  const db = { confirmationRule, company, $transaction: async (fn: (t: unknown) => unknown) => fn(tx) };
  return { state, db, tx, granted: new Set<string>(), logAudit: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { timezone: 'Asia/Amman' } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
  hasFullAccess: () => false,
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({
  readDeskBase: async () => state.desk.map((p) => ({ ...p, workFrom: 540, workTo: 1020, takesWinback: true, noAnswerHour: null, winbackHour: null })),
  readOfferPrices: async () => [],
}));

import { GET, PUT } from './route';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';

const seat = (turn: number, userId: string | null, over: Record<string, unknown> = {}) => ({ turn, userId, takesWinback: true, noAnswerHour: null, winbackHour: null, ...over });
const put = (seats: unknown) => PUT(new Request('http://localhost/x', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seats }) }));
const read = async () => (await (await GET()).json()).turnSeats;
const stored = (over: Record<string, unknown>) => ({
  v: 1,
  stores: { s1: { v: 1, current: { ...CENTER_SETTINGS_TODAY, ...over }, effectiveAt: '2026-11-01T06:00:00.000Z', savedAt: '2026-11-01T06:00:00.000Z', byUserId: 'owner', previous: [] } },
});

beforeEach(() => {
  vi.clearAllMocks();
  state.rows = [];
  state.writes = [];
  state.center = undefined;
  state.desk = [{ id: 'a', name: 'ألف' }, { id: 'b', name: 'باء' }];
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
});

describe('who', () => {
  it('reading needs confirmation.rules_view, saving confirmation.rules_edit — 403 with nothing written', async () => {
    granted.delete('confirmation.rules_edit');
    expect((await put([seat(1, 'a')])).status).toBe(403);
    granted.delete('confirmation.rules_view');
    expect((await GET()).status).toBe(403);
    expect(state.writes).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('names are answered only with users.view — in the desk and in a conflict’s sentence', async () => {
    granted.delete('users.view');
    expect(JSON.stringify(await read())).not.toContain('ألف');
    state.center = stored({ forced: { noAnswer: { start: '10:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } });
    const refused = await put([seat(1, 'a', { noAnswerHour: '07:00' })]);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(await refused.json())).not.toContain('ألف');
  });
});

describe('what is refused, with nothing written', () => {
  const nothing = () => {
    expect(state.writes).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
  };

  it('a bad arrangement (400)', async () => {
    const res = await put([seat(1, 'a'), seat(2, 'a')]);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_SEATS');
    nothing();
  });

  it('somebody who is not on this store’s desk (400)', async () => {
    const res = await put([seat(1, 'stranger')]);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('NOT_ON_DESK');
    nothing();
  });

  it('seats that contradict the settings in force (409, with the scope)', async () => {
    state.center = stored({ forced: { noAnswer: { start: '10:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null } });
    const res = await put([seat(1, 'a', { noAnswerHour: '07:00' })]);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'RULE_CONFLICTS', conflicts: [{ code: 'SLOT_OUTSIDE_WORK_HOURS', scopeAr: 'خاصة: ألف' }] });
    expect(tx.$queryRaw).toHaveBeenCalled();
    nothing();
  });

  it('settings this build cannot read are not judged as «today» (409)', async () => {
    state.center = { v: 9 };
    expect((await put([seat(1, 'a')])).status).toBe(409);
    nothing();
  });
});

describe('a change', () => {
  it('writes the seats, audits once, and the next change stops the old rows instead of deleting them', async () => {
    expect((await put([seat(2, 'b'), seat(1, 'a', { takesWinback: false })])).status).toBe(200);
    expect((await read()).seats).toEqual([seat(1, 'a', { takesWinback: false }), seat(2, 'b')]);

    expect((await put([seat(1, 'b', { takesWinback: false })])).status).toBe(200);
    expect(state.rows.map((r) => r.isActive)).toEqual([false, false, true]);
    expect(state.rows.filter((r) => !r.isActive).every((r) => r.effectiveTo instanceof Date)).toBe(true);
    expect((await read()).seats).toEqual([seat(1, 'b', { takesWinback: false })]);
    expect(logAudit).toHaveBeenCalledTimes(2);
    expect(logAudit.mock.calls[1][0]).toMatchObject({ action: 'CONFIRMATION_SEATS_CHANGED', entity: 'Store', entityId: 's1' });
  });

  it('the same arrangement again writes nothing', async () => {
    await put([seat(1, 'a')]);
    state.writes = [];
    logAudit.mockClear();
    expect((await put([seat(1, 'a')])).status).toBe(200);
    expect(state.writes).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
  });
});
