==================================================================

# rules — map

## Screen: /confirmation/rules «محرر القواعد»
- URL /confirmation/rules · page src/app/(system)/(shell)/confirmation/rules/page.tsx · `guardRoute('/confirmation/rules')` → `confirmation.rules_view` (src/lib/route-registry.ts:406) · `requireShellContext()` (a store is chosen).
- Which screen is drawn (page.tsx:17-19): `?classic=1`, or the store's switch «المحرر الجديد (تجريبي)» off (`rulesEditorOn`, fail-closed) → the classic screen `ConfirmationRulesScreen`; otherwise `RulesEditorLoader` → `EngineEditorMount` → `RulesEditorShell` (new editor).

### A. New editor — src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx
- Bar: toggle «وضع المحرر»: «بسيط» / «محترف» (localStorage `zaki.rulesEditor.mode`; no server call) · link «الصفحة القديمة» → /confirmation/rules?classic=1 · mode badge → GET /api/confirmation/distribution/mode.
- State of the whole editor: `useEngineEditor` → GET /api/settings/confirmation-center/rules-engine once (`rules_view`); every edit below goes into an undoable DRAFT in memory; debounced check → POST same path `{action:'check', change:{kind:'RESTORE', document}, when}` (`rules_edit`).
- Banner (pending change): «فيه تعديل معلّق بيسري …» + «إلغاء» → POST …/rules-engine `{action:'revert', when:'NOW'}` (`rules_edit`); refused while the draft is dirty.
- Save bar, region «حفظ المحرك» (drawn when the draft is dirty or has an error, and she can edit):
  - choice «إيمتى بتسري»: «من بداية الدوام الجاي» | «هلق»
  - «احفظ» → GET …/rules-engine (compare `savedAt`) then PUT …/rules-engine `{change:{kind:'RESTORE', document}, when}` (`rules_edit`)
  - «تراجع عن التعديل» → drops the draft (no call)
