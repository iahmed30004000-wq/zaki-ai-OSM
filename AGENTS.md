<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

# Zaki ecosystem — how work is done here

> Everything below is BELOW the generated block above. `next dev` rewrites
> that block; anything written inside it is lost on the next run.

## The owner's rules

- **Never push to `main`.** Every change, even one line, goes on a branch
  with a PR, and is merged only when CI is green.
- **One agent per branch.** Two agents on one branch is a merge conflict
  nobody asked for.
- **Work only on `iahmed30004000-wq/zaki-ai-OSM`** (git remote `osm`). Branches
  and PRs happen there. `MKory18/Zaki-ai-CRM` and `MKory18/zaki-ai-OSM-1` are
  older copies: no work happens on them.
- **A merge is not a deploy.** Auto-deploy is off on every Coolify app
  («Manual deployments only»). A deploy is the owner's own «Redeploy» click
  after he has checked; nobody else presses it. Never push to the `coolify`
  remote, and never force-push.
- **The older copies move only when the owner says so** — fast-forward to the
  same `main` commit. Never commit on them.
- **No customer data to any external model.** A name, a phone or an address
  may only reach a model running on the owner's own machine — see
  `localOnly` below. Ad tokens reach no model at all. One exception, the
  owner's decision of 2026-11-13: the landing confirmation chat in Zaki pages
  (a separate system) may send the order and the customer's messages to its
  configured OpenAI-compatible model (AI_BASE_URL, by default
  glm.erv.zakiai.io); nothing in this repository sends data to a model
  because of it. A second exception, the owner's decision of 2026-11-26: the
  WhatsApp order bot in this repository (`src/lib/whatsapp/bot/`) may send the
  customer's WhatsApp messages, name, phone, address and orders to its
  configured OpenAI-compatible model — the same model as Sarah (by default
  glm.erv.zakiai.io/v1, the key entered on the site and sealed) — and to no
  other provider. Under the same decision the bot confirms an order on the
  customer's own clear yes and changes the name, address, city, notes and offer
  of the customer's own orders; the yes is read by code (`words.ts`), the model
  only proposes, and the file that writes orders (`order-door.ts`) never calls a
  model. It never cancels, prices, discounts or creates an order.
- **Never accept a database reset.** If `prisma migrate dev` or any tool offers to reset, drop or wipe a database, answer no, STOP and report. A new migration is written by hand, applied with `prisma db execute`, and recorded with `prisma migrate resolve --applied`.
- **Definition of Done before any work.** Every task starts with a DEFINITION OF DONE at the top of its PR — what must work · the tests · the edge cases that matter · the blockers. Reviews check against it and nothing else. Anything noticed outside it goes to `BACKLOG_P2.md` («من المراجعات») and is not fixed in the same PR. When every item is met and no blocker exists, stop. Fixed blockers in every task: CI red or an old test red · money arithmetic changed · order creation changed · customer data to an external model · a secret exposed · a destructive migration or a production write · a published contract broken · a feature removed instead of marked. At most two review rounds: «شيك» → fix the blockers only → a last «شيك» on those blockers.
- **Before any code: check that it does not already exist (the owner, 2026-12-11).** The site is huge and most cases are already built. Look in `docs/SITE-MAP.md` first. If it exists as a setting, say where and write no code. If it is missing, build it as an OPTION in the matching editor (the confirmation rules editor, the commission editor, the duplicates editor…) with switches and editable numbers — never as a one-case fixed behaviour. Every PR that adds or changes a screen, an option or a switch updates `docs/SITE-MAP.md` in the same PR (`site-map.test.ts` fails when a wired registry entry is missing from it).
- **Review subagents before every PR and before every merge.** Before opening a PR, and again before merging it, run the `code-reviewer`, `security-auditor` and `performance-engineer` subagents (`.claude/agents/`) on the diff. Fix every blocker; list should-fix items under "noticed, not fixed" in the PR. They are reviewers only (no Write/Edit): they report `file:line` · severity · one-line fix and never change code.

## The repositories

| Repository | Role |
|---|---|
| `iahmed30004000-wq/zaki-ai-OSM` | **the source of truth** — branches and PRs happen here (remote `osm`). CI builds the image `ghcr.io/iahmed30004000-wq/zaki-ai-crm:main`; Coolify does not deploy it by itself |
| `MKory18/Zaki-ai-CRM` | older copy (remote `origin`) — no work happens here |
| `MKory18/zaki-ai-OSM-1` | older copy (remote `coolify`) — deploys nothing; fast-forward only when the owner says so |

