// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { repoFile, stripComments } from '@/lib/guard-source';
import { findRoute } from '@/lib/route-registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * A SCREEN ASKS ONLY WHAT ITS READER MAY READ (A-131, F-47).
 *
 * As the company admin, five screens each fired a read that always answered 403 — every visit, at both widths — and
 * the part stayed empty with no sentence, and the console logged an error each time:
 *
 *   «لوحة الأداء»            the month's commission estimate   GET /api/performance/commission-preview   payroll.view
 *   «الحملات»                the landing pages of the picker    GET /api/landing-pages                   landing_pages.view
 *   «بكسل الإعلانات»         «صفحات ذكي»                        GET /api/settings/pages-link             apps.manage + the owner
 *   «الذكاء الاصطناعي»       the installation's accounts        GET /api/settings/ai/system              the system administrator
 *   «سجل التدقيق»            the team leader's window          GET /api/audit/team-leader               the owner
 *
 * Each part is now mounted behind the same key its door asks, read from the session the shell already holds.
 * Part 1 is the guard: for each pair it reads the DOOR (so a door that changes its key turns this red) and the MOUNT
 * SITE (so a mount that stops asking it turns this red). Part 2 renders the parts that a test can draw, with and
 * without the key, and counts the requests.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  apiJson: vi.fn(),
  who: { permissions: [] as string[], role: 'CUSTOM' },
  mounted: { estimate: 0 },
}));

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => h.apiJson(...a) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ currentUser: { id: 'u1', name: 'م', role: h.who.role, status: 'ACTIVE', permissions: h.who.permissions }, t: {}, locale: 'ar' }),
}));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => unknown, opts?: { key?: unknown }) => {
    const latest = React.useRef(load);
    latest.current = load;
    React.useEffect(() => {
      void latest.current();
    }, [opts?.key]);
  },
}));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => vi.fn(async () => true), useAsk: () => vi.fn(), useTell: () => vi.fn(), ConfirmProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/performance/CommissionPreview', () => ({
  CommissionPreview: () => {
    h.mounted.estimate++;
    return null;
  },
}));

import { ScoreBoard } from '@/components/performance/ScoreBoard';
import { AuditScreen } from './AuditScreen';
import { CampaignsScreen } from './CampaignsScreen';

const code = (p: string) => stripComments(repoFile(p));

// ───────────────────────────── 1. the guard ─────────────────────────────

const PAIRS: Array<{ part: string; door: string; asks: RegExp[]; site: string; mounts: RegExp[] }> = [
  {
    part: 'the commission estimate',
    door: 'src/app/api/performance/commission-preview/route.ts',
    asks: [/requirePermission\('payroll\.view'\)/],
    site: 'src/components/screens/PerformanceScreen.tsx',
    mounts: [/<ScoreBoard [^>]*mayEstimate=\{userCan\(currentUser, 'payroll\.view'\)\}/],
  },
  {
    part: 'the estimate inside the board',
    door: 'src/app/api/performance/commission-preview/route.ts',
    asks: [/requirePermission\('payroll\.view'\)/],
    site: 'src/components/performance/ScoreBoard.tsx',
    mounts: [/\{mayEstimate !== false && <CommissionPreview \/>\}/],
  },
  {
    part: 'the landing pages of the campaigns picker',
    door: 'src/app/api/landing-pages/route.ts',
    asks: [/export async function GET[\s\S]*?requirePermission\('landing_pages\.view'\)/],
    site: 'src/components/screens/CampaignsScreen.tsx',
    mounts: [/const mayReadPages = userCan\(currentUser, 'landing_pages\.view'\);/, /if \(!mayReadPages\) return;\s*void fetch\('\/api\/landing-pages'\)/],
  },
  {
    part: '«صفحات ذكي»',
    door: 'src/app/api/settings/pages-link/route.ts',
    asks: [/requirePermission\('apps\.manage'\)/, /isOwner: hasFullAccess\(user\)/],
    site: 'src/app/(system)/(shell)/settings/tracking/page.tsx',
    mounts: [/\{can\(user, 'apps\.manage'\) && hasFullAccess\(user\) && <PagesLinkCard \/>\}/],
  },
  {
    part: 'the installation\'s AI accounts',
    door: 'src/app/api/settings/ai/system/route.ts',
    asks: [/if \(role === 'SUPER_ADMIN'\) return null;/],
    site: 'src/app/(system)/(shell)/settings/ai/page.tsx',
    mounts: [/<AiSettingsScreen installationAdmin=\{userHasFullAccess\(user\)\} \/>/],
  },
  {
    part: 'the installation\'s AI accounts, inside the screen',
    door: 'src/app/api/settings/ai/system/route.ts',
    asks: [/export async function GET/],
    site: 'src/components/screens/AiSettingsScreen.tsx',
    mounts: [/installationAdmin === false \? null : await fetch\('\/api\/settings\/ai\/system'\)/],
  },
  {
    part: 'the team leader\'s window',
    door: 'src/app/api/audit/team-leader/route.ts',
    asks: [/if \(!userHasFullAccess\(user\)\) throw/],
    site: 'src/app/(system)/(shell)/control/audit/page.tsx',
    mounts: [/<AuditScreen teamLeaderWindow=\{userHasFullAccess\(user\)\} \/>/],
  },
  {
    part: 'the team leader\'s window, inside the screen',
    door: 'src/app/api/audit/team-leader/route.ts',
    asks: [/userHasFullAccess/],
    site: 'src/components/screens/AuditScreen.tsx',
    mounts: [/\{teamLeaderWindow !== false && <TeamLeaderAudit \/>\}/],
  },
];

