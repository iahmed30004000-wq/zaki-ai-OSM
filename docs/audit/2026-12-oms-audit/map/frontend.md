# frontend — map of the shared client layer (cross-cutting)

Scope: the machinery every screen stands on (shell, kit, client fetch layer, context cookie, polling, client storage) —
not the business screens themselves (other auditors). nothing was run but
single vitest files from my own folder. Labels are quoted as drawn.

## 0. Layers (who wraps whom)

```
src/app/layout.tsx                      <html lang="ar" dir="rtl">  (fonts, manifest link)
└ src/app/(system)/layout.tsx           AppProvider(initialUser from the session) · PreviewBanner · SystemFrame [data-sys-theme]
  ├ /login /register /forgot-password /reset-password /pending /no-access /entry   (outside the shell)
  └ src/app/(system)/(shell)/layout.tsx  requireShellContext() → store, country, currency (SERVER, once per full load / router.refresh)
      ConfirmProvider → ToastProvider → <Shell> + <AiDock> (if `ai.use`)
      └ src/components/shell/Shell.tsx   BulkProvider → StoreCurrencyProvider(code = store.country.currencyCode)
                                         → NotificationsProvider → ScreenGuideProvider
           OfflineWatch · Sidebar (md+) · Header · InstallAppStrip · TryTheNewLook · HubTabs · {page}
           · MobileNav (<md) · FirstRunTour · NotificationCards · CommandPalette · Watermark · IdleGuard
```

Decisive facts for everything below:
- **Store/country context = one signed httpOnly cookie `salesflow_ctx`** (`src/lib/geo-context.ts:22,91-95`, 30 days,
  `sameSite=lax`) — per BROWSER, not per tab. Every business API resolves the store with `requireContext()`
  (`geo-context.ts:388-390` reads the cookie). The shell's store name / currency are server-rendered props
  (`(shell)/layout.tsx:20,54,57`) and are refreshed only by a full load or `router.refresh()`.
- **Client fetch layer** `src/lib/api-client.ts`: `apiFetch` = fetch + 15 s abort (`:12,46` → throws
  «انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.») + 401 → `window.location.href='/login'` (or `/login?replaced=1`, `:60`)
  + 400 `CONTEXT_REQUIRED|STORE_REQUIRED` → `window.location.href='/entry'` (`:71-72`). `apiJson` = `apiFetch` + throw
  `Error(errorAr||error||HTTP n)`. No retry, no `Idempotency-Key`, no return URL.
- **Kit**: `Button` holds itself busy only while an `onClick` that RETURNS a promise is pending (`type="submit"` and
  `onClick={() => void f()}` are not held). `Modal` closes on backdrop click (`Modal.tsx:243`) and on Escape
  (`:103-104`, one `window` listener PER open modal) with no dirty check. `Confirm` = one `ConfirmProvider` for the whole
  shell (confirm / ask / tell), itself a `Modal`. `Toast`: «done» leaves after 4 s (9 s with an action), failures stay; max 4.
- **Next.js caching** (16.3.4, `cacheComponents` off, read from `node_modules/next/dist/docs/`): `fetch` and Route
  Handlers are not cached by default; client router cache `staleTimes.dynamic` = 0. Greps over `src/`:
  `unstable_cache` / `'use cache'` / `cacheLife` / `cacheTag` / `revalidateTag` = 0 hits; `revalidatePath` = 1
  (`src/lib/landing-cache.ts:42`); `export const revalidate` = 1 (`src/app/lp-cached/[slug]/page.tsx:15`, 60 s — the public
  cached landing page, storefront's area); 23 × `dynamic = 'force-dynamic'` (health, webhooks, pulse, media, `/s/**`,
  `/lp/[slug]`, `/v`, `/verify`). **The internal system has no server data cache at all**; every staleness below is
  client state. `next.config.ts`: `output:'standalone'`, `deploymentId` (a tab from an older build does a full load on
  its next navigation), no `staleTimes`. Service worker `public/sw.js` (v4): never touches non-GET or `/api/`; cache-first
  only for `/_next/static/`, fonts, icons; navigations network-first (20 s) → `/offline.html`.

