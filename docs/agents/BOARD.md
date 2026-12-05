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

## Status — 30/11 (orchestrator; the source of truth is the PR)

**Merged (confirmation work):** F0 #505 · R1 #507 · E1 #513 · D4-journey #515 · X1 #516 · W6 #510 · D4-strip #514 · X6 #517 · D4-mode #519 · X7 #523 · S3 #509 · D4-board #520 · S3b #524 · D4-manual #521 · X4 #526 · A7 #511 · R5 #508 · D4-list #527 · X2 #533 · Z1 #534. Docs: B0 #518, deploy logs #522/#525.
**Merged after that:** R5-plan #531 · X3 #535 · PARITY fixes PX1–PX9 (#538–#546) · PY3 #549 · PY4 #550 · PZ-B #552 · PZ-A #553. Reports: PARITY #537, PARITY-2 #548, PARITY-3 #551, PARITY-4 #554.
**PARITY result (round 4, main `211d03ef`): 107 PASS / 0 FAIL** — `docs/agents/PARITY_REPORT_4.md`. Two rows are «PASS (documented limit)»: the queue-health card only draws when «أولوية الطابور» is ON; the per-agent hand limit is shown as the general limit with «خصّصها» opening special rules (the frozen rules model has no per-agent field). Deploy line: `DEPLOY.md` دفعة 5.
**In flight:** nothing. Next: the owner's Redeploy → health 10 min → girls' switch ON after 22:00 Damascus (PART A) with one-click OFF.
**Out of scope (owner, 30/11):** the backlog. BK rows are not taken; #529, #530, #532 stay open and unmerged; BK sessions archived.

### PARITY — the last row (owner decision, final gate)
Starts after X3. A reviewer agent that built nothing opens `docs/confirmation-center/preview.html` and the 27/11 prompt (`docs/confirmation-center/SPEC_finish_to_the_end.md`, PART B) and walks every screen and control for the three roles (owner, supervisor, agent) on desktop and at 390 px against the built screens: same structure, order, labels and look (collapsed cards, chips, fixed pull bar, grouped outcome buttons, call tracker, board, save bar with conflicts) plus every quality gate of section 6. Output: a PASS/FAIL list with file paths; every FAIL is fixed in its own PR; the confirmation work is done only when the list is all PASS. Then the girls' switch plan (PART A): ON after 22:00 Damascus only when stages 3–6 are live, one-click OFF.

## Decisions log (owner, 30/11 — final, no more questions)

