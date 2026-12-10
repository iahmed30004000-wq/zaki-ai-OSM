# Findings — Shared frontend kit

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **4 findings** — 1 متوسط · 3 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-133](#a-133) | متوسط | A stray press beside a form dialog, or one Escape, throws away everything typed: the kit `Modal` has no dirty guard — «طلب سريع جديد» and the large stock-count forms | failing test | [F-35](../02-fix-plan.md#f-35) |
| [A-134](#a-134) | منخفض | Timer-driven background reads go through the redirecting client, against the repo's own rule; and a forced sign-in does not bring her back | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |
| [A-135](#a-135) | منخفض | 124 `type="number"` boxes in 62 files have no wheel guard: scrolling with the pointer over a focused amount changes the amount | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |
| [A-136](#a-136) | منخفض | The shell's counters move by their own clock only: after her own action they stay old for up to a minute | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |

---

<a id="a-133"></a>
## A-133 — A stray press beside a form dialog, or one Escape, throws away everything typed: the kit `Modal` has no dirty guard — «طلب سريع جديد» and the large stock-count forms

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Shared frontend kit |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-35](../02-fix-plan.md#f-35) |
| Found as | `frontend-03` · `inventory-07` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* A stray press beside a form dialog, or one Escape, throws away everything typed (the kit `Modal` has no dirty guard; «طلب سريع جديد» proven)

**Where**

- `src/components/ui/Modal.tsx:241-245` (`<div className="fixed inset-0" onClick={onClose} aria-hidden="true" />`), `:102-104` (`if (e.key === 'Escape') { onCloseRef.current();`), `:228-232` (on a phone the dialog is a sheet at the bottom edge: everything above it is that backdrop). Props are `isOpen, onClose, title, subtitle, children, maxWidth, side, footer` — no way to say «this one holds typed input».
- `src/components/orders/CreateOrderModal.tsx:117-138` (effect on `[isOpen]`: «Reset ALL form state first…» — every open starts empty), `:371-374`
- `src/components/orders/AiOrderModal.tsx:152-158` (same reset)
- the only dialog that asks before closing: `src/components/settings/waybill-editor/WaybillEditor.tsx:270` («تسكّر المحرّر بلا حفظ؟»); two refuse to close while a request runs (`src/components/screens/ReturnsScreen.tsx:675-677`, `src/components/screens/finance/ReverseTransferDialog.tsx:58`). `grep -rn "beforeunload" src` = 0 hits: nothing guards a reload, the back button, a pill or a store switch either.

**What happens**

45 dialogs with three or more typed fields hand their closer straight to the kit (51 more have one or two fields). One press on the dimmed page, or Escape, closes them; where the state lives inside the dialog (unmounted on close) or is reset on open, what was typed is gone without a question.

**What should happen**

a dialog that holds typed input is not lost to an accidental dismissal: it stays, or asks, or the draft is there when it is opened again.

**Steps to reproduce**

1. Phone (390px) or desk, `orders.create`: «الطلبات» → «طلب جديد». 2. Type phone 0790000001, name «زبون تجريبي», address «عمّان - شارع تجريبي 1». 3. Tap the dimmed strip above the sheet (desk: click beside the dialog, or Esc). 4. «طلب جديد» again → the three fields are empty.

**Proof**

test-proof — [`frontend/a-stray-press-does-not-throw-away-a-typed-order.test.tsx.md`](../proofs/frontend/a-stray-press-does-not-throw-away-a-typed-order.test.tsx.md):
```
× a press on the dimmed page beside the dialog does not lose what was typed
× Escape does not lose what was typed
AssertionError: expected { phone: '', name: '', address: '' } to deeply equal { phone: '0790000001', …(2) }
```
All places (`work/modals.tsv`; under `src/components/`; `file:line` of the `<Modal>`, typed fields, title as drawn):
`screens/CommissionSettingsScreen.tsx:507` (16, «قاعدة عمولة جديدة») · `orders/AiOrderModal.tsx:294` (11, «إدخال طلب بالذكاء الاصطناعي») · `orders/CreateOrderModal.tsx:371` (11, «طلب سريع جديد») · `screens/ManufacturingScreen.tsx:736` (11, «تشغيلة إنتاج جديدة») · `confirmation/OwnRulesCard.tsx:634` (10, «قاعدة جديدة») · `screens/CampaignsScreen.tsx:756` (10, «حملة جديدة» / «تعديل الحملة») · `screens/finance/WalletsScreen.tsx:1107` (9, «حركة جديدة — …») · `settings/CourierCredentials.tsx:239` (9, «حساب …») · `products/ProductEditDialog.tsx:137` (8, «تعديل المنتج: …») · `landing-flow/CreateWizard.tsx:345` (7, «إنشاء صفحة هبوط») · `screens/confirmation/ActionDialogs.tsx:364` (7, «تعديل طلب مؤكد») · `ops/PrepEditSheet.tsx:112` (6, «تعديل …») · `screens/CustomersScreen.tsx:598` (6, «إضافة عميل جديد») · `screens/FinanceProfitScreen.tsx:623` (6, «مصروف جديد») · `screens/ProductsScreen.tsx:698` (6, «إضافة منتج جديد») · `screens/finance/CollectionScreen.tsx:1144` (6, «إيصال استلام — …») · `confirmation/JobRolesSection.tsx:192` (5) · `confirmation/distribution/list/DistributionOrdersList.tsx:272` (5, «فلاتر») · `inventory/PlacementSheet.tsx:289` (5, «توزيع الرصيد على المخازن») · `inventory/ReceiveDialog.tsx:77` (5, «استلام بضاعة — …») · `orders/ConfirmationActions.tsx:542` (5) · `screens/AppStoreScreen.tsx:329` (5, «تسجيل تطبيق») · `screens/BenchTestPanel.tsx:130` (5) · `screens/InventoryBalancesScreen.tsx:668` (5, «جرد مخزون») · `screens/tracking/CollectDialog.tsx:244` (5, «استلام المبلغ») · `screens/users/CreateUserModal.tsx:141` (5, «موظف جديد») · `confirmation/WinbackRuleDialog.tsx:133` (4, «قاعدة استرجاع الملغى») · `orders/MigrateOrdersDialog.tsx:136` (4, «ترحيل طلبات قديمة (مشحونة)») · `orders/ShippingSection.tsx:496` (4, «بيانات التتبع») · `production/BatchCostDialog.tsx:125` (4, «كلفة التشغيلة …») · `screens/PermissionsScreen.tsx:525` (4) · `screens/UserDetailScreen.tsx:1265` (4) · `screens/commission/PayoutDialog.tsx:104` (4, «صرف عمولة …») · `screens/confirmation/ActionDialogs.tsx:131` (4, «تأجيل الطلب») · `screens/finance/WalletsScreen.tsx:1594` (4, «محفظة جديدة»), `:811` (4, «العدّ الافتتاحيّ — …») · `screens/users/UserSalary.tsx:280` (4, «صرف الراتب») · `settings/TelegramSourcesCard.tsx:199` (4, «إضافة مصدر تيليجرام») · `inventory/OpeningStockCount.tsx:250` (3, «العدّ الافتتاحيّ للمخزون») · `screens/BlacklistScreen.tsx:247` (3, «حظر رقم») · `screens/StockExitsScreen.tsx:612` (3, «طلب إخراج») · `screens/finance/AssembleStatementDialog.tsx:53` (3, «تجميع الكشف اليدوي») · `screens/finance/SwapDialog.tsx:90` (3, «كان من طرد طلب آخر») · `screens/tracking/TransferDialog.tsx:60` (3, «تحويل الشحنة») · `settings/CourierFees.tsx:519` (3).
Loss on reopen was RUN only for `CreateOrderModal`, and read for `AiOrderModal` (its reset effect). The other 43 are exposed to the same close; whether each loses its draft depends on where its state lives and was not opened one by one.

**Who is hurt**

girls and sellers (the customer is on the line while she retypes — and on a phone the strip above the sheet is under the thumb), supervisor (a sixteen-field commission rule).

**Confidence** — high for the kit and the two order dialogs; medium for «lost» on each of the other 43.

**Backlog** — none found for the kit (RV1048 is the landing design install replacing an unsaved draft — another door).

**Also found as `inventory-07`** — *نماذج العدّ الكبيرة تُغلق بـEscape أو بلمسة خارج النافذة وتضيّع كل ما كُتب بلا سؤال (ورقة الجرد · العدّ الافتتاحيّ · توزيع الرصيد · استلام نقل · صفحة تحقق المنتج)*

- Where: - `src/components/ui/Modal.tsx:103-104` — `if (e.key === 'Escape') { onCloseRef.current(); return; }` · `:241-245` — `<div className="fixed inset-0" onClick={onClose} aria-hidden="true" />` (لا خاصية «لا تُغلق والنموذج متّسخ» في `ModalProps`)
  - `src/components/screens/StockCountsScreen.tsx:370-376` — `{openId && (<SheetDialog … onClose={() => setOpenId(null)} />)}`، والأرقام في `typed` داخل النافذة (`:517`)؛ «رجوع» = `onClose` (`:581-583`)
  - `src/components/inventory/OpeningStockCount.tsx:92-95` — `{open && (<OpeningCountDialog … onClose={() => setOpen(false)} />)}`، والحالة داخلها (`:116-123`: من عدّ، الوقت، الملاحظة، وكل صفوف الكمية/الكلفة/سبب الصفر)؛ `:250` `<Modal isOpen onClose={onClose} title="العدّ الافتتاحيّ للمخزون">`
  - `src/components/inventory/PlacementSheet.tsx:135-141` و`:168-176` و`:289-291` — «توزيع الرصيد على المخازن» بالشكل نفسه
  - `src/components/screens/StockTransfersScreen.tsx:514-515` — `{receiving && (<ReceiveDialog … onClose={() => setReceiving(null)} />)}` («استلام نقل»: عدّ كل منتج وتركيباته وكلف الشحن)
  - `src/components/screens/ProductBarcodesScreen.tsx:76` — «رجوع لقائمة المنتجات» = `onBack={() => setOpen(null)}` والنموذج (`ProductVerifyEditor.tsx:209` `useState(() => formOf(page))`) يُرمى بلا سؤال
- What that auditor saw: أمينة في منتصف ورقة من عشرات الأسطر، أو مالك كتب عدّ المتجر كله في «العدّ الافتتاحيّ»، يضغط Escape (أو يلمس الحافة المعتمة على الجوّال، أو «رجوع»/«إلغاء») فتُغلق النافذة ويذهب كل ما لم يُحفظ. عند الفتح من جديد الخانات فارغة (أو على آخر حفظ). لا سؤال ولا تحذير.
- Proof: test-proof — [`inventory/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx.md`](../proofs/inventory/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx.md) (الشاشة الحقيقية والـModal الحقيقي؛ يفشل اليوم):
  ```
  × Escape with an unsaved number in a box does not throw the number away
  AssertionError: expected '(the sheet closed — 41 and 12 are gon…' to be '41' // Object.is equality
  Expected: "41"
  Received: "(the sheet closed — 41 and 12 are gone)"
  ❯ …/escape-on-the-count-sheet-does-not-drop-what-i-typed.test.tsx:110:69
  Tests  1 failed (1)
  ```
  وباقي النماذج code-proof بالأسطر أعلاه (كلها تُركَّب فقط وهي مفتوحة، وحالتها داخلها).
- Backlog: none found (RV2274 عن Escape يغلق مودالين متراكبين فقط)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-35](../02-fix-plan.md#f-35))

*`frontend-03`* — rule — «a dialog with a changed field is not dismissed by the backdrop or Escape without a word». Code: `Modal` gets an optional `dirty` prop: when true the backdrop does nothing and Escape/✕ ask through the existing `useConfirm` (the WaybillEditor's own sentence); `CreateOrderModal` and `AiOrderModal` pass it and stop wiping on open when the last close was not a success; then the long forms of the list. Tests: the file above; a kit test «a clean dialog still closes on Escape» (keeps `src/components/ui/Sheet.test.tsx:99` green). Risk: low, kit-level, opt-in. Migration: no. Money/stock/customer-data: no.

*`inventory-07`* — - القاعدة: ما كتبه أحد لا يضيع بضغطة غير مقصودة.
- الكود: خاصية واحدة في العدّة — `Modal` يقبل `dirty?: boolean` (أو `onRequestClose` يعيد `false`)؛ مع `dirty` Escape واللمس الخارجي يسألان عبر `useConfirm` بدل الإغلاق. تُمرَّر من: `SheetDialog` (`typed` ≠ ما حُمّل)، `OpeningCountDialog` (أي صف فيه قيمة)، `PlacementSheet` (أي خانة)، `ReceiveDialog` النقل، `SendDialog`/`RequestDialog`، و`ProductVerifyEditor.onBack` (النموذج ≠ `formOf(page)`).
- اختبارات تفشل قبل وتنجح بعد: الملف أعلاه، ومثله لكل نموذج («Escape مع إدخال غير محفوظ يسأل»)، واختبار «نموذج نظيف يُغلق بـEscape كما اليوم».
- الخطر: منخفض، لكنه يمسّ عدّة مشتركة (`Modal`) — يُفعَّل بالخاصية فقط فلا يتغيّر أي مودال آخر. migration: لا. فلوس/مخزون/بيانات زبائن: لا.

---

<a id="a-134"></a>
## A-134 — Timer-driven background reads go through the redirecting client, against the repo's own rule; and a forced sign-in does not bring her back

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Shared frontend kit |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `frontend-09` |

**Where**

- the rule: `src/lib/poll-timeout.ts:13-17` («They stay plain `fetch`, deliberately: `apiFetch` sends the tab to the sign-in or the store picker on a 401/400, which is right for a press and wrong for a request nobody made, that would throw away whatever is being typed.»)
- the redirects: `src/lib/api-client.ts:60` (`window.location.href = … '/login'`), `:71-72` (`CONTEXT_REQUIRED | STORE_REQUIRED` → `'/entry'`)
- timers that use `apiFetch` / `apiJson`: `src/hooks/useNewCartsCount.ts:7,28,39` (60 s; the Sidebar of everybody who sees the carts line), `src/components/confirmation/PullPanel.tsx:120,127` (30 s, on «شغلي»), `src/components/screens/OrdersScreen.tsx:259,352` (30 s, under an open «طلب سريع جديد»), `src/components/screens/DashboardScreen.tsx:117,140` (30 s), `src/components/dashboard/DailyChart.tsx:70,91` (30 s), `src/components/dashboard/WorkToday.tsx:57,64` (60 s), `src/components/confirmation/distribution/strip/AgentsStrip.tsx:136,142` (60 s), `src/components/confirmation/distribution/QueueHealthLink.tsx:30,37` and `src/components/screens/QueueHealthBoard.tsx:36,44` (120 s), `src/components/screens/LeadsLane.tsx:61,69` (120 s). The header's own polls follow the rule: `src/components/shell/NotificationsProvider.tsx:100`, `src/components/shell/MyWork.tsx:46` (plain `fetch` + `pollSignal()`).
- no way back: `src/proxy.ts:302,309` (`redirectTo(req, '/login')` with no return path); `src/app/(system)/login/page.tsx` has no `next` parameter (0 hits).

**What happens**

when the context cookie stops naming a store (it was changed in another tab to a country with no store chosen — see A-123 — or revoked) the next tick, 30–120 s later, sends the tab to `/entry` while she types; when the session is ended from outside, the tick sends it to `/login` on ONE 401 (the «who am I» re-read, `src/context/AppContext.tsx:144-149`, deliberately asks twice and lets the server decide). After signing in she is on her first screen, not where she was.

**What should happen**

background reads never navigate; sign-in returns to the address she was on.

**Steps to reproduce**

1. Tab A: `/orders`, «طلب جديد», type a customer. 2. Tab B: header chip → `/entry?change=1` → choose another country and stop at the store step. 3. Within 30 s tab A is at `/entry`; the typed order is gone.

**Proof**

code-proof — the lines above.

**Who is hurt**

girls and sellers (a typed order lost at a moment they pressed nothing; the first screen after sign-in).

**Confidence** — high for the code path; it needs a context or session change during typing.

**Backlog** — none found.

**Independent check of `frontend-09`** — CONFIRMED

- Evidence re-read: src/lib/api-client.ts:60 — `window.location.href = code === 'SESSION_REPLACED' ? '/login?replaced=1' : '/login';` and :71-72 — `if (code === 'CONTEXT_REQUIRED' || code === 'STORE_REQUIRED') {` / `window.location.href = '/entry';`. A timer that goes through it: src/hooks/useNewCartsCount.ts:28 — `const res = await apiFetch('/api/abandoned-carts/summary');` with :39 — `const timer = setInterval(read, EVERY_MS);`.
- Corrections: (1) All ten loaders and their timers open at the cited lines, and `apiFetch` has no opt-out. (2) "Against the repo's own rule" is too strong. src/lib/poll-timeout.ts:4-17 is written about three polls — «The header's work chips, the bell and the «who am I» re-read» — and the backlog calls the two fetch styles deliberate (RV2303: «قواعد جلب مختلفة عن قصد»). Say "against the reasoning that file states". (3) The `/entry` step needs the other country to have more than one store: with one, the picker's next read chooses it for her (src/app/api/context/route.ts:20, «Skip rules (one country / one store) are applied and persisted here») and nothing is missing. (4) The proxy's `redirectTo` is at src/proxy.ts:62-67 (`url.search = '';`), used at :302 and :309; the login's three `router.push` are at lines 74, 149 and 213 of src/app/(system)/login/page.tsx.
- Backlog: not in the backlog. Adjacent: RV2303 (`MyWork` on plain `fetch` and `WorkToday` on `apiFetch`, about the doubled request) and RV1955 (the 30-day context cookie that sends her to `/entry` once).
- On the severity: fits (منخفض).

**Lead's note** — Wording corrected by the independent check: «against the repo's own rule» is too strong — `src/lib/poll-timeout.ts` states its reasoning for three polls (the header chips, the bell, «who am I») and the backlog calls the two fetch styles deliberate (RV2303). Read the finding as «against the reasoning that file states».

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

`apiFetch(…, { background: true })` that returns the 401/400 instead of navigating, used by the ten loaders; carry a same-origin `?next=<path>` through `proxy.ts` and the 401 redirect and honour it after sign-in. Tests: one for the option; a source guard «a `useLiveRefresh({ everyMs })` loader does not call the redirecting client». Risk: low. Migration: no. Money/stock/customer-data: no.

---

<a id="a-135"></a>
## A-135 — 124 `type="number"` boxes in 62 files have no wheel guard: scrolling with the pointer over a focused amount changes the amount

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Shared frontend kit |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `frontend-10` |

**Where**

no wheel handler for inputs exists (`grep -rn "onWheel\|'wheel'" src` → only `shell/IdleGuard.tsx:68` and `confirmation/rules-editor/pro/canvas/Canvas.tsx:304-311`); `src/components/ui/Input.tsx:35,75` passes `type` through. All places (under `src/components/`, storefront/landing/public left out):
- money / rates: `screens/finance/WalletsScreen.tsx:1210,1237,1543,1678` · `screens/finance/CollectionScreen.tsx:1202,1219` · `screens/finance/ManualStatementDialog.tsx:119` · `screens/finance/SwapDialog.tsx:177` · `screens/finance/ClosingScreen.tsx:289` · `screens/finance/BackfillOldDraws.tsx:157` · `screens/tracking/CollectDialog.tsx:328` · `screens/tracking/DeliverDialog.tsx:210` · `screens/tracking/HandoverPanel.tsx:298,309` · `screens/commission/PayoutDialog.tsx:169` · `screens/users/UserSalary.tsx:227,363,416` · `screens/FinanceProfitScreen.tsx:653` · `screens/CommissionSettingsScreen.tsx:670,688,702,753,791,839` · `settings/ExchangeRatesCard.tsx:136` · `settings/PartnersCard.tsx:154` · `settings/AgentCommissionCard.tsx:83,85,109,111,123` · `settings/CourierFees.tsx:83,336,358,376,415,576,586,595` · `settings/PenaltyRulesCard.tsx:207,230,241` · `production/BatchCostDialog.tsx:138,177` · `products/FixedCostEditor.tsx:86` · `products/ProductOffers.tsx:583,594,611` · `products/ProductEditDialog.tsx:158` · `screens/ProductsScreen.tsx:732` · `orders/ShippingSection.tsx:512` · `screens/confirmation/ActionDialogs.tsx:514`
- quantities / stock: `orders/ProductLinesEditor.tsx:70,538,560` · `orders/OrderLinesCard.tsx:522` · `orders/AiOrderModal.tsx:502,537` · `ops/PrepEditSheet.tsx:172` · `inventory/ReceiveDialog.tsx:137,163` · `screens/InventoryBalancesScreen.tsx:712,740` · `screens/ManufacturingScreen.tsx:794,825,834,843,852,917` · `screens/ReturnsScreen.tsx:1140` · `products/ProductVariants.tsx:350,368,389` · `products/ProductAttributes.tsx:162`
- settings / rules: `confirmation/OwnRulesCard.tsx:791,856` · `confirmation/WinbackBulkCard.tsx:207,327,328` · `confirmation/winback/WinbackBucketControls.tsx:92` · `confirmation/winback/WinbackRulesSection.tsx:115,136,208` · `confirmation/rules/ForcedEditor.tsx:41,42` · `confirmation/rules/plan/PlanBuilder.tsx:120,144` · `confirmation/rules-editor/pro/panels/PropertiesPanel.tsx:133,146` · `confirmation/rules-editor/simple/analysis/ExperimentCard.tsx:80` · `…/builder/EffectsRow.tsx:33,86` · `…/builder/FilterRow.tsx:22,26,39` · `…/builder/OneOffRow.tsx:43,60` · `…/builder/QuotaRow.tsx:15` · `…/builder/StackRows.tsx:27,35,37` · `…/duplicates/DuplicatesCard.tsx:83` · `…/order/PlanOrder.tsx:97,136` · `settings/ConfirmationRuleEditor.tsx:361,384,414` · `settings/CourierCredentials.tsx:266,274` · `settings/GameNumbersCard.tsx:97` · `settings/PerformanceSettingsCard.tsx:114,131,147` · `settings/PostOrderOfferCard.tsx:128` · `settings/QueueModesCard.tsx:65,67` · `performance/EodReportForm.tsx:116` · `screens/AbandonedCartsScreen.tsx:421` · `screens/BenchTestPanel.tsx:192,276` · `screens/CampaignsScreen.tsx:871` · `screens/LandingPageEditorScreen.tsx:1039` · `screens/StoreThemeScreen.tsx:946`

**What happens**

a native number box that has the focus takes the mouse wheel as «one step up / down». A treasurer types 250 in «حركة جديدة — …», scrolls the long dialog with the pointer still on the box, and saves 249 or 251 (or ±0.01 with a small `step`). Nothing marks the change.

**What should happen**

the wheel scrolls the page; a figure changes only by typing (the 59 boxes already written as text with `inputMode` behave so).

**Steps to reproduce**

1. Desk browser (Chrome), `/finance/wallets` → a wallet → «حركة جديدة». 2. Click the amount box, type 250, keep the pointer on it, roll the wheel one notch. 3. The box reads 249 / 251.

**Proof**

code-proof (no guard anywhere + the list). Not run in a real browser from here (jsdom does not implement the stepping) — see «لم يثبت».

**Who is hurt**

money (an amount one unit off, by the person who is sure of what she typed), stock (a quantity), owner (a rule's number).

**Confidence** — medium — a well-known Chrome behaviour, not executed here; one manual check raises it.

**Backlog** — none found.

**Independent check of `frontend-10`** — CONFIRMED

- Evidence re-read: A grep of `onWheel|'wheel'` over src finds only src/components/shell/IdleGuard.tsx:68 — `const WATCHED = ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart'] as const;` (an activity listener) and the canvas zoom at src/components/confirmation/rules-editor/pro/canvas/Canvas.tsx:304-311. src/components/ui/Input.tsx:75 — `type={secret && revealed ? 'text' : type}`. The browser fact was run locally on a scratch page, not the app ([`verify/wheel.html.md`](../proofs/verify/wheel.html.md), driven by [`verify/wheel-run.mjs.md`](../proofs/verify/wheel-run.mjs.md); headless Chrome for Testing 158, no network): a focused number box with the pointer on it and one wheel notch went 250 → 249; unfocused it stayed 250 and the page scrolled; with a `wheel` → `blur()` guard it stayed 250.
- Corrections: (1) The list is exact: 124 boxes in 62 files, every file:line matching a grep of `type="number"` under src/components with the storefront, landing, landing-editor, store and public folders left out. (2) "Not run in a real browser" can be replaced: it reproduces in Chrome 158, headless, with a synthetic wheel through the DevTools input pipeline — still not a hand on a mouse and not the app's own screen, and only Chrome was tried. (3) In that run the page did not scroll while the pointer was on the focused box, so the scenario is "she rolls to scroll, nothing scrolls, the figure moves". (4) "The 59 boxes already written as text with `inputMode`": 59 lines carry a decimal or numeric `inputMode`, but 12 of them are `type="number"` as well and sit in the list of 124 (for example src/components/confirmation/WinbackBulkCard.tsx:207, 327, 328 and src/components/screens/finance/BackfillOldDraws.tsx:157); 47 are text boxes.
- Backlog: not in the backlog (greps: `onWheel`, `wheel`, «العجلة», `type="number"`). RV603 is another defect of number boxes: unreadable text read as empty.
- On the severity: fits; not overstated — the browser behaviour is real, and it needs the focus and the pointer on the box.

**Lead's note** — The browser fact was reproduced by the independent check on a scratch page (not the app's own screen; Chrome only): a focused number box under the pointer went 250 → 249 on one wheel notch and the page did not scroll; unfocused it stayed 250; with a `wheel → blur()` guard it stayed 250. Of the 59 boxes written with `inputMode`, 12 are `type="number"` as well and sit inside the 124.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

in the kit `Input` and the raw `<input type="number">`: `onWheel={(e) => e.currentTarget.blur()}` for `type="number"`, or move the money boxes to text with `inputMode="decimal"` as the newer screens do. Tests: a kit test that a wheel event on a focused number box blurs it. Risk: low. Migration: no. Money/stock/customer-data: no arithmetic; it protects typed amounts.

---

<a id="a-136"></a>
## A-136 — The shell's counters move by their own clock only: after her own action they stay old for up to a minute

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Shared frontend kit |
| Class | caching |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `frontend-11` |

**Where**

`src/components/shell/NotificationsProvider.tsx:75,144` (60 s; feeds the bell, the cards and the Sidebar / HubTabs badges through `byRoute`), `src/components/shell/MyWork.tsx:31,77` (60 s; the header chips), `src/hooks/useNewCartsCount.ts:7,39` (60 s; the carts badge). `grep -rn "useNotifications()" src/components` → `shell/NotificationCards.tsx:42`, `shell/Sidebar.tsx:52`, `shell/NotificationBell.tsx:81`, `shell/HubTabs.tsx:59` — no screen calls `refresh()` after a write, and `MyWork` / `useNewCartsCount` expose none.

**What happens**

she confirms her last order on «شغلي» and the header chip still shows the old count; she handles a cart and the sidebar badge still counts it; both right themselves within 60 s or on the next return to the tab.

**What should happen**

a counter the person has just changed moves with the action.

**Steps to reproduce**

1. «شغلي» with N orders: confirm one. 2. The desk list shows N−1 at once; the header chip keeps N until the next minute tick.

**Proof**

code-proof (the three timers are the only triggers besides `visibilitychange`).

**Who is hurt**

girls (a number that disagrees with the list under it for a minute); nobody's money.

**Confidence** — high.

**Backlog** — none found (RV2514 is the cost of the desk's own reads).

---

**Independent check of `frontend-11`** — CONFIRMED

- Evidence re-read: src/components/shell/NotificationsProvider.tsx:144 — `const timer = setInterval(() => poll('tick'), POLL_MS);` (`const POLL_MS = 60_000;` at :75); src/components/shell/MyWork.tsx:77 — `const tick = setInterval(() => poll('tick'), POLL_MS);`. The only caller of the provider's `refresh` is the bell itself: src/components/shell/NotificationBell.tsx:106 — `if (next) await refresh();`.
- Corrections: (1) "known: none found" is wrong: RV523 covers it. (2) The lines hold. The triggers are the mount, the 60-second tick and a return to the tab, each behind the gate. No change event exists to hook: the only `dispatchEvent` calls in the components are `ORDER_PLACED` (landing/OrderForm.tsx:400) and `MODE_CHANGED_EVENT` (distribution/mode/ModeBar.tsx:61), both under src/components.
- Backlog: RV523 — «شريط الأرقام العلوي والإشعارات و«شغلك اليوم» لا تتحدّث بعد إجراء المستخدم ولا تجمع طلبها», with the fix noted there: «`WorkProvider` واحد + إشارة بعد كل كتابة ناجحة». It names the header chips and the notifications; the carts badge (`useNewCartsCount`) is the only part not in the backlog. RV2514 is, as the finding says, the cost of the desk's own reads.
- On the severity: fits.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

one small event (`window.dispatchEvent(new Event('zaki:work-changed'))` after the desk's writes and the carts' writes) that the three pollers listen to through their existing gates. Tests: a jsdom test that the event triggers one read and respects the gate. Risk: low. Migration: no. Money/stock/customer-data: no.

