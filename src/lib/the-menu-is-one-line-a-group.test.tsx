// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * FIFTY-FOUR LINES BECAME FIFTEEN, AND NOT ONE SCREEN MOVED. (18/11, R6: and then TEN — nine groups, see below.)
 *
 * The owner, 21/10, twice: «الموقع كثييييييييييييييير معجوق» and «دمج القوائم
 * بذكاء». The sidebar spent a line on every screen — fifty-four, under ten
 * headings that folded — and he had said the same of the store a week before,
 * which then went from ten entries to two.
 *
 * Here a group is ONE line, and its screens are the pills above whichever of
 * them is open (`HubTabs`). The settings, twelve of them, are one line that
 * opens a page of eight cards. What this file holds is the shape, and every
 * way it could quietly come undone:
 *
 *   • fifteen lines, and the arithmetic that says so;
 *   • one line lit for every address, never two and never none;
 *   • a pill only for a screen the person may open, in the order they put it;
 *   • the settings door: every settings screen on exactly one card, and a
 *     card nobody may open is not drawn;
 *   • and the sentence an ad platform's return is answered with — the page
 *     it redirects to did not exist before this.
 *
 * NOTHING HERE MOVES A ROUTE. The registry still holds every address, with
 * its own permissions, title, guide and notification link — the page guard,
 * the palette and the phone bar read the same screens they always did. That
 * is the whole reason this is a change of how the menu is DRAWN and not of
 * what the product CONTAINS.
 * ═══════════════════════════════════════════════════════════════════════
 */

const here = { path: '/orders', search: new URLSearchParams() };
const may = { allow: (_path: string) => true };
const unread: { byRoute: Record<string, number> } = { byRoute: {} };

vi.mock('next/navigation', () => ({
  usePathname: () => here.path,
  useSearchParams: () => here.search,
}));
vi.mock('@/hooks/useMayOpen', () => ({
  useMayOpen: () => (target: string | { path: string }) => may.allow(typeof target === 'string' ? target : target.path),
}));
vi.mock('@/components/shell/NotificationsProvider', () => ({
  useNotifications: () => ({ byRoute: unread.byRoute, items: [], unreadCount: 0, arriving: [] }),
}));
vi.mock('@/components/shell/BulkBar', () => ({ useBulkActive: () => false }));
vi.mock('@/lib/sign-out', () => ({ signOut: () => undefined }));

import { Sidebar } from '@/components/shell/Sidebar';
import { MobileNav } from '@/components/shell/MobileNav';
import { HubTabs } from '@/components/shell/HubTabs';
import { SettingsHomeScreen } from '@/components/screens/SettingsHomeScreen';
import { iconFor } from '@/components/shell/icons';
import { ALL_ROUTES, NAV, findRoute, menuNav, type NavGroup } from './route-registry';
import type { SessionUser } from '@/types/auth';
import { applyArrangement } from './nav-arrangement';
import { setRailed } from './sidebar-rail';
import { hubAt, hubHref, hubLabel, isHub } from './hub';
import { SETTINGS_CARDS } from './settings-home';
import { connectNotice } from './ad-connect-outcome';
import { repoFile, stripComments } from './guard-source';

beforeEach(() => {
  here.path = '/orders';
  here.search = new URLSearchParams();
  may.allow = () => true;
  unread.byRoute = {};
  localStorage.clear();
});
afterEach(() => cleanup());

/** What a person holding exactly these permissions is handed — `visibleNav` written out, minus the server. */
const menuFor = (...permissions: string[]): NavGroup[] =>
  NAV.map((g) => ({
    ...g,
    routes: g.routes.filter((r) => r.permissions === null || r.permissions.some((p) => permissions.includes(p))),
  })).filter((g) => g.routes.length > 0);

/** What the shell REALLY hands down for these permissions: `menuNav`, so a screen that is no line (the profile, the assistant) is gone. */
const menuOf = (...permissions: string[]): NavGroup[] =>
  menuNav({ id: 'u1', role: 'MODERATOR', status: 'ACTIVE' } as unknown as SessionUser, (_user, p) => permissions.includes(p));

const everyPermission =[...new Set(ALL_ROUTES.flatMap((r) => r.permissions ?? []))];
const lines = (groups: readonly NavGroup[]) => groups.reduce((n, g) => n + (g.hub === 'loose' ? g.routes.length : 1), 0);

/** The links inside the menu proper — not the logo, not «رتّب القائمة». */
const menuLinks = (container: HTMLElement) =>
  [...container.querySelectorAll('aside nav a')] as HTMLAnchorElement[];

const LIT = 'bg-[var(--sys-primary)]';

// ───────────────────────── the arithmetic ─────────────────────────

