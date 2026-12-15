# ERP money mode (S29) — store expenses and bench ad spend

Per country, system setting `erp.money.mode:<countryId>` ∈ OFF | SHADOW | ON. Missing, unreadable or unknown value = OFF.
Changed from Settings → System → «الربط مع الإدارة العامة» → «وضع الفلوس لكل بلد» (`settings.manage`-level door of the other switches), audited `ERP_MONEY_MODE`.

| Mode | Store expense (`POST /api/finance`) | Bench ad spend (`/api/growth/bench`) |
|---|---|---|
| OFF | exactly today's door | nothing extra |
| SHADOW | today's door + one `expense.recorded` outbox row in the same transaction (only when the ERP wallet, type and link are given; otherwise `sync_state = NOT_SENT`, no event) | + one `ads.manual_spend` per new entry |
| ON | the expense + one `expense.recorded` row in the same transaction, NO `wallet_movements` row | same as SHADOW |

- ON is refused while the company link switch (`erp.link:<companyId>`) is off. Cancelling an ERP-booked expense while the link is off is refused too.
- The ERP wallet must be active, linked to the store (`ErpWalletStore`) and in the country's currency; the type must be active. Amounts keep the currency's minor unit.
- Cancel/void writes `expense.voided` once (`sync_state = VOIDED`). The key is `<companyId>:expense.recorded|voided:<expenseId>`.
- No customer field travels. The note travels only if it holds no phone-like number and no e-mail; the form says «بلا أسماء زباين».
- «حركات المتجر» (`/finance/wallets` for an ON country) reads the ERP with the sealed keys `ERP_BASE_URL` / `ERP_READ_KEY` (Settings → Links; never environment variables). When the ERP does not answer, the last kept page is shown with «آخر تحديث …». No wallet balance is shown.
- Migration `20261215100000_expense_erp_fields`: four nullable columns on `expenses`, no data written; `rollback.sql` beside it.
- Rollback of the behaviour: set the country back to OFF. Rows already in the outbox are still delivered.
