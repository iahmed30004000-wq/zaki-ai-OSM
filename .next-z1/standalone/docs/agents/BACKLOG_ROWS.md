# BACKLOG_ROWS — the P2 backlog turned into proposed BOARD-style rows

**Row B0 · read-only triage · docs only.** Source: `BACKLOG_P2.md` (headings and open follow-ups) and `DEFERRED.md`. Nothing here is built, merged or decided; every row is a *proposal* the orchestrator may take, split or drop. `BACKLOG_P2.md` is not edited.

## Summary

- Proposed rows: **345** — workable: **243**, «blocked — needs owner»: **102** (every item in the row needs an owner decision or a production check).
- Backlog items read: **1577** (RV ids as written in the backlog). In rows: 827 · listed without a verified file (need scoping first, not rows): 741 · left out as storefront/landing/store or board-owned: 9+.
- **Owner-reviewed only** (row touches money arithmetic, order creation, a migration or customer data to a model): **146** rows.

| Size | Workable | Blocked | Total |
|---|---|---|---|
| S | 153 | 82 | 235 |
| M | 62 | 18 | 80 |
| L | 28 | 2 | 30 |
| **All** | **243** | **102** | **345** |

| Risk class | Rows |
|---|---|
| touches money | 94 |
| touches order-creation | 33 |
| touches migration | 29 |
| touches customer-data | 16 |
| none of the four | 199 |

Size: S ≈ up to 3 small items, M ≈ a day or two, L = more than that — split further before taking it. Rows with `owner-reviewed only` are never taken by an agent without the owner reading the diff (AGENTS.md blockers).

## How the rows were made

1. **Out of scope, not listed:** `docs/storefront/**`, `src/app/s/**`, `src/app/lp/**`, `src/components/storefront/**`, `src/components/landing*/**`, `src/components/store/**`, the `/store/*` screens, the store and landing libraries, PRs #491 / #146, and everything the confirmation-center rows (BOARD wave 1/2) already own (`src/lib/confirmation-center/**`, `src/components/confirmation/**`, `src/lib/winback-*`).
2. **One row per owned file-set** (a source file plus its test file; a directory only where the backlog names a directory). An item goes to the row of its *first* file. If it also needs a file another row owns, the later row lists that row in **depends-on** and does not edit the file. So no two rows own the same file.
3. **Locks** follow `docs/agents/BOARD.md`: `prisma/schema.prisma` + migrations (queue), permission files (F0), route map files (Z1). A row that needs one of them states the one-line change in its PR; it does not edit it.
4. **Blocked:** an item whose backlog entry waits on a decision or a production check is marked «held» inside its row; a row whose items are all held is «blocked — needs owner».
   A row that owns an existing `prisma/migrations/*` folder is a *review/test* row: an applied migration is never edited; a change is a new hand-written migration, applied with `prisma db execute` and recorded with `migrate resolve --applied` (AGENTS.md). Those rows are flagged G.
5. Only files that exist in the repo today are listed under *owns*. File checks were done by path against the checkout; sizes and risk flags are triage estimates, not measurements.
6. Items still open in `BACKLOG_P2.md` that name no existing file are in the last section, grouped, so nobody invents an owned-files list for them.

## Rows

`R` = risk class (M money · O order creation · G migration · C customer data to a model). **owner-reviewed only** = any R present.

