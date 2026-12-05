# `oms-command.v1` — what the OMS answers Zaki Command

**The source of truth is HERE, in the OMS.** Zaki Command (مركز القيادة) is a sibling system that reads the
aggregates of every Zaki system and decides nothing in any of them. It keeps its own verbatim copy; a change is made
here first, then copied across unchanged. Same growth rule as every door of this repository: an optional field inside
`data` is v1, anything else is v2.

| File | What |
|---|---|
| `snapshot.schema.json` | `GET /api/v1/command/snapshot?from=YYYY-MM-DD&to=YYYY-MM-DD` — the whole envelope, draft-07 |
| `snapshot.example.json` | a golden answer — **made from the fixture book of `the-command-door.test.ts`, not from production**; regenerate it with `UPDATE_COMMAND_GOLDEN=1 npx vitest run src/lib/v1/the-command-door.test.ts` |

## The rules

- **Read only.** One `GET`, scope `command.read`. The key is issued and revoked by the owner on the existing
  apps/tokens screen — no environment variable.
- **Aggregates only.** No customer name, phone or address; no order id or number; no staff name, e-mail or id.
  `agent_ref` is a one-way hash (`ag_` + 16 hex) of the company and the staff id: stable, so Command can follow an agent
  from day to day, and meaningless anywhere else.
- **The envelope is literal:** `{system, version, generated_at, range, data}`. A new field at that level is v2.
- **Money** is a decimal string at the currency's own places (dollar 2, dinar 3), always next to its `currency`
  (`currency` is the one addition to the promised row shapes — nothing is converted, so a row must say what it is in).
  A storeless expense in a company with more than one currency has `currency: null` — said, not guessed.
- **Dates** are ISO-8601; a day is the STORE's day, cut in the clock of its country. `generated_at` is UTC.
- **What the OMS does not record is not invented:** `cod_fee` is always `null` (no cash-on-delivery fee is recorded),
  `avg_daily_out` and `unit_cost` are `null` where the inventory screen prints none, `last_closing_date` is `null`
  when no closing was ever approved, `expenses_daily` is empty until somebody records an expense.
- **Bounded.** `from` and `to` required, both real days, `to` not before `from`, at most 100 days (both ends counted);
  30 calls a minute on the Command key.
- **A bench is not the business.** A test bench is named in `registry.stores` (`is_bench: true`) and is in no figure.

## What enforces it

`src/lib/v1/the-command-door.test.ts`: the schema and the golden answer validate (and the checker is shown to catch a wrong
type, a smuggled key and a missing block); the key lists of every row are exact; no PII key or value can appear (on the real
`select`s as well as on the answer); the totals equal `getCompanyAnalytics`, `systemNumbers`, `walletBalance` and the
tracking list's late badge over one book; the guard (scope, country-bound keys, revoked/expired, 429, range ≤ 100 days);
no write, no model, no call out.

The block-by-block mapping to the OMS screens is in `docs/ops/COMMAND-DOOR.md`.