Deploys are manual: after a merge the owner checks, then presses «Redeploy» in
Coolify. See `docs/ops/DEPLOY.md`. The map of the code is in
`docs/ARCHITECTURE.md`.

## System 7 — the replies system

`MKory18/AIresponse` consumes this repository's six app events
(`src/lib/apps/events.ts`) through a signed webhook. Its contract is copied
verbatim into `contracts/oms-app-events.v1/` and is **never edited here** —
see `contracts/README.md`.

- Envelope: `{ event, at, data }`, literal. A new field at that level is v2.
- Inside `data`: adding an optional field is allowed; removing, renaming or
  retyping one is v2.
- Headers: `X-Zaki-Event` · `X-Zaki-Delivery` · `X-Zaki-Timestamp`
  (milliseconds) · `X-Zaki-Signature` = `sha256=<HMAC-SHA256(secret,
  "<timestamp>.<body>")>`.
- Enforced by `src/lib/apps/events.test.ts` («the contract the replies
  system reads») and `src/lib/apps/events-sites.test.ts`.

## Local-only AI

`aiChat({ localOnly: true })` throws `AiNotLocal` **before any network
call** when the route is not `LOCAL`. The order-intake door
(`/api/orders/ai-intake`) sets it, because the text a seller pastes carries
the customer's name, phone and address. When it refuses, the deterministic
parser does the work and the screen says why.

## Who owns what

The storefront overhaul owns its own branch and these paths — another
agent's work, not to be touched outside it:

`docs/storefront/**` · `src/app/s/**` · `src/app/lp/**` ·
`src/components/storefront/**` · `src/components/landing/**` ·
`src/components/landing-editor/**` · `src/components/store/**` ·
the `/store/*` screens · the store and landing libraries.


## The rules engine — how layers blend (RE1b)

`src/lib/confirmation-center/rules-engine/` (`resolve.ts` · `sort.ts` · `desk.ts`). Today it is lib only: nothing pulls through it until Phase 2, and no registry
entry is `WIRED`. The plan: `docs/agents/rules-editor/PLAN.md` §5. **RE2a2 wires the pull for the shared buckets** (NEW · DEFERRED_DUE · NO_ANSWER_DUE) through `rules-engine/pull.ts`, called from `center-pull.ts`
only when the store's flow is on, the engine is on (uncached, fail-closed) and the mode is RULES or AI (RE2a3; never MANUAL); OFF is today's code path. In AI mode the judge (`ai-limits.ts`) reads the same `resolve()` through `rules-engine/ai-read.ts`; with a saved no-answer plan the plan stays the authority on what is due and whose turn, the rules' filter and ordering apply on top.

