# OMS session — مركز التأكيد: كمّل للآخر بلا توقف (30/11/2026)
# Session: OMS · repo iahmed30004000-wq/zaki-ai-OSM · live crm.zakiai.io

**PART A below OVERRIDES every "stop / wait for approval / report and don't resolve" line in PART B (the 27/11 prompt) and every earlier addendum.** PART B still defines WHAT to build.

## 1. ROLE
You are the lead engineer AND the orchestrator. You do not work alone: you split the work across several sub-agents (one git worktree + one branch per agent), review their PRs, merge what is green, deploy, and keep going until every stage is merged and live.

## 2. CONTEXT
- Done and merged: stage 1 (rules model + conflict validator, special rules tied to roles), stage 2 (pull engine, «ليش» logging), #502 stocktake fix, #503 store roles + shifts.
- Not started: stage 3 «شغلي» · stage 4 «التوزيع» · stage 5 rules center · stage 6 winback per-offer discounts + call flow · stage 7 AI mode.
- The owner is tired of stops and questions. He wants it finished, merged and live.

## 3. TASK
1. **Cancel the scheduled «ليش» comparisons (today 18:57, tomorrow 18:58).** Replace them with the automated 7-day pull replay test in CI (PART B quality gate). Nothing waits on a comparison any more.
2. **Run in parallel with sub-agents, one worktree/branch each:**
   - Agent A → stage 3 «شغلي» (agent screen, phone first, call helper flow of 2.12).
   - Agent B → stage 4 «التوزيع» (orders list, journey, filters, board, manual modes, overrides, mode switch).
   - Agent C → stage 5 rules center (replaces the long /confirmation/rules page, migrates everything).
   - Agent D → stage 6 winback per-offer discounts + winback call flow.
   - Agent E (reviewer, never writes product code) → reviews every PR against PART B + this PART A, runs the full test suite, blocks only real bugs.
   - Agent F → stage 7 AI mode, starts NOW in parallel with A–D (build it against the stage 1–2 interfaces); it ships OFF.
   - Agent G → finishes whatever non-confirmation item you are on right now (e.g. the «مع الشحن» balances PR) in its own worktree, so it never blocks the others.
   - Nobody waits for anybody: every agent starts now. Shared files (pull engine, rules model, permissions): one agent holds the edit lock at a time, the others keep working on their own files meanwhile. When two branches touch the same file, the later one rebases on main and resolves the conflict itself — that is not a reason to stop.
3. **No approval gates, no questions.** Any open point (the ~90 planner questions, PART B vs the HTML file): take the recommended option, write it in the stage changelog, continue. Behaviour follows PART B; look and layout follow the HTML.
4. **Permissions — simple:** add every missing key (switch mode, view rules, edit rules, anything a new screen needs) as plain checkboxes in the EXISTING «الصلاحيات» screen. Owner role: all. Confirmation supervisor: view rules + reassign + team numbers. Agents: none. No separate permissions screen.
5. **Data from the system, never from the HTML samples:** agents/on-duty from employees + attendance + #503 roles/shifts (the only shift source); products, offers, prices, cancel reasons from the OMS. Discontinued products never appear.
6. **Every PR:** typecheck + tests + build → push → PR → GitHub checks green → merge → Coolify Redeploy → watch health 10 min (all 200) → next. Red → fix and retry (max 2), still red → leave it open, report, continue with the others. Never merge red or conflicting.
7. **Switching on:** each new screen is ON for owner and supervisor as soon as it is live. The girls' new flow is switched ON the same night stages 3–6 are all live, after 22:00 Damascus, with a one-click OFF in settings; if pulls fail or an agent gets stuck next morning → OFF and report. Stage 7 ships OFF (owner turns it on).
8. Nothing waits: no comparison, no approval, no other agent, no other task. If the owner sends a new task, start a new agent for it — the others keep going.

## 4. CONSTRAINTS
Extend never fork · additive migrations with rollback · money, prices, discounts and attempts enforced server-side · no customer data to any model · never log anyone out of any site · keys only from the OMS settings screens, never server env vars · Arabic RTL, phone first · public repo: no staff names or secrets in code, PRs or commits.

## 5. OUTPUT FORMAT
Jordanian Arabic, short. One line per merged PR: what the owner can now see or do. Final report: what is live, what is ON for whom, where the OFF switch is, rollback point, anything left open and why.

## 6. QUALITY GATES
PART B gates, plus: with the new flow OFF, the 7-day replay gives identical pulls to today · every merged PR was green · health 200 through every deploy window · no agent edited a shared file another agent held.

## 7. ACTIVATION
Cancel the two comparisons, start agents A–G now (all at once), report the plan in 5 lines, then don't stop until every stage is merged and live.

---

# PART B — the 27/11 Confirmation Center prompt (WHAT to build)
# PROMPT — OMS session (Zaki OMS · repo MKory18/Zaki-ai-CRM)
# Confirmation Center rebuild: distribution modes, rules center, per-role screens

