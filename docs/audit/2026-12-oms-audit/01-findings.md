# 01 — Findings

OMS audit of `iahmed30004000-wq/zaki-ai-OSM` at commit `7af334d` (main, 2026-12-10). **136 findings**: 4 حرج (critical) · 46 عالي (high) · 55 متوسط (medium) · 31 منخفض (low).

Nothing here was fixed. Each finding is closed by one step of [02-fix-plan.md](02-fix-plan.md); what needs the owner's ruling first is in [03-decisions-for-ahmad.md](03-decisions-for-ahmad.md).

**This file is the entry**: how the findings were made, the severity scale, and the index of every finding with its severity, its kind of proof and its fix step. The full text of each finding — where, what happens, what should happen, the steps to reproduce, the proof, who is hurt, the independent check and the auditor's fix note — is in one file per area under [findings/](findings/), because a single file of all 136 is over 600 KB, more than GitHub renders:

- [findings/orders.md](findings/orders.md) — Orders and the order window (21)
- [findings/confirmation.md](findings/confirmation.md) — Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد») (10)
- [findings/rules.md](findings/rules.md) — Rules engine and its editor (11)
- [findings/shipping.md](findings/shipping.md) — Shipping: batches, tracking, deliveries, returns (12)
- [findings/inventory.md](findings/inventory.md) — Products, offers and stock (13)
- [findings/finance.md](findings/finance.md) — Finance: commission, statements, wallets, closing, profit (16)
- [findings/intake.md](findings/intake.md) — Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1 (13)
- [findings/storefront.md](findings/storefront.md) — Storefront and landing pages (12)
- [findings/admin.md](findings/admin.md) — Reports, jobs, settings and administration (14)
- [findings/security.md](findings/security.md) — Store walls, permissions and audit trail (10)
- [findings/frontend.md](findings/frontend.md) — Shared frontend kit (4)

## How the findings were made

- **Twelve passes over the code**, one per area (orders, confirmation desk, rules engine, shipping, stock, finance, intake doors, storefront, administration and reports, store walls and permissions, shared frontend) plus the lead's own. Every pass wrote its part of the map first ([00-map.md](00-map.md)).
- **The app was run locally** — docker Postgres 16, all 200 migrations, the repo's seed plus invented data (two countries, two stores, eight roles; every customer is «زبون تجريبي» with an invented number). It was walked with Playwright at 1280px and at 390px: every registered screen as six roles, and a second pass that pressed every button of every screen (see 00-map.md §8). Nothing live was called: not crm.zakiai.io, Coolify, the production database, Meta, a courier, WhatsApp or a model.
- **Every finding carries its proof**, of one of three kinds:
  - *run in the local app* — a Playwright or HTTP script against the local copy, with its output (`proofs/runtime/`);
  - *failing test* — a vitest file that fails on `7af334d` and must pass after the fix (`proofs/<area>/`; they were run from a scratch folder outside the repository and are kept here as text — nothing was added to `src/`);
  - *code read* — file and line, with the steps to reproduce. Every finding that rests on a code read alone was handed to a second, independent reader who was asked to refute it; the verdict is printed under the finding.
- Proof of the 136: 22 run in the local app · 70 by a failing test · 44 by code read (44 of them re-read independently; the rest carry their steps). The lead re-ran every auditor's test file: all failed exactly as claimed (the counts are in [proofs/README.md](proofs/README.md)).
- The backlog (`BACKLOG_P2.md`) was searched for every finding; where an item already describes it, its number (RV…) is printed. A known item is still listed when it belongs to the class this audit was asked to hunt.

## Severity

| Severity | Means |
|---|---|
| **حرج** critical | ordinary daily work silently corrupts an order, money or stock — or the safety net itself is absent |
| **عالي** high | silently wrong under a plausible condition (two people, two tabs, a retry, a common setting), a gap in a store wall on a privileged door, or frequent silent loss of what was typed |
| **متوسط** medium | a wrong report figure, lost typing in a settings form, a rare race, a missing guard of limited harm, a performance risk shown by the code |
| **منخفض** low | cosmetic, rare or latent |

Where the lead's grade differs from the area auditor's, the finding says so and why.

## Language

Findings are written in English with the screen's own Arabic words in «…». Two passes (stock; store walls) were written in Arabic by their auditors; their text is kept as written, under an English title.

## Index

### The four critical and the 46 high

