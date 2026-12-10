# confirmation — map of the area (as read on 2026-12-10)

Scope: the confirmation centre as the agents («البنات») and their supervisor use it. NOT the rules engine internals
(`src/lib/confirmation-center/rules-engine/**`) and NOT the rules editor (`src/components/confirmation/rules-editor/**`,
`/confirmation/rules`, `api/confirmation/rules-editor/**`).

Legend: `[P: key]` = permission asked by the route registry / the door. «…» = label as drawn. `v` = `expectedVersion`.
Parts marked **(partly read)** were mapped from their API calls and visible labels, not line by line.

---

## 1. Screens

### 1.1 `/confirmation/mine` — «شغلي»
- page: `src/app/(system)/(shell)/confirmation/mine/page.tsx` → `src/components/screens/ConfirmationMineScreen.tsx` (1897 lines)
- registry: `[P: confirmation.work | confirmation.pull]`; data door `GET /api/confirmation/mine` asks `confirmation.work`.
- two layouts of ONE desk: `layout="shughli"` («شغلي», `screens/confirmation/shughli/ShughliDesk.tsx`) and the classic «طلباتي».
- watcher mode: `?agent=<id>` for `team.monitor` + `orders.view` at company scope (`desk-watch.ts`); read-only, one button
  «أرجِع «لا يرد» للطابور» → `POST /api/confirmation/desks/{agentId}/return-no-answer` `[P: team.monitor + orders.view(ALL) + confirmation.reassign]`.
- refresh: `useLiveRefresh(load, {key})` — on mount, tab return, focus, online; NO timer. The queue numbers (`useQueue`) poll every 30 s.
- a failed press (`act()` catch) shows the door's sentence and does NOT re-read the desk.