describe('the guard: each part asks the key its door asks', () => {
  for (const p of PAIRS) {
    it(`${p.part}: the door asks it, and the mount site asks the same`, () => {
      const door = code(p.door);
      for (const a of p.asks) expect(door, `${p.door} no longer asks ${a}`).toMatch(a);
      const site = code(p.site);
      for (const m of p.mounts) expect(site, `${p.site} mounts without asking ${m}`).toMatch(m);
    });
  }

  it('the AI page is itself behind settings.view, the other half of the installation door', () => {
    expect(code('src/app/api/settings/ai/system/route.ts')).toMatch(/requirePermission\('settings\.view'\)/);
    expect(findRoute('/settings/ai')?.permissions).toEqual(['settings.view']);
  });

  it('no other place mounts the five parts around the gate', () => {
    const offenders: string[] = [];
    for (const [tag, allowed] of [
      ['<CommissionPreview', 'src/components/performance/ScoreBoard.tsx'],
      ['<PagesLinkCard', 'src/app/(system)/(shell)/settings/tracking/page.tsx'],
      ['<TeamLeaderAudit', 'src/components/screens/AuditScreen.tsx'],
      ['<ScoreBoard', 'src/components/screens/PerformanceScreen.tsx'],
      ['<AiSettingsScreen', 'src/app/(system)/(shell)/settings/ai/page.tsx'],
      ['<AuditScreen', 'src/app/(system)/(shell)/control/audit/page.tsx'],
    ] as const) {
      for (const f of SOURCES) if (f !== allowed && code(f).includes(tag)) offenders.push(`${tag} in ${f}`);
    }
    expect(offenders).toEqual([]);
  });
});

const SOURCES = (() => {
  const root = process.cwd();
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) && !/\.test\.tsx$/.test(n) ? [relative(root, p).split(sep).join('/')] : [];
    });
  return walk(join(root, 'src'));
})();

// ───────────────────────────── 2. drawn, with and without the key ─────────────────────────────

const BOARD = { window: { start: '2026-12-01', end: '2026-12-31', period: 'MONTHLY' }, bars: { deliveryRate: 0.5, issuesRate: 0.1 }, minSample: 5, roles: [] };

beforeEach(() => {
  vi.clearAllMocks();
  h.mounted.estimate = 0;
  h.who = { permissions: [], role: 'CUSTOM' };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the board mounts the estimate only for payroll.view', () => {
  beforeEach(() => {
    h.apiJson.mockImplementation(async (url: string) => (url === '/api/performance/team' ? BOARD : {}));
  });
  it('mayEstimate={false}: no estimate is mounted, so its door is never asked', async () => {
    render(<ScoreBoard mayEstimate={false} />);
    await screen.findByText(/الأعلى أولاً/);
    expect(h.mounted.estimate).toBe(0);
  });
  it('mayEstimate={true}: the estimate is mounted', async () => {
    render(<ScoreBoard mayEstimate />);
    await screen.findByText(/الأعلى أولاً/);
    expect(h.mounted.estimate).toBe(1);
  });
});

