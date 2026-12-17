import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NAV } from '@/lib/route-registry';
import { requiredChain } from '@/lib/permission-catalog';

/**
 * F-25 · A-083 — EVERY PAGE OF «المال» OPENS ON A KEY ITS OWN FIRST READ ACCEPTS.
 *
 * A page that opens for a key its first read refuses draws an empty, a «—» or a spinner where its content should be. For each
 * page of the money tab and each key that opens it (`route-registry`), the page's first read (the first `/api/…` its screen
 * asks) must accept that key — or the key must REQUIRE one the read accepts (`permission-catalog` › `requires`): the role and
 * exception doors refuse a key without what it requires (`newOrphanRefusal`), so whoever holds it holds that one too.
 *
 * The table below names each page's screen and its first read; the test reads both files, so a screen that starts with another
 * read, or a read that changes its key, fails here rather than in front of somebody. A page added to the tab without a line in the
 * table fails too.
 */

const ROOT = process.cwd();
const read = (path: string) => readFileSync(`${ROOT}/${path}`, 'utf8');

const PAGES: Record<string, { screen: string | null; firstRead: string | null; route: string | null }> = {
  '/finance/agents': { screen: 'src/components/screens/AgentCustodyScreen.tsx', firstRead: '/api/finance/agents', route: 'src/app/api/finance/agents/route.ts' },
  '/finance/collection': { screen: 'src/components/screens/finance/CollectionScreen.tsx', firstRead: '/api/finance/statements', route: 'src/app/api/finance/statements/route.ts' },
  '/finance/matching': { screen: 'src/components/screens/finance/MatchingScreen.tsx', firstRead: '/api/finance/statements', route: 'src/app/api/finance/statements/route.ts' },
  '/finance/closing': { screen: 'src/components/screens/finance/ClosingScreen.tsx', firstRead: '/api/finance/closing', route: 'src/app/api/finance/closing/route.ts' },
  '/finance/wallets': { screen: 'src/components/screens/finance/WalletsScreen.tsx', firstRead: '/api/finance/wallets', route: 'src/app/api/finance/wallets/route.ts' },
  '/finance/transfers': { screen: 'src/components/screens/finance/TransfersScreen.tsx', firstRead: '/api/finance/wallets', route: 'src/app/api/finance/wallets/route.ts' },
  '/finance/profit': { screen: 'src/components/screens/FinanceProfitScreen.tsx', firstRead: '/api/finance/profitability', route: 'src/app/api/finance/profitability/route.ts' },
  // The commission page's FIRST read is its rules; the month's money is the second read, and a refusal of it is said on its card
  // (F-25 · A-080, `the-commission-month-says-what-is-owed.test.tsx`).
  '/settings/commission': { screen: 'src/components/screens/CommissionSettingsScreen.tsx', firstRead: '/api/settings/commission', route: 'src/app/api/settings/commission/route.ts' },
  // «قواعد المال» is two cards, each asking its own key: the page itself reads nothing.
  '/finance/rules': { screen: 'src/components/screens/FinanceRulesScreen.tsx', firstRead: null, route: null },
};

/** The keys the GET of a route accepts: `requirePermission('k')` and `can(user, 'k')` inside it. */
function keysOfGet(route: string): Set<string> {
  const src = read(route);
  const start = src.indexOf('export async function GET');
  expect(start, `${route} has a GET`).toBeGreaterThanOrEqual(0);
  const next = src.indexOf('\nexport ', start + 1);
  const body = src.slice(start, next < 0 ? undefined : next);
  return new Set([...body.matchAll(/(?:requirePermission\(|can\(\w+, )'([\w.]+)'/g)].map((m) => m[1]));
}

const moneyTab = NAV.find((g) => g.key === 'finance')!;

describe('every page of «المال» opens on a key its own first read accepts', () => {
  it('every page of the tab has a line in the table', () => {
    expect(moneyTab.routes.map((r) => r.path).sort()).toEqual(Object.keys(PAGES).sort());
  });

  for (const page of moneyTab.routes) {
    it(`${page.path} (${page.label})`, () => {
      const line = PAGES[page.path];
      if (!line?.firstRead) {
        // a read in single quotes or in a template literal alike
        expect(line && line.screen && /['`]\/api\//.test(read(line.screen)) ? 'reads' : 'reads nothing').toBe('reads nothing');
        return;
      }
      // the screen's first `/api/` is the read the table names
      const first = read(line.screen!).match(/['`](\/api\/[^'`?$]*)/)?.[1];
      expect(first, `${line.screen}: first read`).toBe(line.firstRead);
      const accepted = keysOfGet(line.route!);
      // the key itself, or a key it requires (and so is held with it)
      const refused = (page.permissions ?? []).filter((k) => ![k, ...requiredChain(k)].some((key) => accepted.has(key)));
      expect(refused, `${page.path} opens on keys its first read (${line.firstRead}) refuses`).toEqual([]);
    });
  }
});
