# BOARD — مركز التأكيد: مين بيشتغل على شو

**One row = one agent = one cloud session = one branch = one PR.** Nobody edits a file that is owned by another row. The spec is in `docs/confirmation-center/` (`SPEC_finish_to_the_end.md`: PART A = how, PART B = what; `preview.html` = the look). `AGENTS.md` rules apply to every row.

## How a row works

1. Take the first row whose **depends-on** is `merged` and whose status is `todo`. Claim it by opening a **draft PR** titled `[ID] …` from branch `cc/<id>-<slug>` (rows that continue an existing `feat/cc-*` branch keep that branch).
2. The PR starts with a **DEFINITION OF DONE** (what must work · tests · edge cases · blockers).
3. Touch **only** the files in «owns». A file you need that is under a **LOCK** or owned by another row → do not edit it; write the one-line change you need in the PR description as a follow-up and carry on.
4. Rebase on the latest `main` before asking for merge. Green CI → merge. Red after 2 fixes → leave the PR open, say why in the PR, stop.
5. **Status is read from GitHub** (the PR with the `[ID]` prefix: draft = claimed, ready = in review, merged = merged). This file is refreshed by the orchestrator in batches; do not edit it.

## Locks (one owner at a time — the owner is the row named here)

| Shared file | Held by | Why |
|---|---|---|
| `src/lib/confirmation-center/center-pull.ts`, `pull-decision.ts` (pull engine) | E1 → then X1 | one pull function for every mode |
| `src/lib/confirmation-center/settings-model.ts`, `conflicts.ts` (rules model + validator) | R5 → then X2 | one validator, server side |
| `src/lib/permission-catalog.ts`, `permissions-core.ts`, `permission-aliases.ts`, `scripts/permission-predeploy-report.sql` | F0 (#505) — closed after merge; reopen by a row that says so | permission keys only change with their migration + tests |
| `prisma/schema.prisma` + `prisma/migrations/**` | each migration row owns **its own timestamp folder only**; `schema.prisma` edits: W6, A7, S3 in that order (queue) | additive only, `rollback.sql` always |
| `src/lib/route-registry.ts`, `route-guide-texts.ts`, `scripts/ui-inventory.json`, `nothing-unused-ships.test.ts` | Z1 (the assembly row) | one owner for the route map and the inventory |

Migration prefixes: foundation `20261130100000` · engine `…110000` · winback `…120000` · AI `…130000` · agent screen `…140000`.

## Wave 0 — foundation (orchestrator)

| ID | Title | Owns | Depends on | Status | Lock |
|---|---|---|---|---|---|
| F0 | Foundation: per-store `agentFlow` switch + 3 permission keys + spec docs (`feat/cc-foundation`) | permission files above, `agent-flow` route/lib, `docs/confirmation-center/**` | — | merged (#505, `cf7197db`) | yes |

## Wave 1 — start when F0 is merged (all independent of each other)

| ID | Title | Owns | Depends on | Status | Lock |
|---|---|---|---|---|---|
| R1 | 7-day pull replay test in CI — «flow OFF = identical pulls» (`feat/cc-replay`; finish, run, open PR) | `src/lib/confirmation-center/replay/**` | F0 | claimed — PR #507 | no |
| E1 | Engine: run the saved no-answer plan (attempt day / when / who, min gap, auto-close to «ملغاة سابقاً»); migration `…110000` | `src/lib/confirmation-center/no-answer-plan/**` (new), `prisma/migrations/20261130110000_*` | F0 | claimed (wave 1a) | **pull engine** |
| S3 | Stage 3 «شغلي» agent screen, phone first (`feat/cc-shughli`; finish, test, PR); migration `…140000` | `src/components/screens/confirmation/shughli/**`, `src/lib/shughli/**`, `src/app/api/confirmation/shughli/**`, `prisma/migrations/20261130140000_*` | F0 | claimed — PR #509 | no |
| W6 | Stage 6 winback per-offer discounts + call flow (`feat/cc-winback`; finish, test, PR); migration `…120000` | `src/lib/winback-*`, `src/components/confirmation/winback/**`, `src/app/api/confirmation/winback/**`, `prisma/migrations/20261130120000_*` | F0 | claimed — PR #510 | schema (1st) |
| A7 | Stage 7 AI mode — ships OFF; decision log + fallback (`feat/cc-ai`; finish, test, PR); migration `…130000` | `src/lib/confirmation-center/ai*`, `src/components/confirmation/ai/**`, `src/app/api/confirmation/ai-distribution/**`, `prisma/migrations/20261130130000_*` | F0 | claimed — PR #511 | schema (2nd) |
| R5 | Stage 5 rules center: model + validator + screen, migrated values = today's (`feat/cc-rules-center`; finish, test, PR). The one agent on that branch | `settings-model.ts`, `conflicts.ts` (+ tests), `src/app/api/settings/confirmation-center/**`, `src/components/confirmation/rules/**` (except `plan/`), `src/components/screens/ConfirmationRulesScreen.tsx` | F0 | claimed — PR #508 | **rules model** |
| R5-plan | No-answer plan builder UI (2–7 attempts) | `src/components/confirmation/rules/plan/**` (new) | F0 | claimed (wave 1a) | no |
| D4-list | Stage 4: orders list + status chips + smart filters + saved views | `src/components/confirmation/distribution/list/**` (new), `src/app/api/confirmation/distribution/orders/**` (new) | F0 | claimed (wave 1a) | no |
| D4-journey | Stage 4: order journey + «why it is here» | `src/components/confirmation/distribution/journey/**`, `src/app/api/confirmation/distribution/journey/**` | F0 | claimed (wave 1a) | no |
| D4-strip | Stage 4: agents strip (status now, in hand, rate, next pull, phone paired) | `src/components/confirmation/distribution/strip/**`, `src/app/api/confirmation/distribution/agents/**` | F0 | claimed (wave 1a) | no |
| D4-board | Stage 4: board view (desktop drag, phone tap-to-move) + override logging | `src/components/confirmation/distribution/board/**`, `src/app/api/confirmation/distribution/move/**` | F0 | todo | no |
| D4-manual | Stage 4: MANUAL mechanisms — give selected, spread evenly, agents-pick queue | `src/lib/confirmation-center/manual/**`, `src/app/api/confirmation/distribution/manual/**`, `src/components/confirmation/distribution/manual/**` | F0 | todo | no |
| D4-mode | Stage 4: mode bar «شغّال هلّق» + mode switch with confirm + audit (needs `confirmation.mode_switch`) | `src/components/confirmation/distribution/mode/**`, `src/app/api/confirmation/distribution/mode/**` | F0 | todo | no |
| B0 | Triage `BACKLOG_P2.md` into proposed rows (read-only; excludes storefront/landing/#491/#146); output = a PR that only adds `docs/agents/BACKLOG_ROWS.md` | `docs/agents/BACKLOG_ROWS.md` | — | todo | no |

## Wave 2 — cross-branch work, queued behind the locks

| ID | Title | Owns | Depends on | Status | Lock |
|---|---|---|---|---|---|
| X1 | `centerPickFor` returns today's pull unless `agentFlowOn(companyId, storeId)`; AI mode keeps pulling by the RULES (only MANUAL → null) | `center-pull.ts` (+ test) | E1, R1 | todo | **pull engine** |
| X2 | `conflicts.ts`: drop `MODE_AI_NOT_BUILT`; use `winbackSiblingConflicts`; `readOfferPrices` = what each offer charges, siblings included, live offers only; switching a store INTO AI needs full access (+ negative test) | `conflicts.ts`, `src/lib/winback-offers.ts` readers | R5, W6, A7, X1 | todo | **rules model** |
| X3 | Rules center mounts `WinbackRulesSection` and the plan builder (no second editor) | `src/components/confirmation/rules/**` mount point | R5, W6, R5-plan | todo | no |
| X4 | «شغلي»: `WinbackSlot` mounts `WinbackOrderCard` and passes `fallback` | shughli `WinbackSlot` | S3, W6 | todo | no |
| Z1 | Distribution page assembly at `/confirmation/distribution`: mounts the six D4 parts + `AiDistributionPanel`; removes its line from `RENDERED_BY_NOTHING`; route map + ui-inventory | `src/app/(…)/confirmation/distribution/**` page, route registry files above | D4-*, A7 | todo | **route map** |

## Ramp

Wave 1 has 14 independent rows (R1, E1, S3, W6, A7, R5, R5-plan, D4×6, B0) — that is the honest count for the confirmation work; it is not split further because the remaining parts share files. Wave 1a (started 30/11): R1, S3, W6, A7, R5, E1, R5-plan, D4-list, D4-journey, D4-strip. Next: D4-board, D4-manual, D4-mode, B0. Start 10, then the rest as agents finish. Each wave of 10 that merges with no conflicts and no red `main` → pull the next rows (wave 2 as soon as its dependencies are merged, then the backlog rows B0 produces). The number of agents never exceeds the number of independent rows.