// 18/11 (R0): the TITLES of this block and of the test below said «fifteen lines» and «fifty-two screens» while the assertions under them
// said 16 and 53 (15/11, «السلات المهجورة»). Only the words are corrected — not one expectation moved.
describe('the menu is ten lines', () => {
  it('— fifty-four screens in the registry, nine groups, ten lines in the menu', () => {
    // 15/11: «السلات المهجورة» joined the loose main group beside «الطلبات» (contract oms-lp.v1 §9) — one more screen, one more line.
    // 18/11 (C1): 54 with `/confirmation/rules` «قواعد مركز التأكيد» — the eight confirmation-rule cards moved there from «إعدادات النظام», the last tab of the confirmation hub, on `settings.view`. Not one address moved. One more screen, no more line (it is a tab of an existing hub).
    // 18/11 (R6, the owner: «القائمة من 16 سطر لـ9»): 16 → 10 lines, 11 → 9 groups, still 54 screens. The sum, group by group:
    // اليوم 1 (loose, one screen) + الطلبات 1 + التأكيد 1 + الشحن 1 + المخزون والمنتجات 1 + المال 1 + التقارير 1 + واجهة المتجر 2 (loose,
    // two screens, until the store's own request folds them) + الإدارة 1 = 1+1+1+1+1+1+1+2+1 = 10.
    // And the 54 screens: 1 + 5 + 5 + 5 + 4 + 8 + 5 + 2 + 19 = 54.
    // 18/11 (landing chat inbox): 55 with `/growth/landing-chats` «رسائل اللاندينج», the last tab of «الطلبات» (contract oms-lp.v1 §11):
    // 1 + 6 + 5 + 5 + 4 + 8 + 5 + 2 + 19 = 55. One more screen, no more line (it is a tab of an existing hub).
    // 19/11 (R13i): 56 with `/finance/rules` «قواعد المال» — the two money cards of «إعدادات النظام» (the clean-line settlement, the partners) moved there unchanged, the last tab of «المال», on `settings.view`. Not one address moved. One more screen, no more line (it is a tab of an existing hub):
    // 1 + 6 + 5 + 5 + 4 + 9 + 5 + 2 + 19 = 56.
    // 19/11 (R15a): 57 with `/admin/staff-rules` «قواعد الموظفين» — «سكور الموظفين» and «قواعد الخصم» of «إعدادات النظام» moved there unchanged, beside «الموظفين» in «الإدارة», on `settings.view`. Not one address moved. One more screen, no more line (it is a card of an existing door):
    // 1 + 6 + 5 + 5 + 4 + 9 + 5 + 2 + 20 = 57.
    // 20/11 (W3b): 58 with `/inventory/transfers` «نقل البضاعة» — moving units between two warehouses of one store, the last tab of «المخزون والمنتجات», on `inventory.view` like its neighbours; each press asks its own key. Not one address moved. One more screen, no more line (a tab of an existing hub):
    // 1 + 6 + 5 + 5 + 5 + 9 + 5 + 2 + 20 = 58.
    // 20/11 (W6b): 59 with `/inventory/exits` «إخراج بضاعة» — goods out of a warehouse for good (request, a second hand's approval, the month's table), the last tab of «المخزون والمنتجات», on `inventory.view` like its neighbours; the request and the decision each ask their own key. Not one address moved. One more screen, no more line (a tab of an existing hub):
    // 1 + 6 + 5 + 5 + 6 + 9 + 5 + 2 + 20 = 59.
    // 21/11 (W5b): 60 with `/inventory/counts` «الجرد» — the count against the keeper (open a sheet, count blind, a second hand approves the difference, «كشف عهدة الأمين»), the last tab of «المخزون والمنتجات», on `inventory.view` like its neighbours; counting asks `inventory.count`, approving and the statement `inventory.count_approve`. Not one address moved. One more screen, no more line (a tab of an existing hub):
    // 1 + 6 + 5 + 5 + 7 + 9 + 5 + 2 + 20 = 60.
    // 22/11 («Zaki Orders»): 61 with `/control/app-errors` «أعطال التطبيق» — the Android app's crashes, a card line of «الرقابة» behind the
    // «الإدارة» door, on `audit.view` like «سجل التدقيق». Not one address moved. One more screen, no more line (a card of an existing door):
    // 1 + 6 + 5 + 5 + 7 + 9 + 5 + 2 + 21 = 61.
    // 25/11 (the owner): 63 with آ«ط±ظ…ظˆط² ط§ظ„ط£طµط§ظ„ط©آ» (`/settings/authenticity`, the codes card of آ«ط¥ط¹ط¯ط§ط¯ط§طھ ط§ظ„ظ†ط¸ط§ظ…آ» moved there whole) and آ«ط¨ط§ط±ظƒظˆط¯ ط§ظ„ظ…ظ†طھط¬ط§طھآ»
    // (`/settings/product-barcodes`), side by side right after آ«ط¥ط¹ط¯ط§ط¯ط§طھ ط§ظ„ظ†ط¸ط§ظ…آ», on `settings.view`. Not one address moved; no more line (cards of an existing door).
    // 25/11 (F12, the owner's ruling «A»): 64 with `/confirmation/winback-list` «قايمة الاسترجاع» — her private win-back list, a tab of «التأكيد», on `confirmation.work`. Not one address moved.
    // 30/11 (Z1): 65 with `/confirmation/distribution` «التوزيع», a tab of «التأكيد». Not one address moved.
    expect(ALL_ROUTES).toHaveLength(65);
    expect(NAV).toHaveLength(9);
    // 25/11 (F12): «التأكيد» 5 → 6 with «قايمة الاسترجاع». P6a: «التأكيد» 7 → 6 and «الإدارة» 23 → 24 — «محرر القواعد» moved (the same address).
    expect(NAV.map((g) => g.routes.length)).toEqual([1, 6, 6, 5, 7, 9, 5, 2, 24]);
    expect(NAV.map((g) => (g.hub === 'loose' ? g.routes.length : 1))).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 1]);
    expect(lines(NAV), 'عدد أسطر القائمة').toBe(10);
  });

  it('and every group says how it is drawn — none is left to fold as a heading', () => {
    for (const g of NAV) expect(isHub(g) || g.hub === 'loose', `${g.key}: بلا hub`).toBe(true);
    // 18/11 (R6): was loose ['main', 'storefront'] · cards ['settings'] · tabs [confirmation, ops, inventory, finance, control, growth,
    // chats, admin]. «الطلبات» became a hub of tabs (the orders, the carts, the customers and the two inboxes), the dashboard a loose
    // line of its own («اليوم»), and «الإدارة» the page of cards.
    expect(NAV.filter((g) => g.hub === 'loose').map((g) => g.key)).toEqual(['today', 'storefront']);
    expect(NAV.filter((g) => g.hub === 'cards').map((g) => g.key)).toEqual(['admin']);
    expect(NAV.filter((g) => g.hub === 'tabs').map((g) => g.key)).toEqual([
      'main', 'confirmation', 'ops', 'inventory', 'finance', 'growth',
    ]);
  });

  it('and a hub has a glyph of its own, one the icon table really knows', () => {
    const nothing = iconFor('__no-such-icon__');
    for (const g of NAV.filter(isHub)) {
      expect(g.icon, `${g.key}: بلا أيقونة`).toBeTruthy();
      expect(iconFor(g.icon!), `${g.key}: أيقونة غير معروفة`).not.toBe(nothing);
    }
  });

  it('and the store’s two entries stay two lines, untouched — that group is the other agent’s', () => {
    expect(NAV.find((g) => g.key === 'storefront')!.routes.map((r) => r.path)).toEqual(['/store', '/store/landing-pages']);
  });
});