| ID | Title | Owns (verified) | Depends on | R | Size | Lock | Status |
|---|---|---|---|---|---|---|---|
| BK-1 | RV326 small security items (PR-A) | `.dockerignore` | — | — | M | no | blocked — needs owner |
| BK-2 | Owner to add Android signing secrets (+2 more) | `.github/workflows/` | — | — | S | no | proposed |
| BK-3 | RV43 wait-healthy loop in image.yml (+1 more) | `.github/workflows/image.yml` | — | — | M | no | blocked — needs owner |
| BK-4 | Kit ships in production image | `Dockerfile` | — | — | S | no | blocked — needs owner |
| BK-5 | RV386 LAUNCH_LINE.md stale | `LAUNCH_LINE.md` | — | — | S | no | blocked — needs owner |
| BK-6 | RV56 wholesale_price/discount_cap always null (+22 more) | `prisma/schema.prisma` | — | GMO | L | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | owner-reviewed only |
| BK-7 | CONFIRMATION_SUPERVISOR template lacks team.monitor (+2 more) | `src/lib/permission-catalog.ts` | — | — | S | permission files (F0 lock) | proposed |
| BK-8 | RV163 roleScopeRefusal too lax (+1 more) | `src/lib/permissions-core.ts` | — | — | M | permission files (F0 lock) | proposed |
| BK-9 | RV200 bare queue filters ignore scope (+6 more) | `src/lib/rbac.ts` | — | — | M | permission files (F0 lock) | proposed |
| BK-10 | Guide line says tab visible to anyone with reports.view (+4 more) | `src/lib/route-guide-texts.ts` | — | — | M | route map (Z1 lock) | proposed |
| BK-11 | RV780 manager cannot reach agent desk picker | `src/lib/route-registry.ts` | — | — | S | route map (Z1 lock) | blocked — needs owner |
| BK-12 | RV297 old permission name table; tracking money fields (+5 more) | `src/types/auth.ts` | — | M | M | permission files (F0 lock) | owner-reviewed only |
| BK-13 | RV41 product images on container disk (+2 more) | `docker-compose.yml` | — | — | M | no | blocked — needs owner |
| BK-14 | Stale onboarding doc and test titles | `docs/onboarding/01-scenarios-by-role.md` | — | — | S | no | proposed |
| BK-15 | Route guide and onboarding doc outdated on approval | `docs/onboarding/08-site-sections.md` | — | — | S | route map (Z1 lock) | proposed |
| BK-16 | RV325 stale DEPLOY.md step 32-33 | `docs/ops/DEPLOY.md` | — | — | S | no | blocked — needs owner |
| BK-17 | RV322 pre-deploy migration checklist | `docs/ops/PRE-DEPLOY-30-10.md` | — | G | S | no | blocked — needs owner |
| BK-18 | RV6 migrate dev reset trap | `prisma/migrations/20260925190000_commission_payout/` | — | G | S | no | owner-reviewed only |
| BK-19 | RV317 tracking screen loses "awaiting collection" rows | `prisma/migrations/20261029000000_tracking_returns_view_key/` | — | G | S | no | blocked — needs owner |
| BK-20 | RV388 courier poll after #108 | `prisma/migrations/20261030200000_courier_polled_at/migration.sql` | — | G | S | no | blocked — needs owner |
| BK-21 | Old statements lack stored phone/governorate/address | `prisma/migrations/20261108150000_statement_line_receiver/` | — | G | S | no | owner-reviewed only |
| BK-22 | No test guards migration and rollback file | `prisma/migrations/20261109200000_settlement_match_applied/` | — | G | S | no | owner-reviewed only |
| BK-23 | No general guard for additive migrations | `prisma/migrations/20261109200000_settlement_match_applied/migration.sql` | — | G | S | no | owner-reviewed only |
| BK-24 | rollback.sql lacks RAISE check and ordering note | `prisma/migrations/20261109200000_settlement_match_applied/rollback.sql` | — | G | S | no | owner-reviewed only |
| BK-25 | Partners migration untested | `prisma/migrations/20261113120000_partners_and_draws/migration.sql` | — | G | S | no | blocked — needs owner |
| BK-26 | RV2645 old partner_withdrawals read-only | `prisma/migrations/20261122120000_partner_withdrawals/migration.sql` | — | GM | S | no | owner-reviewed only |
| BK-27 | RV114 image credits page (+1 more) | `public/brand/CREDITS.md` | — | — | M | no | proposed |
| BK-28 | Service worker: two tabs with different dpl wipe each other's cache (+1 more) | `public/sw.js` | — | — | S | no | proposed |
| BK-29 | RV730 LogesTechs list keyed by platform | `reference/couriers/basha-villages.json` | — | — | S | no | proposed |
| BK-30 | RV170 legacy company-manager fallback | `scripts/audit-permissions.ts` | — | — | S | permission files (F0 lock) | proposed |
| BK-31 | Rollback script is global (+1 more) | `scripts/backfills/20261112-legacy-closeout.rollback.sql` | — | G | S | no | owner-reviewed only |
| BK-32 | RV2458 non-canonical phone dupes | `scripts/canonical-phones.ts` | — | C | S | no | blocked — needs owner |
| BK-33 | RV112 14 permission keys with no role | `scripts/cleanup-inventory.json` | — | G | S | no | blocked — needs owner |
| BK-34 | RV339 analytics.view retirement remnants | `scripts/generate-permission-backfill.ts` | — | — | S | permission files (F0 lock) | proposed |
| BK-35 | RV14 golden-path login | `scripts/golden-path.ts` | — | — | S | no | blocked — needs owner |
| BK-36 | RV596 import-courier-cities overwrites stored ids (+1 more) | `scripts/import-courier-cities.ts` | — | — | S | no | blocked — needs owner |
| BK-37 | RV352 owner post-deploy permission cleanup (+3 more) | `scripts/permission-predeploy-report.sql` | — | — | M | no | proposed |
| BK-38 | RV21 scanner misses unstaged files | `scripts/scan-secrets.mjs` | — | — | S | no | blocked — needs owner |
| BK-39 | RV350 job worker follow-ups (+1 more) | `scripts/worker.ts` | — | — | M | no | blocked — needs owner |
| BK-40 | RV42 font weights 800/900 | `src/app/(system)/fonts.ts` | — | — | S | no | proposed |
| BK-41 | (system)/layout and page-guard query session twice | `src/app/(system)/layout.tsx` | — | — | S | no | proposed |
| BK-42 | RV179 job_runs never purged | `src/app/api/admin/jobs/` | — | — | S | no | blocked — needs owner |
| BK-43 | RV313 settlement/decision gaps | `src/app/api/analytics/route.ts` | — | M | M | no | owner-reviewed only |
| BK-44 | RV169 pixel cards / apps installs permission | `src/app/api/apps/installs/` | — | — | S | no | blocked — needs owner |
| BK-45 | Four doors return bare 401 without code | `src/app/api/auth/passkey/register/route.ts` | — | — | S | no | proposed |
| BK-46 | RV120 self-registered users have no theme | `src/app/api/auth/register/route.ts` | — | — | S | no | blocked — needs owner |
| BK-47 | App-side "disconnect" doesn't tell server (+1 more) | `src/app/api/call-helper/device/route.ts` | — | — | S | no | proposed |
| BK-48 | RV91 category read permissions | `src/app/api/categories/` | — | — | S | no | blocked — needs owner |
| BK-49 | callback-take door has no rate counter (+1 more) | `src/app/api/confirmation/callback-take/route.ts` | — | — | S | no | proposed |
| BK-50 | No supervisor view of "call now" per agent | `src/app/api/confirmation/desks/route.ts` | — | — | S | no | proposed |
| BK-51 | RV2479 wrong sent EOD report cannot be corrected from UI | `src/app/api/confirmation/eod-report/route.ts` | — | — | S | no | blocked — needs owner |
| BK-52 | RV312 shipment closure gaps | `src/app/api/confirmation/issues/[id]/route.ts` | — | — | M | no | blocked — needs owner |
| BK-53 | RV586 issue entry race (+1 more) | `src/app/api/confirmation/issues/route.ts` | — | C | M | no | owner-reviewed only |
| BK-54 | RV2488 leads stored but no screen (E2 partly built?) | `src/app/api/confirmation/leads/route.ts` | — | — | S | no | blocked — needs owner |
| BK-55 | PII-link test misses main page take (+3 more) | `src/app/api/confirmation/mine/route.ts` | — | — | M | no | proposed |
| BK-56 | RV566 postponed queue handoff untouched (+2 more) | `src/app/api/confirmation/postponed/route.ts` | — | — | M | no | proposed |
| BK-57 | autoReleased in queue response always 0 (+4 more) | `src/app/api/confirmation/queue/route.ts` | — | — | M | no | proposed |
| BK-58 | RV2752 stopped rule cannot be renamed | `src/app/api/confirmation/rules/[id]/route.ts` | — | — | S | no | blocked — needs owner |
| BK-59 | whatsapp-template door doesn't check order still in confirmation (+1 more) | `src/app/api/confirmation/whatsapp-template/route.ts` | — | — | S | no | proposed |
| BK-60 | RV891 winback without fixed cost copies cancelled cost (+1 more) | `src/app/api/confirmation/winback/route.ts` | — | M | S | no | blocked — needs owner |
| BK-61 | RV466 snapshot.stock visible to all readers | `src/app/api/control/change-requests/` | — | C | S | no | blocked — needs owner |
| BK-62 | RV430 approved unexecuted cancel request cannot be withdrawn (+9 more) | `src/app/api/control/change-requests/[id]/route.ts` | — | O | L | no | owner-reviewed only |
| BK-63 | RV418 create-then-APPROVED two writes (+3 more) | `src/app/api/control/change-requests/route.ts` | — | MO | M | no | owner-reviewed only |
| BK-64 | RV303 discount alerts count original and replacement | `src/app/api/control/discount-alerts/route.ts` | — | M | S | no | owner-reviewed only |
| BK-65 | RV663 customers book on own-created scope asks moderatorId only | `src/app/api/customers/[id]/history/route.ts` | — | C | S | no | owner-reviewed only |
| BK-66 | RV720 courier credentials card hides empty origin address | `src/app/api/delivery-providers/[id]/credentials/route.ts` | — | — | S | no | proposed |
| BK-67 | RV721 "test connection" passes account without origin address | `src/app/api/delivery-providers/[id]/credentials/test/route.ts`, `src/app/api/delivery-providers/[id]/credentials/test/route.test.ts` | — | — | S | no | proposed |
| BK-68 | RV349 two doors still on settings.view | `src/app/api/delivery-providers/[id]/route.ts` | — | — | S | no | blocked — needs owner |
| BK-69 | RV803 custody screen shows approved-not-closed orders awaiting amount | `src/app/api/finance/agents/` | — | M | S | no | owner-reviewed only |
| BK-70 | RV2648 rate older than 3 days still fills; stale flag not frozen (+1 more) | `src/app/api/finance/exchange-rates/` | — | M | S | no | blocked — needs owner |
| BK-71 | RV2650 backfill transaction 5s timeout | `src/app/api/finance/partners/draws/backfill/route.ts` | — | M | S | no | owner-reviewed only |
| BK-72 | Partner draw has no date (+4 more) | `src/app/api/finance/partners/draws/route.ts` | — | M | L | no | owner-reviewed only |
| BK-73 | RV2646 fixed amounts have no edit screen (+1 more) | `src/app/api/finance/partners/withdrawals/route.ts` | — | M | M | no | blocked — needs owner |
| BK-74 | RV332 wallet checks company-only not store (+3 more) | `src/app/api/finance/route.ts` | — | M | L | no | owner-reviewed only |
| BK-75 | Four duplicated strict test worlds | `src/app/api/finance/statements/` | — | — | S | no | proposed |
| BK-76 | Test worlds single-threaded; no real-Postgres race test (+2 more) | `src/app/api/finance/statements/[id]/close/route.ts` | — | M | L | no | owner-reviewed only |
| BK-77 | Bulk decision overrides exchange line | `src/app/api/finance/statements/[id]/decisions/route.ts`, `src/app/api/finance/statements/[id]/decisions/route.test.ts` | — | M | S | no | owner-reviewed only |
| BK-78 | RV283 match status written unconditionally | `src/app/api/finance/statements/[id]/match/route.ts` | — | M | S | no | owner-reviewed only |
| BK-79 | Governance: exchange answer removes differences | `src/app/api/finance/statements/[id]/matches/[matchId]/resolve/route.ts` | — | M | S | no | blocked — needs owner |
| BK-80 | RV584 statement approval timeout risk (+6 more) | `src/app/api/finance/statements/[id]/route.ts` | — | M | L | no | owner-reviewed only |
| BK-81 | "Settle clean (N)" counts lines, stays on after another door settled (+2 more) | `src/app/api/finance/statements/[id]/settle-clean/route.ts` | — | M | M | no | owner-reviewed only |
| BK-82 | "Remaining N clean" counts lines not orders (+3 more) | `src/app/api/finance/statements/route.ts` | — | G | M | no | owner-reviewed only |
| BK-83 | Three different net-profit figures | `src/app/api/finance/summary/route.ts` | — | M | M | no | blocked — needs owner |
| BK-84 | Reverse transfer deadlock error handling | `src/app/api/finance/transfers/[id]/route.ts` | — | M | S | no | owner-reviewed only |
| BK-85 | Wallet decimals from Country not currency | `src/app/api/finance/transfers/route.ts` | — | M | S | no | owner-reviewed only |
| BK-86 | Wallet movements show partner name to cashbox viewers | `src/app/api/finance/wallets/[id]/movements/route.ts`, `src/app/api/finance/wallets/[id]/movements/route.test.ts` | — | — | S | no | blocked — needs owner |
| BK-87 | RV2656 wallet create accepts countryId != store country (+1 more) | `src/app/api/finance/wallets/route.ts` | — | M | M | no | owner-reviewed only |
| BK-88 | RV184 useRegions called 3x | `src/app/api/geo/regions/` | — | — | S | no | proposed |
| BK-89 | RV2614 geo warehouses hide stopped country, no composite FK | `src/app/api/geo/warehouses/route.ts` | — | G | S | no | owner-reviewed only |
| BK-90 | RV377 misc PR-10 | `src/app/api/growth/attribution/` | — | — | S | no | blocked — needs owner |
| BK-91 | RV376 inventory health + profit numbers permissions | `src/app/api/inventory/` | — | M | S | no | blocked — needs owner |
| BK-92 | RV2593 blind receive of transfer is partial (+3 more) | `src/app/api/inventory/route.ts` | — | — | M | no | blocked — needs owner |
| BK-93 | RV181 duplicate /api/me/work and notifications polling (+3 more) | `src/app/api/me/work/route.ts` | — | — | M | no | proposed |
| BK-94 | RV360 moderators sales behind users.view | `src/app/api/moderators/route.ts` | — | — | S | no | blocked — needs owner |
| BK-95 | RV206 extending expired offer re-lists over cap (+2 more) | `src/app/api/offers/[id]/route.ts`, `src/app/api/offers/[id]/route.test.ts` | — | M | M | no | owner-reviewed only |
| BK-96 | RV216 offer ceiling checks outside write tx | `src/app/api/offers/route.ts`, `src/app/api/offers/route.test.ts` | — | M | S | no | owner-reviewed only |
| BK-97 | RV724 printed waybill address rule (+1 more) | `src/app/api/ops/labels/print/route.ts` | — | — | M | no | proposed |
| BK-98 | RV311 narrow shipping races | `src/app/api/ops/labels/printed/route.ts` | — | — | S | no | proposed |
| BK-99 | RV309 no office button to complete write-off receipt (+2 more) | `src/app/api/ops/returns/route.ts` | — | M | L | no | owner-reviewed only |
| BK-100 | RV32 ops/shipments product filter (+2 more) | `src/app/api/ops/shipments/` | — | O | S | no | owner-reviewed only |
| BK-101 | Hold-shipping dialog text vs actual (barcode/waybill cleared) | `src/app/api/ops/shipments/hold/route.ts` | — | — | S | no | proposed |
| BK-102 | RV210 dinar loses a fils (+4 more) | `src/app/api/ops/shipments/route.ts` | — | CGMO | L | no | owner-reviewed only |
| BK-103 | RV741 stand-down clears claimedById/currentOwnerId | `src/app/api/ops/shipments/stand-down/route.ts` | — | — | S | no | blocked — needs owner |
| BK-104 | Company source of COURIER_SAID/ack writers unguarded | `src/app/api/ops/tracking/acknowledge/route.ts` | — | — | S | no | proposed |
| BK-105 | No view of orders closed by legacy-closeout | `src/app/api/ops/tracking/close-legacy/route.ts` | — | — | S | no | blocked — needs owner |
| BK-106 | RV281 collect from two couriers' statements in one click (+4 more) | `src/app/api/ops/tracking/collect/route.ts` | — | M | M | no | owner-reviewed only |
| BK-107 | Single deliver door ignores pending requests | `src/app/api/ops/tracking/deliver/route.ts` | — | — | S | no | blocked — needs owner |
| BK-108 | Tracking door re-reads cancel/edit/ack for page of 25 | `src/app/api/ops/tracking/route.ts` | — | — | S | no | proposed |
| BK-109 | ops.undo_delivery is store-wide | `src/app/api/ops/tracking/undo-delivery/route.ts` | — | — | S | permission files (F0 lock) | blocked — needs owner |
| BK-110 | "Nothing returned" count removes nothing from shelf, write-off refuses receipted order | `src/app/api/ops/tracking/write-off/route.ts` | — | M | S | no | blocked — needs owner |
| BK-111 | RV588 claim door and call-logs have no caller (+1 more) | `src/app/api/orders/[id]/call-logs/route.ts` | — | — | S | no | proposed |
| BK-112 | RV411 phase-5 raise requirements (+3 more) | `src/app/api/orders/[id]/change-requests/` | — | MO | M | no | owner-reviewed only |
| BK-113 | RV633 preview door untested for holder window | `src/app/api/orders/[id]/change-requests/preview/route.ts`, `src/app/api/orders/[id]/change-requests/preview/route.test.ts` | — | — | S | no | proposed |
| BK-114 | RV587 claim by number takes confirmed orders (+2 more) | `src/app/api/orders/[id]/claim/route.ts` | — | — | S | no | proposed |
| BK-115 | RV415 my-orders cancel behaviour (+5 more) | `src/app/api/orders/[id]/confirmation/route.ts` | — | C | M | no | owner-reviewed only |
| BK-116 | RV202 contact-attempts English refusal (+2 more) | `src/app/api/orders/[id]/contact-attempts/route.ts` | — | — | S | no | proposed |
| BK-117 | RV330 PATCH orders/[id]/finance ledger-only | `src/app/api/orders/[id]/finance/route.ts` | — | M | S | no | owner-reviewed only |
| BK-118 | RV305 reorder door has no order check (+1 more) | `src/app/api/orders/[id]/reorder/route.ts` | — | MO | M | no | owner-reviewed only |
| BK-119 | RV193 confirmed-order quantity price display (+28 more) | `src/app/api/orders/[id]/route.ts` | — | MO | L | permission files (F0 lock) | owner-reviewed only |
| BK-120 | RV323 shipping assign write not atomic (+5 more) | `src/app/api/orders/[id]/shipping/route.ts` | — | O | L | no | owner-reviewed only |
| BK-121 | RV955 supervisor transfer door ignores cap (+1 more) | `src/app/api/orders/[id]/transfer/route.ts` | — | — | S | no | proposed |
| BK-122 | RV150 order creation can name any moderator (+9 more) | `src/app/api/orders/ai-intake/route.ts` | — | MO | L | no | owner-reviewed only |
| BK-123 | RV183 per-request user/permission re-read | `src/app/api/orders/eta/` | — | — | S | no | proposed |
| BK-124 | RV783 holders count is all claimedById | `src/app/api/orders/holders/` | — | — | S | no | proposed |
| BK-125 | RV25 order-creation rate cap | `src/app/api/orders/import/` | — | O | S | no | blocked — needs owner |
| BK-126 | RV188 offer discount not applied in new order (+9 more) | `src/app/api/orders/route.ts` | — | MO | L | no | owner-reviewed only |
| BK-127 | RV186 missing indexes | `src/app/api/orders/sources/` | — | G | S | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | blocked — needs owner |
| BK-128 | /api/orders/sources unscoped counts | `src/app/api/orders/sources/route.ts` | — | — | S | no | proposed |
| BK-129 | RV375 production batch cost visible to production.view | `src/app/api/production/` | — | — | S | no | blocked — needs owner |
| BK-130 | RV369 product page totals on last 20 batches | `src/app/api/products/[id]/route.ts` | — | — | S | no | proposed |
| BK-131 | RV370 categories/campaigns follow-ups | `src/app/api/products/categorise/` | — | — | S | no | proposed |
| BK-132 | RV189 inactive offers shown in new order | `src/app/api/products/route.ts` | — | O | S | no | owner-reviewed only |
| BK-133 | RV2658 CSV export writes legacy status column | `src/app/api/reports/export/route.ts` | — | M | S | no | owner-reviewed only |
| BK-134 | RV171 roles screen/staff page do not refresh | `src/app/api/roles/[id]/route.ts` | — | — | S | no | proposed |
| BK-135 | RV338 roles screen small items (+1 more) | `src/app/api/roles/[id]/theme/route.ts` | — | G | M | no | owner-reviewed only |
| BK-136 | RV359 settings/channels narrowing | `src/app/api/settings/channels/route.ts` | — | — | S | no | blocked — needs owner |
| BK-137 | RV597 delivery-fees accepts any courierCityId | `src/app/api/settings/delivery-fees/route.ts` | — | — | S | no | proposed |
| BK-138 | RV298 approved POSTPONE for printed waybill (+8 more) | `src/app/api/shipping-batches/[id]/route.ts` | — | — | L | no | proposed |
| BK-139 | RV165 barcode paste notes (+2 more) | `src/app/api/shipping-batches/[id]/tracking/route.ts` | — | G | M | no | owner-reviewed only |
| BK-140 | RV277 telegram correct overwrites message text (+1 more) | `src/app/api/telegram/messages/[id]/correct/route.ts` | — | — | S | no | proposed |
| BK-141 | RV871 telegram/sources readable by telegram.view (+1 more) | `src/app/api/telegram/sources/route.ts` | — | — | S | no | proposed |
| BK-142 | RV873 telegram/status calls getMe/getWebhookInfo on each open | `src/app/api/telegram/status/route.ts` | — | — | S | no | proposed |
| BK-143 | Merge preview/execute sequential up to 500 messages (+1 more) | `src/app/api/telegram/upsell-merge/route.ts` | — | — | M | no | proposed |
| BK-144 | Alias management uses telegram.manage | `src/app/api/telegram/upsell-products/[id]/route.ts` | — | — | S | no | blocked — needs owner |
| BK-145 | RV551 assigned-orders counter includes reserved | `src/app/api/users/[id]/profile/route.ts` | — | — | S | no | proposed |
| BK-146 | RV2476 company role named TEAM_LEADER shadows template | `src/app/api/users/[id]/route.ts` | — | — | S | no | blocked — needs owner |
| BK-147 | grades traceSql counts auto-release/take rows as activity (+1 more) | `src/app/api/users/grades/route.ts`, `src/app/api/users/grades/route.test.ts` | — | — | S | no | proposed |
| BK-148 | RV119 Layl theme column for new staff | `src/app/api/users/route.ts` | — | — | S | no | blocked — needs owner |
| BK-149 | RV373 narrow v1/orders/{id} and /notes to own system orders | `src/app/api/v1/orders/` | — | — | S | no | blocked — needs owner |
| BK-150 | RV212 v1 products publishes base-price piece (+1 more) | `src/app/api/v1/products/route.ts` | — | M | S | no | owner-reviewed only |
| BK-151 | RV2489 leads webhook rate limit by IP shared without TRUST_PROXY | `src/app/api/webhooks/pages/leads/route.ts` | — | — | S | no | blocked — needs owner |
| BK-152 | RV874 whatsapp.manage not reviewed like T-09 | `src/app/api/whatsapp/` | — | — | S | no | blocked — needs owner |
| BK-153 | RV759 clearing custom size shows 0 | `src/components/labels/LabelSize.tsx`, `src/components/labels/LabelSize.test.tsx` | — | — | S | no | proposed |
| BK-154 | RV608 attempt logged before confirm refused as twin (+1 more) | `src/components/orders/ConfirmationActions.tsx` | — | — | S | no | proposed |
| BK-155 | telFallback button writes no call marker (+1 more) | `src/components/orders/ContactButtons.tsx` | — | — | S | no | proposed |
| BK-156 | RV131 dead locale === 'ar' branches (+2 more) | `src/components/orders/CreateOrderModal.tsx` | — | MO | M | no | owner-reviewed only |
| BK-157 | CustomerCard/OrderLinesCard don't know order is on open batch | `src/components/orders/CustomerCard.tsx` | — | — | S | no | proposed |
| BK-158 | Flaky test: told.at(-1) without waitFor | `src/components/orders/LinesRequestReview.tsx`, `src/components/orders/LinesRequestReview.test.tsx` | — | — | S | no | proposed |
| BK-159 | RV241 waybill piece count from Order.freeQuantity (+2 more) | `src/components/orders/OrderDetailModal.tsx` | — | MO | M | no | owner-reviewed only |
| BK-160 | RV442 "goods after discount" shows goods only (+4 more) | `src/components/orders/OrderLinesCard.tsx` | — | M | M | no | owner-reviewed only |
| BK-161 | Order ref link goes to "not found" for colleague's order | `src/components/orders/OrderRef.tsx`, `src/components/orders/OrderRef.test.tsx` | — | — | S | no | proposed |
| BK-162 | RV192 clearing quantity resets to 1 (+1 more) | `src/components/orders/ProductLinesEditor.tsx` | — | O | M | no | owner-reviewed only |
| BK-163 | RV2474 no ledger-vs-estimate comparison | `src/components/performance/CommissionPreview.tsx` | — | M | S | no | blocked — needs owner |
| BK-164 | RV342 small AI items | `src/components/screens/AiSettingsScreen.tsx` | — | — | S | no | proposed |
| BK-165 | RV2573 AppStore text 'RiCloseLine-Zaki-Signature' | `src/components/screens/AppStoreScreen.tsx` | — | — | S | no | proposed |
| BK-166 | RV99 AssistantScreen card gradient (+1 more) | `src/components/screens/AssistantScreen.tsx` | — | — | S | no | proposed |
| BK-167 | RV130 hand-built modals in CampaignsScreen | `src/components/screens/CampaignsScreen.tsx` | — | — | S | no | proposed |
| BK-168 | RV203 report-issue button ungated (+11 more) | `src/components/screens/ConfirmationMineScreen.tsx` | — | C | L | no | owner-reviewed only |
| BK-169 | RV380 mobile orders screens (+1 more) | `src/components/screens/ConfirmationPostponedScreen.tsx` | — | — | S | no | proposed |
| BK-170 | RV389 mobile leftovers needing look decision (+2 more) | `src/components/screens/ConfirmationQueueScreen.tsx` | — | — | M | no | proposed |
| BK-171 | RV127 dashboard status cards as links (+1 more) | `src/components/screens/DashboardScreen.tsx` | — | — | M | no | proposed |
| BK-172 | Expense form UTC date and 0.01 step (+2 more) | `src/components/screens/FinanceProfitScreen.tsx` | — | M | L | no | owner-reviewed only |
| BK-173 | RV78 geo settings name column on mobile | `src/components/screens/GeoSettingsScreen.tsx` | — | — | S | no | proposed |
| BK-174 | "On shelf" includes units with couriers not yet delivered (+1 more) | `src/components/screens/InventoryBalancesScreen.tsx` | — | — | S | no | proposed |
| BK-175 | RV97 create buttons not gated | `src/components/screens/ManufacturingScreen.tsx` | — | — | S | no | proposed |
| BK-176 | RV135 LossPanel rows not linked (+1 more) | `src/components/screens/OrdersScreen.tsx` | — | C | M | no | owner-reviewed only |
| BK-177 | RV494 RejectDialog without hasAttempt in Preparation/ShipmentsNew | `src/components/screens/PreparationScreen.tsx` | — | — | S | no | proposed |
| BK-178 | RV515 returns barcode not drawn | `src/components/screens/ReturnsScreen.tsx`, `src/components/screens/ReturnsScreen.test.tsx` | — | — | S | no | proposed |
| BK-179 | RV33 tracking number search on pre-ship list (+6 more) | `src/components/screens/ShipmentsNewScreen.tsx` | — | — | L | no | proposed |
| BK-180 | RV647 delivered batch hides parcels (+2 more) | `src/components/screens/ShippingBatchesScreen.tsx` | — | C | M | no | owner-reviewed only |
| BK-181 | Aliases dialog loading/failure states (+3 more) | `src/components/screens/TelegramAliasesDialog.tsx` | — | — | M | no | proposed |
| BK-182 | Order-number guard hidden behind siteNumberOf | `src/components/screens/TelegramUpsellMergeDialog.tsx` | — | — | S | no | proposed |
| BK-183 | "Received partial" button only for two statuses (+2 more) | `src/components/screens/TrackingScreen.tsx` | — | M | S | no | owner-reviewed only |
| BK-184 | RV182 WhatsApp inbox 5s polling (+2 more) | `src/components/screens/WhatsAppInboxScreen.tsx` | — | — | M | no | proposed |
| BK-185 | RV2486 'agreed' call result does not open offer | `src/components/screens/WinbackDaily.tsx` | — | O | S | no | blocked — needs owner |
| BK-186 | RV361 finance screen buttons ungated (+1 more) | `src/components/screens/finance/` | — | M | M | no | owner-reviewed only |
| BK-187 | RV282 suspended wallets in collect dialogs (+2 more) | `src/components/screens/finance/CollectionScreen.tsx` | — | M | S | no | owner-reviewed only |
| BK-188 | No direct link from line to tracking screen | `src/components/screens/finance/DifferenceActions.tsx` | — | — | S | no | proposed |
| BK-189 | RV387 manual-matching delivered button for failed delivery (+1 more) | `src/components/screens/finance/ManualMatching.tsx` | — | M | S | no | owner-reviewed only |
| BK-190 | RV804 close-matching button only in Collection screen (+7 more) | `src/components/screens/finance/MatchingScreen.tsx` | — | M | L | no | owner-reviewed only |
| BK-191 | RV2516 Earnings screen partners section/windows + stale comment | `src/components/screens/finance/PartnersSection.tsx` | — | M | S | no | blocked — needs owner |
| BK-192 | Two "New movement" buttons same name (+1 more) | `src/components/screens/finance/WalletsScreen.tsx` | — | M | M | route map (Z1 lock) | blocked — needs owner |
| BK-193 | Currency from order not statement | `src/components/screens/tracking/DifferenceDialog.tsx` | — | M | S | no | owner-reviewed only |
| BK-194 | RV379 mobile finance outside ownership | `src/components/shell/` | — | — | S | no | blocked — needs owner |
| BK-195 | RV512 command palette copy shortcut | `src/components/shell/CommandPalette.tsx`, `src/components/shell/CommandPalette.test.tsx` | — | — | S | no | proposed |
| BK-196 | RV126 first-run tour modal layering | `src/components/shell/FirstRunTour.tsx` | — | — | S | no | proposed |
| BK-197 | RV121 duplicated "Next: X" link | `src/components/shell/HubTabs.tsx` | — | — | S | no | proposed |
| BK-198 | "Infinite white" on matching screen unverified | `src/components/shell/Shell.tsx` | — | — | S | no | blocked — needs owner |
| BK-199 | RV381 mobile orders behaviour changes (+1 more) | `src/components/ui/` | — | — | M | no | proposed |
| BK-200 | Two Arabic count-noun conventions for orders | `src/components/ui/BulkDoneMoment.tsx` | — | — | S | no | proposed |
| BK-201 | RV73 CardContent p-0 ignored x21 | `src/components/ui/Card.tsx` | — | — | S | no | blocked — needs owner |
| BK-202 | RV2515 'today' = browser day vs server UTC/store tz | `src/components/ui/DateRange.tsx`, `src/components/ui/DateRange.test.tsx` | — | — | S | no | blocked — needs owner |
| BK-203 | RV382 ListToolbar mobile | `src/components/ui/ListToolbar.tsx` | — | — | S | no | proposed |
| BK-204 | RV354 mobile bottom sheet + SecondFactor field | `src/components/ui/Modal.tsx`, `src/components/ui/Modal.test.tsx` | — | — | S | no | proposed |
| BK-205 | RV501 Money size="figure" unused | `src/components/ui/Money.tsx` | — | — | S | no | blocked — needs owner |
| BK-206 | Button stays active while paced; failure toast has no timeout | `src/components/ui/Toast.tsx`, `src/components/ui/Toast.test.tsx` | — | — | S | no | proposed |
| BK-207 | 2101 | `src/context/` | — | — | S | no | proposed |
| BK-208 | RV520 refreshUser empties user on any non-OK (+3 more) | `src/context/AppContext.tsx` | — | — | M | no | proposed |
| BK-209 | RV390 usePagedList adoption | `src/hooks/usePagedList.ts` | — | — | M | no | blocked — needs owner |
| BK-210 | RV534 useRegions per card | `src/hooks/useRegions.ts` | — | — | S | no | proposed |
| BK-211 | RV2473 calc quality gate differs from DELIVERY_RATE | `src/lib/agent-commission-calc.ts` | — | M | S | no | blocked — needs owner |
| BK-212 | RV2470 scorecard delivery rate != DELIVERY_RATE rule | `src/lib/agent-scorecard.ts` | — | M | S | no | blocked — needs owner |
| BK-213 | RV367 export cleanup | `src/lib/ai-provider/` | — | — | S | no | proposed |
| BK-214 | RV392 AI cap remaining | `src/lib/ai-provider/call.ts` | — | — | S | no | blocked — needs owner |
| BK-215 | RV393 fallback daily summary English/dollar | `src/lib/ai.ts` | — | — | S | no | blocked — needs owner |
| BK-216 | RV582 AI readers treat cost 0 as not stated (+2 more) | `src/lib/analytics-answer.ts` | — | M | S | no | owner-reviewed only |
| BK-217 | RV180 dashboard recomputes all history (+6 more) | `src/lib/analytics.ts` | — | MO | L | no | owner-reviewed only |
| BK-218 | apiError maps only AuthBackendDown to 503 | `src/lib/api-error.ts`, `src/lib/api-error.test.ts` | — | — | S | no | blocked — needs owner |
| BK-219 | RV55 order.created for /api/v1 orders (+2 more) | `src/lib/apps/events.ts`, `src/lib/apps/events.test.ts` | — | O | M | no | owner-reviewed only |
| BK-220 | isReleaseSheDidNotPress is a denylist | `src/lib/attendance.ts`, `src/lib/attendance.test.ts` | — | — | S | no | proposed |
| BK-221 | Audit action shows as "record store" in audit view (+1 more) | `src/lib/audit-view.ts` | — | — | S | no | proposed |
| BK-222 | Unused ROLE_PERMISSIONS import warning (+1 more) | `src/lib/auth.ts` | — | — | S | no | proposed |
| BK-223 | Hour numbers literal in messages | `src/lib/auto-release.ts` | — | — | S | no | proposed |
| BK-224 | RV961 paste ignores courier_send_started_at (+3 more) | `src/lib/batch-barcodes.ts` | — | — | L | no | proposed |
| BK-225 | RV15 boot check for swapped encryption key | `src/lib/boot-alarms.ts`, `src/lib/boot-alarms.test.ts` | — | — | S | no | blocked — needs owner |
| BK-226 | readingLine prints "rang 0s" | `src/lib/call-outcome.ts`, `src/lib/call-outcome.test.ts` | — | — | S | no | proposed |
| BK-227 | Call-proof switch flip behaviour (+1 more) | `src/lib/call-proof-switch.ts` | — | — | S | no | blocked — needs owner |
| BK-228 | RV468 raise->apply cycle tested on pure preview | `src/lib/change-request-raise-lines.ts`, `src/lib/change-request-raise-lines.test.ts` | — | — | S | no | proposed |
| BK-229 | RV516 nine raw navigator.clipboard.writeText | `src/lib/clipboard.ts`, `src/lib/clipboard.test.ts` | — | — | S | no | proposed |
| BK-230 | RV302 SOURCED_COUNT and DELIVERY_RATE double count (+2 more) | `src/lib/commission-metrics.ts`, `src/lib/commission-metrics.test.ts` | — | M | M | no | owner-reviewed only |
| BK-231 | NOT_PAYABLE sentence wrong for legacy-closed orders | `src/lib/commission-payout.ts`, `src/lib/commission-payout.test.ts` | — | M | S | no | owner-reviewed only |
| BK-232 | RV695 commission sale basis lacks deliveryFee at create (+6 more) | `src/lib/commission.ts`, `src/lib/commission.test.ts` | — | GM | L | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | owner-reviewed only |
| BK-233 | Rounds key cached 10s per process | `src/lib/company-settings.ts`, `src/lib/company-settings.test.ts` | — | — | S | no | proposed |
| BK-234 | RV245 postponedUntil written without contact-first (+49 more) | `src/lib/confirmation-queue.ts`, `src/lib/confirmation-queue.test.ts` | BK-15 | O | L | no | owner-reviewed only |
| BK-235 | RV605 twin window 72h computed from click/createdAt (+6 more) | `src/lib/confirmed-twin.ts`, `src/lib/confirmed-twin.test.ts` | — | — | M | no | proposed |
| BK-236 | RV642 outForDeliveryAt rule inconsistent (+3 more) | `src/lib/couriers/apply-event.ts`, `src/lib/couriers/apply-event.test.ts` | — | M | M | no | owner-reviewed only |
| BK-237 | Old courier word persists after courier transfer (+1 more) | `src/lib/couriers/courier-said-read.ts`, `src/lib/couriers/courier-said-read.test.ts` | — | M | M | no | owner-reviewed only |
| BK-238 | RV391 stale line references after moves (+3 more) | `src/lib/couriers/dispatch.ts`, `src/lib/couriers/dispatch.test.ts` | — | — | M | no | proposed |
| BK-239 | RV143 LogesTechs transition order (+1 more) | `src/lib/couriers/logestechs.ts`, `src/lib/couriers/logestechs.test.ts` | — | — | M | no | blocked — needs owner |
| BK-240 | RV601 real city id of another governorate wins silently | `src/lib/couriers/places.ts`, `src/lib/couriers/places.test.ts` | — | — | S | no | blocked — needs owner |
| BK-241 | Misspelled/variant partial phrases read as unknown (+1 more) | `src/lib/couriers/words.ts`, `src/lib/couriers/words.test.ts` | — | M | M | no | owner-reviewed only |
| BK-242 | RV276 short phone merges different customers | `src/lib/customer-identity.ts`, `src/lib/customer-identity.test.ts` | — | CO | S | no | owner-reviewed only |
| BK-243 | RV152 previous-order lines from all stores | `src/lib/customer-risk.ts`, `src/lib/customer-risk.test.ts` | — | — | S | no | blocked — needs owner |
| BK-244 | RV2528 daily-series may lack index on confirmedAt/deliveredAt | `src/lib/daily-series.ts`, `src/lib/daily-series.test.ts` | — | G | S | no | blocked — needs owner |
| BK-245 | RV320 collection shortfall policy | `src/lib/delivery-attempts.ts`, `src/lib/delivery-attempts.test.ts` | — | M | M | no | blocked — needs owner |
| BK-246 | delivery-undo reverseForOrder only when found | `src/lib/delivery-undo.ts`, `src/lib/delivery-undo.test.ts` | — | M | S | no | owner-reviewed only |
| BK-247 | SETTLED writers now four | `src/lib/finance-workflow.ts` | — | M | S | no | owner-reviewed only |
| BK-248 | Geo cookie 30d vs 365d session | `src/lib/geo-context.ts`, `src/lib/geo-context.test.ts` | — | — | S | no | blocked — needs owner |
| BK-249 | RV2492 leads table no FK, blocks store delete, no retention policy | `src/lib/geo-removal.ts`, `src/lib/geo-removal.test.ts` | — | G | S | no | blocked — needs owner |
| BK-250 | Settings still accept calendars with no working time (remainder) | `src/lib/geo-schemas.ts` | — | — | S | no | proposed |
| BK-251 | RV581 costing guard bypass | `src/lib/guard-source.ts` | — | — | S | no | proposed |
| BK-252 | RV761 hand-link locks row before company check (+2 more) | `src/lib/hand-link.ts`, `src/lib/hand-link.test.ts` | — | — | S | no | proposed |
| BK-253 | Held-flow thresholds uncalibrated | `src/lib/held-flow.ts`, `src/lib/held-flow.test.ts` | — | — | S | no | blocked — needs owner |
| BK-254 | Phone without + / 00 stored as separate customer (+2 more) | `src/lib/intake-filter.ts` | — | G | M | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | owner-reviewed only |
| BK-255 | RV2524 encryption keys/URLs stay in env | `src/lib/integration-settings.ts`, `src/lib/integration-settings.test.ts` | — | — | S | no | proposed |
| BK-256 | RV70 stale statements OPEN never occurs (+1 more) | `src/lib/intelligence.ts`, `src/lib/intelligence.test.ts` | — | — | S | no | proposed |
| BK-257 | RV2510 ad spend pulled twice/day, as_of up to 18h old | `src/lib/jobs/definitions/pull-ad-spend-night.ts` | — | — | S | no | blocked — needs owner |
| BK-258 | Release job runs in 5s default transaction | `src/lib/jobs/definitions/release-stale-claims.ts` | — | — | S | no | proposed |
| BK-259 | RETURN_REQUESTED parcels not polled (+1 more) | `src/lib/jobs/definitions/sync-courier-status.ts` | — | — | M | no | proposed |
| BK-260 | RV324 stale runner comment | `src/lib/jobs/runner.ts`, `src/lib/jobs/runner.test.ts` | — | — | S | no | proposed |
| BK-261 | RV500 KPI figure size follows char count not card width (+1 more) | `src/lib/kpi-figure.ts` | — | — | S | no | proposed |
| BK-262 | RV750 short waybill (40-42mm) squeezes receiver (+12 more) | `src/lib/label-sheet.ts`, `src/lib/label-sheet.test.ts` | — | M | L | no | owner-reviewed only |
| BK-263 | Statement-named orders cannot be hand-closed | `src/lib/legacy-closeout-picked.ts`, `src/lib/legacy-closeout-picked.test.ts` | — | M | S | no | blocked — needs owner |
| BK-264 | RV491 loss-analysis blames OUR_DATA (+1 more) | `src/lib/loss-analysis.ts`, `src/lib/loss-analysis.test.ts` | — | — | S | no | proposed |
| BK-265 | RV318 final-lock screen text promises dead end (+2 more) | `src/lib/manual-statement.ts`, `src/lib/manual-statement.test.ts` | — | M | M | no | owner-reviewed only |
| BK-266 | HAND_COLLECTED_NOTE inaccurate for closed orders | `src/lib/match-integrity.ts` | — | M | S | no | owner-reviewed only |
| BK-267 | RV122 supervisor todo sentence | `src/lib/mission-card.ts` | — | — | S | no | proposed |
| BK-268 | RV155 nav arrangement keyed by role name | `src/lib/nav-arrangement-store.ts` | — | — | S | no | proposed |
| BK-269 | Early press on PROMISE card | `src/lib/no-answer-cadence.ts`, `src/lib/no-answer-cadence.test.ts` | — | — | S | no | blocked — needs owner |
| BK-270 | No boundary test for >= in re-pull branch (+3 more) | `src/lib/no-answer-rounds.ts`, `src/lib/no-answer-rounds.test.ts` | — | — | M | no | proposed |
| BK-271 | "Taken on the line" column in no-answer panel (+1 more) | `src/lib/no-answer-watch.ts`, `src/lib/no-answer-watch.test.ts` | — | — | M | no | proposed |
| BK-272 | RV665 other order notifications lack orderId (+6 more) | `src/lib/notify.ts`, `src/lib/notify.test.ts` | — | — | M | no | proposed |
| BK-273 | RV217 ceiling with over-precise base price | `src/lib/offer-ceiling.ts`, `src/lib/offer-ceiling.test.ts` | — | M | S | no | owner-reviewed only |
| BK-274 | RV424 duplicate "line sold on this offer" test | `src/lib/offer-line-price.ts`, `src/lib/offer-line-price.test.ts` | — | M | S | no | owner-reviewed only |
| BK-275 | RV205 removing after-order flag re-lists capped offer (+4 more) | `src/lib/offers.ts`, `src/lib/offers.test.ts` | — | M | M | no | owner-reviewed only |
| BK-276 | RV400 edit preview vs reservation (+3 more) | `src/lib/order-edit-facts.ts` | — | CMO | L | no | owner-reviewed only |
| BK-277 | RV662 write doors accept moderatorId not createdById | `src/lib/order-entered-by.ts` | — | — | S | permission files (F0 lock) | proposed |
| BK-278 | RV467 identical lines give stuck LINES_STALE (+2 more) | `src/lib/order-line-apply.ts`, `src/lib/order-line-apply.test.ts` | — | M | M | no | owner-reviewed only |
| BK-279 | RV464 snapshot.stock/warnings/door unread (+1 more) | `src/lib/order-line-edit.ts`, `src/lib/order-line-edit.test.ts` | — | — | S | no | proposed |
| BK-280 | RV530 replacement/migrated orders skip region gate | `src/lib/order-migration.ts` | — | O | S | no | owner-reviewed only |
| BK-281 | RV128 "ملغي" spelling in order-outcome | `src/lib/order-outcome.ts`, `src/lib/order-outcome.test.ts` | — | — | S | no | blocked — needs owner |
| BK-282 | RV345 public order creation gaps (+1 more) | `src/lib/order-ref.ts`, `src/lib/order-ref.test.ts` | — | O | L | no | blocked — needs owner |
| BK-283 | "Day off" leave flag | `src/lib/order-reservation.ts`, `src/lib/order-reservation.test.ts` | — | — | S | no | blocked — needs owner |
| BK-284 | order timeline queries call_helper_readings by orderId with no index (+6 more) | `src/lib/order-timeline.ts`, `src/lib/order-timeline.test.ts` | — | G | M | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | owner-reviewed only |
| BK-285 | RV86 fourth product-scope copy | `src/lib/palette-intel.ts`, `src/lib/palette-intel.test.ts` | — | — | S | no | proposed |
| BK-286 | Confirm sentence "no amount written" too broad | `src/lib/parcel-tracking/bulk-deliver.ts` | — | M | S | no | owner-reviewed only |
| BK-287 | Approved-not-applied change request not a refusal reason in bulk (+3 more) | `src/lib/parcel-tracking/deliver-many.ts`, `src/lib/parcel-tracking/deliver-many.test.ts` | — | — | M | no | proposed |
| BK-288 | settlement_matches read load (+1 more) | `src/lib/parcel-tracking/difference.ts`, `src/lib/parcel-tracking/difference.test.ts` | — | G | M | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | blocked — needs owner |
| BK-289 | Courier-said read pulls all parcels (20000) with metadata (+7 more) | `src/lib/parcel-tracking/list.ts`, `src/lib/parcel-tracking/list.test.ts` | — | — | L | no | proposed |
| BK-290 | Guide lacks "re-run matching" after received-partial (+2 more) | `src/lib/partial-delivery.ts`, `src/lib/partial-delivery.test.ts` | — | M | M | no | owner-reviewed only |
| BK-291 | Stopped partner shows fully "broken on" | `src/lib/partner-statement-core.ts`, `src/lib/partner-statement-core.test.ts` | — | M | S | no | blocked — needs owner |
| BK-292 | Partner statement per-store (+2 more) | `src/lib/partner-statement.ts`, `src/lib/partner-statement.test.ts` | — | M | M | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | blocked — needs owner |
| BK-293 | ABSENT penalty never proposed for fully absent day | `src/lib/penalty-service.ts`, `src/lib/penalty-service.test.ts` | — | — | S | no | blocked — needs owner |
| BK-294 | Confirm sentence omits biggest effect (in-transit becomes delivered) (+1 more) | `src/lib/per-line-settlement-words.ts` | — | M | S | no | owner-reviewed only |
| BK-295 | RV450 waNumber with +code under 11 digits (+2 more) | `src/lib/phone-rules.ts` | — | C | S | no | owner-reviewed only |
| BK-296 | RV784 agent desk counts customer-data handed out | `src/lib/pii-access.ts`, `src/lib/pii-access.test.ts` | — | C | S | no | owner-reviewed only |
| BK-297 | BULK_VIEW_RECORDS=700 weakens mass-read alert elsewhere (+1 more) | `src/lib/pii-alert.ts` | — | C | S | no | owner-reviewed only |
| BK-298 | RV268 add-on token lifetime vs timeout (+1 more) | `src/lib/post-order-offer.ts` | — | M | S | no | owner-reviewed only |
| BK-299 | Due promises read nextFollowUpAt only | `src/lib/postponed-filters.ts`, `src/lib/postponed-filters.test.ts` | — | — | S | no | proposed |
| BK-300 | Edit explainer omits limits | `src/lib/prep-edit.ts`, `src/lib/prep-edit.test.ts` | — | — | S | no | proposed |
| BK-301 | RV92 category rules table tuned to 35 products | `src/lib/product-categories.ts`, `src/lib/product-categories.test.ts` | — | — | S | no | proposed |
| BK-302 | RV894 unitCostsOf averages across company not store (+1 more) | `src/lib/product-fixed-cost.ts`, `src/lib/product-fixed-cost.test.ts` | — | MO | M | no | owner-reviewed only |
| BK-303 | Net profit uses delivered revenue not collected (+3 more) | `src/lib/profit-to-date.ts` | — | M | L | no | owner-reviewed only |
| BK-304 | totalAmount lacks delivery fee until shipment | `src/lib/public-order.ts` | — | MO | S | no | owner-reviewed only |
| BK-305 | RV2493 7-day auto-close not built | `src/lib/queue-health.ts` | — | — | S | no | blocked — needs owner |
| BK-306 | RV2494 best call hour does not drive retry time (Q85) | `src/lib/queue-recalibration.ts` | — | — | S | no | blocked — needs owner |
| BK-307 | RV355 in-memory rate limiters (+3 more) | `src/lib/rate-limit.ts`, `src/lib/rate-limit.test.ts` | — | O | L | no | owner-reviewed only |
| BK-308 | RV2503 replacement order drops metaCampaignId/externalLandingPageId/cookies (+2 more) | `src/lib/replacement-order.ts`, `src/lib/replacement-order.test.ts` | — | O | M | no | owner-reviewed only |
| BK-309 | Return button doesn't say how many held back by guard (+1 more) | `src/lib/return-no-answer-pile.ts` | — | — | M | no | proposed |
| BK-310 | RV2712 add-on units from pre-fix returns still reserved (+1 more) | `src/lib/return-receipt.ts` | — | — | M | no | blocked — needs owner |
| BK-311 | RV764 IN_FLIGHT includes READY_FOR_PICKUP (+3 more) | `src/lib/settlement-decisions.ts`, `src/lib/settlement-decisions.test.ts` | — | M | M | no | owner-reviewed only |
| BK-312 | differencesByPerson rounds to 2 decimals | `src/lib/settlement-difference.ts`, `src/lib/settlement-difference.test.ts` | — | M | S | no | owner-reviewed only |
| BK-313 | RV284 statement line vs manual collection (+11 more) | `src/lib/settlement.ts`, `src/lib/settlement.test.ts` | — | GM | L | no | owner-reviewed only |
| BK-314 | "Parcel in your hands?" asked for every packed parcel | `src/lib/shipment-cancel.ts` | — | — | S | no | proposed |
| BK-315 | "Won't go back" in out-for-delivery sentence vs orders.unlock bypass | `src/lib/shipping-workflow.ts` | — | — | S | no | proposed |
| BK-316 | RV321 shortfall follow-ups | `src/lib/shortfall.ts`, `src/lib/shortfall.test.ts` | — | M | S | no | owner-reviewed only |
| BK-317 | Owner = SUPER_ADMIN role not account (+1 more) | `src/lib/sign-in.ts` | — | G | M | no | blocked — needs owner |
| BK-318 | Two statements naming same clean order differ in collectedAmount/outcome (+15 more) | `src/lib/statement-close.ts` | — | GM | L | no | owner-reviewed only |
| BK-319 | Zero "returned" line with no order blocks approval | `src/lib/statement-exclusion.ts` | — | M | S | no | blocked — needs owner |
| BK-320 | RV766 phone read from non-phone column (+1 more) | `src/lib/statement-line-reading.ts` | — | — | S | no | proposed |
| BK-321 | Statement search performance unmeasured | `src/lib/statement-search.ts`, `src/lib/statement-search.test.ts` | — | G | S | migration queue (W6→A7→S3 hold schema.prisma; own timestamp folder only) | blocked — needs owner |
| BK-322 | RV385 STOCK_SHORT_AT_DELIVERY unread (+4 more) | `src/lib/stock-consumption.ts`, `src/lib/stock-consumption.test.ts` | — | M | L | no | blocked — needs owner |
| BK-323 | Test gaps: local subtraction, UncostedSurplus message, GET handler 500 | `src/lib/stock-count-door.ts` | — | — | S | no | proposed |
| BK-324 | RV304 superseded test only regex | `src/lib/superseded.ts`, `src/lib/superseded.test.ts` | — | — | S | no | proposed |
| BK-325 | Two definitions of "first action" (+1 more) | `src/lib/team-performance.ts`, `src/lib/team-performance.test.ts` | — | — | S | no | proposed |
| BK-326 | RV872 storeless telegram messages visible to telegram.manage (+1 more) | `src/lib/telegram/` | — | C | S | no | owner-reviewed only |
| BK-327 | Telegram hold has no clock (+1 more) | `src/lib/telegram/holds.ts` | — | O | M | no | owner-reviewed only |
| BK-328 | RV279 ESLint warnings in telegram inbound (+2 more) | `src/lib/telegram/inbound.ts` | — | MO | S | no | owner-reviewed only |
| BK-329 | Wrong/stale docs and comment | `src/lib/telegram/labeled-order.ts`, `src/lib/telegram/labeled-order.test.ts` | — | — | S | no | proposed |
| BK-330 | RV278 dead 7-line parser code in telegram (+2 more) | `src/lib/telegram/order-creation.ts` | — | MO | M | no | owner-reviewed only |
| BK-331 | RV2518 'allowed' source_chat not implemented | `src/lib/telegram/owner-commands.ts`, `src/lib/telegram/owner-commands.test.ts` | — | — | S | no | blocked — needs owner |
| BK-332 | UPSELL_QUANTITY_INVALID should be retry:false | `src/lib/telegram/review-reasons.ts`, `src/lib/telegram/review-reasons.test.ts` | — | — | S | no | proposed |
| BK-333 | RV2520 TELEGRAM_OWNER_CHAT_ID/PEOPLE_CHATS still from env | `src/lib/telegram/targets.ts` | — | — | S | no | proposed |
| BK-334 | Same-currency cross-country rounding | `src/lib/transfer-rate.ts`, `src/lib/transfer-rate.test.ts` | — | M | S | no | owner-reviewed only |
| BK-335 | RV294 IN_FLIGHT_STATUSES duplicated | `src/lib/transit.ts`, `src/lib/transit.test.ts` | — | — | S | no | proposed |
| BK-336 | IN_PROGRESS returning twin not held for puller (+1 more) | `src/lib/twins-follow-the-pull.ts` | — | — | S | no | proposed |
| BK-337 | RV301 media-buyer double counts replaced order (+2 more) | `src/lib/v1/attribution.ts` | — | — | M | no | blocked — needs owner |
| BK-338 | RV2522 notify customer-data detector heuristic | `src/lib/v1/notify.ts` | — | C | S | no | owner-reviewed only |
| BK-339 | RV59 delivery_fee not written | `src/lib/v1/order-intake.ts` | — | MO | S | no | blocked — needs owner |
| BK-340 | RV2713 variant returns before fix not corrected | `src/lib/variant-stock.ts`, `src/lib/variant-stock.test.ts` | — | — | S | no | blocked — needs owner |
| BK-341 | Default wallet colour collisions | `src/lib/wallet-look.ts` | — | — | S | no | blocked — needs owner |
| BK-342 | Reverse-movement multi-leg transfer (+1 more) | `src/lib/wallets.ts`, `src/lib/wallets.test.ts` | — | M | S | no | owner-reviewed only |
| BK-343 | Template quick-reply buttons change order status | `src/lib/whatsapp/inbound.ts`, `src/lib/whatsapp/inbound.test.ts` | — | O | M | no | blocked — needs owner |
| BK-344 | workFirstGate ignores role (+1 more) | `src/lib/work-first.ts`, `src/lib/work-first.test.ts` | — | — | S | no | blocked — needs owner |
| BK-345 | RV1050 Excel export of orders list | `src/lib/xlsx-writer.ts`, `src/lib/xlsx-writer.test.ts` | — | — | S | no | blocked — needs owner |

