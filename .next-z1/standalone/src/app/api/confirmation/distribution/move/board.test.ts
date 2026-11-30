import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The columns: the queue + the agents on duty by the REAL attendance (last mark today = check-in); cards carry no customer data. */
const h = vi.hoisted(() => ({ marks: vi.fn(), orders: vi.fn(), groups: vi.fn(), desk: vi.fn(), store: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { attendanceMark: { findMany: h.marks }, order: { findMany: h.orders, groupBy: h.groups } } }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: h.desk }));
vi.mock('@/lib/confirmation-center/store-settings', () => ({ readStoreCenter: h.store, centerAt: () => ({ rule: { mode: 'RULES' } }) }));

import { readBoard } from './board';

const NOW = new Date('2026-11-30T10:00:00Z');
beforeEach(() => {
  vi.resetAllMocks();
  h.desk.mockResolvedValue([{ id: 'a1', name: 'A' }, { id: 'a2', name: 'B' }, { id: 'a3', name: 'C' }]);
  h.store.mockResolvedValue({ doc: null });
  h.marks.mockResolvedValue([
    { userId: 'a1', kind: 'CHECK_IN', at: new Date('2026-11-30T05:00:00Z') },
    { userId: 'a2', kind: 'CHECK_IN', at: new Date('2026-11-30T05:00:00Z') },
    { userId: 'a2', kind: 'CHECK_OUT', at: new Date('2026-11-30T08:00:00Z') },
  ]);
  h.orders.mockResolvedValue([
    { id: 'o1', orderNumber: 'N1', confirmationStatus: 'NEW', claimedById: null },
    { id: 'o2', orderNumber: 'N2', confirmationStatus: 'NO_ANSWER', claimedById: 'a1' },
  ]);
  h.groups.mockResolvedValue([{ claimedById: null, _count: { _all: 1 } }, { claimedById: 'a1', _count: { _all: 1 } }, { claimedById: 'a2', _count: { _all: 4 } }]);
});

describe('the board', () => {
  it('has the queue first, then only agents whose last mark today is a check-in', async () => {
    const b = await readBoard({ companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' }, now: NOW });
    expect(b.columns.map((c) => c.agentId)).toEqual([null, 'a1']);
    expect(b.mode).toBe('RULES');
  });
  it('puts each card in its holder’s column; a card is a number and a status only', async () => {
    const b = await readBoard({ companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' }, now: NOW });
    expect(b.columns[0].cards).toEqual([{ id: 'o1', orderNumber: 'N1', status: 'NEW' }]);
    expect(b.columns[1].cards.map((c) => c.id)).toEqual(['o2']);
  });
  it('says what an off-duty agent still holds instead of hiding it', async () => {
    const b = await readBoard({ companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' }, now: NOW });
    expect(b.heldOffDuty).toBe(4);
  });
  it('reads only the caller’s store, and only orders of the queue or of the desk', async () => {
    await readBoard({ companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' }, now: NOW });
    const where = h.orders.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: 'c1', storeId: 's1', OR: [{ claimedById: null }, { claimedById: { in: ['a1', 'a2', 'a3'] } }] });
  });
});