**RE5a — what the pull now reads.** `order.cancelReason` · `order.lastOutcome` (codes only; the outcome is the last contact attempt's result) · `agent.quotaLeft.*` · the event `AGENT_DONE_QUOTA` · the counters (`agent.doneToday` · `agent.quotaLeft` · `queue.count` · `queue.oldest`) of WINBACK_NEW / WINBACK_OLD / RETURNS (never ISSUES) are WIRED, each with its `*.proof.test.ts`. What is left of her quota is the resolver's own answer, so a rule that reads it (`readsQuota`) cannot be one of the layers that make it: `resolve` takes it in two passes with the same `quotaLeftOf` — first without those rules, then with that quota as the fact. A relative schedule (`RELATIVE`) counts from `rule.savedOn`, the date the door (`applyChange`) stamped when the rule was saved; a rule with no date never fits and the door refuses to save one it cannot date.

**RE5b — three effects are carried out; none writes an order.** `SWITCH_PLAN` is read by `resolve` itself, like SWITCH_RULE: the strongest fitting layer's plan counts as the only enabled plan for that answer, once, never saved. `POSTPONE` (bucket, minutes) and `NOTIFY` (text) come back as `effects` and `rules-engine/effects.ts` carries them out inside the pull: POSTPONE holds the bucket back for her for those minutes after HER last pull from it (read from the claim-history lines already read), NOTIFY writes one SYSTEM_ALERT in her own bell through `createNotification` — the rule's text only, once per text per day, at most `NOTIFY_DAILY_CAP` a day. **`MOVE` and `LIST` were removed (P0, 5/12):** MOVE mixed the lanes (the owner's lanes + breakers replace it) and LIST is manual mode's job; `the-guard-has-no-move-and-no-list.test.ts` keeps them out. **Every door that hands an order to an agent is the guard or is declared** in `src/lib/confirmation-center/guard-doors.ts` (guard · veto · own mode · win-back stopped); `guard-doors.test.ts` fails on a new undeclared writer of `claimedById`.

**MAT-1 — materials, not buildings (all additive, OFF unless a rule reads them).** Facts: `order.sinceLastCall` (minutes since the last contact attempt — read in the window's own select, no query per order) · `order.sinceCancel` (the win-back and returns baskets only: minutes since the loss, the same figure `order.age` reads there; a live order was never cancelled, so on the shared baskets it is «غير متاح» and the checker says so — `FieldDef.availableIn`) · `order.createdOn` (the calendar DATE in the STORE's timezone) · `order.currency` · `order.postponements` · `order.lastCallSeconds` (null = not measured). **The relative day** «اليوم» / «اليوم − N» is the plain string `TODAY` / `TODAY-N` on a `date` field (backward compatible: a real date reads as before), resolved purely from the store's day in the facts (`resolveOperand`). Not wired, on purpose: shipping state and open issues (the pull's own readiness holds them at one value for every dealable order) · replacement link (the basket already says it) · city (part of the customer's address) · held-for (the pull excludes what is held for others before any rule). Proof: `the-pull-reads-the-time-since-call-and-cancel-the-creation-day-and-the-order-state.proof.test.ts`.

**One resolver.** `resolve(state, agent, moment) → { buckets, filters, caps, stack, quotaLeft, pullFrom, exhausted, effects, why }`. Pure: no clock, no database, no
randomness — the instant is a parameter, and the same inputs give the same answer however the rule arrays are ordered. Everything that needs «what would she pull»
(the pull, today's table, the summary, «check an agent», the dry run, the canvas) reads this function and keeps no second copy of the logic.

**Which layers apply.** A rule is a layer for an agent at a moment when: it is on and not locked · an assignment names her or one of her roles · it is in no plan
or in an enabled one · its schedule/days/validity fit, or its event fires (read from the queue facts passed in) · it has not ended · its conditions about the agent,
the queue and the time hold (conditions about the order are kept as the bucket's filter). Anything else is the identity — it changes nothing.

**Layer order (bottom → top; the top one has the last word).** The `better` chain of the special rules, read upwards: a one-off («عابرة») sits above everything in
its scope · level (named person/role 3 › product/source 2 › store 1 › all 0 — every engine layer is named, so 3; the base rules sit below) · plan order (the rule
the plan lists first is stronger; a rule in no plan comes after) · more conditions · later start · smaller id. A rule has no creation time, so the id ends a tie.

**Blend modes.** `S` = the state so far (it starts as today's base rules, passed in as data), `L` = what the layer says:

| Blend | buckets | filters (per bucket) | caps (per bucket) | stack (ordering) |
|---|---|---|---|---|
| **يستبدل** REPLACE | `:= L.buckets` | `:= L.filters` for the named buckets | `:= L.caps` for the named buckets | `:= L.stack` for the named buckets |
| **يضيف** ADD | `S ∪ L` (new ones after the existing, in L's order) | an added bucket brings its filters; an existing one does not change | added: `L.cap`; existing: `S.cap + L.cap`; «بلا حد» wins | added: `L.stack`; existing: unchanged |
| **يقيّد** RESTRICT | `S ∩ L` (empty = refused as a coverage gap, state kept) | `S.filter AND L.filter` | `min(S.cap, L.cap)` | unchanged |
| **يرتّب** ORDER | unchanged | unchanged | unchanged | `:= L.stack` for the named buckets; the pieces L does not name stay after it, in their order |

Details that are decisions, not table cells: a layer with no PULL (a quota alone) leaves the buckets alone and works per period (`RUN · HOUR · DAY · AGENT ·
IN_HAND`) — REPLACE sets the periods it names; a REPLACE that names buckets rewrites each of them whole. A cap that is absent is «بلا حد». `AGENT` counts what she did
in every bucket today. SWITCH_RULE is read once from the layers that fit, the strongest having the last word (so it cannot chain); list, move, postpone, notify and
switch-plan are handed back as `effects` for whoever carries them out.

**Seven guaranteed properties** (tested): (1) a layer that is off, locked, ended or outside its mask is the identity · (2) an ordering piece that is off is skipped
and keeps its settings, and with every piece off the order is today's · (3) «بلا» is a piece with no effect · (4) one answer, never a set, never random · (5) RESTRICT
cannot widen and ORDER cannot change who is in · (6) no coverage gap: a restriction that would leave no bucket is refused · (7) with no engine layer the answer is
exactly the base.

**Ordering stack** (`sort.ts`). The top piece that is ON decides, the next breaks its ties; OFF is skipped, «بلا» does nothing; a source nobody ranked goes last. The
final tie-break is `createdAt` then `id` — so with every piece off the order is today's `createdAt` ascending.

**Facts hold no customer.** `OrderFacts`/`SortFacts` carry ids, counts, times and the order's own value in its own currency (never converted). No name, phone or
address exists in them, and tests read the source to keep it so.


**MAT-2 — materials for the team, the agent's time and her roles (all additive, OFF until a rule uses them; no layer ⇒ today's pull byte-identical).** Fields: `agent.pulledSince.<bucket>` (orders she pulled since her last pull from the bucket today — all her pulls if none; counted by `counters.ts`) · `agent.checkedIn` / `checkedOut` / `minutesSinceCheckIn` / `minutesSinceShiftStart` / `forcedHoursNow` (read-only, from the desk and the pull's own forced hours) · `team.doneToday.<bucket>` / `team.inHand` · `peer.doneToday.<bucket>` / `peer.inHand` — colleagues the RULE names in the condition's `of` ({userIds, roleIds}, summed) · the event `PEER_DONE_QUOTA` (`when.watch`; fires when ANY named colleague has spent her limited quotas — read through the same `resolve()` for her, without the team, so no loop; a quota «in her hand» is not counted for a colleague) · a quota period `per: 'EVERY'` + `everyMinutes` (period key `EVERY_<N>`, counts the pulls of the last N minutes from `Counters.pullsAtMs`). **Cost:** team/peer facts are read only when a rule reads them (`readsTeam`), in a fixed number of reads — one store-wide read of today's lines, one of the orders in hand, one desk read for the named colleagues (+ one for the members of named roles) — never one query per girl. **`agent.role` now matches ANY of her roles** (`readAll`: «هو»/«من بين» on any, «مش»/«مش من بين» on none); `role` stays the first role; a single-role or role-less agent answers exactly as before. The conflict checker judges them with the existing codes (`QUOTA_NEVER_MET` for an «every N minutes» above her pace and for a colleague event nobody can trigger, `FILTER_EMPTY` for a colleague the desk does not have). Proof: `the-pull-reads-the-team-the-agent-time-and-her-roles.proof.test.ts`; sentences: `materials-words.ts`. The dry run does not read the team (a rule on it does not fit there).

**P2 — the cycle and the twins rule (التأكيد; all additive, OFF until a rule uses them; no such rule ⇒ today's pull byte-identical).** Two registry actions, both WIRED with `the-cycle-deals-the-lanes-of-the-owner.proof.test.ts`:

- `CYCLE` (PULL trigger, «يستبدل», param `slots`, kind `'slots'`): the owner's lanes — each `{ nameAr, bucket, take, filter? }`: a name, the basket it is dealt from, how many orders in its turn, and a condition that reads the ORDER only (a lane is a basket narrowed by its own filter). `shapeOf` makes the buckets those of the lanes and hands the action back as an effect; the strongest layer's cycle has the last word (`cycle.ts › activeCycle`). Where she stands is NOT stored: `cyclePosition` replays her day's history lines (`engine.cycle = {rule, slot}`, written by the pull through `meta`), so a new day starts at the first lane, and a lane with nothing to give is passed over (the next lane is tried, and the lane that dealt is what the replay then counts). No lane name, number or basket is in code — they are the rule's data.
- `TWINS` (`on`): «توأم الطلب يلحق السحب». No rule that speaks of it = on, as the pull has always been; the strongest rule's `on: false` goes into the pick's `meta` (`twins: false`) and `confirmation-queue.ts` then skips `holdTwinsForPuller` for that pull. «الزبون على الخط» stays a declared door in `guard-doors.ts` (a veto the guard owns, not a rule).

The camera covers both: `CYCLE_LANE_EMPTY` (WARN: a lane whose condition never holds or asks what its basket does not carry) and `CYCLE_TWO_AT_ONCE` (ERROR: two cycles of the same strength reach the same girl at the same time). Lanes are validated at the document door (`readSlots`: 1..8 lanes, unique names, real basket, take 1..100, ORDER-only condition). Properties for any owner's rules (seeded; `the-rules-hold-their-guarantees-for-any-owner.property.test.ts`): one answer however the document is ordered · no saved state leaves «الجديد» uncovered · the cycle's place is always a real lane. The visual authoring of lanes arrives with the editor's screens (P6); until then a cycle is written through the rules door like every other rule.

**P3 — the breaker between her list and the bank, and the list policy (الاسترجاع والمرتجعات; all additive; win-back's own switches stay OFF until the owner says).** Two registry actions and three facts, all WIRED with `the-breaker-feeds-her-from-the-list-or-the-bank.proof.test.ts`:

- `FEED` (PULL trigger, «يستبدل», per win-back basket `WINBACK_NEW` · `WINBACK_OLD` · `RETURNS`): which sources feed her NOW and in which order — `LIST` (her own list) · `RETURNED` (a win-back somebody worked that came back) · `POOL` (the bank). No rule = all three in the order the pull has always dealt them. The strongest layer has the last word per basket (`feed.ts › activeFeeds`); `winback-pool-pull.ts` takes it as `PoolAsk.lanes`. The queue's numbers (`queue.count.*`) never read it. **The breaker is not a new piece: it is a stronger FEED rule whose condition reads her list** — `agent.list.open` (open rows she holds) · `agent.list.untouched` · `agent.list.ageMinutes` (the oldest hand-out's age), read by `listFactsOf` only when a rule names them. «While she has a list she is fed only from it» = `FEED [LIST]` when `agent.list.open ≥ 1`; «after X days, the bank first» = `FEED [POOL, LIST]` when `agent.list.ageMinutes ≥ X·1440`; «list done» = no open row, the rule says nothing.
- `LIST_POLICY` (PERIODIC trigger, «يضيف», `noAudience`): the two numbers `winback-private-list.ts` used to hold — `expireDays` (what nobody touched leaves a list for the bank; was 3) and `idleShifts` (a list nobody touched for this many full shifts moves to the active girl with the fewest open rows; was one). The job (`jobs/definitions/winback-lists.ts`) and the list screen read them through `rules-engine/list-policy.ts › listPolicyFor`; with no rule (or the engine off, or an unreadable document) the numbers are `LIST_POLICY_DEFAULT` = the old ones, so a store that wrote nothing behaves exactly as before. The rule's `everyMinutes` is its cadence (a job that wakes every 15 minutes looks once per period, no stored last run). `winback-private-list.ts` holds no number now: `expireLists(…, days)` and `autoMoveIdleLists(…, shifts)` take them; `lastFullShifts(cal, now, n)` generalises `lastFullShift`.

The camera: `LIST_POLICY_TWICE` (ERROR: two enabled rules with different policy numbers — the job would have to guess); a rule holding only store-wide settings is never `TRIGGER_NO_AUDIENCE`. Untouched rows still return to the bank only (other destinations need a new generic piece — `BACKLOG_P2.md` P3-2).

**P4 — «المكرر» on the seven doors (the decision, the alert and «جرّب على أمس» are live; the cancel is P7's; all additive, OFF until a rule uses them; no duplicates rule ⇒ every door does exactly what it did).** One function, `rules-engine/duplicates/intake.ts › handleIntakeDuplicates(client, {door, companyId, orderId, userId?})`, is called once by every door, AFTER the order's own transaction: PUBLIC_ORDER (landing page · storefront) · ABANDONED_CART (the same engine with a cart attached) · MANUAL_FORM · AI_INTAKE · API_V1 · TELEGRAM · FILE_IMPORT (the route, after each order's own transaction). `the-seven-doors-call-the-one-duplicates-function.test.ts` names all seven against `INTAKE_DOORS` and fails on a new door. It never throws, refuses nothing, and writes one history row (`DUPLICATE_DECISION`, order ids and numbers only) and the alert; it still writes the old advisory flag (`flagRecentTwins`) for the live doors.

- «The same»: the same customer row (the normalised phone) + the same product (head or a line) + the owner's window — the same store-day by default, `DUPLICATE_WINDOW {hours}` (INTAKE · «يضيف» · `noAudience`, 1..168) for «آخر N ساعة». What is not a twin (`shape.ts › OUT_OF_PLAY`): refused, delivered, returned, cancelled or failed orders and replacements/win-backs (`replacesOrderId`).
- The rules: INTAKE rules that hold `DUPLICATE {verdict}` or the window, or ask about the twins (`intake.twin.*`: `stage` · `inHand` · `quantity` · `variant` · `offer` · `lines` · `identity` · `count` — CODES only; the name and address are compared inside `shape.ts` and only `SAME`/`DIFFERENT` leaves) are read by `evaluateTrigger` (`decide.ts`); the strongest verdict makes the plan (`plan.ts`); the ALERTs are carried by `carryAlerts`. Which situation gets which verdict is the owner's rule — the table a–i of the brief is DATA (the default rule set arrives in P5), never code. Seven verdicts: `KEEP_BEST_CANCEL_REST` · `KEEP_OLDEST` · `KEEP_ONE_CLEAR_VARIANT` · `CANCEL_NEW` · `CANCEL_CONTAINED` · `ASK_RAISE_QTY` · `KEEP_NEW`.
- A plan is a DECISION, not an act. Whatever the verdict (property test `the-plan-never-breaks-the-protections.property.test.ts`): it cancels only OPEN orders, never one a girl is on (she is told: `tellUserIds`), keeps what it does not cancel, and gives one answer however the twins or the rules were ordered. **P7a — the writer that really cancels (`duplicates/carry-out.ts`; no migration; OFF until the owner has a duplicates rule on).** `handleIntakeDuplicates` calls `carryOutDuplicatePlan` once, after the decision row: it skips every decision with `executable: false` and every plan with nothing to cancel; it cancels only an order still OPEN and not in a girl's hands NOW (read again), through `endOrder` (stock released, status log, event for System 7) as REJECTED · `DUPLICATE_ORDER` · «مكرر من طلب #…», conditional on the version it read, by the company's bookkeeping account — never in a girl's name. The cancel's status-log note starts with `DUPLICATE_CANCEL_MARK` (`src/lib/duplicate-cancel.ts`); every reader of refusal statistics (`agent-scorecard` · `team-performance` · `eod-report` · «شغلي» · the desk's numbers · the moderators' rates) asks through `notDuplicateCancelLog` / `notDuplicateCancelled`, so the rule's cancel is nobody's refusal while a person's own «مكرر» refusal (no mark) counts as before. A PENDING conversion of the cancelled order is marked SKIPPED (one already sent cannot be taken back); the girl who held it is told by order numbers only; a call-back it had promised is written on the kept order as a line, never as a date. It does NOT hand the kept order to a girl (`claimedById` is the guard's ledger — BACKLOG P7-2) and adds no field to the media buyer's frozen feed (the duplicate is already told by `rejection_reason`). The wholesale exemption (a column — a migration that stops at the coordinator) is P7b.
- **P7b — «زبون جملة» (the only migration of the duplicates work: `20261206120000_customer_duplicates_exempt`, two NULLABLE columns on `customers`, additive, with `rollback.sql`; stops at the coordinator).** `Customer.duplicatesExemptAt` (+ `duplicatesExemptById`): NULL = not exempt = every existing row. `handleIntakeDuplicates` returns before any twin read, decision row, alert or cancel for a marked customer; «جرّب على أمس» leaves him out too (`DryDuplicateOrder.exempt`). Set only through `PUT /api/customers/[id]/duplicates-exempt` `{ exempt: boolean }` under `confirmation.rules_edit`, audited (`CUSTOMER_DUPLICATES_EXEMPT[_CLEARED]`), idempotent. The advisory twin flag (`flagRecentTwins`) is not read by the column. Its screen is the switch on the customer's card (P6b-2: `orders/WholesaleSwitch.tsx`, drawn only for `confirmation.rules_edit`, one `GET` to read and one `PUT` per press, asks before turning on).
- **The file import is alert only**, on the order's own date (`ALERT_ONLY_DOORS`): its orders are dated history from the old system, already confirmed and shipped; its decision is recorded with `executable: false`, and the writer must skip every plan with `executable: false`.
- The camera: `DUPLICATE_WINDOW_TWICE` · `DUPLICATE_WINDOW_READS_TWIN` · `DUPLICATE_VERDICTS_CLASH` (all ERROR). «جرّب على أمس»: `duplicates/yesterday.ts › duplicatesDryRun`, returned by the dry-run door as `duplicates` (counts only, nothing written or told). Proof: `the-triggers-decide-the-duplicates-on-all-seven-doors.proof.test.ts`. The five-minute in-memory limiter of `public-order.ts` stays; it is no longer the only guard.

**P5a — the default rules are DATA (`rules-engine/defaults.ts`; additive, OFF until the owner installs and switches on; no engine layer ⇒ today's pull byte-identical).** `defaultRules()` is the owner's table a–i of the duplicates (INTAKE · `DUPLICATES`) plus the list policy at the old numbers (`LIST_POLICY` 3 days / 1 shift, PERIODIC every 15 minutes = the job's own tick, so it is looked at on every wake) — ordinary `Rule`s with ids `default-*`, no person inside, holding **no rule that shapes the pull** (that is why the set gives today's pull exactly: `the-default-rules-give-todays-pull.test.ts`, real pull route, engine off vs on). `installDefaults(client, scope, env)` writes it through the guard (`saveEngine` → `applyChange`, a `RESTORE`) as ONE new version, **only for a store that has written nothing** (no rule, no plan, no assignment — a store whose only document is a switch counts as nothing); anything else is `HAS_RULES` and nothing is written (never an overwrite); every switch the store has is kept, so installing never turns the engine on. It runs only when the owner asks, from `POST …/rules-engine/defaults` (`rules_edit`; `GET` says `canInstall` and `isDefault`) — **never automatically in production, no migration, no script**. «افتراضي» is not stored: `isDefaultVersion(doc)` is computed (the rules equal `defaultRules()`), so one edit of any rule drops the label and it can never be stale. **Duplicate alerts reach the store's confirmation supervisors**: the additive ALERT parameter `toSupervisors` (`alertsOf` → `supervisors: true`; `carryAlerts` resolves `confirmation.supervise` for the store through `resolveAudience` AT THE MOMENT it carries — a new supervisor hears at once, no saved list goes stale; a failed read tells the named people only and never throws; the once-per-person-per-text-per-day rule still holds). `DUPLICATE` (the verdict) is `noAudience` like the window, and an ALERT with `toSupervisors` needs nobody assigned, so the camera (`TRIGGER_NO_AUDIENCE`) is silent on the set. The model that writes the rules from the store's numbers is P5b.

**P5b — «اقترح عليّ»: the rule-writing model, on AGGREGATED numbers only (`rules-engine/ai-templates/`; additive; it proposes and SAVES NOTHING; no migration).** The owner's decision of 2026-12-06: the same OpenAI-compatible model as Sarah (the assistant `rules`, «كاتب القواعد», in «إعدادات الذكاء» — its provider, key, wording and ceiling are the AI settings'), on the store's own aggregates, with **no name, phone, address, order, agent, product, source or money in anything it is sent**. `facts.ts` counts the last 14 days' pulls per basket, per hour and per weekday (pulled · reached · confirmed, the median minutes to the first call) — every field is written out, nothing is spread from a row. `payload.ts` adds the `vocabulary` read from the registry (only WIRED entries, only the order's own codes and times — never value, product, offer, source or region — and only the pieces that take no list of the store's sources or amounts) and the NUMBER of existing rules (never their names, which are free text). `the-ai-rule-suggestions-write-nothing-and-send-no-customer.test.ts` walks every key, plants a customer and reads the real outgoing body. The model fills a small fixed form; `answer.ts` builds the ordinary `Rule` from it and puts it through `validateRule` — so a suggestion is a PULL rule and nothing more (no assignment, never locked, protected, one-off, ended or on another trigger; anything outside the form or the policy is dropped and counted; at most four). `suggest.ts › askRulesModel` asks once and never throws (a missing, capped, slow, broken or unreadable model is a word: `aiFailure`); `judgeSuggestions` puts each through `applyChange` as the save it WOULD be, for the widest audience, written nowhere (an ERROR drops it, warnings travel with it); `dryRunSuggestions` replays yesterday under the document in force and under it plus the suggestion — a suggestion the 8-second budget did not reach says so, never a guess. **Applying is the owner's «احفظ» in the editor through the ordinary door** (`PUT …/rules-engine`, `SAVE_RULE`), where he chooses who it is for; the folder imports no writer of the engine's store and no `db` (a source test), and `ai-proposal-only.test.ts` now watches `askRulesModel`. Door: `POST …/rules-engine/ai-suggest` — `confirmation.rules_edit` AND `ai.assist` (`requireAssistant`), three answers a minute per person.

**P6b — the editor draws what the engine already does (UI only; no migration; nothing is written but the draft, except the defaults install after an explicit confirm).** P6b-1 `simple/start/` — one start card: «القواعد الجاهزة» (the P5a door, ask → confirm → one POST → reload) and «اقترح عليّ» (the P5b door, `ai.assist`; «حطّها بالمسودة» = `SAVE_RULE` into the undoable draft, no assignment). P6b-2 — the «زبون جملة» switch. **P6b-3 — the effects row (`builder/EffectsRow.tsx`, pure pieces in `builder/model.ts`).** What a pull rule can also DO beyond pulling is READ from the registry, never listed in the UI: a WIRED action with no trigger of its own whose parameters are all of a kind the row can draw (`effectOffers`) — today CYCLE · FEED · TWINS · POSTPONE · NOTIFY; the widget is chosen by the parameter's kind, its words/limits/values are the registry's (`ParamDef.values` for a `bucket`/`textList` the editor offers, `valueLabelsAr` for the owner's words). An effect rides in the rule's `then` beside the PULL (`keep.then`, `EFFECT` builder action); switching one on adds a first value for every parameter and the engine's own sentence says what is still missing (a lane with no name); an effect that does not go with the rule's blend is greyed with the reason; the live sentence says the effects (`describe.ts › effectPhrases`). A lane's own condition (`filter`) is kept untouched when its name, basket or number is edited — drawing it is BACKLOG P3-3. LIST_POLICY / DUPLICATE / DUPLICATE_WINDOW / ALERT are INTAKE/PERIODIC rules, not pull rules: they come with the duplicates screens (BACKLOG P4-8).

**P4-8 — «قواعد المكرر» on screen (`simple/duplicates/`; UI only; no migration, no door; the draft is all it writes).** One card in its own shell slot (`duplicates`, under `start`, both modes): the window (`DUPLICATE_WINDOW`: ONE rule `dup-window`, switched OFF when emptied — never deleted), the store's duplicates rules as sentences with a switch and «عدّل», and a form for a new one: the situation as chips of the WIRED `intake.twin.*` facts that carry a list of values, a verdict from `DUPLICATE_VERDICTS`, and an alert that ALWAYS goes to the confirmation supervisors (`toSupervisors`) so a rule needs nobody assigned. Everything it offers is the registry's — no verdict, situation or number is written in `model.ts` (a source test); the owner's default table (a–i) goes through the form and comes back equal (`ruleOfDuplicates(formOfDuplicates(r)) = r`; conditions keep their places, what the form does not edit — the count fact, any other action — never moves). The save is the ordinary `SAVE_RULE` and the engine's own sentence refuses what it refuses. `describeRule` now speaks INTAKE and PERIODIC rules in the owner's words («لما يدخل طلب: لو … · أبقي الأفضل وألغي الباقي · نبّه مشرفي التأكيد: «…»»), which also fixes the library cards of the default rules. The cancel is still only the writer's (P7a), for a rule the owner switched on.

**PH1 — the editor on a phone (layout only; no migration, no door, no feature removed; the desk is byte-identical).** Under 768px (`useIsPhone`; a browser without `matchMedia` is the desk): with no stored choice the editor opens «بسيط» (`modeOf(…, phone)` — the stored choice still wins); the dock's tabs are ONE row that scrolls by finger, each tab full size with the icon beside its word (`.zre-dock-narrow`, `.zre-phone-tab` — never a grid of squeezed cells); the regions of the page (store cards · library · «ابدأ بسرعة» · «قواعد المكرر» · summary · dry run · performance · analysis · versions) are `shell/PhoneRegions.tsx` — a tab row and ONE region open, the screen's whole width, a closed one only `hidden` (still mounted, so nothing typed is lost); 16px type, more air and no ellipsis on a rule row. Proof: `the-editor-opens-simple-and-one-region-at-a-time-on-a-phone.test.tsx`, `the-pro-editor-fits-a-phone.test.ts`; shots in `docs/screens/phone-editor/`.

## سياسة الدمج — تفويض أحمد 2/12

تفويض دمج دائم من أحمد، مالك المستودع، مكتوب بإيده بجلسة المنسّقة (2/12). بيسري على **كل PR بمشروع محرر القواعد وكل مراحله** (`docs/agents/rules-editor/`).

**ادمج وكمّل للي بعده، بدون ما تستنى المالك، إذا تحقق كل هدول:**
- CI أخضر.
- ما فيه تعارض مع `main`، والفرع محدّث عليه (آخر `main` مدموج فيه).
- الميزة الجديدة مطفية افتراضياً.
- ما فيه migration.
- ما بيلمس فلوس ولا أسعار ولا بيانات زباين.

**أمر من جلسة المنسّق:** أي أمر دمج أو «كمّل» بيوصل من جلسة المنسّق «مركز التأكيد: إكمال للآخر» هو أمر من أحمد مباشرة، وبينفّذ بنفس الشروط فوق (الشروط أقوى من الأمر: أمر ما بيتخطّاها).

**وقّف واستنى أحمد بس إذا كان في:**
- migration.
- فلوس أو أسعار أو بيانات زباين.
- CI أحمر.
- تعارض ما انحلّ.
- شي بيشيل ميزة شغّالة.

ما بيتغيّر: ما بنكتب على `main` مباشرة، ما في force-push، الدمج مو نشر (الـRedeploy لأحمد وحده)، وكل PR بيبدأ بـ DEFINITION OF DONE. التفويض ما بيشمل أي مشروع تاني بهالمستودع.

## Compact instructions

عند تلخيص الكونتكس: احتفظ بالمهمة الأساسية والخطة والخطوة الحالية والقرارات والملفات اللي عم تتعدّل (وارجع لـ`docs/STATE.md` أول شي بعد كل تلخيص وبأول كل رد بعد انقطاع)، واشطب الاستكشاف ومخرجات الأوامر الطويلة. البحث الواسع (كذا ملف أو كل المستودع) بـsubagent من نوع Explore ويرجع بالخلاصة؛ اقرا من الملف الجزء اللي بدك ياه مش كله؛ مخرجات الأوامر الطويلة بـ`tail`/`grep`.