## Row contents

**BK-1** — `.dockerignore`
- RV326 · RV326 small security items (PR-A) (L) — *held: needs owner*

**BK-2** — `.github/workflows/`
- RV1252 · Owner to add Android signing secrets (S) — *held: needs owner*
- RV1258 · Workflow actions pinned to @v4 not SHA (S)
- RV1259 · Partial signing secrets give unclear Gradle error (S)

**BK-3** — `.github/workflows/image.yml`
- RV43 · RV43 wait-healthy loop in image.yml (M) — *held: needs owner*
- RV104 · RV104 image.yml GHCR write_package denied (S) — *held: needs owner*

**BK-4** — `Dockerfile`
- 2209 · Kit ships in production image (S) — *held: needs owner*

**BK-5** — `LAUNCH_LINE.md`
- RV386 · RV386 LAUNCH_LINE.md stale (S) — *held: needs owner*

**BK-6** — `prisma/schema.prisma`
- RV56 · RV56 wholesale_price/discount_cap always null (M) — *held: needs owner*
- RV399 · RV399 original unit price has no column (M) [money migration]
- RV461 · RV461 one-pending-request rule has no unique index (S) [migration]
- RV595 · RV595 dead webhook secret columns (S) — *held: needs owner*
- RV892 · RV892 mixed-line order keeps old cost (M) — *held: needs owner*
- RV898 · RV898 fixed cost has no currency (M) — *held: needs owner*
- RV583 · RV583 no CHECK amount>=0 on product_fixed_costs (S) [migration money]
- RV1260 · call_helper_readings has no retention (M) — *held: needs owner*
- RV1081 · Index (companyId, createdAt) on order_contact_attempts (S) [migration]
- RV1323 · No "my devices" screen (L)
- RV1324 · user_sessions rows never purged (S)
- RV1365 · Retry de-dup 30s window vs phone clock skew (M) [migration]
- RV1653 · Queries by createdAt on order_contact_attempts with no createdAt index (S) — *held: needs owner*
- RV1610 · order_activities index not led by companyId (S) — *held: needs owner*
- RV1700 · Index (orderId, action, createdAt) on order_activities (S) — *held: needs owner*
- 1933 · Missing index on order_status_logs (S) — *held: needs owner*
- RV2478 · RV2478 eod_reports table without FKs (S) [migration]
- RV2491 · RV2491 no utm on order / no abandoned-cart link (M) — *held: needs owner*
- RV2525 · RV2525 integration settings per install not per company (L) — *held: needs owner*
- RV2565 · RV2565 attempt.companyId no DB constraint; finance cache keys untested (S) [migration]
- RV2612 · RV2612 desk_refusals storeId no FK blocks store delete (S) — *held: needs owner*
- RV2618 · RV2618 stock_exits index missing (S) [migration]
- RV2717 · RV2717 add-on has no variant (L) [migration, order-creation]

**BK-7** — `src/lib/permission-catalog.ts`
- RV1093 · CONFIRMATION_SUPERVISOR template lacks team.monitor (S) — *held: needs owner*
- RV1525 · orders.unlock label doesn't mention pile return (S)
- 1834 · One key opens both closeouts (S) — *held: needs owner*

**BK-8** — `src/lib/permissions-core.ts`
- RV163 · RV163 roleScopeRefusal too lax (|)
- RV983 · RV983 userHasFullAccess ignores account state on screen (S)

**BK-9** — `src/lib/rbac.ts`
- RV200 · RV200 bare queue filters ignore scope (S)
- RV201 · RV201 assertOrderAccess legacy scopes (S)
- RV660 · RV660 reserved-for order in agent's orders list (S) — *held: needs owner*
- RV661 · RV661 orders she wrote stay in her list (S) — *held: needs owner*
- RV671 · RV671 assertOrderAccess counts assignedToId for reserved row (S)
- RV676 · RV676 created-by scope reaches all OWN keys (S)
- RV644 · RV644 batch press skips orders.view scope per parcel (S) — *held: needs owner*

**BK-10** — `src/lib/route-guide-texts.ts`
- RV1094 · Guide line says tab visible to anyone with reports.view (S)
- RV1505 · Guide doesn't mention pace limit (S)
- RV1546 · Screen guide lacks "call now"/"waiting"/work-first bar (S)
- RV1636 · DECISION_MATRIX not printed anywhere; guide is a manual copy (S)
- RV1641 · Guide sentence about courier word imprecise (S)

**BK-11** — `src/lib/route-registry.ts`
- RV780 · RV780 manager cannot reach agent desk picker (S) — *held: needs owner*

**BK-12** — `src/types/auth.ts`
- RV297 · RV297 old permission name table; tracking money fields (S) — *held: needs owner*
- RV353 · RV353 move ai.use/ai.assist to own module (S)
- RV589 · RV589 FOLLOW_UP_AGENT template lacks orders.confirm (S) — *held: needs owner*
- RV627 · RV627 who gets orders.edit_confirmed (S) — *held: needs owner*
- RV878 · RV878 telegram.connect not in Permission/ALL_PERMISSIONS/PERMISSION_LABELS (S)
- 2002 · SETTLEMENT_OFFICER lacks view-customers (S) — *held: needs owner*

**BK-13** — `docker-compose.yml`
- RV41 · RV41 product images on container disk (M) — *held: needs owner*
- RV716 · RV716 maxWait P2028 only if pool_timeout > 3s (S) — *held: needs owner*
- 1884 · Connection budget 46/92 vs 100 (S) — *held: needs owner*

**BK-14** — `docs/onboarding/01-scenarios-by-role.md`
- RV1561 · Stale onboarding doc and test titles (S)

**BK-15** — `docs/onboarding/08-site-sections.md`
- RV1790 · Route guide and onboarding doc outdated on approval (S)

**BK-16** — `docs/ops/DEPLOY.md`
- RV325 · RV325 stale DEPLOY.md step 32-33 (S) — *held: needs owner*

**BK-17** — `docs/ops/PRE-DEPLOY-30-10.md`
- RV322 · RV322 pre-deploy migration checklist (S) — *held: needs owner*

**BK-18** — `prisma/migrations/20260925190000_commission_payout/`
- RV6 · RV6 migrate dev reset trap (S) [migration]

**BK-19** — `prisma/migrations/20261029000000_tracking_returns_view_key/`
- RV317 · RV317 tracking screen loses "awaiting collection" rows (S) — *held: needs owner*

**BK-20** — `prisma/migrations/20261030200000_courier_polled_at/migration.sql`
- RV388 · RV388 courier poll after #108 (M) — *held: needs owner*

**BK-21** — `prisma/migrations/20261108150000_statement_line_receiver/`
- RV1455 · Old statements lack stored phone/governorate/address (S) [migration]

**BK-22** — `prisma/migrations/20261109200000_settlement_match_applied/`
- RV1841 · No test guards migration and rollback file (S) [migration]

**BK-23** — `prisma/migrations/20261109200000_settlement_match_applied/migration.sql`
- RV1837 · No general guard for additive migrations (M) [migration]

**BK-24** — `prisma/migrations/20261109200000_settlement_match_applied/rollback.sql`
- RV1842 · rollback.sql lacks RAISE check and ordering note (S) [migration]

**BK-25** — `prisma/migrations/20261113120000_partners_and_draws/migration.sql`
- 1972 · Partners migration untested (S) — *held: needs owner*

**BK-26** — `prisma/migrations/20261122120000_partner_withdrawals/migration.sql`
- RV2645 · RV2645 old partner_withdrawals read-only (S) [money, migration]

**BK-27** — `public/brand/CREDITS.md`
- RV114 · RV114 image credits page (|)
- RV124 · RV124 Layl images licence text (S) — *held: needs owner*

**BK-28** — `public/sw.js`
- RV1344 · Service worker: two tabs with different dpl wipe each other's cache (S)
- RV1345 · 20s page limit wraps all SW pages incl. public ones (S)

**BK-29** — `reference/couriers/basha-villages.json`
- RV730 · RV730 LogesTechs list keyed by platform (S)

**BK-30** — `scripts/audit-permissions.ts`
- RV170 · RV170 legacy company-manager fallback (|)

**BK-31** — `scripts/backfills/20261112-legacy-closeout.rollback.sql`
- 1819 · Rollback script is global (S) — *held: needs owner*
- 1833 · Rollback script generic wording (S) [migration]

**BK-32** — `scripts/canonical-phones.ts`
- RV2458 · RV2458 non-canonical phone dupes (M) — *held: needs owner*

**BK-33** — `scripts/cleanup-inventory.json`
- RV112 · RV112 14 permission keys with no role (S) — *held: needs owner*

**BK-34** — `scripts/generate-permission-backfill.ts`
- RV339 · RV339 analytics.view retirement remnants (S)

**BK-35** — `scripts/golden-path.ts`
- RV14 · RV14 golden-path login (M) — *held: needs owner*

**BK-36** — `scripts/import-courier-cities.ts`
- RV596 · RV596 import-courier-cities overwrites stored ids (S) — *held: needs owner*
- RV599 · RV599 old written courier city ids override defaults (S) — *held: needs owner*

**BK-37** — `scripts/permission-predeploy-report.sql`
- RV352 · RV352 owner post-deploy permission cleanup (S) — *held: needs owner*
- RV593 · RV593 predeploy report wiring test weak (S)
- RV747 · RV747 predeploy query includes legit "I take it" (S)
- RV870 · RV870 telegram.connect owner decision (S) — *held: needs owner*

**BK-38** — `scripts/scan-secrets.mjs`
- RV21 · RV21 scanner misses unstaged files (S) — *held: needs owner*

**BK-39** — `scripts/worker.ts`
- RV350 · RV350 job worker follow-ups (M) — *held: needs owner*
- 2063 · Connection budget 46/92 vs 100 (S) — *held: needs owner*

**BK-40** — `src/app/(system)/fonts.ts`
- RV42 · RV42 font weights 800/900 (|)

**BK-41** — `src/app/(system)/layout.tsx`
- RV1326 · (system)/layout and page-guard query session twice (S)

**BK-42** — `src/app/api/admin/jobs/`
- RV179 · RV179 job_runs never purged (S) — *held: needs owner*

**BK-43** — `src/app/api/analytics/route.ts`
- RV313 · RV313 settlement/decision gaps (L) [money]

**BK-44** — `src/app/api/apps/installs/`
- RV169 · RV169 pixel cards / apps installs permission (M) — *held: needs owner*

**BK-45** — `src/app/api/auth/passkey/register/route.ts`
- RV1320 · Four doors return bare 401 without code (S)

**BK-46** — `src/app/api/auth/register/route.ts`
- RV120 · RV120 self-registered users have no theme (S) — *held: needs owner*

**BK-47** — `src/app/api/call-helper/device/route.ts`
- RV1268 · App-side "disconnect" doesn't tell server (S)
- RV1270 · device GET/DELETE only need session (S)

**BK-48** — `src/app/api/categories/`
- RV91 · RV91 category read permissions (M) — *held: needs owner*

**BK-49** — `src/app/api/confirmation/callback-take/route.ts`
- RV1197 · callback-take door has no rate counter (S)
- RV1434 · "Take" click doesn't send expectedHolderId (S)

**BK-50** — `src/app/api/confirmation/desks/route.ts`
- RV1542 · No supervisor view of "call now" per agent (S)

**BK-51** — `src/app/api/confirmation/eod-report/route.ts`
- RV2479 · RV2479 wrong sent EOD report cannot be corrected from UI (S) — *held: needs owner*

**BK-52** — `src/app/api/confirmation/issues/[id]/route.ts`
- RV312 · RV312 shipment closure gaps (L) — *held: needs owner*

**BK-53** — `src/app/api/confirmation/issues/route.ts`
- RV586 · RV586 issue entry race (S)
- RV2720 · RV2720 issues list unfiltered by owner, exposes phone/address (M) — *held: needs owner*

**BK-54** — `src/app/api/confirmation/leads/route.ts`
- RV2488 · RV2488 leads stored but no screen (E2 partly built?) (M) — *held: needs owner*

**BK-55** — `src/app/api/confirmation/mine/route.ts`
- RV1423 · PII-link test misses main page take (S)
- RV1597 · Calendar built by hand in 12 places (M)
- 2182 · Rounds-flip closedToday same defect (S) — *held: needs owner*
- RV2514 · RV2514 'mine' read 500 orders + queue scan every 30s (M) — *held: needs owner*

**BK-56** — `src/app/api/confirmation/postponed/route.ts`
- RV566 · RV566 postponed queue handoff untouched (S)
- RV781 · RV781 postponed tab missing on agent desk (S)
- RV672 · RV672 supervise key on agent roles (M) — *held: needs owner*

**BK-57** — `src/app/api/confirmation/queue/route.ts`
- RV1333 · autoReleased in queue response always 0 (S)
- RV1652 · Supervisor queue list lacks "ready at" column (S)
- RV1417 · Supervisor queue lists postponed first (not pull order) (S)
- RV1503 · queue GET doesn't carry pace refusal (S)
- RV1545 · queue GET doesn't know WORK_FIRST (M) — *held: needs owner*

**BK-58** — `src/app/api/confirmation/rules/[id]/route.ts`
- RV2752 · RV2752 stopped rule cannot be renamed (S) — *held: needs owner*

**BK-59** — `src/app/api/confirmation/whatsapp-template/route.ts`
- RV1203 · whatsapp-template door doesn't check order still in confirmation (S)
- 2155 · Manual company WhatsApp after no-answer press (old mode) (S) — *held: needs owner*

**BK-60** — `src/app/api/confirmation/winback/route.ts`
- RV891 · RV891 winback without fixed cost copies cancelled cost (S) — *held: needs owner*
- RV2485 · RV2485 winback offer accepts free discount number (S) — *held: needs owner*

**BK-61** — `src/app/api/control/change-requests/`
- RV466 · RV466 snapshot.stock visible to all readers (S) — *held: needs owner*

**BK-62** — `src/app/api/control/change-requests/[id]/route.ts`
- RV430 · RV430 approved unexecuted cancel request cannot be withdrawn (M) — *held: needs owner*
- RV431 · RV431 CANCEL_ALREADY_APPROVED wording (S)
- RV477 · RV477 decide route does not recheck apply (S) — *held: needs owner*
- RV541 · RV541 no door to close NOTHING_TO_APPLY request (S)
- RV622 · RV622 decide door lets holder decide colleague's request on her own order (S)
- RV626 · RV626 order entered batch between self-approval and execution (S)
- RV628 · RV628 decision door untested for holder with batched order (S)
- RV980 · RV980 owner request after batch applies instantly (S) — *held: needs owner*
- RV984 · RV984 postpone/stand-down doors holder branch untested (S)
- RV1300 · Change-request approve lacks status PENDING condition (S)

**BK-63** — `src/app/api/control/change-requests/route.ts`
- RV418 · RV418 create-then-APPROVED two writes (S) [order-creation]
- RV444 · RV444 discount edit raised for statement-linked order (S) [money]
- RV532 · RV532 edit request clearing region accepted at raise (S)
- RV623 · RV623 postpone >30 days accepted at raise then refused at hold (S)

**BK-64** — `src/app/api/control/discount-alerts/route.ts`
- RV303 · RV303 discount alerts count original and replacement (S) [money]

**BK-65** — `src/app/api/customers/[id]/history/route.ts`
- RV663 · RV663 customers book on own-created scope asks moderatorId only (S) [customer-data]

**BK-66** — `src/app/api/delivery-providers/[id]/credentials/route.ts`
- RV720 · RV720 courier credentials card hides empty origin address (S)

**BK-67** — `src/app/api/delivery-providers/[id]/credentials/test/route.ts`
- RV721 · RV721 "test connection" passes account without origin address (S)

**BK-68** — `src/app/api/delivery-providers/[id]/route.ts`
- RV349 · RV349 two doors still on settings.view (S) — *held: needs owner*

**BK-69** — `src/app/api/finance/agents/`
- RV803 · RV803 custody screen shows approved-not-closed orders awaiting amount (S) [money]

**BK-70** — `src/app/api/finance/exchange-rates/`
- RV2648 · RV2648 rate older than 3 days still fills; stale flag not frozen (S) — *held: needs owner*
- RV2653 · RV2653 owner USDT rate beats Kraken (S) — *held: needs owner*

**BK-71** — `src/app/api/finance/partners/draws/backfill/route.ts`
- RV2650 · RV2650 backfill transaction 5s timeout (S) [money]

**BK-72** — `src/app/api/finance/partners/draws/route.ts`
- 1863 · Partner draw has no date (M) — *held: needs owner*
- 1967 · Partner draw has no sanity bound on equivalent (S) [money]
- RV2644 · RV2644 single FX rate setting for aggregated USD (M) — *held: needs owner*
- RV2649 · RV2649 huge rate/amount may overflow column -> 500 (S) [money]
- RV2652 · RV2652 equivalent rounding to zero saves empty (S) [money]

