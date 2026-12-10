// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import React from 'react';

/**
 * «لوحة الأداء» IN FIVE PARTS, ONE BAR TO REACH EACH (the owner, 10/12: «بدي لوحة الأداء تكون احترافية جداً وقوية وشاملة وبسيطة»).
 *
 * It was eleven cards in one column with the people under the products. Now: الملخّص، الفريق، المنتجات، القنوات، الشحن —
 * each a section with its own heading, reached from a bar of anchors; the team moved above the products; and the cards that are a
 * second reading of one above them (the whole history's outcomes, the moderators' leaderboard, the loss reasons, the channel
 * scores) folded under «متقدم» — closed, but still in the page.
 */

const { apiFetch, apiJson } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

vi.mock('@/lib/api-client', async (orig) => ({
  ...(await orig<typeof import('@/lib/api-client')>()),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  apiJson: (...a: unknown[]) => apiJson(...a),
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    t: {},
    locale: 'ar',
    isRtl: true,
    currentUser: { id: 'u1', role: 'MANAGER', permissions: ['reports.view', 'team.monitor', 'insights.view'] },
  }),
}));
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => Promise<unknown>) => {
    const latest = React.useRef(load);
    latest.current = load;
    React.useEffect(() => {
      void latest.current();
    }, []);
  },
}));
vi.mock('@/components/ui/DateRange', () => ({
  todayRange: () => ({ from: '2026-12-10', to: '2026-12-10' }),
  DateRange: () => null,
}));
vi.mock('@/components/shell/ThemeDecor', () => ({ ThemeDecor: () => null }));
vi.mock('@/components/growth/ChannelScores', () => ({ ChannelScoresSection: () => <p>سكور القنوات هنا</p> }));
vi.mock('@/components/growth/IntelligenceStrip', () => ({ IntelligenceStrip: () => null }));
vi.mock('@/components/dashboard/LossPanel', () => ({ LossPanel: () => <p>أسباب الخسارة هنا</p> }));
vi.mock('@/components/dashboard/DetailsLinks', () => ({ BackToDashboardLink: () => null }));
vi.mock('@/components/performance/ScoreBoard', () => ({ ScoreBoard: () => null }));
vi.mock('@/components/performance/NoAnswerWatch', () => ({ NoAnswerWatch: () => null }));
vi.mock('@/components/performance/LandingAnalyticsTab', () => ({ LandingAnalyticsTab: () => null }));
vi.mock('@/components/performance/TeamPerformanceTable', () => ({
  TeamPerformanceTable: () => <p>جدول الفريق</p>,
}));
vi.mock('@/components/performance/AttributionTable', () => ({
  AttributionTable: ({ empty }: { empty: string }) => <p>{empty}</p>,
}));
vi.mock('@/components/ui/Money', () => ({ Money: ({ value }: { value: number }) => <span>{value}</span> }));

import { PerformanceScreen } from './PerformanceScreen';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ANALYTICS = {
  ordersCount: { total: 1 },
  rates: {},
  financials: {},
  rankings: {},
  productStats: [],
  moderatorLeaderboard: [],
  outcomes: { total: 3, outcomes: [{ key: 'DELIVERED', label: 'تم التسليم', count: 3, closed: true }] },
  vitals: { door: { delivered: 0, failed: 0, returned: 0, decided: 0, returnRate: null }, cost: { level: 'WITHHELD' } },
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  apiFetch.mockResolvedValue(json(200, ANALYTICS));
  apiJson.mockImplementation(async (url: string) => {
    if (url.includes('/confirmation/team')) return { employees: [], totals: {} };
    if (url.includes('/growth/attribution')) return { moderators: [], channels: [] };
    if (url.includes('/shipping/performance')) return { providers: [], collection: { level: 'OK' } };
    if (url.includes('/performance/team')) return { roles: [] };
    return {};
  });
});
afterEach(cleanup);

const PARTS = [
  ['perf-summary', 'الملخّص'],
  ['perf-team', 'الفريق'],
  ['perf-products', 'المنتجات'],
  ['perf-channels', 'القنوات'],
  ['perf-couriers', 'الشحن'],
];

describe('five parts', () => {
  it('a bar of five anchors, each to a section that is really on the page, in the order of the bar', async () => {
    const { container } = render(<PerformanceScreen />);
    const nav = await screen.findByRole('navigation', { name: 'أقسام لوحة الأداء' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => [a.getAttribute('href'), a.textContent])).toEqual(PARTS.map(([id, label]) => [`#${id}`, label]));
    const sections = [...container.querySelectorAll('section[id^="perf-"]')];
    expect(sections.map((s) => s.id)).toEqual(PARTS.map(([id]) => id));
    for (const [id, label] of PARTS) {
      expect(within(container.querySelector(`#${id}`) as HTMLElement).getByRole('heading', { level: 2 }).textContent).toBe(label);
    }
  });

  it('the team stands above the products', async () => {
    const { container } = render(<PerformanceScreen />);
    await screen.findByText('جدول الفريق');
    const team = container.querySelector('#perf-team')!;
    expect(within(team as HTMLElement).getByText('جدول الفريق')).toBeTruthy();
    expect(within(team as HTMLElement).getByText('أداء المودريتورية')).toBeTruthy();
    expect(within(container.querySelector('#perf-products') as HTMLElement).getByText('ربح كل منتج')).toBeTruthy();
    expect(within(container.querySelector('#perf-couriers') as HTMLElement).getByText('أداء شركات الشحن')).toBeTruthy();
  });
});

describe('the second readings fold — closed, and still in the page', () => {
  it('the whole history, the leaderboard, the loss reasons and the channel scores each sit in a closed «متقدم»', async () => {
    const { container } = render(<PerformanceScreen />);
    await screen.findByText('جدول الفريق');
    const folds = [...container.querySelectorAll('details[data-advanced-group]')] as HTMLDetailsElement[];
    const labels = folds.map((d) => d.querySelector('summary span')?.textContent);
    expect(labels).toEqual(['وين انتهت كل الطلبات', 'صدارة المودريتورز', 'أسباب خسارة الطلبات', 'تقييم القنوات']);
    expect(folds.every((d) => !d.open)).toBe(true);
    // Folded, not removed: what each holds is in the page.
    expect(within(folds[0]).getByText('حالات الطلبات — كل التاريخ')).toBeTruthy();
    expect(within(folds[2]).getByText('أسباب الخسارة هنا')).toBeTruthy();
    expect(within(folds[3]).getByText('سكور القنوات هنا')).toBeTruthy();
  });
});