## 1. Top bar — `src/components/shell/Header.tsx` (every shell screen; no permission of its own)

| Control (as drawn) | What it does | Notes |
|---|---|---|
| IconButton «القائمة» (`md:hidden`) | opens the phone drawer of the Sidebar | phone only |
| Store chip «{country} · {store}» → link, title «تبديل البلد أو المتجر» | `<Link href="/entry?change=1">` | drawn as a link only when `canSwitch` (`countries>1 || stores>1`) |
| Search trigger «ابحث، انتقل، أو نفّذ» + `Ctrl K` | opens CommandPalette | everybody |
| InstallAppButton (aria «تثبيت التطبيق») | PWA install prompt / iOS instructions | when installable |
| ShiftChip «استلمت» / «في الدوام · {مدة}» → «أنهي الدوام؟» / «سلّمت» | `GET /api/attendance/mark` (state) · a second `apiJson('/api/attendance/mark', …)` write for CHECK_IN / CHECK_OUT (`ShiftChip.tsx:47`; method/body not read) | `src/components/attendance/ShiftChip.tsx`; two presses to check out |
| MyWork chips (3 on a desk, 1 on a phone) | links to her work screens; figures from `GET /api/me/work` | poll 60 s — table §7 |
| NotificationBell (label «الإشعارات» / «N إشعار غير مقروء») | panel: «تعليم الكل كمقروء» → `PATCH /api/notifications {markAllRead:true}`; a row → `PATCH {notificationId}` then `router.push(link)` | list from NotificationsProvider |
| Name → `/admin/profile` («الملف الشخصي») | link | |
| IconButton «تسجيل الخروج» (md+) | `signOut('manual')` → `POST /api/auth/logout` → `forgetDock()`, `forgetContactLines()` → `/login` | phone: in the «المزيد» sheet |

## 2. Sidebar (md+) — `src/components/shell/Sidebar.tsx`

Groups come from `src/lib/route-registry.ts` `NAV` filtered by the user's permissions and arranged by the saved
arrangement (`/api/nav/arrangement`). Nine groups (hub kind in brackets; a `tabs`/`cards` group is ONE line that opens
its first permitted screen, `HubTabs` draws the pills above the page):

- **اليوم** [loose]: `/dashboard` «لوحة التحكم» (dashboard.view)
- **الطلبات** [tabs]: `/orders` «الطلبات» (orders.view) · `/abandoned-carts` «زبائن ما كمّلوا» (orders.view) · `/customers` «العملاء» (customers.view|view_basic) · `/growth/telegram/orders` «طلبات تلجرام» (telegram.view) · `/growth/whatsapp/inbox` «صندوق الواتساب» (whatsapp.view) · `/growth/landing-chats` «رسائل اللاندينج» (whatsapp.view)
- **التأكيد** [tabs]: `/confirmation/mine` «شغلي» (confirmation.work|pull) · `/confirmation/queue` «الطلبات الجديدة» · `/confirmation/distribution` «التوزيع» · `/confirmation/follow-up` «المتابعة» (confirmation.supervise) · `/confirmation/winback-list` «قايمة الاسترجاع» (confirmation.work)
- **الشحن** [tabs]: `/ops/preparation` «التجهيز» (ops.prepare) · `/ops/shipments/new` «إنشاء شحنة» (ops.ship) · `/ops/batches` «دفعات الشحن» (ops.batches) · `/ops/tracking` «متابعة الشحن» (ops.track) · `/ops/returns` «المرتجعات» (ops.returns)
- **المخزون والمنتجات** [tabs]: `/products` · `/inventory/balances` · `/manufacturing` · `/inventory/movements` · `/inventory/transfers` · `/inventory/exits` · `/inventory/counts`
- **المال** [tabs]: `/finance/agents` · `/finance/collection` · `/finance/matching` · `/finance/closing` · `/finance/wallets` · `/finance/transfers` · `/finance/profit` · `/settings/commission` · `/finance/rules`
- **التقارير** [tabs]: `/growth/performance` · `/growth/campaigns` · `/growth/intelligence` · `/growth/bench` · `/assistant`
- **واجهة المتجر** [loose]: `/store` · `/store/landing-pages`
- **الإدارة** [cards]: `/settings` (hub page of cards) + 23 screens (`/settings/*`, `/confirmation/rules` «محرر القواعد», `/apps/*`, `/admin/*`, `/control/*`), `/admin/profile` «الملف الشخصي» (no permission)

