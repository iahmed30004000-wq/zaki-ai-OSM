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


## S31 — staff payouts (commission and salary) and the partners card

Same per-country mode. Doors: `POST /api/finance/commission/payout` and `POST /api/payroll/payslip` (writers: `src/lib/commission-payout.ts`, `src/lib/payroll.ts`; the event and its helpers: `src/lib/erp/payout-money.ts`, `payout-options.ts`).

| Mode | Commission payout / payslip |
|---|---|
| OFF | exactly today's door and writer (golden tests `the-staff-payouts-are-todays-while-the-money-mode-is-off.golden.test.ts` and the two door goldens; the pickers list the order system's wallets) |
| SHADOW | today's path (local wallet, expense, payout row) AND one `payout.requested` in the same transaction when an ERP wallet was picked beside the old one; no ERP wallet picked = today's path with `sync_state = NOT_SENT`, no event |
| ON | the payout row (or payslip) + one `payout.requested` in the same transaction; NO wallet movement, NO local expense, no local wallet read. The accrual (what is owed) is untouched |

- The ERP wallet must be active, linked to the store (`ErpWalletStore`) and in the store's currency (`resolveErpWallet`, the same one the store expense uses). SHADOW also needs the old wallet's currency to equal the ERP wallet's. ON is refused (409 `ERP_LINK_OFF`) while the company link switch is off. Refusals come back as `{error, code}` in Arabic.
- The event carries the payee's **ROLE** (the custom role name, else the built-in Arabic label), never a name, phone or any person field; amount (what leaves the wallet: owed amount x the typed rate, rounded to the country's minor unit), currency, store, ERP wallet id, `kind` (`COMMISSION` | `PAYSLIP`) and `period` (the salary month for a payslip; the store-timezone month of the payment for a commission payout — the contract has no `day` field). The contract is frozen (`contracts/oms-erp.v1`); nothing was added to it.
- Idempotency key: `<companyId>:payout.requested:<payoutId>` (the payslip id for a salary). A second identical press changes nothing: the existing claim/period guards stop it before the event is staged, and a repeated key is a database conflict that rolls the whole payout back.
- The commission door is company-level (it has always worked with no store chosen), so the mode is read from the payer's selected store/country; with no readable context it is today's path (OFF).
- Migration `20261216100000_payout_erp_fields` (additive/relaxing, `rollback.sql` beside it): `erp_wallet_id` and `sync_state` (nullable) on `commission_payouts` and `payslips`; `walletId` / `wallet_id` made nullable with a CHECK that a row names a local wallet OR an ERP wallet. No data written. **Rollback of the behaviour:** set the country back to OFF. Rows paid from an ERP wallet keep no local wallet; the rollback SQL refuses to re-impose NOT NULL while such rows exist.
- Partners (`/api/finance/partners/**`): for an ON country every WRITE (`PUT partners`, `POST draws`, `POST/PATCH draws/backfill`, `PUT withdrawals`) answers 409 `MOVED_TO_ERP` with the Arabic sentence, before the body is read and with nothing written. Every READ keeps its answer and only adds `movedToErp` `{code, error, banner, linkText, link}`; `link` is the sealed `ERP_BASE_URL` after the same `erpBaseOf` check, else null (plain words). OFF/SHADOW: unchanged (golden `the-partners-doors-are-todays-while-the-money-mode-is-off.golden.test.ts`). The settings card and the finance section show the banner «انتقلت للإدارة العامة» and switch their writing controls off.
- Not covered: reversing a partner draw through the wallet movement door (`PATCH finance/wallets/[id]/movements`) is not blocked in ON; the screen only hides the button.