// ───────────────────────── what the sidebar draws ─────────────────────────

describe('the sidebar', () => {
  it('draws one line per hub and one per loose screen — ten, with no heading to fold', () => {
    const { container } = render(<Sidebar groups={NAV} />);
    const links = menuLinks(container);
    // 18/11 (R6): 16 → 10 (1+1+1+1+1+1+1+2+1, see above), written out in order.
    expect(links).toHaveLength(10);
    // No heading that folds: the buttons of an accordion carry `aria-expanded`.
    expect(container.querySelectorAll('aside nav [aria-expanded]')).toHaveLength(0);
    const text = links.map((a) => a.textContent);
    expect(text).toEqual([
      'لوحة التحكم', 'الطلبات', 'التأكيد', 'الشحن', 'المخزون والمنتجات', 'المال', 'التقارير', 'المتجر', 'صفحات الهبوط', 'الإدارة',
    ]);
    // And what folded into them is not a line of its own any more.
    for (const folded of [
      'الطلبات الجديدة', 'التجهيز', 'أرصدة المخزون', 'المطابقة', 'لوحة الأداء', 'صندوق الواتساب',
      'العملاء', 'المنتجات', 'سجل التدقيق', 'الموظفين', 'الإعدادات', 'الملف الشخصي', 'العمولات',
    ]) {
      expect(text, folded).not.toContain(folded);
    }
  });

  it('and every address lights exactly one line — never two, never none', () => {
    for (const route of ALL_ROUTES) {
      here.path = route.path;
      const { container, unmount } = render(<Sidebar groups={NAV} />);
      const lit = menuLinks(container).filter((a) => a.className.includes(LIT));
      expect(lit.length, `${route.path}: ${lit.length} أسطر مضاءة`).toBe(1);
      unmount();
    }
  });

  it('and it is the right one: a screen inside a hub lights the hub, a loose screen lights itself', () => {
    const litFor = (path: string) => {
      here.path = path;
      const { container, unmount } = render(<Sidebar groups={NAV} />);
      const lit = menuLinks(container).find((a) => a.className.includes(LIT))!.textContent;
      unmount();
      return lit;
    };
    expect(litFor('/ops/tracking')).toBe('الشحن');
    expect(litFor('/finance/matching')).toBe('المال');
    // 18/11 (R6): the settings screens light «الإدارة» (was «الإعدادات», a line that is gone)…
    expect(litFor('/settings/geo')).toBe('الإدارة');
    expect(litFor('/settings')).toBe('الإدارة');
    expect(litFor('/control/audit')).toBe('الإدارة');
    // …except «العمولات», whose address is under /settings and whose line is «المال».
    expect(litFor('/settings/commission')).toBe('المال');
    // The orders are a hub now: the line is the group's own name, which happens to be the orders' too.
    expect(litFor('/orders')).toBe('الطلبات');
    expect(litFor('/growth/whatsapp/inbox')).toBe('الطلبات');
    expect(litFor('/customers')).toBe('الطلبات');
    expect(litFor('/products')).toBe('المخزون والمنتجات');
    expect(litFor('/growth/performance')).toBe('التقارير');
    expect(litFor('/dashboard')).toBe('لوحة التحكم');
    expect(litFor('/store/landing-pages')).toBe('صفحات الهبوط');
    expect(litFor('/admin/profile')).toBe('الإدارة');
  });

  it('and a hub leads to the first screen this person may open in it', () => {
    const href = (groups: NavGroup[], label: string) => {
      const { container, unmount } = render(<Sidebar groups={groups} />);
      const a = menuLinks(container).find((l) => l.textContent === label)!;
      const h = a.getAttribute('href');
      unmount();
      return h;
    };
    expect(href(NAV, 'الشحن')).toBe('/ops/preparation');
    // A tracking clerk has no «التجهيز»: the line opens the first stop they do have.
    expect(href(menuFor('ops.batches', 'ops.track', 'ops.returns'), 'الشحن')).toBe('/ops/batches');
    // …and the tracking key alone no longer reaches the batches page (PR-8): the line opens «متابعة الشحن».
    expect(href(menuFor('ops.track', 'ops.returns'), 'الشحن')).toBe('/ops/tracking');
    // 18/11 (R6): the door is «الإدارة»'s line now (was «الإعدادات»).
    expect(href(NAV, 'الإدارة')).toBe('/settings');
  });

  it('and a hub line carries every unread number of the screens inside it, added up', () => {
    unread.byRoute = { '/confirmation/mine': 2, '/confirmation/issues': 3, '/orders': 4 };
    const { container } = render(<Sidebar groups={NAV} />);
    const line = menuLinks(container).find((a) => a.textContent?.startsWith('التأكيد'))!;
    expect(within(line).getByLabelText('5 إشعار غير مقروء')).toBeTruthy();
    const orders = menuLinks(container).find((a) => a.textContent?.startsWith('الطلبات'))!;
    expect(within(orders).getByLabelText('4 إشعار غير مقروء')).toBeTruthy();
  });

  it('and folded to a rail of icons, a hub line still has its name for a screen reader and its number for the eye', () => {
    setRailed(true);
    try {
      unread.byRoute = { '/confirmation/mine': 2, '/confirmation/issues': 1 };
      const { container } = render(<Sidebar groups={NAV} />);
      const line = menuLinks(container).find((a) => a.getAttribute('aria-label') === 'التأكيد');
      expect(line, 'السطر المطوي بلا اسم').toBeTruthy();
      expect(line!.getAttribute('title')).toBe('التأكيد');
      // The number is the only thing a folded menu can say, and it is the sum.
      expect(within(line!).getByLabelText('3 إشعار غير مقروء')).toBeTruthy();
    } finally {
      setRailed(false);
    }
  });

  // 18/11 (R6): this was pinned on a warehouse hand's «الإدارة», which held only their profile. The profile is no menu line now
  // (`offMenu`: its door is the header's name and the phone sheet's line — see `the-profile-has-a-door-for-everyone` below), so the
  // same rule is pinned on a packer: one station of «الشحن» left, and the line is that station's own name.
  it('and a group of one screen takes that screen’s own name — a packer’s «الشحن» is only «التجهيز»', () => {
    const only = menuOf('ops.prepare');
    const { container } = render(<Sidebar groups={only} />);
    const text = menuLinks(container).map((a) => a.textContent);
    expect(text).toContain('التجهيز');
    expect(text).not.toContain('الشحن');
    // And their «الإدارة» held only the profile, which is not a line: no «الإدارة», and no «الملف الشخصي» either.
    expect(text).not.toContain('الإدارة');
    expect(text).not.toContain('الملف الشخصي');
    // Labels are decided in one place.
    const ops = only.find((g) => g.key === 'ops')!;
    expect(hubLabel(ops)).toBe('التجهيز');
  });

  // 18/11 (R6): «عاين كـ» swaps only WHO the server builds the menu for — it is `menuNav` over that person's keys, the same call the
  // shell makes. So each role's menu is rendered here exactly as the preview would draw it (nothing behind the login can be opened
  // in a browser by anybody but the owner): every line is one their keys open, none is empty, none is extra.
  it('and «عاين كـ»: an agent, a warehouse hand, an accountant and a moderator each see exactly the lines their keys open', () => {
    const people: Record<string, { keys: string[]; lines: [string, string][] }> = {
      // 25/11 (F12): old [['طلباتي', '/confirmation/mine']]; new — she has TWO tabs of «التأكيد» now (طلباتي and her private «قايمة الاسترجاع»),
      // so the group is drawn as its hub line, which opens on «طلباتي» as before.
      'موظفة تأكيد': { keys: ['confirmation.pull', 'confirmation.work'], lines: [['التأكيد', '/confirmation/mine']] },
      'مستودع': {
        keys: ['ops.prepare', 'ops.batches', 'ops.returns', 'inventory.view', 'products.view'],
        lines: [['الشحن', '/ops/preparation'], ['المخزون والمنتجات', '/products']],
      },
      'محاسب': {
        keys: ['finance.cashbox_view', 'finance.view', 'settlement.view', 'commission.view', 'audit.view'],
        lines: [['المال', '/finance/agents'], ['الإدارة', '/settings']],
      },
      'مودريتور': {
        keys: ['orders.view', 'orders.create', 'customers.view', 'confirmation.issues', 'products.view'],
        lines: [['الطلبات', '/orders'], ['الإشكالات', '/confirmation/issues'], ['المنتجات', '/products']],
      },
    };
    for (const [who, { keys, lines: want }] of Object.entries(people)) {
      const groups = menuOf(...keys);
      const { container, unmount } = render(<Sidebar groups={groups} />);
      const got = menuLinks(container).map((a) => [a.textContent, a.getAttribute('href')]);
      unmount();
      expect(got, who).toEqual(want);
      // Every line leads to a screen they may open, and no group handed down is empty.
      for (const g of groups) expect(g.routes.length, `${who}: ${g.key}`).toBeGreaterThan(0);
      for (const [, href] of got) {
        const route = findRoute(href!)!;
        expect(route.permissions === null || route.permissions.some((p) => keys.includes(p)), `${who}: ${href}`).toBe(true);
      }
    }
  });

  it('and «show everything» is offered only when something folds — with every group a line it would do nothing', () => {
    const { container } = render(<Sidebar groups={NAV} />);
    expect(within(container).queryByText('اعرض كل القوائم')).toBeNull();
    cleanup();

    const folding: NavGroup[] = [
      { key: 'a', label: 'مجموعة', routes: [{ path: '/orders', label: 'الطلبات', icon: 'ShoppingCart', permissions: null }] },
    ];
    const again = render(<Sidebar groups={folding} />);
    expect(within(again.container).getByText('اعرض كل القوائم')).toBeTruthy();
  });
});