Controls: group heading (folds; open set in `localStorage osm.sidebar.open`) · pin (`osm.sidebar.pinned`) · rail toggle
(cookie, also the palette command «اطوِ القائمة إلى شريط» / «وسّع القائمة») · «رتّب القائمة» → `/admin/profile#menu-order` ·
«اعرض كل القوائم» / «اطوِ القوائم» · badges: unread notifications per route (`useNotifications().byRoute`) and new
abandoned carts (`useNewCartsCount`, only if the carts path is drawn).

## 3. Phone bar and «المزيد» sheet — `src/components/shell/MobileNav.tsx` (`md:hidden`)

- Bottom bar (`<nav aria-label="التنقل">`): **4 slots** (`BOTTOM_SLOTS = 4`, `src/lib/mobile-nav.ts`) = the first four of
  the user's permitted routes ranked by `PHONE_ORDER` (`/confirmation/mine`, `/confirmation/queue`, `/ops/preparation`,
  `/ops/tracking`, `/orders`, …) or the user's own saved slots; each a `<Link>` icon over a truncated label; + the fifth
  cell «المزيد» (`aria-expanded`).
- «المزيد» sheet (`role="dialog" aria-label="كل الشاشات"`): backdrop closes; IconButton «إغلاق»; every remaining group
  (hub groups as one line, others as heading + links); «الملف الشخصي» → `/admin/profile`; InstallAppLine; «تسجيل الخروج»
  → `signOut('manual')`. Hidden while a bulk selection is active (`useBulkActive`).
- Phone differences elsewhere in the shell: header shows 1 MyWork chip; palette is full-screen with its own «إغلاق»;
  `Modal side="center"` becomes a bottom sheet (`items-end`, `max-h-[90dvh]`) — the strip above it is backdrop.

## 4. Command palette — `src/components/shell/CommandPalette.tsx` (Ctrl/Cmd+K, header trigger)

- On open: `GET /api/palette` → `{facts[], may{pull, people, wide, today, create[]}}`. Panel «المتجر الآن» / «عملك الآن»:
  counters with their rule, each a button → its list.
- Input (aria «ابحث أو انتقل أو نفّذ»); ≥2 letters, 220 ms settle: `POST /api/palette {q}` (counters · people · products);
  records only for `SUPER_ADMIN` (`canSearchRecords`): `GET /api/orders?q=…&limit=6` (plain `fetch`).
- Row groups: «أرقام» · «سجلات» → `/orders?q=` · «الموظفون» → `/admin/users/:id` · «المنتجات» → `/products/:id` ·
  «شاشات» (registry) · «+ أنشئ» (server-drawn `may.create`, links with `?new=`) · «أفعال»:
  - «اسحب الطلب التالي» (if `may.pull`) → `POST /api/confirmation/pull` (confirmation.pull) → `/confirmation/mine`; refusal written in the box. **No busy guard** (finding A-031).
  - «لخّصلي اليوم» (if `may.today`) → `POST /api/palette/today`.
  - «تبديل المتجر أو البلد» (if `canSwitchStore`) → `/entry?change=1`.
  - «اطوِ القائمة إلى شريط» / «وسّع القائمة» · «تسجيل الخروج».
- Keys: ↑ ↓ Enter Esc; backdrop click closes.

## 5. Store / country switch

- `/entry` — `src/app/(system)/entry/page.tsx` + `src/components/shell/EntryPicker.tsx` (any signed-in user; lists only
  the countries/stores the user reaches): «اختر البلد» → «اختر المتجر» · «تغيير البلد» · «إضافة بلد» → `POST /api/geo/countries`
  · «إضافة متجر» → `POST /api/geo/stores` (geo.manage). Choosing → `POST /api/context {countryId, storeId}` (sets the
  cookie) → `forgetWhatsappHereView()` → `router.replace('/')` + `router.refresh()`.
