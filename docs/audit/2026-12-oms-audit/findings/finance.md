# Findings — Finance: commission, statements, wallets, closing, profit

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **16 findings** — 7 عالي · 5 متوسط · 4 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-068](#a-068) | عالي | The nightly commission accrual re-reads the same 500 delivered orders for ever; once a store holds 500 delivered orders that no rule pays, no new order earns commission | failing test | [F-07](../02-fix-plan.md#f-07) |
| [A-069](#a-069) | عالي | A row of a FILE statement keeps the figures of the moment «طابق» was pressed: the close asks «من يتحمّل الفرق؟» for a difference that no longer exists, and a clean row settles a parcel that came back | failing test | [F-24](../02-fix-plan.md#f-24) |
| [A-070](#a-070) | عالي | «صرف» exists only on the table of the CURRENT month: commission that became payable after its month ended cannot be paid until the same person has a payable in the new month | failing test | [F-25](../02-fix-plan.md#f-25) |
| [A-071](#a-071) | عالي | «عمولات الشهر الحالي» adds up only the newest 1000 entries of the whole company | failing test | [F-25](../02-fix-plan.md#f-25) |
| [A-072](#a-072) | عالي | The commission table adds JOD and USD (and every store) into one number and prints it with the viewer's country currency | failing test | [F-25](../02-fix-plan.md#f-25) |
| [A-073](#a-073) | عالي | A tier («شرائح» / period) commission is accrued every hour and can never become payable | failing test | [F-26](../02-fix-plan.md#f-26) |
| [A-074](#a-074) | عالي | «قيد عكسي» on the wallet screen reverses the money of a hand collection, a statement receipt, a payslip or a commission payout and leaves their owners as they were | code read (independently re-read: confirmed) | [F-27](../02-fix-plan.md#f-27) |
| [A-075](#a-075) | متوسط | An expense paid from a wallet of another currency is subtracted from the store's profit as if it were the store's currency | code read (independently re-read: confirmed) | [F-38](../02-fix-plan.md#f-38) |
| [A-076](#a-076) | متوسط | The daily closing reads the UTC day: the two-hands rule misses the approver's own movement between 00:00 and 03:00 local, blocks her for a movement of the next local day, and a count is accepted for any date | failing test | [F-37](../02-fix-plan.md#f-37) |
| [A-077](#a-077) | متوسط | A count that lands with the approval rewrites the figures of an APPROVED closing | failing test | [F-37](../02-fix-plan.md#f-37) |
| [A-078](#a-078) | متوسط | «سجّل مصروفاً» and the hand movement carry no key of the press: a retry after a lost answer writes the expense and the wallet movement twice | failing test | [F-38](../02-fix-plan.md#f-38) |
| [A-079](#a-079) | متوسط | «الأرباح» count a partial delivery at the order's whole price and whole cost until a courier statement writes the money | run in the local app | [F-39](../02-fix-plan.md#f-39) |
| [A-080](#a-080) | منخفض | The commission screen swallows a failed totals read and draws «—» with no word of why; the reads it depends on load every order of the store that is not refused or cancelled | code read (independently re-read: partly) | [F-25](../02-fix-plan.md#f-25) |
| [A-081](#a-081) | منخفض | After «تراجع عن التسليم» and a real second delivery the order's profit line misses its commission, and the reversed original entry can be promoted | code read (independently re-read: partly) | [F-50](../02-fix-plan.md#f-50) |
| [A-082](#a-082) | منخفض | `PATCH /api/orders/[id]/finance` has no screen, moves an order out of SETTLED with no wallet movement, and a hand-collected order can then be collected a second time | code read (independently re-read: partly) | [F-50](../02-fix-plan.md#f-50) |
| [A-083](#a-083) | منخفض | Two pages open on a key their own read does not accept | code read (independently re-read: partly) | [F-25](../02-fix-plan.md#f-25) |

---

<a id="a-068"></a>
## A-068 — The nightly commission accrual re-reads the same 500 delivered orders for ever; once a store holds 500 delivered orders that no rule pays, no new order earns commission

| | |
|---|---|
| Severity | **عالي** (high) — the area auditor proposed حرج; see the lead's note |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | logic |
| Proof | failing test |
| Closed by | [F-07](../02-fix-plan.md#f-07) |
| Found as | `finance-01` · `admin-02` (found by more than one auditor, merged) |

**Where**

`src/lib/jobs/definitions/accrue-commission.ts:23-37` (the read: `shippingStatus: 'DELIVERED', commissions: { none: {} }, source: { not: 'Legacy import' }`, `take: 500`, no `orderBy`, no cursor, no mark) → `src/lib/commission.ts:224-225` (`if (!rule) continue;`) and `:255` (`if (created === 0) return { created: 0, skipped: 'NO_RULE' }` — nothing is written for an order no rule pays) → same window in the hand door `src/app/api/finance/commission/route.ts:264-273`. `accrueForOrder` has no other caller that a delivery reaches (`grep accrueForOrder(`: the job, that POST, `parcel-swap.ts:605`).

**What happens**

an order that earns nobody a commission (delivered before the first rule's `effectiveFrom`; its moderator/confirmer's role has no rule; a landing-page order whose only person is a confirmer with no rule; a rule whose amount rounds to 0) gets no `CommissionEntry`, so it satisfies `commissions: { none: {} }` every night. When a store has 500 of them they fill the whole window; the job answers «500 لا قاعدة» and never reaches the orders delivered after them. No entry → nothing in «محتسبة», nothing becomes «مستحقة», nothing to pay. Nothing on any screen says the job is starved.

**What should happen**

every DELIVERED order is judged once and a judged order leaves the queue (a mark, a cursor on `deliveredAt`/`id`, or a window that starts at the earliest live rule's `effectiveFrom`); an order delivered under a live rule always gets its entry by the next night.

**Steps to reproduce**

1. Store «متجر تجريبي» (JOD) runs October–November with no commission rule and delivers 500 orders (any source but «Legacy import»). 2. On 1 December the owner opens «العمولات» → «قاعدة جديدة»: دور «مودريتر», ثابتة 1.000 JOD لكل طلب مسلَّم, تبدأ 1/12. 3. On 5 December an order of 26.500 JOD entered by a moderator is delivered. 4. The job runs at 23:00 on 5, 6, 7 December. Expected: one ACCRUED entry of 1.000 JOD for her. Actual: no entry, ever; «عمولات الشهر الحالي» stays «لا عمولات محتسبة هذا الشهر».

**Proof**

test-proof — [`finance/the-nightly-accrual-reaches-every-delivered-order.test.ts.md`](../proofs/finance/the-nightly-accrual-reaches-every-delivered-order.test.ts.md) (real job + real `accrueForOrder`, a fake table that returns rows oldest-first and honours `where`/`take`/`orderBy`):
```
× 500 orders delivered before the rule existed do not keep the order of 5 December out — three nights later it has its 1.000 JOD
AssertionError: expected [] to match object [ { userId: 'sara', amount: 1, …(2) } ]
- [ { "amount": 1, "currencyCode": "JOD", "status": "ACCRUED", "userId": "sara" } ]
+ []
```
Control run with 499 old orders instead of 500: the same test PASSES (the new order is the 500th row of the window) — the threshold is exactly the `take`.

**Who is hurt**

girls (commission never written, so never paid) · owner (profit line carries no commission cost; payroll preview shows 0) · money

**Confidence** — high for the code path (test-proof); medium for «the same 500 every night» on PostgreSQL (no `ORDER BY` — heap/index order is stable in practice, never guaranteed). Raise it by counting on production: `SELECT store_id, count(*) FROM orders o WHERE shipping_status='DELIVERED' AND source<>'Legacy import' AND NOT EXISTS (SELECT 1 FROM commission_entries c WHERE c."orderId"=o.id) GROUP BY 1` — any store ≥ 500 is starved or about to be.

**Backlog** — none found (RV2219 / RV2229 / RV2233 are about the undo race, not the window)

**Also found as `admin-02`** — *Commission stops accruing for new deliveries once a store holds 500 delivered orders no rule covers*

- Where: `src/lib/jobs/definitions/accrue-commission.ts:22-37` (`where: { shippingStatus: 'DELIVERED', commissions: { none: {} }, source: { not: 'Legacy import' } }, take: 500` — no `orderBy`, no cursor) · `src/lib/commission.ts:225` (`if (!rule) continue;`), `:234` (`if (amount <= 0) continue;`), `:255` (`if (created === 0) return { created: 0, skipped: 'NO_RULE' };` — nothing written) · same shape in `src/app/api/finance/commission/route.ts` POST (the manual button, `take: 500`, and it does not exclude the import)
- What that auditor saw: an order with no party a rule pays (e.g. a landing-page order with no moderator in a store whose rule pays moderators; a delivery dated before a rule's start; a rule whose amount is 0) gets no entry, so it is a candidate again every night. Per-order commission is accrued nowhere else (`accrueForOrder` is called only by this job, the manual button and parcel swap). When 500 such orders exist in one store they are the 500 rows read each night, and later deliveries that DO have a rule are never read. The run is SUCCEEDED with «500 بلا قاعدة». The file's own comment describes the mechanism for imported history («10,391 such rows would fill this 500-row batch every night») and excludes only that source.
- Proof: test-proof — [`admin/a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts.md`](../proofs/admin/a-delivered-order-with-a-rule-is-paid-even-behind-500-that-have-none.test.ts.md) (real job; the fake table honours take/skip/cursor/orderBy/notIn, so paging, marking or ordering all pass):
  ```
  × 500 delivered orders no rule covers, then one a rule covers: the one is paid within three nights
  AssertionError: طلب مُسلَّم له قاعدة عمولة لم يُحتسَب بعد ثلاث ليالٍ: الدفعة امتلأت كل ليلة بالطلبات التي لا قاعدة لها: expected false to be true
  ✓ NEGATIVE: with 499 such orders ahead of it the same order IS paid on the first night
  ```

**Lead's note** — Two auditors found it separately. The finance auditor proposed حرج; the lead graded it عالي with a «check on live» flag, because whether it bites today depends on one number of the live store that this audit may not read: how many delivered orders no commission rule covers (the hole opens at 500). See 03-decisions-for-ahmad.md.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-07](../02-fix-plan.md#f-07))

*`finance-01`* — logical rule «a delivered order is judged for commission once». Code: in `accrue-commission.ts` page through the set (`orderBy: [{ deliveredAt: 'asc' }, { id: 'asc' }]` + a cursor kept for the run, loop until the page is empty or a time budget ends) and bound it below by the earliest live rule's `effectiveFrom` for the store; same in the POST of `finance/commission/route.ts` (which also lacks the `source: { not: 'Legacy import' }` filter the job has). Tests that must fail before / pass after: the file above; add «a second page is read when the first page writes nothing». Risk: a longer nightly run on a store with a large backlog (bound by rule dates; `commission-settled-promotion.test.ts`, `screen-and-door-agree.test.ts`, RV2219's undo race tests protect the rest). migration: no (a mark column would be one — not needed). money: yes (commission accrual) · stock: no · customer-data: no.

*`admin-02`* — rule — a delivered order is looked at once per rule change, not once per night for ever. Code — page the candidates in the job (`orderBy: { deliveredAt: 'asc' }`, cursor on `id`, loop until the page is short, with a time budget), OR record «looked at, no rule» so it leaves the set (needs a column → migration; paging needs none). Apply the same to the manual POST. Tests — the proof; plus one that 1,200 candidates are all visited in one run. Risk — a long first run on a store with a large backlog (bound by time, carry the cursor); `src/lib/commission*.test.ts` (ten files) and `a-bench-earns-no-period-commission.test.ts` protect the arithmetic. migration: no (paging) · money: yes (it creates the entries that were missing — review with the owner before the first run).

---

<a id="a-069"></a>
## A-069 — A row of a FILE statement keeps the figures of the moment «طابق» was pressed: the close asks «من يتحمّل الفرق؟» for a difference that no longer exists, and a clean row settles a parcel that came back

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | logic |
| Proof | failing test |
| Closed by | [F-24](../02-fix-plan.md#f-24) |
| Found as | `finance-02` |

**Where**

`src/lib/settlement.ts:962-968` (a re-match only rebuilds automatic unanswered rows — and only when somebody runs it) · `src/app/api/finance/statements/[id]/route.ts:334-348` («A file statement is matched by a press and the rows it wrote are what the approval settles» — only `isManualHash` is re-matched) · `.../close/route.ts:116-117` (same) · `src/app/api/ops/tracking/deliver/route.ts:199` (`recordPartialDelivery`, no `runMatching`; the only door that re-matches is the card's own, `src/lib/partial-from-matching.ts:179`) · `src/lib/return-receipt.ts:419-437` (RETURNED + `settlementStatus: 'NOT_APPLICABLE'`, no look at a claiming row) · `src/lib/settlement-decisions.ts:463` (`stillSettlableWhere`: `settlementStatus: { not: 'SETTLED' }` and no open request — no shipping state, no figure) · `src/lib/statement-close.ts:232` (the claim), `:358-371` (`collectedAmount` written on every taken order that has none), `:382-397` (`proposeShortfalls` fed `m.expectedAmount` — the frozen column).

**What happens**

(A) Order 3 × 12.000 + 2.500 delivery = 38.500 JOD, on the road. The courier's line says 24.000 net, fee 2.500 (the customer kept two). «طابق» writes MISMATCHED, expected 36.000, difference −12.000. The follow-up records «استلم جزءاً» 2 of 3 on «متابعة الشحن» — the road the matrix itself prescribes (`settlement-decisions.ts:115-116` «سجّل «استلم جزءاً» عليه بالبنود أولاً، وبعدين اعتمد رقم الشركة») and the road `a-partial-word-needs-the-door-first.test.ts:298` pins («the SAME line takes their figure»). The order is now worth exactly 24.000 (`expectedAmountFor`), but the row still says 36.000. Answered «اعتُمد رقم الشركة», the close measures 36.000 + 2.500 − (24.000 + 2.500) = 12.000 and, because the door was pressed after the import (`shortfall.ts` reads attempts `createdAt < importedAt`), stops with `SHORTFALL_UNNAMED`: the dialog «من يتحمّل الفرق؟» lists the order at 12.000 JOD and the close cannot finish until a person is named (a PROPOSED «فرق تحصيل» of 12.000 that payroll deducts if nobody decides — `UNDECIDED_AT_PAYDAY_AR`) or «على الشركة» is written (a 12.000 loss that never happened, on the order's history). (B) Order 2 × 12.000 + 2.500 = 26.500 JOD on the road; the line says 24.000 net; «طابق» writes a clean MATCHED row. Before the approval the returns desk receives the parcel back (RETURNED, `NOT_APPLICABLE`, stock back on the shelf). The close takes the order with `stillSettlableWhere` → SETTLED, `collectedAmount = 26.500` on a RETURNED order, no question shown. The answered path refuses exactly this («a line with a MONEY figure against a returned order is refused at approval», `a-decision-is-carried-out-by-the-approval.test.ts:347`, `stillAcceptableWhere`); the clean path has no such look. Same for a clean row whose order was then partly delivered at the follow-up desk (settled, `collectedAmount` 26.500 written on an order whose door says 14.500).

**What should happen**

what the close settles and measures is the order as it is at the close — as the approval already does for a manual statement, and as `stillAcceptableWhere` already does for an answered row. A row whose order changed state or worth since «طابق» is re-judged (or the close stops and names it), never carried out on old figures.

**Steps to reproduce**

(A) 1. محاسب: «التحصيل والكشوف» → «استيراد كشف» (a line: order ref, المبلغ 24.000, الأجرة 2.500) → «شغّل المطابقة». 2. موظف متابعة: «متابعة الشحن» → the order → «استلم جزءاً» → 2 of 3. 3. محاسب: «المطابقة» → card «فرق في المبلغ» still shows المتوقَّع 36.000 / الكشف 24.000 → «اعتُمد رقم الشركة» + تفسير. 4. «اعتماد الكشف» / «إغلاق المطابقة». Expected: settled at 24.000 + 2.500, nobody asked. Actual: 409 `SHORTFALL_UNNAMED`, «من يتحمّل الفرق؟» 12.000 JOD. (B) 1. Import + «شغّل المطابقة» (clean). 2. مسؤول المرتجعات: receives the same parcel back at the returns desk. 3. «اعتماد الكشف». Expected: the line is shown as a difference (expected 0.000 − return fee, stated 24.000). Actual: order RETURNED + SETTLED + collected 26.500, no question.

**Proof**

test-proof — [`finance/a-row-matched-before-the-order-changed.test.ts.md`](../proofs/finance/a-row-matched-before-the-order-changed.test.ts.md) (real `judgeLine`, `expectedAmountFor`, `proposeShortfalls`, `stillSettlableWhere`). Two set-up tests PASS (the row at «طابق» is MISMATCHED 36/24/−12; after the door the same order against the same line is MATCHED, expected 24). Two FAIL:
```
× so the close asks NOBODY to carry 12.000 JOD for it
AssertionError: expected { code: 'SHORTFALL_UNNAMED', …(2) } to be null
+ "code": "SHORTFALL_UNNAMED", "lines": [ { "amount": 12, "currencyCode": "JOD", "matchId": "m-1", "orderNumber": "ORD-1" } ]
× an order matched clean on the road and then RECEIVED BACK by the returns desk is not taken by the close
AssertionError: expected true to be false
```

**Who is hurt**

owner (a loss «على الشركة» that never happened, or a courier's payment for a returned parcel never surfaced) · girls/delivery staff (a 12.000 JOD «فرق تحصيل» proposed for a parcel that was recorded correctly; deducted at payday if left undecided) · money

**Confidence** — high for the library behaviour (test-proof); medium for the screen sequence (not driven through the routes). Raise it with a route-level run of steps (A) on the harness of `a-shortfall-is-proposed-at-the-approval.test.ts`.

**Backlog** — none found (RV291 = double settlement of one order, solved; RV812 = manual statements only)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-24](../02-fix-plan.md#f-24))

logical rule «a file statement is re-judged at the moment its rows are carried out, exactly like a manual one». Code: run `runMatching` for every statement inside the approval and the close (`statements/[id]/route.ts:346`, `close/route.ts:116` — drop the `isManualHash` condition; kept answers survive by design) and, for rows that keep an answer, re-measure the shortfall from the order's current `expectedAmountFor` in `statement-close.ts:382-397`; add the shipping-state look to `stillSettlableWhere` (not RETURNED / RETURN_REQUESTED / CANCELLED) as `stillAcceptableWhere` has. Tests that must fail before / pass after: the file above; a route test «a partial recorded on the follow-up screen after «طابق» closes with no shortfall question». Risk: an approval that used to pass now stops when a row turned into a question (RV812 describes the same trade for manual statements); the 30 s transaction budget on large statements (RV1850); protected by `a-decision-is-carried-out-by-the-approval.test.ts`, `the-same-statement-ends-the-same-either-way.test.ts`, `a-shortfall-is-proposed-at-the-approval.test.ts`. migration: no. money: yes (what settles, what is proposed as a deduction) · stock: no · customer-data: no.

---

<a id="a-070"></a>
## A-070 — «صرف» exists only on the table of the CURRENT month: commission that became payable after its month ended cannot be paid until the same person has a payable in the new month

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | logic |
| Proof | failing test |
| Closed by | [F-25](../02-fix-plan.md#f-25) |
| Found as | `finance-03` |

**Where**

`src/components/screens/CommissionSettingsScreen.tsx:100` (`const period = () => new Date().toISOString().slice(0, 7)`), `:133` (the only read: `?period=${period()}`), `:328` («عمولات الشهر الحالي»), `:366-372` («صرف» drawn only when `t.payable > 0 && canPay` on a row of that answer), `:390` (the only `<PayoutDialog`) · `src/app/api/finance/commission/route.ts:120-121` (`where: { companyId, periodMonth: period }`) · `src/lib/commission.ts:193-194` (`periodMonth` = UTC month of `deliveredAt`) · `src/lib/commission-payout.ts:248-275` (`owedTo` — every period).

**What happens**

an entry belongs to the month its order was delivered in, and becomes payable only when the courier's statement is closed — normally days or weeks later. From the 1st of the next month the screen asks for the new month only; last month's payables are in no row, so their owner gets no «صرف» button (and is not listed at all if she has nothing in the new month). The door would pay them (`owedTo` returns them) — there is just no way to open it. No month picker exists on the screen.

**What should happen**

whoever `owedTo` owes is on the screen that pays, whatever month the entries carry (a row per person from `owedTo`, or a month picker plus an «earlier months» line).

**Steps to reproduce**

1. An order confirmed by «موظفة تجريبية» is delivered 28/11/2026 → entry 1.000 JOD, `periodMonth` 2026-11. 2. The statement that covers it is approved and closed 3/12/2026 → the entry is payable. 3. The owner opens «العمولات» on 3/12: «عمولات الشهر الحالي (2026-12)» → «لا عمولات محتسبة هذا الشهر» (or her row with «مستحقة 0») — no «صرف». Expected: her row with «مستحقة 1.000 JOD» and «صرف».

**Proof**

test-proof — [`finance/commission-ledger-screen.test.ts.md`](../proofs/finance/commission-ledger-screen.test.ts.md) › «A-070 — what the payout door owes her…» (in the same test the door's `owedTo` is asserted to owe `[{ currencyCode: 'JOD', amount: 1, entries: ['nov'] }]` and passes; the screen's read fails):
```
× delivered 28 November, settled 3 December: the screen of December (the only month it asks for) shows her 1.000 JOD
AssertionError: expected +0 to be 1
```

**Who is hurt**

girls (last month's commission cannot be paid at the start of the month — exactly when it is paid) · owner (pays by hand outside the system, the ledger then says «مستحقة» for ever)

**Confidence** — high (code read end to end; the only payout entry point confirmed by `grep '<PayoutDialog'` and `grep 'commission/payout'`).

**Backlog** — none found (RV2571 is about where the card sits)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-25](../02-fix-plan.md#f-25))

logical rule «the pay button follows what is owed, not the calendar». Code: `CommissionSettingsScreen.tsx` — draw «صرف» from a per-person `owedTo` read (the route can add `owed: [{userId, currencyCode, amount}]` beside `totals`), and add a month picker for the table; no change to `payCommission`. Tests: the one above; `screen-and-door-agree.test.ts` must stay green. Risk: none on money (the door is unchanged). migration: no. money: no arithmetic changed · stock: no · customer-data: no.

---

<a id="a-071"></a>
## A-071 — «عمولات الشهر الحالي» adds up only the newest 1000 entries of the whole company

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | failing test |
| Closed by | [F-25](../02-fix-plan.md#f-25) |
| Found as | `finance-04` |

**Where**

`src/app/api/finance/commission/route.ts:120-124` (`where: { companyId, periodMonth: period }`, `orderBy: { createdAt: 'desc' }`, `take: 1000`) → `:191-206` (totals summed from that slice) → `CommissionSettingsScreen.tsx:345-363` (the four columns), `:369` («صرف» depends on `payable > 0`).

**What happens**

the query is company-wide (every store) and capped; the totals per person are computed from the slice, with no «truncated» word. A company with more than 1000 entries in a month (1000 delivered orders with one paid person each, or 500 with moderator + confirmer) shows «محتسبة / مستحقة / مدفوعة» short for whoever's entries are older in the month, and a person whose payables all fall outside the slice loses the «صرف» button.

**What should happen**

totals are aggregates over all entries of the period (`groupBy userId, currencyCode, status`), the entry list alone is paged.

**Steps to reproduce**

1. One person has 1001 PAYABLE entries of 1.000 JOD in 2026-12. 2. `GET /api/finance/commission?period=2026-12`. Expected `payable` 1001.000. Actual 1000.

**Proof**

test-proof — [`finance/commission-ledger-screen.test.ts.md`](../proofs/finance/commission-ledger-screen.test.ts.md):
```
× 1001 payable entries of 1.000 JOD are 1001.000 — not the newest 1000
AssertionError: expected 1000 to be 1001
```

**Who is hurt**

owner (reads a month's commission short) · girls (row missing or short; the dialog then pays a different figure than the row shows)

**Confidence** — high (test-proof).

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-25](../02-fix-plan.md#f-25))

rule «a total is never computed from a page». Code: `finance/commission/route.ts` — `groupBy` for totals (and for `payableNow`), keep `take` for `entries` only and say when it is cut. Tests: the one above + `screen-and-door-agree.test.ts`. Risk: low. migration: no. money: display only · stock: no · customer-data: no.

---

<a id="a-072"></a>
## A-072 — The commission table adds JOD and USD (and every store) into one number and prints it with the viewer's country currency

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | failing test |
| Closed by | [F-25](../02-fix-plan.md#f-25) |
| Found as | `finance-05` |

**Where**

`src/app/api/finance/commission/route.ts:121` (no store, no currency in the `where`), `:198-206` (`Number(entry.amount)` added whatever `entry.currencyCode` is), `:217` (`currencyCode: country.currencyCode`) → `CommissionSettingsScreen.tsx:140` (`setCurrency(c.currencyCode)`), `:345-363` (`<Money value={t.payable} currency={currency} />`). Entries carry their own currency: `commission.ts:246` (`party.currency || order.currency`), `commission-period.ts:216`.

**What happens**

a company with a Jordan store (JOD) and a Syria store (USD), or a person with `commissionCurrency` set: 10.000 JOD + 10.00 USD owed to one person are one row «مستحقة 20» printed as JOD when the viewer stands in Jordan and as USD when he stands in Syria. The payout dialog (per currency, `owedTo`) then shows two different, correct figures.

**What should happen**

one figure, one currency — a row (or a sub-line) per currency, as `owedTo`, `penaltiesOwed` and the withdrawals screen already do («العملات ما بتنجمع مع بعض»).

**Steps to reproduce**

1. Same person: entry 10.000 JOD (Jordan order) and entry 10.00 USD (Syria order), both payable, same month. 2. Open «العمولات» from the Jordan store. Expected: «10.000 JOD» and «10.00 USD». Actual: «20.000 JOD».

**Proof**

test-proof — [`finance/commission-ledger-screen.test.ts.md`](../proofs/finance/commission-ledger-screen.test.ts.md):
```
× 10.000 JOD and 10.00 USD owed to one person are never drawn as one «20»
AssertionError: expected [ 20 ] to not include 20
```

**Who is hurt**

owner (a wrong total, in the wrong currency, on the screen he pays from)

**Confidence** — high (test-proof); medium that both currencies meet in production today (needs a person paid on orders of both stores or a `commissionCurrency` different from the store's).

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-25](../02-fix-plan.md#f-25))

rule «the currencies are never added». Code: group totals by `(userId, currencyCode)` in the route and draw one `<Money>` per currency; decide whether the table is the store's or the company's (see «قرار لأحمد» 4). Tests: above. Risk: low. migration: no. money: display only · stock: no · customer-data: no.

---

<a id="a-073"></a>
## A-073 — A tier («شرائح» / period) commission is accrued every hour and can never become payable

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | logic |
| Proof | failing test |
| Closed by | [F-26](../02-fix-plan.md#f-26) |
| Found as | `finance-06` |

**Where**

`src/lib/commission-period.ts:206-225` (the entry: `orderId: null`, `status: 'ACCRUED'`) · the only two writers of PAYABLE — `src/lib/commission.ts:355` (`markPayableForOrders`, by order ids) and `:470-477` (`promoteSettledToPayable` with `PROMOTABLE_BY_PAYOUT`, `:448` `order: { settlementStatus: 'SETTLED', … }`) · `src/lib/commission-payout.ts:252-258` (`owedTo`: `PAYABLE` or `PROMOTABLE_BY_PAYOUT`). The comment at `commission.ts:432-438` says the exclusion is deliberate («no statement covers a period entry… See the report below») — no report and no other road follows it.

**What happens**

«150 طلب مؤكَّد بالأسبوع ← 50.000 JOD» is written ACCRUED by `accrue-period-commission`, shows under «محتسبة» and on the progress card, and stays there: `owedTo` never returns it, so «صرف», the payslip preview (`payroll/payslip` `commission: owedTo`) and the performance card never offer it.

**What should happen**

a period entry becomes payable when its period has closed (or by an explicit approval), or the screen says in words that tier commissions are paid outside the system.

**Steps to reproduce**

1. «العمولات» → «قاعدة جديدة» → شكل «شرائح» أسبوعية لدور «موظفة تأكيد» (150+ → 50.000). 2. A girl confirms 150 orders in a week; the job writes her entry. 3. Open «صرف» for her: the 50.000 is not in «له». Expected: owed 50.000 JOD.

**Proof**

test-proof — [`finance/a-tier-commission-can-be-paid.test.ts.md`](../proofs/finance/a-tier-commission-can-be-paid.test.ts.md):
```
× «150 طلب مؤكَّد بالأسبوع ← 50.000 JOD»: written ACCRUED by the job for last week — the payout door owes her 50.000
AssertionError: expected [] to deeply equal [ { currencyCode: 'JOD', …(2) } ]
```

**Who is hurt**

girls (earned tier commission is never payable through the system) · owner (an «محتسبة» figure that only grows)

**Confidence** — high that no road exists (two writers of PAYABLE, both need an order); medium that it is a bug rather than a decision (the code comment calls the exclusion right).

**Backlog** — none found in BACKLOG_P2.md / DEFERRED.md (the code comment acknowledges it)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-26](../02-fix-plan.md#f-26))

rule to be chosen by the owner (see «قرار لأحمد» 3); the smallest code change is an arm in `owedTo`/`PROMOTABLE` for `orderId: null, periodEnd: { lte: now }, reversedBy: null`. Tests: above + `commission-settled-promotion.test.ts`. Risk: pays money that today never leaves — needs the owner's word first. migration: no. money: yes · stock: no · customer-data: no.

---

<a id="a-074"></a>
## A-074 — «قيد عكسي» on the wallet screen reverses the money of a hand collection, a statement receipt, a payslip or a commission payout and leaves their owners as they were

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-27](../02-fix-plan.md#f-27) |
| Found as | `finance-11` |

**Where**

`src/lib/wallets.ts:185-286` (`reverseMovement` handles EXPENSE, PARTNER_DRAW and TRANSFER only) · `src/app/api/finance/wallets/[id]/movements/route.ts:42-44,174` (PATCH, `finance.cashbox`) · `src/components/screens/finance/WalletsScreen.tsx:1460-1467` (the dialog; the button is drawn on every movement that is not reversed) · the movement of «استلمت منه»: `src/app/api/ops/tracking/collect/route.ts:314-339` (orders SETTLED + one IN movement `referenceType: 'MANUAL_COLLECTION'`).

**What happens**

reversing the IN movement of a hand collection of 3 orders (72.000 JOD) takes 72.000 out of the wallet; the 3 orders stay SETTLED, their commission stays payable, and no door can collect them again (`collect` and `stillSettlableWhere` both skip SETTLED). The same for a statement's receipt movement (statement stays APPROVED), a payslip (stays paid) and a commission payout (entries stay PAID).

**What should happen**

a movement that belongs to a ledger is reversed through that ledger's own door (or the reversal un-settles what it settled), and the wallet screen refuses it with the sentence that says where.

**Steps to reproduce**

1. «متابعة الشحن» → «استلمت منه» 72.000 JOD into «صندوق تجريبي» for 3 orders. 2. «المحافظ والحركات» → the movement → «قيد عكسي» + سبب. Expected: refused, or the orders return to «بانتظار التحصيل». Actual: wallet −72.000, orders SETTLED.

**Proof**

code-proof — `wallets.ts` `reverseMovement`: the only `referenceType` branches are `'EXPENSE'` (→ `markExpenseVoided`), `'PARTNER_DRAW'`, `'TRANSFER'` (→ other leg); every other type falls through to the plain opposite movement. `collect/route.ts:314-315`: `where: { id: { in: orders.map((o) => o.id) }, settlementStatus: { not: 'SETTLED' } }, data: { settlementStatus: 'SETTLED' }`.

**Who is hurt**

owner · money (orders that read «settled» with no money behind them)

**Confidence** — medium — the branch list was read; the hand-collection consequence was not run end to end. A route test of the PATCH with a `MANUAL_COLLECTION` movement would raise it.

**Backlog** — RV328 (PAYSLIP, COMMISSION_PERIOD, statement, transfer) — MANUAL_COLLECTION is not named there

**Independent check of `finance-11`** — CONFIRMED

- Evidence re-read: src/lib/wallets.ts:226 — `if (original.referenceType === 'EXPENSE') {` and `:268` `if (original.referenceType === 'TRANSFER' && original.referenceId) {` are the only reference-type branches; `:238-243` writes the plain opposite row for everything else (`direction: original.direction === 'IN' ? 'OUT' : 'IN', amount: original.amount,`).
  src/app/api/finance/wallets/[id]/movements/route.ts:152 — `await requirePermission('finance.cashbox');` then `:169-170` `const reversal = await db.$transaction((tx) => reverseMovement(tx, {` — nothing in between looks at `referenceType`.
  src/app/api/ops/tracking/collect/route.ts:313-315 — `tx.order.updateMany({ where: { id: { in: orders.map((o) => o.id) }, settlementStatus: { not: 'SETTLED' } }, data: { settlementStatus: 'SETTLED' } })` and `:336-337` `referenceType: 'MANUAL_COLLECTION', referenceId: orders[0].id,` — nothing reads this back on a reversal.
- Corrections: PARTNER_DRAW is a `category` branch (wallets.ts:212), not a `referenceType` one. The movement is written at collect/route.ts:328-339 (not 314-339), commission made payable at `:343`. The dialog's PATCH is src/components/screens/finance/WalletsScreen.tsx:1467-1470; the button, drawn on every movement that is neither reversed nor a reversal, is `:639-647`. The second hand collection is refused early at collect/route.ts:96-104 (`ALREADY_SETTLED`). No test and no DB trigger pins a refusal of the reversal.
- Backlog: RV328 (BACKLOG_P2.md:481) — reversing a wallet movement from the wallet screen leaves the original record: PAYSLIP (slip stays paid), COMMISSION_PERIOD (commission stays paid), the statement and the transfer; EXPENSE fixed by #83. MANUAL_COLLECTION is not named there, as the finding says. Its "transfer" part is stale: the code now reverses both legs (wallets.ts:258-283).
- On the severity: fits — an ordinary button with no refusal leaves SETTLED orders with no money behind them and no door to collect them again; tempered only by needing `finance.cashbox` and a typed reason.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-27](../02-fix-plan.md#f-27))

rule «a reversal undoes its owner». Code: `reverseMovement` refuses `STATEMENT`, `MANUAL_COLLECTION`, `PAYSLIP`, `COMMISSION_PERIOD` with a sentence, until each has its own undo. Tests: `wallets.test.ts` cases per reference type. Risk: removes a way out people may be using today for mistakes — needs the owner's word. migration: no. money: yes · stock: no · customer-data: no.

---

<a id="a-075"></a>
## A-075 — An expense paid from a wallet of another currency is subtracted from the store's profit as if it were the store's currency

| | |
|---|---|
| Severity | **متوسط** (medium) — the area auditor proposed عالي; see the lead's note |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-38](../02-fix-plan.md#f-38) |
| Found as | `finance-14` |

**Where**

`prisma/schema.prisma` model `Expense` (`amount Float`, no currency column) · `src/app/api/finance/route.ts:312-358` (the wallet's `currencyCode` goes on the movement only; the expense keeps the bare number) · `src/lib/profit-to-date.ts` (sums `Expense.amount`).

**What happens**

100.00 USD paid from a dollar wallet of a Jordan store is −100.000 JOD in «صافي الربح» (it is 71.000 JOD at 0.71); the wallet is right.

**What should happen**

the expense carries its currency and its value in the store's currency (as partner draws do: `valueInStoreCurrency`).

**Steps to reproduce**

1. Jordan store (JOD) with a wallet «دولار تجريبي» (USD). 2. «المحافظ والحركات» → «حركة جديدة» on it → an expense of 100. 3. «الأرباح». Expected: «المصاريف التشغيلية» +71.000 JOD (at 0.71). Actual: +100.000.

**Proof**

code-proof — `finance/route.ts:329` `amount: value,` on the Expense and `:345` `currencyCode: wallet.currencyCode,` on the movement only; `profit-to-date.ts:153` `liveExpenses.reduce((s, e) => s + e.amount, 0)`.

**Who is hurt**

owner · money (profit wrong by the rate difference of every such expense)

**Confidence** — high (read), not re-proved by a test.

**Backlog** — RV1921

**Independent check of `finance-14`** — CONFIRMED

- Evidence re-read: src/app/api/finance/route.ts:329 — `amount: value,` on the Expense, while `:344-345` `amount: value,` `currencyCode: wallet.currencyCode,` go on the movement only; the wallet is read at `:312-315` with no comparison to the store's currency.
  src/lib/profit-to-date.ts:153 — `const totalOperationalExpenses = liveExpenses.reduce((s, e) => s + e.amount, 0);`
  prisma/schema.prisma:1410 — `amount      Float` in `model Expense` (`:1405`), which has no currency column.
- Corrections: The dialog in the finding's own steps warns before saving, which the finding omits: src/components/screens/finance/WalletsScreen.tsx:1225-1228 «انتبه: عملة هالمحفظة (…) غير عملة المتجر (…) — المبلغ بينخصم من الربح بنفس رقمو بلا تحويل.» (`otherCurrency`, `:1059`). It warns; it neither converts nor refuses. Line references hold (wallet lookup `:312-315`, movement fields `:344-345`).
- Backlog: RV1921 (BACKLOG_P2.md:1660) — exactly this: an expense from a wallet in another currency; `Expense` has no currency column, profit subtracts the typed number, the wallet is right; the dialog says so in a line before saving but neither converts nor prevents; needs a currency decision (same as RV335). The reference is right.
- On the severity: overstated — known, and the dialog in the steps says it in words before the save; it only touches a store that holds a wallet in another currency and pays an expense from it. A currency decision, medium.

**Lead's note** — The auditor proposed عالي. Lowered to متوسط after the independent check: the backlog already holds it (RV1921), the dialog warns in words before the save («انتبه: عملة هالمحفظة (…) غير عملة المتجر (…) — المبلغ بينخصم من الربح بنفس رقمو بلا تحويل.»), and it touches only a store that pays an expense from a wallet in another currency. The fix needs the owner's currency decision.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-38](../02-fix-plan.md#f-38))

as planned under RV1921 (a currency + equivalent on `Expense`). migration: yes. money: yes.

---

<a id="a-076"></a>
## A-076 — The daily closing reads the UTC day: the two-hands rule misses the approver's own movement between 00:00 and 03:00 local, blocks her for a movement of the next local day, and a count is accepted for any date

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | permission |
| Proof | failing test |
| Closed by | [F-37](../02-fix-plan.md#f-37) |
| Found as | `finance-07` |

**Where**

`src/app/api/finance/closing/route.ts:37-39` (`dayOf` = `T00:00:00.000Z`), `:46` (default date `new Date().toISOString().slice(0, 10)`), `:193-197` (`start = new Date(closing.date)`, `end = start + 24h`, `createdAt: { gte: start, lt: end }`), `:25-30` (the date is any `YYYY-MM-DD` — no bound), `:128-129` (the book balance of whatever date is asked is the balance NOW) · `src/components/screens/finance/ClosingScreen.tsx:46` (`today()` UTC), `:90` (`max={today()}` — the only bound, in the browser).

**What happens**

in Amman/Damascus (UTC+3): (a) a movement the approver recorded at 01:30 on 6/12 is `2026-12-05T22:30Z` — outside the window of the 6/12 closing, so she approves a day she recorded on; (b) a movement at 01:30 on 7/12 is inside it, so she is refused for a day she did not touch; (c) between 00:00 and 03:00 local the screen opens on yesterday and `max` forbids choosing the real today; (d) `POST` accepts `date: '2030-01-15'` (201) and any past date, recording today's book balance under that date; (e) the window is the day of the LABEL, while the count certifies the balance now — a movement the approver recorded this morning is certified by a count labelled «أمس» without tripping the rule.

**What should happen**

the closing's day is the store's day (`country.timezone`, as the profit window already does — `profitWindow(…, country.timezone)`), a count is taken for today or a past day that has no later movement, and the two-hands rule covers every movement since the previous approved closing.

**Steps to reproduce**

1. محاسبة (لها «اعتماد الإغلاق») تسجّل «حركة جديدة» على «صندوق تجريبي» الساعة 01:30 يوم 6/12 بتوقيت عمّان. 2. أمين الصندوق يسجّل «جرد» ليوم 6/12: 100.000 في الدفتر و100.000 فعلي. 3. المحاسبة تضغط «اعتماد». Expected: 403 «من يسجّل الحركات أو الجرد لا يعتمد الإغلاق». Actual: 200.

**Proof**

test-proof — [`finance/the-daily-closing-day.test.ts.md`](../proofs/finance/the-daily-closing-day.test.ts.md):
```
× the approver recorded a movement at 01:30 Amman time on 6 December — she does not approve the closing of 6 December
AssertionError: expected 200 to be 403
× a movement she recorded at 01:30 Amman time on 7 December is NOT a movement of 6 December — she may approve
AssertionError: expected 403 to be 200
× a count sent for 15 January 2030 is refused
AssertionError: expected 201 to be 400
```

**Who is hurt**

owner (the segregation of duties he relies on has a three-hour hole every night and a whole-day hole when the count is labelled «أمس») · supervisor (refused wrongly)

**Confidence** — high (test-proof).

**Backlog** — related class RV2515 / RV1925 / RV2560 («اليوم» = UTC) — the closing and its two-hands window are not listed there; RV2260 says the rule itself is by design.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-37](../02-fix-plan.md#f-37))

rule «the day is the store's day». Code: `closing/route.ts` — build the window with the store's timezone (helper already used by `profit-to-date.ts`), refuse a future date, and read own movements `createdAt > (last approved closing's approvedAt)`; `ClosingScreen.tsx:46` — the store's today. Tests: above; `closing-reminder.ts:18` uses the same UTC day and should move with it. Risk: closings already stored are keyed by a UTC-midnight date — keep the column as a calendar date, change only the window; `finance-gates.test.ts` and the closing tests protect the rest. migration: no. money: no · stock: no · customer-data: no.

---

<a id="a-077"></a>
## A-077 — A count that lands with the approval rewrites the figures of an APPROVED closing

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | race |
| Proof | failing test |
| Closed by | [F-37](../02-fix-plan.md#f-37) |
| Found as | `finance-08` |

**Where**

`src/app/api/finance/closing/route.ts:123-126` (reads `status`, refuses APPROVED) → `:137-154` (`upsert` on `walletId_date` whose `update` branch has no status condition and rewrites `bookBalance`, `actualBalance`, `difference`, `explanation`, `recordedById`).

**What happens**

the cashier re-records the count (70.000 instead of 100.000, with an explanation) at the moment the approver presses «اعتماد»: the read sees OPEN, the approval commits, the upsert then overwrites. The row is APPROVED by the approver with figures (actual 70.000, difference −30.000, another explanation, another `recordedById`) she never saw; the approval's own `CLOSING_OUT_OF_DATE` check ran against the old figures.

**What should happen**

the write is conditional on the state it read (`updateMany … where status ≠ APPROVED`, count 0 → 409), as the approval's own claim is (`:252-258`).

**Steps to reproduce**

two requests at once — `POST /api/finance/closing {walletId, date:'2026-12-06', actualBalance:70, explanation:'عدّ ثاني'}` and `PATCH /api/finance/closing {closingId}`. Expected: the POST answers 409 «إغلاق هذا اليوم معتمد», figures stay 100.000 / 0. Actual: 201 and the approved row holds 70.000 / −30.000.

**Proof**

test-proof — [`finance/the-daily-closing-day.test.ts.md`](../proofs/finance/the-daily-closing-day.test.ts.md) (the approval is made to land between the route's read and its write):
```
× approved between the read and the write: the approved figures stay 100.000 / 0, not 70.000 / −30.000
-   "actualBalance": 100,  -   "difference": 0,
+   "actualBalance": 70,   +   "difference": -30,
```

**Who is hurt**

owner (an approved closing that says something nobody approved)

**Confidence** — high for the code path (test-proof); the window is narrow in real use.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-37](../02-fix-plan.md#f-37))

rule «a write names the state it read». Code: replace the upsert's update arm by `updateMany({ where: { walletId, date, status: { not: 'APPROVED' } } })` + create-on-missing with the unique index as backstop. Tests: above. Risk: low. migration: no. money: no · stock: no · customer-data: no.

---

<a id="a-078"></a>
## A-078 — «سجّل مصروفاً» and the hand movement carry no key of the press: a retry after a lost answer writes the expense and the wallet movement twice

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | failing test |
| Closed by | [F-38](../02-fix-plan.md#f-38) |
| Found as | `finance-09` |

**Where**

`src/app/api/finance/route.ts:253-254` (body: `title, category, amount, expenseDate, notes, walletId` — no key), `:323-359` (always creates) · `src/app/api/finance/wallets/[id]/movements/route.ts:28-39` (schema with no key), `:119` (`recordMovement`) · the callers `src/components/screens/finance/WalletsScreen.tsx:1134-1159` and `FinanceProfitScreen.tsx:313` · `src/lib/api-client.ts:6` (every call gives up after 15 s). The neighbours have it: receipts `receiptId`, transfers `transferId`, partner draws a twin check under a row lock (`partners/draws/route.ts:146-166`).

**What happens**

the server commits, the answer is lost (timeout, a dropped mobile connection); the dialog shows «تعذر الحفظ» and stays open with the form filled; the second «حفظ» writes a second expense of the same amount and a second OUT movement. Profit and the wallet are both short by one expense until somebody notices and presses «إلغاء مصروف».

**What should happen**

one press is one write — a client-made key (as `attemptId` in the receipt dialog) that the door looks up before it creates, or the twin check the draws door has.

**Steps to reproduce**

1. «الأرباح» → «مصروف جديد»: البند «إيجار تجريبي», النوع «مكتب وخدمات», المبلغ 25.000, من محفظة «صندوق تجريبي» → «حفظ». 2. The answer does not arrive («تعذر الحفظ»). 3. «حفظ» again. Expected: one expense of 25.000 JOD. Actual: two expenses, wallet −50.000.

**Proof**

test-proof — [`finance/an-expense-sent-twice-is-one-expense.test.ts.md`](../proofs/finance/an-expense-sent-twice-is-one-expense.test.ts.md):
```
× the same press arriving twice writes ONE expense of 25.000 JOD and ONE movement out of the wallet
AssertionError: expected [ { id: 'exp-1', …(10) }, …(1) ] to have a length of 1 but got 2
```

**Who is hurt**

owner · money (profit and wallet understated by the duplicate until it is cancelled by hand)

**Confidence** — high that the second press writes again (test-proof); medium on frequency.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-38](../02-fix-plan.md#f-38))

rule «every door that moves money out knows its press». Code: a `useRef(crypto.randomUUID())` key in the two dialogs; the doors store it (the expense can reuse `movement.referenceId` semantics or a unique nullable column) or, with no migration, apply the draws door's twin check (same wallet, amount, title, user, last 30 s, under `FOR UPDATE` on the wallet). Tests: above + the same for the hand movement. Risk: a legitimate second identical expense within the window needs a clear sentence (the draws door has one). migration: only for the key-column variant. money: yes (prevents a double write) · stock: no · customer-data: no.

---

<a id="a-079"></a>
## A-079 — «الأرباح» count a partial delivery at the order's whole price and whole cost until a courier statement writes the money

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | run in the local app |
| Closed by | [F-39](../02-fix-plan.md#f-39) |
| Found as | `lead-15` |

**Where**

`src/lib/analytics.ts:429` (`totalAmount: Number(order?.collectedAmount ?? order?.totalAmount ?? 0) * share`, and the cost of goods of the whole order two lines below) · `src/lib/partial-delivery.ts:319-326` (the partial delivery leaves `collectedAmount` null on purpose: «the money is the courier's statement's to write») · the other copies of the same fallback: `src/lib/v1/command-orders.ts:244`, `src/lib/v1/command-money.ts:118`, `src/lib/analytics-answer.ts:191-201` · the repository's own walk prints it as a problem: `scripts/golden-path.ts:1934-1941`

**What happens**

an order of 2 pieces where the customer took one is `PARTIALLY_DELIVERED` with `collectedAmount` null. Until a statement is matched and closed for it (and for good when its money comes by hand), the profit report, the dashboard and the command doors count the WHOLE `totalAmount` as revenue and the WHOLE cost of goods, although the refused piece is back on the shelf through a return receipt.

**What should happen**

for a partial delivery with no collected figure, revenue is what the delivered lines are worth (the same arithmetic the matcher uses, `expectedAmountFor`) and the cost is the delivered share.

**Steps to reproduce**

1. `GOLDEN_BASE=<local app> npx tsx scripts/golden-path.ts` on a fresh local database. 2. its step 13 prints «تقرير الربح يسجّل 9 إيراداً زائداً: التسليم الجزئي يبقى collectedAmount فيه null …» for its PARTIAL order (ORD-2026-0004 in the audit's run: «إيرادٌ زائدٌ على ما استُلم فعلاً 9»).

**Proof**

runtime-proof — the golden path run on the local app ([`runtime/golden-path.md`](../proofs/runtime/golden-path.md), lines of step 13) + the code lines above.

**Who is hurt**

owner (profit and revenue overstated by every partial delivery not yet closed on a statement) · money

**Confidence** — high

**Backlog** — printed by `scripts/golden-path.ts` itself; RV2660 names the third hand-written copy of the fallback. No RV row for the overstatement was found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-39](../02-fix-plan.md#f-39))

logical rule — «revenue of a delivered order is what the customer kept». Code: one helper in `src/lib/delivered-revenue.ts` (`revenueOf(order)`): `collectedAmount` when set; else for `PARTIALLY_DELIVERED` the delivered lines' value + add-ons + fee (reuse `expectedAmountFor` of `settlement.ts`), cost × delivered share; else `totalAmount`. `analytics.ts`, `analytics-answer.ts` (RV2660 already asks for one reader), `v1/command-orders.ts`, `v1/command-money.ts` read it. Tests (fail before, pass after): `analytics` test «a partial delivery counts what was taken, price and cost» + the golden path's step 13 printing no «خلل». What could break: every revenue figure of the reports moves down by the refused pieces — a money figure changes (fixed blocker: needs the owner's yes); protected by `src/lib/the-settlement-invariants.test.ts` §7c, `src/app/api/analytics/*.test.ts`, `every-money-writer-is-known.test.ts`. Migration no · money yes (report arithmetic) · stock no · customer data no.

---

<a id="a-080"></a>
## A-080 — The commission screen swallows a failed totals read and draws «—» with no word of why; the reads it depends on load every order of the store that is not refused or cancelled

| | |
|---|---|
| Severity | **منخفض** (low) — the area auditor proposed متوسط; see the lead's note |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | performance |
| Proof | code read (independently re-read: partly) |
| Closed by | [F-25](../02-fix-plan.md#f-25) |
| Found as | `finance-10` |

*Title as the auditor wrote it:* The commission screen swallows a failed totals read and says «لا عمولات محتسبة هذا الشهر»; the read it depends on loads every order of the store

**Where**

`src/components/screens/CommissionSettingsScreen.tsx:130-135` (`apiJson(… /api/finance/commission …).catch(() => null)`), `:377` (empty state) · `src/app/api/finance/commission/route.ts:85-91` (`db.order.findMany({ where: { AND: [whereCountsTowardCommission(), scope] }, select: { createdAt: true } })` — no window, no `take`: every order the store ever had, on every load and every live refresh) · page permission `commission.view` (`route-registry.ts:271`) vs `requirePermission('finance.view')` (`route.ts:116`). Also `src/app/api/finance/statements/route.ts:117,150` (`receiptGap` — two queries per statement for up to 100 statements, although the receipts are already included at `:49`) and `walletBalance` (four queries per wallet) in `GET /api/finance/wallets` and `GET /api/finance/closing`.

**What happens**

a refused (403 for a holder of `commission.view` without `finance.view`), slow or failed read is drawn as «no commission accrued this month» with no «صرف» — the screen disagrees with the server and does not say so. The read grows with the store's whole order history (100 000 orders → 100 000 rows per load) and has a 15 s client limit.

**What should happen**

a failed read says it failed (and why); the calendar-readiness figure comes from an aggregate (`groupBy` day / `count`) or a bounded window; the statements list computes the gap from the receipts it already holds.

**Steps to reproduce**

1. A role with «العمولات: عرض» and without «المالية: عرض» opens «العمولات». Expected: «لا تملك صلاحية عرض المالية» on the card. Actual: «لا عمولات محتسبة هذا الشهر».

**Proof**

code-proof — `CommissionSettingsScreen.tsx:132-135`: `apiJson<{ totals: Totals[]; currencyCode: string; fairness: FairnessData }>(\`/api/finance/commission?period=${period()}\`).catch(() => null),` and `commission/route.ts:85-90`: `await db.order.findMany({ where: { AND: [whereCountsTowardCommission(), scope] }, select: { createdAt: true } })`.

**Who is hurt**

owner / accountant (an empty card read as «nothing owed») · everyone on the screen (load time)

**Confidence** — high for the code; the timings were not measured on production-size data.

**Backlog** — none found for these three reads (RV1978 is the size of the single-statement answer)

**Independent check of `finance-10`** — PARTLY

- Evidence re-read: src/components/screens/CommissionSettingsScreen.tsx:330-333 — `{!totals ? (<p …>—</p>) : totals.length === 0 ? (<p …>لا عمولات محتسبة هذا الشهر.</p>) : (` — with `:117` `useState<Totals[] | null>(null)` and `:138` `if (c) {`, a refused or failed first read leaves `totals` null and the card draws «—», not the sentence the finding names.
  src/app/api/finance/commission/route.ts:87-90 — `await db.order.findMany({ where: { AND: [whereCountsTowardCommission(), scope] }, select: { createdAt: true }, })` (no window, no take) and `:116` `await requirePermission('finance.view');` against src/lib/route-registry.ts:271 `['commission.view']` — confirmed.
  src/app/api/finance/statements/route.ts:150 — `gap: await receiptGap(db, s.id, country.minorUnit),` inside `statements.map(async (s) => …)` (`:118`), list `take: 100` (`:49`) — confirmed: two queries per statement (src/lib/settlement.ts:1409 and :1415).
- Corrections: Title, "actual" and step 1 must change: a refused or failed read shows «—» (`:331`); «لا عمولات محتسبة هذا الشهر» is drawn only for a successful empty answer (`:332-333`), or stays from an earlier successful empty read when a later refresh fails (`:138` keeps the old value). The swallow is `:134` (`).catch(() => null),`, the read `:132-134`). `:377` is the `empty` prop of `<Rows>` (`:375-379`), never reached for an empty list because `:332` catches it first. "Every order the store ever had" should read every order that is not refused and not cancelled (src/lib/commission-fairness.ts:105-108). In statements/route.ts `:49` is `take: 100`; the receipts include starts at `:65`. `walletBalance` = findUnique + 2 aggregates + count, 4 queries (src/lib/wallets.ts:42-52) — confirmed; callers src/app/api/finance/wallets/route.ts:97 and src/app/api/finance/closing/route.ts:59.
- Backlog: not in the backlog for these reads (grep `calendarReadiness|receiptGap|walletBalance|api/finance/commission|لا عمولات محتسبة` in BACKLOG_P2.md and DEFERRED.md: no line). RV1978 (BACKLOG_P2.md:1760) is the size of the `GET /api/finance/statements/:id` answer (all matches plus lines) — as the finding says.
- On the severity: overstated — the misleading sentence is not drawn; what remains is a silent «—» for a holder of `commission.view` without `finance.view`, plus unbounded and per-row reads that were never measured: low to medium.

**Lead's note** — Retitled and lowered from متوسط after the independent check: a failed read draws «—», not the sentence «لا عمولات محتسبة هذا الشهر» the auditor first named (that sentence is drawn only for a successful empty answer). What remains is a silent «—» for a holder of `commission.view` without `finance.view`, and unbounded reads that were not measured.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-25](../02-fix-plan.md#f-25))

rule «an error is never an empty state». Code: keep the error of the second read and draw it on the card; replace the calendar read by `groupBy`/raw `date_trunc` counts; compute `gap` from the included receipts in `statements/route.ts`. Tests: a component test «a refused totals read is shown as refused»; a query-count test for the statements list. Risk: low. migration: no. money: no · stock: no · customer-data: no.

---

<a id="a-081"></a>
## A-081 — After «تراجع عن التسليم» and a real second delivery the order's profit line misses its commission, and the reversed original entry can be promoted

| | |
|---|---|
| Severity | **منخفض** (low) — the area auditor proposed متوسط; see the lead's note |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | logic |
| Proof | code read (independently re-read: partly) |
| Closed by | [F-50](../02-fix-plan.md#f-50) |
| Found as | `finance-12` |

*Title as the auditor wrote it:* After «تراجع عن التسليم» and a real second delivery the order earns no commission again, and the reversed original can be promoted

**Where**

`src/lib/commission.ts:227-231` (`existing` in ACCRUED/PAYABLE/PAID → skip; the reversed original is still ACCRUED) · `accrue-commission.ts:28` (`commissions: { none: {} }` — an order with any entry is never read again) · `commission.ts:355` (`markPayableForOrders` has no `reversedBy` look) · `prisma/schema.prisma` `@@unique([orderId, userId, status])`.

**What happens**

delivered → «تراجع عن التسليم» (a negative REVERSED entry is written, the original stays ACCRUED) → delivered again → settled: no new entry is written for the second delivery (the `existing` look finds the original; the job never reads an order that has any entry), and at the close `markPayableForOrders` promotes the original — the one its reversal already cancelled.

**What should happen**

an entry that has a reversal counts as no entry (a new one is accrued for the real delivery) and is never promoted.

**Steps to reproduce**

1. Order of 26.500 JOD delivered → entry 1.000 JOD ACCRUED. 2. «تراجع عن التسليم» → entry −1.000 REVERSED. 3. Delivered again, statement closed. Expected: a new 1.000 entry, payable; the first pair nets to 0. Actual: no new entry; the first 1.000 becomes PAYABLE beside its −1.000.

**Proof**

code-proof (lines above).

**Who is hurt**

girls (no commission on the real delivery) · owner (a cancelled entry made payable)

**Confidence** — medium (not re-proved here; read only).

**Backlog** — RV2229 · RV2212 · RV2219 · RV2233

**Independent check of `finance-12`** — PARTLY

- Evidence re-read: src/lib/commission.ts:353-355 — `const res = await tx.commissionEntry.updateMany({ where: { companyId, orderId: { in: orderIds }, status: 'ACCRUED' }, data: { status: 'PAYABLE' },` — no `reversedBy` look; with `:227-231` (`status: { in: ['ACCRUED', 'PAYABLE', 'PAID'] }` … `if (existing) continue;`) and src/lib/jobs/definitions/accrue-commission.ts:28 `commissions: { none: {} },` the mechanism is confirmed.
  src/lib/commission-payout.ts:257 — `OR: [{ status: 'PAYABLE' }, PROMOTABLE_BY_PAYOUT],` — the promoted original (+amount) is owed and paid; the negative row is written with `status: 'REVERSED',` (commission.ts:285, amount at `:283`) and is never in a payout, so the girl is paid once for the real delivery.
  src/lib/commission.ts:317-319 — `const agg = await db.commissionEntry.aggregate({ where: { order: orderWhere }, _sum: { amount: true },` — the profit line sums +X and −X to 0: the wrong figure is the owner's commission cost.
- Corrections: "hurt: girls (no commission on the real delivery)" must go — she is paid the original once it is PAYABLE. The hurt is the profit line (commission cost understated by that entry), exactly what RV2229 measured. `markPayableForOrders` is commission.ts:351-358 (the where is `:354`, not `:355`). The unique is prisma/schema.prisma:4066 `@@unique([orderId, userId, status])`. The rest of "actual" and the steps is accurate (no new entry; the first entry becomes PAYABLE beside its negative).
- Backlog: all four references are on the subject. RV2229 (BACKLOG_P2.md:1921) is this exact path, measured with the real functions: order 45, fee 2, rule 5% = 2.150; after settlement the original +2.150 is payable and the reversal −2.150 stays; "the employee is shown 2.150 and deserves it", the profit line sums both to 0 so profit comes out higher by 2.150. RV2212 (:1893) the same path; RV2219 (:1900) the nightly job racing an undo; RV2233 (:1925) the optional always-call of `reverseForOrder`.
- On the severity: overstated — a rare, already measured path on which the commission is paid once and correctly; only the order's profit figure is off by the commission: low.

**Lead's note** — Narrowed and lowered from متوسط after the independent check: the girl IS paid, once and correctly (the original entry becomes payable). The hurt is the profit figure of that order, off by the commission — exactly what RV2229 of the backlog measured.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-50](../02-fix-plan.md#f-50))

as planned under RV2229 (read `reversedBy` in both places). migration: no. money: yes.

---

<a id="a-082"></a>
## A-082 — `PATCH /api/orders/[id]/finance` has no screen, moves an order out of SETTLED with no wallet movement, and a hand-collected order can then be collected a second time

| | |
|---|---|
| Severity | **منخفض** (low) — the area auditor proposed متوسط; see the lead's note |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | money |
| Proof | code read (independently re-read: partly) |
| Closed by | [F-50](../02-fix-plan.md#f-50) |
| Found as | `finance-13` |

*Title as the auditor wrote it:* `PATCH /api/orders/[id]/finance` has no screen, moves an order out of SETTLED with no wallet movement, and such an order can then be collected a second time

**Where**

`src/app/api/orders/[id]/finance/route.ts:171-176` (`finance.create`/`finance.update`/`settlement.approve`), `:233` (`isValidSettlementTransition`), `:302-320` (REFUNDED / PARTIALLY_REFUNDED written on the order), `:368-403` (order update, then a `FinancialTransaction` — not one transaction, no wallet movement) · `src/lib/finance-workflow.ts:28` (`SETTLED: ['REFUNDED', 'PARTIALLY_REFUNDED']`) · `collect/route.ts:96,314` and `settlement-decisions.ts:463` (both take any order that is «not SETTLED»). No UI caller (`grep '/finance'` in components: only `/api/finance…`).

**What happens**

`PATCH {settlementStatus:'PARTIALLY_REFUNDED', refundAmount:1, expectedVersion}` on a SETTLED order (26.500 JOD already in a wallet) leaves it PARTIALLY_REFUNDED with no money leaving any wallet; «استلمت منه» or a later statement line then settles it again and puts its money into a wallet a second time.

**What should happen**

a refund is a wallet movement (or the door is removed/marked); a state that came out of SETTLED is never «uncollected».

**Steps to reproduce**

1. An order of 26.500 JOD is SETTLED by a closed statement (26.500 in the wallet). 2. `PATCH /api/orders/<id>/finance` `{"settlementStatus":"PARTIALLY_REFUNDED","refundAmount":1,"expectedVersion":<v>}` by a holder of `settlement.approve`. 3. «متابعة الشحن» → «استلمت منه» for the same order. Expected: refused (already collected). Actual (by the filters read): accepted — a second IN movement.

**Proof**

code-proof (lines above; the door refuses only `SETTLED` — `:262-271`).

**Who is hurt**

owner · money (only through a direct call by a holder of the keys — no button draws it)

**Confidence** — medium (the second collection was not run; the filters were read).

**Backlog** — RV330 (the missing wallet movement) — the second-collection consequence is not written there

**Independent check of `finance-13`** — PARTLY

- Evidence re-read: src/app/api/orders/[id]/finance/route.ts:262 — `if (settlementStatus === 'SETTLED') {` is the only state refused (`SETTLE_THROUGH_COLLECTION`); `:368` `const saved = await db.order.updateMany({` then `:394` `await db.financialTransaction.create({` are two separate writes with no wallet movement — confirmed, with src/lib/finance-workflow.ts:28 `SETTLED: ['REFUNDED', 'PARTIALLY_REFUNDED'], // post-settlement refund possible`.
  src/app/api/ops/tracking/collect/route.ts:93-94 — `const handover = courierOrdersRefusal(orders, (o) => handoverTakes(o, country.currencyCode));` `if (handover) return NextResponse.json(handover, { status: 409 });` — a courier's order with a reference in the country's currency never passes «استلمت منه» (`USE_HANDOVER`).
  same file :302-303 — `const covered = statementNamingRefusal(orders, lines, await tiedLines());` `if (covered) throw new CollectStopped(covered);` → src/lib/settlement-gates.ts:355 `` sentences.push(`مصاري الطلب ${o.orderNumber} دخلت مع كشف ${done.statement.reference}`); `` (`IN_APPROVED_STATEMENT`, `:362`): an order that an approved statement names is refused whatever its settlement state.
- Corrections: Step 3 as written (order SETTLED by a closed statement, then «استلمت منه») is refused twice (`USE_HANDOVER`, then `IN_APPROVED_STATEMENT`); the manual statement refuses it too (src/lib/manual-statement.ts:180-185). The second collection survives only for an order whose first money came through the hand door (a `MANUAL_COLLECTION` movement, no statement line): after the PATCH it passes collect/route.ts:96 (`=== 'SETTLED'`) and `:314`, src/lib/manual-statement-rules.ts:116 and src/lib/settlement-decisions.ts:463. For a statement-settled order a later statement line is not clean: src/lib/match-integrity.ts:75-78 adds «الطلب مذكور بكشف آخر», so it needs a person's decision. The steps should be rewritten with a hand-collected order (no courier, or no reference, or another currency). "No screen calls it" holds (grep of non-test src for a call to `/api/orders/<id>/finance`: none).
- Backlog: RV330 (BACKLOG_P2.md:483) — this PATCH still writes PARTIALLY_SETTLED, REFUNDED and PARTIALLY_REFUNDED with a `FinancialTransaction` only and no wallet movement, and no screen calls it (API only). The second-collection consequence is not written there, as the finding says.
- On the severity: overstated as written — no screen calls the door, it needs `settlement.approve` or `finance.update` by direct HTTP, and the stated double collection is blocked for statement-settled orders: low to medium.

**Lead's note** — Narrowed and lowered from متوسط after the independent check: the second collection survives only for an order whose first money came through the hand door (a `MANUAL_COLLECTION` movement with no statement line); for an order settled by a closed statement the steps as first written are refused twice (`USE_HANDOVER`, then `IN_APPROVED_STATEMENT`). No screen calls the door; it takes `settlement.approve` or `finance.update` and a hand-made request. RV330.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-50](../02-fix-plan.md#f-50))

mark the door as retired or make refund states count as settled in the two «not SETTLED» filters. migration: no. money: yes.

---

<a id="a-083"></a>
## A-083 — Two pages open on a key their own read does not accept

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Finance: commission, statements, wallets, closing, profit |
| Class | permission |
| Proof | code read (independently re-read: partly) |
| Closed by | [F-25](../02-fix-plan.md#f-25) |
| Found as | `finance-15` |

**Where**

`src/lib/route-registry.ts:262` (`/finance/agents`: `settlement.view` OR `settlement.review`) vs `src/app/api/finance/agents/route.ts:21` (`settlement.view` only) · `route-registry.ts:271` (`/settings/commission`: `commission.view`) vs `finance/commission/route.ts:116` (`finance.view`) and `commission/payout/route.ts` (`finance.view` / `finance.create`).

**What happens**

a holder of `settlement.review` alone opens «عهدة المندوبين» and gets a refused read; a holder of `commission.view` alone sees the rules and an empty month card (A-080).

**What should happen**

the page key and the read key agree, or the page says which key is missing.

**Steps to reproduce**

1. A role with «المطابقة: مراجعة» (`settlement.review`) and without `settlement.view` opens «عهدة المندوبين». Expected: the custody list or a sentence naming the missing key. Actual: the page opens and its read is refused.

**Proof**

code-proof (lines above).

**Who is hurt**

supervisor (a page that opens empty)

**Confidence** — medium (no role template was checked for holding one key without the other).

**Backlog** — none found

---

**Independent check of `finance-15`** — PARTLY

- Evidence re-read: src/lib/route-registry.ts:262 — `r('/finance/agents', 'عهدة المندوبين', 'Bike', ['settlement.view', 'settlement.review'], 1),` against src/app/api/finance/agents/route.ts:21 `await requirePermission('settlement.view');` — the mismatch exists.
  src/lib/permission-catalog.ts:259 — `{ key: 'settlement.review', opens: ['المطابقة'], requires: 'settlement.view', …` and src/app/api/roles/route.ts:118-119 `const orphan = newOrphanRefusal(permissions.map((p) => p.permission));` `if (orphan) return orphanResponse(orphan);` — the role of step 1 cannot be saved (400 `ORPHAN_ACTION`); the same refusal is on role edit (src/app/api/roles/[id]/route.ts:114-115), duplicate and the personal-exception doors.
  src/lib/route-registry.ts:271 — `r('/settings/commission', 'العمولات', 'Percent', ['commission.view']),` against src/app/api/finance/commission/route.ts:116 `await requirePermission('finance.view');` — pair 2 is real (catalog `:510`: `commission.view` has no `requires`).
- Corrections: Pair 1 is reachable only by a role stored before the orphan rule; step 1 as written is refused at save. If such a holder exists, the screen shows an endless spinner, not a refusal: src/components/screens/AgentCustodyScreen.tsx:124-127 `if (!agents) { return ( … جارٍ التحميل…` returns before the error paragraph at `:236-238` (`agents` starts null at `:91`; the catch at `:105` only sets `error`). Pair 2: the month card draws «—» (see A-080), not an empty-state sentence. Payout keys: src/app/api/finance/commission/payout/route.ts:34 (`finance.view`) and `:68` (`finance.create`).
- Backlog: not in the backlog — grep `finance/agents|AgentCustodyScreen|عهدة المندوبين|settlement.review` gives RV109 (BACKLOG_P2.md:253, where the custody card links to), RV803 (:735, rows shown «بانتظار المبلغ» between approval and close) and RV105 (:249, the manual tab needs three keys together); none is about a page key that its own read refuses.
- On the severity: fits (low); pair 1 is close to theoretical.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-25](../02-fix-plan.md#f-25))

align the registry or the routes; a guard test «every page's first read accepts one of the page's keys». migration: no. money: no.