// ───────────────────────── the phone's «المزيد» ─────────────────────────

describe('the phone’s «المزيد»', () => {
  const LIT_ON_A_PHONE = 'bg-[var(--sys-primary-soft)]';

  /** Opens the sheet over a phone holding this menu, and hands back the sheet. */
  const openSheet = (groups: NavGroup[]) => {
    render(<MobileNav groups={groups} />);
    fireEvent.click(screen.getByRole('button', { name: 'المزيد' }));
    return screen.getByRole('dialog', { name: 'كل الشاشات' });
  };
  const linksOf = (sheet: HTMLElement) => within(sheet).getAllByRole('link') as HTMLAnchorElement[];

  it('— draws a hub as ONE line, not fifty screens under ten headings', () => {
    const sheet = openSheet(NAV);
    const text = linksOf(sheet).map((a) => a.textContent);
    // 18/11 (R6): was «sixteen lines in the menu, less «الطلبات», which the bar already holds» = 15. Now the ten lines — «الطلبات»
    // is a hub, so it stays a line here although its first screen is in the bar — plus the profile's own line at the bottom
    // (the profile is no menu line; this is its door on a phone): 10 + 1 = 11.
    expect(text).toHaveLength(11);
    expect(text[text.length - 1]).toBe('الملف الشخصي');
    for (const hub of ['الطلبات', 'التأكيد', 'الشحن', 'المخزون والمنتجات', 'المال', 'التقارير', 'الإدارة']) {
      expect(text, hub).toContain(hub);
    }
    for (const folded of ['التجهيز', 'أرصدة المخزون', 'المطابقة', 'لوحة الأداء', 'صندوق الواتساب', 'البلدان والمتاجر والمحافظات']) {
      expect(text, `${folded} صار شريطاً لا سطراً`).not.toContain(folded);
    }
    // No heading is left to read past: a hub names itself.
    expect(within(sheet).queryAllByRole('heading')).toHaveLength(0);
  });

  it('and a hub leads to the first screen this person may open in it — even when the bar already holds that screen', () => {
    const sheet = openSheet(NAV);
    const hrefOf = (label: string) => linksOf(sheet).find((a) => a.textContent === label)!.getAttribute('href');
    expect(hrefOf('الشحن')).toBe(hubHref(NAV.find((g) => g.key === 'ops')!));
    expect(hrefOf('التأكيد')).toBe(hubHref(NAV.find((g) => g.key === 'confirmation')!));
    // 18/11 (R6): «الإعدادات» → «الإدارة»; and «الطلبات» is a hub whose first screen the bar already holds on this page.
    expect(hrefOf('الإدارة')).toBe('/settings');
    expect(hrefOf('الطلبات')).toBe('/orders');
  });

  it('and the loose screens stay lines of their own, with no heading — the store’s two and the dashboard', () => {
    const text = linksOf(openSheet(NAV)).map((a) => a.textContent);
    // 18/11 (R6): «العملاء» and «المنتجات» were loose lines of «الرئيسية»; they are tabs of «الطلبات» and «المخزون والمنتجات» now.
    for (const loose of ['لوحة التحكم', 'المتجر', 'صفحات الهبوط']) expect(text, loose).toContain(loose);
    for (const tab of ['العملاء', 'المنتجات']) expect(text, tab).not.toContain(tab);
  });

  it('and one line is lit for a page inside a hub — and none for a page the bar already shows', () => {
    here.path = '/finance/matching';
    const lit = (sheet: HTMLElement) => linksOf(sheet).filter((a) => a.className.includes(LIT_ON_A_PHONE));
    const sheet = openSheet(NAV);
    expect(lit(sheet).map((a) => a.textContent)).toEqual(['المال']);
    cleanup();

    // 18/11 (R6): was '/orders', a loose line until today; it is a tab of the «الطلبات» hub now, whose line is lit like any hub's.
    // The loose page the bar shows is the dashboard.
    here.path = '/dashboard';
    expect(lit(openSheet(NAV))).toHaveLength(0);
  });

  // 18/11 (R6): was «a group of one screen takes that screen's name», pinned on the warehouse hand's «الإدارة» = their profile. The
  // profile is no menu line now: the sheet carries it as its own line at the bottom, for everyone — and no «الإدارة» line for them.
  it('and a person whose only admin screen is the profile has no «الإدارة» line — and the profile line, at the bottom', () => {
    const sheet = openSheet(menuOf('ops.prepare', 'orders.view', 'customers.view', 'products.view'));
    const text = linksOf(sheet).map((a) => a.textContent);
    expect(text).not.toContain('الإدارة');
    expect(within(sheet).getByRole('link', { name: 'الملف الشخصي' }).getAttribute('href')).toBe('/admin/profile');
  });

  it('and a group wholly in the bar has no line in the sheet — it is already one tap away', () => {
    here.path = '/ops/preparation';
    const sheet = openSheet(menuFor('ops.prepare'));
    // Nothing is left for the sheet to draw, so there may be no links in it at all.
    expect(within(sheet).queryAllByRole('link').map((a) => a.getAttribute('href'))).not.toContain('/ops/preparation');
  });

  it('and a group that folds — one with no `hub` — still draws its heading and its screens', () => {
    const folding: NavGroup[] = [{ key: 'old', label: 'مجموعة قديمة', routes: ALL_ROUTES.slice(0, 6) }];
    const sheet = openSheet(folding);
    expect(within(sheet).getByRole('heading', { name: 'مجموعة قديمة' })).toBeTruthy();
    expect(linksOf(sheet).length).toBeGreaterThanOrEqual(2);
  });

  it('and the way out is still at the bottom of it — a phone must be able to sign out', () => {
    const sheet = openSheet(NAV);
    expect(within(sheet).getByRole('button', { name: 'تسجيل الخروج' })).toBeTruthy();
  });
});