describe('«سجل التدقيق» asks the team leader\'s door only for the owner', () => {
  const leaderAsks = () => h.apiJson.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith('/api/audit/team-leader'));
  beforeEach(() => {
    h.apiJson.mockImplementation(async () => ({ logs: [], pagination: { total: 0, page: 1, limit: 25, totalPages: 1 }, facts: { users: [], entities: [] } }));
  });
  it('teamLeaderWindow={false}: never asked', async () => {
    render(<AuditScreen teamLeaderWindow={false} />);
    await waitFor(() => expect(h.apiJson).toHaveBeenCalled());
    await act(async () => {});
    expect(leaderAsks()).toEqual([]);
  });
  it('teamLeaderWindow={true}: asked', async () => {
    render(<AuditScreen teamLeaderWindow />);
    await waitFor(() => expect(leaderAsks().length).toBeGreaterThan(0));
  });
});

describe('«الحملات» asks for the landing pages only with landing_pages.view', () => {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith('/api/growth/campaigns?')) {
      return { ok: true, json: async () => ({ campaigns: [], totals: { spend: 0, revenue: 0, net: 0, roas: null, costPerDelivered: null, costPerOrder: null, brought: 0, delivered: 0 }, currency: 'USD', adAccounts: [], definitions: {}, insights: null }) };
    }
    if (url === '/api/landing-pages') return { ok: true, json: async () => ({ pages: [] }) };
    throw new Error(`unexpected fetch ${url}`);
  });
  const pageAsks = () => fetchMock.mock.calls.filter((c) => c[0] === '/api/landing-pages').length;
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    h.apiJson.mockImplementation(async (url: string) => (url.startsWith('/api/products') ? { products: [] } : { success: true }));
  });
  it('NEGATIVE: campaigns.view alone — the pages are never asked', async () => {
    h.who.permissions = ['campaigns.view', 'campaigns.manage'];
    render(<CampaignsScreen />);
    await screen.findByText('لا حملات بعد');
    await act(async () => {});
    expect(pageAsks()).toBe(0);
  });
  it('with landing_pages.view — asked once', async () => {
    h.who.permissions = ['campaigns.view', 'campaigns.manage', 'landing_pages.view'];
    render(<CampaignsScreen />);
    await screen.findByText('لا حملات بعد');
    await waitFor(() => expect(pageAsks()).toBe(1));
  });
});

describe('«الذكاء الاصطناعي» asks the installation\'s door only for the system administrator', () => {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/settings/ai') return { ok: true, json: async () => ({ settings: { provider: 'ANTHROPIC', model: 'm1', prompts: {}, promptHistory: {}, hasKey: true, intelligenceScopes: [], assistants: {}, spendCap: { dailyTokens: null, monthlyTokens: null } }, usage: null, providers: [], jobs: [], routes: {}, defaultRoute: null }) };
    if (url === '/api/settings/ai/system') return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => ({}) };
  });
  const systemAsks = () => fetchMock.mock.calls.filter((c) => c[0] === '/api/settings/ai/system').length;
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    h.apiJson.mockImplementation(async () => ({}));
    h.who.permissions = ['settings.view'];
  });
  it('installationAdmin={false}: never asked', async () => {
    const { AiSettingsScreen } = await import('./AiSettingsScreen');
    const { ToastProvider } = await import('@/components/ui/Toast');
    render(<ToastProvider><AiSettingsScreen installationAdmin={false} /></ToastProvider>);
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => c[0] === '/api/settings/ai')).toBe(true));
    await act(async () => {});
    expect(systemAsks()).toBe(0);
  });
  it('installationAdmin={true}: asked', async () => {
    const { AiSettingsScreen } = await import('./AiSettingsScreen');
    const { ToastProvider } = await import('@/components/ui/Toast');
    render(<ToastProvider><AiSettingsScreen installationAdmin /></ToastProvider>);
    await waitFor(() => expect(systemAsks()).toBe(1));
  });
});