**«شغلي» layout (top → bottom)**
| block | content | actions → door |
|---|---|---|
| head `MyHeader` | attendance words, work hours, «ساعة لا رد» / «ساعة الاسترجاع», mode | — (`GET /api/confirmation/shughli` `[P: confirmation.work]`) |
| `PullBar` (fixed bottom on a phone) | «اسحبي الطلب التالي» / «اسحبي التالي: …»; caps; «محجوز لك»; notices «ما عندك صلاحية السحب» / «المشرف بيوزّع» | `POST /api/confirmation/pull` `[P: confirmation.pull]`; in «البنات بيختاروا»: `AgentPick` → `GET …/distribution/manual/queue`, `POST …/distribution/manual/pick` `[P: confirmation.pull]` |
| search | «دوّري بطلباتك» (client-side over held rows) | — |
| active order `ActiveOrderCard` (ONE order; **rendered without a React key**) | badges, customer, goods, price; `RequiredBlock` (store's «لازم قبل التأكيد» chips «ناقص: …» + field editors); risk; `ContactButtons` («اتصال», واتساب); `CallTracker`; `OutcomeButtons`; «تعديل الطلب»; «مساعد التأكيد»; «تفاصيل وتعديل» (`CardDetails`) | see below |
| «كمان بإيدي» | other held orders, one row each («افتحيه») | client-side |
| FoldCards | «قوايمي» (→ `/confirmation/winback-list`), «المؤجلة» (`ConfirmationPostponedScreen` embedded), «أكّدتها اليوم» (`DoneList`, paged 25, `?day&q&page`), «أرقامي اليوم» (سحبت · أكّدت · لا رد · أجّلت · ألغيت · من سحبات اليوم أكّدت), «الطابور» (`PullPanel` parts) | `GET /api/confirmation/mine`, `GET /api/confirmation/shughli`, `GET /api/confirmation/queue` |
| `CallHelperCard` (Android phone) | «اربط هذا التلفون» / paired device, «افصل» | `POST /api/call-helper/pair-code`, `GET/DELETE /api/call-helper/device` |
| `CustomerOnTheLine` | «الزبون على الخط» search by number, «خذيه» | `POST /api/confirmation/callback-take/search`, `POST /api/confirmation/callback-take` `[P: pull + work + orders.view]` |
| nav «أدوات» | «إنشاء طلب» (`orders.create`), «المساعد الذكي» (`ai.assist`), «تقرير نهاية اليوم» (only with `team.monitor`) | `CreateOrderModal`, `AssistantDialog` → `POST /api/ai/confirmation`, link `/growth/performance?tab=eod` |

**Outcome buttons (`OutcomeButtons.tsx`) — every one is disabled by `busy` (the order's own press in flight) and by `outcome-locks.ts`**
| group | button | request(s) | body |
|---|---|---|---|
| «ردّ» | «تأكيد الطلب» | `POST /api/orders/{id}/confirmation` | `{action:'confirm', expectedVersion}` (+ `acknowledgeTwin` after `TwinConfirmedDialog`) |
| «ردّ» | «تأجيل» → inline `InlineSchedule` (group «موعد التأجيل»): chips «بكرة» / «بعد بكرة» / «بعد 3 أيام», date «تاريخ المعاودة» (`min` = today), select «الوقت المفضّل للعميل», «ملاحظة (اختياري)», «احفظ التأجيل» | same door | `{action:'schedule_follow_up', nextFollowUpAt:<date>T10:00 browser-local, followUpReason:'POSTPONED', preferredTime, note, expectedVersion}` — the panel closes BEFORE the answer |
| «ردّ» | «متابعة» → group «سبب المتابعة وموعدها», select «السبب», «احفظ المتابعة» | same door | as above with the picked reason |
| «ردّ» | «العميل رفض» → `InlineReject` (group «سبب الرفض»), reasons, «التفاصيل (إلزامية)» ≥5 chars for «سبب آخر», «ألغِ الطلب» | same door | `{action:'reject', rejectionReason, rejectionNote?, expectedVersion}` — panel closes before the answer |
| «ما ردّ» | «لا يرد» / «مشغول» / «مغلق» | `POST /api/orders/{id}/contact-attempts` | `{contactMethod:'PHONE', result}` — NO version |
| «غير هيك» | «رقم خاطئ» | `POST …/contact-attempts` (WRONG_NUMBER) then the reject panel opens | |
| «غير هيك» | «العميل أجاب» | `POST …/contact-attempts` (ANSWERED) THEN `POST …/confirmation {action:'contact_result', result:'ANSWERED', expectedVersion}` (two requests) | |

**Inline editing on the card**
| field | component | when it saves | request |
|---|---|---|---|
| «رقم تاني» · «ملاحظة للمندوب» | `InlineOrderEdit.tsx` (inside «تعديل الطلب»; the toggle is disabled with 0 logged attempts) | 600 ms after the last key, and on blur; unmount only clears the timer | `PATCH /api/orders/{id}` `{expectedVersion: order.version, customerAltPhone | customerNotes}` — «انحفظ — <الحقل>» / «ما انحفظ — جرّبي كمان مرة» |
| «المحافظة» | `fields/GovernorateField.tsx` (select) | on change | `PATCH … {expectedVersion, regionId}` |
| «المنطقة» | `fields/AreaField.tsx` (free text + suggestions after 2 chars from `GET /api/orders/{id}/fill-hints?kind=area&q=`) | on blur (whatever text is in the box), or on picking a suggestion | `PATCH … {expectedVersion, deliveryArea}` |
| «العنوان» | `fields/AddressField.tsx` (textarea; suggestion «من طلبه القديم المسلَّم (…): … — استعمليه» from `fill-hints?kind=address`) | 600 ms debounce + blur | `PATCH … {expectedVersion, customerAddress}` |
| pieces (size/colour) | `fields/PiecesField.tsx` | when all pieces of a line are chosen | `GET/PUT /api/orders/{id}/pieces` |
| `RegionGate` | select + «احفظ المحافظة» | explicit press | `PATCH … {expectedVersion, regionId}` |
| «تغيير العرض أو القطع — افتح الطلب كامل» | opens `OrderDetailModal` (orders area) | — | — |

**Dialogs**: `PostponeDialog`, `RejectDialog`, `ChangeRequestDialog` (`ActionDialogs.tsx`, classic layout), `TwinConfirmedDialog`,
`AssistantDialog`, `CallOutcomeSheet` («شو صار؟», phone: chips «+1 س» «+3 س» «اليوم 6 م» «بكرة 10 ص», 5-second undo outbox in `localStorage`),
`OrderDetailModal`, `CreateOrderModal` («إنشاء طلب»).

**Classic «طلباتي» layout**: `PullPanel` (compact), `CallHelperCard`, `CustomerOnTheLine`, tabs «اتصلي هلّق» / «بانتظار» / «أكّدتها» / «المؤجلة»,
rows `OrderCard.tsx` (same doors as above through `act()`), `DoneList.tsx`.

**Phone differences**: pull bar fixed at the bottom; after «اتصال» the «شو صار؟» sheet (`sheetOn = phone && canLogContact && !watched`) queues the
outcome in an outbox (sent after 5 s, kept 24 h); signed `zakicall://` intent link when a helper phone is paired.

### 1.2 `/confirmation/queue` — «الطلبات الجديدة»
- `ConfirmationQueueScreen.tsx` (66 lines) `[P: confirmation.supervise]`: `useQueue(true)` (`GET /api/confirmation/queue`, every 30 s) + `PullPanel` full card
  («اسحب الطلب التالي», baskets with «افتح», «مش جاهزة للسحب الآن»: «مؤجَّلة» · «رقم غلط»). Rows of the pool: `GET /api/confirmation/queue/orders` `[P: confirmation.supervise]`.

### 1.3 `/confirmation/distribution` — «التوزيع»
- `ConfirmationDistributionScreen.tsx` `[P: confirmation.supervise]` (doors add `team.monitor` / `confirmation.reassign`).
- `ModeBar` / `ModeIndicatorGate` (`GET/PUT /api/confirmation/distribution/mode` — PUT `[P: confirmation.mode_switch]`); `AiDistributionPanel` in AI mode
  (`GET/POST /api/confirmation/ai-distribution`, `POST …/apply` `[P: supervise + reassign]`); `SupervisorAssign` in MANUAL·SUPERVISOR_ASSIGNS
  («الموظفات بالدوام», «الطابور (n)», «حدّد الكل», «أعطي المحدّد لـ», «وزّع الطابور بالتساوي») → `GET …/distribution/manual` `[P: reassign|team.monitor]`, `POST …/distribution/manual/assign` `[P: confirmation.reassign]`.
- tabs: «المراحل» · «مؤجلة» · «ملغاة سابقاً» (the last two embed `ConfirmationFollowUpScreen`).
- «المراحل», view toggle «قائمة» / «لوحة»:
  - list `DistributionOrdersList.tsx` → `GET /api/confirmation/distribution/orders` `[P: confirmation.supervise + orders.view]`: seven counters
    («جديد» · «لا رد» · «مؤجل حان» · «مؤجل لاحقاً» · «استرجاع» · «مرتجع» · «بإيد البنات»), status chips («الكل» «جديد» «لا رد» «مؤجل» «استرجاع» «رقم غلط» «مؤكد» «ملغي نهائي»),
    smart filters («بدها تدخّل» «إجباري هالساعة» «آخر محاولة» «بإيد البنات» «بالطابور» «تعديل يدوي»), `/api/orders` filters, paging 25 (max 100). No phone/address in rows.
    Loaded on mount / filter change only (no live refresh); remounted (`key={round}`) after any move.
  - `AgentsStrip` → `GET /api/confirmation/distribution/agents` `[P: supervise + (team.monitor|reassign)]`, every 60 s («بإيدها» · «أكّدت» · «نسبة التأكيد»).
  - `QueueHealthLink` / `QueueHealthBoard` → `GET /api/confirmation/health` `[P: confirmation.supervise]`, every 120 s.
  - row expanded: `OrderJourney.tsx` → `GET …/distribution/journey?orderId=` `[P: supervise + team.monitor]`; «سجّل النتيجة» (link `/orders?highlight=`),
    «رجّعه للطابور» (ask «رجّع الطلب للطابور») → `DELETE /api/orders/{id}/claim?reason=`; «حوّل لـ» + «حوّل» → `POST /api/orders/{id}/transfer`.
  - board `DistributionBoard.tsx` → `GET /api/confirmation/distribution/move` (columns: queue + agents on duty) `[P: supervise + team.monitor]`;
    drag / chips «حوّل الطلب لـ» … «للطابور» → `POST /api/confirmation/distribution/move {orderId, toUserId|null, reason?}` `[P: confirmation.reassign]`
    (in-process: `transfer` door, or the `claim` DELETE for «للطابور»). No live refresh.

### 1.4 `/confirmation/follow-up` — «المتابعة»
- `ConfirmationFollowUpScreen.tsx` `[P: confirmation.supervise]`: `LeadsLane` (`GET/POST /api/confirmation/leads`) or the line «ليدز الصفحات صارت بـ…»; tabs «مؤجلة» · «ملغاة سابقاً».
- «مؤجلة» = `ConfirmationPostponedScreen.tsx` **(partly read)**: `GET /api/confirmation/postponed` `[P: confirmation.work | confirmation.supervise]` (agent sees her own; paged — `the-postponed-list-is-paged`),
  search «بحث برقم الطلب أو المرجع أو اسم العميل أو هاتفه…», column «إلى الطابور» (title «أعِدْه إلى الطابور ليسحبه أوّل من يفرغ») → `POST /api/confirmation/postponed {orderId}`
  (own order, or `confirmation.reassign`; only POSTPONED / FOLLOW_UP_REQUIRED, only when due within 2 days; keeps the status, writes a note).
- «ملغاة سابقاً»: `WinbackDaily.tsx` («اتصالات اليوم») → `GET/POST /api/confirmation/winback/daily`; `WinbackBulkCard.tsx` («وزّع على الموظفات»: «المنتج» «سبب الإلغاء» «المدة» «وزّع على», «الخطة», «النتيجة», «أسعار الاسترجاع»: «قطعة وحدة» «3 قطع»)
  → `POST /api/confirmation/winback {action: bulk-preview|bulk-run|rehand-preview|rehand-run}` `[P: confirmation.winback + orders.assign]`, `GET …/winback/bulk`, `GET/PUT …/winback/prices`;
  `WinbackScreen.tsx` **(partly read)** → `GET /api/confirmation/winback` `[P: confirmation.supervise]` (views ready/cooling/skipped, filters, paging 25, names + phones),
  «اعرضه» → `POST /api/confirmation/winback {orderId, discount, note?}` `[P: confirmation.winback]`; «القاعدة» → `WinbackRuleDialog` → `PUT …/winback/rule` `[P: offers.rules]`.

### 1.5 `/confirmation/winback-list` — «قايمة الاسترجاع»
- `WinbackListScreen.tsx` **(partly read)** `[P: confirmation.work]`: `GET /api/confirmation/winback/list`; rows with «اتصال», «واتساب», outcome presses through
  `POST /api/orders/{id}/contact-attempts` and `POST /api/orders/{id}/confirmation` (with `v`), «إلغاء نهائي» → `POST …/winback/list/{id}/never`;
  `WinbackOrderCard.tsx` → `GET/POST /api/confirmation/winback/card/{id}` («العروض المسموحة», «تاريخ وساعة الموعد», «ما ردّ», «سجّلي المحاولة»); `PATCH …/winback/list/{id}`.

### 1.6 `/growth/performance` — «لوحة الأداء»
- `PerformanceScreen.tsx` **(partly read)** `[P: reports.view]`; tabs: «المنتجات والفريق والقنوات» · «سكور الموظفين» · «لا رد والطلبات المحجوزة» · «تقرير نهاية اليوم» (the three: `team.monitor`) · «تحليلات صفحات الهبوط».
- doors: `GET /api/analytics/performance`, `GET /api/orders/shipping/performance`, `GET /api/performance/team`, `GET /api/performance/card`, `GET /api/performance/scorecard?grain=`,
  `GET /api/performance/commission-preview` `[P: payroll.view]`, `GET /api/orders/confirmation/no-answer?…`, `GET/POST /api/confirmation/eod-report`, `GET /api/orders/confirmation/team/{id}`.
- `useLiveRefresh(loadData, {key: dateQuery})`.

### 1.7 Attendance
- `attendance/ShiftChip.tsx` (shell): «بداية الدوام» / «انتهى دوامك اليوم», «يُحتسب من ساعة الخادم» → `GET/POST /api/attendance/mark` (any signed-in user; her own mark; per company, not per store).

---

## 2. API routes of the area

| METHOD path | route file (`src/app/api/…`) | auth / permission checked | writes | UI caller |
|---|---|---|---|---|
| GET `/confirmation/mine` | `confirmation/mine/route.ts` | `requireContext` + `confirmation.work`; `?agent=` needs `mayWatchDesks` + `watchedAgent` | nothing (best-effort `noteCustomersHandedOut`) | `ConfirmationMineScreen` |
| GET `/confirmation/shughli` | `confirmation/shughli/route.ts` | `confirmation.work` | nothing | `useMyDay` |
| GET `/confirmation/queue` | `confirmation/queue/route.ts` | `confirmation.pull` or `confirmation.supervise` | nothing (`the-queue-read-writes-nothing`) | `PullPanel.useQueue` (30 s) |
| GET `/confirmation/queue/orders` | `confirmation/queue/orders/route.ts` | `confirmation.supervise` | nothing | queue screen |
| POST `/confirmation/pull` | `confirmation/pull/route.ts` | `confirmation.pull` | conditional claim (`claimedById: null` → her), version+1, claim history, twins hold; best-effort intake sweep / returning-customer holds | `PullPanel`, `PullBar` |
| POST `/confirmation/callback-take`, `/search` | `confirmation/callback-take/**` | `confirmation.pull` + `confirmation.work` + `orders.view` | conditional claim (hand limit, cap) | `CustomerOnTheLine` |
| GET `/confirmation/desks` | `confirmation/desks/route.ts` | `mayWatchDesks` (`team.monitor` + company-wide `orders.view`) | nothing | watcher picker |
| POST `/confirmation/desks/[agentId]/return-no-answer` | `…/return-no-answer/route.ts` | `mayWatchDesks` + `confirmation.reassign` + `watchedAgent` | releases her «لا يرد» pile | watched desk |
| GET/POST `/confirmation/postponed` | `confirmation/postponed/route.ts` | `confirmation.work` or `confirmation.supervise`; a colleague's order needs `confirmation.reassign` | POST: holder cleared, status kept, version+1, note, audit | `ConfirmationPostponedScreen` |
| GET/PUT `/confirmation/distribution/mode` | `…/distribution/mode/route.ts` | GET: supervise/rules_view/team.monitor; PUT: `confirmation.mode_switch` | the store's mode | `ModeBar` |
| GET `/confirmation/distribution/agents` | `…/agents/route.ts` | `confirmation.supervise` + (`team.monitor` or `confirmation.reassign`); figures only with `team.monitor` | nothing | `AgentsStrip`, distribution screen |
| GET `/confirmation/distribution/orders` | `…/orders/route.ts` | `confirmation.supervise` + `orders.view` | nothing | `DistributionOrdersList` |
| GET `/confirmation/distribution/journey` | `…/journey/route.ts` | `confirmation.supervise` + `team.monitor` | nothing | `OrderJourney` |
| GET `/confirmation/distribution/move` | `…/move/route.ts` | `confirmation.supervise` + `team.monitor` | nothing | `DistributionBoard` |
| POST `/confirmation/distribution/move` | same | `confirmation.reassign`, then the transfer door / the claim DELETE with the caller's own keys | holder, version+1; «للطابور» also `confirmationStatus:'NEW'`; audit `DISTRIBUTION_OVERRIDE` in RULES/AI | `DistributionBoard` |
| GET `/confirmation/distribution/manual` | `…/manual/route.ts` | `confirmation.reassign` or `team.monitor` | nothing | `SupervisorAssign` |
| POST `/confirmation/distribution/manual/assign` | `…/manual/assign/route.ts` | `confirmation.reassign` (manual mode only; through the transfer door) | holders | `SupervisorAssign` |
| GET `/confirmation/distribution/manual/queue`, POST `…/manual/pick` | `…/manual/queue`, `…/manual/pick` | `confirmation.pull` | pick: claim | `AgentPick` |
| GET/POST `/confirmation/ai-distribution`, POST `…/apply` | `confirmation/ai-distribution/**` | `confirmation.supervise` + `confirmation.reassign` | apply: holders | `AiDistributionPanel` (not read) |
| GET `/confirmation/health` | `confirmation/health/route.ts` | `confirmation.supervise` | nothing | `QueueHealthLink/Board` |
| GET/POST `/confirmation/leads` | `confirmation/leads/route.ts` | `confirmation.pull` / `confirmation.supervise` | lead take (not read) | `LeadsLane` |
| GET `/confirmation/winback` | `confirmation/winback/route.ts` | `confirmation.supervise` | nothing | `WinbackScreen` |
| POST `/confirmation/winback` | same | `confirmation.winback`; bulk actions also `orders.assign` | a NEW order (`replacesOrderId` unique), list hand-out, audit | `WinbackScreen`, `WinbackBulkCard` |
| GET `/confirmation/winback/bulk` | `…/winback/bulk/route.ts` | `confirmation.winback` + `orders.assign` | nothing | `WinbackBulkCard` |
| GET/POST `/confirmation/winback/daily` | `…/winback/daily/route.ts` | supervise / reassign / winback (not read line by line) | daily call results | `WinbackDaily` |
| GET `/confirmation/winback/list` | `…/winback/list/route.ts` | `confirmation.work` (own) or `orders.assign` | nothing | `WinbackListScreen` |
| PATCH `/confirmation/winback/list/[id]` | `…/list/[id]/route.ts` | `orders.assign` / `confirmation.winback` | list row | `WinbackListScreen` |
| POST `/confirmation/winback/list/[id]/never` | `…/never/route.ts` | `confirmation.work` (own) / `orders.assign` / `confirmation.winback` | «إلغاء نهائي» | `WinbackListScreen` |
| GET/POST `/confirmation/winback/card/[id]` | `…/winback/card/[id]/route.ts` | `requireContext` + checks inside the lib (not read line by line) | offer pick on her win-back order | `WinbackOrderCard` |
| GET/PUT `/confirmation/winback/prices` | `…/winback/prices/route.ts` | `confirmation.winback` / `offers.rules` | company win-back prices | `WinbackBulkCard` |
| PUT `/confirmation/winback/rule` | `…/winback/rule/route.ts` | `offers.rules` | company rule | `WinbackRuleDialog` |
| GET/POST `/confirmation/winback/offers` | `…/winback/offers/route.ts` | `settings.view` / `settings.manage` | store offers policy | `WinbackRulesSection` |
| POST `/confirmation/whatsapp-template` | `confirmation/whatsapp-template/route.ts` | `whatsapp.send`/`whatsapp.template.send` + contact keys + holder rule | a WhatsApp send + attempt line (not read) | `WhatsAppAfterNoAnswer` |
| GET/POST `/confirmation/eod-report` | `confirmation/eod-report/route.ts` | `team.monitor` | the day's report | `EodReportForm` |
| GET `/confirmation/pull-reasons` | `confirmation/pull-reasons/route.ts` | `team.monitor` | nothing | (no caller found) |
| `/confirmation/rules*`, `/confirmation/job-roles*` (classic rules) | `confirmation/rules/**`, `job-roles/**` | `users.view` / `confirmation.rules_edit` / `team.monitor` | classic special rules | `/confirmation/rules` (other auditor's screen; not read) |
| GET/POST `/orders/[id]/contact-attempts` | `orders/[id]/contact-attempts/route.ts` | `orders.contact_log` + (`orders.edit`|`orders.claim`), work door, holder rule (403 NOT_HELD) | attempt line (unique `orderId+attemptNumber`), no-answer state, auto-close, returns-mode release | desk, win-back list |
| POST `/orders/[id]/confirmation` | `orders/[id]/confirmation/route.ts` | work door, `orders.confirm`, holder rule, lock, store list, contact-first, call-before-decision, `expectedVersion` | status, stock reservation on confirm, `endOrder` on reject/cancel | desk, win-back list |
| POST/DELETE `/orders/[id]/claim` | `orders/[id]/claim/route.ts` | POST: `orders.claim` (bound agents refused: USE_THE_PULL) / `?mode=override` `orders.unlock`; DELETE: `orders.release`, holder or `orders.unlock` + reason | release writes `confirmationStatus:'NEW'`, version+1 | `OrderResponsibility`, `OrderJourney`, board |
| GET/POST `/orders/[id]/call-logs` | `orders/[id]/call-logs/route.ts` | (not read) | call log | order window |
| GET `/performance/scorecard` | `performance/scorecard/route.ts` | `team.monitor` | nothing (heavy lane, 1-minute memo, reads capped at 50,000 / 20,000) | `AgentScorecard` |
| GET `/performance/team`, `/performance/card` | `performance/team`, `performance/card` | `team.monitor` (card: own or `team.monitor`/`payroll.view`) | nothing | `ScoreBoard`, `ScoreCard` |
| GET `/performance/commission-preview` | `performance/commission-preview/route.ts` | `payroll.view` | nothing | `CommissionPreview` |
| GET/POST `/attendance/mark` | `attendance/mark/route.ts` | `requireContext` only (her own mark; 60 s duplicate guard) | attendance mark | `ShiftChip` |
| GET/POST `/team/penalties` | `team/penalties/route.ts` | `penalties.view` / `penalties.decide` | penalties (not read) | `/control/penalties` |
| GET/POST `/moderators` | `moderators/route.ts` | `users.view` (commission fields: `commission.view`) | POST: moderator (not read) | new-order window |
| POST `/call-helper/pair-code` | `call-helper/pair-code/route.ts` | session + `confirmation.work`; 30 / 10 min | one-time code (SHA-256 stored, 10 min) | `CallHelperCard` |
| POST `/call-helper/pair` | `call-helper/pair/route.ts` | NO session: the code is the credential; 20/IP and 5/code per 10 min | device (token hash, callKey encrypted); older devices revoked | Android app |
| GET/DELETE `/call-helper/device` | `call-helper/device/route.ts` | session (`requireCompanyTenant`), her own device | DELETE: revoke | `CallHelperCard` |
| POST `/call-helper/reading` | `call-helper/reading/route.ts` | Bearer device token → the person's own session rights; work door + holder rule + last-8-digits match | one reading row (evidence only) | Android app |
| GET `/call-helper/reading?orderId=` | same | session + `confirmation.work`; her own readings of the last 15 min | nothing | `useHelperReading` |

## 3. Jobs of the area (not screens)
`release-stale-claims` (every 300 s: `releaseStaleClaims`, `releaseNoAnswerRounds`), `surface-postponed`, `winback-lists` (expiry / idle move; policy numbers from the rules engine),
`queue-health`, `intake-filter` — read only at their entry lines.