// ───────────────────────── the helpers ─────────────────────────

describe('which hub a page is in', () => {
  it('— the longest match: standing on /settings/geo is not standing on the front door', () => {
    expect(hubAt(NAV, '/settings/geo')!.here.path).toBe('/settings/geo');
    expect(hubAt(NAV, '/settings')!.here.path).toBe('/settings');
    expect(hubAt(NAV, '/ops/tracking/anything')!.here.path).toBe('/ops/tracking');
  });

  it('and a page in a loose group, or in none, is in no hub', () => {
    // 18/11 (R6): was '/orders' — a tab of the «الطلبات» hub now; the loose screen of «اليوم» is the dashboard.
    expect(hubAt(NAV, '/dashboard')).toBeNull();
    expect(hubAt(NAV, '/orders')!.group.key).toBe('main');
    expect(hubAt(NAV, '/store')).toBeNull();
    expect(hubAt(NAV, '/no/such/page')).toBeNull();
  });

  it('and the line leads where the person’s own arrangement puts the first screen', () => {
    const arranged = applyArrangement(NAV, { order: ['/confirmation/issues'], hidden: ['/confirmation/queue'], pinned: [] });
    const confirmation = arranged.find((g) => g.key === 'confirmation')!;
    expect(hubHref(confirmation)).toBe('/confirmation/issues');
    expect(confirmation.routes.map((r) => r.path)).not.toContain('/confirmation/queue');
  });
});

// ───────────────────────── the pills ─────────────────────────