- `EditingStoreBar` (storefront screens, «عم تعدّل: …», select «بدّل المتجر») → `POST /api/context` → `window.location.reload()`.
- `StoresScreen` card «افتح» → `POST /api/context` then navigates (`StoresScreen.tsx:185`).
- Nothing tells ANOTHER open tab that the cookie changed (no `BroadcastChannel`, no `storage` listener, no store id in
  any request) — finding A-123.

## 6. Other shell pieces

| Piece | File | Controls / behaviour |
|---|---|---|
| Notification cards | `shell/NotificationCards.tsx` | up to 5 arriving cards; «إخفاء الكل (n)»; per card IconButton «أخفِ {title}»; press → markRead + open link |
| Assistant bubble | `components/ai/AiDock.tsx` (only `ai.use`) | floating button (aria «افتح المساعد الذكي»); panel: «ابدأ محادثة جديدة» · «تصغير» · «إغلاق ومسح»; suggested questions; input «اكتب سؤالك…» + «إرسال» → `POST /api/ai/chat` (plain fetch); last 40 messages in `sessionStorage zaki_ai_dock:<userId>` |
| Offline banner | `shell/OfflineWatch.tsx` | «لا اتصال. لا شيء يُحفَظ الآن…»; registers `/sw.js` in production |
| Idle guard | `shell/IdleGuard.tsx` | 20 min idle (`IDLE_LIMIT_MS`) → 60 s warning with one Button → `signOut('idle')` → `/login?idle=1`; activity stamp in `localStorage salesflow.lastActive` (shared by tabs); call time credited (`ON_CALL_KEY`) |
| Watermark | `shell/Watermark.tsx` | viewer + time, re-drawn every 60 s; not for SUPER_ADMIN |
| First-run tour | `shell/FirstRunTour.tsx` | 4 cards «التالي» / «خلصت» / «ما بدي أشرح مرة ثانية» → `PATCH /api/profile/tour` |
| New look offer | `shell/TryTheNewLook.tsx` | `PATCH /api/profile/theme` → `router.refresh()` |
| Screen guide | `shell/ScreenGuide.tsx` | IconButton «اشرح لي هذه الشاشة» → Modal with the route's steps |
| Preview-as | `shell/PreviewAs.tsx` + PreviewBanner | select «مين بدك تعاين؟» → `POST /api/preview`; end → `DELETE /api/preview` |
| Bulk bar | `shell/BulkBar.tsx` | `aria-label="إجراءات على المحدَّد"`; replaces the phone bar while a selection is active |
| Hub pills | `shell/HubTabs.tsx` | pills of the group's permitted screens (unread badge from `byRoute`), «← {group}» back link for `cards` hubs, «التالي: {label}» |

Error / empty / forbidden pages:
- `src/app/(system)/error.tsx` — «تعذّر فتح هذه الشاشة» · «حدث خطأ أثناء تحميل الشاشة. الخطأ من النظام لا من عملك…» ·
  «لم يُحفَظ شيء من هذه الشاشة. إن كنت في منتصف إجراء، أعِده بعد فتحها من جديد.» · link «العودة إلى شاشتك الأولى» (`/`) ·
  Button «أعد المحاولة» (`retry()`); `reloadOnceForStaleBuild` → one `location.reload()` per 10 min on a chunk error
  (`sessionStorage zaki:stale-build-reloaded-at`). The cause is only in `console.error` (+digest).
- `src/app/error.tsx`, `global-error.tsx` → `NeutralError` «تعذّر فتح هذه الصفحة» (public surfaces).
- `src/app/(system)/not-found.tsx` — «الصفحة غير موجودة» · link `/`. `src/app/forbidden.tsx` — «لا تملك صلاحية لهذه الشاشة» · link `/`.
- `(shell)/loading.tsx` — skeleton. `/login` (no `next`/return parameter; `?idle=1`, `?replaced=1`, `?suspended=1` sentences),
  `/pending`, `/no-access`.
