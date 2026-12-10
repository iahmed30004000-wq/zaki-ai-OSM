# Findings — Store walls, permissions and audit trail

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **10 findings** — 4 عالي · 1 متوسط · 5 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-123](#a-123) | عالي | The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules | run in the local app + failing test + code read | [F-08](../02-fix-plan.md#f-08) |
| [A-124](#a-124) | عالي | «رسائل اللاندينج»: the staff doors list and answer the conversations of every store and country of the company; the store she stands in is never asked | failing test | [F-12](../02-fix-plan.md#f-12) |
| [A-125](#a-125) | عالي | A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id | run in the local app + failing test | [F-12](../02-fix-plan.md#f-12) |
| [A-126](#a-126) | عالي | A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it | failing test | [F-12](../02-fix-plan.md#f-12) |
| [A-127](#a-127) | متوسط | The audit log drops every row of an account that has no company — the platform's super admin: sign-in, sign-out, two-factor, passkey, password reset | run in the local app | [F-47](../02-fix-plan.md#f-47) |
| [A-128](#a-128) | منخفض | «موظف جديد» and «تغيير الدور» cannot finish without `roles.view`, and the roles list comes up empty without saying why | code read (independently re-read: confirmed) | [F-47](../02-fix-plan.md#f-47) |
| [A-129](#a-129) | منخفض | An app's webhook address is checked for «https://» and nothing else: the worker will post to an address inside the server's own network and show the answer's code | code read (independently re-read: confirmed) | [F-47](../02-fix-plan.md#f-47) |
| [A-130](#a-130) | منخفض | `PATCH /api/reviews/[id]` is fenced by the company, not the store: a supervisor of one store publishes or hides a review of another store if she knows its id | code read (independently re-read: confirmed) | [F-12](../02-fix-plan.md#f-12) |
| [A-131](#a-131) | منخفض | Five screens ask a door that always refuses their own reader (403), and say nothing | run in the local app | [F-47](../02-fix-plan.md#f-47) |
| [A-132](#a-132) | منخفض | «البلدان والمتاجر» on an employee's card can be narrowed for a manager, and changes nothing: whoever holds `geo.manage` enters every country | run in the local app | [F-47](../02-fix-plan.md#f-47) |

---

<a id="a-123"></a>
## A-123 — The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Store walls, permissions and audit trail |
| Class | tenancy |
| Proof | run in the local app + failing test + code read |
| Closed by | [F-08](../02-fix-plan.md#f-08) |
| Found as | `admin-03` · `frontend-04` · `rules-04` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and write goes to the other store

**Where**

`src/lib/geo-context.ts:89-97` (`contextCookieOptions`: `path: '/'`) · `:388-393` (`requireContext` reads the store ONLY from that cookie) · `src/components/shell/EntryPicker.tsx:75-96` (`POST /api/context` then `router.replace('/'); router.refresh()` in that tab) · `src/components/shell/EditingStoreBar.tsx:57-62` (`POST /api/context` then `window.location.reload()`) · `src/app/(system)/(shell)/layout.tsx:20,54,57` (store name and currency drawn once on the server) · no request carries the store its screen was drawn for, and nothing re-reads the context on focus (focus/visibility listeners exist only in `IdleGuard`, `MyWork`, `NotificationsProvider`, `ThemeDecor`) · writes that take the store from the cookie: `src/app/api/growth/campaigns/route.ts` POST, `src/app/api/settings/ad-accounts/route.ts` POST, `src/app/api/orders/route.ts:197`

**What happens**

switching store in tab B changes the cookie for tab A too. Tab A still shows «متجر أ · JOD» in the header; its dashboard poll (30 s) starts drawing store B's figures under store A's name and currency; «حملة جديدة» or «اربط الحساب» from tab A is written into store B. A row of store A edited from tab A is looked up in store B (`inStore(companyId, storeId)`).

**What should happen**

a screen drawn for a store reads and writes that store, or is told at once that the store changed.

**Steps to reproduce**

1. A user with two stores (owner/supervisor). 2. Tab A: `/dashboard` on «متجر أ». 3. Tab B: header chip «تبديل البلد أو المتجر» → «اختر المتجر» → «متجر ب». 4. Tab A, no reload: within 30 s the three tiles are store B's, the header still says «متجر أ». 5. Tab A → «الحملات» → «حملة جديدة» → «أنشئ الحملة»: the campaign appears only in store B.

**Proof**

code-proof —
`geo-context.ts:391` `const sel = await readSelection(user.id, jar.get(CONTEXT_COOKIE)?.value);`
`geo-context.ts:94` `path: '/',`
`EntryPicker.tsx:88-89` `router.replace('/'); router.refresh();`
`layout.tsx:54` `storeName: store.name,` · `:57` `currencyCode: store.country.currencyCode,`
`campaigns/route.ts` POST `data: { companyId, storeId, name: input.name, …` (the `storeId` of `requireContext`).

**Who is hurt**

owner and supervisors (comparing two stores in two tabs — the natural way — they read one store's numbers under the other's name and currency), money (an ad account or campaign attached to the wrong store charges its spend there).

**Confidence** — high on the mechanism (three files); medium on order creation specifically (a product of store A is probably refused in store B — the orders auditor's door). A two-tab browser run would raise it.

**Backlog** — none found

**Also found as `frontend-04`** — *Two tabs, one context cookie: after the store is switched in another tab, this tab still names the old store while every read and every write goes to the new one*

- Where: - `src/lib/geo-context.ts:22` (`CONTEXT_COOKIE = 'salesflow_ctx'`), `:89-96` (httpOnly, 30 days — one per browser, not per tab), `:388-391` (`requireContext()`: `const jar = await cookies(); const sel = await readSelection(user.id, jar.get(CONTEXT_COOKIE)?.value);` — the only source of the store for a request)
  - three doors that switch, each caring for its own tab only: `src/components/shell/EntryPicker.tsx:79-89` (header chip → `/entry?change=1` → `router.replace('/'); router.refresh()`), `src/components/shell/EditingStoreBar.tsx:57-62` («بدّل المتجر» on `/store/*` → `window.location.reload()`), `src/components/screens/StoresScreen.tsx:175-200` (its own note: «the selection lives in a cookie that the server reads while rendering, and a client-side transition would arrive at the new screen with the old store still in context»); server `src/app/api/context/route.ts:58-61`
  - what goes stale: `src/app/(system)/(shell)/layout.tsx:20,54-57` (store name, country, `currencyCode` are server-rendered props of the shell; a client navigation does not re-run a shared layout), `src/components/shell/EditingStoreBar.tsx:37-48` («عم تعدّل: <المتجر>» reads `/api/context` once, on mount — the bar that exists so that «the seller always knows» which store a `/store/*` save lands in), `src/context/AppContext.tsx:37-52` (the «who am I» re-read compares the USER only: no store, no country), `:184` (`router.refresh()` only after a 401 emptied the screen)
  - what follows the cookie at once: every list re-read on `visibilitychange`/`focus` (`src/hooks/useLiveRefresh.ts`, `src/hooks/usePagedList.ts`) and every write, e.g. `src/app/api/orders/route.ts:197` (`const { user, companyId, storeId, countryId, country, storeOrderPrefix } = await requireContext();`)
  - no cross-tab signal for the context: `grep -rn "BroadcastChannel\|addEventListener('storage'" src` → only `labels/LabelSize.tsx:139`, `shell/IdleGuard.tsx:145`, `confirmation/useCallOutcome.ts:184`, `storefront/CartLink.tsx:39`.
- What that auditor saw: tab A was drawn under store S1. The person (an owner or manager who reaches two stores — the switch is offered exactly to them) chooses S2 in tab B. Tab A's header and hub keep saying S1; on its next focus its lists hold S2's rows; «طلب جديد» in tab A reads its governorates and products with the new cookie and creates the order in S2 with S2's prefix — under a header that says S1. On `/store/*` the bar keeps naming S1 while a save lands in S2.
- Proof: code-proof — the chain above; decisive lines `geo-context.ts:390-391`, `(shell)/layout.tsx:54` (`storeName: store.name,` rendered once), `AppContext.tsx:39-52` (no store in the signature).
- Backlog: none found (`grep -n "تبويبين\|two tabs\|salesflow_ctx" BACKLOG_P2.md DEFERRED.md`: nothing).

**Also found as `rules-04`** — *the store was changed in another tab: «احفظ» writes store A's whole draft as store B's rules*

- Where: src/lib/geo-context.ts:22 (`CONTEXT_COOKIE = 'salesflow_ctx'` — one per browser) → src/components/shell/EntryPicker.tsx:79-96 and EditingStoreBar.tsx:57-62 (PUT /api/context, then only THAT tab navigates) → door.ts:17 (the save's body has no store) → rules-engine/route.ts:226 (`storeId` = `requireContext()`), :88 (`PutBody` is a strict object with no store) → useEngineEditor.ts:212 (re-reads the door, whose answer names `rulesEngine.storeId` — route.ts:168 — and compares only `savedAt`).
- What that auditor saw: with the editor open on store A, the owner picks store B in a second tab, comes back and presses «احفظ»: store B's rules, plans and assignments (and the switches the draft carries) are replaced by store A's draft. Toast «انحفظ» plus the misleading «حدا حفظ قبلك…». The audit row is on store B.
- Proof: test-proof (real `useEngineEditor`; `apiJson` stand-in with two stores behind one cookie):
  ```
  × «احفظ» does not write the draft of store A into store B
    AssertionError: expected [ { store: 'store-b', …(1) } ] to deeply equal []
  ```
- Backlog: none found (the old centre's `useCenter.ts:95` saves the same way — not proven here)

**Lead's note** — Three auditors met it (administration, frontend, rules). The lead ran it in the running app ([`runtime/two-tabs.mjs.md`](../proofs/runtime/two-tabs.mjs.md)): tab A stood on «متجر سوريا التجريبي · سوريا · USD»; tab B of the same browser chose the Jordan store; tab A, not reloaded, kept its Syrian header, listed the Jordanian products under it after a soft navigation, and its `POST /api/growth/campaigns` (200) created the campaign in the Jordan store — the Syrian store's list stayed empty.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-08](../02-fix-plan.md#f-08))

*`admin-03`* — rule — a request says which store its screen was drawn for, and the server refuses when the cookie disagrees. Code — the shell puts the layout's `storeId` in a header on the `apiJson`/`apiFetch` wrapper (e.g. `X-Zaki-Store`); `requireContext` compares it with the cookie and answers 409 `STORE_CHANGED`; the client shows «تغيّر المتجر في نافذة أخرى» with a reload button; also re-read `/api/context` on `visibilitychange` in the shell and reload when it differs. Tests — route test: cookie = store B, header = store A → 409 and no write; shell test: focus with a different selection → the notice. Risk — app (bearer) callers and jobs send no header: an absent header must keep today's behaviour; plain `fetch` calls must move to the wrapper. migration: no · money/stock/customer-data: no.

*`frontend-04`* — rule — «a page acts for the store it was drawn for, or not at all». Code, cheapest complete form: `apiFetch` sends `X-Zaki-Store: <storeId the shell was rendered with>` on writes and `requireContext()` answers 409 `CONTEXT_CHANGED` when it differs from the cookie; `apiFetch` turns that into one sentence and a reload. Kinder: `POST /api/context` also leaves a non-httpOnly marker (or a `BroadcastChannel` message) and the shell reloads other tabs when it sees it. Tests: a route test that a mismatching header is refused; a jsdom test that `apiFetch` reloads on `CONTEXT_CHANGED`. Risk: medium (touches every write). Migration: no. Money/stock/customer-data: no arithmetic; it prevents a wrong-store write.

*`rules-04`* — logical rule — the save names the store the draft was read from and the door refuses another · code — `door.ts` sends `storeId: snapshot.storeId` on save/check/revert/one-off; `route.ts` accepts an optional `storeId` in the bodies and answers `409 STORE_MOVED` on a mismatch (absent = today, so older clients work); `useEngineEditor.save` shows the refusal and keeps the draft · tests — this file; a route test «a body naming another store writes nothing» · risk — none for callers that send no `storeId` · migration no · money/stock/customer-data no.

---

<a id="a-124"></a>
## A-124 — «رسائل اللاندينج»: the staff doors list and answer the conversations of every store and country of the company; the store she stands in is never asked

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Store walls, permissions and audit trail |
| Class | tenancy |
| Proof | failing test |
| Closed by | [F-12](../02-fix-plan.md#f-12) |
| Found as | `security-01` |

*Title as the auditor wrote it:* «رسائل اللاندينج»: أبواب الموظفين بتعرض وبتردّ على محادثات كل المتاجر والدول، والمتجر ما بينسأل

**Where**

- `src/app/api/landing-chats/route.ts:16-27` — `requirePermission('whatsapp.view')` ثم `tenantOf(user)` ثم `listLandingThreads(companyId, …)` و`unreadLandingThreads(companyId)`؛ ما في `requireContext`.
- `src/app/api/landing-chats/[id]/route.ts:12-16` · `[id]/messages/route.ts:16-21` (`whatsapp.send`) · `[id]/bot/route.ts:15-20` (`whatsapp.send`) · `[id]/read/route.ts:12-15`.
- `src/lib/inbox/landing-threads.ts:41` `const where: Record<string, unknown> = { companyId };` · `:68` `count({ where: { companyId, unreadCount: { gt: 0 } } })` · `:79`، `:102`، `:140` `findFirst({ where: { companyId, id }, … })` · `:175` `updateMany({ where: { companyId, id }, … })`.
- النموذج فيه العمودين والفهرسين: `prisma/schema.prisma:5417-5421` (`countryId` «a country-bound key reads and writes only its own country's threads» · `storeId`) و`:5428-5429`.
- جهة المفتاح بتحصر: `src/lib/v1/landing-chat-inbox.ts:135-142` و`:251-258` (`thread: { countryId, storeId }`).
- الإشعار: `src/lib/v1/landing-chat-inbox.ts:225-227` `audience: { permission: 'whatsapp.view' }` بلا متجر.
- الشاشة: `src/lib/route-registry.ts:173` ← `src/components/screens/LandingChatsScreen.tsx:122,147,213,231`.

**What happens**

أي حامل `whatsapp.view` واقف بأي متجر بيشوف محادثات كل متاجر ودول الشركة: اسم الزبون، رقمو، رقم الطلب، آخر رسالة (`LIST_SELECT`، `landing-threads.ts:22-38`)، وبيفتح أي محادثة بالـid؛ ومع `whatsapp.send` بيردّ على زبون متجر تاني (الردّ بيوقّف بوت المحادثة) أو بيوقّف/بيرجّع البوت. عدّاد «غير مقروء» والجرس لكل المتاجر. نطاق `ASSIGNED` تبع المفتاح (`src/lib/permission-catalog.ts:592`) ما بينقرا هون. حاملو المفتاح بالمصفوفة الأساسية: COMPANY_ADMIN · MANAGER · MODERATOR (`src/types/auth.ts:189,205,217`).

**What should happen**

قاعدة المستودع: «The stores of one company are separate businesses: separate cash, couriers, catalogues and customers» (`src/app/api/a-store-reads-its-own.test.ts:7-8`). المحادثة حاملة متجرها وبلدها، وجهة المفتاح بتجاوب عن محادثة متجر تاني 404 (`src/lib/v1/a-landing-key-sees-one-store.test.ts:295`). أبواب الموظفين لازم تعرض وتردّ بس على محادثات المتجر (أو البلد) يلّي الموظفة واقفة فيه؛ والمحادثة بلا متجر بدها قاعدة من المالك.

**Steps to reproduce**

1. شركة بمتجرين «متجر الأردن» و«متجر سوريا». محادثة لاندينج `storeId` تبعها متجر سوريا (من مفتاح لاندينج مربوط بمتجر سوريا عبر `POST /api/v1/landing/chat/messages`، أو صف تجريبي بـ`landing_chat_threads`: «زبون تجريبي»، 0790000001).
2. موظفة دورها فيه `whatsapp.view` + `whatsapp.send` ووصولها لمتجر الأردن بس؛ واقفة بمتجر الأردن.
3. «رسائل اللاندينج» (`/growth/landing-chats`) ← `GET /api/landing-chats` ← 200 وفيها محادثة سوريا باسم الزبون ورقمو.
4. `GET /api/landing-chats/<id محادثة سوريا>` ← 200 مع الرسائل.
5. `POST /api/landing-chats/<id>/messages` `{"text":"مرحبا"}` ← 201 والمحادثة صارت `botPaused: true`.
6. `POST /api/landing-chats/<id>/bot` `{"paused":true}` ← 200 · `POST /api/landing-chats/<id>/read` ← 200.
المتوقع ٣–٦: القائمة بلا محادثة سوريا، و404 «المحادثة غير موجودة».

**Proof**

test-proof — [`security/landing-chats-staff-door-ignores-the-store.test.ts.md`](../proofs/security/landing-chats-staff-door-ignores-the-store.test.ts.md) (المعالجات والمكتبة الحقيقية؛ المقلَّد قاعدة البيانات والجلسة والسياق).
```
× lists the threads of her store — not the Syrian store’s customers
  AssertionError: expected [ 't-jo', 't-sy' ] to deeply equal [ 't-jo' ]   (…test.ts:143:59)
× does not open the Syrian store’s thread by its id
  AssertionError: expected 200 to be 404 // Object.is equality             (…test.ts:149:24)
× cannot answer the Syrian store’s customer (and pause that store’s bot) by the thread’s id
  AssertionError: expected 201 to be 404 // Object.is equality             (…test.ts:157:24)
✓ control: her own store’s thread opens
```

**Who is hurt**

customer (اسمو ورقمو ورسائلو لموظفي متجر/بلد تاني) · supervisor/owner (موظفة الأردن بتردّ على زبون سوريا وبتوقّف بوت متجر تاني؛ العدّاد والجرس مخلوطين).

**Confidence** — medium — مسار الكود مثبت. يلّي مش أكيد قصد المالك: تعليق `landing-threads.ts:10-12` بيقول المفاتيح مفاتيح صندوق الواتساب «the owner's default, 18/11» وما بيحكي عن المتاجر؛ ربط المحادثة ببلد ومتجر إجا بعدها (21/11، 23/11) وانحصرت جهة المفتاح بس. بيرفعها: كلمة المالك، وفحص إذا محادثات الإنتاج حاملة `storeId`.

**Backlog** — none found (grep `landing-chats|landingChat|رسائل اللاندينج` بـBACKLOG_P2.md وDEFERRED.md: ولا سطر).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-12](../02-fix-plan.md#f-12))

القاعدة: الموظفة بتشوف وبتردّ بس إذا متجر المحادثة = متجرها الحالي (أو بلدها لما المحادثة بلا متجر). الكود: الأبواب الخمسة بتاخد `requireContext()`؛ دوال `landing-threads.ts` الست (`listLandingThreads` · `unreadLandingThreads` · `readLandingThread` · `replyAsStaff` · `setLandingBotPaused` · `markLandingThreadRead`) بتحط النطاق بالـ`where` من دالة وحدة؛ الإشعار بـ`landing-chat-inbox.ts:225` بياخد `storeId` (`notify` بيقبلو). الفحوص: ملفي بيصير أخضر؛ `src/lib/v1/the-landing-chat-inbox.test.ts` والفحصين `a-landing-key-sees-one-store/country` بيضلّوا خضر. الخطر: محادثات `storeId` فاضي بتختفي عن الكل إذا الحصر صارم — لازم قاعدة الـNULL أول؛ رقم «غير مقروء» بيتغيّر. migration: لا (العمودين والفهرسين موجودين). money/stock: لا. customer-data: نعم.

---

<a id="a-125"></a>
## A-125 — A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Store walls, permissions and audit trail |
| Class | tenancy (money) |
| Proof | run in the local app + failing test |
| Closed by | [F-12](../02-fix-plan.md#f-12) |
| Found as | `security-02` |

*Title as the auditor wrote it:* محفظة متجر تاني بتتسمّى وبتتوقّف وبتنحذف وبينكتبلها عدّ افتتاحي بالـid

**Where**

- `src/app/api/finance/wallets/[id]/route.ts:98-103` (PATCH): `requireContext()` بيرجّع المتجر وما بينستعمل؛ `db.wallet.findFirst({ where: { id, companyId }, …`؛ الكتابة `:137-138` `db.wallet.update({ where: { id }, …`.
- نفس الملف `:173-178` (DELETE) ثم `:186`، `:203` (`isActive: false`)، `:216` (`delete`)؛ الجواب بيرجّع `usage` (`:73-86`).
- `wallets/[id]/opening-count/route.ts:44-45` (ثم `recordOpeningCount`) · `wallets/[id]/image/route.ts:52`.
- للمقارنة: `wallets/[id]/movements/route.ts:53-55` (`inStore`) · `src/app/api/finance/closing/route.ts:105-107` «Closing a wallet is closing a store's till — not one next door's».
- مصدر الـid: `src/app/api/finance/commission/payout/route.ts:46-52` (`finance.view`؛ محافظ كل الشركة — مقصود حسب RV156).

**What happens**

حامل `finance.wallets_manage` الواقف بمتجر الأردن بيبعت PATCH/DELETE على id محفظة متجر سوريا وبياخد 200: الاسم بيتغيّر، أو بتتوقّف، أو بتنحذف إذا ما مرق فيها شي. المحفظة الموقّفة ما بيلاقيها إغلاق متجرها (`closing/route.ts:107` بيشترط `isActive: true`).

**What should happen**

تعديل المحفظة وإيقافها وحذفها وعدّها الافتتاحي بس من متجرها (`inStore`)، وغير هيك 404.

**Steps to reproduce**

1. متجرين، لكل واحد محفظة: «صندوق عمّان» و«صندوق دمشق».
2. محاسبة وصولها لمتجر الأردن بس، معها `finance.view` + `finance.cashbox_view` + `finance.wallets_manage`؛ واقفة بالأردن.
3. `GET /api/finance/commission/payout?userId=<id أي موظف>` ← `wallets[]` فيها id «صندوق دمشق».
4. `PATCH /api/finance/wallets/<id صندوق دمشق>` `{"isActive":false}` ← 200 (المتوقع 404).
5. `PATCH` نفسو `{"name":"اسم تجريبي"}` ← 200 · `DELETE /api/finance/wallets/<id>` ← 200.
6. بمتجر سوريا: «الإغلاق اليومي» على «صندوق دمشق» ← `POST /api/finance/closing` ← 404.

**Proof**

test-proof — [`security/a-wallet-is-edited-and-stopped-from-another-store.test.ts.md`](../proofs/security/a-wallet-is-edited-and-stopped-from-another-store.test.ts.md)
```
× the Syrian store’s wallet is not found for a stop — and stays active      expected 200 to be 404 (…test.ts:100:24)
× the Syrian store’s wallet is not found for a rename                       expected 200 to be 404 (…test.ts:106:24)
× the Syrian store’s wallet is not found for a delete — and is still there  expected 200 to be 404 (…test.ts:112:24)
✓ control: her own store’s wallet is stopped as before
```

**Who is hurt**

money/owner — صندوق متجر بيتوقّف أو بيتغيّر من موظف متجر تاني وإغلاق هداك المتجر بيوقف. مسجّل بالتدقيق، بس بعد ما صار.

**Confidence** — high.

**Backlog** — RV332 (`BACKLOG_P2.md:485` — «المانع: مال وعزل متاجر؛ بدّه قرار»). RV332 بيذكر كمان أبواب ما فحصتها بفحص: `commission-payout.ts:146`، سحب المصروف، إيصالات الكشف، `pay-from-wallet`.

**Lead's note** — Proven by the lead in the running app ([`runtime/sec23.mjs.md`](../proofs/runtime/sec23.mjs.md)): an accountant whose access is Jordan only (`POST /api/context` for Syria → 403) sent, from the Jordan store, `PATCH /api/finance/wallets/<id of the Syrian «الصندوق»>` with a new name → 200, then `{isActive:false}` → 200; the Syrian store's own list then showed the wallet renamed and switched off. Restored afterwards. Backlog: RV332.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-12](../02-fix-plan.md#f-12))

القاعدة: كل باب بيعدّل محفظة بيلاقيها بـ`inStore`؛ الاستثناء المكتوب (RV156): التحويل وصرف العمولة بيشوفوا محافظ الشركة. الكود: `wallets/[id]/route.ts` (PATCH · DELETE) · `opening-count/route.ts` · `image/route.ts` — نفس `walletOf` الموجودة بـ`movements/route.ts:53`. الفحوص: ملفي بيصير أخضر + نفس السؤال للعدّ والصورة. الخطر: محافظ `storeId` فاضي — لازم المالك يضلّ يقدر يسكّنها. migration: لا. money: نعم. stock/customer-data: لا.

---

<a id="a-126"></a>
## A-126 — A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Store walls, permissions and audit trail |
| Class | tenancy (money) |
| Proof | failing test |
| Closed by | [F-12](../02-fix-plan.md#f-12) |
| Found as | `security-03` · `shipping-08` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* شركة شحن متجر تاني بتنقبل بالـid بتمن أبواب: أجرتها بتتغيّر، وطلبات ودفعات المتجر بتنربط فيها

**Where**

- القاعدة: `src/lib/couriers/scope.ts:4-18` «a courier belongs to ONE store … One function, used by every listing and every guard … the one that drifts here creates a parcel under another store's account, with the money coming back to the wrong books» · `:22-28` · `:31-42` («Not placed yet is not "allowed everywhere" — it is allowed nowhere»).
- الأبواب يلّي بتدوّر على id شركة الشحن بالشركة بس:
  1. `src/app/api/settings/delivery-fees/route.ts:98-101` (PUT، `settings.delivery_fees`): `findFirst({ where: { id: input.deliveryProviderId, companyId }, …` — وقائمة نفس الملف `:65-67` بتستعمل `courierScope`.
  2. `src/app/api/shipping-batches/route.ts:102-106` (POST، `orders.change_status`).
  3. `src/app/api/shipping-batches/[id]/route.ts:263` (PATCH).
  4. `src/app/api/ops/shipments/route.ts:370` (POST، `ops.ship`).
  5. `src/app/api/orders/[id]/shipping/route.ts:369-378` (`action:'assign_provider'`).
  6. `src/app/api/orders/[id]/delivery-attempts/route.ts:73`.
  7. `src/app/api/ops/tracking/transfer/route.ts:73-77` (`toProviderId`، `ops.transfer`).
  8. `src/app/api/finance/statements/route.ts:171-175` (POST، `settlement.upload`) ثم `:215-219`.
  (قراءة: `src/app/api/ops/shipments/export/route.ts:101-105`.)
- مصدر الـid: `src/app/api/orders/shipping/performance/route.ts:46-49` — `findMany({ where: { companyId, … }, select: { id, name, code, isActive } })`، مفتوح لأي من `reports.view` · `finance.view` · `orders.change_status` (`:30`). جدول شركات الشحن بشاشة الأداء بيعرض شركات كل المتاجر؛ فحص الباب (`route.test.ts:258-263`) بيثبّت العدّ للمتجر وما بيقول شي عن القائمة.
- الأجرة بتنقرا بشركة الشحن والمحافظة: `src/lib/delivery-fees.ts:30-33`.
- الحارس الموجود: `src/lib/couriers/dispatch.ts:199`، `:248` (`COURIER_NOT_IN_STORE`).

**What happens**

موظف واقف بمتجر ومعو مفتاح الباب بيبعت id شركة شحن متجر تاني (أو شركة مش مسكّنة) والباب بيقبل: (أ) `PUT /api/settings/delivery-fees` بيكتب/بيغيّر سطر أجرة هديك الشركة لمحافظة من البلد الحالي، وشحنات المتجر التاني الجديدة بتاخدها؛ (ب) دفعة لهالمتجر على شركة المتجر التاني؛ (ج) طلب هالمتجر بينربط فيها؛ (د) كشف تحصيل عليها. الشاشات ما بتعرض الخيار (`src/app/api/ops/references/route.ts:31`)؛ الطريق طلب HTTP مباشر.

**What should happen**

كل باب بياخد id شركة شحن بيلاقيها بـ`courierScope(companyId, storeId)` — متل `settings/delivery-fees/places/route.ts:24` و`delivery-providers/[id]/credentials/route.ts:113`.

**Steps to reproduce**

1. متجرين بنفس البلد: «المتجر الأول» (شركة شحنو C1) و«المتجر الثاني» (C2).
2. موظف وصولو للأول بس، معو `orders.change_status` + `settings.view` + `settings.delivery_fees`؛ واقف بالأول.
3. `GET /api/orders/shipping/performance` ← `providers[].provider` فيها `id`/`name`/`code` تبع C2.
4. `PUT /api/settings/delivery-fees` `{"deliveryProviderId":"<C2>","regionId":"<محافظة من البلد>","fee":2}` ← 200 (إذا في سطر بأجرة مختلفة بينضاف `"reason":"…"`). المتوقع 404.
5. `POST /api/shipping-batches` `{"deliveryProviderId":"<C2>"}` ← 200 `{ success: true, batch }`. المتوقع 404.
6. `POST /api/orders/<طلب من الأول>/shipping` `{"action":"assign_provider","deliveryProviderId":"<C2>","expectedVersion":<النسخة>}` ← 200 والطلب صار على C2 (هالخطوة ما انجرّبت بفحص).

**Proof**

test-proof للبابين ١ و٢ — [`security/a-courier-of-another-store-is-used-by-its-id.test.ts.md`](../proofs/security/a-courier-of-another-store-is-used-by-its-id.test.ts.md)؛ code-proof للستة الباقيين (نفس الاستعلام `{ id, companyId }` حرفياً بالسطور فوق).
```
× the second store’s courier is not found for a delivery fee — and no fee row is written for it   expected 200 to be 404 (…test.ts:129:24)
× the second store’s courier is not found for a shipping batch — and no trolley is opened on it   expected 200 to be 404 (…test.ts:135:24)
✓ control: her own store’s courier takes a delivery fee
✓ control: her own store’s courier opens a shipping batch
```

**Who is hurt**

money/owner — أجرة توصيل متجر بتتغيّر من برّاتو؛ طلبات ودفعات وكشوف متجر بتنربط بشركة شحن دفاترها لمتجر تاني. supervisor — شاشة الأداء بتعرض شركات شحن مش لمتجرو.

**Confidence** — high لمسار الكود؛ medium للأثر بعدها — ما تتبّعت المطابقة والتحصيل لطلب متجر على شركة متجر تاني، وما بعرف إذا عند المالك متجرين بنفس البلد (شرط كتابة الأجرة: `delivery-fees/route.ts:100` المحافظة من البلد الحالي). ملاحظة: تعليق باب الطلب `orders/[id]/shipping/route.ts:41` بيوثّق الفحص القديم «must belong to this company».

**Backlog** — none found (grep `courierScope|COURIER_NOT_IN_STORE|deliveryProvider` بالملفين: ولا سطر).

**Also found as `shipping-08`** — *«إنشاء شحنة» accepts a courier of another store, one placed in no store, or one switched off*

- Where: src/app/api/ops/shipments/route.ts:370 against the rule in src/lib/couriers/scope.ts:1-41. The same company-only lookup: src/app/api/orders/[id]/shipping/route.ts:372; src/app/api/shipping-batches/route.ts:104; src/app/api/shipping-batches/[id]/route.ts:263; src/app/api/ops/tracking/transfer/route.ts:74-78 (active, any store); src/app/api/settings/delivery-fees/route.ts:99; src/app/api/orders/[id]/delivery-attempts/route.ts:73. And src/app/api/delivery-providers/route.ts:41 returns unplaced rows to the order window, which filters only `isActive` (src/components/orders/ShippingSection.tsx:504)
- What that auditor saw: `db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, companyId } })` — no store, no `isActive`. A batch is opened for that courier and the orders are stamped with it. The settings screen's own sentence for an unplaced courier is «غير مُسنَدة لأي متجر — لا يمكن استعمالها حتى تُسنَد»; the send by API does check (`COURIER_NOT_IN_STORE`), after the batch exists.
- Proof: test-proof, [`shipping/a-shipment-is-made-only-with-a-courier-of-this-store.test.ts.md`](../proofs/shipping/a-shipment-is-made-only-with-a-courier-of-this-store.test.ts.md) (three cases):
  ```
  AssertionError: expected { made: true, …(2) } to deeply equal { made: false, …(2) }
  -   "batchOpenedFor": null,
  -   "made": false,
  -   "ordersStamped": 0,
  +   "batchOpenedFor": "11111111-1111-4111-8111-111111111102",
  +   "made": true,
  +   "ordersStamped": 1,
  Tests  3 failed | 1 passed (4)
  ```

**Independent check of `security-03`** — CONFIRMED (doors 3 to 8: each looks the courier up by company only, and none has a store check after it)
EVIDENCE (door 3): src/app/api/shipping-batches/[id]/route.ts:263 — `const provider = await db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, companyId } });` then `:265` `updateData.deliveryProviderId = provider.id;` — nothing between or after reads the courier's store (the batch itself is this store's, `:218`).
EVIDENCE (door 4): src/app/api/ops/shipments/route.ts:370 — `const provider = await db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, companyId } });` then the trolley is created on it (`:458`); no store check. The only practical bar is the hard block `NO_FEE_ROW` (src/lib/operations.ts:199) when that courier has no fee row for the order's region.
EVIDENCE (door 5): src/app/api/orders/[id]/shipping/route.ts:372 — `const provider = await db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, companyId } });` (comment `:371` «Tenant-validate the provider»), then `:376` `updateData.deliveryProviderId = provider.id;` — no store check.
EVIDENCE (door 6): src/app/api/orders/[id]/delivery-attempts/route.ts:73 — `const p = await db.deliveryProvider.findFirst({ where: { id: deliveryProviderId, companyId } });` → `:75` `providerId = p.id;` → written on the attempt row only (`:87`); the order's own courier does not change; no store check.
EVIDENCE (door 7): src/app/api/ops/tracking/transfer/route.ts:74-76 — `const to = await db.deliveryProvider.findFirst({ where: { id: parsed.data.toProviderId, companyId, isActive: true }, select: { id: true, name: true, kind: true },` → `:199` `deliveryProviderId: to.id,` — no store check; a company-kind target also needs an open READY trolley of this store on that courier (`:114-132`, `NO_OPEN_BATCH`), an agent-kind target does not.
EVIDENCE (door 8): src/app/api/finance/statements/route.ts:172-175 — `const provider = await db.deliveryProvider.findFirst({ where: { id: input.deliveryProviderId, companyId }, select: { id: true, name: true }, });` → `:215-219` `tx.courierStatement.create({ data: { companyId, storeId, deliveryProviderId: provider.id,` — no store check.

- Corrections: the line references hold (door 5's lookup is `:372`, door 7's `:74-77`, door 8's `:172-175`). None of the six files names `courierScope`, `courierBelongsToStore` or the courier's `storeId` (grep: no line); the rule is src/lib/couriers/scope.ts:22-28 and `:31-42`, enforced on a send only at src/lib/couriers/dispatch.ts:199 and `:248`. Qualifiers to add: door 4 needs a fee row of that courier for the region; door 6 touches the attempt row only; door 7's company-kind path needs a trolley that door 2 or 3 can open.
- Backlog: not in the backlog on this subject. The finding's «ولا سطر» is inexact: the same grep gives three lines in BACKLOG_P2.md — RV166 (:319, the city-gap warning on the batches screen), RV602 (:669, `dispatch.ts` reading with no filter when the provider is null) and RV1671 (:1504, the old courier's words left on an order after a transfer) — none about a courier of another store.
- On the severity: for doors 3 to 8 alone «عالي» is overstated — every write lands on the actor's own store's trolley, order, attempt or statement, needs a direct HTTP call with a known courier id and the door's key, and the send to the courier's API is guarded: medium. The «عالي» rests on door 1 (fees), which I was not asked to check.

**Lead's note** — The severity rests on the first door (another store's courier fees are rewritten — failing test by the security auditor). The independent check read doors 3 to 8 and confirmed each looks the courier up by company only; for those six alone the harm is medium (every write lands on the actor's own store's trolley, order, attempt or statement). The shipping auditor found the same root from the «إنشاء شحنة» door and added «a courier switched off is accepted».

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-12](../02-fix-plan.md#f-12))

*`security-03`* — القاعدة متل ما هي مكتوبة. الكود: الأبواب التمانية والتصدير بـ`where: { id, ...courierScope(companyId, storeId) }`؛ وقائمة `performance/route.ts:46` بـ`courierScope`. الفحوص: ملفي بيصير أخضر + سؤال سلبي لكل باب من الستة. الخطر: طلبات قديمة/مستوردة حاملة شركة مش مسكّنة لازم تضلّ تنقرا — الحصر على اختيار شركة جديدة بس (`orders/[id]/route.ts:1632` و`shipping-batches/[id]/route.ts:348` قراءات). الحامي: `src/lib/couriers/scope.test.ts` · `dispatch.test.ts` · `orders/shipping/performance/route.test.ts` · `settings/delivery-fees/absent-is-not-zero.test.ts`. migration: لا. money: نعم. stock/customer-data: لا.

*`shipping-08`* — `courierScope(companyId, storeId)` plus `isActive` at the seven writers. Tests — the file above and one line per door. Risk — low. Migration — no.

---

<a id="a-127"></a>
## A-127 — The audit log drops every row of an account that has no company — the platform's super admin: sign-in, sign-out, two-factor, passkey, password reset

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Store walls, permissions and audit trail |
| Class | security |
| Proof | run in the local app |
| Closed by | [F-47](../02-fix-plan.md#f-47) |
| Found as | `lead-16` |

**Where**

`src/lib/sign-in.ts:246-247` (`await logAudit({ companyId: user.companyId || 'platform', … action: 'USER_LOGGED_IN'`) and `:321-322` · the same fallback in 17 more places (`grep -rn "|| 'platform'" src`: `api/auth/logout/route.ts:56`, `api/auth/2fa/enrol/route.ts:63`, `api/auth/2fa/verify/route.ts:72,120`, `api/auth/passkey/{route.ts:106,register/route.ts:141,login/route.ts:137,assert/route.ts:131}`, `api/auth/forgot-password/route.ts:51`, `api/auth/reset-password/route.ts:91`, `api/auth/register/route.ts:113`, `api/profile/route.ts:66`, `api/users/[id]/route.ts:268,475,515`, `api/users/[id]/permissions/route.ts:290`, `…/[permission]/route.ts:77`) · `prisma/schema.prisma` `model AuditLog { companyId String … company Company @relation(…) }` — `'platform'` is no company row · `src/lib/audit.ts:77-90` (the failed insert is caught and printed to the console only)

**What happens**

every one of these writes for an account whose `companyId` is null fails with `Foreign key constraint violated: audit_logs_companyId_fkey`; the catch prints it and the request goes on. «سجل التدقيق» therefore holds no sign-in, sign-out, 2FA or passkey row of the platform super admin — the account that can open every company.

**What should happen**

the rows are written (under the company the super admin acts for, or with a nullable company), and a failed audit write of a sign-in is not silent.

**Steps to reproduce**

1. sign in as a SUPER_ADMIN whose `companyId` is null (the seeded `superadmin@salesflow.io`). 2. the app's log prints «Failed to write audit log: … audit_logs_companyId_fkey». 3. `select count(*) from audit_logs where action='USER_LOGGED_IN' and "userId"=<his id>` → 0.

**Proof**

runtime-proof — the local app's log held 24 such failures, one per super-admin sign-in or sign-out of the walk ([`runtime/scenario-notes.md`](../proofs/runtime/scenario-notes.md) §0.15 counted 14 when 14 had been made) + the lines above.

**Who is hurt**

owner (no trail of who entered with the strongest account, and when)

**Confidence** — high — check on live: «سجل التدقيق» filtered by the owner's own account shows no «تسجيل دخول» rows if his account has no company.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-47](../02-fix-plan.md#f-47))

logical rule — «a sign-in is always in the trail». Code, without a migration: `logAudit` resolves a missing company through `tenantOf`-style lookup (the company the super admin stands in, else the first company) instead of the literal; the 19 call sites pass `user.companyId` as it is. Or, with a migration (nullable `audit_logs.companyId`), keep platform rows apart — the owner's call. Tests (fail before, pass after): `sign-in` test «a super admin's sign-in leaves an audit row» (real Prisma mock asserting `auditLog.create` gets an existing company id) + a source test «no audit write names the literal 'platform'». What could break: «سجل التدقيق» of the first company starts showing the super admin's sign-ins; protected by `src/lib/audit-append-only.test.ts`, `src/app/api/auth/the-sign-in-doors-do-not-share-a-switch.test.ts` and `src/app/api/auth/login/wrong-passwords-are-counted-per-email.test.ts`. Migration no (first form) · money no · stock no · customer data no.

---

<a id="a-128"></a>
## A-128 — «موظف جديد» and «تغيير الدور» cannot finish without `roles.view`, and the roles list comes up empty without saying why

| | |
|---|---|
| Severity | **منخفض** (low) — the area auditor proposed متوسط; see the lead's note |
| Area | Store walls, permissions and audit trail |
| Class | permission (frontend) |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-47](../02-fix-plan.md#f-47) |
| Found as | `security-04` |

*Title as the auditor wrote it:* «موظف جديد» و«تغيير الدور» ما بيكملوا بلا `roles.view`، والقائمة بتفضى بلا ما تقول ليش

**Where**

`src/app/api/roles/route.ts:29` `requirePermission('roles.view')` · `src/components/screens/users/CreateUserModal.tsx:65-68` `fetch('/api/roles').then((r) => (r.ok ? r.json() : { roles: [] }))` · `:136` `roleId === '' ? 'الدور' : null` · `:138` · `:186-194` · `:282-286` · `:289` `disabled={!ready}` · `src/components/screens/UsersScreen.tsx:203` · `src/components/screens/UserDetailScreen.tsx:201-216` («role picker stays empty; assignment card falls back to display-only») · `src/lib/permission-catalog.ts:309-310` (`users.create`/`users.edit` بيطلبوا `users.view` بس) و`:332` · الباب نفسو `src/app/api/users/route.ts:44` و`:78` ما بيطلب `roles.view`.

**What happens**

دور مخصّص فيه «عرض المستخدمين» + «إنشاء مستخدمين» بلا «عرض الأدوار والصلاحيات»: زر «موظف جديد» ظاهر، النافذة بتفتح، قائمة «الدور» فيها «— اختر الدور —» بس، وتحت بيضلّ «ناقص: الدور» و«إنشاء الحساب» مطفي؛ ما في كلمة إنو السبب صلاحية. ونفس الشي لبطاقة الدور بملف الموظف لحامل `users.edit`. القوالب الأساسية ما بتتأثر (`src/lib/permissions-core.ts:129`).

**What should happen**

يا الزر ما بينعرض، يا قائمة الأدوار القابلة للإسناد بتنفتح بمفتاح الفعل، يا الكتالوج بيربط المفتاحين؛ والقائمة الفاضية بتقول السبب.

**Steps to reproduce**

1. من «الصلاحيات»: دور «موارد بشرية» فيه «عرض المستخدمين» و«إنشاء مستخدمين» بس، وموظف عليه. 2. «الموظفين» ← «موظف جديد». 3. `GET /api/roles` ← 403؛ قائمة «الدور» فاضية. 4. بعد تعبئة «الاسم» و«البريد الإلكتروني» و«كلمة المرور»: «ناقص: الدور» والزر مطفي.

**Proof**

code-proof — (١) `roles/route.ts:29`، (٢) `CreateUserModal.tsx:66` بيحوّل الجواب غير الناجح لـ`{ roles: [] }`، (٣) `:136-138` و`:289`، (٤) `permission-catalog.ts:309-310`. ما انجرّب بمتصفح.

**Who is hurt**

supervisor/owner — المالك بيعطي «إنشاء مستخدمين» وما بيشتغل، بلا رسالة تدلّ على المفتاح الناقص.

**Confidence** — medium — السلسلة مقتبسة كاملة، بلا تجربة متصفح.

**Backlog** — none found.

**Independent check of `security-04`** — CONFIRMED

- Evidence re-read: src/app/api/roles/route.ts:29 — `const admin = await requirePermission('roles.view');`
  src/components/screens/users/CreateUserModal.tsx:66 — `.then((r) => (r.ok ? r.json() : { roles: [] }))` (a 403 becomes an empty list with no word), then `:136` `roleId === '' ? 'الدور' : null,` and `:289` `<Button onClick={submit} loading={saving} disabled={!ready}>إنشاء الحساب</Button>`.
  src/lib/permission-catalog.ts:309 — `{ key: 'users.create', requires: 'users.view', ar: 'إنشاء مستخدمين', …` — nothing ties it to `roles.view` (`:332`), and the button is drawn on `users.create` alone (src/components/screens/UsersScreen.tsx:203).
- Corrections: none of substance. The create door asks `users.create` at src/app/api/users/route.ts:44; the employee file's roles read is src/components/screens/UserDetailScreen.tsx:204-216 (`if (rolesRes.ok) {…}`, comment «role picker stays empty»); «ناقص: …» is CreateUserModal.tsx:282-286.
- Backlog: not in the backlog — grep `CreateUserModal|roles.view|موظف جديد` gives RV11 (BACKLOG_P2.md:156, an old solved `roleId` 400) and RV91 (:235, the same class for the category picker in the roles screen: a 403 drawn as an empty list); neither is this.
- On the severity: slightly overstated — no data or money at risk; a custom role with `users.create` and no `roles.view` gets a dead button with no reason: low to medium.

**Lead's note** — The auditor proposed متوسط; lowered after the independent check (no data or money at risk; it needs a custom role that holds `users.create` without `roles.view`).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-47](../02-fix-plan.md#f-47))

القاعدة: فعل بتعرضو الشاشة لازم أبوابو تنفتح بمفاتيحو. الكود (قرار منتج): `GET /api/roles` بيقبل `users.create`/`users.edit` لقائمة مختصرة (id + اسم)، أو الكتالوج بيخلّي المفتاحين `requires: 'roles.view'`؛ ومع أي واحد النافذتين بيقولوا السبب عند 403. الفحوص: فحص مكوّن جديد؛ الموجود `roles/role-defaults.test.ts` و`the-role-doors-keep-an-action-with-its-screen.test.ts`. الخطر: توسيع الباب بيعرض أسماء الأدوار لحاملي `users.create`؛ تغيير `requires` بيرفض حفظ الزوج القديم بأدوار جديدة (`ORPHAN_ACTION`). migration: لا. money/stock/customer-data: لا.

---

<a id="a-129"></a>
## A-129 — An app's webhook address is checked for «https://» and nothing else: the worker will post to an address inside the server's own network and show the answer's code

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Store walls, permissions and audit trail |
| Class | security (SSRF) |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-47](../02-fix-plan.md#f-47) |
| Found as | `security-05` · `intake-15` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* رابط ويب هوك التطبيق بيقبل أي `https://` (حتى داخلي)، والسيرفر بيبعتلو وبيعرض كود الجواب

**Where**

`src/app/api/apps/route.ts:118-122` (الفحص الوحيد `/^https:\/\/.+/i`) · `:126-129` (`apps.manage`) · `:171` · `src/lib/apps/events.ts:156,250,318` · `:378-389` `fetch(delivery.url, { method: 'POST', …, redirect: 'manual' })` · `:398` `` `HTTP ${res.status}` `` · `:404` `e.message.slice(0, 200)` · `src/app/api/apps/deliveries/route.ts:22` (`apps.view`) و`:44-48` (`url, status, responseCode, error`) · للمقارنة `src/lib/ai-endpoint.ts:101` (`classifyHost`).

**What happens**

حامل `apps.manage` بيسجّل تطبيق ويب هوكو عنوان داخلي بـhttps؛ مع كل حدث طلب السيرفر بيبعتلو POST من جوّا الشبكة، وسجلّ التسليمات بيعرض `HTTP <كود>` أو نص خطأ الشبكة. ما بيتبع تحويلات وما بيرجّع جسم الجواب.

**What should happen**

نفس تصنيف العنوان تبع إعداد الذكاء (رفض loopback و169.254.0.0/16 والشبكات الخاصة، أو قائمة مسموحة) عند التسجيل وقبل كل إرسال.

**Steps to reproduce**

1. `POST /api/apps` `{"name":"تجربة","code":"TEST_HOOK","webhookUrl":"https://127.0.0.1:8443/x","events":["order.created"]}` ← بينقبل. 2. بيتثبّت وبينعمل طلب تجريبي. 3. `GET /api/apps/deliveries` ← السطر فيه `url` و`responseCode`/`error`.

**Proof**

code-proof — ما في فحص للمضيف بين `apps/route.ts:118-122` و`events.ts:378`. ما انشغّل (ممنوع أي اتصال شبكة).

**Who is hurt**

owner — سطح جسّ للشبكة الداخلية بإيد حامل `apps.manage`. تسريب الحدث لعنوان غلط مذكور كخطر مقبول (`events.ts:8-11`).

**Confidence** — medium — ما تأكدت من نص خطأ `fetch` لكل حالة، ولا من حل الأسماء بـ`classifyHost`.

**Backlog** — none found.

**Also found as `intake-15`** — *an app's webhook address is checked for «https://» and nothing else — the worker will post to an address inside the server's own network*

- Where: - `src/app/api/apps/route.ts:118-122` — `webhookUrl: z.string().trim().max(500).refine((v) => /^https:\/\/.+/i.test(v), 'عنوان الويبهوك يجب أن يبدأ بـ https://')` (registration needs `apps.manage`, `:129`)
  - `src/lib/apps/events.ts:378-390` — `fetch(delivery.url, { method: 'POST', …, redirect: 'manual' })` from the worker
  - `src/app/api/apps/deliveries/route.ts:22`, `:45-47` — returns `url`, `responseCode`, `error` of each delivery to `apps.view`
  - the house rule for an outside address exists: `src/lib/ai-endpoint.ts:310-336` `parseCompatEndpoint` — https, no IP literal in any spelling, a dotted public name, none of the private endings
- What that auditor saw: a holder of `apps.manage` can register `https://10.0.0.5/…`, `https://localhost:8443/…` or a one-word internal name; the worker posts the signed event there, and the deliveries list tells him the status code or the connection error.
- Proof: code-proof — the quoted lines.

**Independent check of `security-05`** — CONFIRMED

- Evidence re-read: src/app/api/apps/route.ts:122 — `.refine((v) => /^https:\/\/.+/i.test(v), 'عنوان الويبهوك يجب أن يبدأ بـ https://'),` — the only check on `webhookUrl` (`:118-122`), stored as it is at `:171`, under `apps.manage` (`:129`).
  src/lib/apps/events.ts:378 — `const res = await fetch(delivery.url, {` … `:389` `redirect: 'manual',` — no host look before the send; `:398` `` : nextTry(attempt, `HTTP ${res.status}`, res.status), `` and `:404` `e instanceof Error ? e.message.slice(0, 200) : 'network error'` are stored.
  src/app/api/apps/deliveries/route.ts:45-46 — `id: true, event: true, url: true, status: true, attempts: true,` `responseCode: true, error: true, nextAttemptAt: true,` under `:22` `await requirePermission('apps.view');`
- Corrections: none. `classifyHost` is called only inside src/lib/ai-endpoint.ts (`:101`, `:218`, `:364`); nothing under src/lib/apps or src/app/api/apps classifies a host (grep: no line). A second writer of the same column, src/app/api/settings/pages-link/route.ts:95-99, is https-only as well.
- Backlog: not in the backlog (grep `SSRF|webhookUrl|classifyHost|عنوان داخلي|apps/route`: no line). RV374 (BACKLOG_P2.md:527) is about who may install an app and see the deliveries payload, not the host.
- On the severity: fits (low) — it needs `apps.manage`, redirects are not followed, and only a status code or a short error text comes back.

**Independent check of `intake-15`** — CONFIRMED

- Evidence re-read: 1. src/app/api/apps/route.ts:118-122 `webhookUrl: z.string().trim().max(500).refine((v) => /^https:\/\/.+/i.test(v), 'عنوان الويبهوك يجب أن يبدأ بـ https://')`, under `apps.manage` (129); the app is created ACTIVE with no review (prisma/schema.prisma:4523 `status String @default("ACTIVE")`) and the same key installs it (src/app/api/apps/installs/route.ts:31).
  2. src/lib/apps/events.ts:318 copies the address into the delivery; `deliverOne` (348-408) does `fetch(delivery.url, { method: 'POST', …, redirect: 'manual' })` (378-390) with no host check; src/app/api/apps/deliveries/route.ts:22, 45-47 returns `url`, `responseCode`, `error` to `apps.view`.
  3. The house rule exists and is not used here: src/lib/ai-endpoint.ts:336 `parseCompatEndpoint` (only the AI and bot settings call it). src/proxy.ts checks the origin only; src/components/screens/AppStoreScreen.tsx:329-350 has only `required`.
  4. My test [`verify/verify4-pure.test.ts.md`](../proofs/verify/verify4-pure.test.ts.md): the regex accepts `https://10.0.0.5/x`, `https://localhost:8443/hook`, `https://db/hook`, `https://127.0.0.1/`, `https://169.254.169.254/latest`; `parseCompatEndpoint` refuses each of them.
- Corrections: none; lines exact. The limits the block names hold: https only, no redirect followed, the reply body is not kept (a status code, or the error text cut at 200 characters, events.ts:404), a POST with a fixed JSON body, and only an ACTIVE staff account of this one company holding `apps.manage`. What listens inside the deployment I could not read. src/app/api/settings/pages-link/route.ts writes an app's address behind a like regex, owner only.
- Backlog: not found in BACKLOG_P2.md / docs.
- On the severity: agree منخفض — a privileged single-company door, a blind POST whose only echo is a status code.
  
  TOTAL: 10 findings — CONFIRMED 8 · CORRECTED 2 (A-051: the «43 من 40» line is never shown; A-053: two of its three parts are RV646) · REFUTED 0 · UNCERTAIN 0; already in the repo: A-049 = RV1738 (held for the owner), A-095 = RV2320 (fixed blocker); my four test files ran over fakes only (no database, server or network), A-095 was not run, and the repository is untouched (git status clean at HEAD 7af334db).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-47](../02-fix-plan.md#f-47))

*`security-05`* — `apps/route.ts` و`events.ts › deliverOne` بيستعملوا `classifyHost`. الفحوص: جديد لعناوين loopback/خاصة/ميتاداتا؛ الموجود `src/lib/apps/events.test.ts` و`events-sites.test.ts` (عقد النظام ٧ ما بيتغيّر). الخطر: تطبيق مسجّل عن قصد على عنوان داخلي بيوقف — بدّو قائمة مسموحة. migration: لا. money/stock/customer-data: لا.

*`intake-15`* — validate with the public-address rule in `registerSchema` and in `deliverOne` (a refused address → FAILED with a clear error). Test: the registration refuses an IP literal, `localhost`, a one-word name. Risk: an existing app with an odd address stops receiving — list them first. migration: no · money/stock/customer-data: no.

---

<a id="a-130"></a>
## A-130 — `PATCH /api/reviews/[id]` is fenced by the company, not the store: a supervisor of one store publishes or hides a review of another store if she knows its id

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Store walls, permissions and audit trail |
| Class | tenancy |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-12](../02-fix-plan.md#f-12) |
| Found as | `inventory-15` |

*Title as the auditor wrote it:* `PATCH /api/reviews/[id]` يقيّد بالشركة لا بالمتجر: مشرف متجر ينشر أو يخفي تقييم متجر آخر إذا عرف معرّفه

**Where**

- `src/app/api/reviews/[id]/route.ts:47-50` — `const { user, companyId } = await requireContext(); await requirePermission('storefront.manage');` (لا `storeId`)
- `src/lib/product-reviews.ts:224-226` — `db.productReview.findFirst({ where: { id: opts.reviewId, companyId: opts.companyId }, … })` · `:286-287` — `hideReview` بالشرط نفسه
- للمقارنة: `src/app/api/reviews/route.ts:38` و`:72` و`:105` — القراءة مقيّدة بـ`storeId` من السياق

**What happens**

القراءة تعرض تقييمات المتجر الحالي فقط، لكن الكتابة تقبل أي تقييم في الشركة. مستخدم سياقه متجر الأردن يرسل `PATCH /api/reviews/<معرّف تقييم من متجر سوريا>` بـ`{"action":"hide","reason":"ABUSE"}` فيُخفى (ويتحرّك متوسط تقييم ذلك المنتج) — أو `publish` فيُنشر.

**What should happen**

الكتابة بقيد القراءة نفسه: `where: { id, companyId, storeId }` (أو فحص وصول المستخدم لمتجر التقييم).

**Steps to reproduce**

1. مستخدم تجريبي يصل لمتجر الأردن فقط ويحمل `storefront.manage`.
2. `PATCH /api/reviews/{id}` بمعرّف تقييم من متجر سوريا وجسم `{"action":"hide","reason":"OFF_TOPIC"}` → 200.

**Proof**

code-proof — الأسطر المقتبسة. (المعرّف عشوائي ولا يظهر له في قائمته، فالاستغلال يحتاج معرفته من مصدر آخر.)

**Who is hurt**

owner (عزل المتاجر داخل الشركة ناقص في هذا الباب).

**Confidence** — high على الشرطين (`publishReview` `:224-226` و`hideReview` `:286-287` كلاهما `{ id, companyId }`)؛ الاستغلال يحتاج معرفة المعرّف.

**Backlog** — none found

---

**Independent check of `inventory-15`** — CONFIRMED

- Evidence re-read: src/app/api/reviews/[id]/route.ts:49-50 — `const { user, companyId } = await requireContext(); await requirePermission('storefront.manage');` (no `storeId`).
  src/lib/product-reviews.ts:224-225 — `const row = await db.productReview.findFirst({ where: { id: opts.reviewId, companyId: opts.companyId },` and the same `where` in `hideReview` at :286-287.
  The read is store-scoped: src/app/api/reviews/route.ts:72 `storeId: storeId ?? undefined,`.
- Corrections: the `known:` line is wrong — this is already in the backlog as RV154, with the same file and line.
- Backlog: RV154 (BACKLOG_P2.md:300, open) — «عزل المتاجر: نشر/إخفاء مراجعة زبون ووضع النشر التلقائي بيلقوا المراجعة بالشركة بس (`src/lib/product-reviews.ts:224`، `reviews/[id]`، `reviews/mode`)».
- On the severity: fits (needs the review's random id and a user narrowed to one store by `UserStoreAccess`).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-12](../02-fix-plan.md#f-12))

- القاعدة: من لا يرى السطر لا يكتبه.
- الكود: `reviews/[id]/route.ts` يأخذ `storeId` من `requireContext()` ويمرّره؛ `publishReview`/`hideReview` يضيفان `storeId` لشرط `findFirst` (مع `storeId ?? undefined` كما في القراءة).
- اختبارات تفشل قبل وتنجح بعد: «تقييم متجر آخر يُجاب 404 ولا يُكتب».
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: لا.

---

<a id="a-131"></a>
## A-131 — Five screens ask a door that always refuses their own reader (403), and say nothing

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Store walls, permissions and audit trail |
| Class | permission |
| Proof | run in the local app |
| Closed by | [F-47](../02-fix-plan.md#f-47) |
| Found as | `lead-09` |

**Where**

`src/components/performance/CommissionPreview.tsx:32` (`/api/performance/commission-preview` asks `payroll.view`), `src/components/screens/CampaignsScreen.tsx:262` (`/api/landing-pages` asks `landing_pages.view`), `src/components/settings/PagesLinkCard.tsx:38` (`/api/settings/pages-link` asks `apps.manage` + owner), `src/components/screens/AiSettingsScreen.tsx:222` (`/api/settings/ai/system`), `src/components/screens/TeamLeaderAudit.tsx:57` (`/api/audit/team-leader`).

**What happens**

as the seeded company admin, «لوحة الأداء», «الحملات», «بكسل الإعلانات», «الذكاء الاصطناعي والنصوص» and «سجل التدقيق» each fire one request that answers 403 on every visit (both widths); the part stays empty with no sentence, and the browser console logs an error each time.

**What should happen**

a screen asks only what its reader may read (the part is not mounted without the key), or says «هذا الجزء يحتاج صلاحية …».

**Steps to reproduce**

1. sign in as the company admin. 2. open the five screens. 3. network tab: one 403 each.

**Proof**

runtime-proof — the walk ([`runtime/walk-pass1-problems.txt.md`](../proofs/runtime/walk-pass1-problems.txt.md)).

**Who is hurt**

owner (noise that hides real errors) · the reader (an empty card with no reason)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-47](../02-fix-plan.md#f-47))

mount each part behind the same key its door asks (`can(user, …)` from the session the shell already holds). Tests: a guard test «a screen's own fetches accept one of the screen's keys» (the finance auditor proposes the same guard in A-083). Risk: none. Migration no.

---

<a id="a-132"></a>
## A-132 — «البلدان والمتاجر» on an employee's card can be narrowed for a manager, and changes nothing: whoever holds `geo.manage` enters every country

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Store walls, permissions and audit trail |
| Class | permission |
| Proof | run in the local app |
| Closed by | [F-47](../02-fix-plan.md#f-47) |
| Found as | `lead-12` |

**Where**

`src/lib/geo-context.ts:99-102` (`seesAllCountries(user) = user.role === 'SUPER_ADMIN' || can(user, 'geo.manage')`) · `src/components/screens/UserDetailScreen.tsx:688-689` (the card is drawn for every employee, with no sentence for a holder of the key) · the seeded MANAGER and COMPANY_ADMIN templates hold `geo.manage`

**What happens**

an admin sets a manager's access to «الأردن» only (`PUT /api/users/:id/geo-access` → 200, the card shows one country). She is still offered both countries at `/entry`, and `POST /api/context` for the Syrian store answers 200. The same narrowing works for an accountant (403 «country not accessible»).

**What should happen**

the card says «هذا الدور يدخل كل البلدان» and is shut for a holder of `geo.manage` — or the narrowing is honoured. Which one is the owner's call (see decisions).

**Steps to reproduce**

1. as the admin open a MANAGER's card → «البلدان والمتاجر» → tick الأردن only → save. 2. sign in as her: the picker lists الأردن and سوريا; choosing سوريا works.

**Proof**

runtime-proof — [`runtime/sec23.mjs.md`](../proofs/runtime/sec23.mjs.md) first run: `jo-only@audit.test` (MANAGER, geo-access rows = [JO]) → `GET /api/context` lists JO and SY, `POST /api/context` SY → 200; the accountant with the same rows → 403.

**Who is hurt**

owner (believes a manager is confined to one country)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-47](../02-fix-plan.md#f-47))

`UserGeoAccessSection` reads the employee's effective keys and, for a holder of `geo.manage`, shows the sentence and disables the boxes. Tests: a component test for both kinds of employee. Risk: none. Migration no.