**BK-73** — `src/app/api/finance/partners/withdrawals/route.ts`
- RV2646 · RV2646 fixed amounts have no edit screen (M) — *held: needs owner*
- RV2647 · RV2647 withdrawals door lacks actual movement date (S) — *held: needs owner*

**BK-74** — `src/app/api/finance/route.ts`
- RV332 · RV332 wallet checks company-only not store (M) — *held: needs owner*
- RV423 · RV423 direct line save does not recompute cost/free qty (M) [money]
- 1659 · Expense in non-store-currency wallet (M) — *held: needs owner*
- 1664 · Expense door lacks input validation (S) [money]

**BK-75** — `src/app/api/finance/statements/`
- RV1857 · Four duplicated strict test worlds (M)

**BK-76** — `src/app/api/finance/statements/[id]/close/route.ts`
- RV1833 · Test worlds single-threaded; no real-Postgres race test (L) [money]
- RV1785 · deliveredByStatement counts only close-promoted (S)
- RV1850 · Approval with no open lines and close settle all clean lines in one unguarded transaction (L) [money]

**BK-77** — `src/app/api/finance/statements/[id]/decisions/route.ts`
- 1981 · Bulk decision overrides exchange line (S) [money]

**BK-78** — `src/app/api/finance/statements/[id]/match/route.ts`
- RV283 · RV283 match status written unconditionally (M) [money]

**BK-79** — `src/app/api/finance/statements/[id]/matches/[matchId]/resolve/route.ts`
- 1948 · Governance: exchange answer removes differences (M) — *held: needs owner*

**BK-80** — `src/app/api/finance/statements/[id]/route.ts`
- RV584 · RV584 statement approval timeout risk (S) [money]
- RV548 · RV548 manual-entry detector matches exact amount only (M) [money]
- RV1639 · Old ACCEPTED_COURIER on partial line has no on-screen signal (M) — *held: needs owner*
- RV1830 · Early settlement step has no time guard beyond 300 cap (L) — *held: needs owner*
- RV1840 · GET statement returns appliedAt on every match line (S)
- RV1888 · Lock wait before the step is unbounded (S) [money]
- RV1781 · Approval with zero open lines closes matching; one changed order rolls back all (M) — *held: needs owner*

**BK-81** — `src/app/api/finance/statements/[id]/settle-clean/route.ts`
- RV1845 · "Settle clean (N)" counts lines, stays on after another door settled (S)
- RV1791 · No "settle this line only" (S) [money]
- RV1856 · Button holds statement row lock the whole transaction (M) [money]

**BK-82** — `src/app/api/finance/statements/route.ts`
- RV1835 · "Remaining N clean" counts lines not orders (S)
- RV1848 · cleanWaiting doesn't exclude APPROVED_BEFORE_THE_SPLIT (S)
- RV1792 · Extra groupBy for cleanWaiting; no appliedAt index (S) [migration]
- RV1851 · remaining counts lines, now includes unreached lines (S)

**BK-83** — `src/app/api/finance/summary/route.ts`
- 1860 · Three different net-profit figures (L) — *held: needs owner*

**BK-84** — `src/app/api/finance/transfers/[id]/route.ts`
- 2120 · Reverse transfer deadlock error handling (S) [money]

**BK-85** — `src/app/api/finance/transfers/route.ts`
- 1674 · Wallet decimals from Country not currency (S) [money]

**BK-86** — `src/app/api/finance/wallets/[id]/movements/route.ts`
- 1970 · Wallet movements show partner name to cashbox viewers (S) — *held: needs owner*

**BK-87** — `src/app/api/finance/wallets/route.ts`
- RV2656 · RV2656 wallet create accepts countryId != store country (S) [money]
- RV2657 · RV2657 existing wallets with country != store country (M) — *held: needs owner*

**BK-88** — `src/app/api/geo/regions/`
- RV184 · RV184 useRegions called 3x (|)

**BK-89** — `src/app/api/geo/warehouses/route.ts`
- RV2614 · RV2614 geo warehouses hide stopped country, no composite FK (M) [migration]

**BK-90** — `src/app/api/growth/attribution/`
- RV377 · RV377 misc PR-10 (S) — *held: needs owner*

**BK-91** — `src/app/api/inventory/`
- RV376 · RV376 inventory health + profit numbers permissions (M) — *held: needs owner*

**BK-92** — `src/app/api/inventory/route.ts`
- RV2593 · RV2593 blind receive of transfer is partial (M) — *held: needs owner*
- RV2617 · RV2617 free balance ignores confirmed-unstamped reservations (S) — *held: needs owner*
- RV2629 · RV2629 products/variants/inventory GETs expose ledger numbers to keepers (M) — *held: needs owner*
- RV2674 · RV2674 balances card shows reserved/available to any inventory.view (S) — *held: needs owner*

**BK-93** — `src/app/api/me/work/route.ts`
- RV181 · RV181 duplicate /api/me/work and notifications polling (|)
- RV293 · RV293 me/work vs tracking late counts differ (S)
- RV555 · RV555 waiting-for-confirm counter before reservation (S)
- RV1650 · POSTPONED_DUE card/list vs pull use different lead days (S) — *held: needs owner*

**BK-94** — `src/app/api/moderators/route.ts`
- RV360 · RV360 moderators sales behind users.view (S) — *held: needs owner*

**BK-95** — `src/app/api/offers/[id]/route.ts`
- RV206 · RV206 extending expired offer re-lists over cap (S)
- RV209 · RV209 deleting offer ignores OrderAddOn.offerId (S)
- RV259 · RV259 any PATCH on flagged offer clears other (M) [money]

**BK-96** — `src/app/api/offers/route.ts`
- RV216 · RV216 offer ceiling checks outside write tx (S) [money]

**BK-97** — `src/app/api/ops/labels/print/route.ts`
- RV724 · RV724 printed waybill address rule (S)
- RV1461 · Parcel-address rule written in several shapes (M)

**BK-98** — `src/app/api/ops/labels/printed/route.ts`
- RV311 · RV311 narrow shipping races (M)

**BK-99** — `src/app/api/ops/returns/route.ts`
- RV309 · RV309 no office button to complete write-off receipt (M) — *held: needs owner*
- RV384 · RV384 stock restore after short delivery (L) — *held: needs owner*
- RV1366 · Return receipt doesn't zero addOn reservedQty (S)

**BK-100** — `src/app/api/ops/shipments/`
- RV32 · RV32 ops/shipments product filter (S) — *held: needs owner*
- RV881 · RV881 ready-to-ship CSV keeps soft blocks (S) [order-creation]
- RV883 · RV883 list reads 300 rows, file up to 2000 (S)

**BK-101** — `src/app/api/ops/shipments/hold/route.ts`
- RV1478 · Hold-shipping dialog text vs actual (barcode/waybill cleared) (S)

**BK-102** — `src/app/api/ops/shipments/route.ts`
- RV210 · RV210 dinar loses a fils (M) [money]
- RV242 · RV242 single-field edit request not applied to lines (M) [money order-creation]
- RV347 · RV347 order add-ons follow-ups (M) — *held: needs owner*
- RV1463 · ops/shipments selects address even when hidden (S) [customer-data-to-model]
- RV1460 · ops/shipments sends customer.phone to ops.ship holders (S) [customer-data-to-model]

**BK-103** — `src/app/api/ops/shipments/stand-down/route.ts`
- RV741 · RV741 stand-down clears claimedById/currentOwnerId (S) — *held: needs owner*

**BK-104** — `src/app/api/ops/tracking/acknowledge/route.ts`
- RV1724 · Company source of COURIER_SAID/ack writers unguarded (S)

**BK-105** — `src/app/api/ops/tracking/close-legacy/route.ts`
- 1818 · No view of orders closed by legacy-closeout (M) — *held: needs owner*

**BK-106** — `src/app/api/ops/tracking/collect/route.ts`
- RV281 · RV281 collect from two couriers' statements in one click (S) [money]
- RV314 · RV314 manual statement gaps (M) [money]
- RV1789 · Theoretical lock-order deadlock with collect door (S)
- 1893 · Collect door doesn't check shipping status in claim (S) [money]
- 1921 · Collect door claim ignores shipping status (S) [money]

**BK-107** — `src/app/api/ops/tracking/deliver/route.ts`
- 1715 · Single deliver door ignores pending requests (S) — *held: needs owner*

**BK-108** — `src/app/api/ops/tracking/route.ts`
- RV1704 · Tracking door re-reads cancel/edit/ack for page of 25 (S)

**BK-109** — `src/app/api/ops/tracking/undo-delivery/route.ts`
- 1923 · ops.undo_delivery is store-wide (S) — *held: needs owner*

**BK-110** — `src/app/api/ops/tracking/write-off/route.ts`
- RV1367 · "Nothing returned" count removes nothing from shelf, write-off refuses receipted order (M) — *held: needs owner*

**BK-111** — `src/app/api/orders/[id]/call-logs/route.ts`
- RV588 · RV588 claim door and call-logs have no caller (S) — *held: needs owner*
- RV1435 · Old call-logs door writes CallLog without attempt (S)

**BK-112** — `src/app/api/orders/[id]/change-requests/`
- RV411 · RV411 phase-5 raise requirements (M) [money order-creation]
- RV460 · RV460 flat edit requests raised without preview (M) [order-creation]
- RV462 · RV462 raise response lacks current order version (S)
- RV463 · RV463 early reject for flat non-confirmed (S)

**BK-113** — `src/app/api/orders/[id]/change-requests/preview/route.ts`
- RV633 · RV633 preview door untested for holder window (S)

**BK-114** — `src/app/api/orders/[id]/claim/route.ts`
- RV587 · RV587 claim by number takes confirmed orders (S) — *held: needs owner*
- RV700 · RV700 claim-by-number/transfer do not reserve customer's other orders (S)
- RV1589 · Pile door lacks reason/orders.release/OrderActivity, keeps edit lock (S)

**BK-115** — `src/app/api/orders/[id]/confirmation/route.ts`
- RV415 · RV415 my-orders cancel behaviour (M) — *held: needs owner*
- RV416 · RV416 cancel counted as completed follow-up (S) — *held: needs owner*
- RV492 · RV492 endOrder counts cancelledOrders for no-fault reasons (S) [customer-data]
- RV862 · RV862 other doors still reserve while held (S)
- 2142 · Human NO_ANSWER_3_ATTEMPTS rejection accepted (S) — *held: needs owner*
- 2160 · No-answer postpone dialog not counted (S) — *held: needs owner*

**BK-116** — `src/app/api/orders/[id]/contact-attempts/route.ts`
- RV202 · RV202 contact-attempts English refusal (S)
- RV1438 · Contact-attempts door reads holder early, writes later (S)
- 2177 · Fifth press sends no template (S) — *held: needs owner*

**BK-117** — `src/app/api/orders/[id]/finance/route.ts`
- RV330 · RV330 PATCH orders/[id]/finance ledger-only (M) [money]

**BK-118** — `src/app/api/orders/[id]/reorder/route.ts`
- RV305 · RV305 reorder door has no order check (M) [money order-creation]
- RV664 · RV664 two notifications lack orderId filter (S)

**BK-119** — `src/app/api/orders/[id]/route.ts`
- RV193 · RV193 confirmed-order quantity price display (S) [money]
- RV249 · RV249 gift follows wrong line when one removed (M) [money order-creation]
- RV331 · RV331 shippingCost change audit (S) [money]
- RV358 · RV358 PR-6 permission follow-ups (M) — *held: needs owner*
- RV365 · RV365 discountShare on multi-line orders (M) [money]
- RV395 · RV395 RESERVED_GOODS_EDIT for old flat requests (M) — *held: needs owner*
- RV404 · RV404 direct line save does not sync freeQuantity/cost (M) [money]
- RV405 · RV405 dead courier barcode cleanup (M)
- RV409 · RV409 change-request select lacks intent (S)
- RV410 · RV410 STOCK_SHORT names first product only (S)
- RV412 · RV412 linesAreStill ignores reservedQty (S) [order-creation]
- RV441 · RV441 single-line shortcut on unconfirmed order (M) [money order-creation]
- RV445 · RV445 discount distribution ordering fils (S) [money]
- RV465 · RV465 snapshot.lineOrder unread (S) [money]
- RV540 · RV540 discount alone on multi-line cart order (M) [money order-creation]
- RV542 · RV542 NOTHING_TO_APPLY asked after seal (S)
- RV544 · RV544 LINES_REQUIRED asked after REASON_REQUIRED (S)
- RV571 · RV571 display notes (S) [order-creation]
- RV546 · RV546 NOTHING_TO_APPLY city rewrite (S)
- RV558 · RV558 other amount-changing doors ignore courier_send_started_at (M) [money]
- RV604 · RV604 PATCH orders/[id] confirm bypasses twin guard (M) — *held: needs owner*
- RV621 · RV621 PATCH orders/[id] skips mustHoldToWork (S) [order-creation]
- RV624 · RV624 cancel parcel with waybill printed but no batch needs parcelInHand (S)
- RV860 · RV860 holdReleasedItsStock comment inaccurate (S)
- RV1305 · PATCH on open-trolley order still accepts shippingStatus/shippingCost/trackingCode (S)
- 2057 · Order edit transaction 30-40 queries (L) [order-creation]
- RV2616 · RV2616 assign_batch no warehouse access check; stock check outside tx (M) [order-creation(adjacent)]
- RV2668 · RV2668 PATCH orders accepts shippingStatus directly (M) [order-creation(adjacent), money(stock)]
- RV2675 · RV2675 line edit does not update Order.offerId (M) [order-creation(adjacent)]

**BK-120** — `src/app/api/orders/[id]/shipping/route.ts`
- RV323 · RV323 shipping assign write not atomic (S) [order-creation]
- RV371 · RV371 PR-8 missing keys (M) — *held: needs owner*
- RV511 · RV511 shippingReference never displayed (S)
- RV598 · RV598 stale "courier webhook" comments (S)
- RV950 · RV950 assign_batch keeps postponed hold (S) [order-creation]
- RV1738 · Door deliveries don't fire order.delivered / queueConversions (M) — *held: needs owner*

**BK-121** — `src/app/api/orders/[id]/transfer/route.ts`
- RV955 · RV955 supervisor transfer door ignores cap (S)
- RV1368 · Transfer door ignores 300 cap (S)

**BK-122** — `src/app/api/orders/ai-intake/route.ts`
- RV150 · RV150 order creation can name any moderator (M) — *held: needs owner*
- RV211 · RV211 stale comments base-price (S)
- RV337 · RV337 Order.freeQuantity not written by manual/AI doors (S) [order-creation]
- RV406 · RV406 estimatedCostOfGoods rounding mismatch (S) [money order-creation]
- RV577 · RV577 ai-intake loads batches unused (S)
- RV684 · RV684 AI intake lacks confirm-now box (S) [order-creation]
- RV1658 · Hand-entered orders not bound by hand limit (5) in return mode (M) — *held: needs owner*
- RV1416 · Stale 300 comments/fixtures (S) [order-creation]
- 2237 · AI-intake confirm doesn't check phone shape (S) — *held: needs owner*
- RV2460 · RV2460 ai-intake confirm no phone-shape check (S) — *held: needs owner*

**BK-123** — `src/app/api/orders/eta/`
- RV183 · RV183 per-request user/permission re-read (|)

**BK-124** — `src/app/api/orders/holders/`
- RV783 · RV783 holders count is all claimedById (S)

**BK-125** — `src/app/api/orders/import/`
- RV25 · RV25 order-creation rate cap (M) — *held: needs owner*

**BK-126** — `src/app/api/orders/route.ts`
- RV188 · RV188 offer discount not applied in new order (M) — *held: needs owner*
- RV421 · RV421 POST /api/orders loads offer by company only (M) [money order-creation]
- RV422 · RV422 manual create ignores private-offer discount (M) — *held: needs owner*
- RV482 · RV482 private-offer discount not subtracted in create window (M) — *held: needs owner*
- RV579 · RV579 manual create cost rounding (S) [money order-creation]
- RV682 · RV682 ownedCounts read outside create tx (S) [order-creation]
- RV687 · RV687 call written by create door needs fewer keys than call-logs door (S)
- RV688 · RV688 confirm-now call writes no CONTACT_ATTEMPT_RECORDED audit (S)
- RV690 · RV690 confirmNow log wording (S)
- RV1494 · Stock count shelf mixes company on-hand and store-scoped reserved (M)

**BK-127** — `src/app/api/orders/sources/`
- RV186 · RV186 missing indexes (M) — *held: needs owner*

**BK-128** — `src/app/api/orders/sources/route.ts`
- RV1055 · /api/orders/sources unscoped counts (S)

**BK-129** — `src/app/api/production/`
- RV375 · RV375 production batch cost visible to production.view (M) — *held: needs owner*

**BK-130** — `src/app/api/products/[id]/route.ts`
- RV369 · RV369 product page totals on last 20 batches (S)

**BK-131** — `src/app/api/products/categorise/`
- RV370 · RV370 categories/campaigns follow-ups (S)

**BK-132** — `src/app/api/products/route.ts`
- RV189 · RV189 inactive offers shown in new order (S) [order-creation]

**BK-133** — `src/app/api/reports/export/route.ts`
- RV2658 · RV2658 CSV export writes legacy status column (S) [money(report)]

**BK-134** — `src/app/api/roles/[id]/route.ts`
- RV171 · RV171 roles screen/staff page do not refresh (|)

**BK-135** — `src/app/api/roles/[id]/theme/route.ts`
- RV338 · RV338 roles screen small items (S)
- RV374 · RV374 PR-13 follow-ups (M) — *held: needs owner*

**BK-136** — `src/app/api/settings/channels/route.ts`
- RV359 · RV359 settings/channels narrowing (S) — *held: needs owner*

**BK-137** — `src/app/api/settings/delivery-fees/route.ts`
- RV597 · RV597 delivery-fees accepts any courierCityId (S)

**BK-138** — `src/app/api/shipping-batches/[id]/route.ts`
- RV298 · RV298 approved POSTPONE for printed waybill (M)
- RV643 · RV643 batch door does not name locker (S)
- RV645 · RV645 batch press moves parcels one by one (S)
- RV646 · RV646 shipping-batches PATCH typo and catch (S)
- RV648 · RV648 batch door skips orders.view scope (S)
- RV649 · RV649 lock and change-request checks read once before loop (S)
- RV651 · RV651 parcel moved to other batch reported VERSION_CONFLICT (S)
- RV652 · RV652 batch press 60s screen timeout (S)
- RV1469 · Close sentence narrower than rule (APPROVED not applied) (S)

**BK-139** — `src/app/api/shipping-batches/[id]/tracking/route.ts`
- RV165 · RV165 barcode paste notes (S) — *held: needs owner*
- RV960 · RV960 batch barcode paste read untested (|)
- RV1479 · Paste sentence wrong after dispatch (S)

**BK-140** — `src/app/api/telegram/messages/[id]/correct/route.ts`
- RV277 · RV277 telegram correct overwrites message text (S)
- RV1903 · "Edit and post" drops order number so hand-fixed upsell won't merge (S)

**BK-141** — `src/app/api/telegram/sources/route.ts`
- RV871 · RV871 telegram/sources readable by telegram.view (S) — *held: needs owner*
- RV876 · RV876 telegram/sources key not pinned by test (S)

**BK-142** — `src/app/api/telegram/status/route.ts`
- RV873 · RV873 telegram/status calls getMe/getWebhookInfo on each open (S)

**BK-143** — `src/app/api/telegram/upsell-merge/route.ts`
- RV1904 · Merge preview/execute sequential up to 500 messages (M) — *held: needs owner*
- RV1909 · keys/productId unbounded in merge door (S)

**BK-144** — `src/app/api/telegram/upsell-products/[id]/route.ts`
- RV1907 · Alias management uses telegram.manage (S) — *held: needs owner*

**BK-145** — `src/app/api/users/[id]/profile/route.ts`
- RV551 · RV551 assigned-orders counter includes reserved (S)

**BK-146** — `src/app/api/users/[id]/route.ts`
- RV2476 · RV2476 company role named TEAM_LEADER shadows template (S) — *held: needs owner*

**BK-147** — `src/app/api/users/grades/route.ts`
- RV1451 · grades traceSql counts auto-release/take rows as activity (S)
- RV1524 · Return rows written under holder's userId counted as activity (S)

**BK-148** — `src/app/api/users/route.ts`
- RV119 · RV119 Layl theme column for new staff (S) — *held: needs owner*

**BK-149** — `src/app/api/v1/orders/`
- RV373 · RV373 narrow v1/orders/{id} and /notes to own system orders (M) — *held: needs owner*

**BK-150** — `src/app/api/v1/products/route.ts`
- RV212 · RV212 v1 products publishes base-price piece (S)
- RV572 · RV572 unit_cost_usd reads batch average (S) — *held: needs owner*

**BK-151** — `src/app/api/webhooks/pages/leads/route.ts`
- RV2489 · RV2489 leads webhook rate limit by IP shared without TRUST_PROXY (S) — *held: needs owner*

**BK-152** — `src/app/api/whatsapp/`
- RV874 · RV874 whatsapp.manage not reviewed like T-09 (S) — *held: needs owner*

**BK-153** — `src/components/labels/LabelSize.tsx`
- RV759 · RV759 clearing custom size shows 0 (S)

**BK-154** — `src/components/orders/ConfirmationActions.tsx`
- RV608 · RV608 attempt logged before confirm refused as twin (S)
- RV615 · RV615 ConfirmationActions busy not visible (S)

**BK-155** — `src/components/orders/ContactButtons.tsx`
- RV1325 · telFallback button writes no call marker (S)
- 2143 · WhatsApp call not a "start" (S) — *held: needs owner*

**BK-156** — `src/components/orders/CreateOrderModal.tsx`
- RV131 · RV131 dead locale === 'ar' branches (|)
- RV190 · RV190 price field step 0.01 blocks 3-decimal dinar (S) [money]
- RV443 · RV443 CreateOrderModal has no discount field (S) — *held: needs owner*

**BK-157** — `src/components/orders/CustomerCard.tsx`
- RV1301 · CustomerCard/OrderLinesCard don't know order is on open batch (S)

**BK-158** — `src/components/orders/LinesRequestReview.tsx`
- RV1486 · Flaky test: told.at(-1) without waitFor (S)

**BK-159** — `src/components/orders/OrderDetailModal.tsx`
- RV241 · RV241 waybill piece count from Order.freeQuantity (M) [money order-creation]
- RV394 · RV394 prep pen in order dialog (M) [order-creation]
- RV513 · RV513 order-number bar in modal bodies (S)

**BK-160** — `src/components/orders/OrderLinesCard.tsx`
- RV442 · RV442 "goods after discount" shows goods only (S) [money]
- RV481 · RV481 OrderLinesCard opens line with stale offer (S)
- RV470 · RV470 OrderLinesCard prints old pending sentence (S)
- RV620 · RV620 "awaiting approval" sentence never shown (S)
- RV981 · RV981 screen says "edit request" but server applies at once (S)

**BK-161** — `src/components/orders/OrderRef.tsx`
- RV1433 · Order ref link goes to "not found" for colleague's order (S)

**BK-162** — `src/components/orders/ProductLinesEditor.tsx`
- RV192 · RV192 clearing quantity resets to 1 (|)
- RV248 · RV248 line editor allows same product twice (S) [order-creation]

**BK-163** — `src/components/performance/CommissionPreview.tsx`
- RV2474 · RV2474 no ledger-vs-estimate comparison (M) — *held: needs owner*

**BK-164** — `src/components/screens/AiSettingsScreen.tsx`
- RV342 · RV342 small AI items (S)

**BK-165** — `src/components/screens/AppStoreScreen.tsx`
- RV2573 · RV2573 AppStore text 'RiCloseLine-Zaki-Signature' (S) [contract(display)]

**BK-166** — `src/components/screens/AssistantScreen.tsx`
- RV99 · RV99 AssistantScreen card gradient (S) — *held: needs owner*
- RV521 · RV521 AssistantScreen loadingSummary unread (S)

**BK-167** — `src/components/screens/CampaignsScreen.tsx`
- RV130 · RV130 hand-built modals in CampaignsScreen (|)

**BK-168** — `src/components/screens/ConfirmationMineScreen.tsx`
- RV203 · RV203 report-issue button ungated (S)
- RV493 · RV493 contactFirstHint omits cancel for no-talk reasons (S)
- RV533 · RV533 ContactButtons sends city as region (S) [customer-data]
- RV786 · RV786 MyOrders load() lacks sequence counter (S)
- RV788 · RV788 watch() leaves dialogs open (S)
- RV625 · RV625 agent-desk empty sentence reads viewer's key (S)
- RV1490 · ResponseClock rounds to whole minutes (S)
- RV1492 · Response clock not scoped to current claim (S)
- RV1544 · Desk doesn't tick when dueAt passes (S)
- RV1549 · "Waiting" tab not sorted by dueAt (S)
- RV1556 · Tab edge cases and stale empty-state sentence (S)
- 2151 · Residual: waiting colour legend wrong (S) — *held: needs owner*

**BK-169** — `src/components/screens/ConfirmationPostponedScreen.tsx`
- RV380 · RV380 mobile orders screens (S)
- RV1343 · Postponed screen shows first-load error without retry button (S)

**BK-170** — `src/components/screens/ConfirmationQueueScreen.tsx`
- RV389 · RV389 mobile leftovers needing look decision (M) — *held: needs owner*
- RV1346 · Queue retry button doesn't clear error; mine screen keeps stale error (S)
- RV1560 · Queue screen/command palette show WORK_FIRST only as text (S)

**BK-171** — `src/components/screens/DashboardScreen.tsx`
- RV127 · RV127 dashboard status cards as links (M) — *held: needs owner*
- RV502 · RV502 other screens draw big money figures without KpiCard (S)

