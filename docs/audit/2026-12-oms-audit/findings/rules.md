# Findings — Rules engine and its editor

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **11 findings** — 3 عالي · 7 متوسط · 1 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-032](#a-032) | عالي | «احفظ» in the editor silently puts back a switch that was flipped after the page was read | failing test | [F-15](../02-fix-plan.md#f-15) |
| [A-033](#a-033) | عالي | `confirmation.rules_edit` alone moves the win-back and editor switches through the document door | failing test | [F-15](../02-fix-plan.md#f-15) |
| [A-034](#a-034) | عالي | «ابدأ تجربة» then «احفظ»: the experiment and its day rules are erased; a cancelled one comes back RUNNING | failing test | [F-15](../02-fix-plan.md#f-15) |
| [A-035](#a-035) | متوسط | «حمّل القواعد الافتراضية» throws away the unsaved draft without a word | failing test | [F-15](../02-fix-plan.md#f-15) |
| [A-036](#a-036) | متوسط | the conversion of an order the duplicates rule cancelled is still queued and sent to the ad platform | failing test | [F-36](../02-fix-plan.md#f-36) |
| [A-037](#a-037) | متوسط | a «keep one» duplicates rule with no «مرحلة» chip makes «جرّب على أمس» answer 500 and loses the import's decision | failing test | [F-36](../02-fix-plan.md#f-36) |
| [A-038](#a-038) | متوسط | a rule that pulls nothing cannot be edited in «الخصائص»; the list policy's two numbers have no screen | failing test | [F-36](../02-fix-plan.md#f-36) |
| [A-039](#a-039) | متوسط | «شغّل/طفّي قاعدة» and «بدّل الخطة» are read from a rule whose own conditions are false | failing test | [F-36](../02-fix-plan.md#f-36) |
| [A-040](#a-040) | متوسط | typing below the engine draft is lost on «بسيط ⇄ محترف», on closing the drawer, on a turned phone, on leaving | failing test | [F-15](../02-fix-plan.md#f-15) |
| [A-041](#a-041) | متوسط | a night window on a named day («الخميس 22:00 → 02:00») runs on the wrong small hours | failing test | [F-36](../02-fix-plan.md#f-36) |
| [A-042](#a-042) | منخفض | outside the hours of the owner's list-policy rule the job runs the old 3 days / one shift | failing test | [F-36](../02-fix-plan.md#f-36) |

---

<a id="a-032"></a>
## A-032 — «احفظ» in the editor silently puts back a switch that was flipped after the page was read

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Rules engine and its editor |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-15](../02-fix-plan.md#f-15) |
| Found as | `rules-02` |

**Where**

- src/components/confirmation/winback/WinbackBucketControls.tsx:74 — checkbox «الاسترجاع: شغّال / موقّف» → `put({ winbackPull })` = PUT /api/settings/confirmation-center/rules-engine/switch; drawn on the editor's own page: src/components/confirmation/rules/RulesCenter.tsx:154 (and :176 `<RulesEditorSwitchCard />`), hosted by src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx:98-104 (`storeCards`).
- src/lib/confirmation-center/rules-engine/storage.ts:100-108 `setWinbackPull` (same shape at :72, :86, :114, :139, :153): `return { ...doc, current: set(doc.current), previous: doc.previous.map((p) => ({ ...p, rule: set(p.rule) })) };` — written in place, `savedAt` does not move.
- src/components/confirmation/rules-editor/simple/state/useEngineEditor.ts:37-38 — the draft is the WHOLE document read once: `createHistory({ document: baselineOf(s), … })`.
- src/components/confirmation/rules-editor/simple/state/door.ts:17 — `saveEngine = (document, when) => apiJson(ENGINE_DOOR, send({ change: { kind: 'RESTORE', document }, when }, 'PUT'))`.
- src/app/api/settings/confirmation-center/rules-engine/route.ts:126-128 (RESTORE passes the client's validated document) and src/lib/confirmation-center/rules-engine/model.ts:834 (that document carries `editor`, `winback`, `experiments`).
- src/lib/confirmation-center/rules-engine/storage.ts:331 — `versionedAfterSave(stored, { rule: { ...judged.document, enabled: latest.enabled }, … })`: only `enabled` comes from what is stored.
- useEngineEditor.ts:212 — `somebody = (await readEngine()).rulesEngine.savedAt !== snapshot.savedAt;` — the only «حدا حفظ قبلك» check; blind to a switch.

**What happens**

the draft holds the switches as they were when the page opened. A switch flipped afterwards — by the same person in the card «الاسترجاع» of the same page, or by anybody elsewhere — is written back to its old value by the next «احفظ» (at once with «هلق»; as the pending version, in force from the next work start, with the default «من بداية الدوام الجاي» — the proof used «هلق», the second is read from `versionedAfterSave`/`engineAt`). Toast «انحفظ», no notice; the audit row `RULES_ENGINE_CHANGED` (route.ts:211-217) does not mention the switch. The card that flipped it keeps showing the new value until reload.

**What should happen**

the door's own header (route.ts:33): «the store's own switch is `…/rules-engine/switch`, and the document never moves it». `installDefaults` already keeps every switch; the old centre's PUT keeps the agents' flow the same way.

**Steps to reproduce**

1. A user with `confirmation.rules_edit` + `confirmation.mode_switch` opens /confirmation/rules (new editor on). 2. «قواعد المتجر» → «القواعد العامة» → «الاسترجاع» → tick «الاسترجاع: موقّف» so it reads «الاسترجاع: شغّال» (toast «انحفظ»). 3. Without reloading: «بناء القاعدة» → change a rule → «احفظ القاعدة» → bar «حفظ المحرك» → «هلق» → «احفظ». 4. Reload: «الاسترجاع: موقّف». (Reverse case: the owner switched win-back, the shared pool or the automatic backlog release OFF; a supervisor's open editor switches it back ON.)

**Proof**

test-proof (real GET/PUT engine door + real switch door over one in-memory company row):
```
× owner turns «نزول الاسترجاع» ON while a supervisor has the editor open; her «احفظ» must not turn it OFF again
  AssertionError: expected undefined to be true // Object.is equality
× the audit row of that save says nothing about the switch it moved
  AssertionError: expected true to be false // Object.is equality
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

owner and supervisor (the switch they set is not the switch in force); girls (win-back dealt or not dealt against the decision); the audit trail.

**Confidence** — high — real route and storage. A browser run of the four steps would only add the picture.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-15](../02-fix-plan.md#f-15))

logical rule — the document door writes rules, plans and assignments; every switch stored survives any save · code — `storage.ts › writeEngine` (:331) carries `winback` and `editor` from `latest` the way it carries `enabled` (and `experiments`, see A-034); the `check` path judges the same document · tests fail-before/pass-after — the three failing cases of this file, plus one for a pending save · risk — a caller that relies on RESTORE to set a switch: none found (`installDefaults`, `revertEngine` and the editor all want them kept); protected by the engine door's and switch door's existing tests · migration no · money/stock/customer-data no.

---

<a id="a-033"></a>
## A-033 — `confirmation.rules_edit` alone moves the win-back and editor switches through the document door

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Rules engine and its editor |
| Class | permission |
| Proof | failing test |
| Closed by | [F-15](../02-fix-plan.md#f-15) |
| Found as | `rules-01` |

**Where**

src/app/api/settings/confirmation-center/rules-engine/route.ts:227 (`requireRulesEdit()` only) → :126-128 + model.ts:834 (a RESTORE document may carry `winback.pull`, `winback.rulesOn`, `winback.sharedPool`, `winback.release`, `editor.enabled`) → storage.ts:331 (only `enabled` protected). The door meant for them: src/app/api/settings/confirmation-center/rules-engine/switch/route.ts:124 `await requireModeSwitch();` with its own audit rows (:142 `RULES_EDITOR_SWITCHED`, :180 `WINBACK_POOL_SWITCHED`, :213 `WINBACK_RELEASE_CHANGED`, :246 `WINBACK_RULES_SWITCHED`). src/lib/permission-catalog.ts:404-405: `confirmation.rules_edit` and `confirmation.mode_switch` are two keys.

**What happens**

a user with `rules_edit` and without `mode_switch` gets 403 from the switch door and does the same with one PUT to the document door: the five switches move, none of the switch door's gates runs, none of its audit rows is written.

**What should happen**

only `confirmation.mode_switch` moves a switch.

**Steps to reproduce**

(HTTP, as `confirmation.rules_view` + `confirmation.rules_edit` only) 1. `PUT /api/settings/confirmation-center/rules-engine/switch {"winbackPull":true}` → 403. 2. `GET /api/settings/confirmation-center/rules-engine` → take `rulesEngine.document`. 3. `PUT /api/settings/confirmation-center/rules-engine {"change":{"kind":"RESTORE","document":{…same…,"winback":{"pull":true,"rulesOn":true,"sharedPool":true,"release":{"enabled":true,"time":"09:00","max":50}},"editor":{"enabled":true}}},"when":"NOW"}` → 200, the five switches are on.

**Proof**

test-proof (same file):
```
✓ the premise: without confirmation.mode_switch the switch door itself refuses her (403)
× PUT { change: RESTORE } with winback switches in the document must leave every switch as it was stored
  AssertionError: expected { pull: true, rulesOn: true, …(3) } to deeply equal { pull: false, rulesOn: false, …(3) }
```

**Who is hurt**

owner (a permission he split does not hold: who may edit rules can start the win-back pull, the shared pool, the automatic backlog release, and turn the new editor on).

**Confidence** — high.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-15](../02-fix-plan.md#f-15))

the same code change as A-032 closes it · tests — the failing case above · risk/protection as A-032 · migration no · money/stock/customer-data no.

---

<a id="a-034"></a>
## A-034 — «ابدأ تجربة» then «احفظ»: the experiment and its day rules are erased; a cancelled one comes back RUNNING

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Rules engine and its editor |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-15](../02-fix-plan.md#f-15) |
| Found as | `rules-12` |

**Where**

src/components/confirmation/rules-editor/shell/RulesEditorLoader.tsx:19 (`analysis={<AnalysisCards />}` — the card is on the editor's page and is not given the editor) → src/components/confirmation/rules-editor/simple/analysis/ExperimentCard.tsx:41,45 (`onDone={read.reload}` = its own list), :58 `startExperiment(…)`, :100 `cancelExperiment(e.id)` → src/app/api/settings/confirmation-center/rules-engine/experiments/route.ts:120 `saveExperiment(…)` → src/lib/confirmation-center/rules-engine/guard.ts:104-115 (`START_EXPERIMENT`: record + one dated copy of rule A or B per day) and :117-127 (`STOP_EXPERIMENT`: copies switched off) → storage.ts:341 (a NEW VERSION). Then the chain of A-032: useEngineEditor.ts:38 → door.ts:17 → storage.ts:331.

**What happens**

after «ابدأ تجربة» the editor's draft is still the document from before. The next «احفظ» writes it whole: the record and every generated rule are gone. After «الغي التجربة» the draft still has the experiment RUNNING with its copies on, and «احفظ» puts them back. The toast «حدا حفظ قبلك بعد ما فتحت الصفحة — آخر حفظ بيغلب…» does appear — after the write, to the person who started the experiment herself.

**What should happen**

an experiment started or cancelled from the page is still so after the next save from the same page.

**Steps to reproduce**

1. Owner opens /confirmation/rules (engine and editor switches on; two rules assigned to the same girls). 2. «التحليل» → «تجربة»: «اسم التجربة», «الأولى», «الثانية», «عدد الأيام», «أول يوم» → «ابدأ تجربة». 3. Without reloading: rename a rule in «المكتبة» («غيّر اسم») → «احفظ». 4. Reload: «تجربة» lists nothing. (Reverse: «الغي التجربة» → edit → «احفظ» → running again.)

**Proof**

test-proof (real engine door; the documents «after the card» planted as the experiments door writes them):
```
× «ابدأ تجربة», then a rename and «احفظ»: the running experiment and its day rules are still in the document
  AssertionError: expected { experiments: [], dayRules: [] } to deeply equal { experiments: [ 't1:RUNNING' ], …(1) }
× «الغي التجربة», then a rename and «احفظ»: the cancelled experiment is not running again
  AssertionError: expected { experiments: [ 't1:RUNNING' ], …(1) } to deeply equal { …(2) }   (got exp-t1-d1-a:on, exp-t1-d2-b:on; wanted t1:CANCELLED and both :off)
Tests  2 failed (2)
```

**Who is hurt**

owner (an A/B run he believes lasts N days stopped, or one he stopped deals orders again); girls; the verdict of the comparison.

**Confidence** — high for the door (run); medium-high for the page path (read from RulesEditorLoader.tsx:19, ExperimentCard.tsx:41, useEngineEditor.ts:38 — not driven in a browser).

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-15](../02-fix-plan.md#f-15))

logical rule — a card of the page that writes the engine document hands the editor the new document, and an older draft never replaces a newer document unseen · code — (1) `EngineEditorMount` gives `AnalysisCards`/`ExperimentCard` the editor: refuse start/cancel while `editor.dirty` with `DIRTY_FIRST_AR`, then `editor.reload()`; (2) optionally the save carries the `savedAt` it read and the door answers 409 when it moved (see «قرار لأحمد» 1) · tests — the two cases above; a hook test «a save with a stale savedAt is refused and the draft is kept» for (2) · risk — (2) changes the pinned last-write-wins test (`useEngineEditor.test.tsx:191`), so it needs the owner's word; (1) alone covers the single-page path · migration no · money/stock/customer-data no.

---

<a id="a-035"></a>
## A-035 — «حمّل القواعد الافتراضية» throws away the unsaved draft without a word

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-15](../02-fix-plan.md#f-15) |
| Found as | `rules-07` |

**Where**

src/components/confirmation/rules-editor/simple/start/StartCard.tsx:20 (`const reload = React.useCallback(() => void editor.reload(), [editor]);`) → start/useStart.ts:34-39 (`installDefaults().then(… setInstall({ state: 'done' … }); after();`) → useEngineEditor.ts:74-78 (`take` → `setHistory(freshHistory(answer.rulesEngine))`). Nothing in the start card reads `editor.dirty` (the only non-test readers are ProPanelsDock.tsx:97 and EngineEditorMount.tsx:56). Compare useEngineEditor.ts:241-243 (`DIRTY_FIRST_AR` for «رجّع هالنسخة» / «إلغاء التعديل المعلّق») and pro/panels/PropertiesPanel.tsx:165-181 (one-off buttons wait while `door.dirty`).

**What happens**

on a store that saved nothing yet (the only case where the offer is drawn — it is judged from what is STORED), a supervisor builds her first rules in the draft, then presses «حمّل القواعد الافتراضية» → «أكّد التحميل». The ready rules are written, the editor reloads, her rules and the undo steps are gone. The sentence she confirmed says nothing about her draft.

**What should happen**

the press waits for a clean draft («في تعديل ما انحفظ — احفظه أو تراجع عنه أول.»), like the other presses that act on what is stored.

**Steps to reproduce**

1. New store, editor on, `rules_edit`. 2. «بناء القاعدة»: name, «شو بتسحب» → «احفظ القاعدة» (do not press «احفظ» on the bar). 3. «ابدأ بسرعة» → «حمّل القواعد الافتراضية» → «أكّد التحميل». 4. The library shows the ready rules only; undo does nothing.

**Proof**

test-proof (real `useEngineEditor`, `useStart`, `StartCard`):
```
× the rule she built and did not save yet is still in her hands after «أكّد التحميل»
  AssertionError: expected { installs: 1, …(2) } to deeply equal { installs: 1, …(2) }
  - "canUndo": "true", "draft": StringContaining "her-own-rule"   + "canUndo": "false", "draft": "default-a"
```

**Who is hurt**

supervisor/owner (the first session's work is lost while the store is being set up).

**Confidence** — high.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-15](../02-fix-plan.md#f-15))

logical rule — a press that writes the stored document and reloads is refused while the draft is dirty · code — `useStart`/`StartCard` read `editor.dirty` and show `DIRTY_FIRST_AR` instead of the confirm · tests — this file; the existing start-card test keeps passing with a clean editor · risk none · migration no · money/stock/customer-data no.

---

<a id="a-036"></a>
## A-036 — the conversion of an order the duplicates rule cancelled is still queued and sent to the ad platform

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | logic |
| Proof | failing test |
| Closed by | [F-36](../02-fix-plan.md#f-36) |
| Found as | `rules-05` |

**Where**

src/lib/public-order.ts:886 `await handleIntakeDuplicates(db, {` → :913 `await emitAppEvent(companyId, 'order.created', {` → :933 `await queueConversions(companyId, 'order.created', order.id);` · src/lib/confirmation-center/rules-engine/duplicates/carry-out.ts:84-85 («A conversion for this order that has not left yet never will: the ad did not sell twice.» → `conversionDelivery.updateMany({ where: { …, orderId: o.id, status: 'PENDING' }, data: { status: 'SKIPPED', … } })` — at that moment the NEW order has no row yet) · src/lib/conversions/emit.ts:40-45, 71-84 (`queueConversions` reads `source, landingPageId, storeId, countryId, ccSender` — never the order's status — and writes `status: 'PENDING'`), :183-225 (`deliverConversion` does not read it either).

**What happens**

at the storefront / landing door, when the rule's verdict cancels the NEW order, the cancel runs first and finds nothing to skip; the door then queues that order's conversion, and the worker sends it. Reach: orders from this system's own selling pages (`salesPageOf`), where a custom conversion on `order.created` is enabled with a CAPI pixel, and the order is not one Zaki Pages sends itself (`sentByPages` → written SKIPPED).

**What should happen**

the writer's own sentence: no conversion leaves for an order the rule cancelled as a duplicate.

**Steps to reproduce**

1. A duplicates rule is on whose verdict cancels the new order (the ready table has one). 2. The same customer orders the same product twice from the store's page inside the window. 3. The second order ends REJECTED «مكرر من طلب #…». 4. `conversion_deliveries` holds a PENDING row for it; it is sent at the worker's next tick.

**Proof**

test-proof (real `carryOutDuplicatePlan` and `queueConversions` in the door's own order; two premises pass — the source order of the three calls, and that an already-waiting conversion IS skipped):
```
× the door’s own order of calls: the rule cancels the new order, then the door queues its conversion — nothing may be left to send to the ad platform
  AssertionError: expected [ { companyId: 'co-1', …(5) } ] to deeply equal []
Tests  1 failed | 2 passed (3)
```

**Who is hurt**

money (the ad platform is told of, and optimises on, orders the system itself cancelled as duplicates).

**Confidence** — high for the order of calls and the queued row (run); that Meta receives it rests on reading `deliverConversion` (no network call was made).

**Backlog** — P7-3 (BACKLOG_P2.md:2884) — its premise is the opposite one («الباب الحي بيرسله وقت الإنشاء … الكاتب بيمنع المعلّق بس» and that the fix is «تغيير بباب إنشاء الطلب»): at the public door the conversion is queued AFTER the cancel, so the writer prevents nothing there, and the fix does not need the creation door.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-36](../02-fix-plan.md#f-36))

logical rule — no conversion is queued or delivered for an order whose cancel carries `DUPLICATE_CANCEL_MARK` · code — conversions/emit.ts: `queueConversions` reads the order's state and writes the row SKIPPED with the duplicate reason; `deliverConversion` re-checks before sending. Nothing changes in the order-creation door · tests — this file; the existing conversions tests for ordinary orders · risk — a person's own «مكرر» refusal (no mark) must stay as today: key on the mark, not on the reason code · migration no · money/stock/customer-data: no amount changes; it changes what is reported to the ad platform.

---

<a id="a-037"></a>
## A-037 — a «keep one» duplicates rule with no «مرحلة» chip makes «جرّب على أمس» answer 500 and loses the import's decision

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | logic |
| Proof | failing test |
| Closed by | [F-36](../02-fix-plan.md#f-36) |
| Found as | `rules-11` |

**Where**

src/lib/confirmation-center/rules-engine/duplicates/plan.ts:58 (`const open = [neo, ...twins].filter((o) => stageOf(o) === 'OPEN');`), :62, :64, :66-67 (`keepOne(plan, open, [...open].sort(best)[0])`) → :47 (`keepId: keep.id` with `keep` undefined) · duplicates/decide.ts:82 (`plan: verdict ? planOf(verdict, input.neo, input.twins) : null`, no catch) · duplicates/yesterday.ts:74 (the dry run decides on yesterday's orders as they stand today) → src/app/api/settings/confirmation-center/rules-engine/dry-run/route.ts:83 (`const duplicates = await duplicatesDryRun(…)`) under the route's single catch at :109-110 (`apiErrorResponse`) · duplicates/intake.ts:139-156 (at a live door the throw is swallowed with the decision row and the alert) · src/components/confirmation/rules-editor/simple/duplicates/model.ts:92-95 (`validateDuplicates` asks a name and a verdict or an alert; every chip is optional).

**What happens**

a rule «أي مكرر ← أبقي الأقدم» (or «أبقي الأفضل وألغي الباقي», or the clear-variant verdict) built in «قواعد المكرر» with no stage chip is valid. Then «جرّب على أمس» fails for the whole card — the pull's replay included — on any day after a twin pair was worked (both confirmed, or one refused), for the draft and after saving. At the file import (orders arrive already confirmed and shipped) the decision and its alert are dropped silently. A live new order is OPEN, so the live doors are not hit.

**What should happen**

with no open order the verdict is still a decision: keep, cancel nothing.

**Steps to reproduce**

1. «قواعد المكرر» → «قاعدة مكرر»: «اسم القاعدة» = «أي مكرر», «القرار» = «أبقي الأقدم», no chip → «احفظ القاعدة». 2. Yesterday the same customer ordered the same product twice and both were confirmed. 3. «جرّب على أمس» → «جرّب»: the card shows its load-failed message.

**Proof**

test-proof (the rule is built with the card's own `validateDuplicates`; real `planOf` and `dryRunDuplicates`):
```
× «KEEP_BEST_CANCEL_REST» / «KEEP_OLDEST» / «KEEP_ONE_CLEAR_VARIANT» answers with a plan that cancels nothing — it does not throw
  AssertionError: expected { thrown: 'TypeError', cancels: null } to deeply equal { thrown: null, cancels: [] }
× «جرّب على أمس» still answers for a rule built in «قواعد المكرر» with a name and «أبقي الأقدم» and no chip
  AssertionError: expected { thrown: 'TypeError', decided: null } to deeply equal { thrown: null, decided: 1 }
Tests  4 failed | 1 passed (5)
```

**Who is hurt**

owner/supervisor (the tool for checking a rule before saving breaks because of that rule; an import's duplicate alert never arrives).

**Confidence** — high (run); the HTTP 500 is read from route.ts:83 and :109-110, not requested.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-36](../02-fix-plan.md#f-36))

logical rule — with no open order a «keep one» verdict keeps the reference order and cancels nothing · code — plan.ts: `if (open.length === 0) return { ...plan, keepId: primary.id };` before the three cases · tests — this file; the plan's property test extended to a non-open new order · risk none (still «cancel only OPEN») · migration no · money/stock/customer-data no.

---

<a id="a-038"></a>
## A-038 — a rule that pulls nothing cannot be edited in «الخصائص»; the list policy's two numbers have no screen

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-36](../02-fix-plan.md#f-36) |
| Found as | `rules-10` |

**Where**

src/components/confirmation/rules-editor/simple/model/rule-form.ts:101 (`const pulled = at < 0 ? [pull({ action: 'PULL' }), ...keep.then] : …` — a rule with no PULL gets an empty one in front) → src/components/confirmation/rules-editor/pro/panels/model.ts:99-104 (`formChange` diffs `then` and sends it with whatever was edited) → pro/panels/PropertiesPanel.tsx:204-224 («اسم القاعدة», the hours, the day chips, the baskets all go through `formChange`) · src/lib/confirmation-center/rules-engine/registry.ts:842 (`LIST_POLICY` has `triggers: ['PERIODIC']`) and simple/builder/model.ts:143-145 (`effectOffers` keeps only actions with no trigger of their own) · the only component that mentions `expireDays`/`idleShifts` is simple/model/describe.ts:190 (a sentence).

**What happens**

for the ten ready rules (nine duplicates rules and «سياسة قوايم الاسترجاع») every edit in «الخصائص» is refused with «ما انحفظ: «السلال» قائمة سلال من السجل بلا تكرار». Opened in the simple builder from the library the same rule is called broken before she touches it. The duplicates rules have their own card («قواعد المكرر» → «عدّل»); the list-policy rule has none, so «3 أيام / شفت واحد» can only be changed through the API (the library can rename, copy and switch it).

**What should happen**

a form that edits a rule sends only what she changed; the two numbers of «سياسة قوايم الاسترجاع» can be edited on a screen.

**Steps to reproduce**

1. «ابدأ بسرعة» → «حمّل القواعد الافتراضية» → «أكّد التحميل». 2. «محترف» → «الطبقات» → «سياسة قوايم الاسترجاع» → «الخصائص» → change «اسم القاعدة». 3. The dock says «ما انحفظ: «السلال» قائمة سلال من السجل بلا تكرار».

**Proof**

test-proof (real `formChange` → history `edit` → `applyChange` on `defaultRules()`; premise passes: a plain rename through the guard works):
```
× «اسم القاعدة» of «سياسة قوايم الاسترجاع» can be changed, and the rule still pulls nothing
  AssertionError: expected { ok: false, …(2) } to deeply equal { ok: true, sentence: null, …(1) }   (sentence: ما انحفظ: «السلال» قائمة سلال من السجل بلا تكرار)
× a day chip on a duplicates rule («الجمعة») is taken, and the rule is still a duplicates rule only
× the simple builder, handed the same rule from the library, does not call it broken before she touched anything
  AssertionError: expected '«السلال» قائمة سلال من السجل بلا تكرار' to be null
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

owner (cannot change how long an untouched win-back row stays on a girl's list, or after how many idle shifts a list moves, without a developer; a misleading refusal on the ready rules).

**Confidence** — high.

**Backlog** — P3-3 and P4-8 (BACKLOG_P2.md:2844, 2857) list the missing LIST_POLICY screen and say it «بتنكتب من اللوحة المحترفة بس» — the refusal there is not listed.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-36](../02-fix-plan.md#f-36))

logical rule — `ruleOfForm` never adds an action the rule did not have; a rule of another trigger opens read-only in the pull forms · code — rule-form.ts: keep `keep.then` when the rule's trigger is not PULL; `RuleBuilderCard` and the inspector skip or show read-only a non-pull rule; a small form for `LIST_POLICY` (two numbers inside `LIST_POLICY_LIMITS`, and its cadence) beside «قواعد المكرر» · tests — this file; the form's round-trip tests for pull rules · risk — the builder's round-trip tests protect pull rules · migration no · money/stock/customer-data no.

---

<a id="a-039"></a>
## A-039 — «شغّل/طفّي قاعدة» and «بدّل الخطة» are read from a rule whose own conditions are false

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | logic |
| Proof | failing test |
| Closed by | [F-36](../02-fix-plan.md#f-36) |
| Found as | `rules-03` |

**Where**

src/lib/confirmation-center/rules-engine/resolve.ts:526-535 — the first pass takes `doc.rules.filter((r) => r.enabled && plannedBy(first)(r) && fits(r, ctx))` and reads `SWITCH_RULE` / `SWITCH_PLAN`; `fits` (:471-478) checks lock, trigger, assignment, schedule/event and end — not the rule's conditions; the layers themselves are dropped for them at :545-548 (`const rest = rule.filters ? residual(rule.filters, facts) : true; if (rest === false) continue;`).

**What happens**

«إذا الجديد أكثر من 100: طفّي قاعدة المرتجعات» switches the returns rule off with 5 new orders waiting; «إذا هي خارج دوامها: شغّلي قاعدة الطوارئ» switches it on for a girl inside her shift; «بدّل الخطة» the same. The carrying rule is itself not a layer; only its switch is read.

**What should happen**

AGENTS.md «Which layers apply»: a rule is a layer when «its conditions about the agent, the queue and the time hold»; property 1: anything else is the identity.

**Steps to reproduce**

(API only today — no component authors these two actions; `effectOffers` keeps `reason === 'EFFECT'` and theirs is `SWITCHES_RULE` / `SWITCHES_PLAN`) `PUT /api/settings/confirmation-center/rules-engine` with `{"change":{"kind":"SAVE_RULE","rule":{…,"filters":{"op":"AND","items":[{"field":"queue.count.NEW","operator":"gt","value":100}]},"then":[{"action":"SWITCH_RULE","ruleId":"returns","on":false}]},"assignment":{"userIds":["<girl>"],"roleIds":[]}}}`; «افحص موظفة (بالمحرك)» for her with 5 new orders says the returns rule «اتطفّت بقاعدة ثانية».

**Proof**

test-proof (pure `resolve()`):
```
× «إذا الجديد أكثر من 100: طفّي قاعدة المرتجعات» — with 5 new orders the returns rule is still hers
  AssertionError: expected [ 'SWITCHED_OFF' ] to not include 'SWITCHED_OFF'
× an agent condition that is false: «إذا هي خارج دوامها: شغّلي قاعدة الطوارئ» does not switch it on for a girl inside her shift
  AssertionError: expected [ 'SWITCHED_ON', 'APPLIED' ] to not include 'SWITCHED_ON'
× «بدّل الخطة» from a rule whose condition is false does not switch the plan
  AssertionError: expected [ 'PLAN_SWITCHED', 'APPLIED' ] to not include 'PLAN_SWITCHED'
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

girls and supervisor (a rule is on or off for her for a reason that is not true) — today only for a document written through the API.

**Confidence** — high (pure function, run); no existing test pins the present reading.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-36](../02-fix-plan.md#f-36))

logical rule — a switch counts only from a rule that is a layer now · code — resolve.ts first pass: also require `!r.filters || residual(r.filters, facts) !== false` · tests — this file; `resolve.test.ts:437-452` (switches with no condition) and the seeded property test protect the rest · risk — none reachable from the screens · migration no · money/stock/customer-data no.

---

<a id="a-040"></a>
## A-040 — typing below the engine draft is lost on «بسيط ⇄ محترف», on closing the drawer, on a turned phone, on leaving

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-15](../02-fix-plan.md#f-15) |
| Found as | `rules-06` |

**Where**

src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx:135-158 (`proOn ? (<>…<StoreSettingsDrawer>…</>) : (<>{builderCard …}{phone ? <PhoneRegions …/> : (<>…</>)}</>)` — the simple body is unmounted in «محترف» and back; the `phone ?` branches remount when `useIsPhone` flips at 768px) · shell/StoreSettingsDrawer.tsx:24 (`{open && (` — closed = unmounted) · what is lost is component state: src/components/confirmation/rules/useCenter.ts:32 (`const [draft, setDraft] = useState<Draft | null>(null);`), simple/builder/RuleBuilderCard.tsx:48 (`useReducer(reduceBuilder, id, emptyForm)`), simple/duplicates/DuplicatesCard.tsx:32-36 · RuleBuilderCard.tsx:69-76 (`useEffect(…, [selectedRuleId])` loads the picked library rule over a half-built form with no `touched` check — code-proof) · no leave guard: a search of src for `beforeunload|useBlocker|routeChangeStart` finds nothing (code-proof by absence).

**What happens**

the engine draft itself survives the mode switch (it lives above the shell). What was typed and not yet pressed into it does not: the rule in «بناء القاعدة» before «احفظ القاعدة», the numbers of «قواعد المتجر» before the centre's own save, the duplicates form. One press of «محترف», closing «إعدادات المتجر العامة», or turning the phone empties them with no word. Refresh, back, «الصفحة القديمة» or a store change in the same tab discard the dirty engine draft too. PH1's promise («still mounted, so nothing typed is lost») holds between the phone's tabs only.

**What should happen**

what she typed is there until she presses «تراجع» / «قاعدة جديدة» or confirms leaving.

**Steps to reproduce**

(a) «بسيط»: type «اسم القاعدة» and a number under «قواعد المتجر» → «الأرقام الأساسية»; press «محترف», then «بسيط»: both empty. (b) «محترف»: «إعدادات المتجر العامة», change a number, close, open: the stored number, the centre's save bar gone. (c) phone 390px: type in «قواعد المكرر», turn the phone: empty.

**Proof**

test-proof (real `RulesEditorShell`, `PhoneRegions`, `StoreSettingsDrawer`; the centre is a stateful stand-in, as `useCenter` keeps its draft in `useState`):
```
× «بسيط ⇄ محترف» and back: the rule being built and the store settings she typed are still there
  AssertionError: expected { builder: '', center: '' } to deeply equal { builder: 'عروض المسا', center: '40' }
× «إعدادات المتجر العامة» closed and opened again: what she typed in it is still there
  AssertionError: expected '' to be '40' // Object.is equality
× a phone turned on its side (portrait → landscape): the open forms keep what she typed
  AssertionError: expected { duplicates: '', center: '' } to deeply equal { …(2) }
Tests  3 failed (3)
```

**Who is hurt**

supervisor/owner (re-typing; or believing a centre number was saved because its bar disappeared).

**Confidence** — high for the three run cases; the library-selection and no-leave-guard items are code-proofs.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-15](../02-fix-plan.md#f-15))

logical rule — a region holding unsaved typing is hidden, not unmounted; leaving with a dirty draft asks first · code — `RulesEditorShell`: keep both bodies mounted and toggle `hidden` (as `PhoneRegions` does between tabs), one tree for phone and desk; `StoreSettingsDrawer`: mount on first open, then `hidden`; `RuleBuilderCard`: ask before `LOAD` when `touched`; a `beforeunload` listener while the engine draft or the centre draft is dirty · tests — this file; the two PH1 tests protect the phone layout · risk — the drawer «asks no door while closed»: mounting on first open keeps that · migration no · money/stock/customer-data no.

---

<a id="a-041"></a>
## A-041 — a night window on a named day («الخميس 22:00 → 02:00») runs on the wrong small hours

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Rules engine and its editor |
| Class | logic |
| Proof | failing test |
| Closed by | [F-36](../02-fix-plan.md#f-36) |
| Found as | `rules-08` |

**Where**

src/lib/confirmation-center/rules-engine/resolve.ts:168-172 (`return f <= t ? minute >= f && minute < t : minute >= f || minute < t;`) and :185-188 (`return dayFits(s.weekdays, m.weekday) && timeFits(m.minute, s.window);` · RANGE: `m.date >= s.from && m.date <= s.to && …`) · the builder's two time inputs are not compared (simple/builder/RuleBuilderCard.tsx:151,156) and model.ts:446-449 `readWindow` accepts `from` after `to`.

**What happens**

the window crosses midnight, but the day is asked of the calendar day of the moment. «الخميس من 22:00 لـ02:00» is on Thursday 22:00-24:00 and Thursday 00:00-02:00 (the tail of Wednesday's night), and off Friday 00:00-02:00 (its own night). A one-night range is on in the small hours BEFORE the night it names. The existing test (resolve.test.ts:273-278) pins only the no-weekday case.

**What should happen**

a window that starts on a named day belongs to that day until it ends. Shifts through midnight are supported (agent-context.ts:25-28), so night rules are a real case.

**Steps to reproduce**

1. «بناء القاعدة» → «أيام معيّنة» → «الخميس» → «من ساعة» 22:00, «لـ ساعة» 02:00 → save, assign a night girl. 2. «افحص موظفة (بالمحرك)» on Friday 01:00: the rule is not hers; on Thursday 01:00 it is.

**Proof**

test-proof (pure `scheduleFits`, Asia/Amman):
```
× «الخميس من 22:00 لـ02:00» is still on at 01:00 after that midnight (Friday on the calendar)   AssertionError: expected false to be true
× …and is not on at 01:00 on Thursday morning, which is Wednesday's night                       AssertionError: expected true to be false
× a range «من 10/12 لـ10/12 من 22:00 لـ02:00» covers the night of the 10th, not the small hours before it
  AssertionError: expected { before: true, after: false } to deeply equal { before: false, after: true }
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

night-shift girls and their supervisor (a «Thursday night» rule is missing for the last two hours of that night and present on the wrong morning).

**Confidence** — medium — the behaviour is certain (run); that the owner means «the night that starts on the day» is the natural reading but is his to confirm (the engine is consistent with itself: `isWorking`, segments.ts:67-68, asks her rest days of the calendar day too). His word would raise it.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-36](../02-fix-plan.md#f-36))

logical rule — for a window with `from > to`, the minutes before `to` belong to the previous calendar day · code — `scheduleFits`: in that case test the weekday and the date range against the day before; the same shift in `conflicts.ts` (:139 spans) and `segments.ts` so the camera and «جدول اليوم» agree · tests — this file; resolve.test.ts:273 keeps passing · risk — rules saved today with weekdays and a night window change the two hours they cover; none of the ready rules has a window · migration no · money/stock/customer-data no.

---

<a id="a-042"></a>
## A-042 — outside the hours of the owner's list-policy rule the job runs the old 3 days / one shift

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Rules engine and its editor |
| Class | logic |
| Proof | failing test |
| Closed by | [F-36](../02-fix-plan.md#f-36) |
| Found as | `rules-09` |

**Where**

src/lib/confirmation-center/rules-engine/list-policy.ts:34-43 (the rule is dropped when `scheduleFits` is false and `fallback = { ...LIST_POLICY_DEFAULT, everyMinutes: null, ruleId: null }` is returned), :53-54 (`policy.everyMinutes === null ||` = every tick) · src/lib/jobs/definitions/winback-lists.ts:41 (`if (due) expired += await expireLists(db, scope, now, policy.expireDays);`) and :76 (`autoMoveIdleLists(…, policy.idleShifts)`).

**What happens**

an enabled rule «7 أيام / 3 شفتات» with a window (09:00-17:00) or named days is the policy inside its hours; outside them the job acts every 15 minutes with 3 days and one shift, so at 17:00 every untouched row older than 3 days leaves her list although the owner said 7. (Read, not run: with `everyMinutes: 1440` and a daytime window the one due tick is 00:00 UTC = 03:00 in the store, outside the window, so the owner's numbers would never be used.)

**What should happen**

outside its hours the job does not look, or looks with the owner's numbers — never with other numbers. (An OFF or locked rule falling back to the default is pinned by the breaker proof test and is not part of this.)

**Steps to reproduce**

(API only today — no screen writes this rule, see A-038) save a PERIODIC rule with `then: [{ action: 'LIST_POLICY', expireDays: 7, idleShifts: 3 }]`, `everyMinutes: 60`, `when.schedule.window { from: '09:00', to: '17:00' }`; at 20:00 the job expires rows of 4 days.

**Proof**

test-proof (pure `listPolicyOf` + `policyDue`; the rule passes `validateRule`):
```
× at 20:00 the job does not run the old 3 days / one shift in its place
  AssertionError: expected { acts: true, expireDays: 3, …(1) } to not deeply equal { acts: true, expireDays: 3, …(1) }
× the same for a rule of named days («الأحد … الخميس»): on Friday the old numbers are not run
  AssertionError: expected { acts: true, expireDays: 3 } to not deeply equal { acts: true, expireDays: 3 }
Tests  2 failed | 1 passed (3)
```

**Who is hurt**

girls (rows leave their lists early), owner (his number is not the number) — the day a screen can write the rule's hours.

**Confidence** — high for the functions (run); low reach today.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-36](../02-fix-plan.md#f-36))

logical rule — the numbers come from the enabled policy rule whatever the hour; its window only says when the job may act · code — `listPolicyOf` picks the rule by `holdsPolicy` alone and returns a «not now» flag that `policyDue` reads when `scheduleFits` is false · tests — this file; the breaker proof test's policy cases · risk — none for stores with the ready rule (no window) · migration no · money/stock/customer-data no.

