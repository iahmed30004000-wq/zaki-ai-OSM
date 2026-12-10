# finance — map of the screens and the doors

Read at HEAD `7af334d`. Page files live under `src/app/(system)/(shell)/…/page.tsx` (each only returns its screen component); the page
permission is the route registry's (`src/lib/route-registry.ts:262-274,449` — ANY of the keys listed opens the page).
Marks: **[whole]** read line by line · **[partial]** fragments read + labels/doors extracted by script (`_tools/ui.py`, `_tools/btn.py`) —
labels are as drawn, field validation only where written · **[not read]**. `phone` = `useIsPhone()` (under 768px).

## 1. Screens

### /finance/agents — «عهدة المندوبين» · `finance/agents/page.tsx` · `src/components/screens/AgentCustodyScreen.tsx` [partial] · page: `settlement.view` | `settlement.review`
- reads: `GET /api/finance/agents` (list, `settlement.view`) · `GET /api/finance/agents?id=…` (one agent, `settlement.view`)
- list: one card per agent (kind AGENT) — tiles «طلبات بيده» (count + value) · «حصّله (مؤكَّد)» · «أجوره علينا (مؤكَّد)» · balance tile («—» when only unconfirmed orders exist) · sentence «و{n} طلباً سُلّم بلا مبلغ مسجَّل (قيمة الطلبات …) — غير محتسب»
- detail (after choosing an agent; button «كل المندوبين» goes back): cards «ما زال بيده» (طلبات خرجت معه ولم تُغلق بعد — بضاعة، لا مال) · «حصّله ولم يسلّمه» · «سُلّمت ولا مبلغ مؤكَّد»; empty «لا طلبات في هذه العهدة» / «لا مندوبين لهذا المتجر»
- no write button on this screen (collection happens in «متابعة الشحن» / «المطابقة ← يدوي»)
- phone: rows become stacked cards (`:256`), figures forced `dir="ltr"` (`:431`)

### /finance/collection — «التحصيل والكشوف» · `finance/collection/page.tsx` · `src/components/screens/finance/CollectionScreen.tsx` [partial] · page: `settlement.upload` | `settlement.view`
- reads: `GET /api/finance/statements` (`settlement.view`) · `GET /api/ops/references` (couriers) · `GET /api/finance/wallets` (`finance.cashbox_view` or `settlement.upload`)
- card «استيراد كشف» (form; on a phone a bottom sheet behind the button «استيراد كشف», `:1060-1072`)
  - «شركة الشحن» select (required, «اختر…») · «مرجع الكشف» text · «ملف الكشف (Excel أو CSV)» file
  - «استيراد» → `POST /api/finance/statements` (`settlement.upload`)
- list of statements (empty: «لا توجد كشوف مستوردة بعد.» / «لا كشوفَ في هذه الفترة»), per statement:
  - «تجميع» → dialog `AssembleStatementDialog` → `POST /api/finance/statements/[id]/assemble` (`settlement.upload`) [dialog not read]
  - «إيصال استلام» → dialog «إيصال استلام — {reference}»: «المحفظة التي وصل إليها المبلغ» select (required) · «المبلغ الواصل» number · exchange rate (drawn only when the wallet's currency ≠ the statement's) · proof file + name (optional) · «ملاحظة (اختيارية)» → `POST /api/finance/statements/[id]/receipts` with a client key `receiptId` (`settlement.upload`); answer «سُجِّل إيصال الاستلام — لم تتحرك المحفظة بعد…»
  - receipt row: proof link → `GET …/receipts/[receiptId]/proof` (`settlement.view`) · replace proof → `PUT …/proof` (`settlement.upload`) · «احذف الإيصال» → `DELETE …/receipts/[receiptId]` (`settlement.upload`)
  - «مطابقة» / «شغّل المطابقة» / «تمت المطابقة» → `POST /api/finance/statements/[id]/match` (`settlement.review`)
  - «تفسير الفرق» → dialog «تفسير الفرق — {reference}» (textarea, placeholder «مثال: خصمت الشركة رسوم إرجاع شحنتين») → `PATCH /api/finance/statements/[id]` `{explanation}` (`settlement.review`)
  - «اعتماد» (title «اعتماد الكشف — عندها تُسجَّل حركة المحفظة») → `PATCH /api/finance/statements/[id]` `{approve:true,…}` (`settlement.approve`); on 409 «possible double hand movement» dialog «حركة يدوية بنفس المبلغ — {reference}»: «رجوع» · «اعتمد هيك» · «اعكس اليدوي واعتمد» (needs `finance.cashbox` on the server); on 409 `SHORTFALL_UNNAMED` → `ShortfallPeopleDialog` «من يتحمّل الفرق؟» (a person per line or «على الشركة») [dialog not read]
  - settle the clean lines (button drawn with the per-line switch) → `POST /api/finance/statements/[id]/settle-clean` (`settlement.approve`)
  - «إغلاق المطابقة» (title «…عندها تتسوّى الطلبات، بلا أي حركة جديدة بالمحفظة») → `POST /api/finance/statements/[id]/close` (`settlement.approve`)
  - «إلغاء الاستيراد» / «حذف المسوّدة» → `DELETE /api/finance/statements/[id]` (`settlement.upload`; unapproved only)