**BK-172** — `src/components/screens/FinanceProfitScreen.tsx`
- 1663 · Expense form UTC date and 0.01 step (S) [money]
- 1665 · Expense type list offers commission/salary (M) — *held: needs owner*
- 1861 · Profit screen has no period filter (L) — *held: needs owner*

**BK-173** — `src/components/screens/GeoSettingsScreen.tsx`
- RV78 · RV78 geo settings name column on mobile (|)

**BK-174** — `src/components/screens/InventoryBalancesScreen.tsx`
- RV1496 · "On shelf" includes units with couriers not yet delivered (S)
- RV1575 · Stale wording in comment and zod message (S)

**BK-175** — `src/components/screens/ManufacturingScreen.tsx`
- RV97 · RV97 create buttons not gated (|)

**BK-176** — `src/components/screens/OrdersScreen.tsx`
- RV135 · RV135 LossPanel rows not linked (M) — *held: needs owner*
- RV976 · RV976 hand-placed CopyValue untested (S) [customer-data]

**BK-177** — `src/components/screens/PreparationScreen.tsx`
- RV494 · RV494 RejectDialog without hasAttempt in Preparation/ShipmentsNew (S)

**BK-178** — `src/components/screens/ReturnsScreen.tsx`
- RV515 · RV515 returns barcode not drawn (S)

**BK-179** — `src/components/screens/ShipmentsNewScreen.tsx`
- RV33 · RV33 tracking number search on pre-ship list (|)
- RV166 · RV166 create-shipment screen lacks city gap warning (|)
- RV885 · RV885 unused ask in ShipmentsNewScreen (S)
- RV971 · RV971 ShipmentsNew list lacks order id (S)
- RV1421 · Stale comment (500, users.manage) (S)
- RV1465 · NO_ADDRESS wording true only for linked couriers (S)
- RV1462 · Address column wraps tall in narrow table (S)

**BK-180** — `src/components/screens/ShippingBatchesScreen.tsx`
- RV647 · RV647 delivered batch hides parcels (M) — *held: needs owner*
- RV1466 · Close-shipment tooltip wrong about postpone (S)
- RV1467 · Paste-barcodes button drawn for linked-courier ready batch (S)

**BK-181** — `src/components/screens/TelegramAliasesDialog.tsx`
- RV1914 · Aliases dialog loading/failure states (S)
- RV1915 · Save button has no lock (S)
- RV1916 · Dialog focus/Escape/green "0 orders" (S)
- RV1917 · Eastern Arabic digits not folded in price/partner search (S)

**BK-182** — `src/components/screens/TelegramUpsellMergeDialog.tsx`
- RV1920 · Order-number guard hidden behind siteNumberOf (S)

**BK-183** — `src/components/screens/TrackingScreen.tsx`
- RV1638 · "Received partial" button only for two statuses (S) — *held: needs owner*
- RV1740 · Screen: reload failure shows "could not record"; stale green sentence; report lacks role=status (S)
- 1716 · Receive for failed-delivery parcels (S) — *held: needs owner*

**BK-184** — `src/components/screens/WhatsAppInboxScreen.tsx`
- RV182 · RV182 WhatsApp inbox 5s polling (M) — *held: needs owner*
- RV368 · RV368 WhatsApp inbox real bug (S) — *held: needs owner*
- RV970 · RV970 WhatsApp inbox order number inside Link row (S)

**BK-185** — `src/components/screens/WinbackDaily.tsx`
- RV2486 · RV2486 'agreed' call result does not open offer (S) — *held: needs owner*

**BK-186** — `src/components/screens/finance/`
- RV361 · RV361 finance screen buttons ungated (M) — *held: needs owner*
- RV378 · RV378 mobile finance (M) [money]

**BK-187** — `src/components/screens/finance/CollectionScreen.tsx`
- RV282 · RV282 suspended wallets in collect dialogs (S) [money]
- RV1883 · Failed slice returns 200 shown as green success (S)
- RV1787 · heldBack list not shown in alert (S)

**BK-188** — `src/components/screens/finance/DifferenceActions.tsx`
- RV1635 · No direct link from line to tracking screen (S)

**BK-189** — `src/components/screens/finance/ManualMatching.tsx`
- RV387 · RV387 manual-matching delivered button for failed delivery (S) — *held: needs owner*
- RV514 · RV514 order-number guard misses aliases (S)

**BK-190** — `src/components/screens/finance/MatchingScreen.tsx`
- RV804 · RV804 close-matching button only in Collection screen (S) — *held: needs owner*
- RV1453 · Park all unmatched statement lines at once (M) [money]
- RV1454 · Matching screen sticky headers, search box, filters (M)
- RV1473 · "Open only" filter stays on after last line decided (S)
- RV1474 · Search hint lists fields not in rows of "no statement mentioned" section (S)
- RV1475 · Matched rows don't draw name/phone/address though searchable (S)
- RV1482 · Landline +963 11... not found for 011... (S)
- RV1786 · Approval-settled lines unmarked on matching screen (S)

**BK-191** — `src/components/screens/finance/PartnersSection.tsx`
- RV2516 · RV2516 Earnings screen partners section/windows + stale comment (M) — *held: needs owner*

**BK-192** — `src/components/screens/finance/WalletsScreen.tsx`
- 1844 · Two "New movement" buttons same name (S) — *held: needs owner*
- 1865 · Partner statement reads all delivered orders (M) — *held: needs owner*

**BK-193** — `src/components/screens/tracking/DifferenceDialog.tsx`
- 1993 · Currency from order not statement (S) [money]

**BK-194** — `src/components/shell/`
- RV379 · RV379 mobile finance outside ownership (M) — *held: needs owner*

**BK-195** — `src/components/shell/CommandPalette.tsx`
- RV512 · RV512 command palette copy shortcut (S)

**BK-196** — `src/components/shell/FirstRunTour.tsx`
- RV126 · RV126 first-run tour modal layering (|)

**BK-197** — `src/components/shell/HubTabs.tsx`
- RV121 · RV121 duplicated "Next: X" link (|)

**BK-198** — `src/components/shell/Shell.tsx`
- 1760 · "Infinite white" on matching screen unverified (S) — *held: needs owner*

**BK-199** — `src/components/ui/`
- RV381 · RV381 mobile orders behaviour changes (M) — *held: needs owner*
- RV383 · RV383 ops mobile shared files (S)

**BK-200** — `src/components/ui/BulkDoneMoment.tsx`
- RV1548 · Two Arabic count-noun conventions for orders (S)

**BK-201** — `src/components/ui/Card.tsx`
- RV73 · RV73 CardContent p-0 ignored x21 (M) — *held: needs owner*

**BK-202** — `src/components/ui/DateRange.tsx`
- RV2515 · RV2515 'today' = browser day vs server UTC/store tz (M) — *held: needs owner*

**BK-203** — `src/components/ui/ListToolbar.tsx`
- RV382 · RV382 ListToolbar mobile (S)

**BK-204** — `src/components/ui/Modal.tsx`
- RV354 · RV354 mobile bottom sheet + SecondFactor field (S)

**BK-205** — `src/components/ui/Money.tsx`
- RV501 · RV501 Money size="figure" unused (S) — *held: needs owner*

**BK-206** — `src/components/ui/Toast.tsx`
- RV1584 · Button stays active while paced; failure toast has no timeout (S)

**BK-207** — `src/context/`
- 2101 · 2101 (S) [|]

**BK-208** — `src/context/AppContext.tsx`
- RV520 · RV520 refreshUser empties user on any non-OK (S)
- RV524 · RV524 user fingerprint omits grants (S)
- RV525 · RV525 AppContext refs via passive effect (S)
- RV1342 · refreshUser fetch has no timeout (S)

**BK-209** — `src/hooks/usePagedList.ts`
- RV390 · RV390 usePagedList adoption (L) — *held: needs owner*

**BK-210** — `src/hooks/useRegions.ts`
- RV534 · RV534 useRegions per card (S)

**BK-211** — `src/lib/agent-commission-calc.ts`
- RV2473 · RV2473 calc quality gate differs from DELIVERY_RATE (S) — *held: needs owner*

**BK-212** — `src/lib/agent-scorecard.ts`
- RV2470 · RV2470 scorecard delivery rate != DELIVERY_RATE rule (S) — *held: needs owner*

**BK-213** — `src/lib/ai-provider/`
- RV367 · RV367 export cleanup (S)

**BK-214** — `src/lib/ai-provider/call.ts`
- RV392 · RV392 AI cap remaining (M) — *held: needs owner*

**BK-215** — `src/lib/ai.ts`
- RV393 · RV393 fallback daily summary English/dollar (S) — *held: needs owner*

**BK-216** — `src/lib/analytics-answer.ts`
- RV582 · RV582 AI readers treat cost 0 as not stated (S) [money]
- 1822 · Numbers shift after legacy closeout (S) [money]
- RV2660 · RV2660 third copy of collectedAmount ?? totalAmount rule (S) [money]

**BK-217** — `src/lib/analytics.ts`
- RV180 · RV180 dashboard recomputes all history (L) — *held: needs owner*
- RV545 · RV545 Order.quantity/sellingPrice two meanings (M) — *held: needs owner*
- RV1089 · Range >90 days silently clipped (S)
- 2064 · Analytics SQL aggregation (money calc change) (M) — *held: needs owner*
- RV2559 · RV2559 analytics 7d=8 days, 30d=31 (S) — *held: needs owner*
- RV2659 · RV2659 dashboard commission counts DELIVERED only (S) [money]
- RV2661 · RV2661 more copies of revenue rule must call revenueOf (M) [money]

**BK-218** — `src/lib/api-error.ts`
- RV1322 · apiError maps only AuthBackendDown to 503 (M) — *held: needs owner*

**BK-219** — `src/lib/apps/events.ts`
- RV55 · RV55 order.created for /api/v1 orders (M) — *held: needs owner*
- RV145 · RV145 polled shipping moves emit no order.shipped (M) — *held: needs owner*
- RV2519 · RV2519 media-buyer reply never reaches owner (S) [contract(system7)]

**BK-220** — `src/lib/attendance.ts`
- RV1452 · isReleaseSheDidNotPress is a denylist (S)

**BK-221** — `src/lib/audit-view.ts`
- RV1733 · Audit action shows as "record store" in audit view (S)
- RV1849 · No guard requiring Arabic name for each audit action (S)

**BK-222** — `src/lib/auth.ts`
- RV1162 · Unused ROLE_PERMISSIONS import warning (S)
- 2136 · Full scans on user_sessions/users (S) — *held: needs owner*

**BK-223** — `src/lib/auto-release.ts`
- RV1425 · Hour numbers literal in messages (S)

**BK-224** — `src/lib/batch-barcodes.ts`
- RV961 · RV961 paste ignores courier_send_started_at (|)
- RV963 · RV963 barcode collision check case-sensitive (|)
- RV964 · RV964 overwrite swap of two barcodes (|)
- RV965 · RV965 merchantRef equals other orderNumber (|)

**BK-225** — `src/lib/boot-alarms.ts`
- RV15 · RV15 boot check for swapped encryption key (M) — *held: needs owner*

**BK-226** — `src/lib/call-outcome.ts`
- RV1571 · readingLine prints "rang 0s" (S)

**BK-227** — `src/lib/call-proof-switch.ts`
- 2158 · Call-proof switch flip behaviour (S) — *held: needs owner*
- 2159 · callProofSwitch caches failed read as OFF (S) — *held: needs owner*

**BK-228** — `src/lib/change-request-raise-lines.ts`
- RV468 · RV468 raise->apply cycle tested on pure preview (S)

**BK-229** — `src/lib/clipboard.ts`
- RV516 · RV516 nine raw navigator.clipboard.writeText (S)

**BK-230** — `src/lib/commission-metrics.ts`
- RV302 · RV302 SOURCED_COUNT and DELIVERY_RATE double count (M) [money]
- RV680 · RV680 commission double count by two period rules (S) — *held: needs owner*
- RV942 · RV942 period commission still counts what agent wrote (S) — *held: needs owner*

**BK-231** — `src/lib/commission-payout.ts`
- 1817 · NOT_PAYABLE sentence wrong for legacy-closed orders (S) [money]

**BK-232** — `src/lib/commission.ts`
- RV695 · RV695 commission sale basis lacks deliveryFee at create (S) [money]
- RV940 · RV940 written-by-agent line removed when confirmer has no rule (S) — *held: needs owner*
- RV941 · RV941 rule only on CONFIRMATION_AGENT (S) — *held: needs owner*
- 1816 · Partial index for legacy-closeout activities (S) [migration, money]
- 1892 · Commission lost after undo-delivery then re-delivery (M) — *held: needs owner*
- 1899 · Nightly accrual vs undo race (S) [money]
- 1920 · Commission reversed entry promoted to PAYABLE (M) — *held: needs owner*

**BK-233** — `src/lib/company-settings.ts`
- RV1174 · Rounds key cached 10s per process (S)

**BK-234** — `src/lib/confirmation-queue.ts`
- RV245 · RV245 postponedUntil written without contact-first (S)
- RV336 · RV336 pickNextCandidate ordering not COALESCE (S)
- RV562 · RV562 needsContactFirst binds only holder (S) — *held: needs owner*
- RV563 · RV563 MODERATOR can confirm unheld order (M) — *held: needs owner*
- RV569 · RV569 keepsOwnEntry mismatch (S) — *held: needs owner*
- RV585 · RV585 pullFirstNotice for reservedFor orders (S)
- RV590 · RV590 transfer does not use mayBeHandedAnOrder (S)
- RV591 · RV591 mayBeHandedAnOrder demands confirmation.pull (S) — *held: needs owner*
- RV592 · RV592 mayBeHandedAnOrder omits orders.contact_log (S)
- RV742 · RV742 pullNextOrder status log previousValue null (S)
- RV744 · RV744 queue conditions written as spread then override (S)
- RV746 · RV746 no end-to-end test of pullNextOrder with reservation filter (S)
- RV550 · RV550 reservation holds for capped/on-leave agent 24h (S) — *held: needs owner*
- RV552 · RV552 reserveReturningCustomers runs on every read (S)
- RV554 · RV554 reservation not rechecked after permission/store change (S)
- RV701 · RV701 previously worked order returned to queue not reserved (M) — *held: needs owner*
- RV702 · RV702 customer lock held to end of tx (S)
- RV704 · RV704 own-entry order does not reserve other customer orders (S) [order-creation]
- RV705 · RV705 reservedMessage wording (S)
- RV710 · RV710 reservation write lacks claimHistory none guard (S)
- RV715 · RV715 13s is not a hard request limit (S)
- RV717 · RV717 pull holds DB connection up to 10s (M)
- RV951 · RV951 returning-customer reserve reads free slots outside tx (S)
- RV952 · RV952 ENTRY_CAP_FULL_MESSAGE wording (S)
- RV953 · RV953 reservation race over cap by one (S)
- RV954 · RV954 atCap branch in pullNextOrder untested (S)
- RV956 · RV956 reservation does 4 ownedCounts queries per employee per poll (S)
- RV957 · RV957 holdEndsInBatch edge cases (S)
- RV1176 · Conditional rounds release does not re-check attempts/postponedUntil (S)
- RV1177 · Sweep cursor advances past page end after limit (S)
- RV1178 · Theoretical lock-order deadlock rounds-release vs pull (S)
- RV1360 · 90-min release write doesn't re-check "no attempt" (S)
- RV1666 · Idle release doesn't clear lockedById (S)
- RV1667 · Release doesn't bump version (S)
- RV1411 · Release R1b reads date even when follow-up resolved (S)
- RV1415 · pickNextCandidate now 4 queries (S) — *held: needs owner*
- RV1418 · Release write guard doesn't re-check attempts (S)
- RV1500 · Pull pace column on supervisor board (S)
- RV1501 · Pull pace limit hardcoded (40/h) (M) — *held: needs owner*
- RV1522 · Twin-unhold step copied in three places (M)
- RV1551 · 500-order read done twice per pull when rounds on (S) — *held: needs owner*
- RV1582 · Pull pace soft limit (no per-agent lock) (S)
- RV1585 · Minor: pace refusal vs QUEUE_EMPTY order; doc line; clock source; recentPullTimes no take (S)
- RV1442 · assignedToId survives auto-release (S)
- 1801 · waitingBreakdown double count query (S) — *held: needs owner*
- 2156 · Retry ordering behind new orders (S) — *held: needs owner*
- 2185 · Idle-released order returns at top of 4a (S) — *held: needs owner*
- 2198 · Residual: waitingByPlan load (S) — *held: needs owner*
- 2199 · Promise query heavy (M) — *held: needs owner*
- 2216 · waitingByPlan per poll cost (S) — *held: needs owner*

**BK-235** — `src/lib/confirmed-twin.ts`
- RV605 · RV605 twin window 72h computed from click/createdAt (S) — *held: needs owner*
- RV606 · RV606 "same product" read written twice (S)
- RV607 · RV607 advisory lock untested on real Postgres (S) — *held: needs owner*
- RV609 · RV609 "really another order" acknowledgement unrestricted (S) — *held: needs owner*
- RV610 · RV610 guard only on confirm (S)
- RV611 · RV611 replacement/winback confirmed never counted as twin (S) — *held: needs owner*
- RV612 · RV612 twin question then VERSION_CONFLICT (S)

**BK-236** — `src/lib/couriers/apply-event.ts`
- RV642 · RV642 outForDeliveryAt rule inconsistent (S) — *held: needs owner*
- RV1670 · Courier word not withdrawn when status moves forward (M)
- RV1730 · "Delivered" word not withdrawn when courier moves forward (M) [money]
- RV1701 · keepWhatTheCourierSaid query lacks companyId (S)

**BK-237** — `src/lib/couriers/courier-said-read.ts`
- RV1671 · Old courier word persists after courier transfer (S)
- RV1731 · Courier word not tied to parcel trip (M) — *held: needs owner*

**BK-238** — `src/lib/couriers/dispatch.ts`
- RV391 · RV391 stale line references after moves (S)
- RV602 · RV602 dispatch with null provider reads all companies (S)
- RV722 · RV722 dispatchInChunks continues after NO_ORIGIN_ADDRESS (S)
- RV723 · RV723 NO_ORIGIN_ADDRESS vs ALREADY_SENT (S)

**BK-239** — `src/lib/couriers/logestechs.ts`
- RV143 · RV143 LogesTechs transition order (M) — *held: needs owner*
- RV287 · RV287 Basha company-id header inferred (S) — *held: needs owner*

**BK-240** — `src/lib/couriers/places.ts`
- RV601 · RV601 real city id of another governorate wins silently (S) — *held: needs owner*

**BK-241** — `src/lib/couriers/words.ts`
- RV1632 · Misspelled/variant partial phrases read as unknown (S)
- RV1637 · Courier word with invisible/direction chars read unknown (M) [money]

**BK-242** — `src/lib/customer-identity.ts`
- RV276 · RV276 short phone merges different customers (M) [customer-data order-creation]

**BK-243** — `src/lib/customer-risk.ts`
- RV152 · RV152 previous-order lines from all stores (M) — *held: needs owner*

**BK-244** — `src/lib/daily-series.ts`
- RV2528 · RV2528 daily-series may lack index on confirmedAt/deliveredAt (S) — *held: needs owner*

**BK-245** — `src/lib/delivery-attempts.ts`
- RV320 · RV320 collection shortfall policy (L) — *held: needs owner*

**BK-246** — `src/lib/delivery-undo.ts`
- 1924 · delivery-undo reverseForOrder only when found (S) [money]

**BK-247** — `src/lib/finance-workflow.ts`
- 1830 · SETTLED writers now four (S) [money]

**BK-248** — `src/lib/geo-context.ts`
- 1736 · Geo cookie 30d vs 365d session (S) — *held: needs owner*

**BK-249** — `src/lib/geo-removal.ts`
- RV2492 · RV2492 leads table no FK, blocks store delete, no retention policy (S) — *held: needs owner*

**BK-250** — `src/lib/geo-schemas.ts`
- RV1595 · Settings still accept calendars with no working time (remainder) (S)

**BK-251** — `src/lib/guard-source.ts`
- RV581 · RV581 costing guard bypass (S)

**BK-252** — `src/lib/hand-link.ts`
- RV761 · RV761 hand-link locks row before company check (S)
- RV763 · RV763 link refusal sentence stale (S)
- RV765 · RV765 logAudit after link tx (S)

**BK-253** — `src/lib/held-flow.ts`
- 1938 · Held-flow thresholds uncalibrated (S) — *held: needs owner*

**BK-254** — `src/lib/intake-filter.ts`
- 2235 · Phone without + / 00 stored as separate customer (M) — *held: needs owner*
- RV2461 · RV2461 sweepIntake rescans unmarked orders (S) [migration(if index/column)]
- RV2513 · RV2513 index on order_activities (orderId, action) (M) — *held: needs owner*

**BK-255** — `src/lib/integration-settings.ts`
- RV2524 · RV2524 encryption keys/URLs stay in env (S) [secret]

**BK-256** — `src/lib/intelligence.ts`
- RV70 · RV70 stale statements OPEN never occurs (S) — *held: needs owner*
- RV800 · RV800 open-statements alert never fires (S)

**BK-257** — `src/lib/jobs/definitions/pull-ad-spend-night.ts`
- RV2510 · RV2510 ad spend pulled twice/day, as_of up to 18h old (S) — *held: needs owner*

**BK-258** — `src/lib/jobs/definitions/release-stale-claims.ts`
- RV1420 · Release job runs in 5s default transaction (S)

**BK-259** — `src/lib/jobs/definitions/sync-courier-status.ts`
- RV1611 · RETURN_REQUESTED parcels not polled (M) — *held: needs owner*
- RV1471 · courierSendsStatus sentence omits conditions (S)

**BK-260** — `src/lib/jobs/runner.ts`
- RV324 · RV324 stale runner comment (S)

**BK-261** — `src/lib/kpi-figure.ts`
- RV500 · RV500 KPI figure size follows char count not card width (S)
- RV503 · RV503 figureText guesses (S)

**BK-262** — `src/lib/label-sheet.ts`
- RV750 · RV750 short waybill (40-42mm) squeezes receiver (S)
- RV751 · RV751 barcode stretched to full width (S)
- RV752 · RV752 thermal printer hint condition (S)
- RV757 · RV757 small-label side margin (S)
- RV758 · RV758 100x100 waybill unused height (S) — *held: needs owner*
- RV760 · RV760 COD amount overflow at 40mm (S) [money]
- RV1100 · Thermal label: spare space on 1-item order (S) — *held: needs owner*
- RV1101 · Label glyph-width calc measured on Tahoma (S) — *held: needs owner*
- RV1106 · SYP amounts on 60-75x50 labels (S)
- RV1107 · Arabic bold width estimate 0.6em too cautious (S) — *held: needs owner*
- RV1472 · "One round" print true only up to 50 waybills (S)
- RV2676 · RV2676 base label still says 'and N other items', trims address (S) — *held: needs owner*
- RV2734 · RV2734 custom templates do not fit 70x70 paper (M) — *held: needs owner*

**BK-263** — `src/lib/legacy-closeout-picked.ts`
- 1829 · Statement-named orders cannot be hand-closed (M) — *held: needs owner*

**BK-264** — `src/lib/loss-analysis.ts`
- RV491 · RV491 loss-analysis blames OUR_DATA (S)
- 2203 · Residual: merged "closed without answer" row (S) — *held: needs owner*

**BK-265** — `src/lib/manual-statement.ts`
- RV318 · RV318 final-lock screen text promises dead end (M) [money]
- RV806 · RV806 manual statement close re-matches and refuses on new question (S) [money]
- RV812 · RV812 manual statement lost "second look" before money (M) — *held: needs owner*

**BK-266** — `src/lib/match-integrity.ts`
- 1832 · HAND_COLLECTED_NOTE inaccurate for closed orders (S) [money]

**BK-267** — `src/lib/mission-card.ts`
- RV122 · RV122 supervisor todo sentence (|)

**BK-268** — `src/lib/nav-arrangement-store.ts`
- RV155 · RV155 nav arrangement keyed by role name (|)

**BK-269** — `src/lib/no-answer-cadence.ts`
- 2188 · Early press on PROMISE card (S) — *held: needs owner*

**BK-270** — `src/lib/no-answer-rounds.ts`
- RV1424 · No boundary test for >= in re-pull branch (S)
- RV1598 · 15-min window counts any employee's line; rounds counts holder's (S)
- RV1520 · Return pile "nobody reached" = isReaching not literal NO_ANSWER_RESULTS (S) — *held: needs owner*
- RV1541 · Rounds constants not company-configurable (M) — *held: needs owner*

**BK-271** — `src/lib/no-answer-watch.ts`
- RV1190 · "Taken on the line" column in no-answer panel (M)
- RV1080 · "Stuck" counts postponed-to-future orders (S) — *held: needs owner*

**BK-272** — `src/lib/notify.ts`
- RV665 · RV665 other order notifications lack orderId (S)
- RV666 · RV666 whoMayOpenOrder one query per scope recipient (S)
- RV668 · RV668 new-order notice link order (S)
- RV673 · RV673 notification audience path untested (S)
- RV674 · RV674 whoMayOpenOrder companyId untested (S)
- RV675 · RV675 new-order notice not sent to supervise without orders.view (S)
- RV681 · RV681 two notifications for create-and-confirm-now (S)

**BK-273** — `src/lib/offer-ceiling.ts`
- RV217 · RV217 ceiling with over-precise base price (S) [money]

**BK-274** — `src/lib/offer-line-price.ts`
- RV424 · RV424 duplicate "line sold on this offer" test (S) [money]

