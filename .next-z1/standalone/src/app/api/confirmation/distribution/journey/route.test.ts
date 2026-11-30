import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The journey door. What this holds: both keys are asked BEFORE anything is read (a negative test per guard); an order of another store
 * answers «not found»; a bad id is refused; the answer carries the order's journey and nothing of the order row beyond what it names.
 */
const { requirePermission, requireContext, assertOrderReadable, readJourney } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  requireContext: vi.fn(),
  assertOrderReadable: vi.fn(),
  readJourney: vi.fn(),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission }));
vi.mock('@/lib/geo-context', () => ({ requireContext }));
vi.mock('@/lib/rbac', () => ({ assertOrderReadable }));
vi.mock('./read', () => ({ readJourney }));

import { NextRequest } from 'next/server';
import { GET } from './route';

const ask = (query = '?orderId=o1') => GET(new NextRequest(`http://x/api/confirmation/distribution/journey${query}`));
const order = { id: 'o1', companyId: 'c1', orderNumber: 'N-1', confirmationStatus: 'NO_ANSWER', claimedById: 'u1', nextFollowUpAt: null, postponedUntil: null, customerPhone: '0790000000' };

let asked = 0;
beforeEach(() => {
  vi.resetAllMocks();
  requireContext.mockResolvedValue({ user: { id: `viewer-${++asked}` }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  assertOrderReadable.mockResolvedValue({ allowed: true, order });
  readJourney.mockResolvedValue({ orderId: 'o1' });
});

const deny = (key: string) =>
  requirePermission.mockImplementation(async (k: string) => {
    if (k === key) throw new Error(`Forbidden: missing required permission ${k}`);
    return {};
  });

describe('the guards', () => {
  it('without confirmation.supervise: 403, and nothing is read', async () => {
    deny('confirmation.supervise');
    expect((await ask()).status).toBe(403);
    expect(assertOrderReadable).not.toHaveBeenCalled();
    expect(readJourney).not.toHaveBeenCalled();
  });
  it('an agent (holds confirmation.supervise, not team.monitor): 403, and nothing is read', async () => {
    deny('team.monitor');
    expect((await ask()).status).toBe(403);
    expect(assertOrderReadable).not.toHaveBeenCalled();
    expect(readJourney).not.toHaveBeenCalled();
  });
  it('both keys are asked', async () => {
    await ask();
    expect(requirePermission.mock.calls.map((c) => c[0])).toEqual(['confirmation.supervise', 'team.monitor']);
  });
  it('another store’s or company’s order, or one that does not exist: 404, nothing read', async () => {
    assertOrderReadable.mockResolvedValue({ allowed: false, reason: 'NOT_FOUND' });
    expect((await ask()).status).toBe(404);
    expect(readJourney).not.toHaveBeenCalled();
    expect(assertOrderReadable).toHaveBeenCalledWith('o1', expect.anything(), { companyId: 'c1', storeId: 's1' });
  });
  it('a missing or absurd order id is refused before any read', async () => {
    expect((await ask('')).status).toBe(400);
    expect((await ask(`?orderId=${'x'.repeat(65)}`)).status).toBe(400);
    expect(assertOrderReadable).not.toHaveBeenCalled();
  });
});

describe('the answer', () => {
  it('hands the reader only the fields it needs of the order, never the customer', async () => {
    expect((await ask()).status).toBe(200);
    const given = readJourney.mock.calls[0][0];
    expect(Object.keys(given).sort()).toEqual(['claimedById', 'companyId', 'confirmationStatus', 'id', 'nextFollowUpAt', 'orderNumber', 'postponedUntil']);
    expect(JSON.stringify(given)).not.toContain('0790000000');
  });
});