- phone: import form as a bottom sheet; statement rows as cards (`:773`); refused import shown under the button (`:1052`)

### /finance/matching — «المطابقة» · `finance/matching/page.tsx` · `src/components/screens/finance/MatchingScreen.tsx` [partial] · page: `settlement.review`
- reads: `GET /api/finance/statements` · `GET /api/finance/statements/[id]` (`settlement.view`)
- top: «الكشف» select («اختر كشفاً…») · run matching → `POST /api/finance/statements/[id]/match` (`settlement.review`) · search/filter of lines (`QueueTools`) · `SearchAllStatements` → `GET /api/finance/statements/search` (`settlement.view` + `customers.view`)
- groups (fold cards, each «عرض/إخفاء», «{n} بلا بتّ»): «مطابق» · «فرق في المبلغ» · «في الكشف وليس عندنا» · «مستبعدة — مرتجع أو مؤجل» · «طلبات لم يذكرها أي كشف»; empty states «لم تُشغَّل المطابقة على هذا الكشف بعد» / «لا أسطر في هذه المجموعة» / «ما في سطر بهالبحث أو الفلتر»; «اعرض … أكثر» pages rows client-side
- per difference row (`DifferenceActions.tsx`): textarea (aria «تفسير القرار», required — `EXPLANATION_SENTENCE`) · «اعتُمد رقم الشركة» · «رقمنا هو المعتمد» · «طلب تبديل» · «قيد المراجعة» (words from `src/lib/settlement-difference.ts:46-47,92`; a button the decision matrix refuses is greyed with its sentence) → `POST /api/finance/statements/[id]/matches/[matchId]/resolve` `{resolution, note[, exchange]}` (`settlement.review`) · after an answer: badge + «غيّر البتّ»
- «بتّ جماعي» (`BulkDecide.tsx`): «أسطر بكلمة واحدة للشركة» · «البتّ» · «التفسير» → `POST …/decisions` (`settlement.review`)
- «صلّح الطلب» (`FixOrderButton.tsx`) and «تسليم جزئي» (`PartialDeliveryButton.tsx`) → order-fix / partial doors that re-run the matcher (`src/lib/matching-fix.ts`, `partial-from-matching.ts`) [buttons not read; routes outside this folder]
- line with no order: `LinkLineDialog` → `GET/POST …/matches/[matchId]/link` (`settlement.review`; GET also `customers.view`) · `SwapDialog` → `GET/POST …/swap` (`settlement.review`) · «ركّن كل السطور بلا طلب ({n})» → `POST …/park-unlinked` (`settlement.review`)
- «طلبات لم يذكرها أي كشف» row (`NotMentionedActions.tsx`) → `POST …/matches/[matchId]/order-action` (`settlement.review`; one action also asks `orders.unlock`)
- `DifferencesByPerson.tsx` → `GET /api/finance/settlement-differences` (`settlement.review`)
- tab «يدوي — بلا كشف» (`ManualMatching.tsx` [not read]): «اختر كل ما بانتظار التسليم ({n})» · «اختر كل ما بانتظار التحصيل ({n})» · «إلغاء الاختيار» · «رجعت ({n})» · «تم تسليمها ({n})» (bulk deliver doors of «متابعة الشحن») · «مطابق يدوي ({n})» → `ManualStatementDialog` → `POST /api/finance/statements/manual` (`settlement.upload`) · «استلمت منه ({n})» → `CollectDialog` → `POST /api/ops/tracking/collect`
- phone: full-width select and buttons; the pin column of the table is dropped (`:1017`); a hint under the select when the statement has no receipt (`:380`)

