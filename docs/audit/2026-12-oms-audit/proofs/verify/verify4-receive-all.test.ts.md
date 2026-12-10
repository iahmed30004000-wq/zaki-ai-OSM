# verify4-receive-all.test.ts

Written by the independent reader of the shipping and intake findings. Unlike the tests of the other folders this one **passes today**: it runs the real handler over a fake database and pins what the code does now (the behaviour the finding describes). After the fix its expectations are turned round.

Supports:

- **A-051** — «استلام الكل» receives what entered the list after she counted

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * verify4 — shipping-10: «استلام الكل» walks what the filter holds at the press. A PASS means the finding's claim about
 * today's behaviour holds. Fakes only.
 */

const { db, requireContext, receiveReturn, logAudit, pending } = vi.hoisted(() => ({
  db: { order: { findMany: vi.fn() } },
  requireContext: vi.fn(),
  receiveReturn: vi.fn(),
  logAudit: vi.fn(),
  pending: { ids: [] as string[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/return-receipt', () => ({ receiveReturn: (...a: unknown[]) => receiveReturn(...a), isReceiptRace: () => false }));
vi.mock('@/lib/warehouses', () => ({ reachesWarehouse: () => true }));

import { POST as receiveAll } from '@/app/api/ops/returns/receive-all/route';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'مالك تجريبي' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 3 } });
  logAudit.mockResolvedValue(undefined);
  receiveReturn.mockResolvedValue({ ok: true });
  db.order.findMany.mockImplementation(async () => pending.ids.map((id) => ({ id })));
});

describe('shipping-10', () => {
  it('she counted 40; 3 entered the pending list before the press; the door receives 43 and reads no count from the body', async () => {
    pending.ids = Array.from({ length: 43 }, (_, i) => uuid(i + 1)); // 40 she counted + 3 marked «رفض / ملغى» since
    const res = await receiveAll(
      new Request('http://localhost/x', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // the screen's body (`ReturnsScreen.tsx:659`) plus a count the schema does not know: it is dropped, not compared
        body: JSON.stringify({ view: 'pending', status: 'all', courier: 'all', age: 'all', barcode: 'all', countedAndInspected: true, cursor: null, expectedTotal: 40 }),
      })
    );
    const body = (await res.json()) as { received: number; nextCursor: string | null };
    expect(res.status).toBe(200);
    expect(body.received).toBe(43);
    expect(receiveReturn).toHaveBeenCalledTimes(43);
    // every parcel is received whole and sound, no fee — the words of the dialog
    expect(receiveReturn.mock.calls[42][1]).toMatchObject({ orderId: uuid(43), receivedQty: 'WHOLE', damagedQty: 0, chargeCourierFee: false });
    // the question asked of the database is the view's scope and the filters: no id list, no moment
    const where = db.order.findMany.mock.calls[0][0].where as Record<string, unknown>;
    expect(Object.keys(where).sort()).toEqual(['AND', 'companyId', 'returnReceipt', 'shippingStatus', 'storeId']);
    expect(JSON.stringify(where)).not.toContain('createdAt');
  });
});
```
