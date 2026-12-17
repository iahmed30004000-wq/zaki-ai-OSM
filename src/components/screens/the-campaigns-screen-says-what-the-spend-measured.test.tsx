// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * F-34 · A-110 — THE CAMPAIGNS SCREEN DRAWS WHAT THE SERVER MEASURED FOR THE DAYS ON SCREEN.
 *
 *   • A typed campaign on «اليوم»: «أُنفق» and «الفرق» are «—», and the line under them says why — never a 0, never a red loss.
 *   • A linked campaign read from a later day: «منذ …» under its spend, and under the header's; pulled during the day: «حتى HH:MM».
 *   • A linked campaign past its account's last pull: «—» and «لسا ما انسحب بعد يوم …».
 *   • A spend in another currency than the store's is drawn in its own, never under the store's code; «—» never carries a code.
 *   • The edit form offers back the figure STORED on the campaign, not the period's «—»: saving a typed campaign opened on «اليوم»
 *     must not write 0 (or today's spend) over its total.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => Promise<void>) => {
    React.useEffect(() => {
      void load();
    }, [load]);
  },
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    currentUser: { id: 'u1', name: 'م', role: 'MODERATOR', status: 'ACTIVE', permissions: ['campaigns.view', 'campaigns.manage'] },
  }),
}));

import { CampaignsScreen } from './CampaignsScreen';

const base = {
  platform: 'META', status: 'ACTIVE', adAccount: null, lastSyncAt: null,
  startDate: '2026-10-01T00:00:00.000Z', endDate: null, notes: null,
  landingPage: null, product: null, productId: null, ranInWindow: true,
  funnel: { brought: 2, confirmed: 1, rejected: 0, delivered: 1, returned: 0, confirmationRate: 50, deliveryRate: 100 },
};
const typed = {
  ...base, id: 'c-typed', name: 'حملة يدوية', code: 'TYP111', spendSource: 'MANUAL', externalId: null,
  link: 'https://shop.example/?c=TYP111',
  money: { spend: null, revenue: 25, net: null, roas: null, costPerDelivered: null, costPerOrder: null },
  spendNote: { since: null, unknown: 'TYPED', currency: null },
  storedSpend: 300,
};
const pulled = {
  ...base, id: 'c-linked', name: 'حملة مربوطة', code: 'LNK222', spendSource: 'SYNCED', externalId: 'ext1',
  link: 'https://shop.example/?c=LNK222',
  money: { spend: 55, revenue: 80, net: 25, roas: 1.45, costPerDelivered: 55, costPerOrder: 27.5 },
  spendNote: { since: '2026-12-01', until: '06:00', pulledTo: null, unknown: null, currency: 'JOD' },
  storedSpend: 400,
};
const stale = {
  ...base, id: 'c-stale', name: 'حملة ما انسحبت', code: 'STL333', spendSource: 'SYNCED', externalId: 'ext2',
  link: 'https://shop.example/?c=STL333',
  money: { spend: null, revenue: 10, net: null, roas: null, costPerDelivered: null, costPerOrder: null },
  spendNote: { since: null, until: null, pulledTo: '2026-12-07', unknown: 'NOT_PULLED', currency: null },
  storedSpend: 90,
};
const dollars = {
  ...base, id: 'c-usd', name: 'حملة بالدولار', code: 'USD444', spendSource: 'SYNCED', externalId: 'ext3',
  link: 'https://shop.example/?c=USD444',
  money: { spend: 7, revenue: 30, net: null, roas: null, costPerDelivered: null, costPerOrder: null },
  spendNote: { since: null, until: null, pulledTo: null, unknown: 'MIXED_CURRENCY', currency: 'USD' },
  storedSpend: 70,
};
const totals = {
  spend: 55, revenue: 105, net: null, roas: null, costPerDelivered: null, costPerOrder: null, brought: 4, delivered: 2,
  spendMissing: 1, since: '2026-12-01', until: '06:00', currencies: null,
};

const calls: { url: string; method: string; body?: string }[] = [];
const fetchMock = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
  calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
  if (url.startsWith('/api/growth/campaigns?')) {
    return { ok: true, json: async () => ({ campaigns: [typed, pulled, stale, dollars], totals, currency: 'JOD', adAccounts: [], definitions: {} }) };
  }
  if (url.startsWith('/api/growth/campaigns/') && init?.method === 'PATCH') return { ok: true, json: async () => ({ success: true }) };
  if (url === '/api/landing-pages') return { ok: true, json: async () => ({ pages: [] }) };
  throw new Error(`unexpected fetch ${url}`);
});

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', fetchMock);
  apiJson.mockImplementation(async (url: string) => (url.startsWith('/api/products') ? { products: [] } : { success: true }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function mount() {
  render(<CampaignsScreen />);
  await screen.findByText('حملة يدوية');
  await act(async () => {});
}

describe('«أُنفق» on the campaigns screen', () => {
  it('says why a typed campaign has no spend for the period, and «منذ …» for one read from a later day', async () => {
    await mount();
    expect(screen.getByText('إنفاق مكتوب باليد: مجموعه تحت «كل الوقت»')).toBeTruthy();
    expect(screen.getByText('منذ 2026-12-01 · حتى 06:00')).toBeTruthy();
    expect(screen.getByText('لسا ما انسحب بعد يوم 2026-12-07')).toBeTruthy();
    expect(screen.getByText('بعملة USD: لا فرق ولا عائد مقابل JOD')).toBeTruthy();
    // The header: the known part, what it leaves out, and no difference worked out against part of the spend.
    expect(screen.getByText(/بلا 1 حملة لا يُعرف إنفاقها بهذه المدة · منذ 2026-12-01 · حتى 06:00/)).toBeTruthy();
    // «—» stands alone: no currency beside a figure that is not there.
    expect(screen.queryByText('— JOD'), '«—» مع عملة').toBeNull();
  });

  it('draws a spend in another currency in its own', async () => {
    await mount();
    const cell = screen.getByText('بعملة USD: لا فرق ولا عائد مقابل JOD').parentElement!;
    const figure = cell.children[1].textContent ?? '';
    expect(figure, 'إنفاق بالدولار تحت رمز الدينار').toMatch(/^7(\.00)?USD$/);
  });

  it('the edit form offers back the stored total, and saving sends it — not the period’s «—»', async () => {
    await mount();
    await act(async () => {
      fireEvent.click(screen.getAllByLabelText('تعديل')[0]);
    });
    const spend = document.querySelector('input[type="number"]') as HTMLInputElement;
    expect(spend.value, 'النموذج عرض إنفاق المدة بدل المخزّن').toBe('300');
    await act(async () => {
      fireEvent.click(screen.getByText('احفظ'));
    });
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PATCH')!.body!).spend).toBe('300');
  });
});