### /finance/closing — «الإغلاق اليومي» · `finance/closing/page.tsx` · `src/components/screens/finance/ClosingScreen.tsx` [whole] · page: `finance.cashbox_view`
- reads: `GET /api/finance/closing?date=YYYY-MM-DD` (`finance.cashbox_view`)
- header: date input (default = the browser's UTC day, `max` = the same; `:46,:90`)
- one row per active wallet of the store (empty «لا محافظ نشطة»): «رصيد الدفاتر» (the balance NOW) · the recorded count and difference · state · blocked-by sentence «إغلاق {date} فيه فرق … بلا تفسير»
  - «تسجيل الجرد» / «تعديل الجرد» → dialog «جرد {wallet} — {date}» (shows «رصيد الدفاتر: {now}» and the live «الفرق»): «المبلغ المعدود فعلياً» number (required) · «سبب الفرق (إلزامي)» textarea, drawn when the difference ≠ 0 (placeholder «مثال: سلفة نقدية لمندوب لم تُسجَّل بعد») → `POST /api/finance/closing` `{walletId, date, actualBalance, explanation?}` (`finance.cashbox`)
  - «اعتماد» (title «يعتمده شخص غير من سجّل الحركات أو الجرد») → `PATCH /api/finance/closing` `{closingId}` (`finance.closing_approve`; 403 `SEGREGATION_OF_DUTIES`, 409 `CLOSING_OUT_OF_DATE` / `EXPLANATION_REQUIRED` / `ALREADY_APPROVED`)
- phone: rows as cards; «اعتماد» drawn as a full-width button under the card (`:199`); money with explicit minor unit

### /finance/wallets — «المحافظ والحركات» · `finance/wallets/page.tsx` · `src/components/screens/finance/WalletsScreen.tsx` [partial] · page: `finance.cashbox_view`
- reads: `GET /api/finance/wallets` · `GET /api/finance/wallets/[id]/movements` (`finance.cashbox_view`)
- wallets strip: «محفظة جديدة» → dialog «محفظة جديدة»: «البلد» (from `GET /api/geo/countries`) · «اسم المحفظة» · «العملة» · «الرصيد الافتتاحي» → `POST /api/finance/wallets` (`finance.wallets_manage`); empty «لا محافظ بعد» / «أنشئ أول محفظة»
- chosen wallet header: «عدّل الاسم» (inline «احفظ» / «ألغِ») · «أوقف المحفظة» / restart → `PATCH /api/finance/wallets/[id]` (`finance.wallets_manage`) · «تعديل شكل المحفظة» (`WalletLookDialog`) → `PATCH …/wallets/[id]`, image → `POST …/wallets/[id]/image` · «احذف» → `DELETE /api/finance/wallets/[id]` · «سجّل العدّ الافتتاحيّ» → dialog «العدّ الافتتاحيّ — {wallet}» → `POST …/wallets/[id]/opening-count` (`finance.cashbox`; once, only with no movements)
- «حركة جديدة» → dialog «حركة جديدة — {wallet}»: direction · «المبلغ ({currency})» · «البند» (category) · «الطرف» / «البيان» · when «سحب شريك»: «الشريك», «ما يعادله بعملة المتجر ({code}) — اختياري» → `POST /api/finance/partners/draws` (`finance.partners` + `finance.cashbox`) · when an expense: «نوع المصروف», «التاريخ» → `POST /api/finance` (`finance.create`) · otherwise «الملاحظة (إلزامية)», «تاريخ الحركة الفعلي» → `POST /api/finance/wallets/[id]/movements` (`finance.cashbox`; only ADJUSTMENT / OTHER by hand)
- movements table (empty «لا حركاتٍ على هذه المحفظة» / «سجّل أول حركة»): «تفاصيل الحركة» · «قيد عكسي» (every movement that is neither reversed nor a reversal, for `finance.cashbox`) → dialog «قيد عكسي» (reason, min 5) → `PATCH /api/finance/wallets/[id]/movements` `{movementId, reason}` (`finance.cashbox`; an expense also needs `finance.update`, a partner draw `finance.partners`)
- section «الشركاء» (`PartnersSection.tsx`, `finance.partners`): `GET /api/finance/partners/statement`; «سحوبات الشركاء» list, «عكس» → dialog «عكس سحب شريك» («تراجع» / «اعكس السحب») → `PATCH …/wallets/[id]/movements`; empty «ما في شركاء محفوظين» → «افتح قواعد المال»
- section «المسحوبات» (`WithdrawalsSection.tsx`): `GET /api/finance/partners/withdrawals…` — «مجموع المسحوبات بهالمتجر», «المسحوبات بكل المتاجر», «سجل المسحوبات» («تفاصيل الحركة», «عدّل السعر»), «قديمة — غير مربوطة بمحفظة»
- `BackfillOldDraws.tsx` «عبّي السعر للقديم بسعر اليوم»: «اعرض المعاينة» → `GET …/partners/draws/backfill` · «أكّد وعبّي» → `POST` · edit dialog «عدّل «ما يعادله»…» («احفظ» / «امسح») → `PATCH` (all `finance.partners`)
- `HistoryExport.tsx` [not read] → `GET /api/finance/history/movements|transfers|withdrawals`
- phone: header buttons full width, wallet strip stacked (`:292,:361,:438`)

### /finance/transfers — «التحويلات» · `finance/transfers/page.tsx` · `src/components/screens/finance/TransfersScreen.tsx` [partial] · page: `finance.cashbox_view`
- reads: `GET /api/finance/wallets?scope=transfer` (every wallet of the company) · `GET /api/finance/transfers`
- form: «من محفظة» · «إلى محفظة» · «عكس الاتجاه» · amount(s) and rate (two faces of the rate; drawn when the currencies differ) · «الملاحظة (إلزامية)» · «تاريخ الحركة الفعلي» → «تحويل» → `POST /api/finance/transfers` with a client key `transferId` (`finance.cashbox`)
- list (empty «لا تحويلاتٍ في هذه الفترة»): «تفاصيل التحويل» · «قيد عكسي» → `ReverseTransferDialog` → `PATCH /api/finance/transfers/[id]` (`finance.cashbox`)
- phone: buttons stacked/full width; the rate shown under the row (`:584`)

### /finance/profit — «الأرباح» · `finance/profit/page.tsx` · `src/components/screens/FinanceProfitScreen.tsx` [partial] · page: `finance.view`
- reads: `GET /api/finance?from&to` · `GET /api/finance/profitability?limit=20` (`finance.view`) · `GET /api/finance/wallets`
- tiles «إيراد الموصَّل» · «صافي الربح» · «كلفة البضاعة» · «المصاريف التشغيلية»; cards «من أين جاء الربح» · «المصاريف حسب النوع — هذا الشهر» · «سجل المصاريف» · «ربحية المنتجات»
- «سجّل مصروفاً» → dialog «مصروف جديد»: «البند *» · «النوع *» · «المبلغ *» · «من محفظة *» · «التاريخ *» · «ملاحظات» → «احفظ المصروف» → `POST /api/finance` (`finance.create`)
- expense row «إلغاء المصروف» → dialog «إلغاء مصروف»: «سبب الإلغاء *» (min 5) → «ألغِ المصروف» → `PATCH /api/finance` (`finance.update`)
- phone: the waterfall and the product table become stacked lists (`:424,:564`)

### /finance/rules — «قواعد المال» · `finance/rules/page.tsx` · `src/components/screens/FinanceRulesScreen.tsx` [whole, 36 lines; its cards not read] · page: `settings.view`
- `PerLineSettlementCard` → `GET/PUT /api/settings/per-line-settlement` (`settings.view` / `settings.manage`)
- `PartnersCard` → `GET/PUT /api/finance/partners` (`finance.partners`; drawn only for its holder)
- `ExchangeRatesCard` → `GET/PUT /api/finance/exchange-rates` (`finance.partners`)

### /settings/commission — «العمولات» · `settings/commission/page.tsx` · `src/components/screens/CommissionSettingsScreen.tsx` [partial] + `src/components/screens/commission/*` · page: `commission.view`
- reads: `GET /api/settings/commission` (`commission.view`) · `GET /api/finance/commission?period=<current UTC month>` (`finance.view`; a failure is swallowed — `:130-135`)
- rules list (empty «لا قواعد عمولة بعد» / «أضف أول قاعدة»): «قاعدة جديدة» → dialog «قاعدة عمولة جديدة» (who: role or person from `GET /api/users?role=`; «شكل القاعدة»; value; period; tiers with «اسم الشريحة» / «حذف الشريحة»; start date) → `POST /api/settings/commission` (`commission.manage`) · «إنهاء العمل بها» → dialog «إنهاء العمل بـ «{rule}»» → «إنهاء» → `PATCH /api/settings/commission` (`commission.manage`)
- card «عمولات الشهر الحالي ({YYYY-MM})»: per person «محتسبة» · «مستحقة» · «مدفوعة» · «معكوسة» (one currency label for all); «صرف» (drawn when `payable > 0` and the viewer holds `finance.create`) → `PayoutDialog` «صرف عمولة {name}»: `GET /api/finance/commission/payout?userId=` (`finance.view`; owed per currency, every company wallet) → wallet per currency → «صرف» → `POST /api/finance/commission/payout` (`finance.create`)
- `FairnessPanel` («وكلاء التأكيد» / «المسوّقون») from the same GET · `PeriodProgress` → `GET /api/finance/commission/progress` (`commission.view` | `settings.view`)
- phone: «قاعدة جديدة» moves under the title; a tiered rule shows its bands on its card (`:158,:190,:278`)

### /control/penalties — «خصومات الموظفين» · `control/penalties/page.tsx` · `src/components/screens/PenaltiesScreen.tsx` [partial] · page: `penalties.view`
- reads: `GET /api/team/penalties?status=` (`penalties.view`; current store, newest 300) · `GET /api/team/penalties?people=1` (`penalties.decide`)
- tabs (segmented, aria «حالة الخصم»): «بانتظار القرار» · «معتمدة» · «الكل»
- per row, for `penalties.decide`: «اعتمد الخصم» (one press) · «ألغِ» (reason required) · «حوّل لموظف آخر» (shortfall only; choose a person) · «ارتجاع» (reason required; refused after a payslip) → `POST /api/team/penalties` `{penaltyId, action: apply|waive|retarget|reverse, note?, userId?}` (`penalties.decide`; 409 `SELF_DECISION`, `CHANGED`, …)
- phone: no `useIsPhone` in this file (responsive classes only)

### other places that touch the area
- employee file «الراتب» (`UserSalary.tsx` [not read]) → `GET/POST /api/payroll/payslip` (`payroll.pay` + `payroll.view` to read, `payroll.pay` to pay)
- performance card (`CommissionPreview.tsx` [not read]) → `GET /api/performance/commission-preview` (`payroll.view`)
- settings cards `AgentCommissionCard` → `/api/settings/agent-commission` (`settings.view` / `settings.manage`), `PenaltyRulesCard` → `/api/settings/penalty-rules` (`settings.view` / `penalties.rules`) [not read]
- «متابعة الشحن»: «استلمت منه» → `POST /api/ops/tracking/collect` (the hand collection that settles orders and writes one IN movement) — owned by another area, read here lines 150-387

## 2. API routes

`ctx` = `requireContext()` (company + store + country). «store» in the scope column means the row is looked up with the context's store.

| METHOD path | route file (under `src/app/api/`) | permission checked | scope | what it writes | UI caller |
|---|---|---|---|---|---|
| GET /api/finance | finance/route.ts | finance.view | store | — (profit, expenses; heavy-lane cache) | FinanceProfitScreen |
| POST /api/finance | finance/route.ts | finance.create | wallet of the store or shared | Expense + WalletMovement OUT (one tx); no press key | FinanceProfitScreen, WalletsScreen |
| PATCH /api/finance | finance/route.ts | finance.update | store | void expense + reversing movement (`cancelExpense`) | FinanceProfitScreen |
| GET /api/finance/summary | finance/summary/route.ts | finance.view | store | — | no UI caller |
| GET /api/finance/profitability | finance/profitability/route.ts | finance.view | [not read] | — | FinanceProfitScreen |
| GET /api/finance/agents | finance/agents/route.ts | settlement.view | store | — | AgentCustodyScreen |
| GET /api/finance/closing | finance/closing/route.ts | finance.cashbox_view | store | — | ClosingScreen |
| POST /api/finance/closing | finance/closing/route.ts | finance.cashbox | wallet of the store | DailyClosing upsert (unconditional update arm) | ClosingScreen |
| PATCH /api/finance/closing | finance/closing/route.ts | finance.closing_approve | wallet of the store | DailyClosing → APPROVED (conditional) | ClosingScreen |
| GET /api/finance/commission | finance/commission/route.ts | finance.view | company (entries) / store (fairness) | — | CommissionSettingsScreen |
| POST /api/finance/commission | finance/commission/route.ts | finance.create | store | CommissionEntry ACCRUED (≤500 orders) | no UI caller |
| GET /api/finance/commission/payout | finance/commission/payout/route.ts | finance.view | company | — | PayoutDialog |
| POST /api/finance/commission/payout | finance/commission/payout/route.ts | finance.create | company wallets | CommissionPayout, entries → PAID, WalletMovement OUT (`payCommission`) | PayoutDialog |
| GET /api/finance/commission/progress | finance/commission/progress/route.ts | commission.view or settings.view | store | — | PeriodProgress |
| GET/PUT /api/finance/exchange-rates | finance/exchange-rates/route.ts | finance.partners | company | PUT: rates [not read] | ExchangeRatesCard, WalletsScreen |
| GET /api/finance/history/movements · transfers · withdrawals | finance/history/*/route.ts | finance.cashbox_view · finance.cashbox_view · finance.partners | store | — (export) | HistoryExport |
| GET/PUT /api/finance/partners | finance/partners/route.ts | finance.partners | company | PUT: Partner create/update | PartnersCard |
| POST /api/finance/partners/draws | finance/partners/draws/route.ts | finance.partners + finance.cashbox | wallet of the store | WalletMovement OUT PARTNER_DRAW (wallet row lock + 30 s twin check) | WalletsScreen |
| GET/POST/PATCH /api/finance/partners/draws/backfill | …/draws/backfill/route.ts | finance.partners | store | equivalents of old draws [not read] | BackfillOldDraws |
| GET /api/finance/partners/statement | …/partners/statement/route.ts | finance.partners | store | — | PartnersSection, WalletsScreen |
| GET/POST/PATCH/PUT /api/finance/partners/withdrawals | …/partners/withdrawals/route.ts | finance.partners | store | standing amounts / old withdrawals [not read] | WalletsScreen, WithdrawalsSection |
| GET /api/finance/settlement-differences | finance/settlement-differences/route.ts | settlement.review | store | — | DifferencesByPerson |
| GET /api/finance/statements | finance/statements/route.ts | settlement.view | store | — (100 newest; `receiptGap` per row) | CollectionScreen, MatchingScreen |
| POST /api/finance/statements | finance/statements/route.ts | settlement.upload | store | CourierStatement + lines (hash unique per company) | CollectionScreen |
| GET /api/finance/statements/[id] | finance/statements/[id]/route.ts | settlement.view | store | — | CollectionScreen, MatchingScreen, HandoverPanel |
| PATCH /api/finance/statements/[id] | same | settlement.approve (approve) · settlement.review (explanation) · finance.cashbox (reverse the hand twin) | store | approval: claim → WalletMovement IN per receipt → close + `settleStatement` when no line is open, else `settleCleanLines` when the switch is on | CollectionScreen |
| DELETE /api/finance/statements/[id] | same | settlement.upload | store | deletes an unapproved statement | CollectionScreen |
| POST …/statements/[id]/assemble | …/assemble/route.ts | settlement.upload | store | [not read] | AssembleStatementDialog, CollectDialog |
| POST …/statements/[id]/close | …/close/route.ts | settlement.approve | store | `matchingClosedAt`, orders SETTLED / DELIVERED, `collectedAmount`, commission PAYABLE, PROPOSED shortfalls | CollectionScreen |
| POST …/statements/[id]/decisions | …/decisions/route.ts | settlement.review | store | SettlementMatch.updateMany + OrderNote | BulkDecide |
| POST …/statements/[id]/match | …/match/route.ts | settlement.review | store | `runMatching` (rebuilds automatic unanswered rows) | CollectionScreen, MatchingScreen, HandoverPanel |
| GET/POST …/matches/[matchId]/link | …/link/route.ts | settlement.review (+ customers.view to search) | store | `linkLine` + `runMatching` | LinkLineDialog |
| POST …/matches/[matchId]/order-action | …/order-action/route.ts | settlement.review (+ orders.unlock) | store | order action + OrderActivity | NotMentionedActions |
| POST …/matches/[matchId]/resolve | …/resolve/route.ts | settlement.review | store | SettlementMatch resolution (row lock, conditional) | DifferenceActions |
| GET/POST …/matches/[matchId]/swap | …/swap/route.ts | settlement.review | store | parcel swap (`parcel-swap.ts`) [not read] | SwapDialog |
| POST …/statements/[id]/park-unlinked | …/park-unlinked/route.ts | settlement.review | store | SettlementMatch.updateMany (UNDER_REVIEW) | ParkUnlinkedLines |
| POST …/statements/[id]/receipts | …/receipts/route.ts | settlement.upload | wallet of the store or shared | StatementReceipt (+ proof), status RECEIPTED; key `receiptId` | CollectionScreen, HandoverPanel |
| DELETE …/receipts/[receiptId] | …/receipts/[receiptId]/route.ts | settlement.upload | store | deletes a receipt of an unapproved statement | CollectionScreen |
| GET/PUT …/receipts/[receiptId]/proof | …/proof/route.ts | settlement.view / settlement.upload | store | PUT: proof file | CollectionScreen |
| POST …/statements/[id]/settle-clean | …/settle-clean/route.ts | settlement.approve | store | `settleCleanLines` | CollectionScreen |
| GET/POST /api/finance/statements/manual | …/statements/manual/route.ts | settlement.upload | store | manual statement [not read] | ManualStatementDialog, CollectDialog, HandoverPanel, OpenHandovers |
| GET /api/finance/statements/search | …/statements/search/route.ts | settlement.view + customers.view | store | — | SearchAllStatements |
| GET /api/finance/transfers | finance/transfers/route.ts | finance.cashbox_view | company | — | TransfersScreen |
| POST /api/finance/transfers | finance/transfers/route.ts | finance.cashbox | company wallets (by decision RV156) | WalletTransfer + two movements; key `transferId` | TransfersScreen |
| PATCH /api/finance/transfers/[id] | finance/transfers/[id]/route.ts | finance.cashbox | company | reverses both legs | ReverseTransferDialog |
| GET /api/finance/wallets | finance/wallets/route.ts | finance.cashbox_view or settlement.upload | store (company with `?scope=transfer`) | — | Wallets/Transfers/Collection/Profit screens |
| POST /api/finance/wallets | finance/wallets/route.ts | finance.wallets_manage | store | Wallet | WalletsScreen |
| PATCH/DELETE /api/finance/wallets/[id] | finance/wallets/[id]/route.ts | finance.wallets_manage | company only (RV332) | Wallet update / delete | WalletsScreen, WalletLookDialog |
| POST /api/finance/wallets/[id]/image | …/image/route.ts | finance.wallets_manage | [not read] | wallet image | wallet-image-upload.ts |
| GET /api/finance/wallets/[id]/movements | …/movements/route.ts | finance.cashbox_view | wallet by company | — | WalletsScreen |
| POST /api/finance/wallets/[id]/movements | same | finance.cashbox | same | WalletMovement (ADJUSTMENT / OTHER only); no balance check, no press key | WalletsScreen |
| PATCH /api/finance/wallets/[id]/movements | same | finance.cashbox (+ finance.update for an expense, finance.partners for a draw) | same | reversing movement (any reference type) | WalletsScreen, PartnersSection |
| POST /api/finance/wallets/[id]/opening-count | …/opening-count/route.ts | finance.cashbox | wallet | WalletOpeningCount (once, no movements) | WalletsScreen |
| GET/PATCH /api/orders/[id]/finance | orders/[id]/finance/route.ts | GET: finance.view or settlement.view · PATCH: finance.create / finance.update / settlement.approve | store | order cost fields, settlement state (never SETTLED), FinancialTransaction, logs — not one transaction | no UI caller |
| GET /api/payroll/payslip | payroll/payslip/route.ts | payroll.pay + payroll.view | company | — | UserSalary |
| POST /api/payroll/payslip | same | payroll.pay | company | Payslip (unique per period), penalties stamped, WalletMovement OUT | UserSalary |
| GET /api/performance/commission-preview | performance/commission-preview/route.ts | payroll.view | [not read] | — | CommissionPreview |
| GET/POST/PATCH /api/settings/commission | settings/commission/route.ts | commission.view / commission.manage | [not read] | CommissionRule | CommissionSettingsScreen |
| GET/PUT /api/settings/agent-commission | settings/agent-commission/route.ts | settings.view / settings.manage | [not read] | [not read] | AgentCommissionCard |
| GET/POST/PATCH /api/settings/penalty-rules | settings/penalty-rules/route.ts | settings.view / penalties.rules | [not read] | PenaltyRule | PenaltyRulesCard |
| GET/PUT /api/settings/per-line-settlement | settings/per-line-settlement/route.ts | settings.view / settings.manage | [not read] | the per-line switch | PerLineSettlementCard |
| GET /api/team/penalties | team/penalties/route.ts | penalties.view (+ penalties.decide for `?people=1`) | store (people: company) | — | PenaltiesScreen |
| POST /api/team/penalties | team/penalties/route.ts | penalties.decide | store | Penalty state (conditional), reversal / re-target rows | PenaltiesScreen |
| GET /api/analytics · /daily · /performance | analytics/**/route.ts | reports.view (financials only with finance.view — `analytics-projection.ts:48`) | store | — | Dashboard, DailyChart, PerformanceScreen |
| GET /api/analytics/loss | analytics/loss/route.ts | reports.view (money with finance.view) | store | — | LossPanel |
| GET /api/reports/export | reports/export/route.ts | reports.export | [not read] | — | OrdersScreen |

Not found: `src/app/api/control/penalties*` does not exist — the penalties doors are `src/app/api/team/penalties` and `src/app/api/settings/penalty-rules`.

Scheduled writers of the area (no HTTP door): `accrue-commission` (23:00 daily, ≤500 orders per store) · `accrue-period-commission` (hourly) · `propose-penalties` (07:00 daily) · `closing-reminder` (16:45, UTC day) — `src/lib/jobs/definitions/`.