describe('the pills above a screen', () => {
  it('— are the siblings the person may open, in the order they arranged them', () => {
    here.path = '/confirmation/mine';
    const arranged = applyArrangement(menuFor('confirmation.work', 'confirmation.issues', 'confirmation.supervise'), {
      order: ['/confirmation/issues'],
      hidden: ['/confirmation/follow-up'],
      pinned: [],
    });
    render(<HubTabs groups={arranged} />);
    const nav = screen.getByRole('navigation', { name: 'أقسام التأكيد' }); // 18/11 (R6): the group is «التأكيد» (was «مركز التأكيد»).
    const pills = within(nav).getAllByRole('link').map((a) => a.textContent);
    // Hidden by the person: not there. First by the person: first.
    expect(pills[0]).toBe('الإشكالات');
    expect(pills).not.toContain('المتابعة');
    expect(pills).toContain('شغلي');
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('شغلي');
  });

  it('and a screen the person may not open is not a greyed pill — it is not there', () => {
    here.path = '/confirmation/mine';
    // An agent with the issues door: her desk and the issues list. The supervisor's two
    // screens («الطلبات الجديدة» — she pulls from the top of her own desk — and «المتابعة»)
    // are not theirs to see, so they are not there at all.
    render(<HubTabs groups={menuFor('confirmation.work', 'confirmation.pull', 'confirmation.issues')} />);
    const nav = screen.getByRole('navigation', { name: 'أقسام التأكيد' }); // 18/11 (R6): the group is «التأكيد» (was «مركز التأكيد»).
    const pills = within(nav).getAllByRole('link').map((a) => a.textContent);
    expect(pills).toContain('شغلي');
    expect(pills).not.toContain('الطلبات الجديدة');
    expect(pills).not.toContain('المتابعة');
  });

  it('and each pill carries its own unread number', () => {
    here.path = '/confirmation/mine';
    unread.byRoute = { '/confirmation/issues': 7 };
    render(<HubTabs groups={menuFor('confirmation.work', 'confirmation.issues')} />);
    const nav = screen.getByRole('navigation', { name: 'أقسام التأكيد' }); // 18/11 (R6): the group is «التأكيد» (was «مركز التأكيد»).
    expect(within(nav).getByText('الإشكالات').textContent).toContain('7');
  });

  // The strip is moved by `scrollBy` on ITS OWN list, never by `scrollIntoView` (that one moves the page too — the owner's «الأرباح» screen, 17/11).
  // jsdom has no layout, so the geometry is handed in: a strip 100px wide holding 400px of pills, the lit pill sitting 250px past its left edge.
  const withLayout = (overflow: boolean, body: (calls: { scrollBy: ReturnType<typeof vi.fn>; scrollIntoView: ReturnType<typeof vi.fn> }) => void) => {
    const scrollBy = vi.fn();
    const scrollIntoView = vi.fn();
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const saved = { scrollBy: proto.scrollBy, scrollIntoView: proto.scrollIntoView, rect: proto.getBoundingClientRect };
    const widths = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
    const clients = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    proto.scrollBy = scrollBy;
    proto.scrollIntoView = scrollIntoView;
    proto.getBoundingClientRect = function (this: HTMLElement) {
      const lit = this.getAttribute('aria-current') === 'page';
      return (lit ? { left: 250, width: 60, right: 310, top: 0, bottom: 0, height: 0, x: 250, y: 0 } : { left: 0, width: 100, right: 100, top: 0, bottom: 0, height: 0, x: 0, y: 0 }) as DOMRect;
    };
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => (overflow ? 400 : 100) });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 100 });
    try {
      body({ scrollBy, scrollIntoView });
    } finally {
      proto.scrollBy = saved.scrollBy;
      proto.scrollIntoView = saved.scrollIntoView;
      proto.getBoundingClientRect = saved.rect;
      if (widths) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', widths); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      if (clients) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clients); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  };

  it('and the strip opens on the pill you are standing on — moved alone, by the distance between the two centres, never with the page', () => {
    withLayout(true, ({ scrollBy, scrollIntoView }) => {
      here.path = '/ops/tracking';
      render(<HubTabs groups={NAV} />);
      expect(scrollBy).toHaveBeenCalledTimes(1);
      // pill centre 250 + 60/2 = 280, strip centre 0 + 100/2 = 50: 230px.
      expect(scrollBy).toHaveBeenCalledWith({ left: 230 });
      // …on the strip's own list, not on whichever element came first.
      const target = scrollBy.mock.contexts[0] as HTMLElement;
      expect(target.tagName).toBe('UL');
      expect(target.querySelector('[aria-current="page"]')?.textContent).toContain('متابعة الشحن');
      // `scrollIntoView` slid the whole document sideways when the page was a hair wider than the screen: nothing may call it.
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  it('and a strip that fits is not scrolled at all — the pills do not jump when there is nowhere to go', () => {
    withLayout(false, ({ scrollBy, scrollIntoView }) => {
      here.path = '/ops/tracking';
      render(<HubTabs groups={NAV} />);
      expect(scrollBy).not.toHaveBeenCalled();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  it('and «التالي» wraps under the pills when it does not fit beside them, instead of squeezing them', () => {
    here.path = '/ops/tracking';
    render(<HubTabs groups={NAV} />);
    const nav = screen.getByRole('navigation', { name: 'أقسام الشحن' });
    expect(nav.className).toContain('flex-wrap');
  });

  it('and a page of cards is not a strip — its screens carry one link back to the front door', () => {
    here.path = '/settings/geo';
    const { container } = render(<HubTabs groups={NAV} />);
    // 18/11 (R6): the link is named for the group, «الإدارة» (was «الإعدادات»); it still leads to /settings.
    const back = within(container).getByRole('link', { name: 'الإدارة' });
    expect(back.getAttribute('href')).toBe('/settings');
    expect(container.querySelectorAll('li')).toHaveLength(0);
    cleanup();
    // The control and staff screens are cards of the same door now.
    here.path = '/control/audit';
    const again = render(<HubTabs groups={NAV} />);
    expect(within(again.container).getByRole('link', { name: 'الإدارة' }).getAttribute('href')).toBe('/settings');
  });

  // 18/11 (R6): «الرقابة» and the staff screens were a strip of their own. Somebody who may open two of them and NOT the door
  // (`/settings`) has no page of cards to go back to — so for them the strip is pills, and the second screen keeps a way in.
  it('and whoever may not open the door gets pills instead — no screen of theirs is left without a way in', () => {
    here.path = '/admin/users';
    const { container } = render(<HubTabs groups={menuOf('users.view', 'audit.view')} />);
    const nav = within(container).getByRole('navigation', { name: 'أقسام الإدارة' });
    // 22/11: `audit.view` opens «أعطال التطبيق» too, so it is the third pill.
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/admin/users', '/control/audit', '/control/app-errors']);
    expect(within(nav).queryByRole('link', { name: 'الإعدادات' })).toBeNull();
  });

  it('and the front door itself carries no link to itself', () => {
    here.path = '/settings';
    const { container } = render(<HubTabs groups={NAV} />);
    expect(container.innerHTML).toBe('');
  });
});

// ───────────────────────── the settings door ─────────────────────────

// 18/11 (R6): the door of «الإدارة» — «الإعدادات» «الرقابة» «الإدارة» became one line, and their screens are cards on this page.
describe('the settings front door', () => {
  /** The cards added on 18/11 for the staff and the control screens — the other eight are the settings cards. */
  // P6a: «محرر القواعد» is a card on its own gate (`confirmation.rules_view`, not one of the door's), so it is drawn like the two admin cards.
  const ADMIN_CARDS = ['confirmation-rules', 'staff', 'control'];
  /** Every screen of «الإدارة» behind the door: not the door, and not the profile (its door is the header and the sheet). */
  const adminScreens = () =>
    NAV.find((g) => g.key === 'admin')!.routes.map((r) => r.path).filter((p) => p !== '/settings' && p !== '/admin/profile');
  /** The one screen under /settings whose line is «المال» — still on its card, since the door opens on `commission.view`. */
  const OUTSIDE = '/settings/commission';

  it('— every screen of «الإدارة» is on exactly one card, so none is lost now the menu does not list it', () => {
    const onCards = SETTINGS_CARDS.flatMap((c) => c.paths);
    expect(new Set(onCards).size, 'شاشة على بطاقتين').toBe(onCards.length);
    // Was: the cards == the settings group's screens. Now: the cards == the screens of «الإدارة» (7 settings + 2 apps + the
    // schedule + 2 staff + 5 control = 17) + «العمولات» (its line is «المال», its card stays: 18 paths).
    // 19/11 (R15a): 17 → 18 with «قواعد الموظفين» (`/admin/staff-rules`) on its own card: 7 settings + 2 apps + the schedule + the staff rules + 2 staff + 5 control = 18
    // (19 paths with «العمولات»).
    // 22/11: 18 → 19 with «أعطال التطبيق» (`/control/app-errors`) on the control card: 6 control (20 paths with «العمولات»).
    // 25/11: 19 â†’ 21 with آ«ط±ظ…ظˆط² ط§ظ„ط£طµط§ظ„ط©آ» and آ«ط¨ط§ط±ظƒظˆط¯ ط§ظ„ظ…ظ†طھط¬ط§طھآ» on their own card آ«ط§ظ„ط£طµط§ظ„ط© ظˆط§ظ„ط¨ط§ط±ظƒظˆط¯آ».
    expect(adminScreens()).toHaveLength(22); // P6a: 21 → 22 with «محرر القواعد»
    expect([...onCards].sort()).toEqual([...adminScreens(), OUTSIDE].sort());
    expect(NAV.find((g) => g.key === 'finance')!.routes.map((r) => r.path)).toContain(OUTSIDE);
  });

  it('and every card names real screens, in the registry', () => {
    for (const card of SETTINGS_CARDS) {
      expect(card.paths.length, card.key).toBeGreaterThan(0);
      expect(card.why.length, `${card.key}: بلا جملة`).toBeGreaterThan(10);
      for (const path of card.paths) expect(findRoute(path), path).toBeTruthy();
    }
    // 18/11 (R6): 8 → 10 — the eight settings cards + «الموظفون والصلاحيات» + «الرقابة» = 8 + 2 = 10.
    // 19/11 (R15a): 10 → 11 — «قواعد الموظفين» is a settings card (its screen opens on `settings.view`), right before the two admin cards: 9 + 2 = 11.
    // 25/11: 11 â†’ 12 â€” آ«ط§ظ„ط£طµط§ظ„ط© ظˆط§ظ„ط¨ط§ط±ظƒظˆط¯آ» (its two screens open on settings.view), right after آ«ط§ظ„ظ†ط¸ط§ظ…آ».
    // P6a: 12 → 13 with «محرر القواعد», right before the staff.
    expect(SETTINGS_CARDS).toHaveLength(13);
    expect(SETTINGS_CARDS.slice(-3).map((c) => c.key)).toEqual(ADMIN_CARDS);
    expect(SETTINGS_CARDS.at(-4)!.key).toBe('staff-rules');
  });

  // 18/11 (R6), restated: was «the door is the union of the permissions of every screen behind it». The door's permissions may not
  // change (the path-permission pair pin of R0), and the staff and control screens are behind it now. So: the door is the union of
  // the EIGHT SETTINGS cards (as on 18/11); the two admin cards are drawn for whoever may open a screen on them, and a person who
  // cannot open the door reaches those screens through the line, which leads to their own first screen (`hubHref`).
  it('and the door opens for whoever may open any one of the SETTINGS screens behind it, and nobody else', () => {
    const settingsCards = SETTINGS_CARDS.filter((c) => !ADMIN_CARDS.includes(c.key));
    // 19/11 (R15a): 8 → 9 with «قواعد الموظفين»; its key, `settings.view`, is already one of the door's, so the union below did not move.
    // 25/11: 9 â†’ 10 with آ«ط§ظ„ط£طµط§ظ„ط© ظˆط§ظ„ط¨ط§ط±ظƒظˆط¯آ»; its key, `settings.view`, is already one of the door's, so the union did not move.
    expect(settingsCards).toHaveLength(10);
    const behind = settingsCards.flatMap((c) => c.paths).flatMap((p) => findRoute(p)!.permissions ?? []);
    expect([...new Set(findRoute('/settings')!.permissions)].sort()).toEqual([...new Set(behind)].sort());
  });

  it('and a person who may not open the door reaches their admin screen by the line — only users, only audit, only commission', () => {
    const line = (...keys: string[]) => {
      const groups = menuOf(...keys);
      const { container, unmount } = render(<Sidebar groups={groups} />);
      const links = menuLinks(container).map((a) => [a.textContent, a.getAttribute('href')]);
      unmount();
      return links;
    };
    // Only `users.view`: «الإدارة» leads to the staff screen, not to a door they would be refused at.
    expect(line('users.view')).toEqual([['الإدارة', '/admin/users']]);
    // 22/11: `audit.view` opens «أعطال التطبيق» too; the line still leads to the first of its screens, «سجل التدقيق».
    expect(line('audit.view')).toEqual([['الإدارة', '/control/audit']]);
    // Only `commission.view`: the commission is «المال»'s only screen for them (so the line takes its name), AND it opens the door
    // (its card is there) — two ways in.
    expect(line('commission.view')).toEqual([['العمولات', '/settings/commission'], ['الإدارة', '/settings']]);
  });

  it('and the page draws a card, with a link for each screen the person may open', () => {
    render(<SettingsHomeScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'الإعدادات' })).toBeTruthy();
    // 18/11 (R6): 8 → 10 cards for whoever may open everything (8 settings + 2 admin).
    // 19/11 (R15a): 10 → 11 with «قواعد الموظفين» (9 settings + 2 admin).
    // 25/11: 11 â†’ 12 with آ«ط§ظ„ط£طµط§ظ„ط© ظˆط§ظ„ط¨ط§ط±ظƒظˆط¯آ».
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(13);
    expect(screen.getByRole('link', { name: 'الموظفين' }).getAttribute('href')).toBe('/admin/users');
    expect(screen.getByRole('link', { name: 'سجل التدقيق' }).getAttribute('href')).toBe('/control/audit');
    const link = screen.getByRole('link', { name: 'البلدان والمتاجر' });
    expect(link.getAttribute('href')).toBe('/settings/geo');
    // A card's links are the screens' own names, as the menu used to say them.
    expect(screen.getByRole('link', { name: 'بكسل الإعلانات' }).getAttribute('href')).toBe('/settings/tracking');
    expect(screen.getByRole('link', { name: 'المهام المجدولة' }).getAttribute('href')).toBe('/admin/jobs');
  });

  it('and a card with nothing the person may open is not drawn at all', () => {
    may.allow = (path) => path === '/settings/geo' || path === '/settings/commission';
    render(<SettingsHomeScreen />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['البلدان والمتاجر', 'العمولات']);
    expect(screen.queryByRole('link', { name: 'شركات الشحن وأجورها' })).toBeNull();
  });

  it('and a card holding two screens shows only the one that may be opened', () => {
    may.allow = (path) => path === '/settings/channels';
    render(<SettingsHomeScreen />);
    expect(screen.getByRole('link', { name: 'قنوات الطلبات' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'بكسل الإعلانات' })).toBeNull();
  });
});

// ───────────────────────── where an ad platform sends somebody back ─────────────────────────

describe('the return from an ad platform', () => {
  it('— success says so, with the platform and how many accounts, and links to where they are', () => {
    here.search = new URLSearchParams('connect=connected&platform=META&count=2');
    render(<SettingsHomeScreen />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('تمّ الربط مع ميتا — 2 حساب إعلاني.');
    expect(within(status).getByRole('link', { name: 'بكسل الإعلانات' }).getAttribute('href')).toBe('/settings/tracking');
  });

  it('and the sentence offers its link only to somebody who may open where it leads', () => {
    here.search = new URLSearchParams('connect=connected&platform=META&count=2');
    may.allow = (path) => path !== '/settings/tracking';
    render(<SettingsHomeScreen />);
    const status = screen.getByRole('status');
    // They still hear how it went; they are just not handed a door they cannot open.
    expect(status.textContent).toContain('تمّ الربط مع ميتا');
    expect(within(status).queryByRole('link')).toBeNull();
  });

  it('and a refusal says so in plain words, never in a code', () => {
    here.search = new URLSearchParams('connect=declined&platform=TIKTOK');
    render(<SettingsHomeScreen />);
    expect(screen.getByRole('status').textContent).toContain('رفضتَ الربط عند تيك توك، فلم يُربط شيء.');
  });

  it('and no return, no sentence', () => {
    render(<SettingsHomeScreen />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('and every outcome the callback can send has a sentence of its own', () => {
    const callback = stripComments(repoFile('src/app/api/settings/ad-accounts/oauth/[platform]/callback/route.ts'));
    const sent = [...callback.matchAll(/back\('([a-z-]+)'/g)].map((m) => m[1]);
    expect(sent.length).toBeGreaterThan(6);
    const generic = connectNotice('something-new')!.text;
    for (const outcome of new Set(sent)) {
      const notice = connectNotice(outcome, 'META', '1');
      expect(notice, outcome).toBeTruthy();
      expect(notice!.text, `${outcome}: يقع على الجملة العامّة`).not.toBe(generic);
    }
  });

  it('and success is the only good news — and a count that is not a number is not printed', () => {
    expect(connectNotice('connected', 'SNAPCHAT', '3')).toEqual({ tone: 'good', text: 'تمّ الربط مع سناب شات — 3 حساب إعلاني.' });
    expect(connectNotice('connected', 'META', 'abc<script>')!.text).toBe('تمّ الربط مع ميتا.');
    // Digits only, and no more than three: a count is a number of accounts, not whatever the address carries —
    // `Number()` would turn each of these into a figure the sentence would then print.
    for (const odd of ['99999', '1e3', '-5', '0x10', '2 ', '']) {
      expect(connectNotice('connected', 'META', odd)!.text, `«${odd}»`).toBe('تمّ الربط مع ميتا.');
    }
    for (const bad of ['declined', 'platform-refused', 'bad-state', 'no-code', 'exchange-failed', 'list-failed', 'no-accounts', 'unsupported']) {
      expect(connectNotice(bad)!.tone, bad).toBe('bad');
    }
    expect(connectNotice(null)).toBeNull();
  });

  it('and the page the callback has always redirected to is a page now', () => {
    const callback = repoFile('src/app/api/settings/ad-accounts/oauth/[platform]/callback/route.ts');
    expect(callback).toContain('/settings?');
    expect(findRoute('/settings')).toBeTruthy();
    expect(() => repoFile('src/app/(system)/(shell)/settings/page.tsx')).not.toThrow();
  });
});

// ───────────────────────── the sidebar source ─────────────────────────

describe('how it is wired', () => {
  it('— the sidebar asks the hub helper, not its own copy, what a line is called and where it leads', () => {
    const bar = stripComments(repoFile('src/components/shell/Sidebar.tsx'));
    expect(bar).toContain('hubHref(group)');
    expect(bar).toContain('hubLabel(group)');
  });

  it('and the pills and the sidebar read the SAME menu — the one the shell hands down — not the registry', () => {
    const tabs = stripComments(repoFile('src/components/shell/HubTabs.tsx'));
    expect(tabs, 'الشريط يقرأ السجلّ لا القائمة الممنوحة').not.toMatch(/from '@\/lib\/route-registry'[^;]*\bNAV\b/);
    expect(tabs).toContain('hubAt(groups, pathname)');
  });
});