- Simple mode, card «بناء القاعدة» (simple/builder/RuleBuilderCard.tsx) — writes the draft only:
  - «ابدأ من قالب جاهز» (template chips)
  - «اسم القاعدة» (text, max 80; empty refused by the engine's validator)
  - «شو بتسحب» (basket chips; at least one)
  - «متى»: chips «مرة وحدة» · «كل يوم» · «أيام معيّنة» · «من تاريخ لتاريخ» · «بكرا» · «الأسبوع الجاي»; dates «تاريخ القاعدة», «من تاريخ», «لتاريخ» (end before start refused: «بداية الفترة بعد نهايتها»); times «من ساعة» / «لـ ساعة» (`type="time"`, not compared: `from` after `to` = through midnight; a half-filled pair refused)
  - «الأيام» (weekday chips)
  - «عابرة؟»: «عابرة» with an end — «تاريخ النهاية» · «المدة» + «الوحدة» (1..525600 minutes) · «عدد الطلبات» (1..1,000,000) · «لحد ما يفضى طابور»
  - «بس الطلبات اللي» (conditions) · «الترتيب» (ordering pieces) · source pills
  - «حصة»: number (`min={1}` in the input; the door accepts 0..10000) or chip «بلا حد»; period «بالساعة» / «باليوم» / «بإيدها مرة وحدة»
  - «وكمان» (effects read from the registry: CYCLE · FEED · TWINS · POSTPONE · NOTIFY)
  - buttons «احفظ القاعدة» (SAVE_RULE into the draft; says «انضافت القاعدة للمسودة — احفظي التعديلات من الشريط تحت.») · «قاعدة جديدة»
- Region «المكتبة» (simple/library) — data GET /api/confirmation/rules-editor/library and …/options (`rules_view`, the editor switch on; names only with `users.view`); writes the draft only:
  - rule card: «غيّر اسم» · «انسخ» · «استعمليها من جديد» · switch «طفّي/شغّل» · picking a card opens it in «بناء القاعدة»
  - drag a person or a role chip onto a rule = assignment; empty rule says «ما حدا مربوط فيها — اسحب موظفة أو دور لهون»
- Region «قواعد المتجر» = the classic centre whole (section B below: `RuleSummaryBox`, `AgentFlowCard`, `RulesCenter`); in «محترف» the same cards sit in the drawer «إعدادات المتجر العامة» (unmounted while closed).
- Region «ابدأ بسرعة» (simple/start):
  - «حمّل القواعد الافتراضية» → sentence «بينكتبوا N قاعدة جاهزة كنسخة جديدة… ما بيشغّلوا المحرك وما بيغيّروا شي بالسحب.» → «أكّد التحميل» / «لا» → POST …/rules-engine/defaults (`rules_edit`), then the editor reloads. Offer read by GET …/rules-engine/defaults (`rules_view`); badge «افتراضي».
  - «اقترح عليّ» → POST …/rules-engine/ai-suggest (`rules_edit` + the assistant right `ai.assist`; three a minute) → each suggestion: «ليش:», «حطّها بالمسودة» (draft only).
- Region «قواعد المكرر» (simple/duplicates) — draft only:
  - «مدة البحث عن التوأم» (hours 1..168, empty = the store's day) + «احفظ المدة»
  - list of the store's duplicates rules as sentences: switch «شغّالة», «عدّل»
  - form «قاعدة مكرر»: «اسم القاعدة» (required) · chips «لو (اختاري اللي بينطبق — اللي ما اخترتيه ما بيهم)» (optional) · «القرار» (verdict list, or «بلا قرار (تنبيه بس)») · «نبّه مشرفي التأكيد بهالنص» · «احفظ القاعدة» · «قاعدة جديدة» (a rule needs a verdict or an alert)
- Region «الملخّص» (aria «الملخّص والجدول والفحص»; simple/views):
  - «جدول اليوم (بالمحرك)» → GET …/rules-engine/day-table[?day=&pending=1]; live preview of the draft → POST …/rules-engine/day-table `{draft}` (writes nothing) (`rules_view`)
  - «افحص موظفة (بالمحرك)»: select «الموظفة» + «افحص» → GET …/rules-engine/check?agentId= (`rules_view`)
  - «القاعدة بالمختصر (بالمحرك)» (sentences, no control)
- Region «جرّب على أمس»: «جرّب» / «جرّب كمان مرة» → POST …/rules-engine/dry-run `{day:'YESTERDAY', draft?}` (`rules_view`; writes nothing).
- Region «الأداء»: select «القاعدة» → GET …/rules-engine/performance (`rules_view`).
- Region «التحليل» (drawn only with the engine and editor switches on):
  - «خريطة الحرارة» → GET …/rules-engine/analysis/heatmap
  - «قارن» → GET …/rules-engine/analysis/compare?kind=&a=&b=
  - «تجربة»: «اسم التجربة», «الأولى», «الثانية», «عدد الأيام», «أول يوم», «ابدأ تجربة» → POST …/rules-engine/experiments `{action:'start', nameAr, ruleAId, ruleBId, startDate, days}` (`rules_edit`); running row: «الغي التجربة» → POST `{action:'cancel', id}`; list → GET …/rules-engine/experiments (`rules_view`)
- Region «النسخ السابقة»: per version «رجّع هالنسخة» → POST …/rules-engine `{action:'revert', version, when:'NOW'}`; «إلغاء التعديل المعلّق» → POST `{action:'revert', when:'NOW'}` (`rules_edit`); both refuse while the draft is dirty («في تعديل ما انحفظ — احفظه أو تراجع عنه أول.»).
- Pro mode «محترف» (pro/**) — data GET /api/settings/confirmation-center/rules-engine/world (`rules_view`); every edit goes into the same draft and the same save bar:
  - tools: «اختيار» V · «سحب/تحريك» M · «رسم» R · «قصّ الوقت» C · «نسخ ختم» S · «يد» H · «تكبير» Z
  - draw popover «قاعدة جديدة»: «شو بتسحب؟», «الاسم (اختياري)», «مرة وحدة (هاليوم بس)», «ارسمي القاعدة», «إلغاء»
  - selection bar: «انسخ لكل الأيام» · «طفّيها» · «كرّرها» · «انقلها ليوم…» · «شيلي التعيين» · «افتح الخصائص»
  - dock panels: «الخصائص» · «الطبقات» · «التعارضات» · «السجل» · «الخريطة المصغّرة» · «الخريطة الحرارية» · «المكتبة»
  - «الخصائص»: sections «الاسم» («اسم القاعدة»), «شو بتسحب», «الأوقات والأيام», «فترة السريان», «القاعدة العابرة» (end kinds; «آخر يوم», «المدة», «عدد الطلبات»), «بس الطلبات اللي», «الترتيب», «حصة», «المعيّنين»; a locked rule shows «القاعدة مقفولة — فكّي القفل من «الطبقات» لتعدّليها.»; the one-off's three buttons (extend · end now · keep) → PUT …/rules-engine `{change:{kind:'EXTEND_ONEOFF'|'END_ONEOFF'|'KEEP_ONEOFF', ruleId,…}}` (`rules_edit`), disabled while the draft is dirty
  - «الطبقات»: eye «طفّي/شغّلي» · blend select · lock «اقفلي/فكّي قفل» · «احذفي الخطة»
  - workspace menu «مساحة عمل»: «حفظ كمساحة جديدة», built-ins «افتراضي» · «تخطيط الأسبوع» · «مراجعة التعارضات» (browser storage)
- Phone (`useIsPhone`, under 768px; a browser without `matchMedia` is the desk): with no stored choice the editor opens «بسيط»; the simple body is the builder card, then ONE tab row «أقسام المحرر» with one region open at a time — «قواعد المتجر» · «المكتبة» · «ابدأ بسرعة» · «قواعد المكرر» · «الملخّص» · «جرّب على أمس» · «الأداء» · «التحليل» · «النسخ السابقة» (a closed one is `hidden`, still mounted; the first open is «المكتبة», else «قواعد المتجر»); in «محترف» the canvas is replaced by a list («حوّل لـ…»), the dock's tabs are one row that scrolls, and the same tab row holds the remaining regions. Desk: library beside the store cards in two columns, regions stacked.

### B. Classic screen — src/components/screens/ConfirmationRulesScreen.tsx (also hosted whole inside A)
- `RuleSummaryBox` (server-built sentences; no control).
- `AgentFlowCard`: the switch of the girls' new flow → GET / PUT /api/settings/confirmation-center/agent-flow `{flow}` (PUT: `confirmation.mode_switch`).
- `RulesCenter` (src/components/confirmation/rules/RulesCenter.tsx; state `useCenter`): GET /api/settings/confirmation-center (`rules_view`); live check POST `{action:'check', settings, when, seats?}`; editors' names GET /api/settings/confirmation-rule/editors. Line «شغّال هلّق: …». Two columns from `lg`, one below.
  - column «البنات وقواعدهن»:
    - «الأدوار وقواعد كل دور» (seats and their order; centre draft)
    - «قواعد خاصة، وأدوار المتجر والمناوبات» → GET / POST /api/confirmation/rules, PATCH /api/confirmation/rules/{id}, POST /api/confirmation/rules/preview; job roles GET / POST /api/confirmation/job-roles, PATCH /api/confirmation/job-roles/{id}
    - «مين مربوطة بالقواعد، و«افحص موظفة»» → GET /api/confirmation/rules/people, GET /api/confirmation/rules/fired[?day=], GET /api/confirmation/rules/check?userId=
  - column «القواعد العامة»:
    - «ترتيب السحب» · «خطة «لا رد»» · «الساعات الإجبارية وجدول اليوم» · «المؤجلة» (centre draft)
    - «الاسترجاع»: `WinbackBucketControls` — checkbox «الاسترجاع: شغّال/موقّف» → PUT /api/settings/confirmation-center/rules-engine/switch `{winbackPull}`; checkbox «ميزة «الاسترجاع بنفس الكرت»: شغّالة/موقّفة» → `{winbackDesk}`; group «الإيقاف التلقائي»: checkbox «وقّف الاسترجاع لما الجديد المستني فوق العدد», number «العدد (1 لـ 500)», «احفظ العدد» → `{winbackPause}` (all: `confirmation.mode_switch`; read GET same path); then the win-back rules section (centre draft; GET /api/confirmation/winback/offers)
    - «الأرقام الأساسية» · «أولوية الطابور» · «أدوات ومفاتيح» (cards of other areas with their own doors under /api/settings/*; the last one is `RulesEditorSwitchCard`; link ««المتابعة» — قاعدة استرجاع الملغى الحالية و«وزّع على الموظفات»» → /confirmation/follow-up)
    - «نسخ إعدادات المتجر» (cancel the pending change / bring a version back → POST /api/settings/confirmation-center)
    - «صلاحيات متناقضة» (notices; link «افتح «الصلاحيات»» → /admin/permissions)
  - `SaveBar` (when she can edit): when-choice, save → PUT /api/settings/confirmation-center `{settings, when, seats?}` (`rules_edit`; a mode change inside it also needs `mode_switch`), discard.

## Small screens of the area
- `RulesEditorSwitchCard` (src/components/settings/RulesEditorSwitchCard.tsx, inside «أدوات ومفاتيح»): title «المحرر الجديد (تجريبي)», checkbox «مفعّل» → GET / PUT /api/settings/confirmation-center/rules-engine/switch `{editor}`; disabled without `confirmation.mode_switch`.
- `WholesaleSwitch` (src/components/orders/WholesaleSwitch.tsx, on the customer's card of the order screens; drawn only for `confirmation.rules_edit`): switch «زبون جملة», hint «قاعدة المكرر ما بتقرر عن طلباته», confirm dialog «زبون جملة» with «علّمه جملة» → GET / PUT /api/customers/{id}/duplicates-exempt `{exempt}`.

## API routes
All paths under src/app/api. `rules_view` = `confirmation.rules_view`; `rules_edit` = `rules_view` + `confirmation.rules_edit`; `mode_switch` = `rules_view` + `confirmation.mode_switch`. «read door» = `openReadDoor` (rules-engine/read-door.ts: `rules_view`, rate limit, a store, a readable document). «editor door» = `openEditorDoor` (confirmation/rules-editor/door.ts: the same plus the editor switch on, else 404).

| METHOD path | route file | permission | writes | UI caller |
|---|---|---|---|---|
| GET /api/settings/confirmation-center | settings/confirmation-center/route.ts | rules_view | — | rules/useCenter.ts |
| PUT /api/settings/confirmation-center | same | rules_edit (+ mode_switch for a mode change, else 403 MODE_SWITCH_FORBIDDEN) | the centre document (version or pending), seats; audit CONFIRMATION_CENTER_CHANGED, CONFIRMATION_SEATS_CHANGED | useCenter.ts (SaveBar) |
| POST /api/settings/confirmation-center | same | rules_edit | `check`: nothing; revert / cancel pending: the centre document; audit CONFIRMATION_CENTER_REVERTED | useCenter.ts |
| GET /api/settings/confirmation-center/seats | …/seats/route.ts | rules_view | — | no UI caller |
| PUT /api/settings/confirmation-center/seats | same | rules_edit | seats; audit CONFIRMATION_SEATS_CHANGED | no UI caller |
| GET /api/settings/confirmation-center/agent-flow | …/agent-flow/route.ts | rules_view | — | rules/AgentFlowCard.tsx |
| PUT /api/settings/confirmation-center/agent-flow | same | mode_switch | the flow switch; audit CONFIRMATION_AGENT_FLOW_SWITCHED | AgentFlowCard.tsx |
| GET /api/confirmation/distribution/mode | confirmation/distribution/mode/route.ts | rules_view, or `confirmation.supervise` + `team.monitor` | — | distribution/mode/* (badge) |
| PUT /api/confirmation/distribution/mode | same | mode_switch (AI mode: full access) | the centre document's mode; audit CONFIRMATION_MODE_SWITCHED | distribution/mode/ModeBar.tsx |
| GET /api/settings/confirmation-center/rules-engine | …/rules-engine/route.ts | rules_view | — | rules-editor/simple/state/door.ts |
| PUT /api/settings/confirmation-center/rules-engine | same | rules_edit | the engine document: a new version or a pending one (`END_ONEOFF` in place); audit RULES_ENGINE_CHANGED | door.ts (`saveEngine`, `pressOneOff`) |
| POST /api/settings/confirmation-center/rules-engine | same | rules_edit | `check`: nothing; `revert`: the engine document; audit RULES_ENGINE_CHANGED | door.ts (`checkEngine`, `revertEngine`) |
| GET /api/settings/confirmation-center/rules-engine/switch | …/rules-engine/switch/route.ts | rules_view | — | WinbackBucketControls.tsx, RulesEditorSwitchCard.tsx |
| PUT /api/settings/confirmation-center/rules-engine/switch | same | mode_switch | one of `enabled` · `editor` · `winbackPull` · `winbackRules` · `winbackPool` · `winbackRelease` (engine document, in place, every version) · `winbackDesk` · `winbackPause` (desk settings); audit RULES_ENGINE_SWITCHED, RULES_EDITOR_SWITCHED, WINBACK_RULES_SWITCHED, WINBACK_POOL_SWITCHED, WINBACK_RELEASE_CHANGED | same two; the engine, rules, pool and release switches: caller not located in my area |
| GET /api/settings/confirmation-center/rules-engine/check?agentId= | …/rules-engine/check/route.ts | read door | — | simple/views/client.ts |
| GET /api/settings/confirmation-center/rules-engine/day-table | …/rules-engine/day-table/route.ts | read door | — | simple/views/client.ts |
| POST /api/settings/confirmation-center/rules-engine/day-table | same | read door | nothing (`{draft}` preview) | simple/views/client.ts |
| POST /api/settings/confirmation-center/rules-engine/dry-run | …/rules-engine/dry-run/route.ts | read door (fewer per minute) | nothing | simple/dryrun/client.ts |
| GET /api/settings/confirmation-center/rules-engine/defaults | …/rules-engine/defaults/route.ts | rules_view | — | simple/start/client.ts |
| POST /api/settings/confirmation-center/rules-engine/defaults | same | rules_edit | the ready rules as ONE version, only for a store that wrote nothing; audit RULES_ENGINE_CHANGED | simple/start/client.ts |
| POST /api/settings/confirmation-center/rules-engine/ai-suggest | …/rules-engine/ai-suggest/route.ts | rules_edit + assistant `rules` (`ai.assist`); three a minute | nothing (asks the model with aggregates) | simple/start/client.ts |
| GET /api/settings/confirmation-center/rules-engine/world | …/rules-engine/world/route.ts | read door | — | pro/mount/client.ts |
| GET /api/settings/confirmation-center/rules-engine/experiments | …/rules-engine/experiments/route.ts | read door | — | simple/analysis/client.ts |
| POST /api/settings/confirmation-center/rules-engine/experiments | same | rules_edit | `start`: record + dated copies of two rules as a new version; `cancel`: copies off, record CANCELLED; audit RULES_ENGINE_EXPERIMENT_STARTED / _CANCELLED | simple/analysis/client.ts |
| GET /api/settings/confirmation-center/rules-engine/performance | …/rules-engine/performance/route.ts | read door | — | simple/performance/client.ts |
| GET /api/settings/confirmation-center/rules-engine/analysis/heatmap | …/analysis/heatmap/route.ts | read door | — | simple/analysis/client.ts |
| GET /api/settings/confirmation-center/rules-engine/analysis/compare | …/analysis/compare/route.ts | read door | — | simple/analysis/client.ts |
| GET /api/confirmation/rules-editor/library | confirmation/rules-editor/library/route.ts | editor door (names with `users.view`) | — | rules-editor/data/client.ts |
| GET /api/confirmation/rules-editor/options | confirmation/rules-editor/options/route.ts | editor door | — | rules-editor/data/client.ts |
| GET /api/confirmation/rules | confirmation/rules/route.ts | rules_view (names with `users.view`) | — | confirmation/OwnRulesCard.tsx |
| POST /api/confirmation/rules | same | rules_edit + `users.view` | a special rule row; audit | OwnRulesCard.tsx |
| PATCH /api/confirmation/rules/{id} | confirmation/rules/[id]/route.ts | rules_edit (+ `users.view` for some actions) | the rule row; audit | OwnRulesCard.tsx |
| GET /api/confirmation/rules/check?userId= | confirmation/rules/check/route.ts | rules_view + `users.view` | — | confirmation/DeskPersonCheck.tsx |
| GET /api/confirmation/rules/fired | confirmation/rules/fired/route.ts | rules_view + `team.monitor` | — | confirmation/DeskPeopleTable.tsx |
| GET /api/confirmation/rules/people | confirmation/rules/people/route.ts | rules_view + `users.view` | — | DeskPeopleTable.tsx |
| POST /api/confirmation/rules/preview | confirmation/rules/preview/route.ts | rules_view + `users.view` | nothing | OwnRulesCard.tsx |
| GET /api/confirmation/job-roles | confirmation/job-roles/route.ts | rules_view + `users.view` | — | confirmation/JobRolesSection.tsx |
| POST /api/confirmation/job-roles | same | rules_edit + `users.view` | a job role; audit CONFIRMATION_JOB_ROLE_CREATED | JobRolesSection.tsx |
| PATCH /api/confirmation/job-roles/{id} | confirmation/job-roles/[id]/route.ts | rules_edit + `users.view` | the role, its members and shifts; audit _STARTED / _STOPPED / _CHANGED | JobRolesSection.tsx |
| GET /api/customers/{id}/duplicates-exempt | customers/[id]/duplicates-exempt/route.ts | `confirmation.rules_edit`; customer scoped by company and store | — | orders/WholesaleSwitch.tsx |
| PUT /api/customers/{id}/duplicates-exempt | same | `confirmation.rules_edit` | `duplicatesExemptAt` / `duplicatesExemptById`; audit | WholesaleSwitch.tsx |

Hosted on the page, owned by other areas (not analysed here): /api/settings/confirmation-rule (+ /editors), call-proof, call-before-decision, game-numbers, queue-priority, queue-modes, intake-filter, winback-v2, leads-v2, wrong-number-sources, store-confirm, /api/confirmation/winback/offers.