| ID | Sev. | Area | Finding | Fix |
|---|---|---|---|---|
| [A-001](findings/orders.md#a-001) | حرج | orders | The order window decides on the SAVED order while an unsaved edit of «بيانات الطلب» is open: the 3-piece / 50 draft is dropped and the order is confirmed at 1 piece / 25 (order SY1-2026-2283) | [F-01](02-fix-plan.md#f-01) |
| [A-002](findings/orders.md#a-002) | حرج | orders | «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B | [F-02](02-fix-plan.md#f-02) |
| [A-003](findings/orders.md#a-003) | حرج | orders | An unsaved change of the address or the governorate in «معلومات العميل» is dropped by «تأكيد الطلب»: the order is confirmed to the old address | [F-01](02-fix-plan.md#f-01) |
| [A-109](findings/admin.md#a-109) | حرج | admin | The nightly backup never reaches the database: `pg_dump` is given the URL in `PGDATABASE`, which libpq reads as a database NAME | [F-03](02-fix-plan.md#f-03) |
| [A-004](findings/orders.md#a-004) | عالي | orders | A colour changed in «المقاس واللون لكل قطعة» but not saved is dropped by «تأكيد الطلب», and the box silently flips back | [F-01](02-fix-plan.md#f-01) |
| [A-005](findings/orders.md#a-005) | عالي | orders | «حفظ القطع» on one line throws away the unsaved size/colour picks of the other lines, and says «تم الحفظ» | [F-06](02-fix-plan.md#f-06) |
| [A-006](findings/orders.md#a-006) | عالي | orders | A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not | [F-05](02-fix-plan.md#f-05) |
| [A-007](findings/orders.md#a-007) | عالي | orders | After an edit of the lines the order keeps the OLD offer and the OLD «السعر شامل التوصيل» (the delivery fee is added to an offer that includes it, or not added to one that does not) — and the old gift count and cost estimate | [F-10](02-fix-plan.md#f-10) |
| [A-008](findings/orders.md#a-008) | عالي | orders | The manual order door accepts any price, zero included, with no price key and no alert | [F-11](02-fix-plan.md#f-11) |
| [A-009](findings/orders.md#a-009) | عالي | orders | The staff order door takes a product of ANOTHER store: a Syrian order is created on a Jordanian product | [F-11](02-fix-plan.md#f-11) |
| [A-010](findings/orders.md#a-010) | عالي | orders | «انتهت مهلة الطلب … وحاول مجدداً» on «طلب سريع جديد»: the second press is a second order (the browser form sends no Idempotency-Key) | [F-04](02-fix-plan.md#f-04) |
| [A-022](findings/confirmation.md#a-022) | عالي | confirmation | Her own autosave and her own outcome press race on one version: the typed field is lost silently, or the outcome is refused «عدّله شخص آخر» | [F-13](02-fix-plan.md#f-13) |
| [A-023](findings/confirmation.md#a-023) | عالي | confirmation | «رجّعه للطابور» / «للطابور» on «التوزيع» turns a postponed order into NEW: it is no longer «مؤجل» and the next pull can deal it before the customer's date | [F-14](02-fix-plan.md#f-14) |
| [A-032](findings/rules.md#a-032) | عالي | rules | «احفظ» in the editor silently puts back a switch that was flipped after the page was read | [F-15](02-fix-plan.md#f-15) |
| [A-033](findings/rules.md#a-033) | عالي | rules | `confirmation.rules_edit` alone moves the win-back and editor switches through the document door | [F-15](02-fix-plan.md#f-15) |
| [A-034](findings/rules.md#a-034) | عالي | rules | «ابدأ تجربة» then «احفظ»: the experiment and its day rules are erased; a cancelled one comes back RUNNING | [F-15](02-fix-plan.md#f-15) |
| [A-043](findings/shipping.md#a-043) | عالي | shipping | After «احذف الدفعة», every «إنشاء شحنة» that needs a new batch answers 409 | [F-16](02-fix-plan.md#f-16) |
| [A-044](findings/shipping.md#a-044) | عالي | shipping | «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word | [F-18](02-fix-plan.md#f-18) |
| [A-045](findings/shipping.md#a-045) | عالي | shipping | «إنشاء شحنة» writes a new courier, fee and COD and keeps the old waybill seal and the hand-typed barcode | [F-17](02-fix-plan.md#f-17) |
| [A-046](findings/shipping.md#a-046) | عالي | shipping | The order window changes «شركة التوصيل» of a parcel that is on another courier's trolley, or already with him | [F-17](02-fix-plan.md#f-17) |
| [A-047](findings/shipping.md#a-047) | عالي | shipping | «تحويل» away from a مندوب is one unconditional write that keeps his fee and his waybill | [F-17](02-fix-plan.md#f-17) |
| [A-048](findings/shipping.md#a-048) | عالي | shipping | «إغلاق الشحنة — سُلّمت للشركة» stamps what is on the trolley at the press, not what she counted | [F-19](02-fix-plan.md#f-19) |
| [A-049](findings/shipping.md#a-049) | عالي | shipping | A delivery or a return recorded at the ops desks tells no installed app and queues no conversion | [F-20](02-fix-plan.md#f-20) |
| [A-055](findings/inventory.md#a-055) | عالي | inventory | «حذف المنتج» deletes the image files before it refuses, and deletes a product that holds stock or was sold as an add-on (its batches, its ledger and the add-on lines go with it by CASCADE) | [F-22](02-fix-plan.md#f-22) |
| [A-056](findings/inventory.md#a-056) | عالي | inventory | «حفظ المقاسات والألوان» writes every combination's count as the screen loaded it: any save (a price, a SKU, a name) puts back the pieces delivered meanwhile, or wipes what came back | [F-21](02-fix-plan.md#f-21) |
| [A-057](findings/inventory.md#a-057) | عالي | inventory | The count sheet: «احفظ العدّ» and «سلّم الجرد» send every box as it was loaded when the sheet opened, and overwrite what another keeper counted since | [F-21](02-fix-plan.md#f-21) |
| [A-058](findings/inventory.md#a-058) | عالي | inventory | «جرد مخزون» (a store not distributed over warehouses): the screen shows «المتاح في النظام» and «الفرق الذي سيُسجَّل» from a list loaded when the page opened, and the door applies another difference to a newer figure | [F-21](02-fix-plan.md#f-21) |
| [A-059](findings/inventory.md#a-059) | عالي | inventory | «عروض المنتج»: the «تعديل» form holds a whole copy of the offer while the row's buttons stay live — «حفظ العرض» puts a paused offer back on sale and undoes «الافتراضي» and the order of the rows | [F-23](02-fix-plan.md#f-23) |
| [A-060](findings/inventory.md#a-060) | عالي | inventory | The «ينتهي العرض» box is never sent: the seller sets an end date and the offer keeps selling after it | [F-23](02-fix-plan.md#f-23) |
| [A-068](findings/finance.md#a-068) | عالي | finance | The nightly commission accrual re-reads the same 500 delivered orders for ever; once a store holds 500 delivered orders that no rule pays, no new order earns commission | [F-07](02-fix-plan.md#f-07) |
| [A-069](findings/finance.md#a-069) | عالي | finance | A row of a FILE statement keeps the figures of the moment «طابق» was pressed: the close asks «من يتحمّل الفرق؟» for a difference that no longer exists, and a clean row settles a parcel that came back | [F-24](02-fix-plan.md#f-24) |
| [A-070](findings/finance.md#a-070) | عالي | finance | «صرف» exists only on the table of the CURRENT month: commission that became payable after its month ended cannot be paid until the same person has a payable in the new month | [F-25](02-fix-plan.md#f-25) |
| [A-071](findings/finance.md#a-071) | عالي | finance | «عمولات الشهر الحالي» adds up only the newest 1000 entries of the whole company | [F-25](02-fix-plan.md#f-25) |
| [A-072](findings/finance.md#a-072) | عالي | finance | The commission table adds JOD and USD (and every store) into one number and prints it with the viewer's country currency | [F-25](02-fix-plan.md#f-25) |
| [A-073](findings/finance.md#a-073) | عالي | finance | A tier («شرائح» / period) commission is accrued every hour and can never become payable | [F-26](02-fix-plan.md#f-26) |
| [A-074](findings/finance.md#a-074) | عالي | finance | «قيد عكسي» on the wallet screen reverses the money of a hand collection, a statement receipt, a payslip or a commission payout and leaves their owners as they were | [F-27](02-fix-plan.md#f-27) |
| [A-084](findings/intake.md#a-084) | عالي | intake | WhatsApp inbox: an answer that comes back late is written into whichever conversation is open NOW | [F-28](02-fix-plan.md#f-28) |
| [A-085](findings/intake.md#a-085) | عالي | intake | «رسائل اللاندينج»: one reply box for every conversation — what was typed for one customer sits under the next one and is sent to him | [F-28](02-fix-plan.md#f-28) |
| [A-086](findings/intake.md#a-086) | عالي | intake | Zaki Pages order door: the cart's automatic order is ended «الزبون طلب بنفسه» BEFORE the customer's own order is taken — a refusal after the form leaves no order | [F-29](02-fix-plan.md#f-29) |
| [A-087](findings/intake.md#a-087) | عالي | intake | the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes | [F-30](02-fix-plan.md#f-30) |
| [A-088](findings/intake.md#a-088) | عالي | intake | an inbound order message the database could not store is called a «duplicate», answered 200, and is gone | [F-31](02-fix-plan.md#f-31) |
| [A-089](findings/intake.md#a-089) | عالي | intake | the open WhatsApp conversation never refreshes by itself: a customer's new message is not drawn until she presses the row again | [F-28](02-fix-plan.md#f-28) |
| [A-097](findings/storefront.md#a-097) | عالي | storefront | A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active | [F-32](02-fix-plan.md#f-32) |
| [A-110](findings/admin.md#a-110) | عالي | admin | «الحملات»: «أُنفق» is the campaign's spend since it began, set against the orders of the chosen period — and the screen opens on «اليوم» | [F-34](02-fix-plan.md#f-34) |
| [A-111](findings/admin.md#a-111) | عالي | admin | Spend pulled from the ad platform is in the ad ACCOUNT's currency, but is stored, labelled and subtracted as the STORE's currency | [F-34](02-fix-plan.md#f-34) |
| [A-112](findings/admin.md#a-112) | عالي | admin | Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens | [F-09](02-fix-plan.md#f-09) |
| [A-123](findings/security.md#a-123) | عالي | security | The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules | [F-08](02-fix-plan.md#f-08) |
| [A-124](findings/security.md#a-124) | عالي | security | «رسائل اللاندينج»: the staff doors list and answer the conversations of every store and country of the company; the store she stands in is never asked | [F-12](02-fix-plan.md#f-12) |
| [A-125](findings/security.md#a-125) | عالي | security | A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id | [F-12](02-fix-plan.md#f-12) |
| [A-126](findings/security.md#a-126) | عالي | security | A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it | [F-12](02-fix-plan.md#f-12) |

### All 136, by area

**Orders and the order window** — 21 (3 حرج · 7 عالي · 7 متوسط · 4 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-001](findings/orders.md#a-001) | حرج | The order window decides on the SAVED order while an unsaved edit of «بيانات الطلب» is open: the 3-piece / 50 draft is dropped and the order is confirmed at 1 piece / 25 (order SY1-2026-2283) | run in the local app + failing test | [F-01](02-fix-plan.md#f-01) |
| [A-002](findings/orders.md#a-002) | حرج | «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B | run in the local app + failing test | [F-02](02-fix-plan.md#f-02) |
| [A-003](findings/orders.md#a-003) | حرج | An unsaved change of the address or the governorate in «معلومات العميل» is dropped by «تأكيد الطلب»: the order is confirmed to the old address | run in the local app | [F-01](02-fix-plan.md#f-01) |
| [A-004](findings/orders.md#a-004) | عالي | A colour changed in «المقاس واللون لكل قطعة» but not saved is dropped by «تأكيد الطلب», and the box silently flips back | run in the local app | [F-01](02-fix-plan.md#f-01) |
| [A-005](findings/orders.md#a-005) | عالي | «حفظ القطع» on one line throws away the unsaved size/colour picks of the other lines, and says «تم الحفظ» | failing test | [F-06](02-fix-plan.md#f-06) |
| [A-006](findings/orders.md#a-006) | عالي | A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not | run in the local app + code read | [F-05](02-fix-plan.md#f-05) |
| [A-007](findings/orders.md#a-007) | عالي | After an edit of the lines the order keeps the OLD offer and the OLD «السعر شامل التوصيل» (the delivery fee is added to an offer that includes it, or not added to one that does not) — and the old gift count and cost estimate | run in the local app + code read | [F-10](02-fix-plan.md#f-10) |
| [A-008](findings/orders.md#a-008) | عالي | The manual order door accepts any price, zero included, with no price key and no alert | run in the local app | [F-11](02-fix-plan.md#f-11) |
| [A-009](findings/orders.md#a-009) | عالي | The staff order door takes a product of ANOTHER store: a Syrian order is created on a Jordanian product | run in the local app | [F-11](02-fix-plan.md#f-11) |
| [A-010](findings/orders.md#a-010) | عالي | «انتهت مهلة الطلب … وحاول مجدداً» on «طلب سريع جديد»: the second press is a second order (the browser form sends no Idempotency-Key) | run in the local app + failing test | [F-04](02-fix-plan.md#f-04) |
| [A-011](findings/orders.md#a-011) | متوسط | after the arrows the edit lock is released for the wrong order: the order she edited stays locked up to 5 minutes, and the first one stays locked while she walks the list | failing test + code read | [F-02](02-fix-plan.md#f-02) |
| [A-012](findings/orders.md#a-012) | متوسط | «بيانات التتبع» remembers a courier she picked and cancelled (or picked on the previous order) and assigns it on the next «حفظ»; «— بدون —» cannot be chosen | code read (independently re-read: confirmed) | [F-17](02-fix-plan.md#f-17) |
| [A-013](findings/orders.md#a-013) | متوسط | the decision on a change request is written by id alone, not «where it is still pending» | failing test | [F-49](02-fix-plan.md#f-49) |
| [A-014](findings/orders.md#a-014) | متوسط | «ملاحظات داخلية»: Enter twice writes the note twice | failing test | [F-49](02-fix-plan.md#f-49) |
| [A-015](findings/orders.md#a-015) | متوسط | one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question | run in the local app + failing test | [F-35](02-fix-plan.md#f-35) |
| [A-016](findings/orders.md#a-016) | متوسط | «الطلبات»: the rows ticked for printing or export are un-ticked by the list's own refresh (every 30 seconds, and each time she comes back to the window) | failing test | [F-49](02-fix-plan.md#f-49) |
| [A-017](findings/orders.md#a-017) | متوسط | The product list behind «طلب سريع جديد» and the lines editor is empty for the whole visit after one failed read — or after the dialog was merely closed before the catalogue answered | failing test | [F-49](02-fix-plan.md#f-49) |
| [A-018](findings/orders.md#a-018) | منخفض | an override that takes an order off «مؤكَّد» keeps its reserved stock, and its lines can then be edited through neither door | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |
| [A-019](findings/orders.md#a-019) | منخفض | A change request raised by somebody who may decide it is stored «APPROVED — طُبِّق مباشرةً» before anything is applied | run in the local app | [F-49](02-fix-plan.md#f-49) |
| [A-020](findings/orders.md#a-020) | منخفض | A note typed in «ملاحظات داخلية» but not added is not saved by a decision, and one order window fires about seventeen reads (the governorates four times) | run in the local app | [F-48](02-fix-plan.md#f-48) |
| [A-021](findings/orders.md#a-021) | منخفض | «رسوم التوصيل ($)» is written in dollars in every store, its help line prints an old measurement, and the money boxes step by 0.01 in a JOD store | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |

**Confirmation desk («شغلي», «التوزيع», «متابعة التأكيد»)** — 10 (2 عالي · 5 متوسط · 3 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-022](findings/confirmation.md#a-022) | عالي | Her own autosave and her own outcome press race on one version: the typed field is lost silently, or the outcome is refused «عدّله شخص آخر» | failing test | [F-13](02-fix-plan.md#f-13) |
| [A-023](findings/confirmation.md#a-023) | عالي | «رجّعه للطابور» / «للطابور» on «التوزيع» turns a postponed order into NEW: it is no longer «مؤجل» and the next pull can deal it before the customer's date | failing test | [F-14](02-fix-plan.md#f-14) |
| [A-024](findings/confirmation.md#a-024) | متوسط | A postponement to today is sent as 10:00 of today: always refused after ten, although the date field offers today | failing test | [F-14](02-fix-plan.md#f-14) |
| [A-025](findings/confirmation.md#a-025) | متوسط | «تأجيل» / «متابعة» / «العميل رفض»: the panel closes before the door answers, so a refusal throws away what she chose | failing test | [F-13](02-fix-plan.md#f-13) |
| [A-026](findings/confirmation.md#a-026) | متوسط | The «تعديل الطلب» panel follows her to the next order, even one whose edit is shut | failing test | [F-13](02-fix-plan.md#f-13) |
| [A-027](findings/confirmation.md#a-027) | متوسط | An order that is no longer hers stays on her screen: a refused press does not re-read the desk, and the desk has no timer | failing test | [F-13](02-fix-plan.md#f-13) |
| [A-028](findings/confirmation.md#a-028) | متوسط | The desk door reads up to 500 held orders with every relation on every load | code read (independently re-read: confirmed) | [F-48](02-fix-plan.md#f-48) |
| [A-029](findings/confirmation.md#a-029) | منخفض | The seven counters of «التوزيع» count a returned parcel's replacement twice once it is «لا رد» or «مؤجل» | failing test | [F-49](02-fix-plan.md#f-49) |
| [A-030](findings/confirmation.md#a-030) | منخفض | «التوزيع»: the list and the board never refresh by themselves; the strip above them does | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |
| [A-031](findings/confirmation.md#a-031) | منخفض | «اسحب الطلب التالي» in the palette (Ctrl+K) has no busy guard: Enter twice sends two pulls | failing test | [F-49](02-fix-plan.md#f-49) |

**Rules engine and its editor** — 11 (3 عالي · 7 متوسط · 1 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-032](findings/rules.md#a-032) | عالي | «احفظ» in the editor silently puts back a switch that was flipped after the page was read | failing test | [F-15](02-fix-plan.md#f-15) |
| [A-033](findings/rules.md#a-033) | عالي | `confirmation.rules_edit` alone moves the win-back and editor switches through the document door | failing test | [F-15](02-fix-plan.md#f-15) |
| [A-034](findings/rules.md#a-034) | عالي | «ابدأ تجربة» then «احفظ»: the experiment and its day rules are erased; a cancelled one comes back RUNNING | failing test | [F-15](02-fix-plan.md#f-15) |
| [A-035](findings/rules.md#a-035) | متوسط | «حمّل القواعد الافتراضية» throws away the unsaved draft without a word | failing test | [F-15](02-fix-plan.md#f-15) |
| [A-036](findings/rules.md#a-036) | متوسط | the conversion of an order the duplicates rule cancelled is still queued and sent to the ad platform | failing test | [F-36](02-fix-plan.md#f-36) |
| [A-037](findings/rules.md#a-037) | متوسط | a «keep one» duplicates rule with no «مرحلة» chip makes «جرّب على أمس» answer 500 and loses the import's decision | failing test | [F-36](02-fix-plan.md#f-36) |
| [A-038](findings/rules.md#a-038) | متوسط | a rule that pulls nothing cannot be edited in «الخصائص»; the list policy's two numbers have no screen | failing test | [F-36](02-fix-plan.md#f-36) |
| [A-039](findings/rules.md#a-039) | متوسط | «شغّل/طفّي قاعدة» and «بدّل الخطة» are read from a rule whose own conditions are false | failing test | [F-36](02-fix-plan.md#f-36) |
| [A-040](findings/rules.md#a-040) | متوسط | typing below the engine draft is lost on «بسيط ⇄ محترف», on closing the drawer, on a turned phone, on leaving | failing test | [F-15](02-fix-plan.md#f-15) |
| [A-041](findings/rules.md#a-041) | متوسط | a night window on a named day («الخميس 22:00 → 02:00») runs on the wrong small hours | failing test | [F-36](02-fix-plan.md#f-36) |
| [A-042](findings/rules.md#a-042) | منخفض | outside the hours of the owner's list-policy rule the job runs the old 3 days / one shift | failing test | [F-36](02-fix-plan.md#f-36) |

**Shipping: batches, tracking, deliveries, returns** — 12 (7 عالي · 3 متوسط · 2 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-043](findings/shipping.md#a-043) | عالي | After «احذف الدفعة», every «إنشاء شحنة» that needs a new batch answers 409 | failing test | [F-16](02-fix-plan.md#f-16) |
| [A-044](findings/shipping.md#a-044) | عالي | «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word | failing test | [F-18](02-fix-plan.md#f-18) |
| [A-045](findings/shipping.md#a-045) | عالي | «إنشاء شحنة» writes a new courier, fee and COD and keeps the old waybill seal and the hand-typed barcode | failing test | [F-17](02-fix-plan.md#f-17) |
| [A-046](findings/shipping.md#a-046) | عالي | The order window changes «شركة التوصيل» of a parcel that is on another courier's trolley, or already with him | failing test | [F-17](02-fix-plan.md#f-17) |
| [A-047](findings/shipping.md#a-047) | عالي | «تحويل» away from a مندوب is one unconditional write that keeps his fee and his waybill | failing test | [F-17](02-fix-plan.md#f-17) |
| [A-048](findings/shipping.md#a-048) | عالي | «إغلاق الشحنة — سُلّمت للشركة» stamps what is on the trolley at the press, not what she counted | code read (independently re-read: confirmed) | [F-19](02-fix-plan.md#f-19) |
| [A-049](findings/shipping.md#a-049) | عالي | A delivery or a return recorded at the ops desks tells no installed app and queues no conversion | code read (independently re-read: confirmed) | [F-20](02-fix-plan.md#f-20) |
| [A-050](findings/shipping.md#a-050) | متوسط | The returns desk's door receives any order of the store, in any state | failing test | [F-19](02-fix-plan.md#f-19) |
| [A-051](findings/shipping.md#a-051) | متوسط | «استلام الكل» receives what entered the list after she counted | code read (independently re-read: corrected) | [F-19](02-fix-plan.md#f-19) |
| [A-052](findings/shipping.md#a-052) | متوسط | The single «استلم» / «رفض / ملغى» door takes no row lock | failing test | [F-19](02-fix-plan.md#f-19) |
| [A-053](findings/shipping.md#a-053) | منخفض | The batch PATCH still rewrites the batch's courier, and answers every unnamed error «حدث خطأ داخلي» | code read (independently re-read: corrected) | [F-19](02-fix-plan.md#f-19) |
| [A-054](findings/shipping.md#a-054) | منخفض | «أقرّ بالتنبيه وأتابع» stays ticked when the list reloads with another warning | code read (independently re-read: confirmed) | [F-19](02-fix-plan.md#f-19) |

**Products, offers and stock** — 13 (6 عالي · 3 متوسط · 4 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-055](findings/inventory.md#a-055) | عالي | «حذف المنتج» deletes the image files before it refuses, and deletes a product that holds stock or was sold as an add-on (its batches, its ledger and the add-on lines go with it by CASCADE) | failing test | [F-22](02-fix-plan.md#f-22) |
| [A-056](findings/inventory.md#a-056) | عالي | «حفظ المقاسات والألوان» writes every combination's count as the screen loaded it: any save (a price, a SKU, a name) puts back the pieces delivered meanwhile, or wipes what came back | failing test | [F-21](02-fix-plan.md#f-21) |
| [A-057](findings/inventory.md#a-057) | عالي | The count sheet: «احفظ العدّ» and «سلّم الجرد» send every box as it was loaded when the sheet opened, and overwrite what another keeper counted since | failing test | [F-21](02-fix-plan.md#f-21) |
| [A-058](findings/inventory.md#a-058) | عالي | «جرد مخزون» (a store not distributed over warehouses): the screen shows «المتاح في النظام» and «الفرق الذي سيُسجَّل» from a list loaded when the page opened, and the door applies another difference to a newer figure | code read (independently re-read: confirmed) | [F-21](02-fix-plan.md#f-21) |
| [A-059](findings/inventory.md#a-059) | عالي | «عروض المنتج»: the «تعديل» form holds a whole copy of the offer while the row's buttons stay live — «حفظ العرض» puts a paused offer back on sale and undoes «الافتراضي» and the order of the rows | failing test | [F-23](02-fix-plan.md#f-23) |
| [A-060](findings/inventory.md#a-060) | عالي | The «ينتهي العرض» box is never sent: the seller sets an end date and the offer keeps selling after it | code read (independently re-read: confirmed) | [F-23](02-fix-plan.md#f-23) |
| [A-061](findings/inventory.md#a-061) | متوسط | «حركات المخزون» shows the newest 100 movements only with no way to the older ones, and the product page's link «سجل حركات هذا المخزون» opens the whole ledger unfiltered | code read (independently re-read: confirmed) | [F-48](02-fix-plan.md#f-48) |
| [A-062](findings/inventory.md#a-062) | متوسط | `GET /api/production` sends the cost of every batch to a holder of `production.view` who does not hold `costs.view` | code read (independently re-read: confirmed) | [F-12](02-fix-plan.md#f-12) |
| [A-063](findings/inventory.md#a-063) | متوسط | «أرصدة المخزون», «المنتجات» and «التصنيع» read every batch ever written for the store on every load, with no pages — and a return writes a new batch per line | code read (independently re-read: confirmed) | [F-48](02-fix-plan.md#f-48) |
| [A-064](findings/inventory.md#a-064) | منخفض | A store not distributed over warehouses: a delivery reads a size's count and writes it back as an absolute number with no lock — a return or a «المقاسات والألوان» save that lands between the two statements is lost | code read (independently re-read: partly) | [F-21](02-fix-plan.md#f-21) |
| [A-065](findings/inventory.md#a-065) | منخفض | The product image gallery on a phone: «تعيين كرئيسية / تحريك / حذف» are invisible over the thumbnail yet take the touch, and no result of any of them is checked | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |
| [A-066](findings/inventory.md#a-066) | منخفض | Product edit: the SKU is checked for a duplicate across the whole company while the rule and the create door are per store, and `status` is written as whatever text arrives | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |
| [A-067](findings/inventory.md#a-067) | منخفض | «رموز الأصالة» and «باركود المنتجات»: the list is cut at 500 with no pages and no server search — what lies beyond can be neither seen nor deleted from the screen | code read (independently re-read: confirmed) | [F-48](02-fix-plan.md#f-48) |

**Finance: commission, statements, wallets, closing, profit** — 16 (7 عالي · 5 متوسط · 4 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-068](findings/finance.md#a-068) | عالي | The nightly commission accrual re-reads the same 500 delivered orders for ever; once a store holds 500 delivered orders that no rule pays, no new order earns commission | failing test | [F-07](02-fix-plan.md#f-07) |
| [A-069](findings/finance.md#a-069) | عالي | A row of a FILE statement keeps the figures of the moment «طابق» was pressed: the close asks «من يتحمّل الفرق؟» for a difference that no longer exists, and a clean row settles a parcel that came back | failing test | [F-24](02-fix-plan.md#f-24) |
| [A-070](findings/finance.md#a-070) | عالي | «صرف» exists only on the table of the CURRENT month: commission that became payable after its month ended cannot be paid until the same person has a payable in the new month | failing test | [F-25](02-fix-plan.md#f-25) |
| [A-071](findings/finance.md#a-071) | عالي | «عمولات الشهر الحالي» adds up only the newest 1000 entries of the whole company | failing test | [F-25](02-fix-plan.md#f-25) |
| [A-072](findings/finance.md#a-072) | عالي | The commission table adds JOD and USD (and every store) into one number and prints it with the viewer's country currency | failing test | [F-25](02-fix-plan.md#f-25) |
| [A-073](findings/finance.md#a-073) | عالي | A tier («شرائح» / period) commission is accrued every hour and can never become payable | failing test | [F-26](02-fix-plan.md#f-26) |
| [A-074](findings/finance.md#a-074) | عالي | «قيد عكسي» on the wallet screen reverses the money of a hand collection, a statement receipt, a payslip or a commission payout and leaves their owners as they were | code read (independently re-read: confirmed) | [F-27](02-fix-plan.md#f-27) |
| [A-075](findings/finance.md#a-075) | متوسط | An expense paid from a wallet of another currency is subtracted from the store's profit as if it were the store's currency | code read (independently re-read: confirmed) | [F-38](02-fix-plan.md#f-38) |
| [A-076](findings/finance.md#a-076) | متوسط | The daily closing reads the UTC day: the two-hands rule misses the approver's own movement between 00:00 and 03:00 local, blocks her for a movement of the next local day, and a count is accepted for any date | failing test | [F-37](02-fix-plan.md#f-37) |
| [A-077](findings/finance.md#a-077) | متوسط | A count that lands with the approval rewrites the figures of an APPROVED closing | failing test | [F-37](02-fix-plan.md#f-37) |
| [A-078](findings/finance.md#a-078) | متوسط | «سجّل مصروفاً» and the hand movement carry no key of the press: a retry after a lost answer writes the expense and the wallet movement twice | failing test | [F-38](02-fix-plan.md#f-38) |
| [A-079](findings/finance.md#a-079) | متوسط | «الأرباح» count a partial delivery at the order's whole price and whole cost until a courier statement writes the money | run in the local app | [F-39](02-fix-plan.md#f-39) |
| [A-080](findings/finance.md#a-080) | منخفض | The commission screen swallows a failed totals read and draws «—» with no word of why; the reads it depends on load every order of the store that is not refused or cancelled | code read (independently re-read: partly) | [F-25](02-fix-plan.md#f-25) |
| [A-081](findings/finance.md#a-081) | منخفض | After «تراجع عن التسليم» and a real second delivery the order's profit line misses its commission, and the reversed original entry can be promoted | code read (independently re-read: partly) | [F-50](02-fix-plan.md#f-50) |
| [A-082](findings/finance.md#a-082) | منخفض | `PATCH /api/orders/[id]/finance` has no screen, moves an order out of SETTLED with no wallet movement, and a hand-collected order can then be collected a second time | code read (independently re-read: partly) | [F-50](02-fix-plan.md#f-50) |
| [A-083](findings/finance.md#a-083) | منخفض | Two pages open on a key their own read does not accept | code read (independently re-read: partly) | [F-25](02-fix-plan.md#f-25) |

**Order intake doors: WhatsApp, landing chats, Telegram, Zaki Pages, API v1** — 13 (6 عالي · 6 متوسط · 1 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-084](findings/intake.md#a-084) | عالي | WhatsApp inbox: an answer that comes back late is written into whichever conversation is open NOW | failing test | [F-28](02-fix-plan.md#f-28) |
| [A-085](findings/intake.md#a-085) | عالي | «رسائل اللاندينج»: one reply box for every conversation — what was typed for one customer sits under the next one and is sent to him | failing test | [F-28](02-fix-plan.md#f-28) |
| [A-086](findings/intake.md#a-086) | عالي | Zaki Pages order door: the cart's automatic order is ended «الزبون طلب بنفسه» BEFORE the customer's own order is taken — a refusal after the form leaves no order | failing test | [F-29](02-fix-plan.md#f-29) |
| [A-087](findings/intake.md#a-087) | عالي | the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes | failing test | [F-30](02-fix-plan.md#f-30) |
| [A-088](findings/intake.md#a-088) | عالي | an inbound order message the database could not store is called a «duplicate», answered 200, and is gone | failing test | [F-31](02-fix-plan.md#f-31) |
| [A-089](findings/intake.md#a-089) | عالي | the open WhatsApp conversation never refreshes by itself: a customer's new message is not drawn until she presses the row again | failing test | [F-28](02-fix-plan.md#f-28) |
| [A-090](findings/intake.md#a-090) | متوسط | the bot confirms on the older «yes» when the customer wrote again while the model was thinking | failing test | [F-30](02-fix-plan.md#f-30) |
| [A-091](findings/intake.md#a-091) | متوسط | `Idempotency-Key` at `/api/v1`: a retry after the answer could not be stored makes a second order; a claim left by a stopped process blocks its key for ever | failing test | [F-40](02-fix-plan.md#f-40) |
| [A-092](findings/intake.md#a-092) | متوسط | the systems door takes an order whose goods are worth nothing | failing test | [F-11](02-fix-plan.md#f-11) |
| [A-093](findings/intake.md#a-093) | متوسط | when the server cannot read the visitor's address, all visitors of the public order doors are ONE visitor: ten orders in ten minutes for everybody | failing test | [F-40](02-fix-plan.md#f-40) |
| [A-094](findings/intake.md#a-094) | متوسط | one hanging app endpoint holds the only worker loop: every other job waits behind «deliver-app-events» | code read (independently re-read: confirmed) | [F-40](02-fix-plan.md#f-40) |
| [A-095](findings/intake.md#a-095) | متوسط | a collision on the order number is retried inside the transaction Postgres has already aborted — systems door, Telegram door, AI intake | code read (independently re-read: confirmed) | [F-40](02-fix-plan.md#f-40) |
| [A-096](findings/intake.md#a-096) | منخفض | a WhatsApp message delivered late moves the conversation's «last message» and the 24-hour window backwards | code read (independently re-read: confirmed) | [F-40](02-fix-plan.md#f-40) |

**Storefront and landing pages** — 12 (1 عالي · 8 متوسط · 3 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-097](findings/storefront.md#a-097) | عالي | A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active | run in the local app + failing test | [F-32](02-fix-plan.md#f-32) |
| [A-098](findings/storefront.md#a-098) | متوسط | An order loses its campaign whenever it is not sent from the very address the ad opened | failing test | [F-41](02-fix-plan.md#f-41) |
| [A-099](findings/storefront.md#a-099) | متوسط | The receipt after the order prints the page's price, not the amount the order was taken at | failing test | [F-32](02-fix-plan.md#f-32) |
| [A-100](findings/storefront.md#a-100) | متوسط | One withdrawn product (or one ended offer) locks the whole cart, and the page cannot say which line | failing test | [F-42](02-fix-plan.md#f-42) |
| [A-101](findings/storefront.md#a-101) | متوسط | «إلغاء النشر» on the page's own screen takes a live page down with one press and no question | failing test | [F-43](02-fix-plan.md#f-43) |
| [A-102](findings/storefront.md#a-102) | متوسط | The editor calls text typed during a save «saved», and it has no guard on leaving | failing test | [F-43](02-fix-plan.md#f-43) |
| [A-103](findings/storefront.md#a-103) | متوسط | Changing the slug of a published page kills the old address, and the screen only says «تم الحفظ» | code read (independently re-read: confirmed) | [F-43](02-fix-plan.md#f-43) |
| [A-104](findings/storefront.md#a-104) | متوسط | A lost or slow answer turns a taken order into an error on retry: no receipt, no Purchase, the cart stays full | code read (independently re-read: confirmed) | [F-32](02-fix-plan.md#f-32) |
| [A-105](findings/storefront.md#a-105) | متوسط | Public images are resized on every request: no stored variant, no ETag, no limit | code read (independently re-read: confirmed) | [F-44](02-fix-plan.md#f-44) |
| [A-106](findings/storefront.md#a-106) | منخفض | The cached landing page can stay stale for longer than «a minute», and some changes never refresh it | code read (independently re-read: confirmed) | [F-44](02-fix-plan.md#f-44) |
| [A-107](findings/storefront.md#a-107) | منخفض | The shelf's «من …» price ignores the offer's discount, so it differs from what the door charges | failing test | [F-42](02-fix-plan.md#f-42) |
| [A-108](findings/storefront.md#a-108) | منخفض | The landing-pages list shows the newest 100 pages of a store and says nothing about the rest | code read (independently re-read: confirmed) | [F-43](02-fix-plan.md#f-43) |

**Reports, jobs, settings and administration** — 14 (1 حرج · 3 عالي · 9 متوسط · 1 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-109](findings/admin.md#a-109) | حرج | The nightly backup never reaches the database: `pg_dump` is given the URL in `PGDATABASE`, which libpq reads as a database NAME | run in the local app + failing test | [F-03](02-fix-plan.md#f-03) |
| [A-110](findings/admin.md#a-110) | عالي | «الحملات»: «أُنفق» is the campaign's spend since it began, set against the orders of the chosen period — and the screen opens on «اليوم» | failing test | [F-34](02-fix-plan.md#f-34) |
| [A-111](findings/admin.md#a-111) | عالي | Spend pulled from the ad platform is in the ad ACCOUNT's currency, but is stored, labelled and subtracted as the STORE's currency | code read (independently re-read: confirmed) | [F-34](02-fix-plan.md#f-34) |
| [A-112](findings/admin.md#a-112) | عالي | Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens | failing test | [F-09](02-fix-plan.md#f-09) |
| [A-113](findings/admin.md#a-113) | متوسط | «ملخّص اليوم» is the last 90 days of every store, with different currencies added together, and is sent to the model as «لليوم» | failing test | [F-34](02-fix-plan.md#f-34) |
| [A-114](findings/admin.md#a-114) | متوسط | «اليوم», «أمس» and every picked day are cut at the server's midnight (UTC), three hours after the store's: the dashboard, the «تاريخ الطلب» filter with its counters and arrows, and «أكّدتها اليوم» on «شغلي» | failing test + code read | [F-33](02-fix-plan.md#f-33) |
| [A-115](findings/admin.md#a-115) | متوسط | «اليوم» and «غداً» are taken from the UTC date on 15 client lines: between 00:00 and 03:00 store time «بكرة» is today and yesterday can be picked | code read (independently re-read: confirmed) | [F-33](02-fix-plan.md#f-33) |
| [A-116](findings/admin.md#a-116) | متوسط | Every page throws a React hydration error for browsers in Damascus or Amman: the watermark prints the local clock on the server (UTC) and on the client | run in the local app | [F-33](02-fix-plan.md#f-33) |
| [A-117](findings/admin.md#a-117) | متوسط | A job with a clock time that fails, or is killed mid-run by a deploy, is not tried again until the same hour tomorrow | failing test | [F-45](02-fix-plan.md#f-45) |
| [A-118](findings/admin.md#a-118) | متوسط | The morning reminder of postponed orders goes silent once a store holds 200 old postponed orders | failing test | [F-45](02-fix-plan.md#f-45) |
| [A-119](findings/admin.md#a-119) | متوسط | Settings cards, a landing page and the store's look save the whole object with no version: two people — or two windows — silently undo each other | code read (independently re-read: confirmed) | [F-46](02-fix-plan.md#f-46) |
| [A-120](findings/admin.md#a-120) | متوسط | The assistant's doors run the heaviest report on every question, outside the reports lane, and one of them reads every customer of the store | code read (independently re-read: confirmed) | [F-48](02-fix-plan.md#f-48) |
| [A-121](findings/admin.md#a-121) | متوسط | «إيقاف مؤقت» on a store acts on one press, with no question and no word: the shop's public page and the Zaki Pages order door go down | run in the local app | [F-43](02-fix-plan.md#f-43) |
| [A-122](findings/admin.md#a-122) | منخفض | «البلدان والمتاجر»: a refused «المنطقة الزمنية» / «بادئة البلد» stays in its box as if saved, and two quick presses on «أيام العطلة» lose the first | code read (independently re-read: confirmed) | [F-46](02-fix-plan.md#f-46) |

**Store walls, permissions and audit trail** — 10 (4 عالي · 1 متوسط · 5 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-123](findings/security.md#a-123) | عالي | The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules | run in the local app + failing test + code read | [F-08](02-fix-plan.md#f-08) |
| [A-124](findings/security.md#a-124) | عالي | «رسائل اللاندينج»: the staff doors list and answer the conversations of every store and country of the company; the store she stands in is never asked | failing test | [F-12](02-fix-plan.md#f-12) |
| [A-125](findings/security.md#a-125) | عالي | A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id | run in the local app + failing test | [F-12](02-fix-plan.md#f-12) |
| [A-126](findings/security.md#a-126) | عالي | A courier of another store — or one switched off — is accepted by its id on eight doors: its fees are changed, and this store's orders, batches and statements are tied to it | failing test | [F-12](02-fix-plan.md#f-12) |
| [A-127](findings/security.md#a-127) | متوسط | The audit log drops every row of an account that has no company — the platform's super admin: sign-in, sign-out, two-factor, passkey, password reset | run in the local app | [F-47](02-fix-plan.md#f-47) |
| [A-128](findings/security.md#a-128) | منخفض | «موظف جديد» and «تغيير الدور» cannot finish without `roles.view`, and the roles list comes up empty without saying why | code read (independently re-read: confirmed) | [F-47](02-fix-plan.md#f-47) |
| [A-129](findings/security.md#a-129) | منخفض | An app's webhook address is checked for «https://» and nothing else: the worker will post to an address inside the server's own network and show the answer's code | code read (independently re-read: confirmed) | [F-47](02-fix-plan.md#f-47) |
| [A-130](findings/security.md#a-130) | منخفض | `PATCH /api/reviews/[id]` is fenced by the company, not the store: a supervisor of one store publishes or hides a review of another store if she knows its id | code read (independently re-read: confirmed) | [F-12](02-fix-plan.md#f-12) |
| [A-131](findings/security.md#a-131) | منخفض | Five screens ask a door that always refuses their own reader (403), and say nothing | run in the local app | [F-47](02-fix-plan.md#f-47) |
| [A-132](findings/security.md#a-132) | منخفض | «البلدان والمتاجر» on an employee's card can be narrowed for a manager, and changes nothing: whoever holds `geo.manage` enters every country | run in the local app | [F-47](02-fix-plan.md#f-47) |

**Shared frontend kit** — 4 (1 متوسط · 3 منخفض)

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-133](findings/frontend.md#a-133) | متوسط | A stray press beside a form dialog, or one Escape, throws away everything typed: the kit `Modal` has no dirty guard — «طلب سريع جديد» and the large stock-count forms | failing test | [F-35](02-fix-plan.md#f-35) |
| [A-134](findings/frontend.md#a-134) | منخفض | Timer-driven background reads go through the redirecting client, against the repo's own rule; and a forced sign-in does not bring her back | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |
| [A-135](findings/frontend.md#a-135) | منخفض | 124 `type="number"` boxes in 62 files have no wheel guard: scrolling with the pointer over a focused amount changes the amount | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |
| [A-136](findings/frontend.md#a-136) | منخفض | The shell's counters move by their own clock only: after her own action they stay old for up to a minute | code read (independently re-read: confirmed) | [F-49](02-fix-plan.md#f-49) |

---

## Appendix A — checked and held (not findings)

These were tried on the local copy because they belong to the class this audit hunts, and the system held. They are listed so that nobody spends time on them again.

| What was tried | What happened |
|---|---|
| Double press on the landing page's order button, with a fast and with a 3-second answer (`proofs/runtime/lp-double.mjs.md`) | the button is shut after the first press; ONE `POST` |
| Double tap on «لا يرد» on the desk at 390px (`proofs/runtime/d4-noanswer-double.mjs.md`) | one `POST` |
| Double press on «تأكيد» in the order window (`proofs/runtime/s-multi.mjs.md`, s8) | the second call log is refused 409; one confirmation |
| Two people confirm the same order (s9) | the stale one is refused 409 and the order stays as it was — the server held; what is wrong is what the screen then shows (A-006) |
| Offline in the order window (s12) | a clear banner «لا اتصال. لا شيء يُحفَظ الآن…» |
| The edit lock after its five minutes, two users (`proofs/runtime/lock-expiry.mjs.md`) | the second user takes the lock, the first one's stale save is refused 409 with a clear sentence; no silent overwrite (the stale window that follows is A-006) |
| An order of company A read or written with company B's session | refused on every door tried (the company wall held; the gaps found are between STORES of one company: A-123 … A-126, A-130) |
| Reading an order of the other store by its id (two stores of one company) | refused / not found |
| «حفظ المقاسات والألوان» answering 400 on a form nobody touched (seen by the press pass) | an artefact of the pass itself: an earlier press had added an empty option row. An untouched form saves 200 «تم الحفظ» (`proofs/runtime/variants-save-untouched.mjs.md`) |
| The profit report «adding 0» right after a delivery (a «خلل» line of the repo's own golden-path script) | by design: the profitability door is kept one minute (`heavyOnce`); the figure is right on the next read |
| The golden path's «closing approval 403» | an artefact of the script and the seeded role template, not of the door |
| `/lp-cached/<slug>` answering 404 under `next start` | an artefact of the local run; on the real standalone server with `LP_PAGE_CACHE=1` the page is served through the proxy rewrite (200) |
| `POST /api/users` as the platform's super admin answering 500 when two companies exist | the helper `resolveSingleCompanyId` refuses on purpose («Multiple companies exist…»); the door should say so in a sentence — folded into A-127's step, not a finding of its own |

## Appendix B — the auditors' own ids

Proof files, the area maps and the notes of the passes name the findings by the id their auditor gave them. 155 raw findings became 136: 19 were the same hole met by a second or a third auditor.

| Auditor's id | Final | | Auditor's id | Final | | Auditor's id | Final |
|---|---|---|---|---|---|---|---|
| `admin-01` | A-109 | | `intake-03` | A-086 | | `orders-09` | A-015 |
| `admin-02` | A-068 (merged) | | `intake-04` | A-087 | | `orders-10` | A-016 |
| `admin-03` | A-123 | | `intake-05` | A-088 | | `orders-11` | A-007 (merged) |
| `admin-04` | A-110 | | `intake-06` | A-089 | | `orders-12` | A-018 |
| `admin-05` | A-113 | | `intake-07` | A-090 | | `orders-13` | A-114 (merged) |
| `admin-06` | A-112 | | `intake-08` | A-091 | | `orders-14` | A-021 |
| `admin-07` | A-114 | | `intake-09` | A-092 | | `rules-01` | A-033 |
| `admin-08` | A-111 | | `intake-10` | A-097 (merged) | | `rules-02` | A-032 |
| `admin-09` | A-117 | | `intake-11` | A-093 | | `rules-03` | A-039 |
| `admin-10` | A-118 | | `intake-12` | A-094 | | `rules-04` | A-123 (merged) |
| `admin-11` | A-119 | | `intake-13` | A-095 | | `rules-05` | A-036 |
| `admin-12` | A-120 | | `intake-14` | A-096 | | `rules-06` | A-040 |
| `admin-13` | A-122 | | `intake-15` | A-129 (merged) | | `rules-07` | A-035 |
| `confirmation-01` | A-022 | | `inventory-01` | A-055 | | `rules-08` | A-041 |
| `confirmation-02` | A-023 | | `inventory-02` | A-056 | | `rules-09` | A-042 |
| `confirmation-03` | A-024 | | `inventory-03` | A-057 | | `rules-10` | A-038 |
| `confirmation-04` | A-025 | | `inventory-04` | A-058 | | `rules-11` | A-037 |
| `confirmation-05` | A-026 | | `inventory-05` | A-059 | | `rules-12` | A-034 |
| `confirmation-06` | A-027 | | `inventory-06` | A-060 | | `security-01` | A-124 |
| `confirmation-07` | A-028 | | `inventory-07` | A-133 (merged) | | `security-02` | A-125 |
| `confirmation-08` | A-029 | | `inventory-08` | A-061 | | `security-03` | A-126 |
| `confirmation-09` | A-114 (merged) | | `inventory-09` | A-062 | | `security-04` | A-128 |
| `confirmation-10` | A-030 | | `inventory-10` | A-063 | | `security-05` | A-129 |
| `finance-01` | A-068 | | `inventory-11` | A-064 | | `shipping-01` | A-043 |
| `finance-02` | A-069 | | `inventory-12` | A-065 | | `shipping-02` | A-044 |
| `finance-03` | A-070 | | `inventory-13` | A-066 | | `shipping-03` | A-045 |
| `finance-04` | A-071 | | `inventory-14` | A-067 | | `shipping-04` | A-046 |
| `finance-05` | A-072 | | `inventory-15` | A-130 | | `shipping-05` | A-047 |
| `finance-06` | A-073 | | `lead-01` | A-001 | | `shipping-06` | A-048 |
| `finance-07` | A-076 | | `lead-02` | A-002 | | `shipping-07` | A-049 |
| `finance-08` | A-077 | | `lead-03` | A-003 | | `shipping-08` | A-126 (merged) |
| `finance-09` | A-078 | | `lead-04` | A-004 | | `shipping-09` | A-050 |
| `finance-10` | A-080 | | `lead-05` | A-006 | | `shipping-10` | A-051 |
| `finance-11` | A-074 | | `lead-06` | A-007 | | `shipping-11` | A-052 |
| `finance-12` | A-081 | | `lead-07` | A-008 | | `shipping-12` | A-053 |
| `finance-13` | A-082 | | `lead-08` | A-116 | | `shipping-13` | A-054 |
| `finance-14` | A-075 | | `lead-09` | A-131 | | `shipping-14` | A-021 (merged) |
| `finance-15` | A-083 | | `lead-10` | A-020 | | `storefront-01` | A-112 (merged) |
| `frontend-01` | A-002 (merged) | | `lead-11` | A-009 | | `storefront-02` | A-097 |
| `frontend-02` | A-010 | | `lead-12` | A-132 | | `storefront-03` | A-098 |
| `frontend-03` | A-133 | | `lead-13` | A-019 | | `storefront-04` | A-099 |
| `frontend-04` | A-123 (merged) | | `lead-14` | A-121 | | `storefront-05` | A-100 |
| `frontend-05` | A-031 | | `lead-15` | A-079 | | `storefront-06` | A-101 |
| `frontend-06` | A-017 | | `lead-16` | A-127 | | `storefront-07` | A-102 |
| `frontend-07` | A-115 | | `orders-01` | A-002 (merged) | | `storefront-08` | A-119 (merged) |
| `frontend-08` | A-015 (merged) | | `orders-02` | A-001 (merged) | | `storefront-09` | A-103 |
| `frontend-09` | A-134 | | `orders-03` | A-005 | | `storefront-10` | A-104 |
| `frontend-10` | A-135 | | `orders-04` | A-011 | | `storefront-11` | A-105 |
| `frontend-11` | A-136 | | `orders-05` | A-006 (merged) | | `storefront-12` | A-106 |
| `frontend-12` | A-011 (merged) | | `orders-06` | A-012 | | `storefront-13` | A-107 |
| `intake-01` | A-084 | | `orders-07` | A-013 | | `storefront-14` | A-108 |
| `intake-02` | A-085 | | `orders-08` | A-014 | |  |  |

<!-- ci-addendum:begin -->
---

<a id="appendix-c"></a>
## Appendix C — addendum: two existing tests fail by timing (outside the 136)

Found after the report was written. Its own pull request — files under `docs/` only — went red at the step «Tests» on its first CI run (run `48584150120`, attempt 1), on a test of the rules editor it does not touch; the second attempt of the same commit passed. The cause was followed to the end, and a second test with the same cause turned up in the CI history: it has turned `main` red 5 times in five days.

**This is a defect of the test suite, not of the product**, so it is not one of the 136 and has no A-number. It is written here because every step of [02-fix-plan.md](02-fix-plan.md) is merged on green CI, and «CI red or an old test red» is a fixed blocker of every DEFINITION OF DONE: a suite that turns red by itself blocks changes that broke nothing, and teaches whoever watches it that a red mark may be ignored. Its fix is step [F-00](02-fix-plan.md#f-00), before F-01.

| | |
|---|---|
| Area | The test suite and CI |
| Severity | not rated on the product scale — the product is right in both cases. For the work that follows it comes first: the gate of every step is green CI |
| Proof | CI logs of the repository (read-only) + two measurements run locally, 200 rounds each, idle and loaded + the two real cases run 200 times in a row, as they are and with the fix |
| Closed by | [F-00](02-fix-plan.md#f-00) |

**Where**

- `src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx:216-218` — the case waits for the waiting-change banner to leave the page, then asserts on the next line, with no wait, that the toast «انلغى التعديل المعلّق» was said. The banner leaves in the commit (`take(answer)`, `src/components/confirmation/rules-editor/simple/state/useEngineEditor.ts:251`); the toast is said by a passive effect of that same commit (`src/components/confirmation/rules-editor/simple/versions/EngineEditorMount.tsx:42-46`, on `stored`, set at `useEngineEditor.ts:252`). Lines 140, 168 and 234 of the same test file assert their toast inside `waitFor`; line 218 is the only one that does not.
- `src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx:155-164` — the case waits for the row «ORD-W1», reads how many times the server was asked (line 161), presses the copy button and expects the count unchanged (line 164). Until its first answer arrives the screen draws only the loader (`src/components/screens/WinbackScreen.tsx:206-212`); the commit that draws the rows also mounts the settings card (`WinbackScreen.tsx:301`), which reads `/api/settings/confirmation-center` from a passive effect of its own mount (`src/components/confirmation/winback/WinbackSettingsCard.tsx:35`, `:44`).
- The wait both cases rely on: `waitFor` / `findBy…` of `@testing-library/react` 16.3.3 return one `setTimeout(0)` after the callback first passed (`node_modules/@testing-library/react/dist/pure.js:84-104`), and the callback passes as soon as the page changed (a `MutationObserver`, `node_modules/@testing-library/dom/dist/wait-for.js:95`). React 19.2.8 runs the passive effects of a commit in a task of its own scheduler (`scheduler` 0.27.0: `setImmediate` under Node, `node_modules/scheduler/cjs/scheduler.development.js:216-218`). Which of the two runs first is not fixed.

**What happens**

Most of the time the effect has run by the time the test's next line is reached, and the test passes. Sometimes it has not: the toast list is still empty at line 218, or only one of the screen's two reads has started at line 161 and the second arrives after the count was taken. The test fails, `check` is red, and nothing in the change under test — or in the product — is wrong. A re-run usually passes.

**What should happen**

A test asserts what an effect does only inside a wait, and counts calls only when the screen has finished asking by itself. The same code gives the same answer on every run.

**Steps to reproduce**

1. The CI history: [proofs/ci/ci-history.md](proofs/ci/ci-history.md) — the 7 red runs on `main` in the last 200 runs of `ci.yml`, each on one test file, each from a commit whose pull request was green and which had not touched that file.
2. The save-bar test: copy [proofs/ci/the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx.md](proofs/ci/the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx.md) to a scratch folder and run it. It repeats the real case's three lines 200 times and writes how often the list was empty at line 218.
3. The copy-button test: the same with [proofs/ci/the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx.md](proofs/ci/the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx.md). It draws the screen 200 times and writes which reads had started where line 161 counts them.
4. The two real cases themselves: give the case the option `{ repeats: 199 }` (a local edit, never committed) and run its file with `-t '<the name of the case>'` — vitest runs it 200 times and lists every round that failed. What that showed, as they are and with the fix: [proofs/ci/the-two-real-cases-200-times-in-a-row.md](proofs/ci/the-two-real-cases-200-times-in-a-row.md).

**Proof**

| | Idle | Loaded (eight busy processes, four cores) |
|---|---|---|
| Save-bar test — the toast list is still empty at line 218 | 4 of 200 | 2 of 200 |
| Save-bar test — the toast is said when it is waited for (the fix) | 200 of 200 | 200 of 200 |
| Copy-button test — only one of the screen's two reads has started at line 161 | 4 of 200 | 2 of 200 |
| Copy-button test — the count holds through the press when it is taken after the screen's reads (the fix) | 200 of 200 | 200 of 200 |

At the commit that removes the banner the toast list is empty every time (part 1 of the first measurement): the window is always there, and the test wins or loses a race across it.

The two real cases, each run 200 times in a row, six runs of each ([proofs/ci/the-two-real-cases-200-times-in-a-row.md](proofs/ci/the-two-real-cases-200-times-in-a-row.md)):

| | Rounds that failed | Runs that went red |
|---|---|---|
| Save-bar case — as it is on `main` | 16 of 1,200 | 5 of 6 |
| Save-bar case — with the fix | 0 of 1,200 | 0 of 6 |
| Copy-button case — as it is on `main` | 16 of 1,200 | 6 of 6 |
| Copy-button case — with the fix | 0 of 1,200 | 0 of 6 |

Every failing round printed the line CI printed: «expected [] to deeply equal [ 'انلغى التعديل المعلّق' ]» at line 218, «expected 2 to be 1» at line 164.

In CI: the copy-button test failed in 6 of the last 200 runs (5 on `main`), always at line 164 with «expected 2 to be 1»; the save-bar test in 1, this report's pull request, at line 218 with «expected [] to deeply equal [ 'انلغى التعديل المعلّق' ]».

**Who is hurt**

owner (a red mark on `main` 5 times in five days for changes that broke nothing; a red mark that is sometimes false is soon not read at all) · whoever implements the fix plan (a step blocked by a test it did not touch; a re-run spent; and the temptation to call a real failure «the flaky one»)

**Also seen, already closed**

Two other tests turned CI red on two nights — `the-builder-authors-the-one-off.test.tsx` (3 runs, 12-05 → 12-06) and `the-store-day-is-the-stores-not-the-browsers.test.tsx` (7 runs, 12-06 → 12-07): each expected a one-off rule dated the day the test was written and failed once the runner's clock passed 00:00 UTC of the next day. Both were repaired by pinning the clock (`5c2dea5`, `062cca0`). The rule they leave behind — a test that names a calendar day pins the clock in the same file — is in F-00's DEFINITION OF DONE as an edge case to keep.

**Not claimed**

Other tests may assert an effect's work without a wait. Only these two were followed, because only these two are known to have turned CI red; the red runs of pull requests in the window were not sorted into «the branch's own doing» and «timing».

One neighbour, noticed by the review of this report and left as it is: line 158 of the same save-bar file asserts that NO toast was said (`expect(toasts).toEqual([])`), also in the same task as the wait that ends three lines above it. It can never go red by timing — and for the same reason it cannot catch a toast that is said a task late. A weak assertion, not a false alarm; it is outside F-00's DEFINITION OF DONE.
<!-- ci-addendum:end -->
