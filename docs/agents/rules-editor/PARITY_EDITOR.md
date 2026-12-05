# PARITY_EDITOR — محرر القواعد (Rules Editor), final parity gate

**Verdict: 41 PASS / 5 FAIL** (+ B15 and 4 more items NOT RUN, listed in §8 — not counted as PASS).
Reviewer: built nothing, fixed nothing. Base: `main` @ `5f975a5` (#605, RE5c3). FIX-SUM (#606) was still open at the time of the walk — see §9.

## How it was checked (honest)

- **The real app, run locally**: `next dev` on a throw-away local Postgres 16, `prisma migrate deploy` (all migrations), the repo's demo seed (`SEED_DEMO_PASSWORD` local-only, owner e-mail `owner@demo.local`), local-only `JWT_SECRET` / `APP_ENCRYPTION_KEY`. No production data, no real secret. Chromium/Playwright, **1280×900 and 390×844 (touch)**. Real sessions per role: owner = `SUPER_ADMIN`, supervisor = `CONFIRMATION_SUPERVISOR`, agent = `CONFIRMATION_AGENT`.
- Fixture (SQL + owner doors, throw-away DB): country work hours 00:00–23:59 and no weekend, +24 cloned `NEW` orders (5 sources, values 5–60, ages 1 h–7 d), one agent checked in, agent flow `NEW` (`PUT …/agent-flow`), engine ON and editor ON (`PUT …/rules-engine/switch {enabled:true}` / `{editor:true}`), tour dismissed.
- Everything below that says «measured» was read from the running page or door. Rows that rest on a unit/proof test say so. Rows that could not be walked are in §8 as NOT RUN.
- Harness note: the production build was run as `NEXT_DIST_DIR=.next-verify next build`; Turbopack compiled and wrote the stylesheets, then the type-check stopped on `.next/dev/types/validator.ts` (the dev server's own generated file, not this code) — same situation `quality-gates.test.ts` documents. The CSS numbers come from that build.
- Screenshots: `docs/agents/rules-editor/parity/*.jpg` (13 files, 0.7 MB; throw-away demo seed only).

## 1. A0c «nothing decorative»

| id | req | screen · role · viewport | expectation | measured | result | file path |
|---|---|---|---|---|---|---|
| A01 | A0c / REQ §10b | registry dump (unit run) | every `WIRED` entry names an existing `proof` e2e test that drives the real pull and shows off = today | **57 WIRED / 29 PLANNED**; the 5 proof files all exist, all drive `POST /api/confirmation/pull` over the replay DB and contain an off case; `wired-proofs-prove-the-real-pull.test.ts` green | **PASS** | src/lib/confirmation-center/rules-engine/registry.ts:116 |
| A02 | A0c | real app, agent pull, owner door | a rule built through the editor changes the real pull, and switching off stops it | rule «طلبات الليل أول» (TIME_WINDOW 22→06) built by the template + drag-assign + «هلق» save; agent pull returned **ORD-PAR-0013** (created 22:41 UTC, inside the window) although the oldest NEW was ORD-PAR-0020; engine switched OFF → same agent pull returned **ORD-PAR-0020** (today's oldest-first); engine back ON | **PASS** | src/lib/confirmation-center/rules-engine/pull.ts |
| A03 | A0c `wiredOnly` | builder UI (owner, 1280) | no PLANNED entry is drawn | buckets drawn: الجديد · المؤجّل · لا رد · استرجاع جديد · استرجاع قديم (all WIRED); filter chips: حالة · عمر · مصدر · قناة · محافظة · قيمة (all WIRED); no RETURNS / ISSUES / LIST / MOVE / POSTPONE / NOTIFY / SWITCH_PLAN control anywhere | **PASS** | src/components/confirmation/rules-editor/simple/builder/RuleBuilder.tsx |
| A04 | A0c `wiredOnly` | `GET /api/confirmation/rules-editor/options` (owner + supervisor) | no PLANNED entry in the door the editor reads | the `order.bucket` field's value list carries `RETURNS «المرتجع»` and `ISSUES «المشاكل»` (both PLANNED buckets) — not drawn in the UI today, but in the door | **FAIL** | src/lib/confirmation-center/rules-engine/registry.ts (field `order.bucket` values) · src/app/api/confirmation/rules-editor/options/route.ts:26 |
| A05 | A0c | simple editor, owner, 1280 | every drawn control changes real state | operated and read back from `GET …/rules-engine`: use template → rule in draft; «احفظ القاعدة»; drag chip → assignment `as-r-…` in the document; «من بداية الدوام الجاي» → `pending` (banner + «إلغاء التعديل المعلّق» → `pending:null`); «هلق» + «احفظ» → rule in force, `previous` +1; quota field → sentence «كل يوم: 7 جديد»; source pill list; piece select; day/time chips; switch doors (§4). No drawn-but-inert control found among those operated | **PASS** | src/components/confirmation/rules-editor/simple/** |
| A06 | A0c | `PUT …/rules-engine/switch {enabled}` response | the answer tells the stored truth | with `editor:true` stored, `PUT {enabled:true}` answers `"editor": false` (a following GET says `true`). The bare `answer(...)` at the end of the handler passes no winback/editor values | **FAIL** | src/app/api/settings/confirmation-center/rules-engine/switch/route.ts:275 |

## 2. Owner scenarios, end to end in the browser

| id | req | screen · role · viewport | expectation | measured | result | file path |
|---|---|---|---|---|---|---|
| B01 | A4b examples, simple mode | owner, 1280 | the three owner example rules are buildable by hand | three templates drafted from the library/builder (الاسترجاع القديم للأسبوع الجاي · طلبات الليل أول · نطاق القيمة أول); sentence shown for each («الأسبوع الجاي من 4 لـ6: تسحب استرجاع قديم وجديد · مرة وحدة»); «طلبات الليل أول» saved and in force; the other two reach the draft, the save bar says «ما في تعارض». A hand-built rule (name + source ranking + quota 7) also reaches the draft | **PASS** | docs/agents/rules-editor/parity/simple-saved-assigned-1280.jpg |
| B02 | A7 assign by drag | owner, 1280, mouse | chip dropped on a rule card assigns | agent chip → «طلبات الليل أول»: live line «… صارت على «طلبات الليل أول». ما في تعارض»; after save the document has the assignment | **PASS** | src/components/confirmation/rules-editor/simple/library/RuleLibrary.tsx |
| B03 | A7 touch + refused drop | owner, 390, touch (CDP touch events) | touch drag works; a refused drop says why in Arabic and assigns nothing | touch drag from the chip onto a rule that pulls only «استرجاع جديد»: **refused**, the card stays «ما حدا مربوط فيها», sentence: «ما انحفظ: السبت 2026-12-05 من 0:00 لـ23:59 بوقت دوام ما في ولا موظفة بتسحب «الجديد» وإلها حصة باقية — «تجربة لمس» و«طلبات الليل أول» هي اللي بتسكّرها … خلّي وحدة منهم على «الجديد» بهالوقت»; no h-scroll (390/390) | **PASS** | docs/agents/rules-editor/parity/simple-touch-drag-refused-390.jpg |
| B04 | A6b one-off | simple + pro editors, owner | a «عابرة» rule can be authored with its end; it ends by itself and the base returns | **no control authors it**: the simple form is hard-wired `oneOff: false` and has no end/dates/count control; the pro properties panel only *shows* an end for a rule that already is one-off; no template yields one. (Engine side is proven — see B05.) | **FAIL** | src/components/confirmation/rules-editor/simple/model/rule-form.ts:48 · src/components/confirmation/rules-editor/pro/panels/PropertiesPanel.tsx:124 |
| B05 | A6b one-off, engine | proof tests | the one-off ends by itself, the base returns | `the-one-off-ends-and-the-base-returns.test.ts`, `oneoff.test.ts` green (§4 vitest) | **PASS** | src/lib/confirmation-center/rules-engine/the-one-off-ends-and-the-base-returns.test.ts |
| B06 | A5 quota → next bucket | proof + builder | the quota moves a girl to her next bucket | builder takes the quota and says it in the sentence; real-pull behaviour is `the-pull-follows-the-quotas.proof.test.ts` (green) and `the-quotas-spent-say-so.test.ts` (green). Not re-driven in the browser | **PASS** | src/lib/confirmation-center/rules-engine/the-pull-follows-the-quotas.proof.test.ts |
| B07 | A5+ source ranking | builder, owner | the source list is the LIVE one | pills = TikTok · Facebook Ads · Google Ads · Instagram · WhatsApp = exactly `select distinct source` of the DB and the `order.source` options (`"source":"LIVE"`); «اللي ما انرتّب بيروح آخر» line | **PASS** | src/app/api/confirmation/rules-editor/options/route.ts |
| B08 | A5+ order value ordering | builder + proof | «نطاق القيمة أول» orders the pull | template drafted and judged; ordering proven by `the-pull-follows-the-ordering-stack.proof.test.ts` (`VALUE_RANGE_FIRST` in `WIRED_PROOFS`), in the order's own currency | **PASS** | src/lib/confirmation-center/rules-engine/the-pull-follows-the-ordering-stack.proof.test.ts |
| B09 | A8/D winback buckets | switch door, owner | shared pool, backlog release, winback pull are OFF by default and work when switched on | defaults all `false`; `{winbackPool:true}` → 409 `WINBACK_POOL_NEEDS_RULES`, `{winbackRules:true}` → 409 `WINBACK_RULES_MISSING`, `{winbackRelease:{enabled:true,…}}` → 409 `WINBACK_RELEASE_NEEDS_RULES` (Arabic sentences, nothing written: «no switch that does nothing»); `{winbackPull:true}` → 200 (turned back off). Working behaviour = `the-pull-hands-a-winback-order-…proof`, `the-shared-winback-pool-end-to-end`, `the-automatic-backlog-release-end-to-end` (green) | **PASS** | src/app/api/settings/confirmation-center/rules-engine/switch/route.ts |
| B10 | A9 dry run + live preview | owner, 1280 | «جرّب على أمس» + live preview | a draft makes the card appear; «جرّب» → `POST …/dry-run` 200 and the honest sentence «أمس ما كان في طلبات ولا سحبات نقدر نجرّب عليها» with the approximation notes; live preview: summary says «معاينة — لسا ما انحفظ» over «جدول اليوم». (The empty demo day cannot show a diff — see §8) | **PASS** | src/components/confirmation/rules-editor/simple/dryrun/DryRunCard.tsx |
| B11 | A9 performance | owner, 1280 | card with baseline and «عيّنة صغيرة» | card for the rule: «1 طلب انسحب · عيّنة صغيرة: أقل من 30 طلب، فالأرقام تحت للاطلاع بس وما بنحكم فيها»; each figure carries the badge; «انسلّمت %» shows «—» | **PASS** | src/components/confirmation/rules-editor/simple/performance/PerformanceCard.tsx |
| B12 | A9 heatmap | owner, 1280 | heatmap draws | grid, legend 0–19 … 80–100 %, «عيّنة صغيرة (أقل من 30 طلب)», definition line; `GET …/analysis/heatmap` 200 | **PASS** | src/components/confirmation/rules-editor/simple/analysis/HeatmapCard.tsx |
| B13 | A6 versions | owner | pending shows, cancels; versions list | banner «فيه تعديل معلّق بيسري 4 ديسمبر 2026 · 21:00» + «إلغاء» → `pending:null`; after «هلق» the card «النسخ السابقة»: «انضافت القاعدة «طلبات الليل أول» · رجّع هالنسخة» | **PASS** | docs/agents/rules-editor/parity/simple-pending-banner-1280.jpg |
| B14 | A3 pro editor | owner, 1280 + 390 | pro canvas draws the assigned rule; properties panel edits through the engine | week grid with the seven «طلبات الليل…» blocks on the agent row; selecting one fills «الخصائص» (name, buckets, hours, days, ordering, assigned agents); layers panel with eye/lock/blend; no h-scroll at 390 | **PASS** | docs/agents/rules-editor/parity/pro-owner-1280-selected.jpg |
| B15 | A6/B4 drag by hand in pro | owner | the three owner rules built in pro mode by drag | **walked end to end (RL-C)**: library drag (3 templates), role chip, Delete, draw, move, cut, stamp, undo, save «هلق», read back from the door = what the canvas showed — `shots/fix-pro-tools/walk-b15.mjs.txt`, 25/25 at 1280×720 and at 1536×639 | **PASS** | `shots/fix-pro-tools/b15-*.jpg` |

## 3. Compatibility

| id | req | screen · role · viewport | expectation | measured | result | file path |
|---|---|---|---|---|---|---|
| C01 | COMPAT | owner, 1280 | editor switch OFF = the old page, identical | with `{editor:false}` the page text (15,011 chars, `<details>` opened) is **byte-identical** to `?classic=1` while the editor is ON; no `[data-rules-editor]` | **PASS** | src/app/(system)/(shell)/confirmation/rules/page.tsx |
| C02 | COMPAT | owner, 390 + 1280 | `?classic=1` works | old layout, 390/390 and 1280/1280, no page error | **PASS** | same |
| C03 | COMPAT | existing page tests | `the-rules-page-holds-the-eight-cards`, `the-staff-rules-page-holds-the-two-cards`, route-registry … | all inside the full run (§4): green | **PASS** | src/components/screens/the-rules-page-holds-the-eight-cards.test.tsx |
| C04 | P01–P30 both modes | owner, 1280, simple AND pro (settings drawer opened) | each item reachable | label walk against `shell/parity.ts` (all `<details>` open): **identical result in both modes** — 23 of 30 present; P04 «شغّل الشاشة الجديدة» appears with the flow OFF (P05 «إطفاء» with it ON) in both modes; the other 6 are state-dependent in this fixture → §8. `the-shell-hosts-every-control-of-the-old-page.test.tsx` green | **PASS** | src/components/confirmation/rules-editor/shell/parity.ts |
| C05 | COMPAT | engine OFF | the pull is today's, replay golden byte-identical | `today.golden.test.ts` (2400 + 1200 seeded cases + a whole week) green; browser: engine OFF pull = today's oldest (A02) | **PASS** | src/lib/confirmation-center/rules-engine/today.golden.test.ts |
| C06 | read-only | supervisor, 1280 simple/pro + 390 simple | no editing affordance | no `[data-engine-save-bar]`, no builder, no library; enabled controls are only the mode toggle, panel toggles, «افحص», agent-card expander | **PASS** | docs/agents/rules-editor/parity/sup-simple-1280.jpg |
| C07 | names hidden | supervisor | no names without `users.view` | agent shown as «الموظفة رقم 1» in editor and check; door JSON of `world`/`day-table`/`library` has no staff name for the supervisor (the owner's has it) | **PASS** | src/app/api/confirmation/rules-editor/library/route.ts |
| C08 | supervisor honest read mode | supervisor, 1280 | reused old cards say «بدها صلاحية…» rather than LoadFailed (PLAN §2 «عدم اتساق») | still: `/rules/people`, `/job-roles`, `/winback/offers` answer **403** and two cards show «جرّب مرة ثانية»; only one says «لا تملك صلاحية «عرض المستخدمين»» | **FAIL** | src/components/confirmation/DeskPeopleTable.tsx · src/components/confirmation/JobRolesSection.tsx · src/components/confirmation/winback/WinbackRulesSection.tsx |
| C09 | agent unreachable | agent, 1280 | forbidden | «لا تملك صلاحية لهذه الشاشة», no `[data-rules-editor]` | **PASS** | src/lib/page-guard.ts |
| C10 | no customer data in editor doors | owner + supervisor, 13 doors × 2 | no customer field | `rules-engine` (GET), `world`, `switch`, `performance`, `experiments`, `analysis/heatmap`, `analysis/compare`, `day-table` (GET+POST), `check`, `dry-run`, `rules-editor/options`, `rules-editor/library`: key scan (phone/mobile/address/customer/email…) = none; value scan for every demo customer's full name, phone and address = none (26 responses) | **PASS** | src/app/api/settings/confirmation-center/rules-engine/** |
| C11 | no money in editor doors | same 26 responses | no price/amount/total/revenue field | none. (The `order.value` thresholds inside a saved rule are configuration in the order's own currency, read-only; no order money is returned.) | **PASS** | same |
| C12 | layout | owner simple/pro 390, supervisor simple 390, supervisor 1280, owner 1280 | no horizontal scroll | 390/390 and 1280/1280 in all of them | **PASS** | docs/agents/rules-editor/parity/simple-owner-390.jpg |

## 4. Quality gates (run locally)

| id | req | what | expectation | measured | result | file path |
|---|---|---|---|---|---|---|
| D01 | hygiene | `nothing-unused-ships`, `ui-inventory`, `permission-model`, `quality-gates` (with `NEXT_DIST_DIR=.next-verify REQUIRE_BUILD=1`) | green | 4 files / 83 tests green | **PASS** | src/lib/quality-gates.test.ts |
| D02 | global CSS budget | ≤ 91.99 KB, not raised | measured | build sheets: 8,731 + 83,544 = **92,275 B = 90.11 KB** (global); `CSS_BUDGET_KB = 91.99` unchanged on this branch | **PASS** | src/lib/quality-gates.test.ts:469 |
| D03 | editor chunk cap | own cap with measured number | measured | one `zre-` chunk **39,365 B = 38.44 KB**, cap `EDITOR_CSS_BUDGET_KB = 44.21` | **PASS** | src/lib/quality-gates.test.ts:575 |
| D04 | full suite | `npx vitest run src/lib src/components src/app` | green | 2299 files · **2298 passed, 1 failed** · 39,227 tests passed / 1 failed / 7 skipped (1158 s, run beside `next dev`/`next build`). The one failure is a 20 s timeout of `simple/model/library.test.ts` («2000 seeded sessions») under that load; **re-run alone: passes (19 s with 4 other files)** | **PASS** (timeout under load; see note) | src/components/confirmation/rules-editor/simple/model/library.test.ts |
| D05 | resolver benchmark | < 5 ms at 50 rules / 20 agents | green | `resolve.test.ts:517` median `< 5` passes; pull adds < 25 ms (`pull-cost.test.ts`) | **PASS** | src/lib/confirmation-center/rules-engine/resolve.test.ts:517 |
| D06 | conflict gate | property tests | green | `gate.test.ts`, `guard.test.ts` green | **PASS** | src/lib/confirmation-center/rules-engine/gate.test.ts |
| D07 | frame time | < 16 ms | measured | drag frame worst **0.074 ms**; composed frame worst **0.101 ms**; heatmap model 0.53 ms; geometry `frame-budget` green | **PASS** | src/components/confirmation/rules-editor/pro/canvas/drag-frame-budget.test.ts |
| D08 | console health | pro editor, owner, 1280 | no React errors | React error «Encountered two children with the same key» fires on every pro render with ≥ 1 rule (key `0\|r-…\|0\|0`, also `2\|r22\|1270\|0` in the jsdom frame test's stderr) | **FAIL** | src/components/confirmation/rules-editor/pro/geometry/layout.ts:82 · src/components/confirmation/rules-editor/pro/canvas/world.ts:80 |

## 5. Confirmation-centre parity (reports 1–4) on the screens the editor touched

| id | req | screen · role · viewport | expectation | measured | result | file path |
|---|---|---|---|---|---|---|
| E01 | PARITY_REPORT_4 | `/confirmation/distribution`, owner + supervisor, 1280 + 390 | opens, mode word «بالقواعد», no h-scroll, no page error | 1280/1280 and 390/390 all four, 0 errors, 0 failed requests | **PASS** | docs/agents/PARITY_REPORT_4.md |
| E02 | PARITY_REPORT_4 | `/confirmation/mine`, agent, 390 | pull screen | opens, 390/390, 0 errors; a real pull answered 201 (A02) | **PASS** | src/components/screens/ConfirmationMineScreen.tsx |
| E03 | PARITY_REPORT_4 | all confirmation-centre parity tests | green | inside D04 (only the timeout above) | **PASS** | docs/agents/PARITY_REPORT_4.md |

*Limit:* this is a re-run on the screens the editor touched (rules, distribution, mine), not a repeat of all 107 rows of report 4.

## 6. The three owner rule items

| id | req | what | expectation | measured | result | file path |
|---|---|---|---|---|---|---|
| F01 | «لا رد = محاولتين» | plan builder, owner, 1280 | configurable 2–7 attempts including the first, no arrow buttons | «ابنيها إنت» starts from today's table (5 attempts); «زيد محاولة» adds until **7** then is gone; «شيل المحاولة N» removes down to **2**; **0** طلّع/نزّل buttons drawn in the plan | **PASS** | src/components/confirmation/rules/plan/PlanBuilder.tsx · src/lib/confirmation-center/settings-model.ts (`CENTER_RANGES`) |
| F02 | plan closes at the plan count | proof | the plan closes the order at its own count | `contact-attempts/route.ts:381-382`: a plan close uses the plan's own code; covered by the existing no-answer plan tests (green in D04) | **PASS** | src/app/api/orders/[id]/contact-attempts/route.ts:381 |
| F03 | base screen minimum (stated plainly) | «الأرقام الأساسية» | — | **The base screen's minimum is 3 attempts** (`steps` min 2 after the first, max 6 → 3…7 in all, `confirmation-rule-settings.ts:83`; test `confirmation-rule-settings.test.ts:150` refuses a 2-step base). The **plan builder's minimum is 2** attempts (including the first). | **PASS** (statement) | src/lib/confirmation-rule-settings.ts:83 |

*Observation (not a FAIL):* a plan close writes `NO_ANSWER_CLOSE.five` («خمس») whatever the plan's count (2…7) — `contact-attempts/route.ts:382`. A plan of 3 closes with the label «خمس». The owner should decide whether the label should follow the plan count or be a neutral «حسب الخطة».

## 7. FAIL list — fix briefs (nothing fixed here)

1. **B04 — one-off («عابرة») and its end cannot be authored from either editor.** `src/components/confirmation/rules-editor/simple/model/rule-form.ts:48` hard-codes `oneOff: false`; the simple builder (`simple/builder/RuleBuilder.tsx`) has no control for «عابرة», «ينتهي بتاريخ / بعد N يوم / بعد N طلب / لحد شرط», nor for the once/date-range schedule kinds of REQ §2 (only time window + weekdays; the date-bound «الأسبوع الجاي» exists only as a template). `pro/panels/PropertiesPanel.tsx:124` only shows an end when the rule already is one-off. Fix: add a «عابرة» toggle + end picker (date / duration / count / condition) to the builder form and the pro properties panel, both writing `oneOff` + `end` through the same `applyChange` doors so `validateRule` («العابرة لازم إلها نهاية») is the judge; add an e2e through the door-built rule like the existing `the-one-off-ends-and-the-base-returns.test.ts`.
2. **A04 — PLANNED buckets in the options door.** The `order.bucket` field in `registry.ts` lists every bucket key as a value, and `src/app/api/confirmation/rules-editor/options/route.ts:26` filters fields by `wiredOnly` but not the *values* of a wired field, so `RETURNS` and `ISSUES` leak. Fix: derive the field's `values` from `wiredOnly(...).buckets` (or filter values by status) and extend `the-editor-reads-honestly.test.ts` to assert no PLANNED key appears in the door's JSON.
3. **A06 — `PUT …/rules-engine/switch {enabled}` answers a wrong `editor` (and winback flags).** `src/app/api/settings/confirmation-center/rules-engine/switch/route.ts:275` calls `answer(storeId, desk, enabled, true, false)` with no `winbackPull/rules/pool/release/editor`, so they read false right after a press while GET says true. Fix: build the answer from the stored current document as the other branches do (lines 142–246) and add a test «the PUT answer equals the following GET».
4. **C08 — supervisor still meets LoadFailed in the reused cards.** `DeskPeopleTable.tsx`, `JobRolesSection.tsx` and `winback/WinbackRulesSection.tsx` fire `/api/confirmation/rules/people`, `/job-roles`, `/winback/offers` for a viewer without `users.view` / `settings.view` and draw «جرّب مرة ثانية». PLAN §2 decided the editor shows an honest read mode («بدها صلاحية …»). Fix: in the editor's hosting of these cards (not the old page) skip the fetch and draw the permission sentence when the viewer lacks the key; keep the old page untouched.
5. **D08 — duplicate React keys in the pro canvas.** `pro/geometry/layout.ts:82` builds `${ruleId}|${z}|${rejected}` and `pro/canvas/world.ts:80` prefixes the day; two rects of one rule on one day (a block split by the working hours, or two seats holding the same rule) collide. Fix: include the seat/row (`who` or rect index) in the key, and add a render test that fails on React's duplicate-key warning.

## 8. NOT RUN (not counted as PASS)

- **B15** — ✅ walked in RL-C (see the table). The owner's FOURTH example («موظفة X · مرتجع · أقدم من 3 أيام · 20 طلب · بكرا الساعة 2») stays BLOCKED until the RETURNS bucket is wired (it is PLANNED; nothing here fakes it). The nearest WIRED variant built by hand: the win-back-old bucket, tomorrow 14:00–16:00 on one seat, drawn with «رسم». It differs by exactly: no RETURNS bucket, no «أقدم من 3 أيام» filter and no 20-order cap (those two are set in the properties panel, not on the canvas).
- Compare + experiment cards in the browser (A9 alternation): doors answer 200 (`experiments`, `analysis/compare` 400 without ids as designed); the alternation itself is proven by `the-experiment-alternates-in-the-real-pull.test.ts` (green), not clicked.
- Dry-run **diff** path (needs real yesterday orders/pulls; the demo seed has none) — only the honest-empty path was seen.
- P06, P09, P19, P22, P29, P30 in the browser: they print only in states this fixture did not create (a non-switcher viewer, a seated role, a saved plan, a loaded winback desk, a permission conflict, a store-centre draft). The shell test that walks `parity.ts` is green.

## 9. FIX-SUM (#606)

#606 merged to `main` after the walk. Re-checked at the end by merging `main` into this branch: `confirmation-rule-summary.test.ts` and `settings-model.test.ts` (the files it changed) — 2 files / 55 tests green. The browser walk above was done before it landed, so the «القاعدة بالمختصر» box text was **not** re-read in the running app; no row in this verdict depends on it.

## 10. Other observations (not FAILs)

- Pro canvas header: the day labels and the 6:00/12:00/18:00 hour ticks overlap at 1280 (see `pro-owner-1280.jpg`), and the zoom label reads «نسبة التقريب %%». Cosmetic.
- Dev-only: a 404 for a stale `pro_mount_index` chunk after a reload under `next dev`; not seen in the production build.
- The supervisor's pro mode is allowed (stored choice) and read-only, as designed in `shell/mode.ts`.


---

# PARITY-F — إعادة PARITY-E على `main` الحالي (بعد RL-A/RL-B/FIX-9/FIX-10/RET/5-a/5-b)

**الحكم: 65 PASS / 4 FAIL / 3 NOT RUN** (72 بند) — المراجِعة ما بنت ولا صلّحت شي بـ`src/`. القاعدة: `main` @ `09b6118` (#624 RE5b). خارج النطاق (مثل ما طُلب): MOVE (ينتظر المالك) · LIST (PLANNED، بدها سطح بالمكتب) · ISSUES (مخفي) · المرحلة 6 (حذف الصفحة القديمة) ما بلشت.

## كيف انفحصت (بصدق)

- **التطبيق الحقيقي، محلياً:** Postgres 16 مؤقت + `prisma migrate deploy` (كل المايغريشنات) + seed الديمو (`SEED_DEMO_PASSWORD` محلي، `owner@demo.local`)؛ `next build` إنتاج (`NEXT_DIST_DIR=.next-verify`، Turbopack، نجح كامل) و`next start`. **ما في بيانات إنتاج ولا سر حقيقي.** (تشغيل `next dev` طلّع 404 على chunk الـpro — نفس ملاحظة PARITY-E §10 — فتحوّلت للإنتاج.)
- **Chromium/Playwright حقيقي** — مؤشر ولوحة مفاتيح حقيقيين، لا استدعاء لكود الصفحة: **1536×639 · 1280×720 · 390×844 (لمس)**. جلسات حقيقية: مالك `SUPER_ADMIN` · مشرف `CONFIRMATION_SUPERVISOR` · موظفة `CONFIRMATION_AGENT`.
- **الـfixture (SQL + أبواب المالك، DB مؤقتة):** ساعات دوام البلد 00:00–23:59 بلا عطلة · 24 طلب `NEW` مستنسخ (5 مصادر، قيم 5–60، أعمار 1 س–7 أيام) · 4 موظفات + دور «دور تجريبي» · 3 طلبات مرتجعة (إيصال استلام + طلب بديل، أعمارها 5/3/1 يوم) · 18 طلب «أمس» + 12 سطر سحب أمس · خطة «لا رد» محفوظة · مقاعد · صلاحية متناقضة (موظفة معها «تعديل» بلا «عرض») · `agent-flow=NEW` · المحرك والمحرر ON · جولة المرتجع: `winback.returnsAfterDays=3` + `winbackPull` + `winbackRules` ON.
- **الساعة:** «بكرا الساعة 2» ما بتنتظر. شغّلت `next start` بـ`--require` بيزحّف `Date` فقط (Proxy، الساعة الحقيقية للنظام ما انلمست) لـ**2026-12-05 14:05 عمّان** (للقاعدة البسيطة) و**2026-12-06 14:05** (للـpro)، و+75 دقيقة (محاولة بند 10). هذا تحكّم بالساعة مثل `vi.setSystemTime` بالـproofs، بس على السيرفر الحقيقي والأبواب الحقيقية.
- **ملاحظة fixture:** `RESTORE` بالباب (اللي بتستعمله مشية B15 لتفريغ المستند) بيصفّر مفاتيح `winbackPull/winbackRules` اللي داخل المستند — رجّعتها بعد كل `RESTORE`.
- الأدلة: `docs/agents/rules-editor/shots/parity-f/` (صور jpg + سجلات `.log` + سكريبت مشية الـpro `walk-b15-pro.mjs.txt`). كلها من الديمو المؤقت.

## 1. A0c «ولا شي ديكور» (إعادة §1)

| id | الشاشة · الدور · الشاشة | المتوقع | المقاس | النتيجة | الملف |
|---|---|---|---|---|---|
| A01 | dump الـregistry (+`wired-proofs-prove-the-real-pull.test.ts`) | كل `WIRED` إله `proof` موجود وبيشغّل السحب الحقيقي | **79 WIRED / 7 PLANNED** (86). ملفات الـproof كلها موجودة (0 ناقص): 10 ملفات `*.proof.test.ts`، كل واحد أخضر (§ G19). PLANNED = `ISSUES` (+4 عدّادات)، `LIST`، `MOVE` | **PASS** | src/lib/confirmation-center/rules-engine/registry.ts:107-139 |
| A02 | سحب حقيقي، قاعدة مبنية بالمحرر | القاعدة بتغيّر السحب، وإطفاؤها بيرجّعه كل يوم | القاعدة «مرتجع قديم — بكرا ٢» (بناء يدوي) سحبت ORD-RET-a ثم b بالساعة 14:05، ولما رجعت الساعة 13:00 سحبت `ORD-PAR-0024` (الجديد الأقدم = اليوم). إطفاء المحرك = اليوم: `*.proof.test.ts` (حالات off) + `today.golden` خضر | **PASS** | docs/…/shots/parity-f/resolve-4th-simple*.log |
| A03 | builder UI | ما يظهر PLANNED | السلال: الجديد · المؤجّل · لا رد · استرجاع جديد · استرجاع قديم · **المرتجع**؛ ولا «المشاكل»؛ الفلاتر: حالة · عمر · مصدر · قناة · سبب الإلغاء · محافظة · قيمة · آخر نتيجة (كلها WIRED)؛ ما في تحكّم LIST/MOVE | **PASS** | src/components/confirmation/rules-editor/simple/builder/RuleBuilderCard.tsx |
| A04 | `GET …/rules-editor/options` (مالك+مشرف) | ما في PLANNED بالباب | قيم `order.bucket` = 6 سلال (الاسترجاعين + المرتجع)، **ما في `ISSUES`** — اتصلّح (كان FAIL بـPARITY-E) | **PASS** | src/app/api/confirmation/rules-editor/options/route.ts |
| A05 | المحرر البسيط، مالك | كل تحكّم مرسوم بيغيّر حالة حقيقية | شغّلت وقرأت من الباب: بناء قاعدة بالـbuilder → مسوّدة → سحب موظفة (كيبورد/ماوس) → «هلق» + «احفظ» → `rules`+`assignments` بالباب؛ تجربة (بدء/إلغاء)؛ «جرّب على أمس»؛ شريط الحفظ + «تراجع عن التعديل»؛ حفظ خطة/أرقام. ولا تحكّم ميّت | **PASS** | src/components/confirmation/rules-editor/simple/** |
| A06 | `PUT …/switch {enabled}` | الجواب = الباب بعدين | `enabled/editor/winbackPull/winbackRules/winbackPool` بالـPUT = بالـGET التالي (اتصلّح، كان FAIL) | **PASS** | src/app/api/settings/confirmation-center/rules-engine/switch/route.ts |

## 2. سيناريوهات المالك (إعادة §2)

| id | الشاشة | المتوقع | المقاس | النتيجة | الملف |
|---|---|---|---|---|---|
| B01 | مالك، 1536 | الأمثلة التلاتة قابلة للبناء | الـ3 قوالب موجودة بالمكتبة (مع 3 قوالب جديدة = 6) وانسحبت بالـpro بالماوس/الكيبورد وانحفظت (مشية B15)؛ والقاعدة الرابعة انبنت يدوي بالبسيط (G12) | **PASS** | docs/…/parity-f/walk-b15-pro-1536.log |
| B02 | مالك، 1536، ماوس | سحب شريحة موظفة/دور على قاعدة | بالبسيط: شريحة «موظفة تجريبية 1» اتسحبت على كرت القاعدة → `assignments[0].userIds=[seat1]` بالباب؛ بالـpro شريحة الدور بالكيبورد (Enter/ArrowUp/Enter) | **PASS** | src/components/confirmation/rules-editor/simple/library/RuleLibrary.tsx |
| B03 | 390، لمس | سحب لمس + رفض يشرح | **ما انعاد بهالجولة** (المشي على 390 كان قراءة/تخطيط بس — بند C12) | **NOT RUN** | — |
| B04 | بسيط + pro | قاعدة «عابرة» + نهايتها بتتألّف | **اتصلّح:** بالـbuilder زر «عابرة» → «بتاريخ / بعد مدة / بعد عدد طلبات / لحد ما…» + مدة ووحدة + سطر «ينتهي بعد …» (`b04-oneoff-builder-1536.jpg`)؛ بالـpro: «القاعدة العابرة» بلوحة الخصائص | **PASS** | src/components/confirmation/rules-editor/simple/builder/OneOffRow.tsx |
| B05 | proof tests | العابرة بتخلص والأساس بيرجع | `the-one-off-ends-and-the-base-returns.test.ts` + `the-one-off-built-in-the-editor-ends-end-to-end.test.tsx` خضر | **PASS** | src/lib/confirmation-center/rules-engine/the-one-off-ends-and-the-base-returns.test.ts |
| B06 | حصة → السلة الجاية | الحصة بتحرّك الموظفة | «افحص موظفة» للقاعدة الرابعة: `quotaLeft:20` + الفلتر؛ `the-pull-follows-the-quotas.proof` + `…reads-her-quota-left…proof` خضر | **PASS** | src/lib/confirmation-center/rules-engine/the-pull-follows-the-quotas.proof.test.ts |
| B07 | builder | قائمة المصادر حية | حقل `order.source` `source:"LIVE"` = TikTok · Facebook Ads · Google Ads · Instagram · WhatsApp (نفس `select distinct source`) | **PASS** | src/app/api/confirmation/rules-editor/options/route.ts |
| B08 | proof | «نطاق القيمة أول» بيرتّب السحب | `the-pull-follows-the-ordering-stack.proof.test.ts` (13) أخضر + القالب انسحب وانحفظ | **PASS** | src/lib/confirmation-center/rules-engine/the-pull-follows-the-ordering-stack.proof.test.ts |
| B09 | أبواب الـswitch | الاسترجاع OFF افتراضياً ويرفض لما ناقص | الافتراضات `false`؛ `{winbackPool:true}` → **409 `WINBACK_POOL_NEEDS_RULES`**؛ `{winbackRelease:{enabled:true,…}}` → **409 `WINBACK_RELEASE_NEEDS_RULES`** (حيّ) | **PASS** | src/app/api/settings/confirmation-center/rules-engine/switch/route.ts |
| B10 | مالك، 1536 | «جرّب على أمس» + معاينة حية | انظر G03 (فرق حقيقي ببيانات أمس) | **PASS** | src/components/confirmation/rules-editor/simple/dryrun/DryRunCard.tsx |
| B11 | بطاقة الأداء | بطاقة + «عيّنة صغيرة» | البطاقة موجودة (`data-slot=performance`) بسطر لكل قاعدة | **PASS** | src/components/confirmation/rules-editor/simple/performance/PerformanceCard.tsx |
| B12 | heatmap | تنرسم | البطاقة موجودة (`[data-view=heatmap]`) | **PASS** | src/components/confirmation/rules-editor/simple/analysis/HeatmapCard.tsx |
| B13 | نسخ + معلّق | المعلّق بيظهر وبيتلغي | شريط «بتسري 5 ديسمبر 2026 · 21:00» + حفظ «من بداية الدوام الجاي» → `pending` بالباب → `POST revert` → `pending:null` | **PASS** | src/app/api/settings/confirmation-center/route.ts |
| B14 | pro، 1280+1536 | الكانفس بيرسم، الخصائص بتعدّل عبر المحرك | مشية B15 (25+ فحص) | **PASS** | src/components/confirmation/rules-editor/pro/panels/PropertiesPanel.tsx |
| B15 | pro فقط | القواعد التلاتة باليد، حفظ، قراءة من الباب | **مشية كاملة 1280×720 و1536×639:** سحب 3 قوالب من المكتبة + شريحة الدور + Delete + رسم + نقل + قصّ + ختم + تراجع + حفظ «هلق» + قراءة من الباب = اللي ظهر بالكانفس (28 من 31 فحص؛ الـ3 الباقيين هن القاعدة الرابعة → G14) | **PASS** | docs/…/parity-f/walk-b15-pro-1280.log · walk-b15-pro-1536.log |

## 3. التوافق (إعادة §3)

| id | الشاشة | المتوقع | المقاس | النتيجة | الملف |
|---|---|---|---|---|---|
| C01 | مالك، 1536 | مفتاح المحرر OFF = الصفحة القديمة بالحرف | نص الصفحة مع `editor:false` (24,019 حرف، `<details>` مفتوحة) **مطابق** لـ`?classic=1`؛ ما في `[data-rules-editor]` | **PASS** | src/app/(system)/(shell)/confirmation/rules/page.tsx |
| C02 | مالك، 390+1536 | `?classic=1` شغّال | الصفحة القديمة (14 قسم)، المحرر 0، صفر أخطاء، بلا تمرير أفقي | **PASS** | نفس الملف · classic-1536.jpg |
| C03 | اختبارات الصفحة القديمة | `the-rules-page-holds-…` وأخواتها | داخل التشغيل الكبير (1136 suite / 3539 اختبار) خضر | **PASS** | src/components/screens/the-rules-page-holds-the-eight-cards.test.tsx |
| C04 | P01–P30 بالوضعين | كل بند موصول | بسيط: **30/30 قابلة للوصول** (23-26 بالحالة الافتراضية + P04/P09/P30 بحالاتهم، § G04–G10). **pro: 29/30 — «كل قواعد التأكيد بمكان واحد» (P01) اختفت**: `description={proOn ? undefined : …}` (RL-A). PARITY-E قال «نفس النتيجة بالوضعين» — هلق مش نفسها | **FAIL** | src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx (`<PageShell … description={proOn ? undefined …}>`) |
| C05 | المحرك OFF | الـgolden بالحرف | `today.golden.test.ts` (5) + `the-seven-day-pull-replay.test.ts` (13) خضر؛ **ملف الـgolden (`the-seven-day-pull-replay.golden.txt`) ما انلمس منذ PARITY-E** (`git log 5f975a5..HEAD` فاضي) | **PASS** | src/lib/confirmation-center/replay/the-seven-day-pull-replay.golden.txt |
| C06 | مشرف، 1536 | قراءة بس | شريط الحفظ 0 · builder 0 · المكتبة بتنعرض **للقراءة بس** (0 شريحة سحب، 0 أزرار)، الأسماء «الموظفة رقم N» (PARITY-E قال «ولا مكتبة» — هلق بتنعرض مقروءة، مو تحكّم) | **PASS** | src/components/confirmation/rules-editor/simple/library/RuleLibrary.tsx |
| C07 | مشرف | بلا أسماء بدون `users.view` | `world.seesNames:false` والـJSON ما فيه «موظفة تجريبية»؛ للمالك `true` | **PASS** | src/app/api/confirmation/rules-editor/library/route.ts |
| C08 | مشرف، 1536 | بطاقات القديمة بتقول «بدها صلاحية» مش LoadFailed | **اتصلّح:** 0 أبواب 4xx · 0 «جرّب مرة ثانية» · 6 جمل «لا تملك صلاحية…» | **PASS** | src/components/confirmation/DeskPeopleTable.tsx |
| C09 | موظفة | ممنوعة | باب المحرك 403؛ الصفحة: «لا تملك صلاحية»، لا `[data-rules-editor]` | **PASS** | src/lib/page-guard.ts |
| C10 | مالك+مشرف × 12 باب (24 جواب) | ما في حقل/قيمة زبون | مسح المفاتيح (phone/mobile/address/customer/email/fullName) = **0**؛ مسح كل اسم/هاتف/عنوان زبون بالـDB (9 قيم) = **0** | **PASS** | src/app/api/settings/confirmation-center/rules-engine/** |
| C11 | نفس الـ24 جواب | ما في فلوس | مفاتيح `price/amount/total/revenue/totalAmount` = **0** | **PASS** | نفسه |
| C12 | مالك/مشرف/موظفة، 390+1280+1536 | ما في تمرير أفقي | owner simple/pro 390 · supervisor 390 · distribution · mine: **none** بكل الحالات (8 + 4 مشاوير) | **PASS** | docs/…/parity-f/p-walk.json |

## 4. بوابات الجودة (إعادة §4)

| id | شو | المقاس | النتيجة | الملف |
|---|---|---|---|---|
| D01 | `nothing-unused-ships` · `ui-inventory` · `permission-model` · `quality-gates` (مع `NEXT_DIST_DIR=.next-verify REQUIRE_BUILD=1`) | 4 ملفات / 67 اختبار خضر | **PASS** | src/lib/quality-gates.test.ts |
| D02 | سقف CSS العام ≤ 91.99 KB | **8,731 + 83,544 = 92,275 B = 90.11 KB** (نفس رقم PARITY-E، ما ارتفع) | **PASS** | src/lib/quality-gates.test.ts:469 |
| D03 | chunk المحرر | **40,938 B = 39.98 KB** (السقف `EDITOR_CSS_BUDGET_KB = 44.21`) | **PASS** | src/lib/quality-gates.test.ts:575 |
| D04 | السويت كامل `src/lib src/components src/app` (مع `NEXT_DIST_DIR=.next-verify`) | **10,810 suite كلها خضر · 39,522 اختبار: 39,515 نجح / 0 فشل / 7 skipped** (نفس الـ7 المتخطّاة) | **PASS** | vitest |
| D05 | benchmark الـresolver | `resolve.test.ts` ضمن 50 ملف/623 اختبار للمحرك: خضر | **PASS** | src/lib/confirmation-center/rules-engine/resolve.test.ts |
| D06 | gate التعارض | `gate.test.ts` · `guard.test.ts` ضمن نفسه: خضر | **PASS** | src/lib/confirmation-center/rules-engine/gate.test.ts |
| D07 | زمن الفريم | `drag-frame-budget.test.ts` ضمن 1136 suite (confirmation): خضر | **PASS** | src/components/confirmation/rules-editor/pro/canvas/drag-frame-budget.test.ts |
| D08 | مفاتيح React مكرّرة بالـpro | **اتصلّح (FIX-E3):** المفتاح `seat|rule|layer|segment` (+ prefix اليوم)؛ `keys.render.test.tsx` + `keys.test.ts` خضر. بالـbuild الإنتاج React بيسكّت التحذير فما قدرت أراقب الكونسول — الإثبات بالاختبار | **PASS** | src/components/confirmation/rules-editor/pro/geometry/layout.ts:82 |

## 5. تطابق مركز التأكيد (إعادة §5)

| id | الشاشة | المقاس | النتيجة |
|---|---|---|---|
| E01 | `/confirmation/distribution`، مالك 1536 + مشرف 390 | تفتح، 0 أخطاء صفحة، بلا تمرير أفقي | **PASS** |
| E02 | `/confirmation/mine`، موظفة 390 + 1536 | تفتح، 0 أخطاء، بلا تمرير أفقي؛ والسحب الحقيقي 201 (G13) | **PASS** |
| E03 | اختبارات تطابق مركز التأكيد | داخل 3539 اختبار (الخضر) | **PASS** |

## 6. بنود المالك التلاتة (إعادة §6)

| id | المقاس | النتيجة |
|---|---|---|
| F01 | «ابنيها إنت» من جدول اليوم → بنقدر نشيل المحاولات لحد **2** (آخر محاولة بلا زر «شيل»)، «زيد محاولة» موجود، 0 أزرار طلّع/نزّل (فيه «اسحب المحاولة N» للترتيب) — `item9-plan-2-attempts-*.jpg` | **PASS** |
| F02 | الخطة بمحاولتين انحفظت (`noAnswerPlan.attempts.length=1`) وأُغلق الطلب عند ثاني «لا رد»: ملاحظة السجل **«إغلاق تلقائي بعد 2 محاولات بلا رد»** (النص بيتبع عدد الخطة — FIX-9 شغّال؛ الكود المخزّن `NO_ANSWER_5_ATTEMPTS` بقي بالتصميم) — `item9-close-label.log` | **PASS** |
| F03 | «الأرقام الأساسية» بتقبل **خطوة وحدة**: «المحاولات: 2 — … (من 1 لـ6 خطوات)»؛ الباب خزّن `attempts:2`؛ وكانت أول محاولة رفض واضح ومعروض: «عدد الأيام المختلفة أكتر من اللي بتسمح فيه الخطوات …» لما `minDays=2` (نزّلتها لـ1) | **PASS** |

## 7. إغلاق ما كان NOT RUN + البنود الجديدة

| id | المطلوب | المقاس | النتيجة | الملف |
|---|---|---|---|---|
| G01 | مقارنة (compare) بالمتصفح | اختيار قاعدتين → `GET …/analysis/compare` 200 → الجملة الصادقة «وحدة من القاعدتين ما سحبت طلبات بالفترة» (ما في سجل سحب للقاعدتين) | **PASS** | docs/…/parity-f/compare-card-1536.jpg |
| G02 | تجربة (experiment) بالمتصفح | قاعدتين لنفس الموظفة → «ابدأ تجربة» → `POST` 200 → الباب `RUNNING` + «لسا ما كمّلت عيّنة كافية»، ثم «الغي التجربة» → `CANCELLED`؛ ومع قاعدتين لموظفات مختلفة: رفض مفهوم «لازم القاعدتين لنفس الموظفات بالضبط» | **PASS** | experiment-card-1536.jpg |
| G03 | الـdry-run diff بدون سجل أمس → ببيانات أمس | 21 طلب · 12 سحبة أمس (`2026-12-04`): مسوّدة قاعدة (استرجاع قديم لموظفة 2) → «موظفة تجريبية 2 كانت رح تسحب 0 من «الجديد» بدل 6 · الانتظار الوسيط من 267 دقيقة لـ440» + جدول ساعة بساعة بأسهم؛ ومسوّدة ما بتغيّر شي → «ما في فرق» + «عيّنة صغيرة» | **PASS** | dryrun-diff-1536.jpg |
| G04 | P04 «شغّل الشاشة الجديدة» | يظهر والـflow `OLD` (المحرر نفسه بيعرضه) | **PASS** | p04-flow-off-1536.jpg |
| G05 | P06 «بيشغّلها ويطفّيها» | يظهر للمشرف (مش قادر يبدّل) | **PASS** | p-walk.json (supervisor) |
| G06 | P09 «بتاخد استرجاع» | يظهر بكرت الموظفة (مقعد) المفتوح: «بتاخد استرجاع: نعم» + «ساعة الاسترجاع: 14:00» | **PASS** | p09-agent-card-1536.jpg |
| G07 | P19 «رجّعها» | يظهر مع خطة لا رد محفوظة | **PASS** | p-walk.json |
| G08 | P22 «ارجع لقاعدة الشركة» | يظهر مع قاعدة استرجاع للمتجر محفوظة | **PASS** | p-walk.json |
| G09 | P29 «صلاحيات متناقضة» | يظهر: «موظفة تجريبية 4 معها «تعديل قواعد التأكيد» بلا «عرضها»…» — وبيمنع حفظ المركز (409 `RULES_EDIT_WITHOUT_VIEW`) | **PASS** | p30-draft-bar-1536.jpg |
| G10 | P30 «تراجع عن التعديل» | مسوّدة بالخطة → الشريط بيطلّع الزر → كبسة تلغيها → «ما في تعديل» | **PASS** | p30-draft-bar-1536.jpg |
| G11 | B15: الـ3 قواعد بالـpro فقط | انظر B15 | **PASS** | walk-b15-pro-*.log |
| G12 | **القاعدة الرابعة بالمحرر البسيط:** «موظفة X · مرتجع · أقدم من 3 أيام · 20 طلب · بكرا الساعة 2 · الأقدم أول · مرة وحدة» | بُنيت باليد (اسم + سلة «المرتجع» + «بكرا» + 14:00 + «عمر الطلب أقدم من 3 يوم» + قطعة «الأقدم أول» + حصة «باليوم» 20)، الجملة الحية: «2026-12-05 الساعة 2: تسحب مرتجع · أقدم من 3 أيام · 20 باليوم · الأقدم أول · مرة وحدة»؛ انحفظت (احفظ القاعدة → سحب شريحة «موظفة تجريبية 1» → «هلق» → «احفظ») وقُرئت من الباب: `when:ONCE 2026-12-05 14:00` · `filters order.age gte 4320` · `then PULL RETURNS stack OLDEST` · `limits.perDay 20` · assignment seat1. (تفسير: «20 طلب»=باليوم، «مرة وحدة»=جدول `ONCE`.) | **PASS** | b15-simple-4th-saved-1536.jpg |
| G13 | حلّ القاعدة الرابعة (بسيط): «افحص موظفة» + السحب الحقيقي | الساعة 14:05: `check` → `buckets:[RETURNS quotaLeft:20 filter age≥4320]`، `decidedBy` القاعدة؛ السحب: **ORD-RET-a (5 أيام) ثم ORD-RET-b (3 أيام) ثم 404** — ORD-RET-c (يوم) **ما انسحب** (الفلتر). قبل 14:00 (13:00): القاعدة ما انطبقت، السحب = الجديد الأقدم. المحرك سحب من نفس الإيصال (`returnReceipt`) | **PASS** | resolve-4th-simple.log · resolve-4th-simple-before-2pm.log |
| G14 | **القاعدة الرابعة بالـpro** | **ما بتنبني.** الرسم بيعمل قاعدة **أسبوعية** «كل الأحد 14:00–16:00» (مش «بكرا مرة وحدة»)؛ لوحة الخصائص (قايمة التحكمات اللي قرأتها: اسم · سلال · من/لـ · أيام · «عابرة» · الترتيب «بلا / على ترتيب الأساس» · المعيّنين) **ما فيها**: فلتر «أقدم من 3 أيام»، ولا حصة 20، ولا قطعة «الأقدم أول». أقرب شي بينبني (RETURNS أسبوعية بلا فلتر ولا حصة) سحب الـ3 (a,b,c) بما فيهم ORD-RET-c عمره يوم — `resolve-4th-pro.log`. **تكرار:** `b15` الفحوص الـ3 الأخيرة FAIL على 1280 و1536. المشتبه: لوحة الخصائص ما بتخلق filters/limits | **FAIL** | src/components/confirmation/rules-editor/pro/panels/PropertiesPanel.tsx · src/components/confirmation/rules-editor/pro/taskbar/DrawPopover.tsx |
| G15 | بند 9: «لا رد» + خطة بمحاولتين | انظر F02 | **PASS** | item9-close-label.log |
| G16 | بند 10: قاعدة شركة بخطوة وحدة، من الشاشة | انظر F03 (الواجهة قبلت وحفظت) | **PASS** | item10-one-step-after-1536.jpg |
| G17 | بند 10: الإغلاق الحيّ عند ثاني «لا رد» بقاعدة الشركة (الإثبات + المحاولات) | حاولت مرتين: «إثبات المكالمات» ON + قاعدة بخطوة 30 دقيقة + `OPENED` ثم `NO_ANSWER` ×2 بفاصل 76 دقيقة (الساعة مزحوفة): الطلب بقي `IN_PROGRESS` ما سكّر — ممكن fixture (شرط `cadenceAt`/عدّ المحاولات)؛ **ما حكمت FAIL**. اختبارات الإثبات خضر (`the-one-step-company-rule-means-two-attempts` · `the-door-closes-at-the-plans-count`) — `item10-live-close-attempt.log`. للتوجيه: `contact-attempts/route.ts:270` (`cadencePress`) | **NOT RUN** | src/app/api/orders/[id]/contact-attempts/route.ts |
| G18 | خيارات المرتجع بقوائم الـbuilder والـpro | builder: زر «المرتجع» (`data-bucket=RETURNS`)؛ pro: `[data-bucket-choice=RETURNS]` بنافذة الرسم؛ ولا `ISSUES` بأي قايمة | **PASS** | simple/builder · pro/taskbar/DrawPopover.tsx |
| G19 | كل مُدخَل جديد WIRED بـ`wiredOnly` + الـproof بيشتغل | الباب عرض **79** مُدخَل: `order.cancelReason` · `order.lastOutcome` · `agent.quotaLeft.*` · `AGENT_DONE_QUOTA` · العدّادات (`agent.doneToday/quotaLeft`, `queue.count/oldest`) للـWINBACK_NEW/OLD/RETURNS · `bucket:RETURNS` · `SWITCH_PLAN` · `POSTPONE` · `NOTIFY`؛ وما عرض `LIST` ولا `MOVE` ولا `ISSUES`. الـproof (كل ملف تشغّل وخضر): `…effects` 9 · `…baskets` 17 · `…buckets` 17 · `…filters` 56 · `…ordering-stack` 13 · `…quotas` 10 · `…returned-parcels` 15 · `…winback-order` 17 · `…quota-left` 6 · `…last-outcome` 7 | **PASS** | src/lib/confirmation-center/rules-engine/registry.ts |
| G20 | الجدول النسبي `RELATIVE` | `the-relative-schedule-counts-from-the-saved-day.test.ts` (10) أخضر. الـbuilder **ما بيرسمه عن قصد** (سطر `ScheduleRow.tsx` + BACKLOG) — «بكرا» بتنكتب `ONCE` | **PASS** (المحرك) | src/lib/confirmation-center/rules-engine/the-relative-schedule-counts-from-the-saved-day.test.ts |
| G21 | صدق الـregistry | 0 مُدخَل WIRED بلا ملف proof؛ 7 PLANNED: ISSUES (+4 عدّادات) و`LIST`/`MOVE` (`reason:'EFFECT'`) — تعليق السطر 103 بيشرح ليش | **PASS** | src/lib/confirmation-center/rules-engine/registry.ts |
| G22 | كل مفتاح OFF افتراضياً | أول جواب `PUT` على المتجر قبل ما ألمس شي: `enabled:false · winbackPull/Rules/Pool:false · winbackRelease.enabled:false`؛ `editor` قبل ما أشغّله OFF (اختبارات `the-editor-switch-door` · `the-winback-*-switch-door` خضر) | **PASS** | src/app/api/settings/confirmation-center/rules-engine/switch/route.ts |
| G23 | **جديد:** «بكرا»/«الأسبوع الجاي»/تاريخ العابرة بالبسيط | بتنحسب من ساعة **متصفّح** العارض (`localToday(new Date(nowMs))`) مش من ساعة المتجر. التكرار: متصفح UTC الساعة 23:5x، المتجر عمّان (UTC+3) = 02:5x من 5 ديسمبر → «بكرا» انكتبت `2026-12-05` = **اليوم** عند المتجر؛ بينما الرسم بالـpro (`world.startDate` بتوقيت المتجر) كتب الأحد 6 | **FAIL** | src/components/confirmation/rules-editor/simple/builder/RuleBuilderCard.tsx:50 · src/components/confirmation/rules-editor/data/today.ts |
| G24 | **جديد:** «افحص موظفة» مقابل السحب للمرتجع | `check` للقاعدة الرابعة (pro) قال `waiting:null` و`sentenceAr:"لو ضغطت «اسحب» هلق ما في طلب مناسب بالسلال اللي عليها"` بينما السحب الحقيقي بنفس اللحظة سلّم ORD-RET-a (201). الباب بيعدّ بس السلال التلاتة المشتركة (`for (const bucket of ['NEW','DEFERRED_DUE','NO_ANSWER_DUE']…)`) — مسجّل بـRE5a-1 جزئياً، بس الجملة الكاذبة هلق ظاهرة للمالك | **FAIL** | src/app/api/settings/confirmation-center/rules-engine/check/route.ts (≈ سطر 99-104) |
| G25 | 390 لمس: بناء القاعدة الرابعة | **ما انعاد** (390 اتفحص قراءة/تخطيط: P01–P30، بلا تمرير أفقي) | **NOT RUN** | — |

## 8. قائمة الـFAIL — مقترحات للتوجيه (ما صلّحت شي)

1. **G14 — القاعدة الرابعة ما بتنبني بالـpro.** تكرار: pro → رسم (R) على مقعد بكرا 14:00–16:00 → السلة «المرتجع» → اختار القاعدة: لوحة الخصائص ما فيها فلتر «عمر الطلب»، ولا حصة، ولا قطعة «الأقدم أول»؛ والقاعدة المرسومة «كل الأحد» مش «بكرا مرة وحدة». المشتبه: `pro/panels/PropertiesPanel.tsx` (+`pro/taskbar/DrawPopover.tsx`). الإصلاح: نفس `formChange/applyChange` الأبواب بتاعة البسيط (`RuleForm`: filters/limits/ONCE) على اللوحة.
2. **G23 — «بكرا» بالبسيط بساعة المتصفح.** `RuleBuilderCard.tsx:50 → localToday(new Date(nowMs))`؛ المفروض تاريخ المتجر (زي `world.startDate` بالـpro). التكرار فوق.
3. **G24 — «افحص موظفة» بيقول «ما في طلب» والسحب بيسلّم مرتجع.** `check/route.ts`: `waiting` للسلال التلاتة بس، والجملة بتتبنى منها؛ لازم تقرأ سلال الاسترجاع/المرتجع من نفس قراءة السحب (RE5a-1).
4. **C04/P01 — وصف الصفحة بالـpro (RL-A).** `RulesEditorShell.tsx`: `description={proOn ? undefined : …}`. قرار تصميم؟ لو مقصود، لازم يتحدّث `parity.ts` (P01) أو يرجع الوصف.

## 9. ملاحظات (مو FAIL — راجعة لـ`BACKLOG_P2.md` «من المراجعات»)

- `RESTORE` بالباب بيصفّر مفاتيح الاسترجاع اللي داخل المستند بصمت (`winbackPull/winbackRules`).
- ثلاث أذرع تجربة بتضل بالمستند «مطفية» بعد إلغاء التجربة («تجربة التحقق — يوم 2 (ب) (مطفية)»).
- الباب قبل محاولة 3 «لا رد» على طلب سكّرته الخطة (`CANCELLED`) بـ200 (محاولة 3 بعد الإغلاق).
- ما في تحكّم بالواجهة يألّف `SWITCH_PLAN` / `POSTPONE` / `NOTIFY` ولا شروط `agent.quotaLeft` (WIRED ومعروضة بالباب بس بلا تحكّم).
- `check` ما بيعدّ `waiting` للمرتجع/الاسترجاع (انظر G24).
- طلبات الـfixture المستنسخة بتشارك زبون واحد وبهالحالة المحرك بيرفض الاسترجاع («زبون عنده طلب حيّ») — مقصود، لكن الرسالة صامتة للمالك.
