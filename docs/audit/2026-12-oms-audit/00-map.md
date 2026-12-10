# 00 — The map: screens → tabs → fields and buttons → API

Audit of 2026-12-10, repository `iahmed30004000-wq/zaki-ai-OSM` at commit `7af334d` of `main`. Everything here was read from the code or seen on a LOCAL copy of the app (docker PostgreSQL, the repository's migrations and seed, fake data only). Nothing live was called.

## 1. How the map was built, and its size

| Source | What it gives | Count |
|---|---|---|
| `src/lib/route-registry.ts` (`NAV`) | the menu: groups and screens, with the permission keys that show them | 9 groups · 64 screens |
| `src/app/**/page.tsx` | every page the app can render | 94 pages (30 outside the menu: detail pages, sign-in pages, public pages) |
| `src/app/api/**/route.ts` | every API door | 517 files · 749 handlers (GET 316 · POST 269 · PUT 67 · PATCH 57 · DELETE 40), plus 14 OPTIONS and 1 HEAD; two more route files outside `/api`: `src/app/s/[store]/sitemap.xml/route.ts`, `src/app/lp/[slug]/raw/route.ts` |
| server actions (`'use server'`) | — | 0: every write goes through an API route |
| Playwright press pass, both widths | every button of every screen pressed once on a throw-away copy of the local database: the dialogs, menus, navigations and writes behind them | §8 |
| Playwright walk, 1280×900 and 390×844 | what each screen really draws: tabs, buttons, fields, tables, the API calls it makes, console and page errors, sideways overflow | see §2 |
| Code reading per area (eleven passes) | dialogs, menus and states a walk cannot reach by itself, and the API door behind each control | appendices in `map/` |

Appendices (same folder):
- [`map/orders.md`](map/orders.md) — orders list, the order window, quick order, AI intake, import, customers, change requests, discount alerts
- [`map/confirmation.md`](map/confirmation.md) — «شغلي», the distribution screens, queue, follow-up, win-back list, the pull and its doors
- [`map/rules.md`](map/rules.md) — the rules editor (simple and pro), its doors and the engine's entry points
- [`map/shipping.md`](map/shipping.md) — preparation, new shipment, batches, tracking, returns, courier doors
- [`map/inventory.md`](map/inventory.md) — products, offers, variants, balances, manufacturing, movements, transfers, exits, counts
- [`map/finance.md`](map/finance.md) — agents' hands, collection, matching, closing, wallets, expenses, commission, payroll, profit
- [`map/intake.md`](map/intake.md) — the order doors: public page, storefront, v1, Telegram, WhatsApp bot, file import, AI intake
- [`map/storefront.md`](map/storefront.md) — storefront and landing-page staff screens, the public pages and their doors
- [`map/admin.md`](map/admin.md) — settings, users and roles, reports, AI settings, scheduled jobs, ads
- [`map/security.md`](map/security.md) — sign-in, sessions, permissions, the people screens; where a screen's key differs from its door's key (written in Arabic by its auditor)
- [`map/api-routes.md`](map/api-routes.md) — **every API handler** (749 rows): who is asked, which key, which scope, the screen that calls it
- [`map/frontend.md`](map/frontend.md) — the shell, shared components, hooks, caches and polling

## 2. Coverage — every screen opened at both widths

Signed in as a company admin (role `COMPANY_ADMIN`) on the Syrian fake store «متجر سوريا التجريبي» (USD) and again on the Jordanian fake store (JOD), with the scenario data in place (orders in every state, stock in two warehouses, couriers, wallets, landing pages). `✓` = the screen drew its own content; a count is the number of tabs pressed one by one on that screen.

| # | Group | Screen | URL | 1280 px | 390 px | Tabs pressed | Buttons · fields (1280) | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | اليوم | لوحة التحكم | `/dashboard` | ✓ | ✓ | 0 | 6 · 0 |  |
| 2 | الطلبات | الطلبات | `/orders` | ✓ | ✓ | 12 | 129 · 32 |  |
| 3 | الطلبات | زبائن ما كمّلوا | `/abandoned-carts` | ✓ | ✓ | 3 | 8 · 6 |  |
| 4 | الطلبات | العملاء | `/customers` | ✓ | ✓ | 0 | 57 · 5 |  |
| 5 | الطلبات | طلبات تلجرام | `/growth/telegram/orders` | ✓ | ✓ | 4 | 10 · 1 |  |
| 6 | الطلبات | صندوق الواتساب | `/growth/whatsapp/inbox` | ✓ | ✓ | 0 | 2 · 0 |  |
| 7 | الطلبات | رسائل اللاندينج | `/growth/landing-chats` | ✓ | ✓ | 0 | 5 · 1 |  |
| 8 | التأكيد | شغلي | `/confirmation/mine` | ✓ as confirmation agent | ✓ as confirmation agent | 4 | 8 · 1 | the seeded company-admin template lacks the key (confirmation.work / confirmation.pull); opened as confirmation agent |
| 9 | التأكيد | الطلبات الجديدة | `/confirmation/queue` | → /confirmation/distribution | → /confirmation/distribution | 3 | 124 · 1 | redirects to `/confirmation/distribution?view=stages` |
| 10 | التأكيد | التوزيع | `/confirmation/distribution` | ✓ | ✓ | 3 | 124 · 1 |  |
| 11 | التأكيد | المتابعة | `/confirmation/follow-up` | → /confirmation/distribution | → /confirmation/distribution | 3 | 16 · 5 | redirects to `/confirmation/distribution?view=deferred` |
| 12 | التأكيد | قايمة الاسترجاع | `/confirmation/winback-list` | ✓ as confirmation agent | ✓ as confirmation agent | 0 | 2 · 0 | the seeded company-admin template lacks the key (confirmation.work); opened as confirmation agent |
| 13 | الشحن | التجهيز | `/ops/preparation` | ✓ | ✓ | 0 | 62 · 2 |  |
| 14 | الشحن | إنشاء شحنة | `/ops/shipments/new` | ✓ | ✓ | 0 | 50 · 22 |  |
| 15 | الشحن | دفعات الشحن | `/ops/batches` | ✓ | ✓ | 0 | 28 · 2 |  |
| 16 | الشحن | متابعة الشحن | `/ops/tracking` | ✓ | ✓ | 0 | 49 · 9 |  |
| 17 | الشحن | المرتجعات | `/ops/returns` | ✓ | ✓ | 0 | 11 · 7 |  |
| 18 | المخزون والمنتجات | المنتجات | `/products` | ✓ | ✓ | 0 | 20 · 1 |  |
| 19 | المخزون والمنتجات | أرصدة المخزون | `/inventory/balances` | ✓ | ✓ | 0 | 5 · 2 |  |
| 20 | المخزون والمنتجات | تشغيلات الإنتاج | `/manufacturing` | ✓ | ✓ | 3 | 14 · 0 |  |
| 21 | المخزون والمنتجات | حركات المخزون | `/inventory/movements` | ✓ | ✓ | 0 | 3 · 3 |  |
| 22 | المخزون والمنتجات | نقل البضاعة | `/inventory/transfers` | ✓ | ✓ | 0 | 2 · 0 |  |
| 23 | المخزون والمنتجات | إخراج بضاعة | `/inventory/exits` | ✓ | ✓ | 0 | 4 · 0 |  |
| 24 | المخزون والمنتجات | الجرد | `/inventory/counts` | ✓ | ✓ | 0 | 2 · 0 |  |
| 25 | المال | عهدة المندوبين | `/finance/agents` | ✓ | ✓ | 0 | 3 · 0 |  |
| 26 | المال | التحصيل والكشوف | `/finance/collection` | ✓ | ✓ | 0 | 3 · 3 |  |
| 27 | المال | المطابقة | `/finance/matching` | ✓ | ✓ | 2 | 6 · 1 |  |
| 28 | المال | الإغلاق اليومي | `/finance/closing` | ✓ | ✓ | 0 | 4 · 1 |  |
| 29 | المال | المحافظ والحركات | `/finance/wallets` | ✓ | ✓ | 0 | 16 · 3 |  |
| 30 | المال | التحويلات | `/finance/transfers` | ✓ | ✓ | 0 | 16 · 6 |  |
| 31 | المال | الأرباح | `/finance/profit` | ✓ | ✓ | 0 | 6 · 0 |  |
| 32 | المال | العمولات | `/settings/commission` | ✓ | ✓ | 0 | 10 · 14 |  |
| 33 | المال | قواعد المال | `/finance/rules` | ✓ | ✓ | 0 | 2 · 1 |  |
| 34 | التقارير | لوحة الأداء | `/growth/performance` | ✓ | ✓ | 4 | 12 · 0 | refused calls: GET /api/performance/commission-preview → 403 |
| 35 | التقارير | الحملات | `/growth/campaigns` | ✓ | ✓ | 0 | 12 · 0 | refused calls: GET /api/landing-pages → 403 |
| 36 | التقارير | مركز الذكاء | `/growth/intelligence` | ✓ | ✓ | 4 | 8 · 1 |  |
| 37 | التقارير | منصّة التجريب | `/growth/bench` | ✓ | ✓ | 0 | 2 · 0 |  |
| 38 | التقارير | المساعد الذكي | `/assistant` | ✓ | ✓ | 0 | 9 · 1 | phone: page scrolls sideways (406 > 390) |
| 39 | واجهة المتجر | المتجر | `/store` | ✓ | ✓ | 0 | 9 · 2 |  |
| 40 | واجهة المتجر | صفحات الهبوط | `/store/landing-pages` | ✓ as super admin | ✓ as super admin | 0 | 20 · 0 | the seeded company-admin template lacks the key (landing_pages.view); opened as super admin |
| 41 | الإدارة | الإعدادات | `/settings` | ✓ | ✓ | 0 | 2 · 0 |  |
| 42 | الإدارة | البلدان والمتاجر | `/settings/geo` | ✓ | ✓ | 0 | 20 · 11 |  |
| 43 | الإدارة | شركات الشحن وأجورها | `/settings/couriers` | ✓ | ✓ | 0 | 13 · 2 |  |
| 44 | الإدارة | محرر القواعد | `/confirmation/rules` | ✓ | ✓ | 0 | 77 · 59 |  |
| 45 | الإدارة | قنوات الطلبات | `/settings/channels` | ✓ | ✓ | 0 | 3 · 0 |  |
| 46 | الإدارة | بكسل الإعلانات | `/settings/tracking` | ✓ | ✓ | 4 | 16 · 5 | refused calls: GET /api/settings/pages-link → 403 |
| 47 | الإدارة | الربط | `/settings/links` | ✓ | ✓ | 0 | 26 · 17 |  |
| 48 | الإدارة | الذكاء الاصطناعي والنصوص | `/settings/ai` | ✓ | ✓ | 0 | 8 · 3 | refused calls: GET /api/settings/ai/system → 403 |
| 49 | الإدارة | متجر التطبيقات | `/apps/store` | ✓ | ✓ | 0 | 10 · 0 |  |
| 50 | الإدارة | التطبيقات المثبتة | `/apps/installed` | ✓ | ✓ | 0 | 5 · 0 |  |
| 51 | الإدارة | إعدادات النظام | `/settings/system` | ✓ | ✓ | 0 | 4 · 2 |  |
| 52 | الإدارة | رموز الأصالة | `/settings/authenticity` | ✓ | ✓ | 0 | 9 · 3 |  |
| 53 | الإدارة | باركود المنتجات | `/settings/product-barcodes` | ✓ | ✓ | 0 | 109 · 1 |  |
| 54 | الإدارة | المهام المجدولة | `/admin/jobs` | ✓ | ✓ | 0 | 27 · 0 |  |
| 55 | الإدارة | قواعد الموظفين | `/admin/staff-rules` | ✓ | ✓ | 0 | 4 · 10 |  |
| 56 | الإدارة | الموظفين | `/admin/users` | ✓ | ✓ | 0 | 56 · 5 |  |
| 57 | الإدارة | الصلاحيات | `/admin/permissions` | ✓ | ✓ | 0 | 25 · 2 |  |
| 58 | الإدارة | طلبات التعديل | `/control/change-requests` | ✓ | ✓ | 0 | 6 · 0 |  |
| 59 | الإدارة | تنبيهات الخصم | `/control/discount-alerts` | ✓ | ✓ | 0 | 2 · 2 |  |
| 60 | الإدارة | خصومات الموظفين | `/control/penalties` | ✓ as accountant | ✓ as accountant | 0 | 4 · 0 | the seeded company-admin template lacks the key (penalties.view); opened as accountant |
| 61 | الإدارة | سجل التدقيق | `/control/audit` | ✓ | ✓ | 0 | 6 · 3 | refused calls: GET /api/audit/team-leader?day=2026-12-10 → 403 |
| 62 | الإدارة | أعطال التطبيق | `/control/app-errors` | ✓ | ✓ | 0 | 2 · 1 |  |
| 63 | الإدارة | القائمة السوداء | `/control/blacklist` | ✓ | ✓ | 0 | 4 · 2 |  |
| 64 | الإدارة | الملف الشخصي | `/admin/profile` | ✓ | ✓ | 0 | 154 · 5 |  |

### Pages outside the menu (detail pages, sign-in pages, public pages)

| Page | Opened as | Address used | 1280 px | 390 px | Notes |
|---|---|---|---|---|---|
| `/orders/[id]` | super admin | `/orders/<id>` | → /orders | → /orders | redirects to `/orders?highlight=<id>` and opens the order window |
| `/orders?highlight=<id> (the order window)` | super admin | `/orders?highlight=<id>` | ✓ | ✓ | the window itself: see `map/orders.md` §2 |
| `/products/[id]` | super admin | `/products/<id>` | ✓ | ✓ |  |
| `/admin/users/[id]` | super admin | `/admin/users/<id>` | ✓ | ✓ |  |
| `/abandoned-carts/[id]` | super admin | `/abandoned-carts/<id>` | ✓ | ✓ | cart created through the landing key door |
| `/store/landing-pages/library` | super admin | `/store/landing-pages/library` | ✓ | ✓ |  |
| `/store/landing-pages/[id]` | super admin | `/store/landing-pages/<id>` | ✓ | ✓ |  |
| `/store/landing-pages/[id]/editor` | super admin | `/store/landing-pages/<id>/editor` | ✓ | ✓ | phone: page scrolls sideways |
| `/lp/design-preview/[design]` | super admin | `/lp/design-preview/cod-bold?product=<id>` | ✓ | ✓ | staff only (`landing_pages.view`); anonymous → 404 |
| `/login` | nobody | `/login` | ✓ | ✓ |  |
| `/` | nobody | `/` | → /login | → /login | signed out → `/login` |
| `/register` | nobody | `/register` | ✓ | ✓ | self sign-up is off: the form says so |
| `/forgot-password` | nobody | `/forgot-password` | ✓ | ✓ |  |
| `/reset-password` | nobody | `/reset-password?token=not-a-real-token` | ✓ | ✓ | with a made-up token |
| `/pending` | an account with status PENDING | `/pending` | ✓ | ✓ |  |
| `/no-access` | an active account with no country | `/no-access` | → /entry | → /entry |  |
| `/entry` | a manager with no store chosen yet | `/entry` | → /dashboard | → /dashboard | the country and store picker |
| `/lp/[slug]` | nobody | `/lp/audit-sy-cream` | ✓ | ✓ | four published fake pages opened; an order was sent through one |
| `/lp-cached/[slug]` | nobody | `/lp/audit-sy-cream` | ✓ | ✓ | reached only through the proxy rewrite when `LP_PAGE_CACHE=1` (second local instance); asked for by name it is 404 by design |
| `/s/[store]` | nobody | `/s/sy1` | ✓ | ✓ | storefront switched on for the fake store |
| `/s/[store]/shop` | nobody | `/s/sy1/shop` | ✓ | ✓ |  |
| `/s/[store]/p/[sku]` | nobody | `/s/sy1/p/AUD-SY-TSHIRT` | ✓ | ✓ |  |
| `/s/[store]/cart` | nobody | `/s/sy1/cart` | ✓ | ✓ |  |
| `/s/[store]/checkout` | nobody | `/s/sy1/checkout` | ✓ | ✓ |  |
| `/s/[store]/pages/[slug]` | nobody | `/s/sy1/pages/privacy` | ✓ | ✓ | a draft page is 404; opened after publishing it |
| `/s/[store]/thanks` | nobody | `/s/sy1/thanks` | ✓ | ✓ |  |
| `/s/[store]/track` | nobody | `/s/sy1/track` | ✓ | ✓ |  |
| `/s/[store]/r/[token]` | nobody | `/s/sy1/r/<id>.<signature>` | ✓ | ✓ | a real rating link of a delivered fake order; a made-up token draws the refusal |
| `/v/[slug]` | nobody | `/v/krym-tjryby-swrya?code=AUD-CODE-0001` | ✓ | ✓ | with a real code, a wrong code and no code |
| `/verify/[id]` | nobody | `/verify/<id>` | ✓ | ✓ |  |
| `/verify/p/[publicId]` | nobody | `/verify/p/oJqjcr53iPMn` | → /v/krym-tjryby-swrya | → /v/krym-tjryby-swrya | permanent redirect to `/v/<slug>` |

## 3. What could not be reached, and why

Every screen and tab of the map was opened at both widths (§2: 64 registered screens and 31 pages outside the menu; four of the 64 as the role that holds their key, because the seeded company-admin template does not). What the walk could NOT see is listed here so that nobody reads a tick as more than it is.

| Not reached | Why | What stands in for it |
|---|---|---|
| The WhatsApp inbox with conversations, a WhatsApp send, the bot answering a customer | no WhatsApp number may be linked from here: Meta is never called | the screen was opened in its «not linked» state; the code was read and the hand-backs carry failing tests (`map/intake.md`, A-084 … A-090) |
| Telegram order messages arriving | no bot token; Telegram is never called | the review screen was opened empty; the inbound door was driven in tests (A-088) |
| A courier's API (send, label, status feed) | couriers are never called; the local couriers are of the manual kind | code read + tests (`map/shipping.md`) |
| Meta ad accounts, spend sync, conversions actually sent | Meta is never called; no ad token exists locally | the screens were opened empty; code read (A-110, A-111) |
| Any AI answer (assistant, daily summary, AI intake, the rule-writing model, the bot) | no model is configured locally and no customer data may reach an external model; the doors answered their «not configured» sentence | code read; `aiChat({ localOnly })` was read, not exercised |
| E-mail, push notifications, the installed app (PWA) | no mail or push service locally; the service worker registers in production builds only | code read (`map/frontend.md`) |
| `/s/main` (the seeded store's storefront) | the storefront is switched off for the seeded store → 404 by design | the storefront was switched on for the invented store `sy1` and walked there |
| `/lp-cached/[slug]` asked for by name | 404 by design: it is served only through the proxy rewrite when `LP_PAGE_CACHE=1` | opened through the rewrite on a second local instance |
| Screens seen only in their empty state: `/control/app-errors`, `/control/discount-alerts`, `/control/change-requests`, `/control/blacklist`, `/apps/installed`, `/growth/whatsapp/inbox`, `/growth/landing-chats`, `/growth/bench`, `/settings/channels`, `/finance/closing`, `/finance/matching`, `/inventory/counts`, `/inventory/transfers`, `/inventory/exits` | the invented data holds no row of that kind (or the row needs one of the services above) | their dialogs and filled states were read from the code and are in the area appendices |
| Dialogs inside dialogs, and the second step of a wizard | the press pass presses each button of a screen once and closes what opens; it does not go on inside | the area appendices list them from the code; the order window, the desk and the quick order were walked by hand-written scripts (`proofs/runtime/`) |
| Rows after the first, in a table whose rows carry the same buttons | the pass presses the buttons of the first row and counts the rest as «repeated» | the count is printed per screen in §6 |
| Buttons the click could not reach (covered by a floating control, off-screen at that width, or re-drawn away) | 163 at 1280 px and 137 at 390 px, named per screen in §6 | none of them is a control that exists at one width only; each was reached at the other width or read in the code |
| Downloaded files (CSV, Excel, PDF waybills, the backup file) | the download was started, the file was not opened | the export doors were read (`map/api-routes.md`) |
| A real five-minute wait for the edit lock | the expiry was moved into the past in the throw-away database instead of waiting | `proofs/runtime/lock-expiry.mjs.md` |
| Production itself | read-only on everything live: nothing of crm.zakiai.io, Coolify or the production database was called or read | three findings therefore carry «check on live» (A-068, A-109, A-127) and are listed in 03-decisions-for-ahmad.md |

## 4. Who reaches what — the same 64 screens under each role

The seeded role templates of the repository, one fake account per role, at 1280 px. `✓` = the screen drew; `✗` = «لا تملك صلاحية لهذه الشاشة»; `→` = sent to another screen. The server-side answer of every API door is in [`map/api-routes.md`](map/api-routes.md) — the screen hiding a control is never taken as protection.

| Screen | CONF. AGENT | CONF. SUPERVISOR | MANAGER | ACCOUNTANT | DELIVERY MANAGER | WAREHOUSE | SETTLEMENT OFFICER | MODERATOR |
|---|---|---|---|---|---|---|---|---|
| لوحة التحكم `/dashboard` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| الطلبات `/orders` | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| زبائن ما كمّلوا `/abandoned-carts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| العملاء `/customers` | ✓ | ✓ | ✓ | ✗ | ✓ | ✗ | ✗ | ✓ |
| طلبات تلجرام `/growth/telegram/orders` | ✓ | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| صندوق الواتساب `/growth/whatsapp/inbox` | ✓ | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| رسائل اللاندينج `/growth/landing-chats` | ✓ | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| شغلي `/confirmation/mine` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الطلبات الجديدة `/confirmation/queue` | → | → | → | → | → | → | → | → |
| التوزيع `/confirmation/distribution` | → | ✓ | ✓ | → | → | → | → | → |
| المتابعة `/confirmation/follow-up` | → | → | → | → | → | → | → | → |
| قايمة الاسترجاع `/confirmation/winback-list` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| التجهيز `/ops/preparation` | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ | ✗ |
| إنشاء شحنة `/ops/shipments/new` | ✗ | ✗ | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ |
| دفعات الشحن `/ops/batches` | ✗ | ✗ | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ |
| متابعة الشحن `/ops/tracking` | ✗ | ✗ | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ |
| المرتجعات `/ops/returns` | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ | ✗ |
| المنتجات `/products` | ✓ | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| أرصدة المخزون `/inventory/balances` | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ | ✗ |
| تشغيلات الإنتاج `/manufacturing` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| حركات المخزون `/inventory/movements` | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ | ✗ |
| نقل البضاعة `/inventory/transfers` | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ | ✗ |
| إخراج بضاعة `/inventory/exits` | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ | ✗ |
| الجرد `/inventory/counts` | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ | ✗ |
| عهدة المندوبين `/finance/agents` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ |
| التحصيل والكشوف `/finance/collection` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ |
| المطابقة `/finance/matching` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ |
| الإغلاق اليومي `/finance/closing` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ |
| المحافظ والحركات `/finance/wallets` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ |
| التحويلات `/finance/transfers` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ |
| الأرباح `/finance/profit` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ |
| العمولات `/settings/commission` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| قواعد المال `/finance/rules` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| لوحة الأداء `/growth/performance` | ✗ | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| الحملات `/growth/campaigns` | ✗ | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| مركز الذكاء `/growth/intelligence` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| منصّة التجريب `/growth/bench` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| المساعد الذكي `/assistant` | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✓ |
| المتجر `/store` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| صفحات الهبوط `/store/landing-pages` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الإعدادات `/settings` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| البلدان والمتاجر `/settings/geo` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| شركات الشحن وأجورها `/settings/couriers` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| محرر القواعد `/confirmation/rules` | ✗ | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| قنوات الطلبات `/settings/channels` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| بكسل الإعلانات `/settings/tracking` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الربط `/settings/links` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الذكاء الاصطناعي والنصوص `/settings/ai` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| متجر التطبيقات `/apps/store` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| التطبيقات المثبتة `/apps/installed` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| إعدادات النظام `/settings/system` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| رموز الأصالة `/settings/authenticity` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| باركود المنتجات `/settings/product-barcodes` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| المهام المجدولة `/admin/jobs` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| قواعد الموظفين `/admin/staff-rules` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الموظفين `/admin/users` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الصلاحيات `/admin/permissions` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| طلبات التعديل `/control/change-requests` | ✗ | ✓ | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ |
| تنبيهات الخصم `/control/discount-alerts` | ✗ | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| خصومات الموظفين `/control/penalties` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ |
| سجل التدقيق `/control/audit` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ |
| أعطال التطبيق `/control/app-errors` | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ |
| القائمة السوداء `/control/blacklist` | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| الملف الشخصي `/admin/profile` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

Reached screens per role: CONFIRMATION_AGENT 12 · CONFIRMATION_SUPERVISOR 13 · MANAGER 47 · ACCOUNTANT 17 · DELIVERY_MANAGER 20 · WAREHOUSE 9 · SETTLEMENT_OFFICER 15 · MODERATOR 12.

## 5. The shell — what surrounds every screen

Full detail, with file and line, in [`map/frontend.md`](map/frontend.md). In short:

| Piece | Controls | Door |
|---|---|---|
| Top bar (`shell/Header.tsx`) | menu button (phone) · store chip «{country} · {store}» → `/entry?change=1` · search trigger (Ctrl K) · install-app button · shift chip «استلمت» / «في الدوام» / «سلّمت» · work chips (3 on a desk, 1 on a phone) · bell · name → `/admin/profile` · sign out | `GET/POST /api/attendance/mark` · `GET /api/me/work` · `GET/PATCH /api/notifications` · `POST /api/auth/logout` |
| Sidebar, 768px and wider (`shell/Sidebar.tsx`) | nine groups from `route-registry.ts`, filtered by the user's keys and by her saved arrangement; fold, pin, rail; badges | `GET/PUT/DELETE /api/nav/arrangement` |
| Phone bar and «المزيد» sheet (`shell/MobileNav.tsx`) | four slots + «المزيد»; the sheet lists every remaining screen, the profile and sign-out | — |
| Hub pills (`shell/HubTabs.tsx`) | the screens of the group as pills above the page; «التالي: …» | — |
| Command palette (`shell/CommandPalette.tsx`) | counters, search (people, products; records for the super admin), screens, «+ أنشئ», actions: «اسحب الطلب التالي», «لخّصلي اليوم», «تبديل المتجر أو البلد», sign out | `GET/POST /api/palette` · `POST /api/palette/today` · `POST /api/confirmation/pull` |
| Store and country picker (`/entry`) | «اختر البلد» → «اختر المتجر» · «إضافة بلد» · «إضافة متجر» | `POST /api/context` (sets the browser-wide cookie — finding A-123) · `POST /api/geo/countries` · `POST /api/geo/stores` |
| Assistant bubble (`ai/AiDock.tsx`, key `ai.use`) | «افتح المساعد الذكي» · new chat · minimise · close and clear · send | `POST /api/ai/chat` |
| Notification cards, offline banner, idle guard (20 minutes → sign out), watermark, first-run tour, screen guide «اشرح لي هذه الشاشة», preview-as, bulk bar | see `map/frontend.md` §6 | `PATCH /api/profile/tour` · `PATCH /api/profile/theme` · `POST/DELETE /api/preview` |
| Error, not-found and forbidden pages | «تعذّر فتح هذه الشاشة» + «أعد المحاولة» · «الصفحة غير موجودة» · «لا تملك صلاحية لهذه الشاشة» | — |

The shared kit behind every form — `Button`, `Modal`, `Confirm`, `Toast`, `apiFetch` (15 s abort, 401 → `/login`), the polling loops and the client caches — is mapped in `map/frontend.md` §7–§10. The internal system keeps no server data cache; every staleness found is client state.

## 6. Screen by screen — what is drawn, and the doors behind it

For each screen: the tabs it has (each was pressed), the buttons and fields drawn at 1280 px with the fake data, the API calls the screen made while it loaded, the API doors its components call in code (`METHOD path [permission keys asked by the door]`), and what the press pass met when it pressed every button once (§8). Controls that only appear inside a dialog, a row menu or a later state are in the area appendix named beside the screen.

### Group «اليوم»

#### لوحة التحكم — `/dashboard`
- Shown to: `dashboard.view` · file `src/app/(system)/(shell)/dashboard/page.tsx` · deep map: `map/admin.md`
- Buttons (6): «اشرح لي هذه الشاشة» · «إدخال بالذكاء الاصطناعي» · «طلب سريع» · «10 ديسمبر 2026» · «امسح التاريخ» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/geo/regions 200` · `GET /api/analytics/daily?from=2026-12-10&to=2026-12-10 200` · `GET /api/analytics?period=today 200`
- API doors called by its components (17): `GET /api/analytics/daily [reports.view]` · `GET /api/analytics [reports.view]` · `GET /api/auth/me` · `POST /api/confirmation/pull [confirmation.pull]` · `GET/POST /api/customers [customers.view, customers.view_basic, customers.create]` · `GET /api/geo/regions` · `GET /api/me/work [confirmation.pull, confirmation.supervise]` · `POST /api/orders/[id]/confirmation [orders.confirm, orders.unlock, orders.edit, orders.contact_log, orders.cancel, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `POST/GET /api/orders/[id]/transfer [orders.release, confirmation.reassign, confirmation.work, orders.view, orders.assign]` · `POST /api/orders/ai-intake [orders.create, orders.assign, confirmation.work, confirmation.supervise, ai.assist, customers.view, customers.view_basic]` · `GET /api/orders/eta` · `GET /api/orders/form-options [orders.create, orders.assign]` · `GET/POST /api/orders [orders.view, confirmation.supervise, orders.create, orders.import, orders.assign]` · `GET /api/orders/shipping/performance [reports.view, finance.view, orders.change_status]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 6 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «لوحة التحكم»; «إدخال بالذكاء الاصطناعي» → dialog «إدخال طلب بالذكاء الاصطناعي» — fields: الاسم: عبدالله عبدالقادر … — buttons: «لصق من الحافظة» «تحليل الطلب بالذكاء ا…»; «طلب سريع» → dialog «طلب سريع جديد» — fields: مثال: 09xxxxxxxx · اسم العميل الكامل * · رقم بديل · المحافظة · الشارع، البناء، المنطقة... · select · number · number · +6 — buttons: «صابون تجريبي بلا عروض…» «غيّر المنتج» «أنقص الكمية» (shut) «زد الكمية» (shut) «أضف منتجاً آخر» «إلغاء» «إنشاء الطلب (7.00 USD)» (shut)
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 6 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click

### Group «الطلبات»

#### الطلبات — `/orders`
- Shown to: `orders.view` · file `src/app/(system)/(shell)/orders/page.tsx` · deep map: `map/orders.md`
- Tabs (12): «الكل77» · «جديد44» · «قيد التأكيد5» · «مؤكد11» · «جاهز للشحن1» · «مشحون3» · «مسلَّم2» · «مسلَّم جزئياً1» · «لا يرد2» · «مؤجل2» · «مرتجع2» · «ملغى4»
- Buttons (214): «اشرح لي هذه الشاشة» · «(icon only)» · «إدخال طلب سريع» · «بحث» · «مسح» · «متأخرة 10 أيام+ من الشحن» · «كل المنتجات» · «تاريخ الطلب» · «احفظ هذا العرض» · «الكل77» · «جديد44» · «قيد التأكيد5» · «مؤكد11» · «جاهز للشحن1» · «مشحون3» · «مسلَّم2» · «مسلَّم جزئياً1» · «لا يرد2» · «مؤجل2» · «مرتجع2» · «ملغى4» · «إظهار كل النتائج (77)» · «افتح الطلب SY1-2026-0077» · «نسخ رقم الطلب SY1-2026-0077» · «واتساب» · «السجل 0» · «افتح الطلب SY1-2026-0076» · «نسخ رقم الطلب SY1-2026-0076» · «افتح الطلب SY1-2026-0075» · «نسخ رقم الطلب SY1-2026-0075» · «افتح الطلب SY1-2026-0074» · «نسخ رقم الطلب SY1-2026-0074» · «افتح الطلب SY1-2026-0073» · «نسخ رقم الطلب SY1-2026-0073» · «افتح الطلب SY1-2026-0072» · «نسخ رقم الطلب SY1-2026-0072» · «افتح الطلب SY1-2026-0071» · «نسخ رقم الطلب SY1-2026-0071» · «افتح الطلب SY1-2026-0070» · «نسخ رقم الطلب SY1-2026-0070» · «افتح الطلب SY1-2026-0069» · «نسخ رقم الطلب SY1-2026-0069» · «افتح الطلب SY1-2026-0068» · «نسخ رقم الطلب SY1-2026-0068» · «افتح الطلب SY1-2026-0067» · «نسخ رقم الطلب SY1-2026-0067» · «افتح الطلب SY1-2026-0066» · «نسخ رقم الطلب SY1-2026-0066» · «افتح الطلب SY1-2026-0065» · «نسخ رقم الطلب SY1-2026-0065» · «افتح الطلب SY1-2026-0064» · «نسخ رقم الطلب SY1-2026-0064» · «افتح الطلب SY1-2026-0063» · «نسخ رقم الطلب SY1-2026-0063» · «افتح الطلب SY1-2026-0062» · «نسخ رقم الطلب SY1-2026-0062» · «افتح الطلب SY1-2026-0061» · «نسخ رقم الطلب SY1-2026-0061» · «افتح الطلب SY1-2026-0060» · «نسخ رقم الطلب SY1-2026-0060» · «افتح الطلب SY1-2026-0059» · «نسخ رقم الطلب SY1-2026-0059» · «افتح الطلب SY1-2026-0058» · «نسخ رقم الطلب SY1-2026-0058» · «افتح الطلب SY1-2026-0057» · «نسخ رقم الطلب SY1-2026-0057» · «افتح الطلب SY1-2026-0056» · «نسخ رقم الطلب SY1-2026-0056» · «اطبع بوليصة SY1-2026-0056» · «افتح الطلب SY1-2026-0055» · … (+144)
- Fields (65): ابحث في الطلبات [text] · فلتر الحالة [list] · فلتر الجهة [list] · فلتر المحافظة [list] · فلتر شركة الشحن [list] · فلتر ماسكه [list] · تحديد كل الطلبات في هذه الصفحة [checkbox] · تحديد الطلب SY1-2026-0077 [checkbox] · تحديد الطلب SY1-2026-0076 [checkbox] · تحديد الطلب SY1-2026-0075 [checkbox] · تحديد الطلب SY1-2026-0074 [checkbox] · تحديد الطلب SY1-2026-0073 [checkbox] · تحديد الطلب SY1-2026-0072 [checkbox] · تحديد الطلب SY1-2026-0071 [checkbox] · تحديد الطلب SY1-2026-0070 [checkbox] · تحديد الطلب SY1-2026-0069 [checkbox] · تحديد الطلب SY1-2026-0068 [checkbox] · تحديد الطلب SY1-2026-0067 [checkbox] · تحديد الطلب SY1-2026-0066 [checkbox] · تحديد الطلب SY1-2026-0065 [checkbox] · تحديد الطلب SY1-2026-0064 [checkbox] · تحديد الطلب SY1-2026-0063 [checkbox] · تحديد الطلب SY1-2026-0062 [checkbox] · تحديد الطلب SY1-2026-0061 [checkbox] · تحديد الطلب SY1-2026-0060 [checkbox] · تحديد الطلب SY1-2026-0059 [checkbox] · تحديد الطلب SY1-2026-0058 [checkbox] · تحديد الطلب SY1-2026-0057 [checkbox] · تحديد الطلب SY1-2026-0056 [checkbox] · تحديد الطلب SY1-2026-0055 [checkbox] · تحديد الطلب SY1-2026-0054 [checkbox] · تحديد الطلب SY1-2026-0053 [checkbox] · تحديد الطلب SY1-2026-0047 [checkbox] · تحديد الطلب SY1-2026-0046 [checkbox] · تحديد الطلب SY1-2026-0045 [checkbox] · تحديد الطلب SY1-2026-0021 [checkbox] · تحديد الطلب SY1-2026-0020 [checkbox] · تحديد الطلب SY1-2026-0019 [checkbox] · تحديد الطلب SY1-2026-0004 [checkbox] · تحديد الطلب SY1-2026-0001 [checkbox] · تحديد الطلب SY1-2026-0052 [checkbox] · تحديد الطلب SY1-2026-0051 [checkbox] · تحديد الطلب SY1-2026-0050 [checkbox] · تحديد الطلب SY1-2026-0049 [checkbox] · تحديد الطلب SY1-2026-0039 [checkbox] · تحديد الطلب SY1-2026-0030 [checkbox] · تحديد الطلب SY1-2026-0029 [checkbox] · تحديد الطلب SY1-2026-0028 [checkbox] · تحديد الطلب SY1-2026-0003 [checkbox] · تحديد الطلب SY1-2026-0002 [checkbox] · … (+15)
- Only at 390 px: «شُحنت منذ 10 أيام أو أكثر ولم تُسلَّم بعد — م…»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/views?screen=orders 200` · `GET /api/geo/regions 200` · `GET /api/orders/sources 200` · `GET /api/orders/holders 200` · `GET /api/delivery-providers 200` · `GET /api/products 200` · `GET /api/orders?page=1&limit=25&q=&status=all&productId=all&source=all 200` · `GET /api/whatsapp/here 200` · `GET /api/orders/summary?q=&status=all&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=NEW&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=NEW&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=CLAIMED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=CLAIMED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=CONFIRMED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=CONFIRMED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=READY_TO_SHIP&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=READY_TO_SHIP&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=SHIPPED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=SHIPPED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=DELIVERED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=DELIVERED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=PARTIALLY_DELIVERED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=PARTIALLY_DELIVERED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=NO_ANSWER&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=NO_ANSWER&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=POSTPONED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=POSTPONED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=RETURNED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=RETURNED&productId=all&source=all 200` · `GET /api/orders/summary?q=&status=CANCELLED&productId=all&source=all 200` · `GET /api/orders?page=1&limit=25&q=&status=CANCELLED&productId=all&source=all 200`
- API doors called by its components (50): `GET /api/auth/me` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `POST /api/confirmation/pull [confirmation.pull]` · `GET/PUT /api/customers/[id]/duplicates-exempt [confirmation.rules_edit]` · `GET/POST /api/customers [customers.view, customers.view_basic, customers.create]` · `GET/POST /api/delivery-providers [settings.edit]` · `GET /api/geo/regions` · `GET /api/me/work [confirmation.pull, confirmation.supervise]` · `GET/POST /api/moderators [users.view, commission.view]` · `GET/POST /api/ops/labels [ops.labels, customers.view, ops.labels_any]` · `POST /api/ops/shipments/hold [control.change_requests, ops.ship]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `POST /api/orders/[id]/call-logs [orders.view, orders.contact_log, orders.edit]` · `GET/POST /api/orders/[id]/change-requests [orders.view, orders.request_change, control.change_requests]` · `POST/DELETE /api/orders/[id]/claim [orders.unlock, orders.view, orders.claim, orders.release]` · `POST /api/orders/[id]/confirmation [orders.confirm, orders.unlock, orders.edit, orders.contact_log, orders.cancel, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/orders/[id]/delivery-attempts [orders.view, orders.change_status]` · `POST /api/orders/[id]/delivery-included [orders.view, orders.change_fee, orders.unlock]` · `GET /api/orders/[id]/duplicate-suspect` · `GET /api/orders/[id]/intake-flags` · `POST/PUT/DELETE /api/orders/[id]/lock [orders.edit]` · `GET/POST /api/orders/[id]/notes [orders.note]` · `GET/POST /api/orders/[id]/piece-requests [orders.view, orders.piece_decide, orders.edit]` · `GET/PUT /api/orders/[id]/pieces [orders.view, orders.edit, orders.piece_decide]` · `GET /api/orders/[id]/rating-link [orders.rating_link, orders.view]` · `GET/POST /api/orders/[id]/real-colours [orders.real_colours, orders.view]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET /api/orders/[id]/shape-risk` · `POST /api/orders/[id]/shipping [orders.view, orders.change_status, orders.unlock, orders.change_fee, ops.track]` · `GET /api/orders/[id]/timeline` · `POST/GET /api/orders/[id]/transfer [orders.release, confirmation.reassign, confirmation.work, orders.view, orders.assign]` · `POST /api/orders/ai-intake [orders.create, orders.assign, confirmation.work, confirmation.supervise, ai.assist, customers.view, customers.view_basic]` · `GET /api/orders/eta` · `GET /api/orders/form-options [orders.create, orders.assign]` · `GET /api/orders/holders [orders.view]` · `POST /api/orders/import/migrate [orders.import, orders.migrate]` · `GET/POST /api/orders/import [orders.create, products.view]` · `GET/POST /api/orders [orders.view, confirmation.supervise, orders.create, orders.import, orders.assign]` · `GET /api/orders/sources [orders.view]` · `GET /api/orders/summary [orders.view]` · `POST /api/piece-requests/[id]/decide [orders.piece_decide]` · `GET/POST /api/products [products.view, products.create]` · `GET /api/reports/export [reports.export]` · `GET/POST /api/settings/channels [orders.create, orders.view, settings.view, settings.edit]` · `GET/PUT /api/settings/messages [settings.messages]` · `GET/PUT/POST /api/views [roles.edit]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Press pass at 1280 px: 35 buttons pressed · 1 shut (disabled) · 97 repeated row buttons represented by the first row → 11 dialogs · 0 navigations · 4 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الطلبات»; «إدخال طلب سريع» → dialog «طلب سريع جديد» — fields: مثال: 09xxxxxxxx · اسم العميل الكامل * · رقم بديل · المحافظة · الشارع، البناء، المنطقة... · select · number · number · +6 — buttons: «صابون تجريبي بلا عروض…» «غيّر المنتج» «أنقص الكمية» (shut) «زد الكمية» (shut) «أضف منتجاً آخر» «إلغاء» «إنشاء الطلب (7.00 USD)» (shut); «مسح» → dialog «امسح بوليصة الطلب — QR أو باركود» — fields: اكتب المرجع يدوياً — buttons: «إدخال»; «SY1-2026-0077 جديد قيد العمل …» → dialog «الطلب SY1-2026-0077» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … · شامل التوصيل — buttons: «الطلب التالي» (shut) «الطلب السابق» «استلمه أنا» «طلبات سابقة (0)» «تعديل» «واتساب» «تعديل» +9; «SY1-2026-0021 قيد التأكيد قيد…» → dialog «الطلب SY1-2026-0021» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … · شامل التوصيل — buttons: «الطلب التالي» (shut) «الطلب السابق» «استلمه أنا» «سحبه منه» «تحويل لزميل» «طلبات سابقة (0)» «تعديل» +12; «SY1-2026-0056 مؤكد قيد العمل …» → dialog «الطلب SY1-2026-0056» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … · شامل التوصيل — buttons: «الطلب التالي» (shut) «الطلب السابق» «استلمه أنا» «طلبات سابقة (0)» «تعديل» «واتساب» «تعديل» +3; «اطبع بوليصة SY1-2026-0056» → dialog «(no title)» — buttons: «حسناً»; «SY1-2026-0048 جاهز للشحن مؤكد…» → dialog «الطلب SY1-2026-0048» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … · شامل التوصيل — buttons: «استلمه أنا» «طلبات سابقة (0)» «تعديل» «واتساب» «تعديل» «تم الشحن» «رقم التتبع» +3; «SY1-2026-0033 مشحون مؤكد وتم …» → dialog «الطلب SY1-2026-0033» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … — buttons: «الطلب التالي» (shut) «الطلب السابق» «استلمه أنا» «طلبات سابقة (0)» «تعديل» «واتساب» «تعديل» +6; «SY1-2026-0035 مسلَّم تم التسل…» → dialog «الطلب SY1-2026-0035» — fields: زبون جملة · القطعة 1 · اكتب ملاحظة لمن يكمل هذا … — buttons: «الطلب التالي» (shut) «الطلب السابق» «استلمه أنا» «طلبات سابقة (0)» «تعديل» «واتساب» «تعديل» +6; «SY1-2026-0036 مسلَّم جزئياً ت…» → dialog «الطلب SY1-2026-0036» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … — buttons: «استلمه أنا» «طلبات سابقة (0)» «تعديل» «واتساب» «تعديل» «انسخ رابط التقييم» «أضف الملاحظة (Enter)» (shut) +3
  - Refused on press (4xx): «اطبع بوليصة SY1-2026-0056» → `POST /api/ops/labels 409`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «جاهز للشحن1» · «إظهار كل النتائج (77)» · «السجل 0» · «افتح المساعد الذكي»
- Press pass at 390 px: 29 buttons pressed · 1 shut (disabled) · 97 repeated row buttons represented by the first row → 11 dialogs · 0 navigations · 3 not reached by the click
  - Refused on press (4xx): «اطبع بوليصة SY1-2026-0056» → `POST /api/ops/labels 409`

#### زبائن ما كمّلوا — `/abandoned-carts`
- Shown to: `orders.view` · file `src/app/(system)/(shell)/abandoned-carts/page.tsx` · deep map: `map/orders.md`
- Tabs (3): «جديدة0» · «كل السلات2» · «ليدز الصفحات»
- Buttons (14): «اشرح لي هذه الشاشة» · «تحديث» · «جديدة0» · «كل السلات2» · «ليدز الصفحات» · «احفظ المدة» · «اعرض كل السلات» · «افتح المساعد الذكي» · «نسخ رقم الطلب SY1-2026-0073» · «التفاصيل» · «نسخ رقم الطلب SY1-2026-0072» · «الصفحة السابقة» (shut) · «الصفحة التالية» (shut) · «كل السلات0»
- Fields (7): مدة الحفظ بالأيام [number] · حوّل السلات تلقائيًا لطلبات [checkbox] · بحث برقم الهاتف أو الاسم… [text] · التاريخ [list] · المنتج [list] · المسؤول [list] · الحالة [list]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/geo/regions 200` · `GET /api/abandoned-carts/settings 200` · `GET /api/abandoned-carts?status=NEW&page=1&limit=25 200` · `GET /api/abandoned-carts?page=1&limit=25 200` · `GET /api/confirmation/leads 200`
- API doors called by its components (18): `POST /api/abandoned-carts/[id]/convert` · `GET/PATCH /api/abandoned-carts/[id]` · `GET /api/abandoned-carts` · `GET/PUT /api/abandoned-carts/settings [settings.edit]` · `GET /api/auth/me` · `GET/POST /api/confirmation/leads [confirmation.pull, confirmation.supervise]` · `POST /api/confirmation/pull [confirmation.pull]` · `GET/POST /api/customers [customers.view, customers.view_basic, customers.create]` · `GET /api/geo/regions` · `GET /api/me/work [confirmation.pull, confirmation.supervise]` · `POST /api/orders/[id]/confirmation [orders.confirm, orders.unlock, orders.edit, orders.contact_log, orders.cancel, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `POST/GET /api/orders/[id]/transfer [orders.release, confirmation.reassign, confirmation.work, orders.view, orders.assign]` · `GET /api/orders/eta` · `GET /api/orders/form-options [orders.create, orders.assign]` · `GET/POST /api/orders [orders.view, confirmation.supervise, orders.create, orders.import, orders.assign]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 10 buttons pressed · 2 shut (disabled) → 1 dialogs · 1 navigations · 2 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «زبائن ما كمّلوا»
  - Navigations: «التفاصيل» → `/abandoned-carts/<id>`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «احفظ المدة» · «افتح المساعد الذكي»
- Press pass at 390 px: 10 buttons pressed · 2 shut (disabled) → 1 dialogs · 1 navigations · 2 not reached by the click

#### العملاء — `/customers`
- Shown to: `customers.view` or `customers.view_basic` · file `src/app/(system)/(shell)/customers/page.tsx` · deep map: `map/orders.md`
- Buttons (48): «اشرح لي هذه الشاشة» · «إضافة عميل» · «زبون تجريبي 7 0930000007 حماة 2 · 0 0.00 USD» · «واتساب» · «زبون منتج موقوف 2 0930000900 دمشق 1 · 0 0.00 …» · «زبون منتج موقوف 1 0930000901 دمشق 1 · 0 0.00 …» · «زبون تجربة الضغط المزدوج 0930000902 دمشق 1 · …» · «زبون تجربة الضغط المزدوج 0930000903 دمشق 1 · …» · «زبون سلة 2 0930000082 دمشق 1 · 0 0.00 USD» · «زبون سلة 1 0930000081 دمشق 1 · 0 0.00 USD» · «زبون التوصيل 0930000904 — 1 · 0 0.00 USD» · «زبون التوصيل 0930000905 — 1 · 0 0.00 USD» · «زبون الهدية 0930000906 — 1 · 0 0.00 USD» · «زبون الهدية 0930000907 — 1 · 0 0.00 USD» · «زبون السعر 0930000908 — 1 · 0 0.00 USD» · «زبون السعر 0930000909 — 1 · 0 0.00 USD» · «زبون السعر 0930000910 — 1 · 0 0.00 USD» · «زبون السعر 0930000911 — 1 · 0 0.00 USD» · «زبون السعر 0930000912 — 1 · 0 0.00 USD» · «زبون السياق 0930000913 — 1 · 0 0.00 USD» · «زبون تجريبي 72 0930000072 حلب 1 · 0 · 1 0.00 …» · «زبون تجريبي 71 0930000071 دمشق 1 · 0 · 1 0.00…» · «زبون تجريبي 61 0930000061 دمشق 1 · 0 0.00 USD» · «زبون الثغرة التجريبي 0933000001 دمشق 1 · 0 0.…» · «زبون تجريبي 53 0930000053 اللاذقية 1 · 0 0.00…» · «زبون تجريبي 51 0930000051 دمشق 1 · 0 0.00 USD» · «زبون تجريبي 42 0930000042 حمص 1 · 0 0.00 USD» · «زبون بلا شبكة 0930000914 دمشق 1 · 0 0.00 USD» · «الصفحة السابقة» (shut) · «الصفحة التالية» · «العملاء» · «حلّل» (shut) · «افتح المساعد الذكي» · «زبون تجريبي 55 0790000055 إربد 1 · 0 0.000 JOD» · «زبون تجريبي 54 0790000054 عمّان 1 · 0 0.000 J…» · «زبون تجريبي أردني 4 0790000004 عمّان 1 · 0 0.…» · «زبون تجريبي أردني 3 0790000003 الزرقاء 1 · 0 …» · «زبون تجريبي أردني 2 0790000002 إربد 1 · 0 0.0…» · «زبون تجريبي أردني 1 0790000001 عمّان 1 · 0 0.…» · «المسار الذهبي — BY_STATEMENT 0790000915 عمّان…» · «المسار الذهبي — UNLISTED 0790000916 عمّان 1 ·…» · «المسار الذهبي — BUNDLE_FREE 0790000917 عمّان …» · «المسار الذهبي — RETURN_FEE 0790000918 عمّان 1…» · «المسار الذهبي — FREE_DELIVERY 0790000919 عمّا…» · «المسار الذهبي — DISCOUNT 0790000920 عمّان 1 ·…» · «المسار الذهبي — PARTIAL 0790000921 عمّان 1 · …» · «المسار الذهبي — MAIN 0790000922 عمّان 1 · 1 1…» · «الصفحة التالية» (shut)
- Fields (5): بحث بالاسم، رقم الهاتف، المحافظة... [text] · الفئة [list] · المحافظة [list] · الترتيب [list] · الصق برومبتك هنا، أو اسأل مباشرة — مثلا… [text area]
- Only at 390 px: «زبون تجريبي 7 0930000007 المحافظة حماة طلبات …» · «زبون منتج موقوف 2 0930000900 المحافظة دمشق طل…» · «زبون منتج موقوف 1 0930000901 المحافظة دمشق طل…» · «زبون تجربة الضغط المزدوج 0930000902 المحافظة …» · «زبون تجربة الضغط المزدوج 0930000903 المحافظة …» · «زبون سلة 2 0930000082 المحافظة دمشق طلبات 1 ·…» · «زبون سلة 1 0930000081 المحافظة دمشق طلبات 1 ·…» · «زبون التوصيل 0930000904 المحافظة — طلبات 1 · …» · «زبون التوصيل 0930000905 المحافظة — طلبات 1 · …» · «زبون الهدية 0930000906 المحافظة — طلبات 1 · 0…» · «زبون الهدية 0930000907 المحافظة — طلبات 1 · 0…» · «زبون السعر 0930000908 المحافظة — طلبات 1 · 0 …» · «زبون السعر 0930000909 المحافظة — طلبات 1 · 0 …» · «زبون السعر 0930000910 المحافظة — طلبات 1 · 0 …» · «زبون السعر 0930000911 المحافظة — طلبات 1 · 0 …» · «زبون السعر 0930000912 المحافظة — طلبات 1 · 0 …» · «زبون السياق 0930000913 المحافظة — طلبات 1 · 0…» · «زبون تجريبي 72 0930000072 المحافظة حلب طلبات …» · «زبون تجريبي 71 0930000071 المحافظة دمشق طلبات…» · «زبون تجريبي 61 0930000061 المحافظة دمشق طلبات…»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/growth/intelligence/ask 200` · `GET /api/geo/regions 200` · `GET /api/customers?q=&page=1&limit=25 200` · `GET /api/whatsapp/here 200`
- API doors called by its components (11): `GET /api/auth/me` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `GET/POST /api/customers [customers.view, customers.view_basic, customers.create]` · `GET /api/geo/regions` · `GET/POST /api/growth/intelligence/ask [growth.intelligence, customers.view, customers.view_basic, ai.use, settings.view]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET/PUT /api/settings/messages [settings.messages]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Press pass at 1280 px: 7 buttons pressed · 2 shut (disabled) · 48 repeated row buttons represented by the first row → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «العملاء»; «إضافة عميل» → dialog «إضافة عميل جديد» — fields: الاسم الكامل * · رقم الهاتف * · رقم بديل · المحافظة — سوريا · العنوان التفصيلي — buttons: «إلغاء» «حفظ العميل»; «زبون تجريبي 7 0930000007 حماة…» → dialog «زبون تجريبي 7» — buttons: «نسخ رقم الطلب SY1-202…» «نسخ رقم الطلب SY1-202…»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «الصفحة التالية»
- Press pass at 390 px: 7 buttons pressed · 2 shut (disabled) · 48 repeated row buttons represented by the first row → 3 dialogs · 0 navigations · 1 not reached by the click

#### طلبات تلجرام — `/growth/telegram/orders`
- Shown to: `telegram.view` · file `src/app/(system)/(shell)/growth/telegram/orders/page.tsx` · deep map: `map/intake.md`
- Tabs (4): «للمراجعة0» · «صارت طلبات0» · «متجاهلة0» · «الكل0»
- Buttons (10): «اشرح لي هذه الشاشة» · «منتجات الأب سيل» · «دمج الأب سيل — تجربة» · «تحديث» · «للمراجعة0» · «صارت طلبات0» · «متجاهلة0» · «الكل0» · «اعرض الكل» · «افتح المساعد الذكي»
- Fields (1): بحث بالاسم أو الهاتف أو المنتج أو رقم ا… [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/telegram/status 200` · `GET /api/telegram/messages?tab=review&page=1&limit=25 200` · `GET /api/telegram/messages?tab=orders&page=1&limit=25 200` · `GET /api/telegram/messages?tab=ignored&page=1&limit=25 200` · `GET /api/telegram/messages?page=1&limit=25 200`
- API doors called by its components (11): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `POST /api/telegram/messages/[id]/correct [telegram.manage]` · `POST /api/telegram/messages/[id]/ignore [telegram.manage]` · `POST /api/telegram/messages/[id]/retry [telegram.manage]` · `GET /api/telegram/messages [telegram.view, telegram.manage]` · `GET /api/telegram/status [telegram.view]` · `POST /api/telegram/upsell-merge [telegram.manage]` · `PATCH /api/telegram/upsell-products/[id] [telegram.manage]` · `GET/POST /api/telegram/upsell-products [telegram.view, telegram.manage]` · `POST /api/telegram/upsell-products/seed [telegram.manage]`
- Press pass at 1280 px: 10 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «طلبات تلجرام»; «منتجات الأب سيل» → dialog «أسماء المنتجات (الأب سيل والأسماء القديمة)» — buttons: «أضف الأسماء الجاهزة» «+ أب سيل» «+ اسم قديم»; «دمج الأب سيل — تجربة» → dialog «دمج الأب سيل — تجربة» — buttons: «نعم، نفّذ الدمج» (shut) «سكّر»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «اعرض الكل»
- Press pass at 390 px: 10 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click

#### صندوق الواتساب — `/growth/whatsapp/inbox`
- Shown to: `whatsapp.view` · file `src/app/(system)/(shell)/growth/whatsapp/inbox/page.tsx` · deep map: `map/intake.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/whatsapp/connection 200` · `GET /api/whatsapp/users 200` · `GET /api/whatsapp/conversations?status=OPEN 200`
- API doors called by its components (17): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/whatsapp/bot [whatsapp.view, whatsapp.manage]` · `POST /api/whatsapp/bot/sandbox [whatsapp.manage]` · `POST /api/whatsapp/bot/test [whatsapp.manage]` · `GET /api/whatsapp/connection [whatsapp.view]` · `POST /api/whatsapp/conversations/[id]/assign [whatsapp.assign, whatsapp.conversation.assign]` · `POST /api/whatsapp/conversations/[id]/bot [whatsapp.send]` · `POST /api/whatsapp/conversations/[id]/media` · `POST /api/whatsapp/conversations/[id]/messages` · `POST /api/whatsapp/conversations/[id]/reactions` · `POST /api/whatsapp/conversations/[id]/read [whatsapp.view]` · `GET/PATCH /api/whatsapp/conversations/[id] [whatsapp.view, customers.view_basic, customers.view, whatsapp.send, whatsapp.conversation.status]` · `POST /api/whatsapp/conversations/[id]/template` · `GET /api/whatsapp/conversations [whatsapp.view, customers.view_basic, customers.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/users [whatsapp.assign]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «صندوق الواتساب»
- Press pass at 390 px: 1 buttons pressed → 0 dialogs · 0 navigations · 1 not reached by the click

#### رسائل اللاندينج — `/growth/landing-chats`
- Shown to: `whatsapp.view` · file `src/app/(system)/(shell)/growth/landing-chats/page.tsx` · deep map: `map/intake.md`
- Buttons (5): «اشرح لي هذه الشاشة» · «الكل» · «غير مقروءة» · «بيد الموظفين» · «افتح المساعد الذكي»
- Fields (1): بحث برقم أو اسم أو رقم طلب... [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/landing-chats 200` · `GET /api/notifications 200` · `GET /api/me/work 200`
- API doors called by its components (7): `GET /api/auth/me` · `POST /api/landing-chats/[id]/bot [whatsapp.send]` · `POST /api/landing-chats/[id]/messages [whatsapp.send]` · `POST /api/landing-chats/[id]/read [whatsapp.view]` · `GET /api/landing-chats/[id] [whatsapp.view]` · `GET /api/landing-chats [whatsapp.view]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 5 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «رسائل اللاندينج»
- Press pass at 390 px: 5 buttons pressed → 1 dialogs · 0 navigations

### Group «التأكيد»

#### شغلي — `/confirmation/mine`
- Shown to: `confirmation.work` or `confirmation.pull` · file `src/app/(system)/(shell)/confirmation/mine/page.tsx` · deep map: `map/confirmation.md`
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200`
- API doors called by its components (60): `POST /api/ai/confirmation` · `GET /api/auth/me` · `GET/DELETE /api/call-helper/device` · `POST /api/call-helper/pair-code [confirmation.work]` · `POST/GET /api/call-helper/reading [confirmation.work]` · `POST /api/confirmation/callback-take [confirmation.pull, confirmation.work, orders.view]` · `POST /api/confirmation/callback-take/search [confirmation.pull, confirmation.work, orders.view]` · `POST /api/confirmation/desks/[agentId]/return-no-answer` · `GET /api/confirmation/desks` · `POST /api/confirmation/distribution/manual/pick [confirmation.pull]` · `GET /api/confirmation/distribution/manual/queue [confirmation.pull]` · `GET/PUT /api/confirmation/distribution/mode [confirmation.mode_switch, confirmation.rules_view, confirmation.supervise, team.monitor]` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `GET/POST /api/confirmation/postponed [confirmation.work, confirmation.supervise, confirmation.reassign]` · `POST /api/confirmation/pull [confirmation.pull]` · `GET /api/confirmation/queue/orders [confirmation.supervise]` · `GET /api/confirmation/queue [confirmation.pull, confirmation.supervise]` · `GET /api/confirmation/shughli [confirmation.work, confirmation.pull]` · `POST /api/confirmation/whatsapp-template [whatsapp.send, whatsapp.template.send, orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/confirmation/winback/card/[id]` · `POST /api/confirmation/winback/list/[id]/never [confirmation.work, orders.assign, confirmation.winback]` · `PATCH /api/confirmation/winback/list/[id] [orders.assign, confirmation.winback]` · `GET/PUT /api/customers/[id]/duplicates-exempt [confirmation.rules_edit]` · `GET/POST /api/customers [customers.view, customers.view_basic, customers.create]` · `GET/POST /api/delivery-providers [settings.edit]` · `GET /api/geo/regions` · `GET /api/me/work [confirmation.pull, confirmation.supervise]` · `POST /api/ops/shipments/hold [control.change_requests, ops.ship]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `POST /api/orders/[id]/call-logs [orders.view, orders.contact_log, orders.edit]` · `GET/POST /api/orders/[id]/change-requests [orders.view, orders.request_change, control.change_requests]` · `POST/DELETE /api/orders/[id]/claim [orders.unlock, orders.view, orders.claim, orders.release]` · `POST /api/orders/[id]/confirmation [orders.confirm, orders.unlock, orders.edit, orders.contact_log, orders.cancel, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/orders/[id]/delivery-attempts [orders.view, orders.change_status]` · `POST /api/orders/[id]/delivery-included [orders.view, orders.change_fee, orders.unlock]` · `GET /api/orders/[id]/duplicate-suspect` · `GET /api/orders/[id]/fill-hints` · `GET /api/orders/[id]/intake-flags` · `POST/PUT/DELETE /api/orders/[id]/lock [orders.edit]` · `GET/POST /api/orders/[id]/notes [orders.note]` · `GET/POST /api/orders/[id]/piece-requests [orders.view, orders.piece_decide, orders.edit]` · `GET/PUT /api/orders/[id]/pieces [orders.view, orders.edit, orders.piece_decide]` · `GET /api/orders/[id]/rating-link [orders.rating_link, orders.view]` · `GET/POST /api/orders/[id]/real-colours [orders.real_colours, orders.view]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET /api/orders/[id]/shape-risk` · `POST /api/orders/[id]/shipping [orders.view, orders.change_status, orders.unlock, orders.change_fee, ops.track]` · `GET /api/orders/[id]/timeline` · `POST/GET /api/orders/[id]/transfer [orders.release, confirmation.reassign, confirmation.work, orders.view, orders.assign]` · `GET /api/orders/eta` · `GET /api/orders/form-options [orders.create, orders.assign]` · `GET/POST /api/orders [orders.view, confirmation.supervise, orders.create, orders.import, orders.assign]` · `POST /api/piece-requests/[id]/decide [orders.piece_decide]` · `GET/POST /api/products [products.view, products.create]` · `GET/POST /api/settings/channels [orders.create, orders.view, settings.view, settings.edit]` · `GET/PUT /api/settings/messages [settings.messages]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Seen in the walk: the seeded company-admin template lacks the key (confirmation.work / confirmation.pull); opened as confirmation agent
- Press pass at 1280 px (as confirmation agent): 17 buttons pressed · 4 shut (disabled) → 2 dialogs · 0 navigations · 6 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «شغلي»; «السجل 0» → dialog «طلبات العميل السابقة»
  - **Wrote on one press, no question first**: «اسحب الطلب التالي» → `POST /api/confirmation/pull 201` · «لا يرد 0/3» → `POST /api/orders/:id/contact-attempts 200`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «اتصلي هلّق 0 اللي لازم ترني ع…» · «مغلق أو خارج التغطية» · «واتساب» · «ألغِ» · «تواصلت عالواتساب» · «مساعدة»
- Press pass at 390 px (as confirmation agent): 16 buttons pressed · 4 shut (disabled) → 2 dialogs · 0 navigations · 6 not reached by the click
  - Wrote on one press at 390 px: «مغلق أو خارج التغطية» → `POST /api/orders/:id/contact-attempts 200` · «اسحب الطلب التالي» → `POST /api/confirmation/pull 201`

#### الطلبات الجديدة — `/confirmation/queue`
- Shown to: `confirmation.supervise` · file `src/app/(system)/(shell)/confirmation/queue/page.tsx` · deep map: `map/confirmation.md`
- Opens `/confirmation/distribution?view=stages` (a redirect).
- Tabs (3): «المراحل» · «مؤجلة» · «ملغاة سابقاً»
- Buttons (165): «اشرح لي هذه الشاشة» · «يدوي» · «بالقواعد» (shut) · «ذكي» (shut) · «المراحل» · «مؤجلة» · «ملغاة سابقاً» · «قائمة» · «لوحة» · «جديد 49» · «لا رد 2» · «مؤجل حان 1» · «مؤجل لاحقاً 1» · «استرجاع 0» · «مرتجع 0» · «بإيد البنات 9» · «موظف التأكيد — خارج الدوام» · «موظفة الجولة ١ — خارج الدوام» · «موظفة الجولة ٢ — خارج الدوام» · «موظفة تأكيد تجريبية ٢ — خارج الدوام» · «موظفة تأكيد تجريبية ٣ — خارج الدوام» · «فلاتر» · «SY1-2026-0077» · «نسخ رقم الطلب SY1-2026-0077» · «SY1-2026-0077: كريم تجريبي (سوريا)» · «بالطابور — ينتظر السحب» · «SY1-2026-0076» · «نسخ رقم الطلب SY1-2026-0076» · «SY1-2026-0076: كريم تجريبي (سوريا)» · «SY1-2026-0075» · «نسخ رقم الطلب SY1-2026-0075» · «SY1-2026-0075: كريم تجريبي (سوريا)» · «SY1-2026-0074» · «نسخ رقم الطلب SY1-2026-0074» · «SY1-2026-0074: كريم تجريبي (سوريا)» · «SY1-2026-0073» · «نسخ رقم الطلب SY1-2026-0073» · «SY1-2026-0073: كريم تجريبي (سوريا)» · «SY1-2026-0072» · «نسخ رقم الطلب SY1-2026-0072» · «SY1-2026-0072: كريم تجريبي (سوريا)» · «SY1-2026-0071» · «نسخ رقم الطلب SY1-2026-0071» · «SY1-2026-0071: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0070» · «نسخ رقم الطلب SY1-2026-0070» · «SY1-2026-0070: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0069» · «نسخ رقم الطلب SY1-2026-0069» · «SY1-2026-0069: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0068» · «نسخ رقم الطلب SY1-2026-0068» · «SY1-2026-0068: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0067» · «نسخ رقم الطلب SY1-2026-0067» · «SY1-2026-0067: شامبو تجريبي — عرض الهدية (سور…» · «SY1-2026-0066» · «نسخ رقم الطلب SY1-2026-0066» · «SY1-2026-0066: شامبو تجريبي — عرض الهدية (سور…» · «SY1-2026-0065» · «نسخ رقم الطلب SY1-2026-0065» · «SY1-2026-0065: كريم تجريبي (سوريا)» · «SY1-2026-0064» · «نسخ رقم الطلب SY1-2026-0064» · «SY1-2026-0064: كريم تجريبي (سوريا)» · «SY1-2026-0063» · «نسخ رقم الطلب SY1-2026-0063» · «SY1-2026-0063: كريم تجريبي (سوريا)» · «SY1-2026-0062» · «نسخ رقم الطلب SY1-2026-0062» · … (+95)
- Fields (19): بحث بالطلبات [text] · بحث برقم الطلب أو المرجع أو اسم العميل … [text] · الموعد [list] · النوع [list] · مرات التأجيل [list] · الموظف [list] · المنتج [list] · سبب الإلغاء [list] · المدة [list] · العدد (لحد 200) [number] · موظف التأكيد [checkbox] · موظفة الجولة ١ [checkbox] · موظفة الجولة ٢ [checkbox] · موظفة تأكيد تجريبية ٢ [checkbox] · موظفة تأكيد تجريبية ٣ [checkbox] · بحث برقم الطلب أو اسم العميل أو هاتفه أ… [text] · الحالة [list] · الشحن [list] · تاريخ الإلغاء [list]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/confirmation/distribution/mode 200` · `GET /api/confirmation/health 200` · `GET /api/confirmation/distribution/orders?limit=25 200` · `GET /api/confirmation/distribution/agents 200` · `GET /api/confirmation/postponed?page=1&limit=25 200` · `GET /api/confirmation/winback/daily 200` · `GET /api/confirmation/winback?view=ready&page=1&limit=25 200` · `GET /api/confirmation/winback/bulk 200` · `GET /api/confirmation/winback/prices 200` · `GET /api/settings/confirmation-center 200`
- API doors called by its components (7): `GET /api/auth/me` · `GET/PUT /api/confirmation/distribution/mode [confirmation.mode_switch, confirmation.rules_view, confirmation.supervise, team.monitor]` · `GET /api/confirmation/health [confirmation.supervise]` · `POST /api/confirmation/pull [confirmation.pull]` · `GET /api/confirmation/queue/orders [confirmation.supervise]` · `GET /api/confirmation/queue [confirmation.pull, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Seen in the walk: redirects to `/confirmation/distribution?view=stages`
- Press pass at 1280 px: 27 buttons pressed · 5 shut (disabled) · 100 repeated row buttons represented by the first row → 5 dialogs · 24 navigations · 3 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التوزيع»; «يدوي» → dialog «(no title)» — buttons: «إلغاء» «أكّد التبديل»; «فلاتر» → dialog «فلاتر» — fields: الحالة · المنتج · المصدر · المحافظة · شركة الشحن — buttons: «بدها تدخّل 44» «إجباري هالساعة 0» «آخر محاولة 0» «بإيد البنات 8» «بالطابور 45» «تعديل يدوي 7» «تاريخ الطلب» +2; «السجل» → dialog «طلبات العميل السابقة»; «عدّل القاعدة» → dialog «قاعدة استرجاع الملغى» — fields: يشمل المرتجع بعد الشحن · السعر مرتفع · وجدها أرخص عند غيرنا · غيّر رأيه · أُغلق بعد ثلاث محاولات بل… · أُغلق بعد خمس محاولات بلا… · لا يريد المنتج · خارج نطاق التغطية · +4 — buttons: «احفظ القاعدة» «القيم الأصلية» «إلغاء»
  - Navigations: «اشرح لي هذه الشاشة» → `/confirmation/distribution?view=stages` · «يدوي» → `/confirmation/distribution?view=stages` · «المراحل» → `/confirmation/distribution?view=stages` · «مؤجلة» → `/confirmation/distribution?view=deferred` · «ملغاة سابقاً» → `/confirmation/distribution?view=winback` · «قائمة» → `/confirmation/distribution?view=stages` · «لوحة» → `/confirmation/distribution?view=stages` · «جديد 49» → `/confirmation/distribution?view=stages` · «لا رد 2» → `/confirmation/distribution?view=stages` · «مؤجل حان 1» → `/confirmation/distribution?view=stages` · +14
  - Refused on press (4xx): «إلى الطابور» → `POST /api/confirmation/postponed 409`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «بإيد البنات 9» · «موظف التأكيد غير مربوط خارج ا…» · «افتح المساعد الذكي»
- Press pass at 390 px: 27 buttons pressed · 5 shut (disabled) · 100 repeated row buttons represented by the first row → 5 dialogs · 26 navigations · 1 not reached by the click
  - Refused on press (4xx): «إلى الطابور» → `POST /api/confirmation/postponed 409`

#### التوزيع — `/confirmation/distribution`
- Shown to: `confirmation.supervise` · file `src/app/(system)/(shell)/confirmation/distribution/page.tsx` · deep map: `map/confirmation.md`
- Tabs (3): «المراحل» · «مؤجلة» · «ملغاة سابقاً»
- Buttons (165): «اشرح لي هذه الشاشة» · «يدوي» · «بالقواعد» (shut) · «ذكي» (shut) · «المراحل» · «مؤجلة» · «ملغاة سابقاً» · «قائمة» · «لوحة» · «جديد 49» · «لا رد 2» · «مؤجل حان 1» · «مؤجل لاحقاً 1» · «استرجاع 0» · «مرتجع 0» · «بإيد البنات 9» · «موظف التأكيد — خارج الدوام» · «موظفة الجولة ١ — خارج الدوام» · «موظفة الجولة ٢ — خارج الدوام» · «موظفة تأكيد تجريبية ٢ — خارج الدوام» · «موظفة تأكيد تجريبية ٣ — خارج الدوام» · «فلاتر» · «SY1-2026-0077» · «نسخ رقم الطلب SY1-2026-0077» · «SY1-2026-0077: كريم تجريبي (سوريا)» · «بالطابور — ينتظر السحب» · «SY1-2026-0076» · «نسخ رقم الطلب SY1-2026-0076» · «SY1-2026-0076: كريم تجريبي (سوريا)» · «SY1-2026-0075» · «نسخ رقم الطلب SY1-2026-0075» · «SY1-2026-0075: كريم تجريبي (سوريا)» · «SY1-2026-0074» · «نسخ رقم الطلب SY1-2026-0074» · «SY1-2026-0074: كريم تجريبي (سوريا)» · «SY1-2026-0073» · «نسخ رقم الطلب SY1-2026-0073» · «SY1-2026-0073: كريم تجريبي (سوريا)» · «SY1-2026-0072» · «نسخ رقم الطلب SY1-2026-0072» · «SY1-2026-0072: كريم تجريبي (سوريا)» · «SY1-2026-0071» · «نسخ رقم الطلب SY1-2026-0071» · «SY1-2026-0071: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0070» · «نسخ رقم الطلب SY1-2026-0070» · «SY1-2026-0070: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0069» · «نسخ رقم الطلب SY1-2026-0069» · «SY1-2026-0069: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0068» · «نسخ رقم الطلب SY1-2026-0068» · «SY1-2026-0068: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0067» · «نسخ رقم الطلب SY1-2026-0067» · «SY1-2026-0067: شامبو تجريبي — عرض الهدية (سور…» · «SY1-2026-0066» · «نسخ رقم الطلب SY1-2026-0066» · «SY1-2026-0066: شامبو تجريبي — عرض الهدية (سور…» · «SY1-2026-0065» · «نسخ رقم الطلب SY1-2026-0065» · «SY1-2026-0065: كريم تجريبي (سوريا)» · «SY1-2026-0064» · «نسخ رقم الطلب SY1-2026-0064» · «SY1-2026-0064: كريم تجريبي (سوريا)» · «SY1-2026-0063» · «نسخ رقم الطلب SY1-2026-0063» · «SY1-2026-0063: كريم تجريبي (سوريا)» · «SY1-2026-0062» · «نسخ رقم الطلب SY1-2026-0062» · … (+95)
- Fields (19): بحث بالطلبات [text] · بحث برقم الطلب أو المرجع أو اسم العميل … [text] · الموعد [list] · النوع [list] · مرات التأجيل [list] · الموظف [list] · المنتج [list] · سبب الإلغاء [list] · المدة [list] · العدد (لحد 200) [number] · موظف التأكيد [checkbox] · موظفة الجولة ١ [checkbox] · موظفة الجولة ٢ [checkbox] · موظفة تأكيد تجريبية ٢ [checkbox] · موظفة تأكيد تجريبية ٣ [checkbox] · بحث برقم الطلب أو اسم العميل أو هاتفه أ… [text] · الحالة [list] · الشحن [list] · تاريخ الإلغاء [list]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/confirmation/distribution/mode 200` · `GET /api/confirmation/health 200` · `GET /api/confirmation/distribution/orders?limit=25 200` · `GET /api/confirmation/distribution/agents 200` · `GET /api/confirmation/postponed?page=1&limit=25 200` · `GET /api/confirmation/winback/daily 200` · `GET /api/confirmation/winback/bulk 200` · `GET /api/confirmation/winback?view=ready&page=1&limit=25 200` · `GET /api/confirmation/winback/prices 200` · `GET /api/settings/confirmation-center 200`
- API doors called by its components (24): `GET /api/auth/me` · `POST /api/confirmation/ai-distribution/apply [confirmation.supervise, confirmation.reassign]` · `GET/POST /api/confirmation/ai-distribution [confirmation.supervise, confirmation.reassign]` · `GET /api/confirmation/distribution/agents [confirmation.supervise, team.monitor, confirmation.reassign]` · `GET /api/confirmation/distribution/journey [confirmation.supervise, team.monitor]` · `POST /api/confirmation/distribution/manual/assign [confirmation.reassign]` · `GET /api/confirmation/distribution/manual [confirmation.reassign, team.monitor]` · `GET/PUT /api/confirmation/distribution/mode [confirmation.mode_switch, confirmation.rules_view, confirmation.supervise, team.monitor]` · `GET/POST /api/confirmation/distribution/move [confirmation.supervise, team.monitor, confirmation.reassign]` · `GET /api/confirmation/distribution/orders [confirmation.supervise, orders.view]` · `GET /api/confirmation/health [confirmation.supervise]` · `GET/POST /api/confirmation/leads [confirmation.pull, confirmation.supervise]` · `GET/POST /api/confirmation/postponed [confirmation.work, confirmation.supervise, confirmation.reassign]` · `GET /api/confirmation/winback/bulk [confirmation.winback, orders.assign]` · `GET/POST /api/confirmation/winback/daily [confirmation.supervise, confirmation.reassign, confirmation.winback]` · `GET/POST /api/confirmation/winback/offers [settings.view, settings.manage]` · `GET/PUT /api/confirmation/winback/prices [confirmation.winback, offers.rules]` · `GET/POST /api/confirmation/winback [confirmation.supervise, offers.rules, confirmation.winback, orders.assign]` · `PUT /api/confirmation/winback/rule [offers.rules]` · `POST/DELETE /api/orders/[id]/claim [orders.unlock, orders.view, orders.claim, orders.release]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `POST/GET /api/orders/[id]/transfer [orders.release, confirmation.reassign, confirmation.work, orders.view, orders.assign]` · `GET/PUT/POST /api/settings/confirmation-center [confirmation.mode_switch, users.view, confirmation.rules_edit]` · `GET/PUT/POST /api/views [roles.edit]`
- Press pass at 1280 px: 27 buttons pressed · 5 shut (disabled) · 100 repeated row buttons represented by the first row → 5 dialogs · 0 navigations · 3 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التوزيع»; «يدوي» → dialog «(no title)» — buttons: «إلغاء» «أكّد التبديل»; «فلاتر» → dialog «فلاتر» — fields: الحالة · المنتج · المصدر · المحافظة · شركة الشحن — buttons: «بدها تدخّل 44» «إجباري هالساعة 0» «آخر محاولة 0» «بإيد البنات 8» «بالطابور 45» «تعديل يدوي 7» «تاريخ الطلب» +2; «السجل» → dialog «طلبات العميل السابقة»; «عدّل القاعدة» → dialog «قاعدة استرجاع الملغى» — fields: يشمل المرتجع بعد الشحن · السعر مرتفع · وجدها أرخص عند غيرنا · غيّر رأيه · أُغلق بعد ثلاث محاولات بل… · أُغلق بعد خمس محاولات بلا… · لا يريد المنتج · خارج نطاق التغطية · +4 — buttons: «احفظ القاعدة» «القيم الأصلية» «إلغاء»
  - Refused on press (4xx): «إلى الطابور» → `POST /api/confirmation/postponed 409`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «جديد 49» · «موظف التأكيد غير مربوط خارج ا…» · «افتح المساعد الذكي»
- Press pass at 390 px: 27 buttons pressed · 5 shut (disabled) · 100 repeated row buttons represented by the first row → 5 dialogs · 0 navigations · 2 not reached by the click
  - Refused on press (4xx): «إلى الطابور» → `POST /api/confirmation/postponed 409`

#### المتابعة — `/confirmation/follow-up`
- Shown to: `confirmation.supervise` · file `src/app/(system)/(shell)/confirmation/follow-up/page.tsx` · deep map: `map/confirmation.md`
- Opens `/confirmation/distribution?view=deferred` (a redirect).
- Tabs (3): «المراحل» · «مؤجلة» · «ملغاة سابقاً»
- Buttons (111): «اشرح لي هذه الشاشة» · «يدوي» · «بالقواعد» (shut) · «ذكي» (shut) · «المراحل» · «مؤجلة» · «ملغاة سابقاً» · «نسخ رقم الطلب SY1-2026-0025» · «السجل» · «إلى الطابور» · «نسخ رقم الطلب SY1-2026-0024» · «الصفحة السابقة» (shut) · «الصفحة التالية» (shut) · «افتح المساعد الذكي» · «قائمة» · «لوحة» · «جديد 49» · «لا رد 2» · «مؤجل حان 1» · «مؤجل لاحقاً 1» · «استرجاع 0» · «مرتجع 0» · «بإيد البنات 9» · «موظف التأكيد — خارج الدوام» · «موظفة الجولة ١ — خارج الدوام» · «موظفة الجولة ٢ — خارج الدوام» · «موظفة تأكيد تجريبية ٢ — خارج الدوام» · «موظفة تأكيد تجريبية ٣ — خارج الدوام» · «فلاتر» · «SY1-2026-0077» · «نسخ رقم الطلب SY1-2026-0077» · «SY1-2026-0077: كريم تجريبي (سوريا)» · «بالطابور — ينتظر السحب» · «SY1-2026-0076» · «نسخ رقم الطلب SY1-2026-0076» · «SY1-2026-0076: كريم تجريبي (سوريا)» · «SY1-2026-0075» · «نسخ رقم الطلب SY1-2026-0075» · «SY1-2026-0075: كريم تجريبي (سوريا)» · «SY1-2026-0074» · «نسخ رقم الطلب SY1-2026-0074» · «SY1-2026-0074: كريم تجريبي (سوريا)» · «SY1-2026-0073» · «نسخ رقم الطلب SY1-2026-0073» · «SY1-2026-0073: كريم تجريبي (سوريا)» · «SY1-2026-0072» · «نسخ رقم الطلب SY1-2026-0072» · «SY1-2026-0072: كريم تجريبي (سوريا)» · «SY1-2026-0071» · «نسخ رقم الطلب SY1-2026-0071» · «SY1-2026-0071: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0070» · «نسخ رقم الطلب SY1-2026-0070» · «SY1-2026-0070: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0069» · «نسخ رقم الطلب SY1-2026-0069» · «SY1-2026-0069: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0068» · «نسخ رقم الطلب SY1-2026-0068» · «SY1-2026-0068: صابون تجريبي بلا عروض (سوريا)» · «SY1-2026-0067» · «نسخ رقم الطلب SY1-2026-0067» · «SY1-2026-0067: شامبو تجريبي — عرض الهدية (سور…» · «SY1-2026-0066» · «نسخ رقم الطلب SY1-2026-0066» · «SY1-2026-0066: شامبو تجريبي — عرض الهدية (سور…» · «SY1-2026-0065» · «نسخ رقم الطلب SY1-2026-0065» · «SY1-2026-0065: كريم تجريبي (سوريا)» · «SY1-2026-0064» · … (+41)
- Fields (19): بحث برقم الطلب أو المرجع أو اسم العميل … [text] · الموعد [list] · النوع [list] · مرات التأجيل [list] · الموظف [list] · بحث بالطلبات [text] · المنتج [list] · سبب الإلغاء [list] · المدة [list] · العدد (لحد 200) [number] · موظف التأكيد [checkbox] · موظفة الجولة ١ [checkbox] · موظفة الجولة ٢ [checkbox] · موظفة تأكيد تجريبية ٢ [checkbox] · موظفة تأكيد تجريبية ٣ [checkbox] · بحث برقم الطلب أو اسم العميل أو هاتفه أ… [text] · الحالة [list] · الشحن [list] · تاريخ الإلغاء [list]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/confirmation/distribution/mode 200` · `GET /api/confirmation/postponed?page=1&limit=25 200` · `GET /api/confirmation/distribution/agents 200` · `GET /api/confirmation/health 200` · `GET /api/confirmation/distribution/orders?limit=25 200` · `GET /api/confirmation/winback/daily 200` · `GET /api/confirmation/winback?view=ready&page=1&limit=25 200` · `GET /api/confirmation/winback/bulk 200` · `GET /api/confirmation/winback/prices 200` · `GET /api/settings/confirmation-center 200`
- API doors called by its components (12): `GET /api/auth/me` · `GET/PUT /api/confirmation/distribution/mode [confirmation.mode_switch, confirmation.rules_view, confirmation.supervise, team.monitor]` · `GET/POST /api/confirmation/leads [confirmation.pull, confirmation.supervise]` · `GET/POST /api/confirmation/postponed [confirmation.work, confirmation.supervise, confirmation.reassign]` · `GET /api/confirmation/winback/bulk [confirmation.winback, orders.assign]` · `GET/POST /api/confirmation/winback/daily [confirmation.supervise, confirmation.reassign, confirmation.winback]` · `GET/POST /api/confirmation/winback/offers [settings.view, settings.manage]` · `GET/PUT /api/confirmation/winback/prices [confirmation.winback, offers.rules]` · `GET/POST /api/confirmation/winback [confirmation.supervise, offers.rules, confirmation.winback, orders.assign]` · `PUT /api/confirmation/winback/rule [offers.rules]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT/POST /api/settings/confirmation-center [confirmation.mode_switch, users.view, confirmation.rules_edit]`
- Seen in the walk: redirects to `/confirmation/distribution?view=deferred`
- Press pass at 1280 px: 26 buttons pressed · 5 shut (disabled) · 3 repeated row buttons represented by the first row → 5 dialogs · 25 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التوزيع»; «يدوي» → dialog «(no title)» — buttons: «إلغاء» «أكّد التبديل»; «السجل» → dialog «طلبات العميل السابقة»; «فلاتر» → dialog «فلاتر» — fields: الحالة · المنتج · المصدر · المحافظة · شركة الشحن — buttons: «بدها تدخّل 44» «إجباري هالساعة 0» «آخر محاولة 0» «بإيد البنات 8» «بالطابور 45» «تعديل يدوي 7» «تاريخ الطلب» +2; «عدّل القاعدة» → dialog «قاعدة استرجاع الملغى» — fields: يشمل المرتجع بعد الشحن · السعر مرتفع · وجدها أرخص عند غيرنا · غيّر رأيه · أُغلق بعد ثلاث محاولات بل… · أُغلق بعد خمس محاولات بلا… · لا يريد المنتج · خارج نطاق التغطية · +4 — buttons: «احفظ القاعدة» «القيم الأصلية» «إلغاء»
  - Navigations: «اشرح لي هذه الشاشة» → `/confirmation/distribution?view=deferred` · «يدوي» → `/confirmation/distribution?view=deferred` · «المراحل» → `/confirmation/distribution?view=stages` · «مؤجلة» → `/confirmation/distribution?view=deferred` · «ملغاة سابقاً» → `/confirmation/distribution?view=winback` · «نسخ رقم الطلب SY1-2026-0025» → `/confirmation/distribution?view=deferred` · «السجل» → `/confirmation/distribution?view=deferred` · «إلى الطابور» → `/confirmation/distribution?view=deferred` · «افتح المساعد الذكي» → `/confirmation/distribution?view=deferred` · «قائمة» → `/confirmation/distribution?view=stages` · +15
  - **Wrote on one press, no question first**: «إلى الطابور» → `POST /api/confirmation/postponed 200`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «كريم تجريبي (سوريا) ط»
- Press pass at 390 px: 26 buttons pressed · 5 shut (disabled) · 3 repeated row buttons represented by the first row → 5 dialogs · 25 navigations · 1 not reached by the click
  - Refused on press (4xx): «إلى الطابور» → `POST /api/confirmation/postponed 409`

#### قايمة الاسترجاع — `/confirmation/winback-list`
- Shown to: `confirmation.work` · file `src/app/(system)/(shell)/confirmation/winback-list/page.tsx` · deep map: `map/confirmation.md`
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200`
- API doors called by its components (16): `GET /api/auth/me` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `POST /api/confirmation/whatsapp-template [whatsapp.send, whatsapp.template.send, orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/confirmation/winback/card/[id]` · `POST /api/confirmation/winback/list/[id]/never [confirmation.work, orders.assign, confirmation.winback]` · `PATCH /api/confirmation/winback/list/[id] [orders.assign, confirmation.winback]` · `GET /api/confirmation/winback/list [confirmation.work, orders.assign]` · `GET /api/geo/regions` · `POST /api/orders/[id]/confirmation [orders.confirm, orders.unlock, orders.edit, orders.contact_log, orders.cancel, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET/POST /api/products [products.view, products.create]` · `GET/PUT /api/settings/messages [settings.messages]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Seen in the walk: the seeded company-admin template lacks the key (confirmation.work); opened as confirmation agent
- Press pass at 1280 px (as confirmation agent): 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «قايمة الاسترجاع»
- Press pass at 390 px (as confirmation agent): 2 buttons pressed → 1 dialogs · 0 navigations

### Group «الشحن»

#### التجهيز — `/ops/preparation`
- Shown to: `ops.prepare` · file `src/app/(system)/(shell)/ops/preparation/page.tsx` · deep map: `map/shipping.md`
- Buttons (35): «اشرح لي هذه الشاشة» · «رتّب لي الجولة» · «كريم تجريبي (سوريا) 6 طلب · مطلوب 7 · متاح 347» · «SY1-2026-0028» · «نسخ رقم الطلب SY1-2026-0028» · «افتح الطلب» · «اطبع البوليصة» · «ألغِ الطلب» · «SY1-2026-0039» · «نسخ رقم الطلب SY1-2026-0039» · «SY1-2026-0049» · «نسخ رقم الطلب SY1-2026-0049» · «SY1-2026-0050» · «نسخ رقم الطلب SY1-2026-0050» · «SY1-2026-0052» · «نسخ رقم الطلب SY1-2026-0052» · «SY1-2026-0056» · «نسخ رقم الطلب SY1-2026-0056» · «طلب تعديل» · «تيشيرت تجريبي بخيارات (سوريا) 4 طلب · مطلوب 5…» · «SY1-2026-0002» · «نسخ رقم الطلب SY1-2026-0002» · «SY1-2026-0003» · «نسخ رقم الطلب SY1-2026-0003» · «SY1-2026-0030» · «نسخ رقم الطلب SY1-2026-0030» · «SY1-2026-0051» · «نسخ رقم الطلب SY1-2026-0051» · «شامبو تجريبي — عرض الهدية (سوريا) 1 طلب · مطل…» · «SY1-2026-0029» · «نسخ رقم الطلب SY1-2026-0029» · «افتح المساعد الذكي» · «كريم تجريبي — المسار الذهبي (الأردن) 1 طلب · …» · «ORD-2026-0014» · «نسخ رقم الطلب ORD-2026-0014»
- Fields (2): المخزن اللي بتجهّز منه [list] · مقاس البوليصة [list]
- Only at 390 px: «راجعه»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/ops/preparation 200`
- API doors called by its components (42): `POST /api/ai/picking` · `GET /api/auth/me` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `POST /api/confirmation/pull [confirmation.pull]` · `GET /api/control/change-requests/[id]/preview [control.change_requests_view]` · `PATCH/DELETE /api/control/change-requests/[id]` · `GET /api/control/change-requests [control.change_requests_view, orders.change_price]` · `GET/PUT /api/customers/[id]/duplicates-exempt [confirmation.rules_edit]` · `GET/POST /api/delivery-providers [settings.edit]` · `GET /api/geo/regions` · `GET /api/me/work [confirmation.pull, confirmation.supervise]` · `GET/POST /api/ops/labels [ops.labels, customers.view, ops.labels_any]` · `GET /api/ops/preparation [ops.prepare]` · `POST /api/ops/shipments/hold [control.change_requests, ops.ship]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `POST /api/orders/[id]/call-logs [orders.view, orders.contact_log, orders.edit]` · `GET/POST /api/orders/[id]/change-requests [orders.view, orders.request_change, control.change_requests]` · `POST/DELETE /api/orders/[id]/claim [orders.unlock, orders.view, orders.claim, orders.release]` · `POST /api/orders/[id]/confirmation [orders.confirm, orders.unlock, orders.edit, orders.contact_log, orders.cancel, confirmation.supervise]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/orders/[id]/delivery-attempts [orders.view, orders.change_status]` · `POST /api/orders/[id]/delivery-included [orders.view, orders.change_fee, orders.unlock]` · `GET /api/orders/[id]/duplicate-suspect` · `GET /api/orders/[id]/intake-flags` · `POST/PUT/DELETE /api/orders/[id]/lock [orders.edit]` · `GET/POST /api/orders/[id]/notes [orders.note]` · `GET/POST /api/orders/[id]/piece-requests [orders.view, orders.piece_decide, orders.edit]` · `GET/PUT /api/orders/[id]/pieces [orders.view, orders.edit, orders.piece_decide]` · `GET /api/orders/[id]/rating-link [orders.rating_link, orders.view]` · `GET/POST /api/orders/[id]/real-colours [orders.real_colours, orders.view]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET /api/orders/[id]/shape-risk` · `POST /api/orders/[id]/shipping [orders.view, orders.change_status, orders.unlock, orders.change_fee, ops.track]` · `GET /api/orders/[id]/timeline` · `POST/GET /api/orders/[id]/transfer [orders.release, confirmation.reassign, confirmation.work, orders.view, orders.assign]` · `POST /api/piece-requests/[id]/decide [orders.piece_decide]` · `GET/POST /api/products [products.view, products.create]` · `GET/POST /api/settings/channels [orders.create, orders.view, settings.view, settings.edit]` · `GET/PUT /api/settings/messages [settings.messages]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Press pass at 1280 px: 11 buttons pressed · 41 repeated row buttons represented by the first row → 4 dialogs · 0 navigations · 2 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التجهيز»; «افتح الطلب» → dialog «الطلب SY1-2026-0028» — fields: زبون جملة · اكتب ملاحظة لمن يكمل هذا … · شامل التوصيل — buttons: «الطلب التالي» «الطلب السابق» «استلمه أنا» «تحويل لزميل» «طلبات سابقة (0)» «تعديل» «واتساب» +5; «اطبع البوليصة» → dialog «(no title)» — buttons: «حسناً»; «ألغِ الطلب» → dialog «إلغاء الطلب» — fields: السبب السعر مرتفع غيّر رأ… · تفاصيل (اختياري) — buttons: «ألغِ الطلب» «تراجع»
  - **Wrote on one press, no question first**: «رتّب لي الجولة» → `POST /api/ai/picking 200`
  - Refused on press (4xx): «اطبع البوليصة» → `POST /api/ops/labels 409`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «SY1-2026-0028» · «شامبو تجريبي — عرض الهدية (سو…»
- Press pass at 390 px: 10 buttons pressed · 33 repeated row buttons represented by the first row → 3 dialogs · 0 navigations · 2 not reached by the click
  - Wrote on one press at 390 px: «رتّب لي الجولة» → `POST /api/ai/picking 200`

#### إنشاء شحنة — `/ops/shipments/new`
- Shown to: `ops.ship` · file `src/app/(system)/(shell)/ops/shipments/new/page.tsx` · deep map: `map/shipping.md`
- Buttons (21): «اشرح لي هذه الشاشة» · «إنشاء شحنة (0)» (shut) · «جاهزة للشحن» · «مؤجَّلة الشحن» · «CSV الجاهزة للشحن» · «نسخ رقم الطلب SY1-2026-0002» · «السجل 0» · «أجّل» · «ألغِ» · «نسخ رقم الطلب SY1-2026-0003» · «نسخ رقم الطلب SY1-2026-0028» · «نسخ رقم الطلب SY1-2026-0029» · «نسخ رقم الطلب SY1-2026-0030» · «نسخ رقم الطلب SY1-2026-0039» · «نسخ رقم الطلب SY1-2026-0049» · «نسخ رقم الطلب SY1-2026-0050» · «نسخ رقم الطلب SY1-2026-0051» · «نسخ رقم الطلب SY1-2026-0052» · «نسخ رقم الطلب SY1-2026-0056» · «افتح المساعد الذكي» · «نسخ رقم الطلب ORD-2026-0014»
- Fields (12): بحث [search] · المخزن اللي طالعة منه الشحنة [list] · شركة الشحن (للشحنة) الكل شركة الشحن الت… [list] · المحافظة الكل دمشق ريف دمشق حلب حمص حما… [list] · من [date] · إلى [date] · المنتج الكل كريم تجريبي (سوريا) (6) تيش… [list] · المتغيّر (المقاس · اللون) الكل تيشيرت ت… [list] · عدد القطع بالطلب الكل قطعة وحدة (8) قطع… [list] · المنتجات بالطلب الكل منتج واحد (11) أكث… [list] · اختر الكل [checkbox] · اختر السجل [checkbox]
- API calls while loading: `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/ops/references 200` · `GET /api/ops/shipments? 200`
- API doors called by its components (11): `GET /api/auth/me` · `GET /api/geo/regions` · `GET/POST /api/ops/labels [ops.labels, customers.view, ops.labels_any]` · `GET /api/ops/references [ops.ship, ops.labels, ops.track, ops.returns, ops.prepare, settlement.view, settlement.upload]` · `GET/POST /api/ops/shipments/[id]/dispatch [ops.ship]` · `POST/GET /api/ops/shipments/export [ops.ship, customers.view]` · `POST /api/ops/shipments/hold [control.change_requests, ops.ship]` · `GET/POST /api/ops/shipments [ops.ship, customers.view]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 9 buttons pressed · 1 shut (disabled) · 40 repeated row buttons represented by the first row → 4 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «إنشاء شحنة»; «السجل 0» → dialog «طلبات العميل السابقة»; «أجّل» → dialog «SY1-2026-0002 لن يُشحن اليوم» — fields: إلى متى؟ غداً بعد يومين ب… · السبب (اختياري) — buttons: «غداً» «بعد يومين» «بعد 3 أيام» «بعد أسبوع» «أجِّل شحنَه إلى هذا ا…»; «ألغِ» → dialog «إلغاء الطلب» — fields: السبب السعر مرتفع غيّر رأ… · تفاصيل (اختياري) — buttons: «ألغِ الطلب» «تراجع»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «نسخ رقم الطلب SY1-2026-0002»
- Press pass at 390 px: 9 buttons pressed · 40 repeated row buttons represented by the first row → 4 dialogs · 0 navigations · 1 not reached by the click

#### دفعات الشحن — `/ops/batches`
- Shown to: `ops.batches` · file `src/app/(system)/(shell)/ops/batches/page.tsx` · deep map: `map/shipping.md`
- Buttons (18): «اشرح لي هذه الشاشة» · «الكل (3)» · «قيد التجميع (1)» · «سُلّمت (2)» · «طرود الدفعة وتفاصيلها — ألغِ أو أجّل قبل التس…» · «طباعة بوالص الدفعة» · «تحقّق من الطرود» · «PDF» · «CSV» · «إكسل» · «لصق الباركودات» · «إغلاق الشحنة — سُلّمت للشركة» · «طرود الدفعة — ابحث عن طلب» · «خرج للتوصيل لكل الدفعة (3)» · «افتح المساعد الذكي» · «الكل (1)» · «سُلّمت (0)» · «خرج للتوصيل لكل الدفعة (1)»
- Fields (2): مقاس البوليصة [list] · المخزن [list]
- Only at 390 px: «نفس البوالص كملف PDF — الحفظ لا يعلّم الطلبات…» · «ملف للرفع الجماعي عند شركات الشحن التي تقبله …» · «كل طلبات الدفعة في ملف إكسل، بباركود الشركة أ…»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/shipping-batches?limit=100 200`
- API doors called by its components (14): `GET /api/auth/me` · `GET /api/geo/regions` · `GET/POST /api/ops/labels [ops.labels, customers.view, ops.labels_any]` · `GET/POST /api/ops/shipments/[id]/dispatch [ops.ship]` · `POST /api/ops/shipments/clear-send [ops.ship]` · `POST /api/ops/shipments/hold [control.change_requests, ops.ship]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET /api/shipping-batches/[id]/export [ops.batches, customers.view]` · `POST /api/shipping-batches/[id]/out-for-delivery [ops.batches, orders.change_status]` · `GET/DELETE/PATCH /api/shipping-batches/[id] [ops.batches, customers.view, ops.edit_in_batch, orders.change_status]` · `POST /api/shipping-batches/[id]/tracking [ops.ship]` · `GET/POST /api/shipping-batches [ops.batches, orders.change_status]`
- Press pass at 1280 px: 13 buttons pressed · 15 repeated row buttons represented by the first row → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «دفعات الشحن»; «تحقّق من الطرود» → dialog «تحقّق من طرود BATCH-2026-0004» — fields: اكتب المرجع يدوياً — buttons: «إدخال»; «لصق الباركودات» → dialog «لصق باركودات BATCH-2026-0004» — fields: الباركودات · استبدل الباركود القديم إذ… — buttons: «تحقّق» (shut) «اكتب» (shut)
  - **Wrote on one press, no question first**: «طباعة بوالص الدفعة» → `POST /api/ops/labels 200` · «PDF» → `POST /api/ops/labels 200` · «CSV» → `POST /api/ops/labels 200` · «إغلاق الشحنة — سُلّمت للشركة» → `PATCH /api/shipping-batches/:id 200`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «طرود الدفعة وتفاصيلها — ألغِ …»
- Press pass at 390 px: 10 buttons pressed · 9 repeated row buttons represented by the first row → 4 dialogs · 0 navigations · 1 not reached by the click
  - Wrote on one press at 390 px: «طباعة بوالص الدفعة» → `POST /api/ops/labels 200`

#### متابعة الشحن — `/ops/tracking`
- Shown to: `ops.track` · file `src/app/(system)/(shell)/ops/tracking/page.tsx` · deep map: `map/shipping.md`
- Buttons (46): «اشرح لي هذه الشاشة» · «مسح» · «الكل 7» · «بانتظار التحصيل 3» · «غير متأخرة 4» · «اعرضها» · «اختر الكل» · «نسخ رقم الطلب SY1-2026-0035» · «نسخ رقم هاتف الزبون» · «نسخ باركود الشحنة AUD120260035» · «واتساب» · «المزيد» · «نسخ رقم الطلب SY1-2026-0034» · «نسخ باركود الشحنة AUD120260034» · «نسخ رقم الطلب SY1-2026-0036» · «نسخ باركود الشحنة AUD120260036» · «نسخ رقم الطلب SY1-2026-0033» · «نسخ باركود الشحنة AUD120260033» · «استلم» · «رفض / ملغى» · «نسخ رقم الطلب SY1-2026-0032» · «نسخ باركود الشحنة AUD120260032» · «نسخ رقم الطلب SY1-2026-0031» · «نسخ باركود الشحنة AUD120260031» · «نسخ رقم الطلب SY1-2026-0048» · «نسخ باركود الشحنة — ما في باركود للشحنة» (shut) · «افتح المساعد الذكي» · «بانتظار التحصيل 6» · «فيه فرق 2» · «غير متأخرة 1» · «نسخ رقم الطلب ORD-2026-0003» · «نسخ باركود الشحنة GPMAINMXHLI3UF» · «نسخ رقم الطلب ORD-2026-0004» · «نسخ باركود الشحنة GPPARTMXHLI46I» · «نسخ رقم الطلب ORD-2026-0005» · «نسخ باركود الشحنة GPDISCMXHLI4KY» · «نسخ رقم الطلب ORD-2026-0006» · «فيه فرق» · «نسخ باركود الشحنة GPFREEMXHLI50X» · «نسخ رقم الطلب ORD-2026-0008» · «فيه فرق · زيادة 2.000 JOD» · «نسخ باركود الشحنة GPBUNDMXHLI5UA» · «نسخ رقم الطلب ORD-2026-0009» · «نسخ باركود الشحنة GPUNLIMXHLI6Q2» · «نسخ رقم الطلب ORD-2026-0010» · «نسخ باركود الشحنة GPBY_SMXHLI76Q»
- Fields (7): بحث [text] · الحالة [list] · جهة الشحن [list] · المحافظة [list] · مدّة الشحن [list] · الشركة بتقول [list] · اختر السجل [checkbox]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/finance/statements/manual 200` · `GET /api/ops/tracking?page=1&limit=25 200` · `GET /api/whatsapp/here 200`
- API doors called by its components (29): `GET /api/auth/me` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `POST /api/finance/statements/[id]/assemble [settlement.upload]` · `POST /api/finance/statements/[id]/match [settlement.review]` · `POST /api/finance/statements/[id]/matches/[matchId]/resolve [settlement.review]` · `POST /api/finance/statements/[id]/receipts [settlement.upload]` · `GET/PATCH/DELETE /api/finance/statements/[id] [settlement.view, settlement.approve, settlement.review, finance.cashbox, settlement.upload]` · `GET/POST /api/finance/statements/manual [settlement.upload]` · `GET/POST /api/finance/wallets [finance.cashbox_view, settlement.upload, finance.wallets_manage]` · `GET /api/ops/references [ops.ship, ops.labels, ops.track, ops.returns, ops.prepare, settlement.view, settlement.upload]` · `POST /api/ops/tracking/acknowledge [ops.track]` · `POST /api/ops/tracking/close-legacy/picked [ops.track, ops.close_legacy]` · `GET/POST /api/ops/tracking/close-legacy [ops.track, ops.close_legacy]` · `POST /api/ops/tracking/collect [finance.cashbox]` · `POST /api/ops/tracking/deliver [ops.deliver, ops.undo_delivery]` · `POST /api/ops/tracking/deliver-many [ops.deliver]` · `GET /api/ops/tracking [ops.track, settlement.view, finance.cashbox, ops.returns_view, settlement.review, ops.close_legacy, ops.deliver, ops.transfer, ops.write_off, ops.undo_delivery]` · `POST /api/ops/tracking/transfer [ops.transfer, ops.ship]` · `POST /api/ops/tracking/undo-delivery [ops.track, ops.undo_delivery]` · `POST /api/ops/tracking/undo-legacy-close [ops.track, ops.close_legacy]` · `POST /api/ops/tracking/undo-return [ops.track, ops.undo_delivery]` · `POST /api/ops/tracking/write-off [ops.write_off]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/orders/[id]/notes [orders.note]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET/PUT /api/settings/messages [settings.messages]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Press pass at 1280 px: 13 buttons pressed · 36 repeated row buttons represented by the first row → 2 dialogs · 0 navigations · 2 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «متابعة الشحن»; «مسح» → dialog «امسح بوليصة الشحنة — QR أو باركود» — fields: اكتب المرجع يدوياً — buttons: «إدخال»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «نسخ رقم الطلب SY1-2026-0035» · «المزيد»
- Press pass at 390 px: 13 buttons pressed · 38 repeated row buttons represented by the first row → 2 dialogs · 0 navigations · 2 not reached by the click

#### المرتجعات — `/ops/returns`
- Shown to: `ops.returns` · file `src/app/(system)/(shell)/ops/returns/page.tsx` · deep map: `map/shipping.md`
- Buttons (9): «اشرح لي هذه الشاشة» · «مسح» · «نسخ رقم الطلب SY1-2026-0037» · «نسخ رقم هاتف الزبون» · «نسخ باركود الشحنة AUD120260037» · «استلام» · «نسخ رقم الطلب SY1-2026-0036» · «نسخ باركود الشحنة AUD120260036» · «افتح المساعد الذكي»
- Fields (7): امسح أو اكتب المرجع أو الاسم… [text] · العرض [list] · الحالة [list] · شركة الشحن [list] · الباركود [list] · المخزن [list] · مدّة الانتظار [list]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/ops/returns/warehouses 200` · `GET /api/ops/returns?view=pending&page=1&limit=25 200`
- API doors called by its components (7): `GET /api/auth/me` · `GET /api/ops/returns/pieces [ops.returns]` · `POST /api/ops/returns/receive-all [ops.returns, ops.returns_receive_all, customers.view]` · `GET/POST /api/ops/returns [ops.returns, customers.view, ops.return_fee, ops.returns_receive_all]` · `GET /api/ops/returns/warehouses [ops.returns]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/orders/[id]/notes [orders.note]`
- Press pass at 1280 px: 7 buttons pressed · 4 repeated row buttons represented by the first row → 3 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المرتجعات»; «مسح» → dialog «امسح بوليصة المرتجع — QR أو باركود» — fields: اكتب المرجع يدوياً — buttons: «إدخال»; «استلام» → dialog «استلام مرتجع» — fields: استلمته بمخزن · سليم · تالف · احتساب أجرة إرجاع لشركة ا… · ملاحظة (اختياري) · أقرّ بأنني عددت البضاعة و… — buttons: «التعليقات» «تأكيد الاستلام» (shut) «إلغاء»
- Press pass at 390 px: 7 buttons pressed · 4 repeated row buttons represented by the first row → 3 dialogs · 0 navigations

### Group «المخزون والمنتجات»

#### المنتجات — `/products`
- Shown to: `products.view` · file `src/app/(system)/(shell)/products/page.tsx` · deep map: `map/inventory.md`
- Buttons (13): «اشرح لي هذه الشاشة» · «(icon only)» · «إضافة منتج» · «صابون تجريبي بلا عروض (سوريا) عناية تجريبية •…» · «التفاصيل والصور» · «تعديل المنتج» · «حذف المنتج» · «شامبو تجريبي — عرض الهدية (سوريا) عناية تجريب…» · «تيشيرت تجريبي بخيارات (سوريا) ملابس تجريبية •…» · «كريم تجريبي (سوريا) عناية تجريبية • 0 صورة • …» · «افتح المساعد الذكي» · «تيشيرت تجريبي بخيارات (الأردن) ملابس تجريبية …» · «كريم تجريبي — المسار الذهبي (الأردن) عناية تج…»
- Fields (1): بحث بالاسم (عربي/إنجليزي) أو SKU... [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/products/stats 200` · `GET /api/products 200` · `GET /api/products/grades?ids=:id,:id,:id,:id 200`
- API doors called by its components (9): `GET /api/auth/me` · `GET/POST/PATCH/DELETE /api/categories [categories.view, categories.manage, roles.edit, users.edit]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `POST/PATCH /api/products/[id]/images [products.upload_images]` · `GET/PATCH/DELETE /api/products/[id] [products.view, products.edit, products.change_price, products.delete]` · `POST /api/products/categorise [products.edit, categories.manage]` · `GET /api/products/grades [products.view, reports.view]` · `GET/POST /api/products [products.view, products.create]` · `GET /api/products/stats [products.view]`
- Press pass at 1280 px: 7 buttons pressed · 12 repeated row buttons represented by the first row → 4 dialogs · 2 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المنتجات»; «إضافة منتج» → dialog «إضافة منتج جديد» — fields: اسم المنتج * · SKU * · السعر الأساسي ($) · حالة المنتج · التصنيف · الوصف · file — buttons: «نصنّعه» «جاهز نشتريه» «جديد» «اختيار صور» «إلغاء» «حفظ المنتج»; «تعديل المنتج» → dialog «تعديل المنتج: صابون تجريبي بلا عروض (سوريا)» — fields: الاسم بالعربية * · الاسم بالإنجليزية · رمز SKU * · السعر الأساسي · الحالة · نوع المنتج · التصنيف · الوصف بالعربية · +1 — buttons: «جديد» «صفحة تفاصيل المنتج» «إلغاء» «حفظ التعديلات»; «حذف المنتج» → dialog «(no title)» — buttons: «إلغاء» «احذف»
  - Navigations: «صابون تجريبي بلا عروض (سوريا)…» → `/products/<id>` · «التفاصيل والصور» → `/products/<id>`
- Press pass at 390 px: 7 buttons pressed · 12 repeated row buttons represented by the first row → 4 dialogs · 2 navigations

#### أرصدة المخزون — `/inventory/balances`
- Shown to: `inventory.view` · file `src/app/(system)/(shell)/inventory/balances/page.tsx` · deep map: `map/inventory.md`
- Buttons (7): «اشرح لي هذه الشاشة» · «جرد مخزون» · «لا يكفي · 4» · «استلام» · «افتح المساعد الذكي» · «وزّع الرصيد على المخازن» · «لا يكفي · 2»
- Fields (2): ابحث باسم المنتج أو رمزه… [text] · المخزن [list]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/inventory/opening-count 200` · `GET /api/inventory/placement 200` · `GET /api/inventory 200`
- API doors called by its components (10): `GET /api/auth/me` · `GET/POST /api/inventory/old-stock [inventory.adjust]` · `GET/POST /api/inventory/opening-count [inventory.view, inventory.adjust]` · `POST /api/inventory/placement/preview [inventory.view]` · `GET/POST /api/inventory/placement [inventory.view, inventory.adjust]` · `GET/POST /api/inventory [inventory.view, inventory.adjust]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/production [production.view, production.manage]` · `GET/PUT /api/products/[id]/variants [products.view, products.edit, products.change_price]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 5 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «أرصدة المخزون»; «جرد مخزون» → dialog «جرد مخزون» — fields: المخزن اللي عدّيته * · الكمية الموجودة فعلياً با… · سبب الفرق * — buttons: «تيشيرت تجريبي بخيارات…» «غيّر المنتج» «إلغاء» «سجّل الجرد» (shut); «استلام» → dialog «استلام بضاعة — صابون تجريبي بلا عروض (سوريا)» — fields: المخزن اللي دخلت عليه الب… · الكمية المستلمة · تكلفة الوحدة في هذه الدفع… · ملاحظة — buttons: «إلغاء» «استلام» (shut)
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 5 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click

#### تشغيلات الإنتاج — `/manufacturing`
- Shown to: `production.view` · file `src/app/(system)/(shell)/manufacturing/page.tsx` · deep map: `map/inventory.md`
- Tabs (3): «الكل5» · «تشغيلة إنتاج4» · «استلام بضاعة جاهزة1»
- Buttons (9): «اشرح لي هذه الشاشة» · «(icon only)» · «تشغيلة جديدة» · «اعرضها وحدها» · «الكل5» · «تشغيلة إنتاج4» · «استلام بضاعة جاهزة1» · «عدّل الكلفة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/production 200` · `GET /api/products 200`
- API doors called by its components (6): `GET /api/auth/me` · `GET/POST /api/inventory [inventory.view, inventory.adjust]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `PATCH /api/production/[id] [production.manage]` · `GET/POST /api/production [production.view, production.manage]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 8 buttons pressed · 4 repeated row buttons represented by the first row → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «تشغيلات الإنتاج»; «تشغيلة جديدة» → dialog «تشغيلة إنتاج جديدة» — fields: ابحث بالاسم أو الرمز… · رقم التشغيلة * · المخزن اللي نزلت عليه الت… · الكمية المنتَجة (قطعة) * · كلفة التصنيع · كلفة التغليف · كلفة المواد الخام · فحص الجودة / أخرى · +2 — buttons: «إلغاء» «احفظ الدفعة وأضفها لل…»; «عدّل الكلفة» → dialog «كلفة التشغيلة RCV-20261210-001» — fields: المواد الخام · التصنيع · التغليف · أخرى · سبب التعديل — buttons: «بند» «إلغاء» «احفظ الكلفة»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 7 buttons pressed · 4 repeated row buttons represented by the first row → 3 dialogs · 0 navigations · 1 not reached by the click

#### حركات المخزون — `/inventory/movements`
- Shown to: `inventory.view` · file `src/app/(system)/(shell)/inventory/movements/page.tsx` · deep map: `map/inventory.md`
- Buttons (3): «اشرح لي هذه الشاشة» · «بحث» · «افتح المساعد الذكي»
- Fields (3): بحث [text] · النوع الكل إدخال / إنتاج (5) بيع (3) [list] · المخزن كل المخازن مخزن حلب مخزن دمشق ال… [list]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/inventory/movements? 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET /api/inventory/movements [inventory.view]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 3 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «حركات المخزون»
- Press pass at 390 px: 3 buttons pressed → 1 dialogs · 0 navigations

#### نقل البضاعة — `/inventory/transfers`
- Shown to: `inventory.view` · file `src/app/(system)/(shell)/inventory/transfers/page.tsx` · deep map: `map/inventory.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/me/work 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/inventory/transfers 200`
- API doors called by its components (12): `GET /api/auth/me` · `DELETE /api/inventory/pairs/[id] [inventory.transfer]` · `GET/POST /api/inventory/pairs [inventory.transfer]` · `GET /api/inventory/shelf [inventory.view]` · `POST /api/inventory/transfers/[id]/approve [inventory.transfer_abroad]` · `POST /api/inventory/transfers/[id]/cancel [inventory.transfer]` · `POST /api/inventory/transfers/[id]/difference [inventory.difference_approve]` · `POST /api/inventory/transfers/[id]/receive [inventory.transfer_receive]` · `GET/POST /api/inventory/transfers [inventory.view, inventory.transfer, inventory.transfer_receive]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/products/[id]/variants [products.view, products.edit, products.change_price]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «نقل البضاعة»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

#### إخراج بضاعة — `/inventory/exits`
- Shown to: `inventory.view` · file `src/app/(system)/(shell)/inventory/exits/page.tsx` · deep map: `map/inventory.md`
- Buttons (4): «اشرح لي هذه الشاشة» · «الطلبات» · «تقرير الشهر» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/inventory/exits 200`
- API doors called by its components (8): `GET /api/auth/me` · `POST /api/inventory/exits/[id]/approve [inventory.exit_approve]` · `POST /api/inventory/exits/[id]/reject [inventory.exit_approve]` · `GET /api/inventory/exits/month [inventory.view]` · `GET/POST /api/inventory/exits [inventory.view, inventory.exit]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/products/[id]/variants [products.view, products.edit, products.change_price]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 4 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «إخراج بضاعة»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 4 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click

#### الجرد — `/inventory/counts`
- Shown to: `inventory.view` · file `src/app/(system)/(shell)/inventory/counts/page.tsx` · deep map: `map/inventory.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/inventory/counts 200`
- API doors called by its components (10): `GET /api/auth/me` · `POST /api/inventory/counts/[id]/approve [inventory.count_approve]` · `GET/PATCH /api/inventory/counts/[id] [inventory.view, inventory.count]` · `POST /api/inventory/counts/[id]/submit [inventory.count]` · `POST /api/inventory/counts/[id]/void [inventory.count_approve, inventory.count]` · `GET/POST /api/inventory/counts [inventory.view, inventory.count]` · `GET /api/inventory/counts/statement [inventory.count_approve]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/products/[id]/variants [products.view, products.edit, products.change_price]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الجرد»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

### Group «المال»

#### عهدة المندوبين — `/finance/agents`
- Shown to: `settlement.view` or `settlement.review` · file `src/app/(system)/(shell)/finance/agents/page.tsx` · deep map: `map/finance.md`
- Buttons (4): «اشرح لي هذه الشاشة» · «مندوب دمشق التجريبي بيده: 0 طلب (0.00 USD) حص…» · «افتح المساعد الذكي» · «مندوب عمّان التجريبي بيده: 0 طلب (0.000 JOD) …»
- Only at 390 px: «مندوب دمشق التجريبي لا مبلغ مؤكَّد بعد بيده 0…»
- API calls while loading: `GET /api/me/work 200` · `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/finance/agents 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET /api/finance/agents [settlement.view]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 3 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «عهدة المندوبين»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 3 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click

#### التحصيل والكشوف — `/finance/collection`
- Shown to: `settlement.upload` or `settlement.view` · file `src/app/(system)/(shell)/finance/collection/page.tsx` · deep map: `map/finance.md`
- Buttons (5): «اشرح لي هذه الشاشة» · «استيراد» (shut) · «افتح المساعد الذكي» · «مطابقة» · «إغلاق المطابقة» (shut)
- Fields (3): شركة الشحن اختر… شركة الشحن التجريبية —… [list] · مرجع الكشف [text] · ملف الكشف (Excel أو CSV) [file]
- Only at 390 px: «استيراد كشف»
- API calls while loading: `GET /api/me/work 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/ops/references 200` · `GET /api/finance/statements 200` · `GET /api/finance/wallets 200`
- API doors called by its components (13): `GET /api/auth/me` · `POST /api/finance/statements/[id]/assemble [settlement.upload]` · `POST /api/finance/statements/[id]/close [settlement.approve]` · `POST /api/finance/statements/[id]/match [settlement.review]` · `GET/PUT /api/finance/statements/[id]/receipts/[receiptId]/proof [settlement.view, settlement.upload]` · `DELETE /api/finance/statements/[id]/receipts/[receiptId] [settlement.upload]` · `POST /api/finance/statements/[id]/receipts [settlement.upload]` · `GET/PATCH/DELETE /api/finance/statements/[id] [settlement.view, settlement.approve, settlement.review, finance.cashbox, settlement.upload]` · `POST /api/finance/statements/[id]/settle-clean [settlement.approve]` · `GET/POST /api/finance/statements [settlement.view, settlement.upload]` · `GET/POST /api/finance/wallets [finance.cashbox_view, settlement.upload, finance.wallets_manage]` · `GET /api/ops/references [ops.ship, ops.labels, ops.track, ops.returns, ops.prepare, settlement.view, settlement.upload]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 2 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التحصيل والكشوف»
- Press pass at 390 px: 3 buttons pressed → 2 dialogs · 0 navigations

#### المطابقة — `/finance/matching`
- Shown to: `settlement.review` · file `src/app/(system)/(shell)/finance/matching/page.tsx` · deep map: `map/finance.md`
- Tabs (2): «بكشف من الشركة» · «يدوي — بلا كشف»
- Buttons (23): «اشرح لي هذه الشاشة» · «بكشف من الشركة» · «يدوي — بلا كشف» · «تشغيل المطابقة» (shut) · «بحث بكل الكشوف» · «افتح المساعد الذكي» · «اختر كل ما بانتظار التسليم (3)» · «اختر كل ما بانتظار التحصيل (3)» · «نسخ رقم الطلب SY1-2026-0035» · «نسخ رقم الطلب SY1-2026-0034» · «نسخ رقم الطلب SY1-2026-0036» · «نسخ رقم الطلب SY1-2026-0033» · «نسخ رقم الطلب SY1-2026-0032» · «نسخ رقم الطلب SY1-2026-0031» · «نسخ رقم الطلب SY1-2026-0048» · «تشغيل المطابقة» · «4 مطابق عرض» · «(icon only)» · «2 فرق في المبلغ 2 بلا بتّ عرض» · «ركّن كل السطور بلا طلب (1)» · «1 في الكشف وليس عندنا 1 بلا بتّ عرض» · «0 مستبعدة — مرتجع أو مؤجل عرض» · «1 طلبات لم يذكرها أي كشف عرض»
- Fields (7): الكشف اختر كشفاً… [list] · بحث [text] · جهة الشحن [list] · الحالة [list] · المنتج [list] · ما أعرضه [list] · اختر السجل [checkbox]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/finance/statements 200` · `GET /api/finance/statements/manual 200` · `GET /api/products 200` · `GET /api/ops/tracking?page=1&limit=50 200`
- API doors called by its components (26): `GET /api/auth/me` · `GET /api/finance/settlement-differences [settlement.review]` · `POST /api/finance/statements/[id]/assemble [settlement.upload]` · `POST /api/finance/statements/[id]/decisions [settlement.review]` · `POST /api/finance/statements/[id]/match [settlement.review]` · `GET/POST /api/finance/statements/[id]/matches/[matchId]/link [settlement.review, customers.view]` · `POST /api/finance/statements/[id]/matches/[matchId]/order-action [settlement.review, orders.unlock]` · `POST /api/finance/statements/[id]/matches/[matchId]/resolve [settlement.review]` · `GET/POST /api/finance/statements/[id]/matches/[matchId]/swap [settlement.review]` · `POST /api/finance/statements/[id]/park-unlinked [settlement.review]` · `POST /api/finance/statements/[id]/receipts [settlement.upload]` · `GET/PATCH/DELETE /api/finance/statements/[id] [settlement.view, settlement.approve, settlement.review, finance.cashbox, settlement.upload]` · `GET/POST /api/finance/statements/manual [settlement.upload]` · `GET/POST /api/finance/statements [settlement.view, settlement.upload]` · `GET /api/finance/statements/search [settlement.view, customers.view]` · `GET/POST /api/finance/wallets [finance.cashbox_view, settlement.upload, finance.wallets_manage]` · `POST /api/ops/tracking/collect [finance.cashbox]` · `POST /api/ops/tracking/deliver [ops.deliver, ops.undo_delivery]` · `GET /api/ops/tracking [ops.track, settlement.view, finance.cashbox, ops.returns_view, settlement.review, ops.close_legacy, ops.deliver, ops.transfer, ops.write_off, ops.undo_delivery]` · `POST /api/ops/tracking/undo-delivery [ops.track, ops.undo_delivery]` · `POST /api/ops/tracking/undo-legacy-close [ops.track, ops.close_legacy]` · `POST /api/ops/tracking/undo-return [ops.track, ops.undo_delivery]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/orders/[id]/notes [orders.note]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET/POST /api/products [products.view, products.create]`
- Press pass at 1280 px: 8 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 2 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المطابقة»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «بحث بكل الكشوف» · «اختر كل ما بانتظار التحصيل (3)»
- Press pass at 390 px: 8 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 2 not reached by the click

#### الإغلاق اليومي — `/finance/closing`
- Shown to: `finance.cashbox_view` · file `src/app/(system)/(shell)/finance/closing/page.tsx` · deep map: `map/finance.md`
- Buttons (5): «اشرح لي هذه الشاشة» · «تسجيل الجرد» · «افتح المساعد الذكي» · «تعديل الجرد» · «اعتماد»
- Fields (1): يوم الإغلاق [date]
- API calls while loading: `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/attendance/mark 200` · `GET /api/finance/closing?date=2026-12-10 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET/POST/PATCH /api/finance/closing [finance.cashbox_view, finance.cashbox, finance.closing_approve]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 3 buttons pressed → 2 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الإغلاق اليومي»; «تسجيل الجرد» → dialog «جرد البنك — 2026-12-10» — fields: المبلغ المعدود فعلياً — buttons: «إلغاء» «حفظ الجرد»
- Press pass at 390 px: 3 buttons pressed → 2 dialogs · 0 navigations

#### المحافظ والحركات — `/finance/wallets`
- Shown to: `finance.cashbox_view` · file `src/app/(system)/(shell)/finance/wallets/page.tsx` · deep map: `map/finance.md`
- Buttons (19): «اشرح لي هذه الشاشة» · «حركة جديدة» · «محفظة جديدة» · «البنك سوريا · USD 0 USD افتتاحي 0 · وارد 0 · …» · «الصندوق سوريا · USD 0 USD افتتاحي 0 · وارد 0 …» · «11 نوفمبر — 10 ديسمبر 2026» · «امسح التاريخ» · «تنزيل Excel» · «PDF» · «عدّل الاسم» · «(icon only)» · «أوقف المحفظة» · «احذف» · «العدّ الافتتاحيّ» · «افتح المساعد الذكي» · «البنك الأردن · JOD 44 JOD افتتاحي 0 · وارد 44…» · «الصندوق الأردن · JOD 43.95 JOD افتتاحي 0 · وا…» · «تفاصيل الحركة» · «قيد عكسي»
- Fields (3): أي تاريخ [list] · الاتجاه [list] · البند [list]
- Only at 390 px: «البنك سوريا · USD 0.00 USD افتتاحي 0.00 وارد …» · «الصندوق سوريا · USD 0.00 USD افتتاحي 0.00 وار…»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/attendance/mark 200` · `GET /api/finance/wallets 200` · `GET /api/finance/wallets/:id/movements 200`
- API doors called by its components (17): `GET /api/auth/me` · `GET/PUT /api/finance/exchange-rates [finance.partners]` · `GET /api/finance/history/movements [finance.cashbox_view]` · `GET /api/finance/history/transfers [finance.cashbox_view]` · `GET /api/finance/history/withdrawals [finance.partners]` · `POST /api/finance/partners/draws [finance.partners, finance.cashbox]` · `GET /api/finance/partners/statement [finance.partners]` · `GET/POST/PATCH/PUT /api/finance/partners/withdrawals [finance.partners]` · `GET/POST/PATCH /api/finance [finance.view, finance.create, finance.update]` · `POST /api/finance/wallets/[id]/image [finance.wallets_manage]` · `GET/POST/PATCH /api/finance/wallets/[id]/movements [finance.cashbox_view, finance.cashbox, finance.update, finance.partners]` · `POST /api/finance/wallets/[id]/opening-count [finance.cashbox]` · `PATCH/DELETE /api/finance/wallets/[id] [finance.wallets_manage]` · `GET/POST /api/finance/wallets [finance.cashbox_view, settlement.upload, finance.wallets_manage]` · `GET/POST /api/geo/countries [geo.view, geo.manage]` · `GET /api/media/[...key]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 11 buttons pressed → 4 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المحافظ والحركات»; «حركة جديدة» → dialog «حركة جديدة — البنك» — fields: المحفظة البنك — USD الصند… · المبلغ (USD) · الطرف · البند تسوية أخرى مصروف عم… · الملاحظة (إلزامية) · تاريخ الحركة الفعلي — buttons: «وارد» «صادر» «إلغاء» «تسجيل»; «محفظة جديدة» → dialog «محفظة جديدة» — fields: البلد اختر… الأردن — JOD … · اسم المحفظة · العملة ثلاثة أحرف (USD) أ… · الرصيد الافتتاحي ما في ال… — buttons: «إلغاء» «إنشاء» (shut); «العدّ الافتتاحيّ» → dialog «العدّ الافتتاحيّ — الصندوق» — fields: المبلغ المعدود (USD) * · من عدَّ المبلغ * اسمُ من … · وقت العدّ * · ملاحظة — buttons: «إلغاء» «سجّل العدّ» (shut)
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 11 buttons pressed → 4 dialogs · 0 navigations · 1 not reached by the click

#### التحويلات — `/finance/transfers`
- Shown to: `finance.cashbox_view` · file `src/app/(system)/(shell)/finance/transfers/page.tsx` · deep map: `map/finance.md`
- Buttons (14): «اشرح لي هذه الشاشة» · «البنك سوريا · USD 0.00 USD» · «الصندوق سوريا · USD 0.00 USD» · «البنك الأردن · JOD 44.00 JOD» · «الصندوق الأردن · JOD 43.95 JOD» · «عكس الاتجاه» (shut) · «تحويل» · «11 نوفمبر — 10 ديسمبر 2026» · «امسح التاريخ» · «تنزيل Excel» · «PDF» · «افتح المساعد الذكي» · «البنك الأردن · JOD 44.000 JOD» · «الصندوق الأردن · JOD 43.950 JOD»
- Fields (6): المبلغ اللي بدك تحوّلو [text] · الملاحظة (إلزامية) [text] · تاريخ الحركة الفعلي [datetime-local] · أي تاريخ [list] · المحفظة [list] · العملة [list]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/finance/transfers 200` · `GET /api/finance/wallets?scope=transfer 200`
- API doors called by its components (9): `GET /api/auth/me` · `GET /api/finance/history/movements [finance.cashbox_view]` · `GET /api/finance/history/transfers [finance.cashbox_view]` · `GET /api/finance/history/withdrawals [finance.partners]` · `PATCH /api/finance/transfers/[id] [finance.cashbox]` · `GET/POST /api/finance/transfers [finance.cashbox_view, finance.cashbox]` · `GET/POST /api/finance/wallets [finance.cashbox_view, settlement.upload, finance.wallets_manage]` · `GET /api/media/[...key]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 11 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التحويلات»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 11 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click

#### الأرباح — `/finance/profit`
- Shown to: `finance.view` · file `src/app/(system)/(shell)/finance/profit/page.tsx` · deep map: `map/finance.md`
- Buttons (6): «اشرح لي هذه الشاشة» · «سجّل مصروفاً» · «10 ديسمبر 2026» · «امسح التاريخ» · «سجّل أول مصروف» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/finance?from=2026-12-10&to=2026-12-10 200` · `GET /api/finance/profitability?limit=20 200`
- API doors called by its components (12): `GET /api/auth/me` · `GET /api/finance/history/movements [finance.cashbox_view]` · `GET /api/finance/history/transfers [finance.cashbox_view]` · `GET /api/finance/history/withdrawals [finance.partners]` · `GET/POST/PATCH /api/finance/partners/draws/backfill [finance.partners]` · `GET /api/finance/partners/statement [finance.partners]` · `GET /api/finance/profitability [finance.view]` · `GET/POST/PATCH /api/finance [finance.view, finance.create, finance.update]` · `GET/POST/PATCH /api/finance/wallets/[id]/movements [finance.cashbox_view, finance.cashbox, finance.update, finance.partners]` · `GET/POST /api/finance/wallets [finance.cashbox_view, settlement.upload, finance.wallets_manage]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET /api/orders/shipping/performance [reports.view, finance.view, orders.change_status]`
- Press pass at 1280 px: 6 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الأرباح»; «سجّل مصروفاً» → dialog «مصروف جديد» — fields: البند * · النوع * · المبلغ * · من محفظة * · التاريخ * · ملاحظات — buttons: «إلغاء» «احفظ المصروف»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 6 buttons pressed → 3 dialogs · 0 navigations · 1 not reached by the click

#### العمولات — `/settings/commission`
- Shown to: `commission.view` · file `src/app/(system)/(shell)/settings/commission/page.tsx` · deep map: `map/admin.md`
- Buttons (7): «اشرح لي هذه الشاشة» · «قاعدة جديدة» · «حذف» · «إضافة شريحة» · «حفظ» (shut) · «افتح المساعد الذكي» · «إنهاء العمل بها»
- Fields (14): بداية الشريحة 1 [number] · مبلغ الشريحة 1 [number] · بداية الشريحة 2 [number] · مبلغ الشريحة 2 [number] · بداية الشريحة 3 [number] · مبلغ الشريحة 3 [number] · بداية الشريحة 4 [number] · مبلغ الشريحة 4 [number] · بداية الشريحة 5 [number] · مبلغ الشريحة 5 [number] · حد البونص [number] · سعر طلب البونص [number] · بوابة الجودة [checkbox] · نسبة التسليم المطلوبة [number]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/settings/agent-commission 200` · `GET /api/finance/commission/progress 200` · `GET /api/me/work 200` · `GET /api/settings/commission 200` · `GET /api/finance/commission?period=2026-12 200`
- API doors called by its components (8): `GET /api/auth/me` · `GET/POST /api/finance/commission/payout [finance.view, finance.create]` · `GET /api/finance/commission/progress [commission.view, settings.view]` · `GET/POST /api/finance/commission [finance.view, finance.create]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/settings/agent-commission [settings.view, settings.manage]` · `GET/POST/PATCH /api/settings/commission [commission.view, commission.manage]` · `POST/GET /api/users [users.create, geo.manage, users.view]`
- Press pass at 1280 px: 5 buttons pressed · 1 shut (disabled) → 2 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «العمولات»; «قاعدة جديدة» → dialog «قاعدة عمولة جديدة» — fields: اسم القاعدة · تنطبق على دور موديريتور م… · أو موظف بعينه كل من في هذ… · تُحتسب على كل طلب مسلَّم … · الفترة مع كل طلب · النوع نسبة من قيمة البيع … · النسبة % · سارية من — buttons: «قيمة واحدة» «شرائح» (shut) «هدف ومكافأة» (shut) «إلغاء» «حفظ»
- Press pass at 390 px: 5 buttons pressed · 1 shut (disabled) → 2 dialogs · 0 navigations

#### قواعد المال — `/finance/rules`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/finance/rules/page.tsx` · deep map: `map/finance.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- Fields (1): مفعّل [checkbox]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/settings/per-line-settlement 200`
- API doors called by its components (5): `GET /api/auth/me` · `GET/PUT /api/finance/exchange-rates [finance.partners]` · `GET/PUT /api/finance/partners [finance.partners]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/settings/per-line-settlement [settings.view, settings.manage]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «قواعد المال»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

### Group «التقارير»

#### لوحة الأداء — `/growth/performance`
- Shown to: `reports.view` · file `src/app/(system)/(shell)/growth/performance/page.tsx` · deep map: `map/admin.md`
- Tabs (4): «المنتجات والفريق والقنوات» · «سكور الموظفين» · «لا رد والطلبات المحجوزة» · «تقرير نهاية اليوم»
- Buttons (33): «اشرح لي هذه الشاشة» · «10 ديسمبر 2026» · «امسح التاريخ» · «المنتجات والفريق والقنوات» · «سكور الموظفين» · «لا رد والطلبات المحجوزة» · «تقرير نهاية اليوم» · «موظف التأكيد» · «موظفة الجولة ١» · «مدير المتجر (Admin)» · «مدير الجولة ٢» · «افتح المساعد الذكي» · «موظفة الجولة ٢» · «موظفة تأكيد تجريبية ٢» · «موظفة تأكيد تجريبية ٣» · «مشرف التأكيد» · «مشرفة الجولة» · «حساب بلا بلد» · «سارة محمود» · «عمر خالد» · «ليلى حسن» · «مودريتر الجولة» · «يومي» · «أسبوعي» · «هالأسبوع» · «الأسبوع اللي قبلو» · «آخر 6 ساعات» · «آخر 24 ساعة» · «آخر 7 أيام» · «27 نوفمبر — 10 ديسمبر 2026» · «اليوم» · «أمس» · «إرسال التقرير (مرة وحدة)»
- Fields (26): مدير الجولة ٢ — سحب [number] · مدير الجولة ٢ — تأكيد [number] · مدير الجولة ٢ — رفض [number] · مدير الجولة ٢ — محاولات لا يرد [number] · مدير الجولة ٢ — اتصالات استرجاع [number] · مدير الجولة ٢ — عالق أكتر من 48 ساعة [number] · مدير المتجر (Admin) — سحب [number] · مدير المتجر (Admin) — تأكيد [number] · مدير المتجر (Admin) — رفض [number] · مدير المتجر (Admin) — محاولات لا يرد [number] · مدير المتجر (Admin) — اتصالات استرجاع [number] · مدير المتجر (Admin) — عالق أكتر من 48 س… [number] · موظف التأكيد — سحب [number] · موظف التأكيد — تأكيد [number] · موظف التأكيد — رفض [number] · موظف التأكيد — محاولات لا يرد [number] · موظف التأكيد — اتصالات استرجاع [number] · موظف التأكيد — عالق أكتر من 48 ساعة [number] · موظفة الجولة ١ — سحب [number] · موظفة الجولة ١ — تأكيد [number] · موظفة الجولة ١ — رفض [number] · موظفة الجولة ١ — محاولات لا يرد [number] · موظفة الجولة ١ — اتصالات استرجاع [number] · موظفة الجولة ١ — عالق أكتر من 48 ساعة [number] · أكبر مشكلة اليوم [text area] · نصيحة لبكرا [text area]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/growth/attribution?startDate=2026-12-10&endDate=2026-12-10 200` · `GET /api/orders/shipping/performance 200` · `GET /api/orders/confirmation/team?startDate=2026-12-10&endDate=2026-12-10 200` · `GET /api/analytics/performance?startDate=2026-12-10&endDate=2026-12-10 200` · `GET /api/analytics/loss?period=all&startDate=2026-12-10&endDate=2026-12-10 200` · `GET /api/settings/channels/performance 200` · `GET /api/growth/intelligence 200` · `GET /api/performance/team 200` · `GET /api/performance/commission-preview 403` · `GET /api/performance/scorecard?grain=day 200` · `GET /api/orders/confirmation/no-answer?part=report&startDate=2026-11-27&endDate=2026-12-10 200` · `GET /api/orders/confirmation/no-answer?part=measure&startDate=2026-11-27&endDate=2026-12-10 200` · `GET /api/orders/confirmation/no-answer?part=weekly&week=this 200` · `GET /api/orders/confirmation/no-answer?part=flow&window=24h 200` · `GET /api/orders/confirmation/no-answer?part=board 200` · `GET /api/confirmation/eod-report 200`
- API doors called by its components (22): `GET /api/analytics/loss [reports.view, finance.view]` · `GET /api/analytics/performance [reports.view]` · `GET /api/analytics [reports.view]` · `GET /api/auth/me` · `GET/POST /api/confirmation/eod-report [team.monitor]` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `GET/POST /api/confirmation/postponed [confirmation.work, confirmation.supervise, confirmation.reassign]` · `GET /api/growth/attribution [reports.view]` · `GET /api/growth/intelligence [growth.intelligence]` · `GET /api/growth/landing-analytics [reports.view, landing_pages.view]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET /api/orders/confirmation/no-answer [team.monitor]` · `GET /api/orders/confirmation/team/[userId] [team.monitor]` · `GET /api/orders/confirmation/team [team.monitor]` · `GET /api/orders/shipping/performance [reports.view, finance.view, orders.change_status]` · `GET /api/performance/card [team.monitor, payroll.view]` · `GET /api/performance/commission-preview [payroll.view]` · `GET /api/performance/scorecard [team.monitor]` · `GET /api/performance/team [team.monitor]` · `GET /api/settings/channels/performance [reports.view]` · `GET/POST /api/settings/channels [orders.create, orders.view, settings.view, settings.edit]`
- Seen in the walk: refused calls: GET /api/performance/commission-preview → 403
- Press pass at 1280 px: 23 buttons pressed · 2 repeated row buttons represented by the first row → 5 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «لوحة الأداء»; «موظف التأكيد» → dialog «موظف التأكيد»; «مدير المتجر (Admin)» → dialog «مدير المتجر (Admin)»; «مشرف التأكيد» → dialog «مشرف التأكيد»; «حساب بلا بلد» → dialog «حساب بلا بلد»
  - Refused on press (4xx): «سكور الموظفين» → `GET /api/performance/commission-preview 403` · «مشرف التأكيد» → `GET /api/orders/confirmation/team/:id?startDate=2026-12-10&endDate=2026-12-10 404` · «حساب بلا بلد» → `GET /api/orders/confirmation/team/:id?startDate=2026-12-10&endDate=2026-12-10 404` · «إرسال التقرير (مرة وحدة)» → `POST /api/confirmation/eod-report 400`
- Press pass at 390 px: 23 buttons pressed · 3 repeated row buttons represented by the first row → 5 dialogs · 0 navigations
  - Refused on press (4xx): «سكور الموظفين» → `GET /api/performance/commission-preview 403` · «مشرف التأكيد» → `GET /api/orders/confirmation/team/:id?startDate=2026-12-10&endDate=2026-12-10 404` · «حساب بلا بلد» → `GET /api/orders/confirmation/team/:id?startDate=2026-12-10&endDate=2026-12-10 404` · «إرسال التقرير (مرة وحدة)» → `POST /api/confirmation/eod-report 400`

#### الحملات — `/growth/campaigns`
- Shown to: `campaigns.view` · file `src/app/(system)/(shell)/growth/campaigns/page.tsx` · deep map: `map/admin.md`
- Buttons (27): «اشرح لي هذه الشاشة» · «اليوم» · «أمس» · «7 أيام» · «30 يوماً» · «هذا الشهر» · «الشهر الماضي» · «كل الوقت» · «من — إلى» · «حملة جديدة» · «افتح المساعد الذكي» · «صرفت بلا طلبات 0» · «بلا منتج 1» · «مكررة 0» · «رابحة» · «خاسرة» · «صرفت بلا طلبات» · «بلا منتج» · «بلا طلبات» · «مكررة» · «بطاقات» · «جدول» · «قائمة مختصرة» · «اسحب حملة تجربة تبويبين» · «رابط الإعلان» · «تعديل» · «حذف»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/landing-pages 403` · `GET /api/growth/campaigns?period=today 200` · `GET /api/products?pageSize=200 200`
- API doors called by its components (12): `GET /api/auth/me` · `PATCH/DELETE /api/growth/campaigns/[id] [campaigns.manage]` · `POST /api/growth/campaigns/bulk [campaigns.manage]` · `POST /api/growth/campaigns/duplicates [campaigns.manage]` · `POST /api/growth/campaigns/import [campaigns.manage]` · `POST /api/growth/campaigns/order [campaigns.manage]` · `GET/POST /api/growth/campaigns [campaigns.view, campaigns.manage]` · `POST /api/growth/campaigns/sync [campaigns.manage]` · `GET/POST /api/landing-pages [landing_pages.view, landing_pages.create]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/products [products.view, products.create]` · `GET/DELETE/PATCH /api/settings/ad-accounts/[id] [settings.view, settings.manage]`
- Seen in the walk: refused calls: GET /api/landing-pages → 403
- Press pass at 1280 px: 11 buttons pressed → 2 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الحملات»; «حملة جديدة» → dialog «حملة جديدة» — fields: مثلاً: عرض رمضان — فيديو 1 · select · select · select · select · date · date · number · +1 — buttons: «أنشئ الحملة» (shut) «إلغاء»
- Press pass at 390 px: 11 buttons pressed → 2 dialogs · 0 navigations

#### مركز الذكاء — `/growth/intelligence`
- Shown to: `growth.intelligence` · file `src/app/(system)/(shell)/growth/intelligence/page.tsx` · deep map: `map/admin.md`
- Tabs (4): «طوابير1» · «خطر» · «استنزاف» · «أداء1»
- Buttons (9): «اشرح لي هذه الشاشة» · «طوابير1» · «خطر» · «استنزاف» · «أداء1» · «العملاء» · «حلّل» (shut) · «افتح المساعد الذكي» · «أداء»
- Fields (1): الصق برومبتك هنا، أو اسأل مباشرة — مثلا… [text area]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/growth/intelligence/ask 200` · `GET /api/growth/intelligence 200`
- API doors called by its components (4): `GET /api/auth/me` · `GET/POST /api/growth/intelligence/ask [growth.intelligence, customers.view, customers.view_basic, ai.use, settings.view]` · `GET /api/growth/intelligence [growth.intelligence]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 7 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «مركز الذكاء»
- Press pass at 390 px: 7 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations

#### منصّة التجريب — `/growth/bench`
- Shown to: `growth.intelligence` · file `src/app/(system)/(shell)/growth/bench/page.tsx` · deep map: `map/admin.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/growth/bench 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET/POST /api/growth/bench [growth.intelligence]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «منصّة التجريب»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

#### المساعد الذكي — `/assistant`
- Shown to: `ai.use` · file `src/app/(system)/(shell)/assistant/page.tsx` · deep map: `map/admin.md`
- Buttons (9): «اشرح لي هذه الشاشة» · «أعد توليد الملخّص» · «كيف كان أداء المتجر اليوم؟» · «أي منتج هو الأكثر ربحاً؟» · «أي مودريتور أداؤه الأفضل؟» · «أي منتج نسبة رفضه الأعلى؟» · «هل أزيد إنتاج هذا المنتج؟» · «ابعت السؤال» · «افتح المساعد الذكي»
- Fields (1): اسأل عن الإيراد، أو أكثر المنتجات ربحاً… [text]
- API calls while loading: `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/ai/daily-summary 200`
- API doors called by its components (4): `POST /api/ai/chat [ai.use]` · `GET/POST /api/ai/daily-summary [finance.view, ai.use]` · `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Seen in the walk: phone: page scrolls sideways (406 > 390)
- Press pass at 1280 px: 9 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المساعد الذكي»
  - **Wrote on one press, no question first**: «أعد توليد الملخّص» → `POST /api/ai/daily-summary 200` · «كيف كان أداء المتجر اليوم؟» → `POST /api/ai/chat 200` · «أي منتج هو الأكثر ربحاً؟» → `POST /api/ai/chat 200` · «أي مودريتور أداؤه الأفضل؟» → `POST /api/ai/chat 200` · «أي منتج نسبة رفضه الأعلى؟» → `POST /api/ai/chat 200` · «هل أزيد إنتاج هذا المنتج؟» → `POST /api/ai/chat 200`
- Press pass at 390 px: 9 buttons pressed → 1 dialogs · 0 navigations · 6 not reached by the click
  - Wrote on one press at 390 px: «أعد توليد الملخّص» → `POST /api/ai/daily-summary 200`

### Group «واجهة المتجر»

#### المتجر — `/store`
- Shown to: `storefront.view` or `storefront.manage` or `geo.manage` · file `src/app/(system)/(shell)/store/page.tsx` · deep map: `map/storefront.md`
- Buttons (11): «اشرح لي هذه الشاشة» · «أدِر «متجر سوريا التجريبي»» · «متجر متجر سوريا التجريبي مفتوح» · «اعرضها كلها بضغطة» · «أدِر هالمتجر» · «انسخ الرابط» · «الصفحة الرئيسية» · «القالب والألوان» · «افتح المساعد الذكي» · «أدِر «المبارك ستور — Al Mubarak Store»» · «متجر المبارك ستور — Al Mubarak Store مغلق»
- Fields (2): سطر تعريفي [text] · نبذة عن المتجر [text area]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/context 200` · `GET /api/growth/stores 200`
- API doors called by its components (35): `POST /api/ai/landing-copy` · `GET /api/auth/me` · `GET/POST /api/context` · `GET /api/dev-fonts/[file]` · `PATCH/DELETE /api/geo/stores/[id] [geo.manage]` · `GET/PATCH /api/growth/storefronts [geo.manage, reports.view]` · `GET /api/growth/stores [geo.manage, reports.view, storefront.view]` · `GET /api/landing-pages/[id]/after-order [landing_pages.view, offers.view, offers.manage]` · `PUT/POST/PATCH /api/landing-pages/[id]/content [landing_pages.edit, landing_pages.publish]` · `GET/POST /api/landing-pages/[id]/recommendations [landing_pages.view, landing_pages.edit]` · `PATCH/DELETE /api/offers/[id] [offers.manage]` · `GET/POST/PATCH /api/offers [offers.view, offers.manage]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `OPTIONS/POST /api/public/landing-pages/[slug]/orders` · `GET /api/public/media/[...parts]` · `OPTIONS/POST /api/public/orders/[orderNumber]/post-order-offer` · `PATCH /api/reviews/[id] [storefront.manage]` · `PUT /api/reviews/mode [storefront.manage]` · `GET /api/reviews [storefront.view]` · `POST /api/store/design/image [storefront.manage]` · `GET/PUT/POST /api/store/design [storefront.view, storefront.manage, storefront.publish]` · `GET/PUT/POST /api/store/domain [storefront.view, storefront.domain]` · `GET/PUT /api/store/language [storefront.view, storefront.manage]` · `GET/PUT /api/store/menus [storefront.view, storefront.manage]` · `PATCH/DELETE /api/store/pages/[id] [storefront.manage]` · `GET/POST /api/store/pages [storefront.view, storefront.manage]` · `GET /api/store/photos [storefront.view]` · `POST /api/store/preview [storefront.view]` · `PATCH/DELETE /api/store/redirects/[id] [storefront.manage]` · `GET/POST /api/store/redirects [storefront.view, storefront.manage]` · `GET/PUT /api/store/search [storefront.view, storefront.manage]` · `GET/POST /api/store/templates [storefront.view, storefront.manage]` · `GET/PATCH/POST/PUT /api/store/theme [storefront.view, storefront.manage, storefront.publish]` · `DELETE/PATCH /api/stores/fonts/[id] [landing_pages.edit]` · `GET/POST /api/stores/fonts [landing_pages.edit]`
- Press pass at 1280 px (as super admin): 18 buttons pressed → 1 dialogs · 2 navigations
  - Dialogs opened: «متجر متجر سوريا التجريبي مفتوح» → dialog «(no title)» — buttons: «إلغاء» «أغلقه»
  - Navigations: «اعرضها كلها بضغطة» → `/store/landing-pages` · «انشر صفحة أول» → `/store/landing-pages`
  - **Wrote on one press, no question first**: «متجر متجر الشركة الثانية (تجريبي)…» → `PATCH /api/geo/stores/:id 200`
- Press pass at 390 px (as super admin): 18 buttons pressed → 2 dialogs · 2 navigations

#### صفحات الهبوط — `/store/landing-pages`
- Shown to: `landing_pages.view` · file `src/app/(system)/(shell)/store/landing-pages/page.tsx` · deep map: `map/storefront.md`
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200`
- API doors called by its components (14): `POST /api/ai/landing-build` · `POST /api/ai/landing-copy` · `POST /api/ai/landing-match` · `GET /api/auth/me` · `GET /api/dev-fonts/[file]` · `PUT/POST/PATCH /api/landing-pages/[id]/content [landing_pages.edit, landing_pages.publish]` · `POST /api/landing-pages/[id]/duplicate [landing_pages.create]` · `POST /api/landing-pages/[id]/preview-token [landing_pages.view]` · `GET/PATCH/DELETE /api/landing-pages/[id] [landing_pages.view, landing_pages.publish, landing_pages.edit, landing_pages.delete]` · `GET/POST /api/landing-pages [landing_pages.view, landing_pages.create]` · `POST /api/landing-pages/show-all [landing_pages.edit]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/products [products.view, products.create]` · `GET/PUT/POST /api/store/design [storefront.view, storefront.manage, storefront.publish]`
- Seen in the walk: the seeded company-admin template lacks the key (landing_pages.view); opened as super admin
- Press pass at 1280 px (as super admin): 3 buttons pressed → 1 dialogs · 1 navigations
  - Dialogs opened: «إنشاء صفحة هبوط» → dialog «إنشاء صفحة هبوط» — buttons: «1 المنتج» «2 الطريقة» (shut) «— اختر منتجًا —» «ابدأ صفحة فاضية بدون …» «إلغاء» «التالي» (shut)
  - Navigations: «مكتبة القوالب» → `/store/landing-pages/library`
- Press pass at 390 px (as super admin): 3 buttons pressed → 1 dialogs · 1 navigations

### Group «الإدارة»

#### الإعدادات — `/settings`
- Shown to: `geo.view` or `settings.view` or `commission.view` or `whatsapp.manage` or `telegram.connect` or `apps.view` · file `src/app/(system)/(shell)/settings/page.tsx` · deep map: `map/admin.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/notifications 200`
- API doors called by its components (2): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الإعدادات»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

#### البلدان والمتاجر — `/settings/geo`
- Shown to: `geo.view` · file `src/app/(system)/(shell)/settings/geo/page.tsx` · deep map: `map/admin.md`
- Buttons (12): «اشرح لي هذه الشاشة» · «إخفاء الشرح» · «بلد جديد» · «الإعدادات» · «الهوية والواجهة» · «إيقاف مؤقت» · «متجر في الأردن» · «تغيير الاسم» · «الأمناء» · «إضافة» (shut) · «متجر في سوريا» · «افتح المساعد الذكي»
- Fields (6): السعر المُعلن يشمل التوصيل [checkbox] · بادئة رقم الطلب [text] · منصّة تجريب [checkbox] · المخزن شغّال [checkbox] · مخزن جديد بـالأردن [text] · مخزن جديد بـسوريا [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/geo/countries 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/geo/stores/usage 200` · `GET /api/geo/warehouses?countryId=:id 200`
- API doors called by its components (18): `GET /api/auth/me` · `GET/POST /api/context` · `DELETE /api/geo/countries/[id]/regions/[regionId] [geo.manage]` · `GET/POST /api/geo/countries/[id]/regions [geo.view, geo.manage]` · `PATCH /api/geo/countries/[id] [geo.manage]` · `GET/POST /api/geo/countries [geo.view, geo.manage]` · `PATCH/DELETE /api/geo/stores/[id] [geo.manage]` · `GET/PUT /api/geo/stores/[id]/waybill/layout [geo.view, geo.manage]` · `POST/DELETE /api/geo/stores/[id]/waybill/logo [geo.manage]` · `POST /api/geo/stores/[id]/waybill/preview [geo.view]` · `GET/PUT /api/geo/stores/[id]/waybill [geo.view, geo.manage]` · `GET/POST /api/geo/stores [geo.view, geo.manage]` · `GET /api/geo/stores/usage [geo.manage]` · `GET/PUT /api/geo/warehouses/[id]/keepers [geo.manage]` · `PATCH /api/geo/warehouses/[id] [geo.manage]` · `GET/POST /api/geo/warehouses [geo.view, geo.manage]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET /api/whatsapp/connection [whatsapp.view]`
- Press pass at 1280 px: 9 buttons pressed · 1 shut (disabled) · 4 repeated row buttons represented by the first row → 2 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «البلدان والمتاجر»; «تغيير الاسم» → dialog «(no title)» — fields: اسم المخزن * — buttons: «إلغاء» «احفظ الاسم»
  - **Wrote on one press, no question first**: «الهوية والواجهة» → `POST /api/geo/stores/:id/waybill/preview 200` · «إيقاف مؤقت» → `PATCH /api/geo/stores/:id 200`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 10 buttons pressed · 1 shut (disabled) · 4 repeated row buttons represented by the first row → 2 dialogs · 0 navigations · 2 not reached by the click
  - Wrote on one press at 390 px: «تفعيل» → `PATCH /api/geo/stores/:id 200` · «إيقاف مؤقت» → `PATCH /api/geo/stores/:id 200`

#### شركات الشحن وأجورها — `/settings/couriers`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/couriers/page.tsx` · deep map: `map/admin.md`
- Buttons (12): «اشرح لي هذه الشاشة» · «شركة شحن أو مندوب» · «أسنِدها لهذا المتجر» · «أجور مندوب دمشق التجريبي — 8 من 8 محافظة» · «واتساب» · «عدّل» · «احذف» · «أجور شركة الشحن التجريبية — سوريا — 8 من 8 مح…» · «الحساب والتكامل» · «افتح المساعد الذكي» · «أجور مندوب عمّان التجريبي — 12 من 12 محافظة» · «أجور شركة الشحن التجريبية — الأردن — 12 من 12…»
- Fields (1): نشطة [checkbox]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/delivery-providers 200`
- API doors called by its components (14): `GET /api/auth/me` · `GET /api/confirmation/mine [confirmation.work, whatsapp.send]` · `GET/PUT/DELETE /api/delivery-providers/[id]/credentials [settings.view, settings.manage]` · `POST /api/delivery-providers/[id]/credentials/test [settings.manage]` · `PATCH/DELETE /api/delivery-providers/[id] [settings.edit]` · `GET/POST /api/delivery-providers [settings.edit]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]` · `GET /api/settings/delivery-fees/places [settings.view]` · `GET/PUT /api/settings/delivery-fees [settings.view, settings.delivery_fees]` · `GET/PUT /api/settings/messages [settings.messages]` · `POST /api/whatsapp/conversations/for-order [whatsapp.view]` · `POST /api/whatsapp/conversations/start [whatsapp.send]` · `GET /api/whatsapp/here [whatsapp.view]`
- Press pass at 1280 px: 8 buttons pressed · 5 repeated row buttons represented by the first row → 2 dialogs · 0 navigations · 4 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «شركات الشحن وأجورها»; «8 من 8 محافظة» → dialog «مندوب دمشق التجريبي» — fields: أجرة اللاذقية · حد التأخير في اللاذقية · أجرة إرجاع اللاذقية · رمز اللاذقية عند الشركة · أجرة حلب · حد التأخير في حلب · أجرة إرجاع حلب · رمز حلب عند الشركة · +32 — buttons: «تحديث» «تحديث» «تحديث» «تحديث» «تحديث» «تحديث» «تحديث» +9
  - **Wrote on one press, no question first**: «أسنِدها لهذا المتجر» → `PATCH /api/delivery-providers/:id 200`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «واتساب» · «عدّل» · «احذف» · «افتح المساعد الذكي»
- Press pass at 390 px: 7 buttons pressed · 10 repeated row buttons represented by the first row → 2 dialogs · 0 navigations · 2 not reached by the click

#### محرر القواعد — `/confirmation/rules`
- Shown to: `confirmation.rules_view` · file `src/app/(system)/(shell)/confirmation/rules/page.tsx` · deep map: `map/rules.md`
- Buttons (18): «اشرح لي هذه الشاشة» · «شغّل الشاشة الجديدة» · «(icon only)» · «امسح التاريخ» · «(icon only)» (shut) · «طلّع الخطوة 1 لفوق» (shut) · «نزّل الخطوة 1 لتحت» · «شيل الخطوة 1» · «طلّع الخطوة 2 لفوق» · «نزّل الخطوة 2 لتحت» · «شيل الخطوة 2» · «طلّع الخطوة 3 لفوق» · «نزّل الخطوة 3 لتحت» · «شيل الخطوة 3» · «طلّع الخطوة 4 لفوق» · «نزّل الخطوة 4 لتحت» (shut) · «شيل الخطوة 4» · «افتح المساعد الذكي»
- Fields (10): (no label) [list] · (no label) [checkbox] · (no label) [number] · (no label) [time] · وضع الصبح (طلبات الليل أول) — من [number] · وضع الصبح (طلبات الليل أول) — لحد [number] · وضع الذروة (الجديد أول) — من [number] · وضع الذروة (الجديد أول) — لحد [number] · (no label) [text] · (no label) [text area]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/confirmation/distribution/mode 200` · `GET /api/settings/confirmation-center/agent-flow 200` · `GET /api/settings/confirmation-rule 200` · `GET /api/settings/call-proof 200` · `GET /api/confirmation/rules 200` · `GET /api/settings/confirmation-rule/editors 200` · `GET /api/confirmation/rules/people 200` · `GET /api/confirmation/rules/fired 200` · `GET /api/settings/call-before-decision 200` · `GET /api/settings/game-numbers 200` · `GET /api/settings/intake-filter 200` · `GET /api/settings/queue-modes 200` · `GET /api/settings/queue-priority 200` · `GET /api/settings/leads-v2 200` · `GET /api/settings/winback-v2 200` · `GET /api/settings/wrong-number-sources 200` · `GET /api/settings/confirmation-center/rules-engine/switch 200` · `GET /api/settings/store-confirm 200` · `GET /api/confirmation/job-roles 200` · `GET /api/settings/confirmation-center 200` · `GET /api/confirmation/winback/offers 200`
- API doors called by its components (39): `GET /api/auth/me` · `GET/PUT /api/confirmation/distribution/mode [confirmation.mode_switch, confirmation.rules_view, confirmation.supervise, team.monitor]` · `PATCH /api/confirmation/job-roles/[id] [users.view]` · `GET/POST /api/confirmation/job-roles [users.view, confirmation.rules_edit]` · `GET /api/confirmation/rules/check [confirmation.pull, users.view]` · `GET /api/confirmation/rules/fired [team.monitor]` · `GET /api/confirmation/rules/people [users.view]` · `POST /api/confirmation/rules/preview [users.view]` · `GET/POST /api/confirmation/rules [confirmation.rules_edit, users.view]` · `GET /api/confirmation/rules-editor/library [users.view]` · `GET /api/confirmation/rules-editor/options` · `GET/POST /api/confirmation/winback/offers [settings.view, settings.manage]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/settings/call-before-decision` · `GET/PUT /api/settings/call-proof` · `GET/PUT /api/settings/confirmation-center/agent-flow [confirmation.mode_switch]` · `GET/PUT/POST /api/settings/confirmation-center [confirmation.mode_switch, users.view, confirmation.rules_edit]` · `POST /api/settings/confirmation-center/rules-engine/ai-suggest [users.view]` · `GET /api/settings/confirmation-center/rules-engine/analysis/compare` · `GET /api/settings/confirmation-center/rules-engine/analysis/heatmap` · `GET /api/settings/confirmation-center/rules-engine/check` · `GET/POST /api/settings/confirmation-center/rules-engine/day-table` · `GET/POST /api/settings/confirmation-center/rules-engine/defaults [confirmation.rules_edit, users.view]` · `POST /api/settings/confirmation-center/rules-engine/dry-run` · `GET/POST /api/settings/confirmation-center/rules-engine/experiments` · `GET /api/settings/confirmation-center/rules-engine/performance` · `GET/PUT/POST /api/settings/confirmation-center/rules-engine [users.view, confirmation.rules_edit]` · `GET/PUT /api/settings/confirmation-center/rules-engine/switch [confirmation.mode_switch]` · `GET /api/settings/confirmation-center/rules-engine/world` · `GET /api/settings/confirmation-rule/editors [confirmation.rules_edit, users.view]` · `GET/PUT/POST /api/settings/confirmation-rule` · `GET/PUT /api/settings/game-numbers` · `GET/PUT /api/settings/intake-filter` · `GET/PUT /api/settings/leads-v2` · `GET/PUT /api/settings/queue-modes` · `GET/PUT /api/settings/queue-priority` · `GET/PUT /api/settings/store-confirm [settings.view, settings.manage]` · `GET/PUT /api/settings/winback-v2` · `GET/PUT /api/settings/wrong-number-sources [settings.view, settings.manage]`
- Press pass at 1280 px: 3 buttons pressed → 2 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «محرر القواعد»; «شغّل الشاشة الجديدة» → dialog «(no title)» — buttons: «إلغاء» «شغّلها»
- Press pass at 390 px: 3 buttons pressed → 2 dialogs · 0 navigations

#### قنوات الطلبات — `/settings/channels`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/channels/page.tsx` · deep map: `map/admin.md`
- Buttons (3): «اشرح لي هذه الشاشة» · «قناة جديدة» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/settings/channels 200`
- API doors called by its components (4): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `PATCH/DELETE /api/settings/channels/[id] [settings.edit]` · `GET/POST /api/settings/channels [orders.create, orders.view, settings.view, settings.edit]`
- Press pass at 1280 px: 3 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «قنوات الطلبات»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 3 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click

#### بكسل الإعلانات — `/settings/tracking`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/tracking/page.tsx` · deep map: `map/admin.md`
- Tabs (4): «f Meta» · «TikTok» · «Snapchat» · «G Google»
- Buttons (16): «اشرح لي هذه الشاشة» · «f Meta» · «TikTok» · «Snapchat» · «G Google» · «أضف» (shut) · «كيف أُشغّلها؟» · «ميتا» · «تيك توك» · «سناب شات» · «ربط تلقائي» · «إدخال يدوي بالكامل» · «إظهار كلمة المرور» · «اربط الحساب» (shut) · «من أين أحصل على بيانات ميتا؟» · «افتح المساعد الذكي»
- Fields (8): رقم بكسل Meta [text] · أين يعمل [list] · على أي متجر يعمل [list] · act_1234567890 [text] · EAAG... [password] · رقم بكسل TikTok [text] · رقم بكسل Snapchat [text] · رقم بكسل Google [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/settings/tracking-pixels 200` · `GET /api/settings/pages-link 403` · `GET /api/settings/conversions 200` · `GET /api/settings/ad-accounts 200`
- API doors called by its components (12): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/DELETE/PATCH /api/settings/ad-accounts/[id] [settings.view, settings.manage]` · `POST /api/settings/ad-accounts/manual [settings.manage]` · `GET /api/settings/ad-accounts/oauth/[platform]/start [settings.manage]` · `GET/POST /api/settings/ad-accounts [settings.view, settings.manage]` · `PATCH/DELETE /api/settings/conversions/[id] [settings.tracking]` · `GET/POST /api/settings/conversions [settings.view, settings.tracking]` · `GET/PUT /api/settings/pages-link [apps.manage]` · `PUT /api/settings/tracking-pixels/[id]/capi [settings.tracking]` · `PATCH/DELETE /api/settings/tracking-pixels/[id] [settings.tracking]` · `GET/POST /api/settings/tracking-pixels [settings.view, settings.tracking]`
- Seen in the walk: refused calls: GET /api/settings/pages-link → 403
- Press pass at 1280 px: 14 buttons pressed · 2 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «بكسل الإعلانات»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «إظهار كلمة المرور»
- Press pass at 390 px: 14 buttons pressed · 2 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click

#### الربط — `/settings/links`
- Shown to: `whatsapp.manage` or `telegram.connect` · file `src/app/(system)/(shell)/settings/links/page.tsx` · deep map: `map/admin.md`
- Buttons (13): «اشرح لي هذه الشاشة» · «اختبار الاتصال» · «إعادة الاتصال» · «احفظ» · «من واتساب الموظفة» · «من رقم الشركة» · «أضف معلومات منتج» · «إظهار كلمة المرور» · «اختبر الاتصال» · «جرّبه» (shut) · «حفظ» (shut) · «جرّب» · «افتح المساعد الذكي»
- Fields (17): الأردن +962 [checkbox] · سوريا +963 [checkbox] · اسم القالب بميتا [text] · لغة القالب [text] · شو بينكتب بفراغات القالب [list] · البوت شغّال [checkbox] · اسم البوت [text] · الحرف على صورته [text] · الشخصية ومعلومات المتجر [text area] · عنوان الخادم (متوافق مع OpenAI) [text] · اسم الموديل (اختياري) [text] · مفتاح الموديل [password] · رمز الوصول (واتساب) [password] · معرّف حساب واتساب للأعمال [password] · معرّف رقم الهاتف [password] · رمز التحقق للويبهوك [password] · App Secret من Meta [password]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/whatsapp/connection 200` · `GET /api/settings/integrations 200` · `GET /api/settings/whatsapp-countries 200` · `GET /api/settings/whatsapp-after-no-answer 200` · `GET /api/whatsapp/bot 200`
- API doors called by its components (15): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT/DELETE /api/settings/integrations [whatsapp.manage]` · `POST /api/settings/integrations/test [telegram.connect, whatsapp.manage]` · `GET/PUT /api/settings/whatsapp-after-no-answer [whatsapp.manage, settings.view, settings.manage]` · `GET/PUT /api/settings/whatsapp-countries [whatsapp.manage, settings.view, settings.manage]` · `PATCH/DELETE /api/telegram/sources/[id] [telegram.connect]` · `POST /api/telegram/sources/[id]/test [telegram.connect]` · `GET/POST /api/telegram/sources [telegram.view, telegram.connect]` · `GET /api/telegram/status [telegram.view]` · `POST /api/telegram/webhook/setup [telegram.connect]` · `GET/PUT /api/whatsapp/bot [whatsapp.view, whatsapp.manage]` · `POST /api/whatsapp/bot/sandbox [whatsapp.manage]` · `POST /api/whatsapp/bot/test [whatsapp.manage]` · `GET /api/whatsapp/connection [whatsapp.view]`
- Press pass at 1280 px: 11 buttons pressed · 2 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الربط»
  - **Wrote on one press, no question first**: «احفظ» → `PUT /api/settings/whatsapp-countries 200` · «اختبر الاتصال» → `POST /api/whatsapp/bot/test 200` · «جرّب» → `POST /api/settings/integrations/test 200`
  - Refused on press (4xx): «اختبار الاتصال» → `POST /api/whatsapp/connection/test 400` · «إعادة الاتصال» → `POST /api/whatsapp/connection/reconnect 400`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «إظهار كلمة المرور»
- Press pass at 390 px: 11 buttons pressed · 2 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Wrote on one press at 390 px: «احفظ» → `PUT /api/settings/whatsapp-countries 200` · «اختبر الاتصال» → `POST /api/whatsapp/bot/test 200` · «جرّب» → `POST /api/settings/integrations/test 200`
  - Refused on press (4xx): «اختبار الاتصال» → `POST /api/whatsapp/connection/test 400` · «إعادة الاتصال» → `POST /api/whatsapp/connection/reconnect 400`

#### الذكاء الاصطناعي والنصوص — `/settings/ai`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/ai/page.tsx` · deep map: `map/admin.md`
- Buttons (8): «اشرح لي هذه الشاشة» · «المزوّد والمفتاح» · «المساعدون» · «النصوص والقوالب» · «اختبار الاتصال» (shut) · «احفظ السقف» · «احفظ الإعدادات والنصوص» · «افتح المساعد الذكي»
- Fields (3): المزوّد [list] · السقف اليومي (رمز) [text] · السقف الشهري (رمز) [text]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/settings/ai 200` · `GET /api/settings/ai/system 403` · `GET /api/settings/messages?sample=1 200`
- API doors called by its components (6): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT/PATCH /api/settings/ai [settings.view, settings.manage]` · `GET/PUT /api/settings/ai/system [settings.view, settings.manage]` · `POST /api/settings/ai/test [settings.manage]` · `GET/PUT /api/settings/messages [settings.messages]`
- Seen in the walk: refused calls: GET /api/settings/ai/system → 403
- Press pass at 1280 px: 7 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الذكاء الاصطناعي والنصوص»
  - **Wrote on one press, no question first**: «احفظ الإعدادات والنصوص» → `PUT /api/settings/ai 200`
  - Refused on press (4xx): «احفظ الإعدادات والنصوص» → `GET /api/settings/ai/system 403`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «احفظ السقف»
- Press pass at 390 px: 7 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Wrote on one press at 390 px: «احفظ الإعدادات والنصوص» → `PUT /api/settings/ai 200`
  - Refused on press (4xx): «احفظ الإعدادات والنصوص» → `GET /api/settings/ai/system 403`

#### متجر التطبيقات — `/apps/store`
- Shown to: `apps.view` · file `src/app/(system)/(shell)/apps/store/page.tsx` · deep map: `map/admin.md`
- Buttons (5): «اشرح لي هذه الشاشة» · «سجّل تطبيقاً» · «تثبيت» · «تثبيت» (shut) · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/apps 200`
- API doors called by its components (4): `POST /api/apps/installs [apps.manage]` · `GET/POST /api/apps [apps.view, apps.manage]` · `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 4 buttons pressed → 2 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «متجر التطبيقات»; «سجّل تطبيقاً» → dialog «تسجيل تطبيق» — fields: اسم التطبيق * · الرمز * · المطوّر · عنوان الويبهوك * · وصف · طلب جديد order.created · تأكيد طلب order.confirmed · شحن طلب order.shipped · +5 — buttons: «إلغاء» «سجّل»
  - Refused on press (4xx): «تثبيت» → `POST /api/apps/installs 403`
- Press pass at 390 px: 4 buttons pressed → 2 dialogs · 0 navigations · 1 not reached by the click
  - Refused on press (4xx): «تثبيت» → `POST /api/apps/installs 403`

#### التطبيقات المثبتة — `/apps/installed`
- Shown to: `apps.view` · file `src/app/(system)/(shell)/apps/installed/page.tsx` · deep map: `map/admin.md`
- Buttons (5): «اشرح لي هذه الشاشة» · «الكل» · «فشل 0» · «بالانتظار 0» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/apps 200` · `GET /api/apps/deliveries 200`
- API doors called by its components (4): `GET/POST /api/apps [apps.view, apps.manage]` · `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST/DELETE /api/settings/system-tokens [apps.tokens]`
- Press pass at 1280 px: 5 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «التطبيقات المثبتة»
- Press pass at 390 px: 5 buttons pressed → 1 dialogs · 0 navigations

#### إعدادات النظام — `/settings/system`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/system/page.tsx` · deep map: `map/admin.md`
- Buttons (4): «اشرح لي هذه الشاشة» · «احفظ» (shut) · «احفظ» · «افتح المساعد الذكي»
- Fields (2): اسم الشركة [text] · مهلة الإضافة من لحظة الطلب دقيقة بعدها … [number]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/settings 200` · `GET /api/settings/post-order-offer 200`
- API doors called by its components (4): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/settings/post-order-offer [settings.view, offers.rules]` · `GET/PATCH /api/settings [settings.view, settings.edit]`
- Press pass at 1280 px: 2 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «إعدادات النظام»
- Press pass at 390 px: 2 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations

#### رموز الأصالة — `/settings/authenticity`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/authenticity/page.tsx` · deep map: `map/admin.md`
- Buttons (8): «اشرح لي هذه الشاشة» · «نسخ الرابط» · «إضافة» (shut) · «طباعة كل الرموز» · «QR» · «نسخ رابط QR» · «حذف» · «افتح المساعد الذكي»
- Fields (3): رمز جديد [text] · ملاحظة [text] · المنتج [list]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/settings/authenticity-codes 200`
- API doors called by its components (4): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET /api/settings/authenticity-codes/qr [settings.view]` · `GET/POST/DELETE /api/settings/authenticity-codes [settings.view, settings.edit]`
- Press pass at 1280 px: 7 buttons pressed · 1 shut (disabled) → 3 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «رموز الأصالة»; «QR» → dialog «QR للقطعة» — buttons: «نزّل PNG» «نزّل SVG» «طباعة»; «حذف» → dialog «(no title)» — buttons: «إلغاء» «احذف»
- Press pass at 390 px: 7 buttons pressed · 1 shut (disabled) → 3 dialogs · 0 navigations

#### باركود المنتجات — `/settings/product-barcodes`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/settings/product-barcodes/page.tsx` · deep map: `map/admin.md`
- Buttons (4): «اشرح لي هذه الشاشة» · «صمّم الصفحة» · «نسخ الرابط» · «افتح المساعد الذكي»
- Fields (1): بحث عن منتج [text]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/settings/product-verify-pages 200`
- API doors called by its components (7): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `OPTIONS/POST /api/public/verify-product/[publicId]` · `GET/POST/DELETE /api/settings/authenticity-codes [settings.view, settings.edit]` · `POST /api/settings/product-verify-pages/image [settings.edit]` · `GET /api/settings/product-verify-pages/qr [settings.view]` · `GET/POST/PATCH/DELETE /api/settings/product-verify-pages [settings.view, settings.edit]`
- Press pass at 1280 px: 4 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «باركود المنتجات»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «نسخ الرابط»
- Press pass at 390 px: 4 buttons pressed → 1 dialogs · 0 navigations · 1 not reached by the click

#### المهام المجدولة — `/admin/jobs`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/admin/jobs/page.tsx` · deep map: `map/admin.md`
- Buttons (4): «اشرح لي هذه الشاشة» · «شغّلها كلَّها بالترتيب» · «شغّلها الآن» · «افتح المساعد الذكي»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/admin/jobs 200`
- API doors called by its components (3): `GET/POST /api/admin/jobs [settings.view, settings.jobs]` · `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 4 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المهام المجدولة»
  - **Wrote on one press, no question first**: «شغّلها الآن» → `POST /api/admin/jobs 200`
- Press pass at 390 px: 4 buttons pressed → 1 dialogs · 0 navigations
  - Wrote on one press at 390 px: «شغّلها كلَّها بالترتيب» → `POST /api/admin/jobs 200` · «شغّلها الآن» → `POST /api/admin/jobs 200`

#### قواعد الموظفين — `/admin/staff-rules`
- Shown to: `settings.view` · file `src/app/(system)/(shell)/admin/staff-rules/page.tsx` · deep map: `map/admin.md`
- Buttons (4): «اشرح لي هذه الشاشة» · «احفظ العتبات» · «أضف قاعدة» (shut) · «افتح المساعد الذكي»
- Fields (10): عتبة نسبة التسليم المقبولة ٪ دونها يُعل… [number] · عتبة نسبة الإشكالات ٪ فوقها يُعلَّم الس… [number] · الحد الأدنى للعيّنة تحته لا يُحتسب سكور… [number] · فترة القياس أسبوع شهر الأسبوع يبدأ السب… [list] · النوع التأخير الغياب المغادرة المبكرة ط… [list] · الدور كل الأدوار حساب معلق موديريتور مو… [list] · لكل دقيقة [number] · العملة [text] · سماح (دقيقة) [number] · سقف الفترة [number]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/settings/penalty-rules 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/settings/performance 200`
- API doors called by its components (4): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST/PATCH /api/settings/penalty-rules [settings.view, penalties.rules]` · `GET/PUT /api/settings/performance [settings.view, team.settings]`
- Press pass at 1280 px: 3 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «قواعد الموظفين»
  - **Wrote on one press, no question first**: «احفظ العتبات» → `PUT /api/settings/performance 200`
- Press pass at 390 px: 3 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations
  - Wrote on one press at 390 px: «احفظ العتبات» → `PUT /api/settings/performance 200`

#### الموظفين — `/admin/users`
- Shown to: `users.view` · file `src/app/(system)/(shell)/admin/users/page.tsx` · deep map: `map/admin.md`
- Buttons (8): «اشرح لي هذه الشاشة» · «موظف جديد» · «تحديث القائمة» · «إدارة» · «صفحة الموظف» · «الصفحة السابقة» (shut) · «الصفحة التالية» · «افتح المساعد الذكي»
- Fields (3): بحث بالاسم أو البريد الإلكتروني... [text] · (no label) [list] · (no label) [date]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/users?page=1&q=&role=all&status=all&from=&to= 200` · `GET /api/users/grades?ids=:id,:id,:id,:id,75b64742-7f85-4fd2-be37-02910f 200`
- API doors called by its components (11): `GET /api/auth/me` · `GET/POST /api/geo/countries [geo.view, geo.manage]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET /api/performance/card [team.monitor, payroll.view]` · `GET /api/performance/team [team.monitor]` · `GET/POST/DELETE /api/preview` · `GET/POST /api/roles [roles.view, roles.create]` · `GET /api/users/[id]/profile [users.view, payroll.view]` · `PATCH /api/users/[id] [users.edit, users.delete, users.security, payroll.pay, users.shift]` · `GET /api/users/grades [users.view, team.monitor]` · `POST/GET /api/users [users.create, geo.manage, users.view]`
- Press pass at 1280 px: 7 buttons pressed · 1 shut (disabled) · 48 repeated row buttons represented by the first row → 3 dialogs · 1 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الموظفين»; «موظف جديد» → dialog «موظف جديد» — fields: الاسم · البريد الإلكتروني · كلمة المرور · الهاتف (اختياري) · الدور · الأردن JO · سوريا SY — buttons: «إظهار كلمة المرور» «إلغاء» «إنشاء الحساب» (shut); «إدارة» → dialog «إدارة حساب: ضاغط الأزرار ٤» — buttons: «إيقاف مؤقت» «تعطيل» «إنهاء كل الجلسات»
  - Navigations: «صفحة الموظف» → `/admin/users/<id>`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 7 buttons pressed · 1 shut (disabled) · 48 repeated row buttons represented by the first row → 3 dialogs · 1 navigations · 1 not reached by the click

#### الصلاحيات — `/admin/permissions`
- Shown to: `roles.view` · file `src/app/(system)/(shell)/admin/permissions/page.tsx` · deep map: `map/admin.md`
- Buttons (5): «اشرح لي هذه الشاشة» · «دور جديد» · «تعديل» · «نسخ» · «افتح المساعد الذكي»
- Fields (2): بحث عن دور… [text] · الدور [list]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/nav/arrangement 200` · `GET /api/roles 200`
- API doors called by its components (12): `GET /api/auth/me` · `GET/POST/PATCH/DELETE /api/categories [categories.view, categories.manage, roles.edit, users.edit]` · `GET/POST /api/moderators [users.view, commission.view]` · `GET/PUT/DELETE/POST /api/nav/arrangement [roles.edit]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/products [products.view, products.create]` · `GET /api/roles/[id]/default [roles.view]` · `POST /api/roles/[id]/duplicate [roles.create]` · `GET/PATCH/DELETE /api/roles/[id] [roles.view, roles.edit, roles.edit_system, roles.delete]` · `PUT /api/roles/[id]/theme [roles.edit]` · `GET/POST /api/roles [roles.view, roles.create]` · `POST/GET /api/users [users.create, geo.manage, users.view]`
- Press pass at 1280 px: 5 buttons pressed → 4 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الصلاحيات»; «دور جديد» → dialog «دور جديد» — fields: اسم الدور · بحث في الصلاحيات… — buttons: «لوحة التحكم» «الطلبات» «العملاء» «المنتجات» «العروض» «المخزون» «الإنتاج» +23; «تعديل» → dialog «تعديل الدور: COMPANY_ADMIN» — fields: اسم الدور · بحث في الصلاحيات… — buttons: «» «لوحة التحكم1» «الطلبات22» «العملاء3» «المنتجات6» «العروض3» «المخزون2» +24; «نسخ» → dialog «نسخ الدور» — fields: اسم الدور الجديد — buttons: «إلغاء» «نسخ»
- Press pass at 390 px: 5 buttons pressed → 4 dialogs · 0 navigations

#### طلبات التعديل — `/control/change-requests`
- Shown to: `control.change_requests` · file `src/app/(system)/(shell)/control/change-requests/page.tsx` · deep map: `map/orders.md`
- Buttons (8): «اشرح لي هذه الشاشة» · «بانتظار القرار1» · «بانتظار التطبيق1» · «نسخ رقم الطلب SY1-2026-0056» · «مراجعة واتخاذ القرار» · «افتح المساعد الذكي» · «بانتظار القرار0» · «بانتظار التطبيق0»
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/control/change-requests?status=PENDING 200` · `GET /api/control/change-requests?status=AWAITING_APPLY 200`
- API doors called by its components (9): `GET /api/auth/me` · `GET /api/control/change-requests/[id]/preview [control.change_requests_view]` · `PATCH/DELETE /api/control/change-requests/[id]` · `GET /api/control/change-requests [control.change_requests_view, orders.change_price]` · `POST /api/ops/shipments/hold [control.change_requests, ops.ship]` · `POST /api/ops/shipments/stand-down [control.change_requests, ops.ship]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `POST /api/orders/[id]/reorder [control.change_requests, orders.edit]` · `GET/PATCH /api/orders/[id] [orders.navigate, ops.edit_in_batch, ops.batches, orders.edit, orders.change_price, orders.unlock, orders.confirm, orders.change_status, orders.cancel, confirmation.supervise, orders.assign, orders.change_fee, customers.view]`
- Press pass at 1280 px: 6 buttons pressed → 2 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «طلبات التعديل»; «مراجعة واتخاذ القرار» → dialog «طلب تعديل · SY1-2026-0056» — fields: ردّك — مطلوب مع الرفض — buttons: «رفض» (shut) «موافقة»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «نسخ رقم الطلب SY1-2026-0056»
- Press pass at 390 px: 6 buttons pressed → 2 dialogs · 0 navigations · 1 not reached by the click

#### تنبيهات الخصم — `/control/discount-alerts`
- Shown to: `control.discount_alerts` · file `src/app/(system)/(shell)/control/discount-alerts/page.tsx` · deep map: `map/orders.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- Fields (2): المدة آخر 7 أيام آخر 30 يوماً آخر 90 يو… [list] · الخصومات الكبيرة فقط (فوق 15%) [checkbox]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/control/discount-alerts?days=30 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET /api/control/discount-alerts [control.discount_alerts]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «تنبيهات الخصم»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

#### خصومات الموظفين — `/control/penalties`
- Shown to: `penalties.view` · file `src/app/(system)/(shell)/control/penalties/page.tsx` · deep map: `map/orders.md`
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/POST /api/team/penalties [penalties.view, penalties.decide]`
- Seen in the walk: the seeded company-admin template lacks the key (penalties.view); opened as accountant
- Press pass at 1280 px (as accountant): 4 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «خصومات الموظفين»
- Press pass at 390 px (as accountant): 4 buttons pressed → 1 dialogs · 0 navigations

#### سجل التدقيق — `/control/audit`
- Shown to: `audit.view` · file `src/app/(system)/(shell)/control/audit/page.tsx` · deep map: `map/orders.md`
- Buttons (6): «اشرح لي هذه الشاشة» · «10 ديسمبر 2026» · «امسح التاريخ» · «الصفحة السابقة» (shut) · «الصفحة التالية» · «افتح المساعد الذكي»
- Fields (3): بحث بالإجراء (حذف، تأكيد…) أو نوع السجل… [text] · مَن [list] · على ماذا [list]
- API calls while loading: `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/audit/team-leader?day=2026-12-10 403` · `GET /api/audit-logs?from=2026-12-10&to=2026-12-10&page=1&limit=25 200`
- API doors called by its components (19): `GET /api/audit/team-leader` · `GET /api/audit-logs [audit.view, payroll.view, finance.partners]` · `GET /api/auth/me` · `POST /api/confirmation/desks/[agentId]/return-no-answer` · `GET/POST /api/confirmation/rules [confirmation.rules_edit, users.view]` · `GET/PUT /api/finance/exchange-rates [finance.partners]` · `POST /api/finance/partners/draws [finance.partners, finance.cashbox]` · `GET/PUT /api/finance/partners [finance.partners]` · `GET/POST/PATCH/PUT /api/finance/partners/withdrawals [finance.partners]` · `PATCH /api/geo/warehouses/[id] [geo.manage]` · `GET/PATCH /api/inventory/counts/[id] [inventory.view, inventory.count]` · `DELETE /api/inventory/pairs/[id] [inventory.transfer]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `GET/PUT /api/settings/call-before-decision` · `GET/PUT /api/settings/call-proof` · `GET/PUT/POST /api/settings/confirmation-center [confirmation.mode_switch, users.view, confirmation.rules_edit]` · `GET/PUT/POST /api/settings/confirmation-rule` · `GET/PUT /api/settings/no-answer-returns [settings.view, settings.manage]` · `GET/PUT /api/settings/per-line-settlement [settings.view, settings.manage]`
- Seen in the walk: refused calls: GET /api/audit/team-leader?day=2026-12-10 → 403
- Press pass at 1280 px: 5 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «سجل التدقيق»
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «الصفحة التالية»
- Press pass at 390 px: 5 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click

#### أعطال التطبيق — `/control/app-errors`
- Shown to: `audit.view` · file `src/app/(system)/(shell)/control/app-errors/page.tsx` · deep map: `map/orders.md`
- Buttons (2): «اشرح لي هذه الشاشة» · «افتح المساعد الذكي»
- Fields (1): النوع [list]
- API calls while loading: `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/client-errors 200`
- API doors called by its components (2): `GET /api/auth/me` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 2 buttons pressed → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «أعطال التطبيق»
- Press pass at 390 px: 2 buttons pressed → 1 dialogs · 0 navigations

#### القائمة السوداء — `/control/blacklist`
- Shown to: `control.blacklist` · file `src/app/(system)/(shell)/control/blacklist/page.tsx` · deep map: `map/orders.md`
- Buttons (3): «اشرح لي هذه الشاشة» · «حظر رقم» · «افتح المساعد الذكي»
- Fields (2): بحث [text] · أظهر المفكوكين [checkbox]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/control/blacklist 200`
- API doors called by its components (3): `GET /api/auth/me` · `GET/POST/PATCH /api/control/blacklist [control.blacklist, control.blacklist_manage]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]`
- Press pass at 1280 px: 3 buttons pressed → 2 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «القائمة السوداء»; «حظر رقم» → dialog «حظر رقم» — fields: رقم الهاتف يُطابَق بصيغته… · الاسم (اختياري) · السبب (إلزامي) — buttons: «إلغاء» «حظر»
- Press pass at 390 px: 3 buttons pressed → 2 dialogs · 0 navigations

#### الملف الشخصي — `/admin/profile`
- Shown to: `(no key)` · file `src/app/(system)/(shell)/admin/profile/page.tsx` · deep map: `map/admin.md`
- Buttons (152): «اشرح لي هذه الشاشة» · «غرفة العمليات ليل عميق وسماويّ برّاق — الافتر…» · «نهاري أبيض ونيليّ وبترولي — للمكاتب المضيئة و…» · «هادئ ورقيّ دافئ وتباين أقلّ — لمن يتعب من الأ…» · «سايبربنك نيونٌ على أسود — لليل، ولمن يشتغل وا…» · «إسلامي ملحمي كحليٌّ وذهب — زخرفةٌ على الباب، …» · «إسلامي هادي ورقٌ عاجيٌّ وأخضرُ عميق — نهاريّ،…» · «كواكب ومجرّات سماءٌ بلا قمر — بنفسجيٌّ وسماوي…» · «مغامرة بحريّة ورقُ خريطةٍ وحبرٌ بحريّ — نهاري…» · «مدينة التسعينات نيونُ مدينةٍ ليلاً — قرنفليٌّ…» · «ساحل النيون ساحلٌ بعد الغروب — نيونٌ سماويٌّ …» · «ليل سماويٌّ عميقٌ وذهبٌ دافئ، وصورٌ مرسومةٌ ع…» · «ملحمة فحمٌ وذهبٌ قديم — داكنٌ وهادئ، للشاشات …» · «فخامة نبيذيٌّ وذهبٌ ورديّ — نهاريٌّ فخم، وأقل…» · «نظيف صفحات فاتحة وبطاقات بيضاء وقائمة جانبية …» · «تلقائي يتبع الجهاز — داكنٌ ليلاً، فاتحٌ نهارا…» · «بلا» · «خفيفة» · «كاملة» · «احفظ» · «اسحب مجموعة اليوم لتغيير ترتيبها» · «اسحب لوحة التحكم لتغيير ترتيبه» · «اخفِ لوحة التحكم» · «اسحب مجموعة الطلبات لتغيير ترتيبها» · «اسحب الطلبات لتغيير ترتيبه» · «اخفِ الطلبات» · «اسحب زبائن ما كمّلوا لتغيير ترتيبه» · «اخفِ زبائن ما كمّلوا» · «اسحب العملاء لتغيير ترتيبه» · «اخفِ العملاء» · «اسحب طلبات تلجرام لتغيير ترتيبه» · «اخفِ طلبات تلجرام» · «اسحب صندوق الواتساب لتغيير ترتيبه» · «اخفِ صندوق الواتساب» · «اسحب رسائل اللاندينج لتغيير ترتيبه» · «اخفِ رسائل اللاندينج» · «اسحب مجموعة التأكيد لتغيير ترتيبها» · «اسحب الطلبات الجديدة لتغيير ترتيبه» · «اخفِ الطلبات الجديدة» · «اسحب التوزيع لتغيير ترتيبه» · «اخفِ التوزيع» · «اسحب المتابعة لتغيير ترتيبه» · «اخفِ المتابعة» · «اسحب مجموعة الشحن لتغيير ترتيبها» · «اسحب التجهيز لتغيير ترتيبه» · «اخفِ التجهيز» · «اسحب إنشاء شحنة لتغيير ترتيبه» · «اخفِ إنشاء شحنة» · «اسحب دفعات الشحن لتغيير ترتيبه» · «اخفِ دفعات الشحن» · «اسحب متابعة الشحن لتغيير ترتيبه» · «اخفِ متابعة الشحن» · «اسحب المرتجعات لتغيير ترتيبه» · «اخفِ المرتجعات» · «اسحب مجموعة المخزون والمنتجات لتغيير ترتيبها» · «اسحب المنتجات لتغيير ترتيبه» · «اخفِ المنتجات» · «اسحب أرصدة المخزون لتغيير ترتيبه» · «اخفِ أرصدة المخزون» · «اسحب تشغيلات الإنتاج لتغيير ترتيبه» · «اخفِ تشغيلات الإنتاج» · «اسحب حركات المخزون لتغيير ترتيبه» · «اخفِ حركات المخزون» · «اسحب نقل البضاعة لتغيير ترتيبه» · «اخفِ نقل البضاعة» · «اسحب إخراج بضاعة لتغيير ترتيبه» · «اخفِ إخراج بضاعة» · «اسحب الجرد لتغيير ترتيبه» · «اخفِ الجرد» · «اسحب مجموعة المال لتغيير ترتيبها» · … (+82)
- Fields (5): الاسم الكامل [text] · رابط صورة الملف (اختياري) [text] · كلمة المرور الحالية [password] · كلمة المرور الجديدة [password] · تأكيد كلمة المرور الجديدة [password]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/auth/passkey 200` · `GET /api/nav/arrangement 200` · `GET /api/performance/card 200`
- API doors called by its components (9): `GET /api/auth/me` · `POST /api/auth/passkey/register` · `GET/POST/DELETE /api/auth/passkey` · `GET/POST /api/moderators [users.view, commission.view]` · `GET/PUT/DELETE/POST /api/nav/arrangement [roles.edit]` · `GET/POST /api/orders/[id]/contact-attempts [orders.contact_log, orders.edit, orders.claim]` · `PATCH /api/profile` · `PATCH /api/profile/theme` · `POST/GET /api/users [users.create, geo.manage, users.view]`
- Press pass at 1280 px: 40 buttons pressed · 102 repeated row buttons represented by the first row → 1 dialogs · 0 navigations · 20 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الملف الشخصي»
  - **Wrote on one press, no question first**: «غرفة العمليات ليل عميق وسماويّ بر…» → `PATCH /api/profile/theme 200` · «نهاري أبيض ونيليّ وبترولي — للمكا…» → `PATCH /api/profile/theme 200` · «هادئ ورقيّ دافئ وتباين أقلّ — لمن…» → `PATCH /api/profile/theme 200` · «سايبربنك نيونٌ على أسود — لليل، و…» → `PATCH /api/profile/theme 200` · «إسلامي ملحمي كحليٌّ وذهب — زخرفةٌ…» → `PATCH /api/profile/theme 200` · «إسلامي هادي ورقٌ عاجيٌّ وأخضرُ عم…» → `PATCH /api/profile/theme 200` · «كواكب ومجرّات سماءٌ بلا قمر — بنف…» → `PATCH /api/profile/theme 200` · «مغامرة بحريّة ورقُ خريطةٍ وحبرٌ ب…» → `PATCH /api/profile/theme 200` · «مدينة التسعينات نيونُ مدينةٍ ليلا…» → `PATCH /api/profile/theme 200` · «ساحل النيون ساحلٌ بعد الغروب — ني…» → `PATCH /api/profile/theme 200` · «ليل سماويٌّ عميقٌ وذهبٌ دافئ، وصو…» → `PATCH /api/profile/theme 200` · «ملحمة فحمٌ وذهبٌ قديم — داكنٌ وها…» → `PATCH /api/profile/theme 200` · +4
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «اسحب مجموعة اليوم لتغيير ترتي…» · «اسحب لوحة التحكم لتغيير ترتيبه» · «اخفِ لوحة التحكم» · «اسحب مجموعة الطلبات لتغيير تر…» · «اسحب الطلبات لتغيير ترتيبه» · «اخفِ الطلبات» · «اسحب مجموعة التأكيد لتغيير تر…» · «اسحب الطلبات الجديدة لتغيير ت…» · «اخفِ الطلبات الجديدة» · «اسحب مجموعة الشحن لتغيير ترتي…» · «اسحب التجهيز لتغيير ترتيبه» · «اخفِ التجهيز» · +8
- Press pass at 390 px: 40 buttons pressed · 102 repeated row buttons represented by the first row → 1 dialogs · 0 navigations
  - Wrote on one press at 390 px: «غرفة العمليات ليل عميق وسماويّ بر…» → `PATCH /api/profile/theme 200` · «نهاري أبيض ونيليّ وبترولي — للمكا…» → `PATCH /api/profile/theme 200` · «هادئ ورقيّ دافئ وتباين أقلّ — لمن…» → `PATCH /api/profile/theme 200` · «سايبربنك نيونٌ على أسود — لليل، و…» → `PATCH /api/profile/theme 200` · «إسلامي ملحمي كحليٌّ وذهب — زخرفةٌ…» → `PATCH /api/profile/theme 200` · «إسلامي هادي ورقٌ عاجيٌّ وأخضرُ عم…» → `PATCH /api/profile/theme 200` · «كواكب ومجرّات سماءٌ بلا قمر — بنف…» → `PATCH /api/profile/theme 200` · «مغامرة بحريّة ورقُ خريطةٍ وحبرٌ ب…» → `PATCH /api/profile/theme 200` · +9

### Pages outside the menu

#### `/orders/<id>` — الطلبات
- Answer: → /orders as `superadmin`.
- Tabs (12): «الكل73» · «جديد40» · «قيد التأكيد5» · «مؤكد11» · «جاهز للشحن1» · «مشحون3» · «مسلَّم2» · «مسلَّم جزئياً1» · «لا يرد2» · «مؤجل2» · «مرتجع2» · «ملغى4»
- Buttons (102): «اشرح لي هذه الشاشة» · «(icon only)» · «إدخال طلب سريع» · «بحث» · «مسح» · «متأخرة 10 أيام+ من الشحن» · «كل المنتجات» · «تاريخ الطلب» · «احفظ هذا العرض» · «الكل73» · «جديد40» · «قيد التأكيد5» · «مؤكد11» · «جاهز للشحن1» · «مشحون3» · «مسلَّم2» · «مسلَّم جزئياً1» · «لا يرد2» · «مؤجل2» · «مرتجع2» · «ملغى4» · «إظهار كل النتائج (73)» · «افتح الطلب SY1-2026-0073» · «نسخ رقم الطلب SY1-2026-0073» · «اطبع بوليصة SY1-2026-0073» · «واتساب» · «السجل 0» · «افتح الطلب SY1-2026-0072» · «نسخ رقم الطلب SY1-2026-0072» · «اطبع بوليصة SY1-2026-0072» · «افتح الطلب SY1-2026-0071» · «نسخ رقم الطلب SY1-2026-0071» · «اطبع بوليصة SY1-2026-0071» · «افتح الطلب SY1-2026-0070» · «نسخ رقم الطلب SY1-2026-0070» · «اطبع بوليصة SY1-2026-0070» · «افتح الطلب SY1-2026-0069» · «نسخ رقم الطلب SY1-2026-0069» · «اطبع بوليصة SY1-2026-0069» · «افتح الطلب SY1-2026-0068» · «نسخ رقم الطلب SY1-2026-0068» · «اطبع بوليصة SY1-2026-0068» · «افتح الطلب SY1-2026-0067» · «نسخ رقم الطلب SY1-2026-0067» · «اطبع بوليصة SY1-2026-0067» · «افتح الطلب SY1-2026-0066» · «نسخ رقم الطلب SY1-2026-0066» · «اطبع بوليصة SY1-2026-0066» · «افتح الطلب SY1-2026-0065» · «نسخ رقم الطلب SY1-2026-0065» · «اطبع بوليصة SY1-2026-0065» · «افتح الطلب SY1-2026-0064» · «نسخ رقم الطلب SY1-2026-0064» · «اطبع بوليصة SY1-2026-0064» · «افتح الطلب SY1-2026-0063» · «نسخ رقم الطلب SY1-2026-0063» · «اطبع بوليصة SY1-2026-0063» · «افتح الطلب SY1-2026-0062» · «نسخ رقم الطلب SY1-2026-0062» · «اطبع بوليصة SY1-2026-0062» · … (+42)
- Fields (32): ابحث في الطلبات [text] · فلتر الحالة [list] · فلتر الجهة [list] · فلتر المحافظة [list] · فلتر شركة الشحن [list] · فلتر ماسكه [list] · تحديد كل الطلبات في هذه الصفحة [checkbox] · تحديد الطلب SY1-2026-0073 [checkbox] · تحديد الطلب SY1-2026-0072 [checkbox] · تحديد الطلب SY1-2026-0071 [checkbox] · تحديد الطلب SY1-2026-0070 [checkbox] · تحديد الطلب SY1-2026-0069 [checkbox] · تحديد الطلب SY1-2026-0068 [checkbox] · تحديد الطلب SY1-2026-0067 [checkbox] · تحديد الطلب SY1-2026-0066 [checkbox] · تحديد الطلب SY1-2026-0065 [checkbox] · تحديد الطلب SY1-2026-0064 [checkbox] · تحديد الطلب SY1-2026-0063 [checkbox] · تحديد الطلب SY1-2026-0062 [checkbox] · تحديد الطلب SY1-2026-0061 [checkbox] · تحديد الطلب SY1-2026-0060 [checkbox] · تحديد الطلب SY1-2026-0059 [checkbox] · تحديد الطلب SY1-2026-0058 [checkbox] · تحديد الطلب SY1-2026-0057 [checkbox] · تحديد الطلب SY1-2026-0056 [checkbox] · تحديد الطلب SY1-2026-0055 [checkbox] · تحديد الطلب SY1-2026-0054 [checkbox] · تحديد الطلب SY1-2026-0053 [checkbox] · تحديد الطلب SY1-2026-0052 [checkbox] · تحديد الطلب SY1-2026-0051 [checkbox] · تحديد الطلب SY1-2026-0050 [checkbox] · تحديد الطلب SY1-2026-0049 [checkbox]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/views?screen=orders 200` · `GET /api/settings/channels 200` · `GET /api/geo/regions 200` · `GET /api/orders/sources 200` · `GET /api/products 200` · `GET /api/delivery-providers 200` · `GET /api/orders/holders 200` · `GET /api/orders?page=1&limit=25&q=&status=all&productId=all&source=all 200` · `GET /api/orders/:id? 200` · `GET /api/orders/summary?q=&status=all&productId=all&source=all 200` · `GET /api/whatsapp/here 200` · `GET /api/orders/:id/timeline 200` · `GET /api/customers/:id/duplicates-exempt 200` · `GET /api/orders/:id/pieces 200` · `GET /api/orders/:id/delivery-attempts 200` · `GET /api/orders/:id/piece-requests 200` · `GET /api/orders/:id/transfer 200` · `GET /api/orders/:id/notes 200` · `GET /api/orders/:id/duplicate-suspect 200` · `GET /api/orders/:id/intake-flags 200` · `GET /api/orders/:id/contact-attempts 200` · `GET /api/orders/:id/real-colours 200` · `GET /api/orders/:id/shape-risk 200` · `PATCH /api/profile/tour 200` · `GET /api/auth/me 200`
- Press pass at 1280 px: 26 buttons pressed · 1 shut (disabled) · 97 repeated row buttons represented by the first row → 0 dialogs · 0 navigations · 26 not reached by the click
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «اشرح لي هذه الشاشة» · «إدخال طلب سريع» · «بحث» · «مسح» · «متأخرة 10 أيام+ من الشحن» · «كل المنتجات» · «تاريخ الطلب» · «احفظ هذا العرض» · «الكل77» · «جديد44» · «قيد التأكيد5» · «مؤكد11» · +14
- Press pass at 390 px: 22 buttons pressed · 1 shut (disabled) · 97 repeated row buttons represented by the first row → 0 dialogs · 0 navigations · 22 not reached by the click

#### `/orders?highlight=<id>` — الطلبات
- Drew its content as `superadmin`.
- Tabs (12): «الكل73» · «جديد40» · «قيد التأكيد5» · «مؤكد11» · «جاهز للشحن1» · «مشحون3» · «مسلَّم2» · «مسلَّم جزئياً1» · «لا يرد2» · «مؤجل2» · «مرتجع2» · «ملغى4»
- Buttons (102): «اشرح لي هذه الشاشة» · «(icon only)» · «إدخال طلب سريع» · «بحث» · «مسح» · «متأخرة 10 أيام+ من الشحن» · «كل المنتجات» · «تاريخ الطلب» · «احفظ هذا العرض» · «الكل73» · «جديد40» · «قيد التأكيد5» · «مؤكد11» · «جاهز للشحن1» · «مشحون3» · «مسلَّم2» · «مسلَّم جزئياً1» · «لا يرد2» · «مؤجل2» · «مرتجع2» · «ملغى4» · «إظهار كل النتائج (73)» · «افتح الطلب SY1-2026-0073» · «نسخ رقم الطلب SY1-2026-0073» · «اطبع بوليصة SY1-2026-0073» · «واتساب» · «السجل 0» · «افتح الطلب SY1-2026-0072» · «نسخ رقم الطلب SY1-2026-0072» · «اطبع بوليصة SY1-2026-0072» · «افتح الطلب SY1-2026-0071» · «نسخ رقم الطلب SY1-2026-0071» · «اطبع بوليصة SY1-2026-0071» · «افتح الطلب SY1-2026-0070» · «نسخ رقم الطلب SY1-2026-0070» · «اطبع بوليصة SY1-2026-0070» · «افتح الطلب SY1-2026-0069» · «نسخ رقم الطلب SY1-2026-0069» · «اطبع بوليصة SY1-2026-0069» · «افتح الطلب SY1-2026-0068» · «نسخ رقم الطلب SY1-2026-0068» · «اطبع بوليصة SY1-2026-0068» · «افتح الطلب SY1-2026-0067» · «نسخ رقم الطلب SY1-2026-0067» · «اطبع بوليصة SY1-2026-0067» · «افتح الطلب SY1-2026-0066» · «نسخ رقم الطلب SY1-2026-0066» · «اطبع بوليصة SY1-2026-0066» · «افتح الطلب SY1-2026-0065» · «نسخ رقم الطلب SY1-2026-0065» · «اطبع بوليصة SY1-2026-0065» · «افتح الطلب SY1-2026-0064» · «نسخ رقم الطلب SY1-2026-0064» · «اطبع بوليصة SY1-2026-0064» · «افتح الطلب SY1-2026-0063» · «نسخ رقم الطلب SY1-2026-0063» · «اطبع بوليصة SY1-2026-0063» · «افتح الطلب SY1-2026-0062» · «نسخ رقم الطلب SY1-2026-0062» · «اطبع بوليصة SY1-2026-0062» · … (+42)
- Fields (32): ابحث في الطلبات [text] · فلتر الحالة [list] · فلتر الجهة [list] · فلتر المحافظة [list] · فلتر شركة الشحن [list] · فلتر ماسكه [list] · تحديد كل الطلبات في هذه الصفحة [checkbox] · تحديد الطلب SY1-2026-0073 [checkbox] · تحديد الطلب SY1-2026-0072 [checkbox] · تحديد الطلب SY1-2026-0071 [checkbox] · تحديد الطلب SY1-2026-0070 [checkbox] · تحديد الطلب SY1-2026-0069 [checkbox] · تحديد الطلب SY1-2026-0068 [checkbox] · تحديد الطلب SY1-2026-0067 [checkbox] · تحديد الطلب SY1-2026-0066 [checkbox] · تحديد الطلب SY1-2026-0065 [checkbox] · تحديد الطلب SY1-2026-0064 [checkbox] · تحديد الطلب SY1-2026-0063 [checkbox] · تحديد الطلب SY1-2026-0062 [checkbox] · تحديد الطلب SY1-2026-0061 [checkbox] · تحديد الطلب SY1-2026-0060 [checkbox] · تحديد الطلب SY1-2026-0059 [checkbox] · تحديد الطلب SY1-2026-0058 [checkbox] · تحديد الطلب SY1-2026-0057 [checkbox] · تحديد الطلب SY1-2026-0056 [checkbox] · تحديد الطلب SY1-2026-0055 [checkbox] · تحديد الطلب SY1-2026-0054 [checkbox] · تحديد الطلب SY1-2026-0053 [checkbox] · تحديد الطلب SY1-2026-0052 [checkbox] · تحديد الطلب SY1-2026-0051 [checkbox] · تحديد الطلب SY1-2026-0050 [checkbox] · تحديد الطلب SY1-2026-0049 [checkbox]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/views?screen=orders 200` · `GET /api/settings/channels 200` · `GET /api/geo/regions 200` · `GET /api/orders/sources 200` · `GET /api/products 200` · `GET /api/delivery-providers 200` · `GET /api/orders/holders 200` · `GET /api/orders?page=1&limit=25&q=&status=all&productId=all&source=all 200` · `GET /api/orders/:id? 200` · `GET /api/whatsapp/here 200` · `GET /api/orders/:id/timeline 200` · `GET /api/customers/:id/duplicates-exempt 200` · `GET /api/orders/:id/piece-requests 200` · `GET /api/orders/:id/pieces 200` · `GET /api/orders/:id/transfer 200` · `GET /api/orders/:id/notes 200` · `GET /api/orders/:id/delivery-attempts 200` · `GET /api/orders/:id/intake-flags 200` · `GET /api/orders/:id/duplicate-suspect 200` · `GET /api/orders/:id/shape-risk 200` · `GET /api/orders/summary?q=&status=all&productId=all&source=all 200` · `GET /api/orders/:id/contact-attempts 200` · `GET /api/orders/:id/real-colours 200`
- Press pass at 1280 px: 52 buttons pressed · 2 shut (disabled) · 194 repeated row buttons represented by the first row → 0 dialogs · 0 navigations · 52 not reached by the click
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «اشرح لي هذه الشاشة» · «إدخال طلب سريع» · «بحث» · «مسح» · «متأخرة 10 أيام+ من الشحن» · «كل المنتجات» · «تاريخ الطلب» · «احفظ هذا العرض» · «الكل77» · «جديد44» · «قيد التأكيد5» · «مؤكد11» · +14
- Press pass at 390 px: 44 buttons pressed · 2 shut (disabled) · 194 repeated row buttons represented by the first row → 0 dialogs · 0 navigations · 44 not reached by the click

#### `/products/<id>` — تيشيرت تجريبي بخيارات (سوريا)
- Drew its content as `superadmin`.
- Buttons (45): «اشرح لي هذه الشاشة» · «عودة للمنتجات» · «تعديل المنتج» · «رفع صور» · «ارفع الصورة الرئيسية» · «إدارة التشغيلات» · «تشغيلة إنتاج» · «احفظ» (shut) · «ثبّت على المتوسط الحالي» · «احذف هذا الخيار» · «احذف S» · «احذف M» · «احذف L» · «قيمة» · «بلا لون لـ أسود» · «احذف أسود» · «بلا لون لـ أبيض» · «احذف أبيض» · «بلا لون لـ أحمر» · «احذف أحمر» · «أضف خيارًا» · «حفظ المقاسات والألوان» · «حفظ» (shut) · «حفظ التاريخ» (shut) · «عرض جديد» · «اسحب «قطعة واحدة» لتغيير ترتيبه» · «لأعلى» (shut) · «لأسفل» · «إيقاف» · «تعديل» · «حذف» · «اسحب «قطعتين» لتغيير ترتيبه» · «لأعلى» · «اجعله الافتراضي» · «اسحب «٣ قطع» لتغيير ترتيبه» · «لأسفل» (shut) · «نسخ رقم الطلب SY1-2026-0058» · «نسخ رقم الطلب SY1-2026-0051» · «نسخ رقم الطلب SY1-2026-0044» · «نسخ رقم الطلب SY1-2026-0043» · «نسخ رقم الطلب SY1-2026-0042» · «نسخ رقم الطلب SY1-2026-0041» · «نسخ رقم الطلب SY1-2026-0040» · «نسخ رقم الطلب SY1-2026-0035» · «افتح المساعد الذكي»
- Fields (62): التكلفة الثابتة [number] · اسم الخيار [text] · قيمة 1 من المقاس [text] · لون S [color] · قيمة 2 من المقاس [text] · لون M [color] · قيمة 3 من المقاس [text] · لون L [color] · قيمة 1 من اللون [text] · لون أسود [color] · قيمة 2 من اللون [text] · لون أبيض [color] · قيمة 3 من اللون [text] · لون أحمر [color] · المخزن اللي عدّيته [list] · S · أسود متاحة للبيع [checkbox] · فرق سعر S · أسود [number] · عدد S · أسود بالمخزن [number, shut] · SKU S · أسود [text] · S · أبيض متاحة للبيع [checkbox] · فرق سعر S · أبيض [number] · عدد S · أبيض بالمخزن [number, shut] · SKU S · أبيض [text] · S · أحمر متاحة للبيع [checkbox] · فرق سعر S · أحمر [number] · عدد S · أحمر بالمخزن [number, shut] · SKU S · أحمر [text] · M · أسود متاحة للبيع [checkbox] · فرق سعر M · أسود [number] · عدد M · أسود بالمخزن [number, shut] · SKU M · أسود [text] · M · أبيض متاحة للبيع [checkbox] · فرق سعر M · أبيض [number] · عدد M · أبيض بالمخزن [number, shut] · SKU M · أبيض [text] · M · أحمر متاحة للبيع [checkbox] · فرق سعر M · أحمر [number] · عدد M · أحمر بالمخزن [number, shut] · SKU M · أحمر [text] · L · أسود متاحة للبيع [checkbox]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/products/:id 200` · `GET /api/products/:id/stock 200` · `GET /api/products/grades?ids=:id 200` · `GET /api/products/:id/shape 200` · `GET /api/products/:id/piece-correction 200` · `GET /api/offers?productId=:id 200` · `GET /api/products/:id/variants 200` · `GET /api/products/:id/orders 200` · `GET /api/piece-correction/settings 200`
- Press pass at 1280 px: 41 buttons pressed · 6 shut (disabled) · 42 repeated row buttons represented by the first row → 6 dialogs · 6 navigations · 10 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «المنتجات»; «تعديل المنتج» → dialog «تعديل المنتج: كريم تجريبي (سوريا)» — fields: الاسم بالعربية * · الاسم بالإنجليزية · رمز SKU * · السعر الأساسي · الحالة · نوع المنتج · التصنيف · الوصف بالعربية · +1 — buttons: «جديد» «إلغاء» «حفظ التعديلات»; «تعديل المنتج» → dialog «تعديل المنتج: تيشيرت تجريبي بخيارات (سوريا)» — fields: الاسم بالعربية * · الاسم بالإنجليزية · رمز SKU * · السعر الأساسي · الحالة · نوع المنتج · التصنيف · الوصف بالعربية · +1 — buttons: «جديد» «إلغاء» «حفظ التعديلات»
  - Navigations: «عودة للمنتجات» → `(browser back)` · «إدارة التشغيلات» → `/manufacturing` · «تشغيلة إنتاج» → `/manufacturing`
  - **Wrote on one press, no question first**: «لأسفل» → `PATCH /api/offers 200`
  - Refused on press (4xx): «حفظ المقاسات والألوان» → `PUT /api/products/:id/variants 400`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «اسحب «قطعة واحدة» لتغيير ترتي…» · «إيقاف» · «حذف» · «احذف S» · «احذف L» · «بلا لون لـ أسود» · «بلا لون لـ أبيض» · «بلا لون لـ أحمر»
- Press pass at 390 px: 43 buttons pressed · 6 shut (disabled) · 40 repeated row buttons represented by the first row → 6 dialogs · 6 navigations · 12 not reached by the click
  - Wrote on one press at 390 px: «لأسفل» → `PATCH /api/offers 200`
  - Refused on press (4xx): «حفظ المقاسات والألوان» → `PUT /api/products/:id/variants 400`

#### `/admin/users/<id>` — موظف التأكيد
- Drew its content as `superadmin`.
- Buttons (19): «اشرح لي هذه الشاشة» · «عودة للموظفين» · «حفظ الاسم» (shut) · «حفظ» (shut) · «احفظ» (shut) · «الأحد» · «الاثنين» · «الثلاثاء» · «الأربعاء» · «الخميس» · «الجمعة» · «السبت» · «غيّر كلمة السرّ» (shut) · «ولّد واحدة» · «أصدر رمز تفعيل» · «حفظ الدور» (shut) · «احفظ الوصول» (shut) · «إضافة استثناء» · «افتح المساعد الذكي»
- Fields (15): اسم الموظف [text] · هاتف الموظف [text] · العملة * اختر العملة دينار أردني (JOD) … [list] · الخانات العشرية * — 0 1 2 3 4 [list] · المبلغ [number] · العملة [text] · يبدأ [time] · يسلّم [time] · كلمة سرّ جديدة [text] · تغيير الدور [list] · الأردن كل متاجره [checkbox] · المبارك ستور — Al Mubarak Store [checkbox] · سوريا كل متاجره [checkbox] · متجر سوريا التجريبي [checkbox] · بحث في الصلاحيات… [text]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/users/:id/profile 200` · `GET /api/roles 200` · `GET /api/geo/countries 200` · `GET /api/users/:id/geo-access 200` · `GET /api/users/:id/permissions 200` · `GET /api/performance/card?userId=:id 200`
- Press pass at 1280 px: 13 buttons pressed · 6 shut (disabled) → 3 dialogs · 1 navigations · 1 menus · 1 not reached by the click
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «الموظفين»; «ولّد واحدة» → dialog «(no title)» — buttons: «إلغاء» «غيّرها»; «إضافة استثناء» → dialog «إضافة استثناء» — fields: منح — صلاحية زيادة عن دوره · منع — يحجبها حتى لو دوره … · تخصيص نطاق الوصول · ابحث عن صلاحية — buttons: «عرض لوحة التحكم dashb…» «عرض الطلبات orders.vi…» «تعديل الطلبات orders.…» «إنشاء طلبات orders.cr…» «استيراد طلبات orders.…» «ترحيل طلبات سابقة من …» «تسجيل نتيجة الاتصال o…» +32
  - Navigations: «عودة للموظفين» → `/admin/users`
  - **Wrote on one press, no question first**: «أصدر رمز تفعيل» → `POST /api/users/:id/enrol-code 200`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px: 13 buttons pressed · 6 shut (disabled) → 3 dialogs · 1 navigations · 1 menus · 1 not reached by the click
  - Wrote on one press at 390 px: «أصدر رمز تفعيل» → `POST /api/users/:id/enrol-code 200`

#### `/abandoned-carts/<id>` — زبون سلة 1
- Drew its content as `superadmin`.
- Buttons (5): «اشرح لي هذه الشاشة» · «نسخ رقم الطلب SY1-2026-0072» · «احفظ» · «أضف ملاحظة» (shut) · «افتح المساعد الذكي»
- Fields (3): موعد المتابعة [datetime-local] · المسؤول [list] · ملاحظة [text area]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/:id 200` · `GET /api/geo/regions 200`
- Press pass at 1280 px: 4 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations
  - Dialogs opened: «اشرح لي هذه الشاشة» → dialog «زبائن ما كمّلوا»
  - **Wrote on one press, no question first**: «احفظ» → `PATCH /api/abandoned-carts/:id 200`
- Press pass at 390 px: 4 buttons pressed · 1 shut (disabled) → 1 dialogs · 0 navigations · 1 not reached by the click
  - Wrote on one press at 390 px: «احفظ» → `PATCH /api/abandoned-carts/:id 200`

#### `/store/landing-pages/library` — 64 قالب · 28 متحرك
- Drew its content as `superadmin`.
- Buttons (79): «— بدون منتج —» · «الكل 64» · «كل المنتجات 5» · «ستايل شوبيفاي 10» · «أزياء 2» · «جمال وعناية 3» · «إلكترونيات 4» · «البيت والمطبخ 2» · «أطفال 2» · «عطور وفخامة 3» · «رياضة وصحة 2» · «أكل 1» · «هدايا وإكسسوارات 2» · «تفاعلي (متحرك) 28» · «افتح حقل الغروب» · «افتح الساعة الذهبية» · «افتح كرة السديم» · «افتح الخيط الأزرق» · «افتح ليلة الكروم» · «افتح توهج الحمم» · «افتح لولب العيادة» · «افتح هولوغرام» · «افتح الفضاء العميق» · «افتح ورق وقرمزي» · «افتح خزنة الفولاذ» · «افتح سماء الخريف» · «افتح فوّار» · «افتح سكرول سينمائي» · «افتح تدفق العيادة» · «افتح شريط الاستوديو» · «افتح أتيليه» · «افتح مدار» · «افتح معرض غامق» · «افتح معرض فاتح» · «افتح الكرة القزحية» · «افتح القمة الذهبية» · «افتح أشكال الجزيئات» · «افتح ستائر الزجاج» · «افتح سرعة الضوء» · «افتح ديذر بوب» · «افتح غروب الصحراء» · «افتح فيلم السديم» · «افتح عرض قوي» · «افتح طلب سريع» · «افتح طاقة برتقالية» · «افتح نظيف وبسيط» · «افتح مشكلة ← حل» · «افتح لوك بوك أزياء» · «افتح ستريت ستايل» · «افتح ناعم وأنيق» · «افتح روز غولد» · «افتح عناية طبيعية» · «افتح تقني ومواصفات» · «افتح أجهزة نيون» · «افتح بيت ذكي» · «افتح بيت دافي» · «افتح مطبخ منعش» · «افتح مرح الأطفال» · «افتح ناعم للأطفال» · «افتح فاخر داكن» · … (+19)
- Fields (2): الأسلوب [list] · بحث بالاسم [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/attendance/mark 200` · `GET /api/me/work 200` · `GET /api/context 200` · `GET /api/products 200`
- Press pass at 1280 px (as super admin): 16 buttons pressed · 63 repeated row buttons represented by the first row → 1 dialogs · 0 navigations · 2 not reached by the click
  - Dialogs opened: «حقل الغروب متحرك أعمدة ضوء وق…» → dialog «حقل الغروب» — buttons: «كمبيوتر» «موبايل» «— بدون منتج —» «انسخ البرومبت» «نزّله Word» «الساعة الذهبية» «كرة السديم» +2
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «الكل 64» · «افتح المساعد الذكي»
- Press pass at 390 px (as super admin): 16 buttons pressed · 63 repeated row buttons represented by the first row → 1 dialogs · 0 navigations · 2 not reached by the click

#### `/store/landing-pages/<id>` — تحرير صفحة الهبوط
- Drew its content as `superadmin`.
- Buttons (17): «رجوع» · «المحرّر» · «إلغاء النشر» · «تعديل» · «معاينة» · «انسخ الصفحة» · «انسخ الرابط» · «تيشيرت تجريبي بخيارات (سوريا)» · «امسح الاختيار» · «حفظ التعديلات» · «رفع ملف HTML» · «إدارة عروض هذا المنتج» · «— اختر منتجًا —» · «إضافة» (shut) · «نسخ» · «(icon only)» · «افتح المساعد الذكي»
- Fields (2): (no label) [text] · shop.example.com [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/context 200` · `GET /api/landing-pages/:id/domain 200` · `GET /api/landing-pages/:id/recommendations 200` · `GET /api/products 200` · `GET /api/landing-pages/:id 200` · `POST /api/landing-pages/:id/preview-token 200`
- Press pass at 1280 px (as super admin): 1 buttons pressed → 0 dialogs · 0 navigations
- Press pass at 390 px (as super admin): 1 buttons pressed → 0 dialogs · 0 navigations

#### `/store/landing-pages/<id>/editor` — /lp/audit-sy-tshirt
- Drew its content as `superadmin`.
- Buttons (90): «Landing Pages» · «مصمّم البلوكات» · «HTML» · «تراجع» (shut) · «إعادة» (shut) · «حفظ كمسودة» · «معاينة» · «إلغاء النشر» · «ابدأ من قالب جاهز» · «#b8256e» · «#e11d48» · «#ea580c» · «#f59e0b» · «#16a34a» · «#0d9488» · «#2563eb» · «#4f46e5» · «#7c3aed» · «#0f172a» · «#8b5a2b» · «#be123c» · «نظيف أبيض واسع، حدود خفيفة» · «دافئ خلفية كريمية، ظلال ناعمة» · «جريء تباين عالٍ، عناوين ثقيلة» · «هادئ رمادي فاتح، ألوان مخفّفة» · «طجوال واضح ومحايد» · «القاهرة الأكثر استخداماً» · «المراعي هادئ ومقروء» · «IBM بلكس رسمي ومرتّب» · «روبيك ودود وعصري» · «نوتو كوفي كوفي متّزن» · «تشانغا عريض للعناوين» · «ريم كوفي هندسي أنيق» · «لاله زار صارخ وإعلاني» · «مرحي مرِح وشبابي» · «أميري نسخ كلاسيكي» · «عارف رقعة رقعة فخم» · «ريدكس برو حديث ومتوازن» · «الإسكندرية هندسي نظيف» · «وزير مقروء على الشاشة» · «مدى بسيط وواسع» · «المصيري أنيق للعناوين» · «بالو بهيجان سميك ومستدير» · «نوتو نسخ نسخ للقراءة الطويلة» · «شهرزاد نسخ تقليدي فخم» · «كوكب ثابت العرض — تقني» · «ثمانية محلي — للفحص فقط» · «ثمانية نص محلي — للفحص فقط» · «ثمانية عريض محلي — للفحص فقط» · «خط النظام الأسرع تحميلاً» · «متقدّم خطّك · الزوايا · خلفية الصفحة» · «اكتب النصوص بالذكاء الاصطناعي» · «رتّب شريط إعلان» · «شريط إعلان سطر واحد فوق الصفحة كلها» · «إخفاء» · «احذف هذا القسم» · «رتّب الواجهة» · «الواجهة أول ما يراه الزائر: صورة وعنوان وسعر» · «رتّب العروض» · «العروض عروض الكميات — تُدار من تبويب العروض» · … (+30)
- Fields (2): (no label) [color] · (no label) [text]
- API calls while loading: `GET /api/abandoned-carts/summary 200` · `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/context 200` · `GET /api/landing-pages/:id 200` · `GET /api/offers?productId=:id 200` · `GET /api/landing-pages/:id/recommendations 200` · `GET /api/stores/fonts 200`
- Press pass at 1280 px (as super admin): 1 buttons pressed → 0 dialogs · 0 navigations
- Press pass at 390 px (as super admin): 1 buttons pressed → 0 dialogs · 0 navigations

#### `/lp/design-preview/cod-bold?product=<id>` — كريم تجريبي (سوريا)
- Drew its content as `superadmin`.
- Buttons (3): «قطعة واحدة 1 قطعة 10 USD» · «قطعتين 2 قطعة 18 USD 9.00 / قطعة» · «٣ قطع الأوفر 3 قطعة 25 USD 8.33 / قطعة»
- Press pass at 1280 px (as super admin): 0 buttons pressed → 0 dialogs · 0 navigations
- Press pass at 390 px (as super admin): 0 buttons pressed → 0 dialogs · 0 navigations

#### `/store/storefront` — هذه الصفحة غير متاحة الآن
- Answer: 404 as `superadmin`.
- Press pass at 1280 px (as super admin): 0 buttons pressed → 0 dialogs · 0 navigations
- Press pass at 390 px (as super admin): 0 buttons pressed → 0 dialogs · 0 navigations

#### `/store/pages` — الصفحات والسياسات
- Answer: → /store as `superadmin`.
- Tabs (3): «الواجهة» · «المحتوى» · «العنوان»
- Buttons (59): «اشرح لي هذه الشاشة» · «صفحة جديدة» · «تحرير» · «افتح المساعد الذكي» · «تراجع» (shut) · «إعادة» (shut) · «المنشورة» · «حفظ» · «نشر» · «ابدأ من قالب جاهز» · «#b8256e» · «#e11d48» · «#ea580c» · «#f59e0b» · «#16a34a» · «#0d9488» · «#2563eb» · «#4f46e5» · «#7c3aed» · «#0f172a» · «#8b5a2b» · «#be123c» · «نظيف أبيض واسع، حدود خفيفة» · «دافئ خلفية كريمية، ظلال ناعمة» · «جريء تباين عالٍ، عناوين ثقيلة» · «هادئ رمادي فاتح، ألوان مخفّفة» · «طجوال واضح ومحايد» · «القاهرة الأكثر استخداماً» · «المراعي هادئ ومقروء» · «IBM بلكس رسمي ومرتّب» · «روبيك ودود وعصري» · «نوتو كوفي كوفي متّزن» · «تشانغا عريض للعناوين» · «ريم كوفي هندسي أنيق» · «لاله زار صارخ وإعلاني» · «مرحي مرِح وشبابي» · «أميري نسخ كلاسيكي» · «عارف رقعة رقعة فخم» · «ريدكس برو حديث ومتوازن» · «الإسكندرية هندسي نظيف» · «وزير مقروء على الشاشة» · «مدى بسيط وواسع» · «المصيري أنيق للعناوين» · «بالو بهيجان سميك ومستدير» · «نوتو نسخ نسخ للقراءة الطويلة» · «شهرزاد نسخ تقليدي فخم» · «كوكب ثابت العرض — تقني» · «ثمانية محلي — للفحص فقط» · «ثمانية نص محلي — للفحص فقط» · «ثمانية عريض محلي — للفحص فقط» · «خط النظام الأسرع تحميلاً» · «متقدّم خطّك · الزوايا · خلفية الصفحة» · «إضافة قسم» · «تصغير المعاينة» · «100%» · «تكبير المعاينة» · «(icon only)» · «اربط النطاق» (shut) · «انسخ العنوان الداخلي»
- Fields (3): (no label) [color] · (no label) [text] · النطاق [text]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/notifications 200` · `GET /api/me/work 200` · `GET /api/context 200` · `GET /api/store/pages 200` · `GET /api/store/design 200` · `GET /api/stores/fonts 200` · `GET /api/store/domain 200`
- Press pass at 1280 px (as super admin): 3 buttons pressed → 0 dialogs · 2 navigations · 1 not reached by the click
  - Navigations: «اشرح لي هذه الشاشة» → `/store?tab=content&sec=pages` · «صفحة جديدة» → `/store?tab=content&sec=pages`
  - **Wrote on one press, no question first**: «صفحة جديدة» → `POST /api/store/pages 201`
  - Not reached by the click (covered by another control, off-screen, or gone after a re-draw): «افتح المساعد الذكي»
- Press pass at 390 px (as super admin): 5 buttons pressed → 1 dialogs · 4 navigations · 1 not reached by the click
  - Wrote on one press at 390 px: «صفحة جديدة» → `POST /api/store/pages 201`

#### `/store/menus` — القوائم
- Answer: → /store as `superadmin`.
- Tabs (3): «الواجهة» · «المحتوى» · «العنوان»
- Buttons (66): «اشرح لي هذه الشاشة» · «أضف عنصراً» · «احفظ «قائمة الترويسة»» · «قائمة الترويسة» · «القائمة الرئيسية» · «التذييل» · «عن المتجر» · «الشروط والسياسات» · «افتح المساعد الذكي» · «تراجع» (shut) · «إعادة» (shut) · «المنشورة» · «حفظ» · «نشر» · «ابدأ من قالب جاهز» · «#b8256e» · «#e11d48» · «#ea580c» · «#f59e0b» · «#16a34a» · «#0d9488» · «#2563eb» · «#4f46e5» · «#7c3aed» · «#0f172a» · «#8b5a2b» · «#be123c» · «نظيف أبيض واسع، حدود خفيفة» · «دافئ خلفية كريمية، ظلال ناعمة» · «جريء تباين عالٍ، عناوين ثقيلة» · «هادئ رمادي فاتح، ألوان مخفّفة» · «طجوال واضح ومحايد» · «القاهرة الأكثر استخداماً» · «المراعي هادئ ومقروء» · «IBM بلكس رسمي ومرتّب» · «روبيك ودود وعصري» · «نوتو كوفي كوفي متّزن» · «تشانغا عريض للعناوين» · «ريم كوفي هندسي أنيق» · «لاله زار صارخ وإعلاني» · «مرحي مرِح وشبابي» · «أميري نسخ كلاسيكي» · «عارف رقعة رقعة فخم» · «ريدكس برو حديث ومتوازن» · «الإسكندرية هندسي نظيف» · «وزير مقروء على الشاشة» · «مدى بسيط وواسع» · «المصيري أنيق للعناوين» · «بالو بهيجان سميك ومستدير» · «نوتو نسخ نسخ للقراءة الطويلة» · «شهرزاد نسخ تقليدي فخم» · «كوكب ثابت العرض — تقني» · «ثمانية محلي — للفحص فقط» · «ثمانية نص محلي — للفحص فقط» · «ثمانية عريض محلي — للفحص فقط» · «خط النظام الأسرع تحميلاً» · «متقدّم خطّك · الزوايا · خلفية الصفحة» · «إضافة قسم» · «تصغير المعاينة» · «100%» · … (+6)
- Fields (3): (no label) [color] · (no label) [text] · النطاق [text]
- API calls while loading: `GET /api/attendance/mark 200` · `GET /api/notifications 200` · `GET /api/abandoned-carts/summary 200` · `GET /api/me/work 200` · `GET /api/store/menus 200` · `GET /api/context 200` · `GET /api/store/design 200` · `GET /api/stores/fonts 200` · `GET /api/store/pages 200` · `GET /api/store/domain 200`
- Press pass at 1280 px (as super admin): 9 buttons pressed → 0 dialogs · 9 navigations
  - Navigations: «اشرح لي هذه الشاشة» → `/store?tab=content&sec=menus` · «أضف عنصراً» → `/store?tab=content&sec=menus` · «احفظ «قائمة الترويسة»» → `/store?tab=content&sec=menus` · «قائمة الترويسة» → `/store?tab=content&sec=menus` · «القائمة الرئيسية» → `/store?tab=content&sec=menus` · «التذييل» → `/store?tab=content&sec=menus` · «عن المتجر» → `/store?tab=content&sec=menus` · «الشروط والسياسات» → `/store?tab=content&sec=menus` · «افتح المساعد الذكي» → `/store?tab=content&sec=menus`
  - **Wrote on one press, no question first**: «احفظ «قائمة الترويسة»» → `PUT /api/store/menus?key=HEADER 200`
- Press pass at 390 px (as super admin): 9 buttons pressed → 0 dialogs · 9 navigations
  - Wrote on one press at 390 px: «احفظ «قائمة الترويسة»» → `PUT /api/store/menus?key=HEADER 200`

#### `/admin/roles` — هذه الصفحة غير متاحة الآن
- Answer: 404 as `superadmin`.
- Press pass at 1280 px: 0 buttons pressed → 0 dialogs · 0 navigations
- Press pass at 390 px: 0 buttons pressed → 0 dialogs · 0 navigations

#### `/`
- Answer: → /login as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «تسجيل الدخول»
- Fields (2): البريد الإلكتروني [email] · كلمة المرور [password]

#### `/login`
- Drew its content as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «تسجيل الدخول»
- Fields (2): البريد الإلكتروني [email] · كلمة المرور [password]

#### `/register` — إنشاء حساب جديد
- Drew its content as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «إنشاء الحساب»
- Fields (4): الاسم الكامل * [text] · البريد الإلكتروني * [email] · كلمة المرور * [password] · تأكيد كلمة المرور * [password]

#### `/forgot-password` — استعادة كلمة المرور
- Drew its content as a visitor (no session).
- Buttons (1): «إرسال رابط إعادة التعيين»
- Fields (1): البريد الإلكتروني المسجل [email]

#### `/reset-password` — تعيين كلمة مرور جديدة
- Drew its content as a visitor (no session).

#### `/reset-password?token=not-a-real-token` — تعيين كلمة مرور جديدة
- Drew its content as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «تعيين كلمة المرور الجديدة»
- Fields (2): كلمة المرور الجديدة * [password] · تأكيد كلمة المرور * [password]

#### `/pending`
- Answer: → /login as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «تسجيل الدخول»
- Fields (2): البريد الإلكتروني [email] · كلمة المرور [password]

#### `/entry`
- Answer: → /login as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «تسجيل الدخول»
- Fields (2): البريد الإلكتروني [email] · كلمة المرور [password]

#### `/no-access`
- Answer: → /login as a visitor (no session).
- Buttons (2): «إظهار كلمة المرور» · «تسجيل الدخول»
- Fields (2): البريد الإلكتروني [email] · كلمة المرور [password]

#### `/lp/audit-sy-tshirt` — تيشيرت تجريبي بخيارات (سوريا)
- Drew its content as a visitor (no session).
- Buttons (6): «قطعة واحدة 1 قطعة 25 USD» · «قطعتين 2 قطعة 45 USD 22.50 / قطعة» · «٣ قطع الأوفر 3 قطعة 60 USD 20.00 / قطعة» · «اختر المدينة أو الولاية» · «+ إضافة ملاحظة (اختياري)» · «تأكيد الطلب — 25 USD»
- Fields (6): العرض المختار [list] · الاسم الكامل * [text] · رقم الهاتف * [tel] · رقم هاتف بديل (اختياري) [tel] · العنوان * [text] · Website [text]
- API calls while loading: `POST /api/public/lp-view 204`

#### `/lp/audit-sy-cream` — كريم تجريبي (سوريا)
- Drew its content as a visitor (no session).
- Buttons (6): «قطعة واحدة 1 قطعة 10 USD» · «قطعتين 2 قطعة 18 USD 9.00 / قطعة» · «٣ قطع الأوفر 3 قطعة 25 USD 8.33 / قطعة» · «اختر المدينة أو الولاية» · «+ إضافة ملاحظة (اختياري)» · «تأكيد الطلب — 10 USD»
- Fields (6): العرض المختار [list] · الاسم الكامل * [text] · رقم الهاتف * [tel] · رقم هاتف بديل (اختياري) [tel] · العنوان * [text] · Website [text]
- API calls while loading: `POST /api/public/lp-view 204`

#### `/lp/audit-jo-tshirt` — تيشيرت تجريبي بخيارات (الأردن)
- Drew its content as a visitor (no session).
- Buttons (6): «قطعة واحدة 1 قطعة 12 JOD» · «قطعتين 2 قطعة 22 JOD 11.00 / قطعة» · «٣ قطع الأوفر 3 قطعة 30 JOD 10.00 / قطعة» · «اختر المدينة أو الولاية» · «+ إضافة ملاحظة (اختياري)» · «تأكيد الطلب — 12 JOD»
- Fields (6): العرض المختار [list] · الاسم الكامل * [text] · رقم الهاتف * [tel] · رقم هاتف بديل (اختياري) [tel] · العنوان * [text] · Website [text]
- API calls while loading: `POST /api/public/lp-view 204`

#### `/lp/audit-jo-cream` — كريم تجريبي — المسار الذهبي (الأردن)
- Drew its content as a visitor (no session).
- Buttons (8): «قطعتان بحسم ٣ — طلب كسر (المسار الذهبي) 2 قطع…» · «قطعة واحدة 1 قطعة 10 JOD» · «قطعتين 2 قطعة 18 JOD 9.00 / قطعة» · «٣ قطع 3 قطعة 25 JOD 8.33 / قطعة» · «2 + 1 هدية — صف بالشكل القديم (كتابة مباشرة) …» · «اختر المدينة أو الولاية» · «+ إضافة ملاحظة (اختياري)» · «تأكيد الطلب — 10 JOD»
- Fields (6): العرض المختار [list] · الاسم الكامل * [text] · رقم الهاتف * [tel] · رقم هاتف بديل (اختياري) [tel] · العنوان * [text] · Website [text]
- API calls while loading: `POST /api/public/lp-view 204`

#### `/lp-cached/audit-sy-cream`
- Answer: 404 as a visitor (no session).

#### `/lp/no-such-page` — الصفحة غير موجودة
- Answer: 404 as a visitor (no session).

#### `/s/sy1`
- Drew its content as a visitor (no session).

#### `/s/sy1/shop` — المتجر
- Drew its content as a visitor (no session).

#### `/s/sy1/shop?sort=priceAsc` — المتجر
- Drew its content as a visitor (no session).

#### `/s/sy1/p/AUD-SY-CREAM` — كريم تجريبي (سوريا)
- Drew its content as a visitor (no session).
- Buttons (6): «قطعة واحدة 1 قطعة 10 USD» · «قطعتين 2 قطعة 18 USD 9.00 / قطعة» · «٣ قطع الأوفر 3 قطعة 25 USD 8.33 / قطعة» · «اختر المدينة أو الولاية» · «+ إضافة ملاحظة (اختياري)» · «تأكيد الطلب — 10 USD»
- Fields (6): العرض المختار [list] · الاسم الكامل * [text] · رقم الهاتف * [tel] · رقم هاتف بديل (اختياري) [tel] · العنوان * [text] · Website [text]

#### `/s/sy1/p/AUD-SY-TSHIRT` — تيشيرت تجريبي بخيارات (سوريا)
- Drew its content as a visitor (no session).
- Buttons (6): «قطعة واحدة 1 قطعة 25 USD» · «قطعتين 2 قطعة 45 USD 22.50 / قطعة» · «٣ قطع الأوفر 3 قطعة 60 USD 20.00 / قطعة» · «اختر المدينة أو الولاية» · «+ إضافة ملاحظة (اختياري)» · «تأكيد الطلب — 25 USD»
- Fields (6): العرض المختار [list] · الاسم الكامل * [text] · رقم الهاتف * [tel] · رقم هاتف بديل (اختياري) [tel] · العنوان * [text] · Website [text]
- API calls while loading: `POST /api/public/stores/sy1/cards 200`

#### `/s/sy1/cart` — السلة
- Drew its content as a visitor (no session).

#### `/s/sy1/checkout` — إتمام الطلب
- Drew its content as a visitor (no session).

#### `/s/sy1/pages/privacy` — الصفحة غير موجودة
- Answer: 404 as a visitor (no session).

#### `/s/sy1/thanks` — تم استلام طلبك
- Drew its content as a visitor (no session).

#### `/s/sy1/track` — تتبّع الطلب
- Drew its content as a visitor (no session).
- Buttons (1): «تتبّع الطلب»
- Fields (2): رقم الهاتف [tel] · رقم الطلب [text]

#### `/s/sy1/r/not-a-real-token` — تقييم الطلب
- Drew its content as a visitor (no session).

#### `/s/main` — هذه الصفحة غير متاحة الآن
- Answer: 404 as a visitor (no session).

#### `/v/krym-tjryby-swrya` — كريم تجريبي (سوريا)
- Drew its content as a visitor (no session).
- Buttons (2): «امسح بالكاميرا» · «تحقق» (shut)
- Fields (1): رمز القطعة [text]

#### `/v/krym-tjryby-swrya?code=AUD-CODE-0001` — كريم تجريبي (سوريا)
- Drew its content as a visitor (no session).
- Buttons (2): «امسح بالكاميرا» · «تحقق» (shut)
- Fields (1): رمز القطعة [text]
- API calls while loading: `POST /api/public/verify-product/oJqjcr53iPMn 200`

#### `/v/krym-tjryby-swrya?code=NOT-A-CODE` — كريم تجريبي (سوريا)
- Drew its content as a visitor (no session).
- Buttons (2): «امسح بالكاميرا» · «تحقق» (shut)
- Fields (1): رمز القطعة [text]
- API calls while loading: `POST /api/public/verify-product/oJqjcr53iPMn 200`

#### `/verify/<id>` — تأكد أن منتجك أصلي 100%
- Drew its content as a visitor (no session).
- Buttons (1): «تحقق الآن»

#### `/verify/<id>?code=AUD-CODE-0001`
- Drew its content as a visitor (no session).
- API calls while loading: `POST /api/public/verify-barcode/:id 200`

#### `/verify/p/oJqjcr53iPMn` — كريم تجريبي (سوريا)
- Answer: → /v/krym-tjryby-swrya as a visitor (no session).
- Buttons (2): «امسح بالكاميرا» · «تحقق» (shut)
- Fields (1): رمز القطعة [text]

#### `/s/sy1/pages/terms` — الشروط والأحكام
- Drew its content as a visitor (no session).

#### `/s/sy1/pages/refund` — سياسة الاستبدال والإرجاع
- Drew its content as a visitor (no session).

#### `/s/sy1/r/<id>.<signature>` — تقييم الطلب
- Drew its content as a visitor (no session).

#### `/lp/design-preview/cod-bold` — هذه الصفحة غير متاحة الآن
- Answer: 404 as a visitor (no session).

## 7. The API doors

The app has **no server actions** (`'use server'` appears nowhere in `src/`): every write is one of 749 API handlers in 517 `route.ts` files. The whole table — method and path, who is asked, the permission key, the scope the queries are narrowed by, the writes in the file, the screen that calls it — is [`map/api-routes.md`](map/api-routes.md).

| Who the door asks | Handlers |
|---|---|
| a session **and** the store context (`requireContext`: store and country from the signed cookie) | 512 |
| a session only (`requireAuth` / `requirePermission` / `requireCompanyTenant`) | 131 |
| nobody — public (the landing-page and storefront doors, health, the public media, sign-in) | 37 |
| a system key (`/api/v1/**`, Zaki Pages, the media buyer's feed) | 29 |
| a helper outside the file (read by hand, see the table's notes) | 17 |
| a signature or a secret in the path (webhooks: WhatsApp, Telegram, couriers) and the rest | 23 |

Doors that create an order (the «seven doors» of AGENTS.md plus the staff's): `POST /api/orders` (manual form, quick order) · `POST /api/orders/ai-intake` · `POST /api/orders/import` · `POST /api/public/landing-pages/[slug]/orders` · `POST /api/public/stores/[store]/orders` · `POST /api/v1/orders` · `POST /api/v1/landing/orders` (Zaki Pages) · the abandoned-cart converter (`POST /api/abandoned-carts/[id]/convert` and the job) · the Telegram inbound webhook · replacement and win-back creators. Each is mapped in [`map/intake.md`](map/intake.md) and [`map/orders.md`](map/orders.md).

The repository's own guard `src/lib/every-route-asks-who.test.ts` fails CI on a handler that asks nobody outside the public prefixes; the findings of this audit are not about a door that asks nobody but about doors that ask for the company and not for the **store** (A-123 … A-126, A-130), or for one key where two are needed (A-033, A-062).

## 8. The press pass — every button of every screen

A second Playwright pass, on a **throw-away copy** of the local database (so that pressing «حذف» or «إيقاف» harms nothing): on each of 92 screen addresses (the 64 registered screens, the detail pages, and the screens of three other roles) it pressed every enabled button once, at 1280 px and again at 390 px, recorded what opened (dialog: its title, fields and buttons; menu; navigation), every API call the press made, every page error, and re-loaded the screen after anything that changed it. Buttons repeated on every row of a table were pressed on the first row and counted. Script: [`proofs/runtime/press.mjs.md`](proofs/runtime/press.mjs.md).

| Width | Screens | Buttons pressed | Shut (disabled) | Dialogs opened | Menus | Navigations | Not reached by the click | Page errors | 5xx answers |
|---|---|---|---|---|---|---|---|---|---|
| 1280 px | 92 | 717 | 57 | 148 | 1 | 74 | 163 | 0 | 0 |
| 390 px | 92 | 696 | 55 | 150 | 1 | 78 | 137 | 0 | 0 |

**No press threw a page error and no door answered 5xx**, at either width.

**Presses that wrote at once, with no dialog and no question** (the ones that matter; theme buttons, «تحديث» and the like are left out):

| Screen | Button | Door | Finding |
|---|---|---|---|
| `/settings/geo` | «إيقاف مؤقت» / «تفعيل» on a store | `PATCH /api/geo/stores/:id` 200 | A-121 |
| `/ops/batches` | «إغلاق الشحنة — سُلّمت للشركة» | `PATCH /api/shipping-batches/:id` 200 | A-048 |
| `/confirmation/follow-up` | «إلى الطابور» | `POST /api/confirmation/postponed` 200 | A-023 |
| `/admin/jobs` | «شغّلها الآن» · «شغّلها كلَّها بالترتيب» | `POST /api/admin/jobs` 200 | noted in 03-decisions (one-press actions) |
| `/admin/users/<id>` | «أصدر رمز تفعيل» | `POST /api/users/:id/…` 200 | noted in 03-decisions |
| `/admin/profile` | «رجّع الأساس» (menu order) | `DELETE /api/nav/arrangement` 200 | low; her own setting |
| `/store/pages` | «صفحة جديدة» | `POST …/pages` 201 | creates a draft; harmless |
| several settings screens | «حفظ» live on a form nobody touched | `PUT` / `PATCH` 200 | part of A-119 (whole-object saves) |

**Refused on press (4xx), each read**: `/apps/store` «تثبيت» → 403 with a clear sentence · `/settings/ai` → `GET /api/settings/ai/system` 403 and `/growth/performance` «سكور الموظفين» → `commission-preview` 403 (A-131: a screen asks a door its own reader is refused) · `/growth/performance` a member's row → `GET /api/orders/confirmation/team/:id` 404 (the card opens with one read missing) · label printing 409, WhatsApp tests 400, the end-of-day report 400, a postponed row 409 (each a correct refusal of an empty or invented state) · `/products/<id>` «حفظ المقاسات والألوان» → 400, an artefact of the pass itself (an earlier press had added an empty option row; an untouched form saves 200 — 01-findings.md, Appendix A).

Per screen, the dialogs, navigations, one-press writes and unreached buttons are under the screen's heading in §6.

## 9. Appendices

| File | What it holds |
|---|---|
| [`map/orders.md`](map/orders.md) | the orders list, the order window card by card, quick order, AI intake, import, customers, change requests |
| [`map/confirmation.md`](map/confirmation.md) | «شغلي», «التوزيع», the queue and follow-up, the win-back list, the pull and its doors |
| [`map/rules.md`](map/rules.md) | the rules editor (simple and pro), its doors, the engine's entry points |
| [`map/shipping.md`](map/shipping.md) | preparation, new shipment, batches, tracking, returns, the courier doors |
| [`map/inventory.md`](map/inventory.md) | products, offers, sizes and colours, balances, manufacturing, movements, transfers, exits, counts (Arabic) |
| [`map/finance.md`](map/finance.md) | agents' custody, collection, matching, closing, wallets, expenses, commission, profit |
| [`map/intake.md`](map/intake.md) | every door an order enters by, WhatsApp, landing chats, Telegram, apps and webhooks |
| [`map/storefront.md`](map/storefront.md) | the storefront and landing-page staff screens, the public pages and their doors |
| [`map/admin.md`](map/admin.md) | settings, reports, the assistant, scheduled jobs, ads |
| [`map/security.md`](map/security.md) | sign-in, sessions, people and roles, and where a screen's key differs from its door's (Arabic) |
| [`map/frontend.md`](map/frontend.md) | the shell, the kit, hooks, polling loops, client caches |
| [`map/api-routes.md`](map/api-routes.md) | every API handler |

The appendices name findings by the id their auditor gave them (`orders-03`); the table that turns those into A-ids is Appendix B of [01-findings.md](01-findings.md) and the ids were also rewritten in place where they appear.