1. R5-plan and D4-list pushes approved; PRs merged when CI green. #508 and #511 reviewed by an independent reviewer (migration additive + rollback.sql; «sends no customer and moves nothing» real; ships OFF) and merged in the order A7 → R5.
2. Rows after that: X2, X3, Z1, then PARITY. The merge queue is ONE PR at a time, green CI only, latest main merged before each merge.
3. After each merged batch a «Deploy:» line goes into `docs/agents/DEPLOY.md` (the local session deploys from it).
4. The girls' switch stays OFF until stages 3–6 are merged and deployed; then PART A: ON after 22:00 Damascus, one-click OFF.
5. Rows touching money arithmetic, order creation, a destructive migration or customer data to a model stay «owner-reviewed only» (AGENTS.md fixed blockers).
6. `CSS_BUDGET_KB` is never raised (X7 bought ~3 KB; Z1 left ~2.3 KB). Hygiene files are edited by each row for its own lines only; every PR merges latest main first.
7. R5 review: the duplicate `/api/settings/confirmation-center/mode` door was deleted (D4-mode is the single mode door); the new forced-hour refusal in the old special-rules doors is gated on `agentFlowOn`; SaveBar test is required. Switching a store INTO AI needs full access (X2).
8. BK-40 measured: 800/900 already render as the 700 face from the same two files (63,784 B), zero pixel diff — nothing to lazy-load, look kept as is. BK-161 decided role-based (owner of the order, confirmation team-lead, owner/admin); `#532` is open, unmerged (backlog out of scope).
9. #534 was merged with **squash** (a build folder had been committed in its history by mistake).
10. PARITY FAIL 9 was first judged «keep as is», then **built per the owner's override** (PX9 #543): a paired phone's reading unlocks «ما ردّ» (card, and since #552 the open sheet), the timer stays the fallback for unpaired phones, proof enforced on the server; 2.12(a)/(b) unchanged (no minimum ring time, no supervisor alert).
11. The shell promo «جرّب الشكل الجديد» (#550) and the install bar «ثبّت النظام» (#553) are not rendered on `/confirmation/mine` and `/confirmation/distribution`; everywhere else byte-identical.

## محرر القواعد (برنامج جديد — قرار المالك 01/12)

الخطة: `docs/agents/rules-editor/PLAN.md` · المتطلبات: `REQUIREMENTS.md` · المراحل: 0 خطة · 1 محرك (lib فقط) · 2 توصيل السحب والجوبات (خلف مفتاح «محرّك القواعد الجديد»، OFF) · 3 محرر بسيط · 4 محرر محترف · 5 تجربة وأداء · 6 قطع. كل مرحلة PR أو أكثر، ما بتبدأ قبل دمج السابقة.

| الصف | الوصف | PR | الحالة |
|---|---|---|---|
| Phase 0 | خريطة + خطة (PLAN.md) | #556 | merged |
| RE1a | registry + model (قيمة الطلب قراءة فقط، حالة PLANNED/WIRED لكل عنصر) | #557 | merged |
| RE1b | المحلّل الواحد `resolve` + `sort` + `readEngineDesk` + جدول الـblend بـAGENTS.md | #558 | merged |
| RE1c | فاحص التعارض + segments + guard (`applyChange`) + بوابة property-based (3000 seed + mutants) | #559 | merged |
| RE1d | تخزين `rulesEngine` + نسخ/معلّق/رجّع + `rulesEngineOn` + 6 قوالب + بوابة golden | #560 | merged |
| RE2g | تعديل اسم الموظفة من صفحتها (`users.edit`، 2–60، audit قبل/بعد) | #562 | merged |
| RE2a1 | باب المحرك: قراءة/كتابة/فحص/رجّع + مفتاح التشغيل + audit | #563 | merged |
| RE2a2 | السحب يتبع المحرك للسلال الجديد/المؤجل/لا رد + الترتيب والفلاتر والحصص (WIRED بدليل e2e) | #564 | merged |
| RE2b | سلتا الاسترجاع جديد/قديم بدل الـstub + مفتاح `winback.pull` | #565 | merged |
| RE2c | سلك `winbackFlowOn` = flow ON ∧ `winback.rulesOn` (مراجعة المالك) | #566 | merged (بعد موافقة المالك) |
| RE2f | القاعدة العابرة تنتهي لحالها (job + audit + إشعار) + مدّدها/خلّصها/دايمة | #567 | merged |
| RE2a3 | الوضع الذكي بالمحرك + خطة «لا رد» فوقها + جملة «خلّصتي حصتك» | #568 | merged |
| RE2d | طابور الاسترجاع المشترك (`winback.sharedPool`، مطفي) | #570 | merged |
| RE2e | إطلاق الركام اليومي بوقت وعدد (`winback.release`، مطفي) | #571 | merged |
| Phase 3 | المحرر البسيط يحلّ مكان `/confirmation/rules` خلف `editor.enabled` (OFF؛ الصفحة القديمة بـ`?classic=1`) — تفاصيل تحت | #576 #577 #583 #584 #585 #586 #594 #596 | merged |
| Phase 4 | المحرر المحترف (لوحة canvas) — تفاصيل تحت | #573 #574 #593 #595 #597 #599 #603 + RL-A/B/C | merged |
| Phase 5 | تجربة وأداء (جرّب على أمس · أداء القاعدة · تحليل) + ربط ما كان PLANNED — تفاصيل تحت | #598 #600 #601 #602 #604 #605 + 5-a #623 · 5-b #624 | merged (MOVE #625 مفتوح) |
| Phase 6 | قطع المسار القديم (PR مستقل) | — | ينتظر **14 يوم بعد ما `editor.enabled` يصير ON** عند المالك |

**قرارات المالك 01/12:** Q1 CSS المحرر مفصول للمسار بسقف خاص · قيمة الطلب مضافة (قراءة فقط، ترتيب/فلتر فقط) · سلك `winbackFlowOn` بـPR لحاله OFF افتراضياً مع وقفة مراجعة · A0c: ولا عنصر بالمحرر للزينة — كل عنصر `WIRED` بدليل e2e أو ما بيظهر. **ملاحظة:** المرحلة 1 كلها lib غير موصولة بأي باب أو شاشة؛ كل عناصر الـregistry `PLANNED`.

**تفويض الدمج (أحمد 2/12):** مكتوب بـ`AGENTS.md` «سياسة الدمج». **كل مفاتيح المرحلة 2 مطفية افتراضياً:** `rulesEngine.enabled` · `winback.pull` · `winback.rulesOn` · `winback.sharedPool` · `winback.release`. الكود المنشور بلا أثر على الإنتاج لحد ما المالك يقلب مفتاح (الأبواب: `/api/settings/confirmation-center/rules-engine[/switch]`).

### الحالة عند الإغلاق (5/12، `main` @ `f8bfe63`، بعد #626)

كل شي هون مدموج على `main` وما انعمل له Redeploy بعد. الحقيقة من GitHub (PRs المدموجة). **ولا مفتاح مفعّل** — خطوات المالك بـ`docs/ops/DEPLOY.md` («محرر القواعد — بعد الدمج الأخير»).

**المرحلة 3 — المحرر البسيط** (كلها خلف `editor.enabled`، OFF):

| PR | شو | سطر صريح |
|---|---|---|
| #577 RE3a | الإطار + مفتاح المحرر + CSS مفصول للمسار | الصفحة القديمة تبقى هي الافتراضية؛ OFF = بايت ببايت مع `?classic=1` (PARITY C01) |
| #576 RE3b | نموذج الوضع البسيط (القاعدة، الجملة، المكتبة، التراجع) | منطق صرف بلا شاشة |
| #583 RE3p1 | بابا قراءة المكتبة والخيارات الحيّة | الخيارات = `wiredOnly` بس (بعد #608) |
| #584 RE3p2 | ترتيب بالسحب للسحب والأدوار وخطة «لا رد» | |
| #585 RE3c1 | حالة المحرر + شريط الحفظ + النسخ السابقة | |
| #594 RE3c2 | بنّاء القاعدة | العابرة ما بتنكتب منه لحد #612 |
| #596 RE3d | مكتبة القواعد والتعيين بالسحب | |
| #586 RE3f | جدول اليوم وافحص موظفة والمختصر بالمحرك | |

**المرحلة 4 — المحرر المحترف:** #573 RE4a النموذج · #574 RE4b الهندسة · #593 RE4d اللوحات المرصوفة · #595 RE4e الخريطة المصغّرة/التغطية/مساحات العمل · #597 RE4c لوحة العرض · #599 RE4c2 تعديل الكتل · #603 RE4f التركيب والباب والدرج. سطر صريح: بعد #603 المحترف حقيقي؛ RL-A/B/C (تحت) سدّت تخطيط اللوحة وأدواتها باليد (B15).

**المرحلة 5 — تجربة وأداء:** #600 + #601 «جرّب على أمس» (نواة + بطاقة) · #598 أداء القاعدة (بلا مال، «عيّنة صغيرة» تحت 30) · #602 خريطة الحرارة + مقارنة · #604 تجربة تناوب قاعدتين · #605 بطاقات التحليل. سطر صريح: مسار الفرق «diff» ما انمشى بمتصفح (ما في طلبات أمس بالـfixture)، مثبت بالاختبارات.

**PARITY والإصلاحات:**

| PR | شو | سطر صريح |
|---|---|---|
| #607 PARITY-E | تقرير التطابق: **41 PASS / 5 FAIL** + 4 NOT RUN | الـ5: B04 · A04 · A06 · C08 · D08 |
| #608 FIX-E1a | باب الخيارات ما بيسرّب بنود PLANNED (A04) | |
| #611 FIX-E1b | جواب `PUT …/switch` = المخزّن (A06) | |
| #610 FIX-E2 | المشرفة بلا صلاحية ترى جملة «بدها صلاحية» مو «جرّب مرة ثانية» (C08) | |
| #609 FIX-E3 | مفاتيح React مكرّرة بلوحة المحترف (D08) | |
| #612 FIX-E4 | القاعدة العابرة وأنواع التوقيت بتنكتب من المحرّرين (B04) | |
| #606 FIX-SUM | «القاعدة بالمختصر» بتقرأ خطة «لا رد» المحفوظة للمتجر | دخل بعد مشي PARITY-E، فمختصر القاعدة ما انقرأ بالمتصفح بعده (اختبارات بس) |
| #613 FIX-T | `library.test.ts` (2000 جلسة) انقسم لـ8 قطع | كان timeout تحت الحمل؛ مو تغيير سلوك |
| #616 FIX-9 | نص إغلاق «لا رد» يتبع عدد محاولات خطة المتجر | |
| #619 FIX-10 | «لا رد»: الحد الأدنى محاولتين بقاعدة الشركة | قاعدة الشاشة الأساسية لسا 3 (PARITY F03) |
| #614 RL-A | تخطيط المحترف: تقريب واحد، ملاءمة، إطار، خريطة مصغّرة | |
| #615 RL-B1 | سحب القاعدة من المكتبة للوحة + أداة الرسم | |
| #620 RL-B2 + RL-C | كل أدوات اللوحة بتشتغل باليد + B15 PASS | القاعدة الرابعة للمالك (مرتجع) كانت محجوبة لحد RET-a |
| #626 PARITY-F | إعادة PARITY-E على `main` @ `09b6118`: **65 PASS / 4 FAIL / 3 NOT RUN** | مدموج (تقرير بس، ما صلّح شي). الـ4 FAIL: C04 (وصف الصفحة P01 بيختفي بالوضع المحترف) · G14 (القاعدة الرابعة للمالك ما بتنبني بالمحترف: ما في فلتر «أقدم من 3 أيام» ولا حصة 20 بلوحة الخصائص) · G23 («بكرا» بالبسيط بتنحسب بساعة متصفح العارض مو ساعة المتجر) · G24 («افحص موظفة» بتقول «ما في طلب» مع إنو السحب الحقيقي بيسلّم طلب مرتجع — الباب بيعدّ السلال التلاتة المشتركة بس). مو مصلّحين لسا — بـ`BACKLOG_P2.md` «من المراجعات» أو PR إصلاح بقرار المالك |

**المرتجع (RETURNS):** #618 RET-a — السلة `RETURNS` بالمحرك (`winback.returnsAfterDays` لكل متجر + سحب + proof)؛ ما بتسحب الطلب المرتجع نفسه، بتسلّم الطلب البديل. #621 RET-b — شاشة «مهلة المرتجع» على قواعد الاسترجاع، **بلا تغيير سعر** (العروض الموجودة بتسعّر المرتجع أصلاً). غياب `returnsAfterDays` = RETURNS ما بتسلّم شي.

**الربط (PLANNED → WIRED):**

| PR | شو انربط | سطر صريح |
|---|---|---|
| #623 5-a | `order.cancelReason` · `order.lastOutcome` · `agent.quotaLeft.*` · الحدث `AGENT_DONE_QUOTA` · عدّادات الاسترجاع الجديد/القديم/المرتجع · الجدول `RELATIVE` | كل واحد بـ`*.proof.test.ts` يسوق السحب الحقيقي. `RELATIVE` بيعدّ من `savedOn` |
| #624 5-b | `SWITCH_PLAN` · `POSTPONE` · `NOTIFY` | ولا واحد بيكتب طلب. NOTIFY = تنبيه بجرس الموظفة بس، بحد يومي |
| #625 5-b2 | `MOVE` | **PR مفتوح (draft)، ينتظر قرار المالك، لا يُدمج** |

**الـregistry كما بالكود (`registry.ts`، مو من الذاكرة):**
- **WIRED:** السلال NEW · DEFERRED_DUE · NO_ANSWER_DUE · WINBACK_NEW · WINBACK_OLD · RETURNS · الأفعال PULL · QUOTA · SWITCH_RULE · SWITCH_PLAN · POSTPONE · NOTIFY · الأحداث NEW_EMPTY · QUEUE_OVER · SHIFT_START · SHIFT_END · AGENT_DONE_QUOTA · قطع الترتيب الثمانية · كل المعاملات · كل حقول الطلب/الموظفة/الوقت · عدّادات السلال الست غير ISSUES.
- **PLANNED:** `LIST` (بدها سطح مكتب — قرار المالك) · `MOVE` (#625 ينتظر المالك) · السلة `ISSUES` وعدّاداتها (مخفية).
- `wiredOnly` هو اللي بيقرأه المحرر؛ ما بيظهر ولا بند PLANNED.

**ما بقي:** قرار المالك بـ`LIST` و`MOVE` (#625) · Redeploy وقلب المفاتيح بالترتيب (DEPLOY.md) · إصلاح الـ4 FAIL بتاعت PARITY-F (أو تسجيلهم بالـbacklog) · المرحلة 6 بعد 14 يوم من `editor.enabled` ON.