**Version 27/11/2026 20:50 — this full version replaces every earlier copy and addendum of this prompt.** If you already started from an earlier copy, re-read sections 2.4, 2.5, 2.9 and 2.11–2.13 and restate your Stage 0 plan against them before continuing.

Reference file (visual + behavioural source of truth, approved by the owner on 27/11/2026):
`D:\Downloads\مركز_التأكيد_معاينة.html` — open it, switch the role at the top (المالك / المشرفة / موظفة التأكيد), and try every control. Where this prompt and the file disagree, STOP and report; do not pick one.

---

## 1. ROLE

You are the senior engineer extending the existing, live Zaki OMS (Next.js + Prisma, COD operations, real orders and money). You follow the `crm-oms-guard` contract: inspect before you write, extend never fork, report conflicts instead of resolving them, enforce in the service layer, one stage at a time. You do not improvise business rules. Every number in this prompt that is marked "example" is a placeholder the owner will set himself from the UI.

## 2. CONTEXT

### 2.1 What exists today (observed on production, 27/11/2026 — verify in code, names may differ)

Routes under the confirmation center:
- `/confirmation/queue` — counters (جديد / إعادة حان موعدها / الباقي / مؤجَّلة / عليها إشكال), «اسحب الطلب التالي», «صحة الطابور», supervisor list.
- `/confirmation/mine` — the agent's hand; supervisors can view any agent's screen read-only (`?agent=`).
- `/confirmation/follow-up` — tabs «مؤجلة» and «ملغاة سابقاً» (daily call list 24–72 h after cancellation, plus «وزّع على الموظفات» which creates winback orders at the product's 3-piece price).
- `/confirmation/winback-list` — per-agent winback list, outside the hand limit, untouched rows return after 3 days.
- `/confirmation/issues` — orders waiting for data correction.
- `/confirmation/rules` — one long page mixing: plain-language summary, per-agent effective numbers, "special rules" (scope precedence: named agent ← product or source ← store ← all ← base rule; rules are stopped, never deleted; 8 ready templates), base numbers (attempts 5, steps 30 min / 2 h / next day 11:00 / 19:30, hand limit 3, abandoned-order timeout 20 business minutes, call-proof 30 s, fresh window 15 min, customer postpone limit 2), and five independent experimental switches: call proof + attempt schedule, queue priority (late quota 25–50 %), intake filter (duplicate within 24 h / phone format), daily winback list, landing-page leads.
- An active special rule exists: «مكتب الاسترجاع 15–17: الجديد لموظفتين محددتين».
- Roles seen: `CONFIRMATION_AGENT`, `CONFIRMATION_SUPERVISOR`, owner / system manager. Each employee has a profile page; country work hours and weekend days exist.

### 2.2 What the owner wants (approved design)

One organised confirmation center where **everything is customisable by the owner, nothing is hard-coded, and no conflicting rule can be saved**. Three parts: a distribution control room, a rules center, and a focused agent screen. Looks matter: calm, uncluttered, collapsible sections, lists and drag-and-drop instead of walls of text, mobile-friendly, RTL, Arabic (Levantine wording as already used in the OMS).

### 2.3 Distribution modes — exactly ONE active per store at any moment

| Mode | Mechanism |
|---|---|
| `MANUAL` | Sub-mode A «المشرف بيوزّع»: supervisor selects queue orders and gives them to an agent, or "spread the queue evenly". Sub-mode B «البنات بيختاروا»: each agent picks her order from the queue list. Hand limit always enforced. |
| `RULES` | The agent presses «اسحبي الطلب التالي»; the server decides by the pull order, forced hours and the no-answer plan (section 2.6). |
| `AI` | The AI chooses agent, timing and winback discount **inside the same rules** and writes a reason for every decision. If it fails or is switched off, distribution falls back to `RULES` automatically. |

A persistent indicator «شغّال هلّق: …» is visible on every confirmation screen for owner and supervisor, with "since" time. Switching requires a confirm step, a permission, and an audit entry (who, when, from, to). Saved rules are kept when the mode changes.

### 2.4 Roles and what each one sees

| Capability | Owner | Supervisor | Confirmation agent |
|---|---|---|---|
| Distribution screen (all agents, all orders) | yes | yes | no |
| Switch mode | yes | only if her role has the key (see 2.13 table) | no |
| View rules | yes | only if her role has the key | no |
| Edit rules | yes | only if her role has the key | no |
| Manual assign / transfer / return to queue | yes | `confirmation.reassign` | no |
| See every agent's numbers | yes | `team.monitor` | no |
| Edit permissions | yes — in the EXISTING «الصلاحيات» screen | no | no |
| Pull, call, record outcome («شغلي») | yes | yes, if her role has `confirmation.pull` (the live confirmation leader does) | yes |
| Own orders, own lists, own numbers | yes | yes | yes |

"Edit rules" without "view rules" is itself a conflict and must be refused. All of this is enforced at the API (403), never by hiding controls only. Everything is granted from the EXISTING «الصلاحيات» screen (roles and keys). No new permissions screen, and no permission key is added, renamed or deleted before Stage 0 verifies what exists and the owner answers (see 2.13).

### 2.5 Screens

**A. «التوزيع» (owner, supervisor)**
1. Mode bar: active mode, since, one-line mechanism, mode switch (with confirm), manual sub-mode switch.
2. Agents strip — one card per agent: status now (forced no-answer until HH:MM / forced winback until HH:MM / on New / by order / alone: New first / off duty), in hand x of limit, confirmed, confirmation rate, and "next pull: bucket + reason". Clicking a card filters the list by that agent.
3. **Orders list — the heart of the screen.** Filter chips by status with live counts (الكل، جديد، لا رد، مؤجل، استرجاع، إشكال، مؤكد، ملغي نهائي). Each row: status, order number + product, owner (or الطابور), next step (e.g. «محاولة 2 من 3 · نفس اليوم، بساعة لا رد (18:00) · عند Agent A»). Expanding a row shows: **order journey** (timestamped timeline + the upcoming step), **why it is here** (rule name / AI reason / manual assignment), and actions (outcome, transfer to agent, return to queue; for issues: correct data).
4. List / board toggle. Board = one column per on-duty agent plus the queue; dragging a card to an agent assigns it. In `RULES` / `AI` modes a manual move is an override and is logged as such.
5. `MANUAL`: checkboxes on queue rows, "give selected to …", "spread the queue evenly". `AI`: each queue order shows the AI suggestion + reason + «نفّذ الاقتراح», plus "let the AI distribute the queue"; a collapsible block lists what the AI reads and what it may never break.

**B. «القواعد» (owner; supervisor read-only unless granted)** — two columns: agents with their special rules, and general rules as collapsed cards each with a one-line live summary:
- Agents: cards (add / reorder = rotation turn). Selecting one shows all her effective rules, each tagged «عامة» or «خاصة إلها», with "customise" / "back to general": on duty, work hours (read-only, from her employee profile, with a button that opens that page), turn, her no-answer hour, takes winback, her winback hour, hand limit.
- Pull order: drag-and-drop list (and arrows). «الجديد» is locked first. A locked invariant is shown: **at least one agent must be on New at every moment — any rule that breaks it cannot be saved.**
- No-answer plan builder (2.6).
- Forced hours (2.6) with an auto-generated "today" table (time × agent).
- Deferred: return to queue on the day / 1 day before / 2 days before; max customer postponements; postponing because of no-answer forbidden (counts as an attempt).
- Winback (2.7).
- Issues: auto-exit — an order leaves the issues tab the moment its data is corrected or its state changes. One extra switch, **default OFF, labelled as a proposal**: orders whose problem is "customer does not answer" go to no-answer instead of issues.
- Base numbers: hand limit, abandoned-order timeout (business minutes), call-proof seconds. Work hours are NOT edited here.
- Sticky save bar: "no conflicts" or the conflict list; each conflict shows its scope, a "show me" jump, and Save stays disabled until all are resolved.

**C. (cancelled)** — no permissions screen inside the confirmation center. Access is set in the existing «الصلاحيات» screen only.

**D. «شغلي» (confirmation agent) — the only thing she sees**
- Header: her status now, her no-answer hour, her winback hour, her work hours.
- Pull box: «اسحبي الطلب التالي» + "next from: bucket (forced?) · reason" + "in hand x of y". In `MANUAL`/supervisor it is replaced by a notice; in `MANUAL`/agents-pick it is replaced by the queue list with «اسحبيه».
- In-hand order card: status, order no., attempt n of N, "returns to the queue after X min without activity", customer (name, city, phone, address), product + offer + price, alerts (duplicate within 24 h, returning customer, risk), «اتصال» and «واتساب» buttons. «لا يرد» stays locked until Call was pressed and the proof seconds passed, and says why. Outcomes: confirm, no answer, postpone (pick time; refused at the max), reject (pick reason), bad data → issues. Collapsible "order journey and why it reached me".
- Winback order card: the allowed offers only (per-offer price after the rule's discount, or normal price when the cancel reason has no discount). She must select an offer before confirming and can never type a price. Outcomes: confirm → confirmed; asked for an appointment → deferred; no answer → final cancellation (never re-enters winback).
- «قوايمي»: her no-answer and winback lists with each row's next time (pulled automatically by the button at their time).
- «أرقامي اليوم»: pulled, confirmed, no-answer, postponed, cancelled, confirmation rate. Formula shown: confirmation rate = confirmed ÷ pulled.
- She never sees rules, other agents' orders or numbers, or the mode switch.

### 2.6 Rules engine semantics

**Pull decision (server, one function, used by every mode):**
1. If only one agent is on duty: New first, then her forced bucket if she is inside its slot, then the pull order. Automatic; nothing blocks.
2. Else if the agent is inside her forced slot and that bucket has orders for her: she gets that bucket (forced). New goes to the other agents. Per forced block there is a switch "New interrupts it" (default off).
3. Else walk the pull order (New locked first; default Deferred-due → No-answer-due → Winback). No-answer is "due" from her slot onward, or at its own time when the plan uses "after a duration" / "fixed hour". Winback only for agents who take winback.
4. Hand limit applies to pulled new / deferred / no-answer orders; winback orders are outside the limit. An order with no activity for the timeout returns to the queue.

**No-answer plan (owner builds it attempt by attempt, 2 to 7 attempts):**
- Attempt 1 is always "at pull time, by the agent who pulled".
- Each further attempt has: day (1..7), when (`in the handler's no-answer hour` | `after N minutes from the previous` | `at a fixed hour`), and who (`the agent who pulled` | `next in turn` | `two after her` — offsets rotate over on-duty agents).
- A global minimum gap between two attempts; an attempt closer than the gap moves to the first valid time after it.
- After the last attempt the order closes itself into «ملغاة سابقاً».
- The owner's own starting example (not a default to hard-code): 3 attempts over 2 days — #2 same day in her no-answer hour, #3 next day by the next agent.

**Forced hours (two independent rotations: no-answer, winback):** start hour, slot length per agent (minutes), how many agents at the same time (k), "New interrupts" switch; winback block can be turned off. Slot i belongs to on-duty agents `[i*k, i*k+k)` in turn order. An agent may have a special start hour that overrides the rotation (she is skipped in the rotation count). Works for 1 to N agents.

**Conflict validator — server-side, run on every save; the UI only mirrors it. Scopes to label: «عامة», «خاصة: <agent>», «بين قواعد <agent> نفسها», «بين <agent> و<agent>».**
- No agent on duty.
- Any moment where every on-duty agent is forced (nobody on New) — with 2+ agents.
- An agent's no-answer slot overlaps her own winback slot.
- A forced slot outside that agent's work hours.
- Winback forced hours on while no on-duty agent takes winback.
- Plan: an attempt's day before the previous one; two "her hour" attempts on the same day; "after N" shorter than the minimum gap; fixed hours on the same day not separated by the gap; a "who" offset that lands on the same agent with the current number of agents.
- Winback: no cancel reason enabled; a discounted price ≤ 0; the bigger offer priced ≤ the smaller one.
- Permissions: edit-rules without view-rules.

### 2.7 Winback rules
- A cancelled order drops into winback after N days (owner sets N).
- Reasons table: for every cancel reason — does it drop? with discount or at the normal price? Wrong number, fake, duplicate and out-of-coverage never drop.
- Discount is set **per product, per offer** (the offers come from the product page, e.g. 1 piece and 3 pieces), as a percentage or a fixed amount. Prices are computed on the server from the product's own offers; nothing is accepted from the browser.
- Automatic even distribution to agents who take winback; each has her own list.

### 2.8 AI mode
Reads: answer rate per hour, each agent's confirmation rate per product, customer history (delivered / returned), current load, cancel reasons and winback results. Hard limits it can never break: one agent on New, the no-answer plan and gap, forced hours and work hours, hand limit, and the discount ceiling (it may give the rule's discount or less, never more). Every decision is stored and shown: order, agent, discount, reason. Provider keys and model selection are configured from inside the OMS settings screens, never from server environment variables.

### 2.9 Must-keep inventory from the current system (audited on production 27/11/2026 — nothing here may disappear)

Order panel today (opens over `/orders?highlight=<id>`), and the agent card in `/confirmation/mine`:
- Header: order number (copy), created at, channel (e.g. سلة مهجورة / Landing Page), offer, previous / next order.
- Ownership bar: «بين يدي <agent> · منذ …» with «استلمه أنا», «سحبه منه», «تحويل لزميل».
- Customer block: name, phone, extra phone, governorate (with the warning when missing: delivery fee cannot be computed), address, «طلبات سابقة (n)», «تعديل».
- Contact: «اتصال», «الرسائل النصية من الموبايل», «واتساب» (OMS WhatsApp from the company number, or the agent's own WhatsApp with ready messages).
- Order data: offer, product, selling price, quantity, discount, delivery fee, «تعديل»; price change requires a reason and raises a discount alert for the supervisor.
- **Outcome buttons — keep every one:** «العميل أجاب», «لا يرد» (locked until Call + proof seconds, with the explanatory text; busy / switched-off variants), «تأجيل», «متابعة», «تأكيد الطلب», «العميل رفض» (with the reason list), «رقم خاطئ», raise issue. Attempts counter «محاولة n من N».
- Duplicate alert actions: «رفضه كمكرر» / «طلب تاني فعلاً — أكّد».
- Return-risk panel with real counts and the "what you can still change" hints (e.g. 3 pieces instead of 1 returns less).
- Internal notes (append-only, signed), event log, order path (الإدخال ← التأكيد ← التجهيز ← الشحن ← الإغلاق) with durations, financial summary, shipping block.
- `/confirmation/mine`: tabs «اتصلي هلّق», «بانتظار», «أكّدتها» (searchable, day by day), «المؤجلة»; colour by attempt count; «إنشاء طلب»; supervisor view of any agent's screen read-only.
- `/confirmation/queue`: «صحة الطابور» numbers, alerts and weekly calibration; supervisor list.
- `/confirmation/follow-up`: filters (due, type: postponed by customer / needs follow-up, postpone count, agent), preferred time, reason, «إلى الطابور»; «ملغاة سابقاً» call list (assign caller, result: ما ردّ / رفض / وافق / بدو اتصال لاحقاً) and «وزّع على الموظفات» (product, reason, period, count up to 200).
- `/confirmation/issues`: moderator name, agent note, original creation date kept, «صحّح البيانات», «إبطال الطلب (المالك فقط)».
- `/orders` filters worth reusing for the new list: status, source, product, governorate, courier, order date, holder, saved views («احفظ هذا العرض»).
- Rules page: per-agent diagnostics («افحص موظفة»: pulls, counted / early no-answers, returned untouched, auto-closed, refused no-answer without call).
- Also present: end-of-day report, attendance mark, rating link, «اشرح لي هذه الشاشة», AI assistant, intake-filter warnings, landing-page leads.

Existing permission keys (extend these, do not invent parallel ones):
- `CONFIRMATION_AGENT`: confirmation.pull, confirmation.work, confirmation.issues, confirmation.raise_issue, confirmation.issues_correct, orders.claim, orders.release, orders.confirm, orders.view[ASSIGNED], orders.edit, orders.edit_confirmed, orders.change_price, orders.request_change, orders.note, orders.contact_log, orders.rating_link, customers.view_basic, products.view, insights.view, ai.assist, ai.use.
- `CONFIRMATION_SUPERVISOR` adds: confirmation.supervise, confirmation.reassign, confirmation.winback, orders.view, orders.navigate, control.change_requests(_view), control.discount_alerts, team.monitor, reports.view, dashboard.view, campaigns.view/manage, ops.returns.
- Other roles exist (FOLLOW_UP_AGENT, MANAGER, COMPANY_ADMIN, SUPER_ADMIN, MODERATOR …). Map every ability in 2.4 to an existing key (table in 2.13). Where none exists, report it — do not create one.

Conflict to report in Stage 0, not to resolve silently: the existing «أرجِع «لا يرد» للطابور» button and the five experimental switches versus the new no-answer plan and forced hours.

- **«الزبون على الخط»** (corrected after the second audit) — it is the INBOUND-call tool on `/confirmation/mine`: the agent types «رقم الزبون اللي عم يحكي», presses «دوّري», and takes the caller's order with «خده — الزبون على الخط» («صار الطلب … معك»), even when it is not in her hand. The create-order form has the sibling switch «الزبون على الخط — أكّده الآن» (create + confirm at once, straight to fulfilment). Keep both, on the phone layout too (one button next to the pull bar). It has nothing to do with the call helper.

### 2.10 Smart filters on the orders list
Search (order number, product, customer, phone), product, status chips with counts, agent, saved views, and one-tap smart filters with live counts: «بدها تدخّل» (new orders waiting unclaimed, issues, last-attempt no-answers), «إجباري هالساعة», «آخر محاولة», «بإيد البنات», «بالطابور», «تعديل يدوي». Add the `/orders` filters above where they apply. One "clear filters" control.

### 2.11 Mobile-first — the agent and the supervisor work from their phones (owner decision 27/11, v6 of the reference file)
The reference file was re-laid-out for a 390 px phone. Design for the phone first; desktop is the same screen with more room. Smoothness for the agent and the supervisor is the owner's top priority.

**Agent screen («شغلي») on the phone**
- No horizontal scroll at 360–430 px. Tap targets at least 44 px high.
- «اسحبي التالي: <bucket> (إجباري)» is a bar fixed to the bottom of the screen (thumb zone), with one small line under it: the reason + "in hand x of y". The button's label already says which bucket the next order comes from.
- **One active order on screen at a time.** Other in-hand orders appear under it as one-line rows («كمان بإيدي») with «افتحيه» to switch. The order just pulled becomes the active one.
- The card's first view holds only: status + order no. (+ attempt n of N), "X min left" idle tag, customer name + city, product + price + return-risk tag, one short upsell line when it applies, and the contact row: «اتصال» (large, primary) + «واتساب» + «رسالة».
- **Outcome buttons appear after the call attempt, exactly under today's gate** («اتصل بالزبون أول — أو اكبس «لا يرد»», and «سجّل المحاولة … وبعدها بتفتح الأزرار»). Do not loosen or tighten the existing gate: no "result without a call" shortcut unless the current code already allows that path. The existing extra gates stay too: no confirmation without a governorate, and cancel reasons that require a call first. They are grouped, one tap each:
  - «ردّ»: «تأكيد الطلب» (full width, the only filled button), then «تأجيل» · «متابعة» · «العميل رفض» in one row; each of these three opens its sub-choice inline (date / follow-up reason / the eight cancel reasons).
  - «ما ردّ»: «لا يرد» · «مشغول» · «مغلق» in one row — locked until the call proof passes.
  - «غير هيك» (collapsed): «رقم خاطئ», «إشكال», «العميل أجاب».
- **Call tracker** (must exist, visible under the contact row after a call): call number on this order, start time, elapsed timer, and the countdown until «ما ردّ» unlocks (the existing call-proof seconds setting). Every call press is written to the order's contact log as today. Proof is still enforced on the server.
- Everything else is collapsed under «تفاصيل وتعديل»: phone numbers, address, source, previous orders, edit customer, edit order, internal note, order journey and "why it reached me".
- «قوايمي», «أكّدتها اليوم», «أرقامي اليوم» are collapsed cards showing only a count / the rate; tools (create order, end-of-day report, AI assistant) are one scrollable row at the bottom.

**Supervisor / owner «التوزيع» on the phone**
- Mode switch: three equal buttons, full width.
- Agents strip: horizontal swipe (scroll-snap), one card visible with the next one peeking.
- Orders list: search + one «فلاتر» button (product, saved views and smart filters open under it, with a count of active filters) + status chips in ONE horizontally scrollable row. The list must start within the first screen.
- Order row: two lines only — status · order no. · product · owner avatar, then the next step. Tap expands journey, reason and actions.
- Board: columns swipe horizontally; touch devices have no drag, so tapping a card opens it in the list where «حوّل لـ» chips move it. Drag-and-drop stays for desktop.

**Not part of the product:** the dashed «أدوات المعاينة» bar in the reference file (role switch, the time wheel, the «الآن» button) and the «تخطّي العدّاد» chip exist only so the owner can preview roles and hours. The real system always uses the server clock and the signed-in user's role.

### 2.12 Call helper («مساعد الاتصال») — the real call tracker (owner decision 27/11)
A separate Android app already exists and stays separate (a web page cannot dial or read the call log). Its job is merged into the confirmation center: it IS the call tracker of 2.11.

**What was observed (app build `io.zakiai.callhelper` 0.1.0 debug, and production on 27/11 — verify in code):**
- It pairs one phone with one account, and only with `crm.zakiai.io`. Pairing and calls are opened from the site through signed links (`zakicall://pair`, `zakicall://call`, HMAC-SHA256, short-lived).
- It dials the customer from the agent's own phone, reads only the call it placed, and reports back: `orderId`, `answered`, `ringSeconds`, `talkSeconds`, `durationSeconds`. Results are queued on the phone when offline and sent later.
- Server routes `/api/call-helper/pair` and `/api/call-helper/reading` already answer on production. **Stage 0 must find this server-side code and reuse it. Do not build a second call-proof mechanism, table or route.**

**Already on the site (second audit) — extend, do not rebuild:** pairing / unpairing inside `/confirmation/mine` («مساعد الاتصال», «افصل التلفون عن مساعد الاتصال؟»), the after-call sheet «شو صار؟» (رد · ما رد · مشغول · مسكّر · رقم غلط · اتصل لاحقاً · ما اتصلت), the line «سجل التلفون: …», one answer per call («جواب هالمكالمة انبعت — ما بينحفظ جواب تاني لنفس المكالمة»), and the reading labels «رد — …» / «ما رد — رنّ … ث». The new grouped outcome buttons must be this same flow re-laid-out, not a second flow.

**Answers already given by this session from the code (27/11):** (a) there is no minimum ring time — the proof is 30 s from the Call press (configurable 15–90), the same for busy / switched-off, and wrong-number needs only the press; the helper records ring seconds but blocks nothing. (b) When the helper says "answered" and the agent records no-answer, the system accepts it, shows «سجل التلفون: رد» to her and puts «رد» first, with no alert and no report for the supervisor. **Both stay exactly as they are until the owner decides** (options on his desk: a minimum ring time for paired phones; a supervisor alert on mismatch).

**What to build on the site**
1. «اتصال» on the agent card opens the helper when her phone is paired. When it is not paired (or she is on a device without the helper) it falls back to the normal dial link and the existing call-proof timer — nothing breaks for her.
2. The tracker line shows the helper's reading instead of a timer: call number, start time, "rang X s", "talked Y s". While the reading has not arrived yet it says so; a late reading (offline queue) is attached to the right call when it arrives.
3. «ما ردّ» (لا يرد / مشغول / مغلق) unlocks from the helper's reading; the timer remains the fallback for unpaired phones. Proof stays enforced on the server in both paths.
4. Every reading is written to the order's contact log and shown in the order journey (ring and talk seconds) for the supervisor and the owner.
5. The supervisor and the owner see, on each agent card in «التوزيع», whether her phone is paired. Pairing / unpairing is done from inside the site (the agent's own page), never through server environment variables.

Any change to the app itself or to the reading contract is out of scope — report it.

### 2.13 Second audit of production (27/11, 20:40) — existing mechanisms the new design must EXTEND, never duplicate
Read from the live screens and the client bundle. Where this section conflicts with an earlier one, this section wins. Stage 0 must map each item to its code and say how the new design lands on it.

**Owner decisions taken after the audit**
- «أرجِع «لا يرد» للطابور» stays, as an emergency tool for the supervisor and the owner only, and every press is written to the audit log with the actor. Today it lives on the supervisor's view of one agent's screen, returns that agent's no-answer orders in batches, notifies her, and leaves with her the ones that have an appointment or whose customer answered. In the new design it is the only way to pull orders out of the no-answer plan by hand; show a warning that the plan is being bypassed.
- A supervisor who also confirms orders (has `confirmation.pull`) gets «شغلي» in addition to «التوزيع». The live confirmation leader works exactly like this.
- **No new permissions screen.** Who sees and does what in the confirmation center is set only from the EXISTING «الصلاحيات» screen (roles and keys). **Do not add, rename or delete any permission key until Stage 0 has verified what exists and the owner has answered.** Expected mapping, to be verified in code:
  | Ability in the new center | Existing key expected to cover it |
  |---|---|
  | See «التوزيع» and all agents' orders | `confirmation.supervise` |
  | Give / move an order by hand, return it to the queue | `confirmation.reassign` |
  | See agents' numbers on the cards | `team.monitor` |
  | Winback distribution and offers | `confirmation.winback` |
  | Pull and work («شغلي») | `confirmation.pull`, `confirmation.work` |
  | Edit the rules | the key the current rules page already demands («التعديل بدّو صلاحية …») — name it in Stage 0 |
  | See the rules read-only | whatever opens `/confirmation/rules` today — name it in Stage 0 |
  | Switch the mode (manual / rules / AI) | **nothing exists today** — do not create a key; report it and propose tying it to the rules-edit key, owner decides |

**Risks — each one is a place where a parallel system could be built by mistake**
1. **Winback already exists**: «قاعدة استرجاع الملغى» (which cancel reasons qualify, grace days, oldest order days, max discount %, include returned-after-shipping), «أسعار الاسترجاع», «وزّع على الموظفات» (creates a NEW winback order per cancelled order, one per customer, newest first, into the agent's private list that is outside her hand limit; untouched ones come back after 3 days), «اتصالات اليوم», and "this customer will not be offered again". Section 2.7 is an extension of THIS rule (discount per reason and per offer, auto-drop after N days, forced hour) — same tables, same services.
2. **The no-answer schedule already exists**: steps ("after N minutes" / "at the morning time" / "at the evening time", "not before N hours from the previous", "over how many different days"), reorder / add / remove step, auto-close after N attempts with the reasons «أُغلق بعد … محاولات بلا ردّ», and the round counter «جولة n من N». The plan builder in 2.6 adds two things to these same steps: WHO takes the attempt (same agent / next agent / agent k) and "in her forced hour".
3. **Three caps exist, not one**: hand limit, the cap on orders in hand WITHOUT a call attempt («بلا محاولة x/y»), and pull speed per hour. Plus «محجوز لك». Keep all three and show them on the pull bar the way the current pull box does.
4. **Queue priority already exists (experimental)**: fresh order first, late no-answer ahead of older new orders, a quota of each agent's pulls for late ones, and «ساعات وضعَي الطابور» / «وضع الذروة (الجديد أول)». The new pull order and forced hours must absorb this into ONE engine with migrated values — never two orderings.
5. **Rule versions and timing exist**: "takes effect now / from the start of the next shift", a pending edit, saved versions with «رجّع», «رجّع الافتراضي», "last save wins", and the list of who may edit. The new rules center keeps all of it; the conflict validator runs on the pending version before it can take effect.
6. **The special-rules engine has more scopes than "general vs. agent"**: four questions — who (all / named agents) · which store / product · when (whole shift / hours, start, number of days) · what changes — with «شوف مين بتمسك», templates, rename, duration, stop-not-delete. Per-agent rules of 2.6 are rows in THIS engine; store / product / source scopes must keep working and must be covered by the conflict validator.
7. **"On duty" is real attendance**: check-in / check-out («سجّل بداية دوامك», «في الدوام منذ …», «أنهي الدوام؟»), employee work hours and rest days. "At least one agent on New" and every rotation must be computed from who is actually checked in, with the single-agent fallback when the other one has not checked in or is on her rest day.
8. **Agents without the pull key** work only on orders transferred to them («الطلب مو إلك …»), and nobody may call or confirm an order held by someone else («الطلب مع … »). All three modes must respect both guards.
9. **Rules are per store** («بهالمتجر») and the country / store switcher changes the scope. Mode, rules and distribution are per store.
10. **Other entry points must use the new engine**: «اسحب الطلب التالي» from the command palette (any screen, same conditions), the «عملك الآن» cards, and the notification types (new order, follow-up, deferred due, high refusal).
11. **Keep on the agent card**: the AI «مساعد التأكيد» (reads the open order and the customer's record, suggests what to say, changes nothing), customer risk level (منخفضة / تحت المراقبة / عالية), ready messages by category (التأكيد، لا يرد، التأجيل …) and language, SMS from the mobile, the phone-extension handling when copying a number, gifts and variants on the order line, the test-order marker, the «% مرتجع» figure.
12. **Keep around the card**: change requests on confirmed orders (edit / cancel / postpone, who decides, «طبّق الآن», shipping-batch lock), issue types, deferral reasons and preferred time slots, the confirmed tab searched one day at a time, attempt filters (ما ردّ مرّة / مرّتين / أكثر), «مين مربوطة بالقواعد», the PWA install prompt and the offline banner («لا شيء يُحفَظ الآن»).
13. **Numbers that depend on today's flow**: «افحص موظفة» counters, team-performance thresholds, employee deduction rules and commission rules. List in Stage 0 every counter the new flow would shift, before changing anything.

## 3. TASK

Deliver in stages. **Do not open a stage before the previous one is approved.**

- **Stage 0 — Discovery (no code).** Run the anti-duplication protocol. Produce the verdict table for: order claim/pull, attempt counter and schedule, special-rules engine and scopes, base numbers, queue priority, call proof, postpone, winback list and distribution, issues, employee work hours, RBAC/permissions screen, audit log, order timeline, scheduler/worker, existing settings switches. List every CONFLICT between the live behaviour, the `crm-oms-guard` contract (e.g. `/confirmation/postponed` vs live `/follow-up`, claim caps 40/120 vs live hand limit 3, issues being moderator-only vs agents raising them) and this prompt. Propose the route map and the migration mapping from every existing setting and switch to the new structure. Stop and wait.
- **Stage 1 — Rules model + validator.** Extend the existing rules engine (general + special scopes) to hold: mode and sub-mode, pull order, no-answer plan, forced blocks, per-agent overrides, winback reasons/discounts, permissions toggles. Server-side conflict validator with a negative test per rule. Initial values = today's live values, so deploying changes no behaviour.
- **Stage 2 — Pull engine.** One decision function used by all modes; hand limit, timeout, forced slots, solo fallback; "why" recorded on every assignment.
- **Stage 3 — Agent screen «شغلي».**
- **Stage 4 — Distribution screen** (list, journey, filters, board, manual mechanisms, override logging, mode switch with audit).
- **Stage 5 — Rules center** (replaces the long `/confirmation/rules` page; nothing is deleted, old rules are migrated).
- **Stage 6 — Winback per-offer discounts and call flow.**
- **Stage 7 — AI mode**, behind its own switch, with the decision log and automatic fallback. Separate approval.

## 4. CONSTRAINTS

- Extend, never fork: no second rules table, scheduler, timeline, permissions screen or winback list if one exists under another name.
- No new core order states; use sub-statuses. `getZone(state)` stays derived. No deletion of orders, rules or financial records — rules are stopped and kept in history.
- Money, prices, discounts, COD and attempt counting are computed and enforced in the service layer only.
- No destructive migration. Every migration ships with a rollback. Existing orders in hand, attempt counters and due times must survive unchanged.
- Nothing hard-coded: every hour, count, duration, discount and reason list comes from the saved rules.
- Rules are bound to turns and roles, not to named people; replacing an agent must not require re-entering rules.
- Arabic UI, RTL, same visual language as the current OMS; sections collapsed by default with one-line summaries; no dense explanatory paragraphs on screen; works on a phone.
- Agents never receive other agents' data in any payload. Customer phone/address rules stay as they are.
- Do not touch landing pages, shipping, finance or inventory beyond reading what this work needs.
- Integrations and keys are configured from the OMS settings UI, not environment variables.
- If anything here contradicts live data or the contract: report, do not resolve.

## 5. OUTPUT FORMAT

For every stage, exactly:
1. Discovery table: `CONCEPT | FOUND AS | FILE PATH | VERDICT`
2. Route map: `path | screen | roles allowed` (when routes change)
3. Files deleted
4. Migration plus rollback
5. Service-layer code and guard functions
6. UI code
7. Tests, including a negative test for every guard and every conflict rule

Then a short Arabic summary for the owner (what changed, what he can now do, what waits for his approval). No commentary between sections.

## 6. QUALITY GATES

- Stage 0 produces zero code and an explicit conflict list.
- Deploying stages 1–2 with migrated values produces identical pull results to today on a replay of the last 7 days of pulls (report any difference before proceeding).
- The validator refuses every conflict in 2.6 with the right scope label; each has a failing-then-passing test.
- At no simulated minute of any saved rule set are all on-duty agents forced away from New.
- An agent token gets 403 on rules, permissions, mode switch, other agents' orders and numbers.
- «لا يرد» cannot be recorded without a call press and the proof seconds — enforced on the server.
- A winback confirmation with a price not equal to a server-computed offer price is rejected.
- Mode switch, manual overrides and rule changes all appear in the audit log with actor and time.
- With one agent on duty nothing blocks: New first, then her forced bucket.
- Every screen matches the reference file's structure for each of the three roles, on desktop and at 400 px width.
- At 390 px: no horizontal scroll on any confirmation screen; the agent can pull, call and record any common outcome without scrolling; pull → call → no-answer is 3 taps; the supervisor sees the first order row within the first screen.
- The call tracker shows call count, start time, elapsed time and the unlock countdown, and every call press is in the contact log.
- With a paired phone the tracker shows the helper's ring and talk seconds and no-answer unlocks from that reading; with an unpaired phone the timer path works exactly as today. No second call-proof route, table or service exists after the change.

## 7. ACTIVATION

Start with Stage 0 only. Open the reference file, inspect the repository by meaning, and return the discovery table, the conflict list, the proposed route map and the settings-migration mapping. Write no code until the owner approves.