- `src/proxy.ts`: no session → `redirectTo(req,'/login')` (`:302,309`), suspended → `/login?suspended=1`, pending →
  `/pending`; no return URL is carried.

## 7. Every polling loop (client)

| Loop | File:line | Period | Target | Client | Hidden tab | Overlap guard |
|---|---|---|---|---|---|---|
| Notifications (bell, cards, sidebar/hub badges) | `shell/NotificationsProvider.tsx:75,144` | 60 s + on return (≥15 s gap) | `GET /api/notifications` | plain `fetch` + `pollSignal()` 15 s | skipped | `pollGate` |
| Header work chips | `shell/MyWork.tsx:31,77` | 60 s + on return (≥15 s) | `GET /api/me/work` | plain `fetch` + `pollSignal()` | skipped | `pollGate` |
| «Who am I» / permissions | `context/AppContext.tsx` (`useLiveRefresh`, initial:false) | on return, ≥60 s gap | `GET /api/auth/me` | plain `fetch` + `pollSignal()` | n/a | gap |
| New abandoned carts (sidebar badge) | `hooks/useNewCartsCount.ts:7,39` | 60 s | `GET /api/abandoned-carts/summary` | **`apiFetch`** (redirects on 401/400) | skipped | in-flight flag |
| Pull panel / queue numbers (agent desk, queue screen) | `confirmation/PullPanel.tsx:127` | 30 s + on return | `GET /api/confirmation/queue` | **`apiJson`** | skipped (`useLiveRefresh`) | `pollGate` |
| Orders list | `screens/OrdersScreen.tsx:352` | 30 s + on return | `GET /api/orders?…` | **`apiFetch`** | skipped | `pollGate` (loader returns a promise) |
| Dashboard analytics | `screens/DashboardScreen.tsx:140` | 30 s | `/api/analytics…` | **`apiFetch`** | skipped | `pollGate` |
| Dashboard daily chart | `dashboard/DailyChart.tsx:91` | 30 s | analytics daily | **`apiFetch`** | skipped | `pollGate` |
| Dashboard «work today» | `dashboard/WorkToday.tsx:64` | 60 s | work-today door | **`apiFetch`** | skipped | `pollGate` |
| Agents strip (distribution) | `confirmation/distribution/strip/AgentsStrip.tsx:142` | 60 s | distribution agents | **`apiJson`** | skipped | `pollGate` |
| Queue health link / board | `confirmation/distribution/QueueHealthLink.tsx:37` · `screens/QueueHealthBoard.tsx:44` | 120 s | queue health | **`apiJson`** | skipped | `pollGate` |
| Leads lane | `screens/LeadsLane.tsx:69` | 120 s | leads | **`apiJson`** | skipped | `pollGate` |
| WhatsApp inbox | `screens/WhatsAppInboxScreen.tsx:283-290` (`lib/inbox-pace.ts:15,17`) | 5 s, 15 s after a quiet minute | conversations + open thread | plain `fetch` | skipped | `useLiveRefresh` (known RV182) |
| Landing chats | `screens/LandingChatsScreen.tsx:111` | 5 s / 15 s | landing chats | via `useLiveRefresh` | skipped | same |
| «شغلي» my-day slot | `screens/confirmation/shughli/useMyDay.ts:8` | 2 min slot key | my-day door | `apiJson` | — | keyed |
| Call-proof poll (order window, only while `NO_OPENED`) | `orders/ConfirmationActions.tsx:49,166` | 12 s | attempts of the open order | `apiFetch` | skipped | — |
| Order lock heartbeat (order window in edit) | `hooks/useOrderOwnership.ts:69` (`lib/lock-config.ts:5-8`) | 45 s (lock 5 min) | `PUT /api/orders/:id/lock` | `apiFetch` | paused, renewed on return | — |
| Contact-line outbox | `lib/contact-line.ts:304` | 5 s while lines wait | contact lines door | fetch keepalive | — | — |
| Call-outcome outbox / clocks | `confirmation/useCallOutcome.ts:249` · `CallOutcomeSheet.tsx:248` · `useCallProofClock.ts:23` · `shughli/CallTracker.tsx:92` | 1 s tickers (no request) / outbox retry | outcome door | `apiJson` | — | known RV1121–RV1134 |
| Idle guard | `shell/IdleGuard.tsx:63,66,231` | tick 5 s, stamp write ≤ every 10 s | none (localStorage) | — | — | — |
| Display tickers (no request) | `ui/Elapsed.tsx:59` 30 s · `OrderDetailModal.tsx:152` 30 s · `Watermark.tsx:37` 60 s · `ConfirmationActions.tsx:181` 1 s | — | — | — | — | — |
| Everything else on return | 64 `useLiveRefresh(...)` call sites (`src/hooks/useLiveRefresh.ts`) incl. every `usePagedList` | on `visibilitychange` / window `focus` / `online`, ≥3 s gap | the screen's own list | mostly `apiJson` | — | `pollGate` when the loader returns its promise |

