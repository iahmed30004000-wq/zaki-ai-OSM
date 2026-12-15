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

