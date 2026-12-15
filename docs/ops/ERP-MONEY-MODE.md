# ERP money mode (S29) — store expenses and bench ad spend

Per country, system setting `erp.money.mode:<countryId>` ∈ OFF | SHADOW | ON. Missing, unreadable or unknown value = OFF.
Changed from Settings → System → «الربط مع الإدارة العامة» → «وضع الفلوس لكل بلد» — **owner only** (`hasFullAccess`, like the other ERP switches), audited `ERP_MONEY_MODE`.

| Mode | Store expense (`POST /api/finance`) | Bench ad spend (`/api/growth/bench`) |
|---|---|---|
| OFF | exactly today's door | nothing extra |
| SHADOW | today's door + one `expense.recorded` outbox row in the same transaction (only when the ERP wallet, type and link are given; otherwise `sync_state = NOT_SENT`, no event) | + one `ads.manual_spend` per new entry |
| ON | the expense + one `expense.recorded` row in the same transaction, NO `wallet_movements` row | same as SHADOW |

- ON is refused while the company link switch (`erp.link:<companyId>`) is off. Cancelling an ERP-booked expense while the link is off is refused too.
- The ERP wallet must be active, linked to the store (`ErpWalletStore`) and in the country's currency; the type must be active. Amounts keep the currency's minor unit.
- Cancel/void writes `expense.voided` once (`sync_state = VOIDED`); the `EXPENSE_VOIDED` audit row then carries `erpVoided: true`. The key is `<companyId>:expense.recorded|voided:<expenseId>`.
- No customer field travels. **The free-text note never travels**: `expense.recorded` and `expense.voided` carry `note: null` always (a name typed in it has no shape a program can find); the expense keeps its note here, and the form says so. `ads.manual_spend` has no note field. (A switch to let a filtered note travel was left out on purpose; add it only with the owner's word.)
- «حركات المتجر» (`/finance/wallets` for an ON country) reads the ERP with the sealed keys `ERP_BASE_URL` / `ERP_READ_KEY` (Settings → Links; never environment variables). **Both are the owner's alone** (`hasFullAccess` on top of `settings.manage`); saving a different address deletes the saved read key (type it again), and clearing the address clears the key. The address must be https with a real name: an IP literal, loopback, private, link-local or internal name is refused (`classifyHost`), `http://localhost` only outside production, no credentials or path; redirects are never followed; the answer is read through a 1 MB cap and the call times out at 4 s. A public name that resolves to a private address is not caught by spelling — close it with an egress rule on the server. Only movements of wallets linked to the store are shown, fresh or kept. When the ERP does not answer, the last kept page is shown with «آخر تحديث …». No wallet balance is shown.
- Migration `20261215100000_expense_erp_fields`: four nullable columns on `expenses`, no data written; `rollback.sql` beside it.
- Rollback of the behaviour: set the country back to OFF. Rows already in the outbox are still delivered.

## Bench ad spend — what is and is not announced
- A new hand-written bench entry emits one `ads.manual_spend` in its own transaction (mode SHADOW or ON). **A correction or a void of a bench entry is NOT announced**: the contract (`event.ads.manual_spend`) has no void or correction field, so the ERP keeps the first figure. A correction emits the new entry only; a void emits nothing.
- **Until the contract grows a void/correction field, do not rely on SHADOW/ON for bench ad spend** — treat the ERP's figure as «as first typed» and compare, don't reconcile. (The mode is per country and covers expenses too; there is no separate switch for the bench.)
- With the company link switch OFF and a country on SHADOW or ON, the spend is simply NOT announced: nothing is written to the outbox, and the bench saves exactly as today. Nothing is queued to be sent later when the link is turned on.

## S30 — courier statements and hand collections

Same per-country switch (`erp.money.mode:<countryId>`, default OFF) and the same company link. OFF reads one setting and does what it always did (goldens: `a-clean-approval-writes.golden.json`, `a-hand-collection-writes.golden.json`, both written against the code before S30).

| Mode | Statement doors (match · decisions · resolve · link · swap · park · close · settle-clean · approval; deliver · undo-return · undo-legacy-close for an order already matched) | Hand collection («استلمت منه») |
|---|---|---|
| OFF | nothing extra | exactly today's door |
| SHADOW | today's door, then (after its transaction committed) `statement.matched` once, `statement.order_corrected` on a later change | today's door + one `collection.recorded` per order when an ERP wallet is sent |
| ON | same facts; the approval and the receipts door are refused (`ERP_STATEMENT_MONEY_PENDING`) until the receipt row can keep an ERP wallet | the orders are claimed SETTLED and made payable as always, NO `wallet_movements` row, one `collection.recorded` per order in the same transaction |

- `statement.matched` — once per statement (`<companyId>:statement.matched:<statementId>`), the first time it has rows and none is still a question (the approval's own `openLineWhere`). The orders are those the close settles: MATCHED and «اعتُمد رقم الشركة», with a positive net. `collected` = net + fee (the gross, as the close writes it on the order), `courier_fee` = the line's fee, `total` = Σ(collected − fee) in whole minor units. «رقمنا هو المعتمد» is a claim, not income, and is not in it.
- `statement.order_corrected` — once per change of an order's told figures, numbered (`…:<statementId>:<orderId>:<n>`); an order that stops carrying money is told at zero. Nothing before the matched fact.
- Delivered pieces = `deliveredQty` when a partial delivery wrote one, else the whole line (gifts included); variants filled in variant-key order (the stock counter's rule); an order the ERP cannot key (a product or variant with no ERP id) is not told until it is linked.
- `collection.recorded` — the ERP wallet must be active, linked to the store and in the orders' currency; the link on; the handed-over amount must equal the expected one (no per-order split is invented), every order's figure positive, every product keyed. Each refusal is a code and writes nothing.
- No customer field travels (`pii-guard` reads every payload; `statement-erp.ts` selects no customer column and reads no order row).
- NOT built (needs a migration — see the S30 report): `statement.approved`, the receipts door's ERP wallet picker, ON approval without a local movement. A receipt row has `walletId` NOT NULL → local wallet and nowhere to keep an ERP wallet.
- `settlement.approvalNeeds` (RECEIPT_AND_RUN | ALL_DECIDED_AND_COVERED) is not added: it needs its own editor and the owner's ruling on 06 §f; with the setting absent the approval is today's.
- Rollback of the behaviour: set the country back to OFF. Rows already in the outbox are still delivered.