`src/lib/poll-timeout.ts` states the rule for background polls: «They stay plain `fetch`, deliberately: `apiFetch` sends
the tab to the sign-in or the store picker on a 401/400, which is right for a press and wrong for a request nobody made,
that would throw away whatever is being typed.» The rows marked **bold** do not follow it (finding A-134).

## 8. Every client cache / storage key (system side)

No module-scope data cache exists on the system side: `usePagedList`, `useProducts`, `useRegions` keep per-component
state (a screen remount re-reads). What persists:

| Key | Storage | Written by | Namespaced by | Holds |
|---|---|---|---|---|
| `salesflow_ctx` | cookie, httpOnly, 30 d | `POST /api/context` | user (signed) — **per browser, all tabs** | countryId + storeId |
| session cookie | cookie, httpOnly | login | — | JWT |
| sidebar rail | cookie | `lib/sidebar-rail.ts` | browser | folded/expanded |
| `osm.sidebar.open`, `osm.sidebar.pinned` | localStorage | `shell/Sidebar.tsx:91-158` | browser (not user) | open groups, pin |
| `osm.views.<screen>` | localStorage | `ui/SavedViews.tsx:43-65` | screen only (**not user/store/company**) | ≤8 named filter queries (`orders`, distribution list) |
| `campaigns.view` | localStorage | `growth/CampaignsBoard.tsx:78,84` | browser | board/list choice |
| `ops-warehouse:<userId>` | localStorage | `ops/WarehousePicker.tsx:25-44` | user (validated against the offered list on read) | chosen warehouse id |
| `osm.confirmation.pendingCall`, `osm.confirmation.outbox` | localStorage | `lib/call-outcome.ts:211-303` | entries carry `userId` and are filtered by it; **not by store** | a call in progress / outcomes waiting to be sent (order ids, no customer data) |
| `salesflow.lastActive`, on-call key | localStorage | `shell/IdleGuard.tsx`, `lib/exposure.ts:113` | browser | activity stamps |
| label size | localStorage | `labels/LabelSize.tsx:70,163` | browser | label format |
| matching pin | localStorage | `screens/finance/MatchingScreen.tsx:138,145` | browser | pinned statement |
| geo explain, install «later», new-look answered | localStorage | `GeoSettingsScreen.tsx:85`, `InstallApp.tsx:205`, `TryTheNewLook.tsx:39` | browser | dismissals |
| rules-editor workspaces / panel layout / mode | localStorage | `confirmation/rules-editor/pro/workspaces/**`, `pro/panels/usePanelLayout.ts:10`, `shell/mode.ts` | browser | editor layout, view workspaces, «بسيط/محترف» choice (whether the rules draft itself is stored was not read) |
| `zaki_ai_dock:<userId>` | sessionStorage | `ai/AiDock.tsx`, `lib/dock-memory.ts` | user, tab | last 40 assistant messages; cleared at sign-out |
| contact lines | sessionStorage | `lib/contact-line.ts:135,156` | tab; cleared at sign-out | contact lines waiting to land |
| tour skipped | sessionStorage | `shell/FirstRunTour.tsx:106,114` | user | flag |
| report range | sessionStorage | `lib/report-range.ts` | tab | last chosen range |
| `zaki:stale-build-reloaded-at` | sessionStorage | `lib/stale-build.ts:52,54` | tab | last forced reload |
| `zaki.recent.<storeSlug>` | localStorage (storefront) | `lib/recently-viewed.ts` | store slug | shopper's recently viewed |