**BK-275** — `src/lib/offers.ts`
- RV205 · RV205 removing after-order flag re-lists capped offer (S)
- RV222 · RV222 offer cap refusal phrasing (S)
- RV251 · RV251 marking another offer post-order clears first (M) [money]
- RV255 · RV255 gift refusal advises removing flag (S) [money]
- RV260 · RV260 backOnSale measures status only (S) [money]

**BK-276** — `src/lib/order-edit-facts.ts`
- RV400 · RV400 edit preview vs reservation (M) — *held: needs owner*
- RV401 · RV401 KEEP_UNIT loses/gains a fils (M) [money]
- RV402 · RV402 edit preview leaks stock state (S) — *held: needs owner*
- RV403 · RV403 edit preview edge cases (M) [money]

**BK-277** — `src/lib/order-entered-by.ts`
- RV662 · RV662 write doors accept moderatorId not createdById (S)

**BK-278** — `src/lib/order-line-apply.ts`
- RV467 · RV467 identical lines give stuck LINES_STALE (M)
- RV476 · RV476 duplicate phone check mismatch (S)
- RV580 · RV580 line edit re-estimates cost by units (M) [money]

**BK-279** — `src/lib/order-line-edit.ts`
- RV464 · RV464 snapshot.stock/warnings/door unread (S)
- RV472 · RV472 decider not named by customer card (S)

**BK-280** — `src/lib/order-migration.ts`
- RV530 · RV530 replacement/migrated orders skip region gate (S) [order-creation]

**BK-281** — `src/lib/order-outcome.ts`
- RV128 · RV128 "ملغي" spelling in order-outcome (S) — *held: needs owner*

**BK-282** — `src/lib/order-ref.ts`
- RV345 · RV345 public order creation gaps (M) — *held: needs owner*
- 2060 · Order number scan and retry loops (L) — *held: needs owner*

**BK-283** — `src/lib/order-reservation.ts`
- RV1053 · "Day off" leave flag (M) — *held: needs owner*

**BK-284** — `src/lib/order-timeline.ts`
- RV1570 · order timeline queries call_helper_readings by orderId with no index (S) — *held: needs owner*
- RV1577 · Readings table has two readers; no guard against third (S) — *held: needs owner*
- RV1578 · Phone-clock ordering in timeline (S)
- RV1579 · Timeline 500 if readings table missing (S)
- RV1580 · Call duration visible to all who open order log (S) — *held: needs owner*
- RV1581 · Cosmetic: slice(-5), counter, stale comment (S)
- RV1702 · orderTimeline queries order_activities without company (S)

**BK-285** — `src/lib/palette-intel.ts`
- RV86 · RV86 fourth product-scope copy (|)

**BK-286** — `src/lib/parcel-tracking/bulk-deliver.ts`
- RV1737 · Confirm sentence "no amount written" too broad (S) [money]

**BK-287** — `src/lib/parcel-tracking/deliver-many.ts`
- RV1739 · Approved-not-applied change request not a refusal reason in bulk (S)
- 1718 · deliveredAt is click time (M) — *held: needs owner*
- 1720 · Bulk receive limited to current page (M) — *held: needs owner*
- 1721 · Bulk receive speed unmeasured (S) — *held: needs owner*

**BK-288** — `src/lib/parcel-tracking/difference.ts`
- 1914 · settlement_matches read load (S) — *held: needs owner*
- 1991 · Difference read uses 20k IN list (M) — *held: needs owner*

**BK-289** — `src/lib/parcel-tracking/list.ts`
- RV1618 · Courier-said read pulls all parcels (20000) with metadata (M) — *held: needs owner*
- RV1673 · Said-lines query runs even with no linked courier (S)
- RV1674 · No cap on said-lines per parcel (S)
- RV1720 · No test for non-Error rejection in readSaidLines (S)
- RV1721 · No test pins acks newest-first (S)
- RV1722 · Log line carries full Prisma error.message (S)
- RV1723 · Log wording when another read failed first (S)
- RV1703 · Failed said-read renders list without badges silently (S)

**BK-290** — `src/lib/partial-delivery.ts`
- RV1642 · Guide lacks "re-run matching" after received-partial (S) [money]
- RV1732 · Single-door recordPartialDelivery takes no row lock (M) [money]
- 1922 · Add-on units missing from expectedBackTotal (M) [money]

**BK-291** — `src/lib/partner-statement-core.ts`
- 1864 · Stopped partner shows fully "broken on" (M) — *held: needs owner*

**BK-292** — `src/lib/partner-statement.ts`
- 1968 · Partner statement per-store (M) — *held: needs owner*
- RV2625 · RV2625 partner statement profit moves with estimatedCostOfGoods (S) — *held: needs owner*
- RV2662 · RV2662 withdrawals counted from start, profit from first statement day (M) — *held: needs owner*

**BK-293** — `src/lib/penalty-service.ts`
- RV1450 · ABSENT penalty never proposed for fully absent day (M) — *held: needs owner*

**BK-294** — `src/lib/per-line-settlement-words.ts`
- RV1846 · Confirm sentence omits biggest effect (in-transit becomes delivered) (S) [money]
- RV1882 · Time-stop sentence says "or settles at close" but close is unguarded (S)

**BK-295** — `src/lib/phone-rules.ts`
- RV450 · RV450 waNumber with +code under 11 digits (S) [customer-data]
- RV451 · RV451 short international numbers locked to store country (S)
- RV452 · RV452 waNumber leading zero doubles country code (S)

**BK-296** — `src/lib/pii-access.ts`
- RV784 · RV784 agent desk counts customer-data handed out (S) [customer-data]

**BK-297** — `src/lib/pii-alert.ts`
- RV1422 · BULK_VIEW_RECORDS=700 weakens mass-read alert elsewhere (S) — *held: needs owner*
- RV1426 · Stale comment in pii-alert (S)

**BK-298** — `src/lib/post-order-offer.ts`
- RV268 · RV268 add-on token lifetime vs timeout (S)
- RV897 · RV897 post-order add-on cost not estimated at acceptance (S) [money]

**BK-299** — `src/lib/postponed-filters.ts`
- RV1085 · Due promises read nextFollowUpAt only (S)

**BK-300** — `src/lib/prep-edit.ts`
- RV1481 · Edit explainer omits limits (S)

**BK-301** — `src/lib/product-categories.ts`
- RV92 · RV92 category rules table tuned to 35 products (|)

**BK-302** — `src/lib/product-fixed-cost.ts`
- RV894 · RV894 unitCostsOf averages across company not store (S) [money]
- RV895 · RV895 replacement/zone-change/swap box B1 flaw (M) [money order-creation]

**BK-303** — `src/lib/profit-to-date.ts`
- 1862 · Net profit uses delivered revenue not collected (M) — *held: needs owner*
- 1969 · Net profit rounded to 2 decimals for 3-decimal currencies (S) [money]
- 2054 · Wallets and profit-to-date load (M) [money]
- 2065 · profitToDate as SQL sum (M) — *held: needs owner*

**BK-304** — `src/lib/public-order.ts`
- RV1110 · totalAmount lacks delivery fee until shipment (M) [money, order-creation]

**BK-305** — `src/lib/queue-health.ts`
- RV2493 · RV2493 7-day auto-close not built (M) — *held: needs owner*

**BK-306** — `src/lib/queue-recalibration.ts`
- RV2494 · RV2494 best call hour does not drive retry time (Q85) (M) — *held: needs owner*

**BK-307** — `src/lib/rate-limit.ts`
- RV355 · RV355 in-memory rate limiters (L) — *held: needs owner*
- RV1194 · In-memory search rate limit (20/10min) (S)
- RV1202 · In-memory duplicate-send block (S)
- RV1266 · In-memory attempt limits for pair/read doors (S)

**BK-308** — `src/lib/replacement-order.ts`
- RV2503 · RV2503 replacement order drops metaCampaignId/externalLandingPageId/cookies (S) — *held: needs owner*
- RV2624 · RV2624 replacement order not stamped to warehouse (M) [order-creation]
- RV2711 · RV2711 parcel swap to variant product not recorded on order_item_variants (M) [order-creation]

**BK-309** — `src/lib/return-no-answer-pile.ts`
- RV1594 · Return button doesn't say how many held back by guard (M)
- RV1523 · Return doesn't clear edit lock (S)

**BK-310** — `src/lib/return-receipt.ts`
- RV2712 · RV2712 add-on units from pre-fix returns still reserved (M) — *held: needs owner*
- RV2714 · RV2714 desk counts by line not variant (M) — *held: needs owner*

**BK-311** — `src/lib/settlement-decisions.ts`
- RV764 · RV764 IN_FLIGHT includes READY_FOR_PICKUP (S) — *held: needs owner*
- RV816 · RV816 exclusion ignores settlementStatus (S) [money]
- RV1630 · Order DELIVERED but courier says partial: no guard (M) — *held: needs owner*
- RV1633 · Old ACCEPTED_COURIER decision on partial line still ships whole (M) [money]

**BK-312** — `src/lib/settlement-difference.ts`
- 1980 · differencesByPerson rounds to 2 decimals (S) [money]

**BK-313** — `src/lib/settlement.ts`
- RV284 · RV284 statement line vs manual collection (M) [money]
- RV289 · RV289 first-line-in-file ordering (M) [money migration]
- RV290 · RV290 stuck statement rows never rematched (M) [money]
- RV292 · RV292 matchedBy=MANUAL never written (S)
- RV307 · RV307 statement blank amount saved as 0 (S) [money]
- RV801 · RV801 zero line put "under review" by hand counts as mentioned (M) [money]
- RV802 · RV802 zero line without courier word on returns-section order (M) [money]
- RV813 · RV813 courier claim not shown until matching closes (M) [money]
- RV814 · RV814 asymmetry on close-matching pauses (S) — *held: needs owner*
- RV815 · RV815 returns-section closed order overwritten by close (S) [money]
- RV1457 · Empty receiver-phone cell falls back to raw row (S)
- RV1634 · MATCHED line with partial word and full amount closes as full delivery (M) — *held: needs owner*

**BK-314** — `src/lib/shipment-cancel.ts`
- RV1480 · "Parcel in your hands?" asked for every packed parcel (S)

**BK-315** — `src/lib/shipping-workflow.ts`
- RV1470 · "Won't go back" in out-for-delivery sentence vs orders.unlock bypass (S)

**BK-316** — `src/lib/shortfall.ts`
- RV321 · RV321 shortfall follow-ups (M) [money]

**BK-317** — `src/lib/sign-in.ts`
- 1742 · Owner = SUPER_ADMIN role not account (M) — *held: needs owner*
- 1744 · 5 year-long owner sessions (S) — *held: needs owner*

**BK-318** — `src/lib/statement-close.ts`
- RV1831 · Two statements naming same clean order differ in collectedAmount/outcome (M) — *held: needs owner*
- RV1832 · Stock draw at approval vs close changes batch/cost per order (M) [money]
- RV1834 · Step holds row locks for seconds with no lock_timeout (M) [money]
- RV1880 · Time guard uses Date.now (wall clock) (S)
- RV1881 · Guard decides before slice only (M) [money]
- RV1886 · settleCleanLines not yet run on real statement (remainder) (M) — *held: needs owner*
- RV1780 · Auto-close matching when last open line decided (M) — *held: needs owner*
- RV1783 · Stock draw split between approval and close (S) [money]
- RV1784 · EARLY_STEP_CAP (300) is estimate not measurement (S) — *held: needs owner*
- RV1788 · Step swallows unexpected errors (S) [money]
- RV1852 · Slice size fixed at 25 regardless of item count (M)
- RV1853 · lock_timeout per wait not per slice (S)
- RV1854 · Step doesn't report elapsedMs (S)
- RV1855 · Rows the claim didn't take stay unmarked, eat cap each time (M) [migration, money]
- 1944 · Exchange-order commission payable (L) — *held: needs owner*
- 2059 · Statement close thousands of queries (L) [money]

**BK-319** — `src/lib/statement-exclusion.ts`
- RV1456 · Zero "returned" line with no order blocks approval (S) — *held: needs owner*

**BK-320** — `src/lib/statement-line-reading.ts`
- RV766 · RV766 phone read from non-phone column (S)
- RV767 · RV767 amount-equal cell stripped from courier note (S)

**BK-321** — `src/lib/statement-search.ts`
- 1998 · Statement search performance unmeasured (M) — *held: needs owner*

**BK-322** — `src/lib/stock-consumption.ts`
- RV385 · RV385 STOCK_SHORT_AT_DELIVERY unread (M) — *held: needs owner*
- RV890 · RV890 old imported orders never costed at delivery (S) — *held: needs owner*
- RV2630 · RV2630 cross-currency transfer costs summed without conversion (S) — *held: needs owner*
- RV2669 · RV2669 distributed store: parcels leave without warehouse (M) — *held: needs owner*
- RV2715 · RV2715 damaged cost attributed to line with good units (M) — *held: needs owner*

**BK-323** — `src/lib/stock-count-door.ts`
- RV1499 · Test gaps: local subtraction, UncostedSurplus message, GET handler 500 (S)

**BK-324** — `src/lib/superseded.ts`
- RV304 · RV304 superseded test only regex (S)

**BK-325** — `src/lib/team-performance.ts`
- RV1491 · Two definitions of "first action" (S)
- 1932 · "Pull" counted two ways (S) — *held: needs owner*

**BK-326** — `src/lib/telegram/`
- RV872 · RV872 storeless telegram messages visible to telegram.manage (S) — *held: needs owner*
- RV875 · RV875 telegramStoreWhere untested (S)

**BK-327** — `src/lib/telegram/holds.ts`
- RV1902 · Telegram hold has no clock (M)
- RV1908 · GET /api/telegram/messages writes (releaseExpiredHolds) (M) [order-creation]

**BK-328** — `src/lib/telegram/inbound.ts`
- RV279 · RV279 ESLint warnings in telegram inbound (S)
- RV560 · RV560 telegram deliveryIncluded input dead (S) — *held: needs owner*
- RV1911 · Partner search contains + take 20 (S)

**BK-329** — `src/lib/telegram/labeled-order.ts`
- RV1918 · Wrong/stale docs and comment (S)

**BK-330** — `src/lib/telegram/order-creation.ts`
- RV278 · RV278 dead 7-line parser code in telegram (S)
- RV1905 · Upsell line has empty offerId (M) [order-creation]
- RV1906 · Base-offer discount spread across both lines (M) — *held: needs owner*

**BK-331** — `src/lib/telegram/owner-commands.ts`
- RV2518 · RV2518 'allowed' source_chat not implemented (S) — *held: needs owner*

**BK-332** — `src/lib/telegram/review-reasons.ts`
- RV1919 · UPSELL_QUANTITY_INVALID should be retry:false (S)

**BK-333** — `src/lib/telegram/targets.ts`
- RV2520 · RV2520 TELEGRAM_OWNER_CHAT_ID/PEOPLE_CHATS still from env (S) [secret/config]

**BK-334** — `src/lib/transfer-rate.ts`
- 1673 · Same-currency cross-country rounding (S) [money]

**BK-335** — `src/lib/transit.ts`
- RV294 · RV294 IN_FLIGHT_STATUSES duplicated (S)

**BK-336** — `src/lib/twins-follow-the-pull.ts`
- RV1668 · IN_PROGRESS returning twin not held for puller (S)
- RV1504 · Pace count read without lock (S)

**BK-337** — `src/lib/v1/attribution.ts`
- RV301 · RV301 media-buyer double counts replaced order (M) — *held: needs owner*
- RV2505 · RV2505 no door to edit attribution of existing orders (last 7 days unfilled) (M) — *held: needs owner*
- RV2509 · RV2509 attribution door 422 vs contract 400; ad-spend 400 (S) — *held: needs owner*

**BK-338** — `src/lib/v1/notify.ts`
- RV2522 · RV2522 notify customer-data detector heuristic (S) [customer-data]

**BK-339** — `src/lib/v1/order-intake.ts`
- RV59 · RV59 delivery_fee not written (S) — *held: needs owner*

**BK-340** — `src/lib/variant-stock.ts`
- RV2713 · RV2713 variant returns before fix not corrected (S) — *held: needs owner*

**BK-341** — `src/lib/wallet-look.ts`
- 1685 · Default wallet colour collisions (S) — *held: needs owner*

**BK-342** — `src/lib/wallets.ts`
- 2119 · Reverse-movement multi-leg transfer (S) [money]
- 2121 · reverseMovement allows suspended wallet (S) [money]

**BK-343** — `src/lib/whatsapp/inbound.ts`
- RV1198 · Template quick-reply buttons change order status (L) — *held: needs owner*

**BK-344** — `src/lib/work-first.ts`
- RV1559 · workFirstGate ignores role (S) — *held: needs owner*
- 2180 · Any attempt after promise date clears PROMISE (S) — *held: needs owner*

**BK-345** — `src/lib/xlsx-writer.ts`
- RV1050 · RV1050 Excel export of orders list (M) — *held: needs owner*

## Items with no verified owned file (need scoping before they become rows)

741 items: the backlog describes the work but names no file that exists in the repo (a screen by name, a new file to create, a doc, a data task). Not rows. Held = needs owner decision or production check.

