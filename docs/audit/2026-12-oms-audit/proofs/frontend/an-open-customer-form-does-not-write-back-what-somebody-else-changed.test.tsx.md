# an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-002** — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * AUDIT PROOF (frontend) — THE REFERENCE HOLE IN THE ORDER WINDOW'S «معلومات العميل».
 *
 * «تعديل» copies the customer's five fields into a draft ONCE (`openForm`, CustomerCard.tsx:111-131). The order window re-reads
 * the order whenever a sibling card saves (`OrderDetailModal.tsx:691-717` → `loadOrder` → `setOrder`), and the card is not
 * re-keyed, so the draft survives with the values it was opened with. «حفظ بيانات العميل» then sends
 *
 *     expectedVersion: order.version      ← the version of THIS moment (CustomerCard.tsx:214)
 *     customerAddress: form.address       ← the address read when the form was opened
 *
 * so the optimistic lock — the one thing that would have refused a stale draft — is handed the fresh version and passes, and
 * the address somebody (a colleague, a change request, the WhatsApp bot) wrote in between is written back to the old one.
 *
 * CORRECT, either way the fix goes: the save must not carry BOTH the fresh version AND a field the person never touched at
 * its old value. (Send the version the draft was read at and let the door refuse; or send only what she changed.)
 * It fails today. Fake values only.
 */

const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/hooks/useRegions', () => ({
  useRegions: () => ({ regions: [{ id: 'r1', name: 'عمّان' }], countryName: 'الأردن', currency: { code: 'JOD', minorUnit: 3 }, loading: false }),
}));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/context/AppContext', () => ({
  useAppOptional: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'CONFIRMATION_AGENT', permissions: ['orders.edit'] } }),
  useApp: () => ({ currentUser: { id: 'u1', status: 'ACTIVE', role: 'CONFIRMATION_AGENT', permissions: ['orders.edit'] }, t: (k: string) => k, locale: 'ar', isRtl: true }),
}));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => vi.fn(), useConfirm: () => vi.fn(), useTell: () => vi.fn() }));
vi.mock('@/components/orders/ContactButtons', () => ({ ContactButtons: () => null }));
vi.mock('@/components/orders/WholesaleSwitch', () => ({ WholesaleSwitch: () => null }));

import { CustomerCard } from '@/components/orders/CustomerCard';

const orderAt = (version: number, address: string) => ({
  id: 'o1',
  version,
  orderNumber: 'ORD-26-0001',
  // Not confirmed yet: the save goes straight to PATCH /api/orders/:id (the direct path).
  confirmationStatus: 'IN_PROGRESS',
  totalAmount: 25,
  regionId: 'r1',
  region: { id: 'r1', name: 'عمّان' },
  deliveryAddress: null,
  customer: { id: 'c1', fullName: 'زبون تجريبي', phone: '0790000001', rawPhone: '0790000001', altPhone: null, address, totalOrders: 1 },
});

function Window({ order }: { order: ReturnType<typeof orderAt> }) {
  return <CustomerCard order={order} canEdit onAcquireLock={() => {}} onSaved={() => {}} onOpenHistory={() => {}} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({}), clone: () => ({ json: async () => ({}) }) });
  apiJson.mockResolvedValue({});
});
afterEach(cleanup);

describe('«معلومات العميل» left open while the order changes under it', () => {
  it('does not write the old address back under the new version', async () => {
    // 1. She opens the order (version 3, address A) and presses «تعديل».
    const view = render(<Window order={orderAt(3, 'عمّان - العنوان القديم 1')} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /تعديل/ }));
    });
    const name = await screen.findByLabelText('اسم العميل');

    // 2. The order is re-read under the open form — a sibling card saved, so the window called `loadOrder` — and it comes back
    //    at version 4 with the address somebody else wrote in the meantime.
    view.rerender(<Window order={orderAt(4, 'عمّان - العنوان الجديد 2')} />);

    // 3. She fixes the NAME only, and saves.
    fireEvent.change(name, { target: { value: 'زبون تجريبي المصحّح' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /حفظ بيانات العميل/ }));
    });

    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    const [url, init] = apiFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/orders/o1');
    const sent = JSON.parse(String(init.body)) as { expectedVersion: number; customerAddress?: string };

    // The door is told «I read version 4» while being handed the address of version 3: it cannot refuse, and the new address is gone.
    const writesTheOldAddressUnderTheNewVersion = sent.expectedVersion === 4 && sent.customerAddress === 'عمّان - العنوان القديم 1';
    expect(writesTheOldAddressUnderTheNewVersion, JSON.stringify(sent)).toBe(false);
  });
});
```