## 9. Shared hooks and helpers (what each guarantees)

| File | Guarantee / gap |
|---|---|
| `src/hooks/usePagedList.ts` | per-instance rows, 250 ms debounce, latest-wins `seq`, re-read on return; an error keeps the rows |
| `src/hooks/useLiveRefresh.ts` | reload on `visibilitychange`/`focus`/`online` (≥3 s gap), optional `everyMs` timer skipped while hidden, gate only if the loader returns a promise |
| `src/hooks/useProducts.ts` | `GET /api/products` (no limit → the whole catalogue) once per mounted component; **a failed read is swallowed and never retried** (finding A-017) |
| `src/hooks/useRegions.ts` | once per mount |
| `src/hooks/useOrderOwnership.ts` | lock acquire/renew/release; heartbeat 45 s |
| `src/hooks/useCan.ts`, `useMayOpen.ts`, `useIsPhone.ts` (`max-width: 767.98px`), `useCreateIntent.ts` (`?new=`), `useDeliveryEta.ts` (500 ms debounce) | — |
| `src/lib/numeric-input.ts` | server door grammar `^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$` — exponent accepted, Arabic-Indic digits refused at money/quantity doors |
| `src/lib/format.ts`, `src/lib/local-day.ts` | dates formatted and day keys computed in the BROWSER's zone; `local-day.ts` forbids `toISOString().slice(0,10)` as «today» — 21 client lines still use it (finding A-115) |
| Guard tests | `src/lib/touch-targets.test.ts` (44px heights, aria-label with tooltip), `src/lib/the-frontend-invariants.test.ts` (no money arithmetic in screens), `src/lib/bare-fetch-ratchet.test.ts` (bare fetch only goes down), `one-table.test.ts` (shared `Rows`), `western-digits.test.ts` |

## 10. API routes touched by the shell

| METHOD path | Route file | Permission | Writes | UI caller |
|---|---|---|---|---|
| GET /api/auth/me | `src/app/api/auth/me/route.ts` | session | — | AppContext |
| POST /api/auth/logout | `api/auth/logout/route.ts` | session | ends session, audit | `lib/sign-out.ts` |
| GET/POST /api/context | `api/context/route.ts` | session (+ reach of the country/store) | context cookie | EntryPicker, EditingStoreBar, StoresScreen |
| GET/PATCH /api/notifications | `api/notifications/route.ts` | session | read flags | NotificationsProvider |
| GET /api/me/work | `api/me/work/route.ts` | session | — | MyWork |
| GET /api/abandoned-carts/summary | `api/abandoned-carts/summary/route.ts` | orders.view | — | useNewCartsCount |
| GET/POST /api/palette · POST /api/palette/today | `api/palette/**` | session; answers scoped by permission | — | CommandPalette |
| POST /api/confirmation/pull | `api/confirmation/pull/route.ts` | confirmation.pull | claims an order | PullPanel, CommandPalette |
| GET/POST /api/attendance/mark | `api/attendance/mark/route.ts` | session | attendance mark | ShiftChip |
| PATCH /api/profile/theme · /api/profile/tour | `api/profile/**` | session | profile | TryTheNewLook, FirstRunTour |
| GET/POST/DELETE /api/preview | `api/preview/route.ts` | preview permission | preview cookie | PreviewAs |
| POST /api/ai/chat | `api/ai/chat/route.ts` | ai.use | — | AiDock |
| GET/POST /api/nav/arrangement | `api/nav/arrangement/route.ts` | session / roles | menu arrangement | MenuOrderCard |
| POST /api/geo/countries · /api/geo/stores | `api/geo/**` | geo.manage | country / store | EntryPicker, GeoSettingsScreen |

(Permission column from the route registry and the callers' own notes; the route files of rows other than
`/api/context`, `/api/confirmation/pull` and `/api/orders` were not opened — see «ما لم أقرأه» in findings.md.)