| Item | Title | Flags | Size |
|---|---|---|---|
| RV1 | RV1 override-claim screen | — | | |
| RV2 | RV2 CallLog vs OrderContactAttempt | — | | |
| RV9 | RV9 force password change on first login | — | | |
| RV10 | RV10 recovery codes screen | — | | |
| RV12 | RV12 C3 route evidence is text-match | — | | |
| RV17 | RV17 2FA status on staff page | — | | |
| RV18 | RV18 password123 in git history | owner-decision | L |
| RV26 | RV26 CONFIRMATION_SUPERVISOR lacks orders.contact_log | owner-decision | S |
| RV28 | RV28 useOrderOwnership 409 mapping | — | | |
| RV29 | RV29 migration scope ALL_COMPANY | migration | S |
| RV30 | RV30 grant covers only role tables | — | | |
| RV31 | RV31 export-selected button untested | — | | |
| RV40 | RV40 wrong header comment in key-shaped test | — | | |
| RV44 | RV44 multi-line confirmed order line edit | order-creation | M |
| RV45 | RV45 unit price edit from lines card | money | M |
| RV48 | RV48 add-product legacy door gate | owner-decision order-creation | S |
| RV57 | RV57 complements always empty | owner-decision | L |
| RV58 | RV58 /api/v1 money decimals | owner-decision money | S |
| RV60 | RV60 orders/attribution endpoint | owner-decision | S |
| RV61 | RV61 route.ts importing route.ts crashes Turbopack | — | | |
| RV74 | RV74 product image thumb buttons on touch | owner-decision | M |
| RV76 | RV76 products.view vs inventory.view | owner-decision | S |
| RV77 | RV77 sidebar rows 52px | owner-decision | S |
| RV80 | RV80 customers list pager | — | | |
| RV83 | RV83 returns sort order | owner-decision | S |
| RV85 | RV85 LEAN_CAP 20000 | — | | |
| RV90 | RV90 old manual gift orders | money prod-check owner-decision | M |
| RV95 | RV95 quoted-names check uses union source | owner-decision | M |
| RV100 | RV100 rateTone differs | owner-decision | S |
| RV101 | RV101 KIND_AR spellings | owner-decision | S |
| RV102 | RV102 undo after delete | migration owner-decision | L |
| RV105 | RV105 manual tab needs 3 permissions | owner-decision money | S |
| RV106 | RV106 telegram under-review msgs / import product picker | owner-decision order-creation | L |
| RV107 | RV107 DifferencesByPerson ignores manual collection | money migration owner-decision | M |
| RV108 | RV108 statement line "not ours" cannot be linked | — | S |
| RV109 | RV109 courier custody card link | — | S |
| RV110 | RV110 manual tab lacks partial delivery | owner-decision | S |
| RV115 | RV115 three loading-screen panels | owner-decision | M |
| RV116 | RV116 Layl primary contrast 4.48:1 | owner-decision | S |
| RV117 | RV117 no 5:1 sidebar header strip for Layl | owner-decision | S |
| RV118 | RV118 Layl door veil tuned by maths not eyes | — | | |
| RV125 | RV125 source-text tests | — | | |
| RV129 | RV129 conflicting button vocab | owner-decision | M |
| RV133 | RV133 Ctrl+K palette misses 2 screens | owner-decision | S |
| RV134 | RV134 discount alerts / prepare+ship stages | migration owner-decision | M |
| RV160 | RV160 accountant cannot see own commission payouts in audit | owner-decision | S |
| RV162 | RV162 wallet txs show salaries to cashbox holders | owner-decision money | M |
| RV168 | RV168 sensitive-settings buttons not gated | — | | |
| RV194 | RV194 transfer keeps old assignedToId | — | S |
| RV195 | RV195 unassign confirmed order keeps reservation | order-creation | M |
| RV196 | RV196 reserve-by-number door open to moderator | — | S |
| RV197 | RV197 shipping section error for no orders.view | — | S |
| RV198 | RV198 transfer requires orders.view | — | S |
| RV199 | RV199 grant button defaults to all company | — | S |
| RV204 | RV204 moderator default role settings | — | S |
| RV214 | RV214 old discount test hand-written sentence | — | S |
| RV215 | RV215 offer-price guard misses aliases | — | S |
| RV218 | RV218 quick-generate tiers round to whole currency | money | S |
| RV219 | RV219 offer endsAt never sent | money | S |
| RV220 | RV220 product dialog step 0.01 in dinar | money | S |
| RV221 | RV221 offers card tests only in dinar | — | S |
| RV223 | RV223 no guard on other base-price doors | — | S |
| RV224 | RV224 raw base price next to formatted number | — | S |
| RV225 | RV225 tap-safe check misses fields | — | S |
| RV243 | RV243 offer orders discount on lines only | money | M |
| RV244 | RV244 line save does not recompute estimatedCostOfGoods | money | S |
| RV246 | RV246 test passes on 500 | — | S |
| RV247 | RV247 ORDER_UPDATED line-save row names no field | — | S |
| RV253 | RV253 post-order badge on stopped/expired offer | — | S |
| RV280 | RV280 old review messages not reprocessed | prod-check · held | S |
| RV285 | RV285 courier collection typed settlement/other | money | S |
| RV288 | RV288 deferred reviews | owner-decision | M |
| RV295 | RV295 shipping-days column shows "/ delay limit" for delivered | — | S |
| RV296 | RV296 tracking buttons ungated | — | S |
| RV299 | RV299 "I told them" on parcel still on trolley | — | M |
| RV315 | RV315 manual link gaps | money customer-data | M |
| RV316 | RV316 parcel swap gaps | money owner-decision | L |
| RV319 | RV319 PENDING_COLLECTION without claim | money owner-decision | S |
| RV327 | RV327 TRUST_PROXY_HOPS | prod-check owner-decision | S |
| RV328 | RV328 wallet reversal leaves original record | money | M |
| RV329 | RV329 old pre-#77 data awaiting decision | money prod-check owner-decision | M |
| RV333 | RV333 custody gaps | money migration owner-decision | L |
| RV334 | RV334 store expenses | money prod-check owner-decision | M |
| RV335 | RV335 wallets in different currencies summed | money owner-decision | M |
| RV340 | RV340 "own server" OpenAI-compatible AI option | customer-data-to-model owner-decision | M |
| RV341 | RV341 AI LOCAL definition limits | customer-data-to-model owner-decision | M |
| RV344 | RV344 readableMetadata expects object | — | S |
| RV346 | RV346 rawPhone/Customer.country | customer-data prod-check owner-decision | M |
| RV348 | RV348 conversions card wording + TikTok browser test | prod-check · held | S |
| RV357 | RV357 team/log lists not clickable | — | M |
| RV362 | RV362 PR-14 design notes | money owner-decision | M |
| RV363 | RV363 PR-7 follow-ups | owner-decision | M |
| RV364 | RV364 mobile visual check BulkBar/CampaignsBoard | — | S |
| RV372 | RV372 PR-8 visibility | customer-data owner-decision | M |
| RV396 | RV396 two timeline rows per prep edit | — | S |
| RV397 | RV397 address/qty edit on parcel with courier barcode | owner-decision prod-check | S |
| RV398 | RV398 hide qty step for complex orders | — | S |
| RV417 | RV417 old PENDING cancels show dash for reason | — | S |
| RV440 | RV440 old orders with approved discount alone | money prod-check owner-decision | M |
| RV473 | RV473 bulk preview check | — | S |
| RV474 | RV474 flat old request in decider queue unchecked | order-creation | M |
| RV522 | RV522 no guard for written-but-unread loading flags | — | S |
| RV523 | RV523 header counts/notifications stale | — | M |
| RV510 | RV510 phone not shown on postponed/new shipments/returns | owner-decision customer-data | S |
| RV490 | RV490 exemption unlocks pull gates | owner-decision | M |
| RV531 | RV531 confirmed orders without region before rule | prod-check owner-decision | S |
| RV543 | RV543 orders whose columns drifted from lines | money prod-check owner-decision | M |
| RV561 | RV561 orders confirmed without holder | prod-check owner-decision | S |
| RV594 | RV594 FOLLOW_UP_AGENT handoff of postponed | prod-check owner-decision | S |
| RV603 | RV603 number input with invalid text clears stored id | — | S |
| RV893 | RV893 old telegram orders keep latest-batch cost | money prod-check owner-decision | S |
| RV900 | RV900 picked-file POST untested | customer-data | S |
| RV901 | RV901 POST reads body before requireContext | — | S |
| RV904 | RV904 selected reset per load untested | — | S |
| RV769 | RV769 "not linked again" sentence | — | S |
| RV805 | RV805 statement status word "approved" while matching open | — | S |
| RV740 | RV740 orders pulled again after reject/cancel still in queue | prod-check owner-decision | S |
| RV743 | RV743 responsibility box empty button row | — | S |
| RV745 | RV745 button and door disagree on "closed" | — | S |
| RV748 | RV748 employee cannot undo wrong confirm | owner-decision | M |
| RV553 | RV553 all-company scope can open held order without notice | — | S |
| RV556 | RV556 claimHistory _count LEFT JOIN | — | S |
| RV703 | RV703 lock untested on real Postgres | prod-check · held | S |
| RV708 | RV708 reservation write guards untested | — | S |
| RV709 | RV709 no test pulling non-NEW order for customer with waiting orders | — | S |
| RV712 | RV712 writers locking two NEW orders in different order can deadlock with pull | — | S |
| RV713 | RV713 fake test DB treats undefined as no match | — | S |
| RV613 | RV613 HAND_ALLOWED_CEILING raised 7->8 | — | S |
| RV614 | RV614 409 reveals colleague's order number and name | customer-data | S |
| RV782 | RV782 suspended agent desk returns 404 | — | S |
| RV785 | RV785 agent desk UI guards untested | — | S |
| RV787 | RV787 holders+mine test uses owner holding nothing | — | S |
| RV789 | RV789 saved view with hidden holderId | — | S |
| RV790 | RV790 watchedAgent accepts any active colleague | — | S |
| RV669 | RV669 live scopes not measured | prod-check owner-decision | S |
| RV670 | RV670 queue screen shows colleague-held orders | owner-decision | S |
| RV641 | RV641 whole-batch delivered/returned/failed | money owner-decision | L |
| RV650 | RV650 shippingBatchId/SHIPPED write conditions untested | — | S |
| RV653 | RV653 single-order door call data only text-pinned | — | S |
| RV629 | RV629 edit_confirmed key stands for two keys | owner-decision | S |
| RV630 | RV630 hold/undo doors ask only orders.edit_confirmed | owner-decision | S |
| RV634 | RV634 no test sends key holder to decide/preview with batched order | — | S |
| RV861 | RV861 overdue postponed order after edit | — | S |
| RV863 | RV863 allowNegativeStock flag on approved-edit reserve untested | — | S |
| RV636 | RV636 order off trolley by hold reopens for window | — | S |
| RV637 | RV637 version guard on holder cancel not pinned | — | S |
| RV638 | RV638 self-decision writes no CHANGE_REQUEST_APPROVED audit row | — | S |
| RV683 | RV683 supervisor live keys unmeasured | prod-check owner-decision | S |
| RV685 | RV685 products view needed for order-form picker | owner-decision | S |
| RV877 | RV877 migration guard matches literal key text | migration | S |
| RV884 | RV884 verify-parcels camera reads whole batch | — | S |
| RV972 | RV972 MatchingScreen statement-line ref has no copy button | — | S |
| RV973 | RV973 ProductRecentOrders number link | — | S |
| RV974 | RV974 hidden role=status per CopyValue in big lists | — | S |
| RV982 | RV982 owner sentence assumes one owner | — | S |
| RV985 | RV985 userHasFullAccess duplicated in mayDecide/holdsTheWindow | — | S |
| RV1051 | Export in import format | owner-decision | M |
| RV1052 | Cost-of-goods column/card on orders list | owner-decision, money | M |
| RV1054 | Invoice printing for selected orders | owner-decision | L |
| RV1056 | CLOSED tab has no counter | — | S |
| RV1057 | Out-of-scope comparison features | owner-decision, money | L |
| RV1102 | Labels under 50mm tall / 60mm wide | — | S |
| RV1103 | Long ref under QR on 100x100 | — | S |
| RV1105 | Print without background graphics | prod-check · held | S |
| RV1108 | 60x50 long name + SYP overflow | — | S |
| RV1109 | Segoe UI fallback clips name ~2px | prod-check · held | S |
| RV1111 | BOM replace is a no-op in old courier-file tests | — | S |
| RV1170 | Rounds: pull should hold customer's released open orders | — | M |
| RV1171 | 90-min release does not free held twins | owner-decision | S |
| RV1172 | R3 "two different days" uses local date not workday | owner-decision | S |
| RV1173 | No timeline line for twins freed by no-answer release | — | S |
| RV1175 | No-answer without prior call stays in "to work" | — | S |
| RV1179 | Twin unhold even if agent still holds another order of the customer | — | S |
| RV1180 | roundCounts builds list with [...old,row] (quadratic) | — | S |
| RV1181 | WhatsApp OPENED counts as call proof for R5 | owner-decision | S |
| RV1182 | Postponed order released when due if round older than 3 work hours | — | M |
| RV1120 | "What happened" sheet untested on real phone | prod-check · held | S |
| RV1121 | Lost "call later" reply: retry does not ask first | — | S |
| RV1122 | "Already written?" half-minute margin | — | S |
| RV1123 | whatsapp:// send on phone untested | prod-check · held | S |
| RV1124 | Busy/wrong-number on sheet vs order screen differ | owner-decision | S |
| RV1125 | Three wordings for wrong number | owner-decision | S |
| RV1127 | Sheet only below 768px width | owner-decision | S |
| RV1128 | Offline write rejected NOT_HELD shows only red line | — | S |
| RV1130 | "Next" closes sheet even when answer rejected/pending | — | S |
| RV1131 | Queued answers older than 24h dropped silently | — | S |
| RV1132 | Two same-result calls under 30s, second lost -> missing line | — | S |
| RV1133 | Fallback lock waits 40s on browsers without navigator.locks | — | S |
| RV1134 | takeLease fallback not atomic between tabs | — | S |
| RV1150 | Preview as empty role not built | owner-decision | M |
| RV1151 | Preview limited to SUPER_ADMIN | owner-decision | S |
| RV1152 | Self-heal reads still write during preview | — | S |
| RV1153 | POST-based reads refused in preview | — | S |
| RV1154 | No PREVIEW_END audit on auto-expiry | — | S |
| RV1155 | Write buttons not disabled in preview | — | M |
| RV1156 | Extension-suffixed /api paths bypass proxy stamp | — | S |
| RV1157 | System notifications from reads still fire in preview | — | S |
| RV1158 | Sticky bottom bar unmeasured at 360px | prod-check · held | S |
| RV1159 | Employee without owner's store opens store picker | — | S |
| RV1160 | Two zaki_preview cookies fail safe | — | S |
| RV1161 | Privacy note: preview reads her notifications, WhatsApp chats, passkeys | owner-decision, customer-data-to-model | S |
| RV1191 | "Nobody spoke since release" checked outside the write | — | S |
| RV1192 | Inbound call take records no call | owner-decision | M |
| RV1193 | Phone search matches customer.phone only | — | S |
| RV1195 | Postponed order taken on the line before its date | owner-decision | S |
| RV1196 | Phone search not audited, take not counted in noteCustomersHandedOut | customer-data-to-model | S |
| RV1250 | Call helper phase 2: match incoming calls every 15 min | — | L |
| RV1251 | Serve APK from our server | — | M |
| RV1254 | Debug APK debuggable and accepts http to localhost | — | S |
| RV1255 | zakicall:// scheme not exclusive | — | M |
| RV1256 | Dual-SIM picker >2.5s makes wait expire | — | S |
| RV1257 | Signed-call "Call +...?" shown during call; Android 15 bottom inset | — | S |
| RV1199 | Create and submit template to Meta from our screens | — | L |
| RV1200 | Template chat not assigned to sender | owner-decision | M |
| RV1201 | Stored text is "template name" not full text | — | M |
| RV1204 | Sheet decides by store country, door by order country | — | S |
| RV1205 | De-dup per order not customer | — | S |
| RV1261 | Show call-helper readings on supervisor screens (remainder) | — | M |
| RV1262 | Rounds rule R3 evidence from readings | owner-decision | M |
| RV1263 | Call helper phase 2: incoming calls | — | L |
| RV1264 | APK download from our server with version | — | M |
| RV1265 | "Log out all devices" doesn't detach helper phone | owner-decision | S |
| RV1267 | App retries rejected readings for 24h | — | S |
| RV1269 | New pairing code each open, old valid codes not revoked | — | S |
| RV1572 | Reading-vs-recorded conflict badge | owner-decision | M |
| RV1082 | "Confirmed today" day boundary uses server clock | — | M |
| RV1083 | "In her hands now" counts claimedById only | — | S |
| RV1084 | Agent table has no link to her orders | — | S |
| RV1086 | Due follow-ups with NO_ANSWER/OTHER/FAILED_CONFIRMATION show on no card | — | S |
| RV1087 | Unknown stored result counted silently outside rate | — | S |
| RV1088 | Work calendar has no public holidays | — | M |
| RV1090 | No test hits row caps (20000/50000) | — | S |
| RV1091 | Panel attempts groupBy has no take | — | S |
| RV1092 | Tab doesn't auto-refresh or show "updated at" | — | S |
| RV1095 | workdayMinutes doesn't clamp 24:00 like windowFor | — | S |
| RV1302 | Order sheet still draws delivery-included checkbox on open-trolley order | — | S |
| RV1303 | Self-approval undo uses approval sentence | — | S |
| RV1304 | Shipped order with READY batch refused cancel-via-courier | owner-decision | S |
| RV1306 | ChangeRequestReview shows approve for open-batch order | — | S |
| RV1307 | Post-deploy: approved-not-applied requests on open batches | prod-check · held | S |
| RV1308 | Approved request stays pending-apply after warehouse removed order | — | S |
| RV1321 | Same four doors return 500 not 503 on DB down | — | S |
| RV1340 | Stale chunk failure outside error boundary doesn't reload | — | S |
| RV1341 | Coolify SOURCE_COMMIT build id | owner-decision, prod-check | S |
| RV1330 | customerRiskMany unbounded per person | — | M |
| RV1331 | Tie-break on equal createdAt at 10 cut | — | S |
| RV1332 | Queue read no longer reserves returning customer | owner-decision | S |
| RV1334 | Other confirmation screens unmeasured for static imports | — | M |
| RV1495 | No screen shows which orders reserve a product | — | M |
| RV1497 | Receive-goods and opening-count dialogs still speak of shelf | — | S |
| RV1498 | Stock-count window is a snapshot | — | M |
| RV1573 | Manufactured product shelf below reserved has no door to raise | — | S |
| RV1574 | Counter counts confirmed-in-warehouse reserved units | — | M |
| RV1369 | Postponed/follow-up with no attempt hidden from "mine" yet pull refuses | — | S |
| RV1361 | Release notification link fixed to /confirmation/mine | — | S |
| RV1362 | No toast on "mine" when card vanishes by release | — | S |
| RV1364 | Unsent "call" line kept in sessionStorage only | — | S |
| RV1400 | needsContactFirst satisfied by any old attempt | owner-decision | S |
| RV1401 | Confirm on already confirmed order re-fires order.confirmed | — | S |
| RV1402 | Twin-confirmed guard counts 72h from twin createdAt | — | S |
| RV1403 | medianConfirmMinutes counts postponement days | — | S |
| RV1651 | WhatsApp-after-no-answer button hits NOT_HELD in return-at-once mode | owner-decision | M |
| RV1654 | releaseIdleReturns applies to non-agents | owner-decision | M |
| RV1655 | Twin held for agent after her no-answer | owner-decision | S |
| RV1656 | no-answer from order window leaves status IN_PROGRESS | owner-decision | S |
| RV1657 | nextFollowUpAt not cleared on resolve_follow_up | — | S |
| RV1665 | After no-answer from window, refresh gives 404 panel | — | S |
| RV1669 | Stored return key survives rounds switch-off | owner-decision | S |
| RV1679 | CALLBACK_FACTS_SELECT reads two extra columns when off | — | S |
| RV1612 | Bulk "received" for courier-said delivered parcels | money | L |
| RV1613 | No filter/counter for "courier said nothing" | — | S |
| RV1614 | Filter labels differ from badge labels | owner-decision | S |
| RV1615 | Partial-delivery hint shown to users without ops.deliver | — | S |
| RV1616 | ageMinutes by server clock, static on open screen | — | S |
| RV1493 | start (NEW to IN_PROGRESS) not counted as first action | — | S |
| RV1410 | Desk renders up to 500 cards | prod-check · held | S |
| RV1412 | No-answer round started before appointment still counts from first press | — | M |
| RV1414 | First post-deploy pass releases whole old pile with notifications | owner-decision, prod-check | S |
| RV1419 | 3h window counted on store hours not agent shift | owner-decision | S |
| RV1502 | Lower cap on unreached orders per agent | owner-decision | M |
| RV1506 | First hour after deploy counts pre-deploy pulls | owner-decision, prod-check | S |
| RV1507 | Pace applies to owner/manager roles too | — | S |
| RV1508 | Pull log timestamp DB clock vs app clock | — | S |
| RV1476 | Digit search glues digits of one cell; no name-space folding | — | S |
| RV1477 | POSTPONED is both courier word key and order result key | — | S |
| RV1483 | Slash, en/em dash, minus, Arabic comma not number separators | — | S |
| RV1484 | Phone in parentheses plus word not read as one number | — | S |
| RV1485 | Invisible-direction-only query shows "N of N" with clear button | — | S |
| RV1464 | Address-list test uses one order | — | S |
| RV1596 | Guard reads attempts only, not helper "answered" reading | owner-decision | M |
| RV1599 | Guard counts work minutes by configured calendar | owner-decision, prod-check | S |
| RV1521 | Return button count vs rounds-based tab count may differ | — | S |
| RV1526 | Return only for currently selected store | — | S |
| RV1527 | returnPile count query on every agent-screen read | — | S |
| RV1528 | Out of scope: other tabs return, "return everyone's pile", scheduled return | owner-decision | L |
| RV1529 | logAudit after transaction, not atomic | — | S |
| RV1540 | Call-helper readings not in OrderContactAttempt/timeline | — | S |
| RV1543 | Auto "no answer" from helper | owner-decision | M |
| RV1547 | "Mine" JS budget nearly full | — | S |
| RV1550 | Awaiting-decision order has no distinguishing tag | owner-decision | S |
| RV1552 | Hour sentences literal without guard | — | S |
| RV1553 | Pressed "call" without result stays "must call" | owner-decision | M |
| RV1554 | No-answer without prior call doesn't count a round | — | S |
| RV1555 | Wording: "attempt" vs "call result"; gender mix on pull button | owner-decision | S |
| RV1557 | "Next" reads mine (500 orders) before and after pull | — | S |
| RV1558 | Performance guards wide on purpose | prod-check · held | S |
| RV1468 | Close sentence doesn't say order.shipped is sent to apps | owner-decision | S |
| RV1631 | Partial recorded as lower amount without the word | money, owner-decision | M |
| RV1576 | Review test gaps (mutation survivors) in reading tests | — | S |
| RV1583 | Pace test gaps | — | S |
| RV1588 | Exception guard no-write-door is textual | — | S |
| RV1590 | Caps nearly full: arabic-refusals 166/167, mine JS ~1KB headroom | — | S |
| RV1591 | Inactive agent's pile can't be returned | — | S |
| RV1676 | Badge tooltip tail untested | — | S |
| RV1678 | Badge age static on open screen | — | S |
| RV1734 | Bulk-door tests miss entity/newData key mutations | — | S |
| RV1735 | Test gaps: confirm title count, ROW_TIMEOUT_MS | — | S |
| RV1736 | Fake rolls back whole world on lost race | — | S |
| RV1836 | Builder oracle never draws external event / second statement / stock arrival | money | M |
| RV1843 | Textual guard for appliedAt: null writes is weak | — | S |
| RV1844 | Test world ignores where of kept read | — | S |
| RV1847 | Flaky test under load | — | S |
| RV1884 | No-wallet-write guard doesn't cover settle-clean route | money | S |
| RV1885 | Timeout guard regex reads first number only | — | S |
| RV1887 | Strict test worlds don't model aborted transaction (25P02) | — | S |
| RV1889 | Random oracle never exceeds one slice | money | S |
| RV1900 | Tracking screen timeouts/502 reported by staff | prod-check · held | M |
| RV1901 | Coolify metrics not enabled | owner-decision, prod-check | S |
| RV1436 | "Started" compares createdAt to claimedAt clock | — | S |
| RV1437 | On-the-line take doesn't count as start | owner-decision | S |
| RV1439 | Take has no grace period or role check | owner-decision | S |
| RV1440 | Colleague's pulled twin stays with her when taking | — | S |
| RV1441 | Take clears any edit lock including supervisor's | — | S |
| RV1443 | Held twin becomes free to anyone with no timeline line | — | S |
| RV1444 | Take path lacks REACHED_SINCE_RELEASE check | — | S |
| RV1782 | Two statements naming same clean order: loser stops "order status changed" | money | S |
| RV1793 | Old tests edited to new write shape | — | S |
| RV1910 | ON DELETE RESTRICT: product with alias can't be deleted, generic P2003 error | migration | S |
| RV1912 | Merge test gaps (7 surviving mutants) | money | M |
| RV1913 | Screen/door test gaps (18) | — | M |
| 1650 | 1650 | src/lib/telegram/review-reasons.ts | | |
| 1651 | 1651 | src/components/screens/TelegramUpsellMergeDialog.tsx, src/components/orders/an-order-number-is-drawn-by-one-component.test.ts | | |
| 1660 | 1660 | src/lib/hand-movement-rules.ts | | |
| 1661 | 1661 | src/components/screens/finance/WalletsScreen.tsx | | |
| 1662 | 1662 | src/lib/route-guide-texts.ts, docs/onboarding/01-scenarios-by-role.md | | |
| 1671 | 1671 | prisma/schema.prisma, src/lib/wallet-transfer-is-held-by-code.test.ts | | |
| 1672 | 1672 | src/components/screens/finance/TransfersScreen.tsx, src/components/screens/the-money-screens-fit-a-phone.test.tsx | | |
| 1675 | 1675 | src/lib/transfer-rate.ts | | |
| 1676 | 1676 | src/lib/zod-message.ts, src/app/api/finance/transfers/route.ts | | |
| 1684 | 1684 | src/app/api/finance/wallets/[id]/image/route.ts, src/app/api/finance/wallets/[id]/route.ts | | |
| 1686 | 1686 | src/components/screens/finance/ClosingScreen.tsx, src/components/screens/finance/CollectionScreen.tsx, src/components/screens/tracking/CollectDialog.tsx, src/components/screens/FinanceProfitScreen.tsx, src/components/screens/users/UserSalary.tsx, src/components/screens/commission/PayoutDialog.tsx | | |
| 1687 | 1687 | src/app/api/finance/transfers/route.ts, src/app/api/finance/wallets/[id]/movements/route.ts | | |
| 1688 | 1688 | src/lib/route-guide-texts.ts, docs/onboarding | | |
| 1689 | 1689 | src/lib/wallet-look.ts, src/lib/a-wallet-wears-its-own-look.test.ts | | |
| 1690 | 1690 | src/components/screens/finance/WalletLookDialog.tsx | | |
| 1691 | 1691 | src/app/api/media/[...key]/route.ts | | |
| 1692 | 1692 | src/lib/storage.ts | | |
| 1700 | 1700 | src/components/screens/finance/TransfersScreen.tsx | | |
| 1701 | 1701 | src/app/api/finance/wallets/[id]/image/route.ts | | |
| 1702 | 1702 | src/lib/storage.ts | | |
| 1703 | 1703 | src/app/api/finance/wallets/[id]/image/route.ts, src/lib/rate-limit.ts | | |
| 1704 | 1704 | src/components/screens/finance/WalletLookDialog.tsx | | |
| 1705 | 1705 | src/lib/wallet-image-upload.ts, src/components/screens/finance/WalletLookDialog.tsx | | |
| 1706 | 1706 | src/components/screens/finance/WalletLookDialog.tsx, src/lib/wallet-image-upload.ts | | |
| 1707 | 1707 | src/lib/trusted-device.ts, docs/ops/AUTH-HARDENING-LOCAL-TRIAL.md | | |
| 1708 | 1708 | src/lib/auth-switches.ts, src/lib/boot-alarms.ts | | |
| 1709 | 1709 | src/components/screens/UsersScreen.tsx | | |
| 1717 | 1717 | src/lib/parcel-tracking/deliver-many.ts, src/lib/partial-delivery.ts | | |
| 1719 | 1719 | | money, owner-decision | L |
| 1722 | 1722 | src/components/screens/TrackingScreen.tsx | | |
| 1723 | 1723 | src/lib/parcel-tracking/deliver-many.ts | | |
| 1724 | 1724 | src/lib/parcel-tracking/deliver-many.ts | | |
| 1725 | 1725 | src/lib/parcel-tracking/deliver-many.ts | | |
| 1731 | 1731 | src/components/settings/PasskeySection.tsx | | |
| 1732 | 1732 | src/app/api/auth/login/route.ts, src/app/api/auth/register/route.ts, src/app/api/auth/reset-password/route.ts, src/app/api/auth/passkey/login/route.ts, src/lib/trusted-device.ts | | |
| 1734 | 1734 | src/components/screens/UserDetailScreen.tsx | | |
| 1735 | 1735 | src/lib/exposure.ts, src/components/shell/IdleGuard.tsx | | |
| 1743 | 1743 | src/lib/auth.ts, src/lib/page-guard.ts, src/app/api/auth/me/route.ts, src/lib/api-client.ts, src/lib/api-error.ts | | |
| 1750 | 1750 | src/app/api/me/work/route.ts | | |
| 1751 | 1751 | src/lib/confirmation-queue.ts | | |
| 1752 | 1752 | src/lib/confirmation-queue.ts | | |
| 1759 | 1759 | src/app/api/finance/statements/[id]/route.ts, src/lib/settlement.ts, src/components/screens/finance/MatchingScreen.tsx | | |
| 1761 | 1761 | src/components/ui/Rows.tsx | | |
| 1762 | 1762 | src/components/screens/finance/DifferencesByPerson.tsx, src/lib/settlement-difference.ts | | |
| 1763 | 1763 | src/components/screens/finance/FoldCard.tsx | | |
| 1764 | 1764 | src/components/screens/finance/MatchingScreen.tsx, src/components/ui/Rows.tsx | | |
| 1765 | 1765 | src/components/screens/finance/MatchingScreen.tsx | | |
| 1771 | 1771 | src/app/api/ops/returns/route.ts, src/lib/return-receipt.ts | | |
| 1772 | 1772 | src/lib/audit-view.ts, src/components/screens/AuditScreen.tsx | | |
| 1773 | 1773 | src/app/api/ops/returns/receive-all/route.ts | | |
| 1774 | 1774 | src/lib/a-return-is-not-stock-until-it-is-counted.test.ts, src/lib/stock-consumption.test.ts, src/lib/the-commission-invariants.test.ts | | |
| 1782 | 1782 | src/components/screens/TrackingScreen.tsx | | |
| 1783 | 1783 | src/lib/scanning.ts | | |
| 1784 | 1784 | src/lib/return-receipt.ts | | |
| 1785 | 1785 | src/app/api/ops/returns/receive-all/route.ts | | |
| 1786 | 1786 | src/lib/returns-receive-all.ts | | |
| 1787 | 1787 | src/lib/nobody-but-the-owner-holds-receive-all-on-the-day.test.ts | | |
| 1788 | 1788 | src/app/api/ops/returns/receive-all/route.ts | | |
| 1789 | 1789 | src/components/screens/ReturnsScreen.tsx | | |
| 1797 | 1797 | src/lib/sign-in.ts | | |
| 1798 | 1798 | src/lib/two-devices-at-once.test.ts | | |
| 1799 | 1799 | src/lib/auth-errors.ts | | |
| 1800 | 1800 | | prod-check · held | S |
| 1802 | 1802 | src/lib/the-waiting-number-is-said-in-parts.test.ts | | |
| 1803 | 1803 | src/components/confirmation/PullPanel.tsx | | |
| 1804 | 1804 | src/components/confirmation/PullPanel.tsx | | |
| 1805 | 1805 | src/components/screens/finance/MatchingScreen.tsx | | |
| 1806 | 1806 | src/components/screens/finance/MatchingScreen.tsx | | |
| 1807 | 1807 | src/components/screens/finance/DifferencesByPerson.tsx, src/components/screens/finance/MatchingScreen.tsx | | |
| 1808 | 1808 | src/components/screens/finance/FoldCard.tsx | | |
| 1820 | 1820 | src/lib/legacy-closeout.ts | | |
| 1821 | 1821 | src/lib/legacy-closeout.ts | | |
| 1823 | No guard that SETTLED writers are fixed set | money | S |
| 1831 | 1831 | src/components/screens/tracking/ClosePickedDialog.tsx, src/lib/legacy-closeout-picked.ts | | |
| 1835 | 1835 | src/components/screens/TrackingScreen.tsx, src/lib/legacy-closeout-picked.ts | | |
| 1836 | 1836 | src/lib/order-timeline.ts | | |
| 1852 | 1852 | src/components/screens/finance/BulkDecide.tsx, src/components/screens/finance/MatchingScreen.tsx | | |
| 1871 | 1871 | src/components/screens/ReturnsScreen.tsx, src/components/screens/TrackingScreen.tsx | | |
| 1872 | 1872 | src/lib/returns-filters.ts | | |
| 1878 | 1878 | src/lib/heavy-lane.ts | | |
| 1879 | 1879 | src/app/api/orders/confirmation/team/route.ts, src/app/api/growth/attribution/route.ts, src/app/api/orders/shipping/performance/route.ts, src/lib/analytics-answer.ts | | |
| 1880 | 1880 | src/lib/the-lane-stays-out-of-the-browser.test.ts | | |
| 1881 | 1881 | src/components/screens/ConfirmationMineScreen.tsx, src/components/orders/ContactButtons.tsx, src/lib/delivery-time.ts | | |
| 1883 | 1883 | src/lib/heavy-lane.ts | | |
| 1885 | 1885 | src/lib/staff-confirmation-first-load.test.ts, src/lib/quality-gates.test.ts | | |
| 1886 | 1886 | src/lib/analytics-answer.ts, src/app/api/orders/shipping/performance/route.ts | | |
| 1895 | 1895 | src/lib/partial-delivery.ts, src/lib/delivery-undo.ts | | |
| 1896 | 1896 | src/app/api/orders/[id]/shipping/route.ts, src/lib/partial-delivery.ts | | |
| 1897 | 1897 | src/app/api/orders/[id]/route.ts, src/lib/delivery-undo.ts | | |
| 1898 | 1898 | src/lib/shipping-workflow.ts, src/lib/delivery-attempts.ts | | |
| 1900 | 1900 | src/lib/order-timeline.ts | | |
| 1907 | 1907 | src/components/screens/finance/MatchingScreen.tsx, src/lib/settlement.ts | | |
| 1908 | 1908 | src/lib/parcel-tracking/difference.ts | | |
| 1909 | 1909 | src/components/screens/tracking/DifferenceDialog.tsx | | |
| 1910 | 1910 | src/app/api/ops/tracking/route.ts | | |
| 1911 | 1911 | src/app/api/ops/tracking/*.test.ts | | |
| 1912 | 1912 | src/components/screens/finance/MatchingScreen.tsx | | |
| 1913 | 1913 | src/lib/parcel-tracking/difference.ts, src/lib/parcel-tracking/difference-words.ts, src/components/screens/tracking/DifferenceDialog.tsx | | |
| 1925 | 1925 | src/lib/delivery-undo-words.ts | | |
| 1931 | 1931 | src/app/api/confirmation/issues/route.ts, src/app/api/confirmation/postponed/route.ts, src/app/api/ops/shipments/stand-down/route.ts | | |
| 1934 | 1934 | src/app/api/orders/[id]/claim/route.ts | | |
| 1935 | 1935 | src/lib/no-answer-watch.ts | | |
| 1936 | 1936 | src/lib/team-performance.ts | | |
| 1937 | 1937 | src/components/performance/HeldFlowPanel.tsx, src/components/performance/NoAnswerWatch.tsx | | |
| 1945 | 1945 | src/lib/route-guide-texts.ts | | |
| 1946 | 1946 | src/lib/hand-link.ts | | |
| 1947 | 1947 | src/lib/audit-view.ts | | |
| 1954 | 1954 | src/components/settings/MenuOrderCard.tsx, src/app/api/nav/arrangement/route.ts | | |
| 1955 | 1955 | src/components/settings/MenuOrderCard.tsx, src/lib/hub.ts | | |
| 1956 | 1956 | src/lib/mobile-nav.ts | | |
| 1957 | 1957 | src/lib/mobile-nav.ts | | |
| 1958 | 1958 | src/components/settings/MenuOrderCard.tsx | | |
| 1959 | 1959 | src/lib/nav-arrangement.ts | | |
| 1960 | 1960 | src/app/api/nav/arrangement/route.ts | | |
| 1971 | 1971 | src/app/api/finance/closing/route.ts | | |
| 1978 | 1978 | src/app/api/finance/statements/[id]/matches/[matchId]/resolve/an-exchange-is-answered-exactly-where-their-figure-is.test.ts | | |
| 1979 | 1979 | src/app/api/finance/statements/[id]/matches/[matchId]/resolve/route.ts | | |
| 1982 | 1982 | src/components/screens/finance/DifferenceActions.tsx | | |
| 1988 | 1988 | src/lib/parcel-tracking/priority.ts, src/lib/parcel-tracking/difference.ts | | |
| 1989 | 1989 | src/lib/parcel-tracking/difference.ts, src/lib/settlement.ts | | |
| 1990 | 1990 | src/app/api/ops/tracking/the-difference-reaches-the-row.test.ts | | |
| 1992 | 1992 | src/components/screens/tracking/the-difference-mark-and-list.test.tsx | | |
| 1994 | 1994 | src/app/api/ops/tracking/route.ts, src/lib/parcel-tracking/difference.ts | | |
| 1995 | 1995 | src/components/ui/Modal.tsx | | |
| 1996 | 1996 | src/lib/text-search.ts, src/lib/statement-search.ts | | |
| 1997 | 1997 | src/lib/statement-search-rules.ts | | |
| 1999 | 1999 | src/lib/statement-search.test.ts, src/app/api/finance/statements/search/a-customer-is-hidden-from-the-search-at-the-door.test.ts | | |
| 2000 | 2000 | src/lib/statement-search.ts | | |
| 2001 | 2001 | src/components/orders/an-order-number-is-drawn-by-one-component.test.ts, src/components/screens/an-order-opens-where-it-is-listed.test.tsx | | |
| 2003 | 2003 | | owner-decision, prod-check | S |
| 2009 | 2009 | src/components/settings/MenuOrderCard.tsx | | |
| 2010 | 2010 | src/app/api/nav/arrangement/route.ts | | |
| 2011 | 2011 | | | S |
| 2012 | 2012 | prisma/schema.prisma | | |
| 2013 | 2013 | | | S |
| 2014 | 2014 | src/components/settings/MenuOrderCard.tsx | | |
| 2022 | 2022 | src/lib/business-calendar.ts, src/lib/v1/shape.ts | | |
| 2023 | 2023 | src/lib/the-calendar-keeps-its-tools.test.ts | | |
| 2024 | 2024 | src/lib/auth.ts | | |
| 2025 | 2025 | src/lib/auth.ts | | |
| 2026 | 2026 | src/lib/the-session-is-read-once-per-request.test.ts | | |
| 2027 | 2027 | src/lib/auth.ts | | |
| 2028 | 2028 | src/components/screens/PerformanceScreen.tsx | | |
| 2037 | 2037 | | | L |
| 2038 | 2038 | src/components/screens/ConfirmationMineScreen.tsx | | |
| 2039 | 2039 | src/app/api/confirmation/queue/route.ts | | |
| 2040 | 2040 | src/components/screens/InventoryMovementsScreen.tsx, src/components/screens/BlacklistScreen.tsx | | |
| 2041 | 2041 | src/components/shell/CommandPalette.tsx, src/components/screens/FinanceProfitScreen.tsx, src/components/screens/ProductsScreen.tsx | | |
| 2042 | 2042 | | | S |
| 2043 | 2043 | src/app/api/me/work/route.ts, src/components/shell/MyWork.tsx, src/components/dashboard/WorkToday.tsx | | |
| 2044 | 2044 | src/lib/geo-context.ts, src/app/api/delivery-providers/route.ts, src/app/api/products/[id]/route.ts, src/app/api/orders/[id]/route.ts | | |
| 2045 | 2045 | src/lib/permissions-core.ts | | |
| 2046 | 2046 | src/lib/auth.ts | | |
| 2047 | 2047 | src/lib/auth.ts | | |
| 2050 | 2050 | src/app/api/public/media/[...parts]/route.ts | | |
| 2051 | 2051 | src/app/api/orders/[id]/route.ts | | |
| 2052 | 2052 | src/lib/no-answer-watch.ts, src/lib/held-flow-read.ts | | |
| 2053 | 2053 | src/lib/commission-metrics.ts, src/app/api/users/grades/route.ts | | |
| 2055 | 2055 | src/lib/team-performance.ts | | |
| 2056 | 2056 | src/lib/confirmation-queue.ts | | |
| 2058 | 2058 | src/app/api/ops/shipments/route.ts | | |
| 2061 | 2061 | src/lib/reservation.ts | | |
| 2062 | 2062 | | migration, prod-check · held | M |
| 2066 | 2066 | src/lib/analytics.ts | | |
| 2072 | 2072 | src/lib/breathe.ts, src/lib/team-performance.ts, src/lib/attendance.ts | | |
| 2073 | 2073 | src/lib/performance-metrics.ts | | |
| 2074 | 2074 | src/lib/performance-metrics.ts | | |
| 2075 | 2075 | src/lib/heavy-lane.ts | | |
| 2076 | 2076 | src/app/api/users/grades/route.ts, src/lib/performance-metrics.ts | | |
| 2077 | 2077 | src/lib/breathe.ts | | |
| 2078 | 2078 | src/lib/performance-metrics.ts | | |
| 2084 | 2084 | src/components/screens/DashboardScreen.tsx | | |
| 2085 | 2085 | src/app/api/growth/intelligence/route.ts, src/lib/intelligence.ts | | |
| 2086 | 2086 | src/lib/heavy-lane.ts | | |
| 2087 | 2087 | src/components/screens/PerformanceScreen.tsx | | |
| 2088 | 2088 | src/lib/the-reports-run-in-their-own-lane.test.ts | | |
| 2089 | 2089 | src/app/api/settings/channels/performance/route.ts | | |
| 2095 | 2095 | src/lib/poll-gate.ts, src/hooks/useLiveRefresh.ts | | |
| 2096 | 2096 | src/lib/poll-gate.ts | | |
| 2097 | 2097 | src/lib/poll-gate.ts, src/hooks/useLiveRefresh.ts | | |
| 2098 | 2098 | src/lib/poll-gate.ts | | |
| 2099 | 2099 | src/components/shell/NotificationsProvider.tsx, src/components/shell/MyWork.tsx | | |
| 2100 | 2100 | src/components/screens/OrdersScreen.tsx | | |
| 2107 | 2107 | src/lib/operations.ts | | |
| 2108 | 2108 | src/lib/the-shipment-list-asks-in-bulk.test.ts | | |
| 2109 | 2109 | src/app/api/customers/route.ts | | |
| 2110 | 2110 | src/lib/short-memo.ts | | |
| 2111 | 2111 | src/app/api/ops/shipments/route.ts | | |
| 2122 | 2122 | src/app/api/finance/transfers/[id]/route.ts | | |
| 2123 | Reversal tests use non-rolling-back fake ledger | money | S |
| 2124 | 2124 | src/components/screens/finance/TransfersScreen.tsx | | |
| 2125 | 2125 | src/components/screens/finance/ReverseTransferDialog.tsx, src/components/screens/finance/TransfersScreen.tsx | | |
| 2126 | 2126 | src/components/screens/finance/TransfersScreen.tsx | | |
| 2127 | 2127 | src/components/screens/finance/WalletsScreen.tsx | | |
| 2128 | 2128 | src/app/api/finance/transfers/route.ts | | |
| 2129 | 2129 | src/app/api/notifications/route.ts | | |
| 2130 | 2130 | src/lib/no-answer-watch.ts, src/lib/team-performance.ts | | |
| 2131 | 2131 | | prod-check, owner-decision | M |
| 2132 | 2132 | | migration, prod-check, owner-decision | S |
| 2133 | 2133 | | prod-check, owner-decision | M |
| 2134 | 2134 | | prod-check, owner-decision | S |
| 2135 | 2135 | | prod-check · held | S |
| 2144 | 2144 | src/components/orders/ConfirmationActions.tsx | | |
| 2145 | 2145 | src/components/screens/ConfirmationMineScreen.tsx | | |
| 2146 | 2146 | src/lib/contact-line.ts, src/components/screens/ConfirmationMineScreen.tsx | | |
| 2147 | 2147 | src/components/confirmation/CallOutcomeSheet.tsx | | |
| 2148 | 2148 | src/components/screens/the-desk-locks-a-no-answer-until-the-call-is-proven.test.tsx | | |
| 2149 | 2149 | src/lib/no-answer-watch.ts | | |
| 2150 | 2150 | src/app/api/confirmation/queue/route.ts, src/lib/confirmation-queue.ts | | |
| 2152 | 2152 | src/components/screens/ConfirmationMineScreen.tsx | | |
| 2153 | 2153 | src/components/orders/ConfirmationActions.tsx, src/components/orders/OrderTimeline.tsx (MISSING) | | |
| 2157 | 2157 | src/lib/call-proof-guard.ts | | |
| 2161 | 2161 | src/app/api/ops/shipments/stand-down/route.ts | | |
| 2162 | 2162 | src/app/api/orders/[id]/contact-attempts/route.ts | | |
| 2163 | 2163 | src/app/api/confirmation/mine/route.ts, src/components/screens/ConfirmationMineScreen.tsx | | |
| 2164 | 2164 | src/lib/no-answer-cadence.ts, src/lib/work-first.ts, src/app/api/confirmation/mine/route.ts | | |
| 2165 | 2165 | src/lib/no-answer-cadence.ts, src/app/api/confirmation/mine/route.ts | | |
| 2166 | 2166 | src/app/api/orders/[id]/contact-attempts/route.ts, src/app/api/confirmation/mine/route.ts | | |
| 2167 | 2167 | src/lib/no-answer-cadence.ts | | |
| 2170 | 2170 | src/app/api/confirmation/queue/route.ts | | |
| 2171 | 2171 | src/lib/confirmation-queue.ts | | |
| 2172 | 2172 | src/lib/order-timeline.ts | | |
| 2173 | 2173 | src/components/orders/CustomerHistory.tsx | | |
| 2174 | 2174 | src/components/settings/NoAnswerReturnsCard.tsx (MISSING) | | |
| 2176 | 2176 | src/app/api/confirmation/whatsapp-template/route.ts | | |
| 2178 | 2178 | src/lib/winback.ts | | |
| 2183 | 2183 | src/components/screens/ConfirmationMineScreen.tsx | | |
| 2184 | 2184 | src/lib/no-answer-returns.ts | | |
| 2186 | 2186 | src/lib/confirmation-queue.ts | | |
| 2187 | 2187 | src/lib/confirmation-queue.ts, src/lib/work-first.ts | | |
| 2189 | 2189 | src/lib/customers-are-counted-once.test.ts | | |
| 2202 | 2202 | src/lib/winback.ts | | |
| 2204 | 2204 | src/lib/winback.ts | | |
| 2206 | 2206 | scripts/verify-on-postgres/scenario.mjs | | |
| 2207 | 2207 | scripts/verify-on-postgres/seed.mjs | | |
| 2208 | 2208 | scripts/verify-on-postgres/lib.mjs | | |
| 2210 | 2210 | scripts/verify-on-postgres/run-app.mjs | | |
| 2211 | 2211 | src/lib/no-answer-cadence-oracle.test.ts | | |
| 2212 | 2212 | src/lib/no-answer-cadence*.test.ts | | |
| 2213 | 2213 | src/components/screens/the-desk*.test.tsx | | |
| 2214 | 2214 | src/components/screens/GeoSettingsScreen.tsx | | |
| 2217 | 2217 | src/lib/confirmation-queue.ts | | |
| 2218 | 2218 | | | S |
| 2219 | 2219 | src/lib/confirmation-queue.ts | | |
| 2220 | 2220 | src/lib/order-timeline.ts, src/lib/no-answer-returns.ts, src/lib/auto-release.ts | | |
| 2221 | 2221 | src/lib/no-answer-returns.ts, src/lib/confirmation-queue.ts | | |
| 2222 | 2222 | src/app/api/orders/[id]/contact-attempts/the-cadence-closes-at-five.test.ts | | |
| 2223 | 2223 | scripts/verify-on-postgres/scale-retries.mjs | | |
| 2224 | 2224 | scripts/verify-on-postgres | | |
| 2225 | 2225 | | | S |
| 2226 | 2226 | scripts/verify-on-postgres/seed.mjs | | |
| 2227 | 2227 | src/components/screens/GeoSettingsScreen.tsx | | |
| 2228 | 2228 | src/app/api/confirmation/queue/route.ts | | |
| 2229 | 2229 | src/lib/no-answer-cadence-oracle.test.ts | | |
| 2236 | 2236 | src/lib/the-customer-invariants.test.ts | | |
| 2238 | 2238 | src/lib/intake-filter.ts | | |
| 2239 | 2239 | src/lib/intelligence.ts, src/lib/no-answer-watch.ts | | |
| # items_D: BACKLOG_P2.md lines 2230-2714, still-open only. Format: SRC | title | flags | s |
| RV2459 | RV2459 stale invariant comment/Q35 | doc-only | S |
| 2245 | 2245 | src/lib/queue-priority-share.ts | | |
| 2246 | 2246 | src/lib/confirmation-queue.ts | | |
| 2247 | 2247 | src/app/api/confirmation/queue/route.ts, src/lib/intelligence.ts | | |
| 2249 | 2249 | src/lib/queue-priority-share.ts | | |
| 2255 | 2255 | src/lib/agent-scorecard.ts, src/lib/no-answer-measure.ts | | |
| 2256 | 2256 | src/lib/agent-scorecard.ts | | |
| 2258 | 2258 | src/lib/agent-scorecard.ts | | |
| 2264 | 2264 | src/lib/agent-commission-calc.ts | | |
| 2272 | 2272 | src/app/api/attendance/mark/route.ts, src/components/performance/TeamPerformanceTable.tsx, src/lib/performance-score.ts | | |
| 2274 | 2274 | prisma/migrations/*team_leader_role/migration.sql | | |
| 2282 | 2282 | src/app/api/audit/team-leader/route.ts, src/lib/eod-report.ts | | |
| 2283 | 2283 | src/lib/eod-report.ts | | |
| 2284 | 2284 | src/components/performance/EodReportForm.tsx | | |
| 2302 | 2302 | src/lib/leads/pages-signature.ts | | |
| 2312 | 2312 | src/app/api/confirmation/health/route.ts | | |
| 2313 | 2313 | src/lib/queue-recalibration.ts | | |
| 2314 | 2314 | src/components/**/NoAnswerReturnsCard.tsx (MISSING: file not found) | | |
| 2347 | 2347 | src/lib/v1/ad-spend.ts | | |
| 2348 | 2348 | src/lib/ads/daily.ts | | |
| 2353 | 2353 | src/components/screens/OrdersScreen.tsx | | |
| 2362 | 2362 | src/lib/v1/notify.ts | | |
| 2364 | 2364 | src/lib/apps/events.ts | | |
| 2372 | 2372 | src/app/api/settings/integrations/test/route.ts | | |
| 2373 | 2373 | src/lib/integration-settings.ts | | |
| 2375 | 2375 | src/lib/daily-series.ts | | |
| 2400 | 2400 | src/components/ui/Button.tsx | | |
| 2401 | 2401 | src/components/ui/Button.tsx | | |
| 2402 | 2402 | src/components/ui/Button.tsx | | |
| 2403 | 2403 | src/components/ui/Card.tsx, src/components/ui/Badge.tsx | | |
| 2404 | 2404 | src/components/ui | | |
| 2405 | 2405 | src/components/ui/Tabs.tsx | | |
| 2406 | 2406 | src/components/ui/Checkbox.tsx | | |
| 2407 | 2407 | src/components/ui/Button.tsx | | |
| 2408 | 2408 | src/components/ui/Card.tsx | | |
| 2409 | 2409 | src/components/layout | | |
| 2410 | 2410 | scripts/ui-inventory.ts | | |
| 2411 | 2411 | scripts/ui-debt.ts | | |
| 2412 | 2412 | (screen guard tests) | | |
| 2414 | 2414 | src/components/**/*.as-on-main.test.tsx | | |
| 2416 | 2416 | src/**/*.test.ts | | |
| 2417 | 2417 | (build) | | |
| 2418 | 2418 | src/components/screens, guard tests | | |
| 2425 | 2425 | src/app/api/orders/route.ts | | |
| 2431 | 2431 | (order timeline, supervisor table) | | |
| 2432 | 2432 | src/components/settings/QueuePriorityCard.tsx, src/components/settings/QueueModesCard.tsx | | |
| 2433 | 2433 | src/components/settings/QueuePriorityCard.tsx | | |
| 2434 | 2434 | src/lib/auto-release.ts, docs/onboarding/08-site-sections.md | | |
| 2441 | 2441 | (clean theme) | | |
| 2442 | 2442 | src/components/screens/WinbackDaily.tsx | | |
| 2443 | 2443 | src/app/admin/profile | | |
| 2444 | 2444 | (desk components) | | |
| RV2570 | RV2570 performance board shows supervisor ranking twice | owner-decision | S |
| RV2571 | RV2571 commissions: month commissions above rules? | owner-decision | S |
| 2452 | 2452 | src/components/screens/WhatsAppInboxScreen.tsx | | |
| 2454 | 2454 | docs/onboarding | | |
| 2455 | 2455 | src/app/api/abandoned-carts | | |
| RV2576 | RV2576 double-click lock untested on many actions | money(some) | M |
| 2462 | 2462 | (change request screen) | | |
| RV2578 | RV2578 money screens untested (row currency, net card, reload) | money(display) | M |
| RV2579 | RV2579 payroll effectiveRate vs typed rate untested | money | S |
| RV2580 | RV2580 AI settings key-leak/warning untested | customer-data-to-model | S |
| 2466 | 2466 | (team table) | | |
| 2467 | 2467 | (shipping follow-up) | | |
| 2468 | 2468 | (product page) | | |
| 2469 | 2469 | (command palette) | | |
| 2475 | 2475 | src/components/screens/WhatsAppInboxScreen.tsx | | |
| 2476 | 2476 | (returns screen) | | |
| RV2587 | RV2587 manual reconcile Enter double-submit | money | S |
| 2478 | 2478 | (close screen) | | |
| 2479 | 2479 | (product images) | | |
| 2485 | 2485 | (guard tests) | | |
| 2487 | 2487 | (guards) | | |
| 2495 | 2495 | src/lib/keeper-statement.ts | | |
| 2496 | 2496 | src/lib/variant-stock.ts | | |
| 2497 | 2497 | src/lib/variant-stock.ts | | |
| 2498 | 2498 | src/lib/variant-stock.ts | | |
| 2499 | 2499 | src/lib/stock-consumption.ts | | |
| 2500 | 2500 | src/lib/stock-consumption.ts | | |
| 2501 | 2501 | src/lib/stock-consumption.ts | | |
| 2502 | 2502 | src/lib/warehouse-placement.ts | | |
| 2503 | 2503 | src/app/api/inventory/route.ts | | |
| 2504 | 2504 | src/components/inventory/PlacementSheet.tsx | | |
| 2505 | 2505 | (guard test) | | |
| 2507 | 2507 | src/lib/confirmation-center/store-settings.ts | | |
| 2508 | 2508 | src/components/settings/CallProofCard.tsx, src/components/settings/QueuePriorityCard.tsx | | |
| 2509 | 2509 | src/lib/no-answer-watch.ts | | |
| 2510 | 2510 | (rules editor) | | |
| 2511 | 2511 | src/app/api/orders/[id]/route.ts | | |
| 2513 | 2513 | (rule counters) | | |
| 2515 | 2515 | (keeper picker) | | |
| 2519 | 2519 | (inventory) | | |
| 2520 | 2520 | (inventory) | | |
| 2521 | 2521 | (tests) | | |
| 2527 | 2527 | src/lib/stock-consumption.ts | | |
| 2528 | 2528 | src/lib/variant-stock.ts | | |
| 2531 | 2531 | src/lib/variant-stock.ts | | |
| 2532 | 2532 | src/lib/keeper-statement.ts | | |
| 2533 | 2533 | src/lib/keeper-statement.ts | | |
| 2536 | 2536 | (transfers) | | |
| 2537 | 2537 | (arrival expenses) | | |
| 2538 | 2538 | src/lib/no-answer-watch.ts | | |
| 2539 | 2539 | src/app/api/confirmation/mine/route.ts | | |
| 2540 | 2540 | src/lib/priority-rules.ts | | |
| 2541 | 2541 | src/lib/confirmation-queue.ts | | |
| 2542 | 2542 | src/lib/confirmation-queue.ts | | |
| 2543 | 2543 | src/lib/confirmation-queue.ts | | |
| 2544 | 2544 | src/lib/intelligence.ts | | |
| 2545 | 2545 | src/lib/confirmation-queue.ts | | |
| 2546 | 2546 | src/app/api/confirmation/rules/[id]/route.ts | | |
| RV2642 | RV2642 AI server probe follows redirects; test button no cap | customer-data-to-model | S |
| 2548 | 2548 | (fleet) | | |
| RV2651 | RV2651 F8 missing tests | money | S |
| RV2654 | RV2654 Latin currency/source names on screen | owner-decision | S |
| 2570 | 2570 | (draws preview) | | |
| 2611 | 2611 | src/lib/stock-consumption.ts | | |
| 2613 | 2613 | src/lib/return-receipt.ts | | |
| 2614 | 2614 | (inventory screens) | | |
| 2629 | 2629 | src/lib/old-stock-home.ts | | |
| 2640 | 2640 | (label designs) | | |
| RV2718 | RV2718 'return to queue' still needs orders.unlock | owner-decision | S |
| 2649 | 2649 | src/app/api/confirmation/**/reassign | | |
| 2651 | 2651 | src/components/settings/QueuePriorityCard.tsx | | |
| 2660 | 2660 | src/components/inventory/PlacementSheet.tsx | | |
| 2669 | 2669 | src/lib/keeper-statement.ts | | |
| 2670 | 2670 | src/lib/keeper-statement.ts | | |
| 2678 | 2678 | src/lib/label-sheet.ts | | |
| 2679 | 2679 | (label preview) | | |
| 2680 | 2680 | (CI, Dockerfile) | | |
| 2682 | 2682 | (label settings) | | |
| 2683 | 2683 | src/lib/label-sheet.ts | | |
| 2684 | 2684 | (label settings API) | | |
| 2685 | 2685 | (label editor) | | |
| 2686 | 2686 | src/lib/label-sheet.ts | | |
| 2687 | 2687 | src/lib/label-sheet.ts | | |
| 2688 | 2688 | src/lib/label-sheet.ts | | |
| 2689 | 2689 | src/lib/label-sheet.ts | | |
| 2690 | 2690 | (label editor) | | |
| 2691 | 2691 | src/lib/label-sheet.ts | | |
| 2701 | 2701 | (roles/shifts) | | |
| 2702 | 2702 | (roles/shifts) | | |
| RV2793 | RV2793 offer change rewrites line, loses variants | order-creation(adjacent) | M |
| 2714 | 2714 | (desk card) | | |
