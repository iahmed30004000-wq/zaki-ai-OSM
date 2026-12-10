# Findings — Orders and the order window

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **21 findings** — 3 حرج · 7 عالي · 7 متوسط · 4 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-001](#a-001) | حرج | The order window decides on the SAVED order while an unsaved edit of «بيانات الطلب» is open: the 3-piece / 50 draft is dropped and the order is confirmed at 1 piece / 25 (order SY1-2026-2283) | run in the local app + failing test | [F-01](../02-fix-plan.md#f-01) |
| [A-002](#a-002) | حرج | «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B | run in the local app + failing test | [F-02](../02-fix-plan.md#f-02) |
| [A-003](#a-003) | حرج | An unsaved change of the address or the governorate in «معلومات العميل» is dropped by «تأكيد الطلب»: the order is confirmed to the old address | run in the local app | [F-01](../02-fix-plan.md#f-01) |
| [A-004](#a-004) | عالي | A colour changed in «المقاس واللون لكل قطعة» but not saved is dropped by «تأكيد الطلب», and the box silently flips back | run in the local app | [F-01](../02-fix-plan.md#f-01) |
| [A-005](#a-005) | عالي | «حفظ القطع» on one line throws away the unsaved size/colour picks of the other lines, and says «تم الحفظ» | failing test | [F-06](../02-fix-plan.md#f-06) |
| [A-006](#a-006) | عالي | A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not | run in the local app + code read | [F-05](../02-fix-plan.md#f-05) |
| [A-007](#a-007) | عالي | After an edit of the lines the order keeps the OLD offer and the OLD «السعر شامل التوصيل» (the delivery fee is added to an offer that includes it, or not added to one that does not) — and the old gift count and cost estimate | run in the local app + code read | [F-10](../02-fix-plan.md#f-10) |
| [A-008](#a-008) | عالي | The manual order door accepts any price, zero included, with no price key and no alert | run in the local app | [F-11](../02-fix-plan.md#f-11) |
| [A-009](#a-009) | عالي | The staff order door takes a product of ANOTHER store: a Syrian order is created on a Jordanian product | run in the local app | [F-11](../02-fix-plan.md#f-11) |
| [A-010](#a-010) | عالي | «انتهت مهلة الطلب … وحاول مجدداً» on «طلب سريع جديد»: the second press is a second order (the browser form sends no Idempotency-Key) | run in the local app + failing test | [F-04](../02-fix-plan.md#f-04) |
| [A-011](#a-011) | متوسط | after the arrows the edit lock is released for the wrong order: the order she edited stays locked up to 5 minutes, and the first one stays locked while she walks the list | failing test + code read | [F-02](../02-fix-plan.md#f-02) |
| [A-012](#a-012) | متوسط | «بيانات التتبع» remembers a courier she picked and cancelled (or picked on the previous order) and assigns it on the next «حفظ»; «— بدون —» cannot be chosen | code read (independently re-read: confirmed) | [F-17](../02-fix-plan.md#f-17) |
| [A-013](#a-013) | متوسط | the decision on a change request is written by id alone, not «where it is still pending» | failing test | [F-49](../02-fix-plan.md#f-49) |
| [A-014](#a-014) | متوسط | «ملاحظات داخلية»: Enter twice writes the note twice | failing test | [F-49](../02-fix-plan.md#f-49) |
| [A-015](#a-015) | متوسط | one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question | run in the local app + failing test | [F-35](../02-fix-plan.md#f-35) |
| [A-016](#a-016) | متوسط | «الطلبات»: the rows ticked for printing or export are un-ticked by the list's own refresh (every 30 seconds, and each time she comes back to the window) | failing test | [F-49](../02-fix-plan.md#f-49) |
| [A-017](#a-017) | متوسط | The product list behind «طلب سريع جديد» and the lines editor is empty for the whole visit after one failed read — or after the dialog was merely closed before the catalogue answered | failing test | [F-49](../02-fix-plan.md#f-49) |
| [A-018](#a-018) | منخفض | an override that takes an order off «مؤكَّد» keeps its reserved stock, and its lines can then be edited through neither door | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |
| [A-019](#a-019) | منخفض | A change request raised by somebody who may decide it is stored «APPROVED — طُبِّق مباشرةً» before anything is applied | run in the local app | [F-49](../02-fix-plan.md#f-49) |
| [A-020](#a-020) | منخفض | A note typed in «ملاحظات داخلية» but not added is not saved by a decision, and one order window fires about seventeen reads (the governorates four times) | run in the local app | [F-48](../02-fix-plan.md#f-48) |
| [A-021](#a-021) | منخفض | «رسوم التوصيل ($)» is written in dollars in every store, its help line prints an old measurement, and the money boxes step by 0.01 in a JOD store | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |

---

<a id="a-001"></a>
## A-001 — The order window decides on the SAVED order while an unsaved edit of «بيانات الطلب» is open: the 3-piece / 50 draft is dropped and the order is confirmed at 1 piece / 25 (order SY1-2026-2283)

| | |
|---|---|
| Severity | **حرج** (critical) |
| Area | Orders and the order window |
| Class | draft-loss |
| Proof | run in the local app + failing test |
| Closed by | [F-01](../02-fix-plan.md#f-01) |
| Found as | `lead-01` · `orders-02` (found by more than one auditor, merged) |

**Where**

- `src/components/orders/OrderLinesCard.tsx:106` (`open`), `:119` (`draft`) — the edit lives in the card's own state; `:93` the card's props (`order, currency, canEdit, onAcquireLock, onSaved`) give the window no way to know a draft is open; `:379-380` the only moment the draft reaches the server (`patchOrder(order.id, { expectedVersion: order.version, … })`); `:601` «حفظ بيانات الطلب» is `disabled` while `pricesUnconfirmed(draft)` — after a changed count the save is shut until «تأكدت من السعر» is pressed, so the draft is very likely still open when she moves on; `:605` «إلغاء» = `setOpen(false)`, no question.
- `src/components/orders/OrderPieces.tsx:45` — the boxes are built from the SAVED line (`l.quantity + l.freeQuantity`), `:100` «القطعة n»; it never sees the draft.
- `src/components/orders/ConfirmationActions.tsx:196-286` (`submitAction`), `:237` (`expectedVersion: order.version` — the saved version, which an unsaved draft never moved), `:334` + `:636-637` (`formDisabled()` looks only at the governorate, the saved order's `variantRequired` and the call gate), `:546-549` the confirm dialog says only «سيتم تسجيل تأكيد العميل للطلب ونقله لمرحلة ما بعد التأكيد.» — no product, count, offer or amount.
- `src/components/orders/OrderDetailModal.tsx:476` (`<ConfirmationActions>`), `:686` (`<CustomerCard>`), `:700` (`<OrderLinesCard>`), `:712-713` (`<OrderPieces key={order.id:order.version}>`) — sibling cards, no shared notion of «an edit is open».
- `src/app/api/orders/[id]/confirmation/route.ts:496-508` — the door does what it is asked: it confirms the saved row at the version it was sent. It cannot know about a draft that never left the browser.

**What happens**

with the lines form open and changed (quantity 3, price 50 typed, «حفظ بيانات الطلب» greyed until «تأكدت من السعر»), every other control of the window stays live. The pieces card shows one box («القطعة 1») because the saved order has one piece. She picks a colour, «حفظ القطع» → saved. «تأكيد الطلب» → dialog «تأكيد» → `POST …/contact-attempts` 200, `POST …/confirmation` 200. The order is CONFIRMED at quantity 1, 25.00 USD, offer «قطعة واحدة». Nothing warns. After the confirmation the lines form is STILL open on screen showing 3 pieces / 50 on an order that is now confirmed at 1 / 25 (a later «حفظ» would go down the change-request road).

**What should happen**

one order window, one open edit at a time, and no decision over an open edit. While any card of the window holds unsaved input, «تأكيد الطلب», «العميل رفض», «تأجيل», «متابعة», «لا يرد», «رقم خاطئ», «حفظ القطع», the arrows and «إغلاق» either stay shut with the reason written beside them («عندك تعديل غير محفوظ في «بيانات الطلب» — احفظه أو ألغِه أولاً») or ask before they throw the input away. The confirm dialog restates what is being confirmed (product × count, offer, amount, governorate, pieces).

**Steps to reproduce**

(walk-admin2, store SY, product «تيشيرت تجريبي بخيارات» with offers 1×25 / 2×45 / 3×60 and 9 size-colour variants; a NEW order of 1 piece on «قطعة واحدة»)
1. «الطلبات» → open the order.
2. Card «بيانات الطلب» → «تعديل».
3. Offer box → «بلا عرض — سعر مباشر»; «زد الكمية» twice (3); type 50 in «سعر السطر». The card now asks «تأكدت من السعر» and «حفظ بيانات الطلب» is greyed. Do not save.
4. Card «المقاس واللون لكل قطعة» shows only «القطعة 1»: choose «S · أسود» → «حفظ القطع».
5. «تأكيد الطلب» → dialog → «تأكيد».
6. Result: the order is «مؤكد» with 1 piece, 25.00 USD, «عرض: قطعة واحدة»; the open form still shows 3 / 50.

**Proof**

runtime-proof — [`runtime/a001.mjs.md`](../proofs/runtime/a001.mjs.md), run at 1280px (order SY1-2026-0002) and 390px (SY1-2026-0003):
```
[server · before] v1 NEW/NEW qty=1 offer=قطعة واحدة selling=25 total=25
screen now: {"qty":"3","price":"50","saveOff":true,"priceTick":["تأكدت من السعر"],"pieceBoxes":1,"pieceLabels":["القطعة 1"]}
[server · after «حفظ القطع»] v1 NEW/NEW qty=1 … (the pieces door does not move the version)
the confirm dialog says: "تأكيد الطلب سيتم تسجيل تأكيد العميل للطلب ونقله لمرحلة ما بعد التأكيد. ملاحظة تأكيد (اختياري) إلغاء تأكيد"
calls: POST /api/orders/:id/contact-attempts 200 | POST /api/orders/:id/confirmation 200
[server · after confirm] v2 CONFIRMED/CONFIRMED qty=1 offer=قطعة واحدة selling=25 total=25
screen now: {"linesFormStillOpen":true,"qty":"3","price":"50"}
RESULT: REPRODUCED
```

**Who is hurt**

customer (asked for three, gets one) · owner / money (25 collected instead of 50; a second parcel or a lost sale) · girls (blamed for an order the screen let them confirm) · stock (one piece reserved instead of three)

**Confidence** — high (reproduced twice, both widths)

**Backlog** — none found

**Also found as `orders-02`** — *«تأكيد الطلب» (and every other action) runs on the stored order while «بيانات الطلب» shows an unsaved draft — the reference hole*

- Where: src/components/orders/OrderDetailModal.tsx:476-484 (`ConfirmationActions` receives `order` and nothing about the cards' drafts) · :700-709 · src/components/orders/OrderLinesCard.tsx:106-119 (the draft is private state) · :601 (the only press that sends it) · src/components/orders/ConfirmationActions.tsx:205-223 (step 1: contact attempt) · :227-238 (step 2: `POST …/confirmation` with `expectedVersion: order.version` — still valid, because nothing was saved) · :283 (`onRefreshOrder`) · :409-417 («تأكيد الطلب» is disabled only by `busy || callShut`) · src/components/ui/Modal.tsx:243 and :275 (scrim and X close with no question)
- What that auditor saw: she opens «تعديل», raises the count 2→3, types 60, presses «تأكدت من السعر» and, without «حفظ بيانات الطلب», presses «تأكيد الطلب» → «تأكيد». The yes is recorded on «2 بـ40», stock is reserved for 2, the window refreshes. The form is still open on «3 بـ60», but the order is now confirmed, so her «حفظ» has turned into a change request (or an at-once edit in her window). If she closes the window — the natural step after a yes — the draft goes without a word.
- Proof: test-proof — [`orders/a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx.md`](../proofs/orders/a-yes-is-not-recorded-over-an-unsaved-lines-draft.test.tsx.md) (real window + real `OrderLinesCard` + real `ConfirmationActions`) → `the order was confirmed at the stored «2 بـ40» while the open card showed «3 بـ60»: - "confirmedWithoutSavingTheDraft": false, + "confirmedWithoutSavingTheDraft": true`
  - the matrix (where the draft is → what each action does today; «runs» = carried out on stored data, the draft neither saved nor asked about). No cell is «blocked» or «asked»:
  - «بيانات الطلب» form open (lines · discount · notes): confirm / reject / postpone / follow-up / no-answer → runs · save in «معلومات العميل» → runs, draft stays open · «حفظ القطع» → runs, draft stays · تحويل / سحب / استلام → runs, draft stays · arrows → draft carried to the next order (A-002) · X / scrim / Escape → dropped silently
  - «معلومات العميل» form open: the same row, cell for cell
  - «المقاس واللون لكل قطعة» picks: any write that moves the version (a yes, a save in another card, «حفظ القطع» of another line) → picks put back silently (key `id:version`, OrderDetailModal.tsx:713; `load()`, OrderPieces.tsx:76) · arrows → dropped · close → dropped
  - «تصحيح الألوان» request form and «الألوان الحقيقية»: as the pieces (key `pc:id:version`, :724)
  - text in «ملاحظات داخلية»: survives every action · carried to the next order by the arrows · dropped on close
  - the quick form (note · reason · date): a dialog on top; Escape closes it AND the window (A-015); the date stays for the next opening, also on another order
  - «بيانات التتبع»: the courier pick survives «إلغاء» and the arrows (A-012)

**Lead's note** — This is the hole met on the live order SY1-2026-2283. It was reproduced on the local copy at both widths with the owner's exact presses (script [`runtime/a001.mjs.md`](../proofs/runtime/a001.mjs.md)), and found again, independently, by the orders auditor (failing component test).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-01](../02-fix-plan.md#f-01))

*`lead-01`* — logical rule — «a window never decides over an open edit, and a decision says what it decides». Code:
1. new `src/components/orders/order-drafts.tsx`: a context (`OrderDraftsProvider`, `useOrderDraft(key, { dirty, label })`, `useOpenDrafts()`) mounted by `OrderDetailModal` around its cards. A card registers while it holds input that differs from the saved order and unregisters on save / cancel / unmount.
2. `OrderLinesCard.tsx`, `CustomerCard.tsx`, `OrderPieces.tsx` (boxes differ from the saved units), `ShippingSection.tsx` (an open sub-form with typed input), `OrderNotes.tsx` (non-empty box), `OrderPieceCorrection.tsx`, the «جهة الطلب» edit: register with their Arabic card title.
3. `ConfirmationActions.tsx`: every button that writes (confirm, reject, postpone, follow-up, no-answer, wrong number, the duplicate verdicts, «العميل أجاب») reads `useOpenDrafts()`: shut + the sentence drawn above the buttons (not a tooltip) naming the card; `submitAction` checks again before its first request.
4. `OrderPieces.tsx`: while the lines form is open and its count differs from the saved one, the card is replaced by «احفظ بيانات الطلب أولاً — عدد القطع تغيّر» («حفظ القطع» shut).
5. `OrderDetailModal.tsx`: `key={order.id}` on `OrderLinesCard`, `CustomerCard`, `ShippingSection`, `OrderNotes`; `navigateToOrder`, `onClose` (X, Esc, backdrop) ask «عندك تعديل غير محفوظ — تجاهله؟» when a draft is registered; a `beforeunload` listener while one is.
6. the confirm dialog (`ConfirmationActions.tsx:542-560`) restates the saved order: lines (name × count), offer, goods total, governorate, pieces — read from `order`, the same object whose `version` is sent.
7. after a successful decision the window re-reads the order and closes every form (today the form survives the confirmation).
Tests that must fail before and pass after: `src/components/orders/the-window-never-decides-over-an-open-edit.test.tsx` (render the window, open the lines form, change the count → «تأكيد الطلب», «العميل رفض», «حفظ القطع» are disabled and the sentence names «بيانات الطلب»; «إلغاء» of the form re-opens them), `…/the-confirm-dialog-says-what-is-confirmed.test.tsx`, `…/a-draft-does-not-outlive-its-order.test.tsx` (A-002), and the Playwright script [`runtime/a001.mjs.md`](../proofs/runtime/a001.mjs.md) must end «not reproduced». Risk: a card that registers «dirty» wrongly would shut the decisions for no reason — the registration must compare with the saved order, not «the form is open»; the desk («شغلي») opens this same window through «افتح وعدّل» (`shughli/CardDetails.tsx`) so it is covered, but its own inline fields are finding A-022. Protected by the existing tests of the three components (listed in the step) and `src/app/api/orders/[id]/a-confirmed-order-cannot-lose-a-colour.test.ts`. Migration no. Money / stock / customer data: no arithmetic, no door changed — UI guards only.

*`orders-02`* — rule — the same `dirty` registry as A-002. `ConfirmationActions` receives `blockedBy: string | null`; when set, its seven buttons are disabled with the sentence under them (a phone has no tooltip — drawn like `proofReason` at ConfirmationActions.tsx:519-523). The window's close asks when the registry is not empty. Tests: the one above; «closing over a draft asks»; «a save in the customer card leaves the lines draft open» (must stay green). Risk: low to medium — a new refusal on the confirm path; it must not fire for a form that is open and unchanged. migration no · money/stock/customer-data: protects money and stock, changes no arithmetic.

---

<a id="a-002"></a>
## A-002 — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B

| | |
|---|---|
| Severity | **حرج** (critical) |
| Area | Orders and the order window |
| Class | draft-loss |
| Proof | run in the local app + failing test |
| Closed by | [F-02](../02-fix-plan.md#f-02) |
| Found as | `lead-02` · `orders-01` · `frontend-01` (found by more than one auditor, merged) |

**Where**

`src/components/orders/OrderDetailModal.tsx:275` (`navigateToOrder` loads another order into the same mounted cards), `:541` / `:560` (the two arrows, never disabled by an open form), `:700` (`<OrderLinesCard>` has no `key`, unlike `<OrderPieces key=…>` at `:713`); `src/components/orders/OrderLinesCard.tsx:119` (`draft` survives the change of `order`), `:379-380` (`patchOrder(order.id, { expectedVersion: order.version, items: draft… })` — the NEW order's id and version with the OLD order's lines).

**What happens**

open order A, «تعديل» on «بيانات الطلب», raise the count to 3 (do not save), press «الطلب السابق (الأقدم)». The window now shows order B (another customer) with A's form still open: 3 pieces / 60. «حفظ بيانات الطلب» sends `PATCH /api/orders/<B>` with A's draft and B's version; for a company-wide editor the reason dialog opens («سبب التعديل»), and after the reason the PATCH is accepted: B is now 3 pieces / 60.00. A is untouched.

**What should happen**

a draft belongs to the order it was typed on. Moving to another order either asks («تجاهل التعديل؟») or is shut while a draft is open; the form never follows.

**Steps to reproduce**

1. two NEW orders of the same product (A newer, B older). 2. open A → «بيانات الطلب» → «تعديل» → «زد الكمية» twice. 3. «الطلب السابق (الأقدم)». 4. the title is B's number, the form is open with 3 / 60. 5. «حفظ بيانات الطلب» → write a reason → «احفظ التعديل». 6. B is saved with 3 pieces at 60.00; A still has 1.

**Proof**

runtime-proof — [`runtime/s1-prevnext.mjs.md`](../proofs/runtime/s1-prevnext.mjs.md):
```
window now: {"title":"الطلب SY1-2026-0043","formOpen":true,"qty":"3","price":"60","customer":"زبون ب (الأقدم)"}
>> PATCH ORDER-B 400 {"expectedVersion":1,"items":[{"productId":"…","quantity":3,"unitPrice":"60","priceChecked":false}],…} → REASON_REQUIRED
>> PATCH ORDER-B 200 {… "reason":"العميل طلب ثلاث قطع"}
A after: v1 NEW/NEW qty=1 selling=25
B after: v2 NEW/NEW qty=3 selling=60
```

**Who is hurt**

customer B (gets three pieces he never asked for, at 60) · customer A (his change is lost) · money · stock · owner

**Confidence** — high (reproduced end to end)

**Backlog** — none found (the desk's twin is A-026)

**Also found as `orders-01`** — *«الطلب التالي / السابق» keeps the open drafts of order A, and «حفظ» writes them onto order B*

- Where: - src/components/screens/OrdersScreen.tsx:1317-1318 — `<OrderDetailModal orderId={selectedOrderId}`: the prop never moves with the arrows
  - src/components/orders/OrderDetailModal.tsx:275-287 (`navigateToOrder` → `loadOrder(targetId)` and nothing else) · :242 (`setOrder(data.order)`) · :290 (the loading return is only for `!order && loading`, so the cards stay mounted) · :255-258 (comment: the cards «are keyed off the order they are handed and reset themselves» — they are not) · :686 `<CustomerCard` · :700 `<OrderLinesCard` · :733 `<ShippingSection` · :751 `<OrderNotes` · :476 `<ConfirmationActions` — none has a key; only :713 `OrderPieces` and :724 `OrderPieceCorrection` do
  - src/components/orders/OrderLinesCard.tsx:106-119 (state made once, no effect on `order.id`) · :379-389 (`patchOrder(order.id, { expectedVersion: order.version, items: draft… })`, read at the press) · :367 (confirmed branch: `raiseEditRequest(order.id, mapped.changes, trimmed, order.version, …)`)
  - src/components/orders/CustomerCard.tsx:96-109 · :199 · :213-220
  - src/components/orders/OrderDetailModal.tsx:107-108 and :120-123 (`channelOpen` / `channelDraft`; `saveChannel` → `patchOrder(order.id, { expectedVersion: order.version, channelId: channelDraft || null })`)
  - src/components/orders/OrderNotes.tsx:62 and :85 (the typed text stays; `orderId` changes under it)
  - src/components/orders/ShippingSection.tsx:105 and :115-120 (an order change resets the feedback only) · src/components/orders/ConfirmationActions.tsx:281 (`followUpDate` is cleared only after a success)
  - server: src/app/api/orders/[id]/route.ts:1061-1076 — only an ACTIVE FOREIGN lock refuses; no lock of her own is asked
- What that auditor saw: with «تعديل» open on order A (lines, «الخصم على الطلب», «ملاحظات الطلب»), «الطلب التالي» loads order B under the same open form: the title says «الطلب B», the form still holds A's lines. «حفظ بيانات الطلب» sends A's lines with B's id and B's version. When B is confirmed the same press builds a change request on B out of the difference between A's draft and B (or applies it at once in her edit window). Carried the same way: the customer form (name, phone, governorate, address), the «جهة الطلب» select, the text typed in «ملاحظات داخلية», the courier picked in «بيانات التتبع», «موعد المتابعة».
- Proof: test-proof
  - [`orders/the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx.md`](../proofs/orders/the-arrows-do-not-carry-an-open-lines-draft-to-another-order.test.tsx.md) (real `OrderLinesCard`) → `AssertionError: order A’s lines (pA × 2 = 40) and note were sent to PATCH /api/orders/orderB with B’s own version: expected [ { expectedVersion: 3, …(3) } ] to deeply equal []` — body sent: `{ customerNotes: "ملاحظة الطلب أ", discountAmount: 0, expectedVersion: 3, items: [{ priceChecked: false, productId: "pA", quantity: 2, unitPrice: "40" }] }`
  - [`orders/the-window-gives-each-order-its-own-cards.test.tsx.md`](../proofs/orders/the-window-gives-each-order-its-own-cards.test.tsx.md) (real `OrderDetailModal`, probes in place of the two cards) → `expected { lines: 'o1', customer: 'o1' } to deeply equal { lines: 'o2', customer: 'o2' }`

**Also found as `frontend-01`** — *The order window does not tie its forms to the order it shows: «الطلب التالي», a re-opened window on a slow line, or a re-read of the same order — and the form is saved onto the order shown NOW*

- Where: - the cards: `src/components/orders/CustomerCard.tsx:96,103-109` (state `open`, `form`), `:111-131` (`openForm` copies the five fields ONCE), `:213-220` (save = `patchOrder(order.id, { expectedVersion: order.version, customerName: form.fullName, customerPhone: form.phone, …, customerAddress: form.address, regionId: … })` — id and version of the order handed in at THAT moment, values of the form), `:274,340-378` (the form is drawn whenever `open`; the read-only details are not drawn while it is; there is no effect on `order.id`). Same construction: `src/components/orders/OrderLinesCard.tsx:106,113-119`, `:161-225`, `:379-389`, `:508-609`.
  - the window: `src/components/orders/OrderDetailModal.tsx:686,700` (both cards rendered with no `key`; compare `:713`, `:724` — `OrderPieces` and `OrderPieceCorrection` ARE keyed `${order.id}:${order.version}`), `:255-258` (the window's own note: «The cards that actually hold forms — CustomerCard, OrderLinesCard, ShippingSection — are keyed off the order they are handed and reset themselves» — they are not), `:275-279` + `:242` (arrows: `navigateToOrder` → `loadOrder(targetId)` → `setOrder(data.order)`), `:540-541,559-560` (the arrows are disabled only while loading), `:290` (`if (!order && loading)` — the waiting state is drawn only when there is NO order; `order` is never cleared on close: the only `setOrder(null)` is `:262`, a failed load), `:218-220`.
  - «الطلبات»: `src/components/screens/OrdersScreen.tsx:1317-1319` (ONE window mounted for the whole visit: `orderId={selectedOrderId} isOpen={!!selectedOrderId}`).
  - re-reads of the same order under an open form, none of which carries the version in its own write: `OrderDetailModal.tsx:480-483` (after any call result; `src/components/orders/ConfirmationActions.tsx:206` posts `/api/orders/:id/contact-attempts` with no `expectedVersion` — 0 hits for it in that route), `:596-598`, `:716-717` (`PUT /api/orders/:id/pieces` — no version either), `:726-727`, `:740-741`.
  - the door: `src/app/api/orders/[id]/route.ts:1061-1066` (only a FOREIGN active lock refuses; no lock of her own is required), `:1252` (the version is compared with the order named in the URL — it matches), `:2270-2283` (`DUPLICATE_PHONE` — the one check that happens to stop the customer case when the phone is left as it is and the two orders are two customers), `:1886-1891` + `src/lib/price-confirmation.ts:66-86` (a line with no stored counterpart is «a product she ADDED» and is not asked; a moved count passes when its price is a visible offer's), `:1017-1018` (`orders.change_price` is asked only when a figure moves).
- What that auditor saw: three ways in, one hole.
  (a) The arrows. With «تعديل» open on order A, «الطلب التالي» shows order B with the SAME card instances: «معلومات العميل» is still a form holding A's name, phone, governorate and address; «بيانات الطلب» still holds A's lines, discount and notes. «حفظ» sends them to `/api/orders/<B>` with B's version.
  (b) «الطلبات» on a slow line. After A was opened and closed, pressing B's row opens the window titled «الطلب A», with A's customer and A's live buttons, until `GET /api/orders/B` answers. «تعديل» pressed in that moment fills the form from A; B then arrives under it.
  (c) The same order at a newer version. A sibling control re-reads the order while the form is open; the save says «I read version N+1» and carries the fields of version N, so what a colleague, an applied change request or the WhatsApp bot (AGENTS.md: it «changes the name, address, city, notes and offer of the customer's own orders») wrote in between is written back, with no conflict.
- Proof: test-proof — five tests in three files, the first two files through the REAL `OrderDetailModal` with the real cards:
  [`frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx.md`](../proofs/frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx.md)
  ```
  × «معلومات العميل»: the first customer is not written onto the second order
  AssertionError: [{"url":"/api/orders/o2","body":{"expectedVersion":7,"customerName":"زبون تجريبي الأول","customerPhone":"0790000009","customerAltPhone":null,"customerAddress":"عمّان - شارع تجريبي 1","regionId":"r1"}}]: expected [ { url: '/api/orders/o2', …(1) } ] to deeply equal []
  × «بيانات الطلب»: the first order's lines are not written onto the second order
  AssertionError: [{"url":"/api/orders/o2","body":{"expectedVersion":7,"items":[{"productId":"pA","quantity":3,"unitPrice":"30","priceChecked":false}],"discountAmount":0,"customerNotes":"التوصيل بعد الخامسة"}}]: expected [ { url: '/api/orders/o2', …(1) } ] to deeply equal []
  ```
  [`frontend/the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx.md`](../proofs/frontend/the-order-window-does-not-show-the-previous-order-while-the-next-one-loads.test.tsx.md)
  ```
  × does not draw order A under the press on order B while B is loading
  AssertionError: the window opened on B shows A: expected { title: true, customer: true } to deeply equal { title: false, customer: false }
  × and «تعديل» pressed in that moment does not end as order A's customer saved onto order B
  AssertionError: [{"url":"/api/orders/o2","body":{"expectedVersion":7,"customerName":"زبون تجريبي الأول","customerPhone":"0790000009","customerAltPhone":null,"customerAddress":"عمّان - شارع تجريبي 1","regionId":"r1"}}]: expected [ … ] to deeply equal []
  ```
  [`frontend/an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx.md`](../proofs/frontend/an-open-customer-form-does-not-write-back-what-somebody-else-changed.test.tsx.md)
  ```
  × does not write the old address back under the new version
  AssertionError: {"expectedVersion":4,"customerName":"زبون تجريبي المصحّح","customerPhone":"0790000001","customerAltPhone":null,"customerAddress":"عمّان - العنوان القديم 1","regionId":"r1"}: expected true to be false
  ```
  What the door then does with those requests is code-proof (lines above); no database run.
- Backlog: none found (`grep -n "الأسهم\|CustomerCard\|OrderLinesCard" BACKLOG_P2.md DEFERRED.md` → RV200, RV470, RV481, RV620, RV1301: other subjects).

**Lead's note** — Three auditors met this hole from three sides: the arrows (runtime run by the lead), the same hole as a component test (orders), and its wider form — a window re-opened on another order over a slow line, or the same order re-read under an open form (frontend).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-02](../02-fix-plan.md#f-02))

*`lead-02`* — logical rule — «a card's input is of one order». Code: `OrderDetailModal.tsx` — `key={order.id}` on `OrderLinesCard`, `CustomerCard`, `ShippingSection`, `OrderNotes` (the pieces card already has one); `navigateToOrder` asks through the drafts registry of A-001 before it loads. Tests: `a-draft-does-not-outlive-its-order.test.tsx` (open the form on A, go to B → the form is closed; no PATCH carries B's id with A's lines); [`runtime/s1-prevnext.mjs.md`](../proofs/runtime/s1-prevnext.mjs.md) must show «formOpen: false». Risk: a keyed card remounts when the order changes — any state that was meant to survive the arrows (none found) is lost. Protected by the existing tests of the order window (listed in the step). Migration no. Money/stock/customer data: no door changed.

*`orders-01`* — rule — the window's cards are born per order. Code: in `OrderDetailModal.tsx` give `CustomerCard`, `OrderLinesCard`, `ShippingSection`, `OrderNotes`, `ConfirmationActions` `key={order.id}` (the id only, so a save that moves the version does not close another card's form); reset `channelOpen`/`channelDraft` in `navigateToOrder`; one `dirty` registry in the window (each card reports `onDirty(name, boolean)`) and `navigateToOrder` asks before leaving when it is not empty; correct the comment at :255-258. Tests that must fail before and pass after: the two above, plus «the arrows ask when a draft is open». Risk: low (a remount only when the order changes). migration no · money/stock/customer-data: no arithmetic and no schema touched; the fix protects all three.

*`frontend-01`* — rule — «a form is opened on one order at one version, and dies with it». Code: (1) `OrderDetailModal`: `key={order.id}` on `CustomerCard` and `OrderLinesCard`; draw the waiting state whenever the order held is not the one asked for (clear `order` on close and when `orderId` changes); ask before the arrows while a card has an open form. (2) In both cards capture `order.id` and `order.version` in `openForm` and send THAT version, or send only the fields she changed, as `src/components/ops/PrepEditSheet.tsx:79-88` already does; on 409 keep the form and say the order changed. Tests that must fail before and pass after: the three files above; a card-level twin for `OrderLinesCard`; «a 409 keeps what she typed». Risk: low — client only, the door already refuses a stale version. Migration: no. Money/stock/customer-data: the save path of customer data and order lines is touched; no arithmetic.

---

<a id="a-003"></a>
## A-003 — An unsaved change of the address or the governorate in «معلومات العميل» is dropped by «تأكيد الطلب»: the order is confirmed to the old address

| | |
|---|---|
| Severity | **حرج** (critical) |
| Area | Orders and the order window |
| Class | draft-loss |
| Proof | run in the local app |
| Closed by | [F-01](../02-fix-plan.md#f-01) |
| Found as | `lead-03` |

**Where**

`src/components/orders/CustomerCard.tsx:96-103` (the form is the card's own state), `:213-214` (the only write, `patchOrder(order.id, { expectedVersion: order.version, … })`); `src/components/orders/OrderDetailModal.tsx:686` (no key, no dirty signal); `src/components/orders/ConfirmationActions.tsx:636-637` (`formDisabled` knows nothing of it).

**What happens**

«معلومات العميل» → «تعديل», type the address the customer just gave and pick another governorate, do not press «حفظ بيانات العميل», press «تأكيد الطلب» → «تأكيد». The order is confirmed with the OLD address and governorate (so also the old delivery fee); the form stays open on screen showing the new address on the confirmed order.

**What should happen**

as A-001 — no decision over an open edit.

**Steps to reproduce**

1. a NEW order in «دمشق». 2. «معلومات العميل» → «تعديل» → address «حلب — شارع جديد ٢٠», governorate «حلب». 3. «تأكيد الطلب» → «تأكيد». 4. the order is «مؤكد», governorate «دمشق», the old address.

**Proof**

runtime-proof — [`runtime/s4-customer-draft.mjs.md`](../proofs/runtime/s4-customer-draft.mjs.md):
```
before: v1 NEW/NEW … addr=«شارع تجريبي ١» region=دمشق
writes: POST /api/orders/:id/contact-attempts 200 | POST /api/orders/:id/confirmation 200
after: v2 CONFIRMED/CONFIRMED … addr=«شارع تجريبي ١» region=دمشق
customer form still open on screen: {"formOpen":true}
```

**Who is hurt**

customer (the parcel goes to the old address) · owner / money (a failed delivery or a return, the wrong governorate's fee) · courier

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-01](../02-fix-plan.md#f-01))

the drafts registry of A-001 (`CustomerCard` registers when its fields differ from the saved customer). Tests: the A-001 test with the customer card; [`runtime/s4-customer-draft.mjs.md`](../proofs/runtime/s4-customer-draft.mjs.md). Risk and protection as A-001. Migration no. Customer data: nothing new leaves.

---

<a id="a-004"></a>
## A-004 — A colour changed in «المقاس واللون لكل قطعة» but not saved is dropped by «تأكيد الطلب», and the box silently flips back

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | draft-loss |
| Proof | run in the local app |
| Closed by | [F-01](../02-fix-plan.md#f-01) |
| Found as | `lead-04` |

**Where**

`src/components/orders/OrderPieces.tsx:37` (`draft`), `:45` (rebuilt from the saved units on every load), `:77` (`onSaved`); `src/components/orders/OrderDetailModal.tsx:712-713` (keyed by `order.version`: the confirmation moves the version, the card remounts and shows the saved colour again).

**What happens**

the piece is saved as «S · أسود». She changes the box to «M · أبيض» (the customer changed his mind) and presses «تأكيد الطلب» without «حفظ القطع». The order is confirmed with «S · أسود»; after the confirmation the box shows «S · أسود» again, with no word.

**What should happen**

as A-001 — an unsaved box shuts the decisions («القطع تغيّرت — احفظها أولاً»).

**Steps to reproduce**

1. a NEW order of a product with variants. 2. choose «S · أسود» → «حفظ القطع». 3. change the box to «M · أبيض», do not save. 4. «تأكيد الطلب» → «تأكيد». 5. the confirmed order's piece is «S · أسود».

**Proof**

runtime-proof — [`runtime/s-multi.mjs.md`](../proofs/runtime/s-multi.mjs.md) (scenario s7):
```
saved pieces: [["S · أسود"]] · box shows: S · أسود
she changes the box to: M · أبيض (not saved)
writes: POST …/contact-attempts 200 | POST …/confirmation 200
server: v2 CONFIRMED/CONFIRMED … · saved pieces: [["S · أسود"]]
box shows after confirm: S · أسود
```

**Who is hurt**

customer (wrong colour / size) · owner (a return) · warehouse (picks what the order says)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-01](../02-fix-plan.md#f-01))

the drafts registry of A-001 (`OrderPieces` registers when a box differs from the saved unit). Tests: the A-001 test with the pieces card; `s-multi.mjs s7`. Migration no. Stock: no door changed.

---

<a id="a-005"></a>
## A-005 — «حفظ القطع» on one line throws away the unsaved size/colour picks of the other lines, and says «تم الحفظ»

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-06](../02-fix-plan.md#f-06) |
| Found as | `orders-03` |

**Where**

src/components/orders/OrderPieces.tsx:37 (one `draft` for all lines) · :57-64 (`save(line)` PUTs that line only) · :76 (`await load()`) · :40-45 (`load` rebuilds EVERY line's draft from the server) · :123-125 (one «حفظ القطع» per line, no busy state) · src/components/orders/OrderDetailModal.tsx:713 (`key={`${order.id}:${order.version ?? ''}`}` — any version move remounts the card too)

**What happens**

an order with two lines of products that have variants. She picks the pieces of line 1 and of line 2 and presses «حفظ القطع» under line 1: line 1 is saved, the card says «تم الحفظ», and line 2's boxes go back to what is stored. The same loss hits any unsaved pick when another card of the window saves.

**What should happen**

saving a line leaves the other lines' picks in their boxes (or one press saves every line).

**Steps to reproduce**

1. Open an order with two variant lines. 2. Change a piece on line 1 and a piece on line 2. 3. «حفظ القطع» under line 1. 4. Line 2 shows the stored colour again; the message is «تم الحفظ».

**Proof**

test-proof — [`orders/saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx.md`](../proofs/orders/saving-one-lines-pieces-keeps-the-other-lines-picks.test.tsx.md) → `the colour she picked for line 2 was replaced by the stored one while the card said «تم الحفظ»: expected 'b-red' to be 'b-blue'`

**Who is hurt**

customer (wrong colour or size shipped when she does not see the box went back) · stock (the wrong variant is reserved and picked) · girls.

**Confidence** — high (test). An EMPTY piece is caught at the yes when PIECES is a required field (`required-before-confirm.ts`); a pick that went back to an OLDER colour is not.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-06](../02-fix-plan.md#f-06))

rule — a save touches the line it saved. Code: in `OrderPieces.save` replace `await load()` by a merge (re-read, keep `draft[id]` for every line whose draft differs from its stored units); key the card by `order.id` alone and re-read with the same merge when the version moves; a `busy` flag per line. Tests: the one above + «a save in another card keeps the picks». Risk: low. migration no · stock: yes (protects) · money: no.

---

<a id="a-006"></a>
## A-006 — A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | run in the local app + code read |
| Closed by | [F-05](../02-fix-plan.md#f-05) |
| Found as | `lead-05` · `orders-05` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* A refused «تأكيد» shows a green tick on the button and writes the reason behind the dialog; the call line says «CONFIRMED» on an order that is not

**Where**

`src/components/ui/Button.tsx:131-141` (the tick and the «confirm» haptic are shown whenever the `onClick` promise RESOLVES); `src/components/orders/ConfirmationActions.tsx:336-352` (`handleQuickSubmit` resolves whether `submitAction` returned `true` or `false`), `:269-275` (the refusal sentence goes to `setFeedback`), `:528-539` (the feedback banner is drawn in the card, outside and under the `<Modal>` of `:542`), `:204-223` + `:227-238` (two requests: the contact line is written with `result: 'CONFIRMED'` before the confirmation is asked), `:286` (`finally` only — a failed second request is not caught, nothing is said).

**What happens**

when the confirmation door refuses (somebody saved the order a moment earlier → 409 `VERSION_CONFLICT`; or `CALL_REQUIRED`, `REGION_REQUIRED`, a network cut), the dialog «تأكيد الطلب» stays open, its button flashes ✓, and the sentence «تم تسجيل محاولة الاتصال لكن فشل تحديث حالة الطلب: …» is drawn under the blurred backdrop where she cannot read it. The order is still «جديد», and its call log now holds a line «CONFIRMED». If the second request dies on the network nothing at all is said.

**What should happen**

a refusal is said where she is looking (inside the dialog), the button shows a failure, and a call line never claims an outcome the order did not take.

**Steps to reproduce**

1. user A opens a NEW order's window. 2. user B changes the same order's lines and saves. 3. A presses «تأكيد الطلب» → «تأكيد». 4. the dialog stays, the button shows ✓, the red sentence is behind the dialog; the order is still «جديد»; «سجل الاتصالات» has a line «CONFIRMED».

**Proof**

runtime-proof — [`runtime/s-multi.mjs.md`](../proofs/runtime/s-multi.mjs.md) (scenarios s9 and s11; screenshot [`runtime/shots/s9-after.jpg`](../proofs/runtime/shots/s9-after.jpg)):
```
A pressed confirm → writes: POST …/contact-attempts 200 | POST …/confirmation 409
server: v2 NEW/NEW qty=2 … · attempts: [":CONFIRMED"]
S11 (the second request cut): writes: POST …/contact-attempts 200 · she was told: [] · server: v1 NEW/NEW · attempts: [":CONFIRMED"]
```

**Who is hurt**

girls (believe the order is confirmed and move on) · supervisor (a call log that contradicts the order) · customer (an order nobody confirmed)

**Confidence** — high for the tick and the hidden sentence (screenshot); the neutral contact result is a design choice (see decisions)

**Backlog** — none found

**Also found as `orders-05`** — *a stale window never reloads after 409 `VERSION_CONFLICT`; every retry writes one more contact attempt*

- Where: src/components/orders/ConfirmationActions.tsx:205-223 (step 1 always writes the attempt) · :227-238 (step 2 with `expectedVersion: order.version`) · :269-276 (the generic refusal: a message, `return false`, no `onRefreshOrder()`) · src/app/api/orders/[id]/confirmation/route.ts:854-862 (the 409: «تم تعديل هذا الطلب بواسطة مستخدم آخر. يرجى تحديث الصفحة قبل الحفظ.») · src/app/api/orders/[id]/contact-attempts/route.ts:380-403 (auto-close on the counted no-answers; the route asks no version) · no file under src/components/orders handles `VERSION_CONFLICT` (grep)
- What that auditor saw: the order moved under her open window (a supervisor's edit, the customer's post-order addition, the WhatsApp bot's change). She presses «تأكيد»: the call line is written, the status is refused, the card says «تم تسجيل محاولة الاتصال لكن فشل تحديث حالة الطلب: تم تعديل هذا الطلب بواسطة مستخدم آخر. يرجى تحديث الصفحة قبل الحفظ.» The window keeps the old version and offers no reload; each new press adds a contact line and is refused again, until she closes and reopens. With «لا يرد» each press is a counted no-answer.
- Proof: code-proof (lines quoted above).

**Independent check of `orders-05`** — CONFIRMED

- Evidence re-read: src/components/orders/ConfirmationActions.tsx:206 — ``const attRes = await apiFetch(`/api/orders/${order.id}/contact-attempts`, {`` runs before :237 — `expectedVersion: order.version,`. The generic refusal (:269-276) ends `return false;`, and `await onRefreshOrder();` exists only on success (:283, :315).
- Corrections: (1) Lines hold (step 2 is 225-239). (2) The missing reload is pinned as intended by a repo test for the twin dialog's second try: src/components/orders/the-order-window-asks-about-a-confirmed-twin.test.tsx:148-159 («…the window is not refreshed under her…», `expect(onRefreshOrder).not.toHaveBeenCalled();`). The fix therefore changes a pinned behaviour and that test has to be decided with it. (3) "Offers no reload": there is no button, but the refusal sentence itself tells her to refresh the page. (4) The «لا يرد» half is real only where call-proof, the plan and the rounds are off. «لا يرد» sends `{ action: 'contact_result', result: 'NO_ANSWER' }` (:377), and the attempts door asks no version, counts every such line and ends the order at the third (src/app/api/orders/[id]/contact-attempts/route.ts:343-345 and 380-389; `NO_ANSWER_LIMIT = 3`). With call-proof on, a blind repeat is refused before anything is written (:263 `if (proofOn) {`).
- Backlog: not in the backlog as such. RV608 (the attempt is written before the confirmation door refuses and stays on the log — «نفس نمط كل رفض بعد محاولة») covers the extra line in general. RV612 is the stale version met after the twin question. Neither names the missing reload.
- On the severity: fits.

**Lead's note** — Seen a third time in the lock-expiry run ([`runtime/lock-expiry.mjs.md`](../proofs/runtime/lock-expiry.mjs.md)): after a colleague saved 3 pieces, her `PATCH` is refused 409 with the red line «تم تعديل هذا الطلب بواسطة مستخدم آخر. يرجى تحديث الصفحة قبل الحفظ.», and the window keeps drawing the old order (the pieces card still shows «القطعة 1» of a 3-piece order) until she reloads the page herself.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-05](../02-fix-plan.md#f-05))

*`lead-05`* — logical rule — «a button says what the door said». Code: `handleQuickSubmit` throws (or returns a rejected promise) when `submitAction` returned `false`, so `Button` shows its failure state; the feedback sentence is drawn inside the `<Modal>` (and the dialog scrolls to it); `submitAction` gets a `catch` that says «انقطع الاتصال — لم يُحفظ القرار»; the contact line of step 1 is written with the neutral result (`ANSWERED`) and the outcome is added by the confirmation door in its own transaction (or the two requests become one door). Sweep the other callers of `Button` whose handlers swallow a failure and resolve (`grep -n "onClick={async" src/components` → handlers that `return false`/`setError` without throwing). Tests: `ConfirmationActions` — a 409 from the confirmation door leaves no tick and shows the sentence inside the dialog; `Button.test.tsx` stays green. Risk: any caller that relied on «resolve = success» while showing its own error gets a red flash as well — that is the intent. Migration no. Money/stock no.

*`orders-05`* — in `submitAction`, on `code === 'VERSION_CONFLICT'` call `onRefreshOrder()` and keep the form open with the note; better, send the transition first when the action has one, or let the confirmation door write the attempt inside its own transaction. Tests: «a 409 reloads the order and the next press carries the new version»; «one press writes one attempt». Risk: medium — the call-proof doors rely on the order of the two calls. migration no · money/stock no.

---

<a id="a-007"></a>
## A-007 — After an edit of the lines the order keeps the OLD offer and the OLD «السعر شامل التوصيل» (the delivery fee is added to an offer that includes it, or not added to one that does not) — and the old gift count and cost estimate

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | money |
| Proof | run in the local app + code read |
| Closed by | [F-10](../02-fix-plan.md#f-10) |
| Found as | `lead-06` · `orders-11` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* After an edit of the lines to another offer, the order keeps the OLD offer and the OLD «السعر شامل التوصيل»: the delivery fee is added to an offer that includes it, or not added to one that does not

**Where**

`src/components/orders/OrderLinesCard.tsx:379-388` (the card sends `items: [{ productId, quantity, unitPrice, priceChecked }]` — no `offerId`), `src/components/orders/ProductLinesEditor.tsx:241` (`adoptedOfferFor`) and `:281-300` (the offer box follows the count on screen); `src/app/api/orders/[id]/route.ts:2487-2491` («This door binds no offer (its item schema has no `offerId`)»), `:2044` and `:2137` (`priceIncludesDelivery: existing.priceIncludesDelivery === true` — carried from the row, never re-derived); `src/lib/offer-delivery.ts` (the rule used at creation only).

**What happens**

the lines card shows an offer picker («قطعة واحدة (1 × 7.00)», «قطعتين + هدية (3 × 14.00)» …) and follows the count, but what is saved is count and price only. Order A was created on «قطعة واحدة» (delivery NOT included); edited in the card to «قطعتين + هدية» (3 pieces, 14.00, an offer whose box «السعر شامل التوصيل» is ticked) → saved: 3 pieces, 14.00, offer still «قطعة واحدة», `priceIncludesDelivery: false` — the courier fee will be added on top of an offer that promises delivery. Order B the other way round (created on the inclusive offer, edited down to one piece at 7.00) keeps `priceIncludesDelivery: true` and the old offer's name — no fee is charged on a price that does not include it. The card header keeps saying «عرض: &lt;the old offer>».

**What should happen**

what the picker shows is what is saved: the offer of the line, its «شامل التوصيل» and its gift follow the edit — or the picker is not drawn as an offer picker.

**Steps to reproduce**

(HTTP, the body the card sends) 1. `POST /api/orders` items `[{productId: soap, offerId: «قطعة واحدة», quantity: 1, unitPrice: 7}]` → `incl: false`. 2. `PATCH /api/orders/<id>` `{expectedVersion: 1, items: [{productId: soap, quantity: 3, unitPrice: "14", priceChecked: false}], discountAmount: 0, customerNotes: null, reason: …}` → 200. 3. `GET` → `quantity 3, sellingPrice 14, offer «قطعة واحدة», priceIncludesDelivery false`. The mirror for B.

**Proof**

runtime-proof — [`runtime/l4b.mjs.md`](../proofs/runtime/l4b.mjs.md):
```
A created on «قطعة واحدة» (delivery NOT included): {"qty":1,"offer":"قطعة واحدة","selling":7,"incl":false}
A after the card's edit to 3 pieces at 14 (the picker showed «قطعتين + هدية», delivery INCLUDED): 200 {"qty":3,"offer":"قطعة واحدة","selling":14,"incl":false}
B created on «قطعتين + هدية» (delivery INCLUDED): {"qty":3,"offer":"قطعتين + هدية","selling":14,"incl":true}
B after the card's edit to 1 piece at 7 (the picker showed «قطعة واحدة», delivery NOT included): 200 {"qty":1,"offer":"قطعتين + هدية","selling":7,"incl":true}
```

**Who is hurt**

money (a delivery fee lost on every downgrade from an inclusive offer; a fee charged against the printed promise on every upgrade) · customer · reports by offer (the order is counted under the offer it left)

**Confidence** — high for the saved rows; what the owner wants on a re-bind is a decision

**Backlog** — none found (the code comment at `route.ts:2487` calls «binds no offer» deliberate — for the gift; it does not speak of the delivery promise)

**Also found as `orders-11`** — *a direct lines save leaves `Order.offerId`, `Order.freeQuantity` and `estimatedCostOfGoods` at their old values*

- Where: src/app/api/orders/[id]/route.ts:2146-2155 (the direct path writes `sellingPrice`, `quantity`, `totalAmount`, `productId`) · :2163-2186 (`freeQuantity` and the cost are rewritten only `if (lineApply)`) · :2488-2492 («This door binds no offer») · :2530-2540 (the gift is carried by product) · no `updateData.offerId` anywhere in the file (grep) · in sight: src/components/orders/OrderDetailModal.tsx:782-785 («العرض / الكمية: {order.offer?.name || 'مباشر'} ({order.quantity} … + {order.freeQuantity} هدية)») · src/components/orders/OrderLinesCard.tsx:430-433 (the «عرض: …» chip)
- What that auditor saw: before confirmation she changes the lines (an offer of 3 becomes 1 piece). The lines, the total and the COD are right — one `computeCod`, one transaction — but the order still names the old offer, the old gift count and the cost struck at creation; «الملخص المالي» goes on showing the old offer beside the new count; the profit reads the old cost; the waybill's piece count reads `Order.freeQuantity`.
- Proof: code-proof (lines quoted above).
- Backlog: RV2675 (offerId) · RV404 · RV423 · RV578 · RV244 (freeQuantity and cost) · RV241 (the waybill count) · RV481 (an ended offer in the card)

**Independent check of `orders-11`** — PARTLY

- Evidence re-read: Confirmed core: src/app/api/orders/[id]/route.ts:2163 — `if (lineApply) {` is the only place that writes `updateData.freeQuantity` (:2166) and `updateData.estimatedCostOfGoods = recost.cost;` (:2183); the file never writes `offerId`. Refuted part: src/lib/couriers/dispatch.ts:169-172 — `const counted = lines.length > 0 ? lines.reduce((n, l) => n + l.quantity + l.freeQuantity, 0) + added : (order.quantity ?? 1) + (order.freeQuantity ?? 0) + added;`.
- Corrections: (1) "The waybill's piece count reads `Order.freeQuantity`" is wrong today. The courier's count (dispatch.ts:441 `pieces: piecesInParcel(order),`, lines selected at :287) and the printed waybill (src/lib/waybill.ts:221 `qty: i.quantity + i.freeQuantity`) read the lines; the head is read only for an order with no lines. Drop "stock and courier (piece count on the waybill)" from the hurt and "stock yes" from the fix line. (2) "The profit reads the old cost" holds only until delivery. Delivery rewrites the cost from the real draw (src/lib/stock-consumption.ts:381-389, `if (taken > 0 && short === 0) {`) or from the fixed figures on a short shelf (:403-410). Only a short or empty shelf with a line that has no fixed figure keeps the stale estimate for good. (3) The window line is OrderDetailModal.tsx:784.
- Backlog: all seven references are right. RV2675: the lines edit does not touch `Order.offerId`. RV404, RV423, RV578, RV244: the direct lines save re-syncs neither `Order.freeQuantity` nor `estimatedCostOfGoods` (RV578: «بتضل على رقم الإنشاء لحد التسليم»). RV241: the waybill count from `Order.freeQuantity` — its cited file `src/lib/courier-dispatch.ts:250` no longer exists and the code has moved past it. RV481: `OrderLinesCard` opens a saved line whose offer has ended. The finding adds nothing the backlog does not hold.
- On the severity: overstated — no wrong piece count follows and the cost is re-struck at delivery; what remains is a stale offer name and gift count on screen and a stale estimate before delivery.

**Lead's note** — The severity rests on the delivery promise (runtime-proven, [`runtime/l4b.mjs.md`](../proofs/runtime/l4b.mjs.md)). The independent check narrowed the second half (A-007): the waybill and the courier count the pieces from the lines, not from the stale head, and the cost is struck again from the real draw at delivery — what stays wrong before delivery is the offer name, the gift count on the head and the cost estimate.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-10](../02-fix-plan.md#f-10))

*`lead-06`* — logical rule — «the offer an order carries is the offer of its lines» (needs the owner's ruling, see decisions: does an edit re-bind the offer and its delivery promise, or keep the promise the customer first saw?). Code if «re-bind»: `OrderLinesCard.save` sends `offerId` per line; the PATCH item schema accepts it; `order-line-edit.ts` / the PATCH door re-derive `offerId`, `priceIncludesDelivery` (through `offersSayDeliveryIncluded` + the store policy) and the gift from the bound offer, inside the same transaction; the totals go through `computeCod` as today. Tests: `the-offer-follows-the-lines-edit.test.ts` (the two cases above), `an-offer-price-has-one-door.test.ts`, `multi-line.test.ts`, the money guard tests stay green. Risk: money arithmetic is touched (a fixed blocker of AGENTS.md → its own PR, owner's sign-off); a confirmed order's edit goes through change requests (`order-line-apply.ts`) and must carry the same fields. Migration no. Money yes · stock yes (gift units) · customer data no.

*`orders-11`* — run the two writes of the `lineApply` block on the direct path too; clear `offerId` when the lines no longer match it. Tests: route tests «a direct lines save rewrites freeQuantity and the cost», «offerId is cleared when the count leaves the offer». Risk: medium — it changes cost arithmetic, a fixed blocker class («money arithmetic changed»): the owner's go first. migration no · money yes · stock yes (the gift count).

---

<a id="a-008"></a>
## A-008 — The manual order door accepts any price, zero included, with no price key and no alert

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | permission |
| Proof | run in the local app |
| Closed by | [F-11](../02-fix-plan.md#f-11) |
| Found as | `lead-07` |

**Where**

`src/app/api/orders/route.ts:230-284` (schema: `unitPrice: amount(100000)`, `sellingPrice: amount(100000).optional()`), `:350` (`unitPrice: sellingPrice ?? 0` — a missing price is zero), the whole POST has no `orders.change_price` question (`grep change_price src/app/api/orders/route.ts` → nothing) while the edit door asks it (`src/lib/order-price-gate.ts`, `src/app/api/orders/[id]/route.ts`); `src/app/api/control/discount-alerts/route.ts:24-28` (the control screen lists only `discountAmount > 0`).

**What happens**

whoever holds `orders.create` can save an order of a product whose offer is 10.00 at 1.00, at 0.00, or 3 pieces at 0.00; the order names the offer and carries a price that is not the offer's. «تنبيهات الخصومات» never shows it (it reads the discount field only), the agents' desk draws «0.00 USD» with no mark, and the price key the owner can untick in «الصلاحيات» is not asked at creation.

**What should happen**

the price of a new order is the offer's (or the catalogue's) unless the creator holds the price key, and a price below it is visible to control.

**Steps to reproduce**

(as the seeded moderator) 1. `POST /api/orders` `{…, items: [{productId: cream, offerId: «قطعة واحدة» (10.00), quantity: 1, unitPrice: 1}]}` → 200, total 1.00. 2. the same with no price (`productId` + `offerId`, no `sellingPrice`) → 200, total 0. 3. `{items: [{productId: cream, offerId: null, quantity: 3, unitPrice: 0}]}` → 200, total 0. 4. `GET /api/control/discount-alerts?days=30` → no rows.

**Proof**

runtime-proof — [`runtime/l1-l4.mjs.md`](../proofs/runtime/l1-l4.mjs.md):
```
walk-moderator (a) items[] offer «قطعة واحدة»=10, sent unitPrice 1 → 200 {"n":"SY1-2026-0063","qty":1,"selling":1,"total":1}
walk-moderator (b) shorthand, no price → 200 {"n":"SY1-2026-0064","selling":0,"total":0}
walk-moderator (c) 3 pieces, no offer, unitPrice 0 → 200 {"n":"SY1-2026-0065","qty":3,"selling":0,"total":0}
discount alerts: 200 rows 0
```

**Who is hurt**

owner / money (an order sold under its price with no trace on the control screen) · girls (confirm a 0.00 order)

**Confidence** — high for the door; medium for who holds `orders.create` without the price key on the live site (not looked at)

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-11](../02-fix-plan.md#f-11))

logical rule (owner's ruling needed on who may price) — «a new order's price is the offer's unless the creator may change prices; zero is never a price by omission». Code: `src/app/api/orders/route.ts` — refuse a line with an offer whose total differs from `offer.sellingPrice` (and a line with no offer below the catalogue price) unless `can(user, 'orders.change_price')`; refuse a missing price in the shorthand instead of `?? 0`; `discount-alerts/route.ts` also lists orders whose goods total is below their offers' (a computed «خصم بالسعر»). Tests: route tests for the three bodies above per role; `multi-line.test.ts` and the money guards stay green. Risk: order creation is a fixed blocker (own PR, owner's sign-off); importers and Telegram use other doors and are not touched. Migration no. Money yes.

---

<a id="a-009"></a>
## A-009 — The staff order door takes a product of ANOTHER store: a Syrian order is created on a Jordanian product

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | tenancy |
| Proof | run in the local app |
| Closed by | [F-11](../02-fix-plan.md#f-11) |
| Found as | `lead-11` |

**Where**

`src/app/api/orders/route.ts:405-415` (`db.product.findMany({ where: { id: { in: productIds }, companyId }, … })` — the comment says «tenant-validated, so an order can never reference another company's product»: the store is not asked) · `:197` (`requireContext()` gives `storeId`, used for the order row at `:396`) · the region IS held to the store's country at `:425-431`, the product is not · compare the system door, which refuses it: `POST /api/v1/orders` with a key bound to the Syrian store and a Jordanian product code → 422 `PRODUCT_UNKNOWN`

**What happens**

a moderator standing in the Syrian store (USD) sends a line whose `productId` is a product of the Jordanian store: 200. The order SY1-2026-0060 is written in the Syrian store, in USD, on «كريم تجريبي — المسار الذهبي (الأردن)», a product whose price list is in JOD and whose stock lives in the Jordanian store. The screen never offers such a product (the list is the store's own), so this is the server accepting what the screen hides — and what a stale tab sends after the store was switched in another tab (lead two-tabs finding).

**What should happen**

the door reads the products with the store (`inStore(companyId, storeId)`), and answers 404 «أحد المنتجات غير موجود في متجرك» for a product of another store, like the v1 door.

**Steps to reproduce**

1. two stores (SY in USD, JO in JOD). 2. sign in as a moderator, stand in the SY store. 3. `POST /api/orders` `{ customerName, customerPhone: a Syrian number, customerAddress, customerCity, regionId: a Syrian governorate, items: [{ productId: <a product of the JO store>, quantity: 1, unitPrice: 10 }], source }`. 4. answer 200, order number `SY1-…`, `currency: "USD"`, `productNameSnapshot` = the Jordanian product.

**Proof**

runtime-proof — the scenario builder's probe on the local app ([`runtime/scenario-notes.md`](../proofs/runtime/scenario-notes.md) §3.37: request, answer 200, order SY1-2026-0060, and the two store ids), and the line above read by the lead.

**Who is hurt**

stock (a confirmation would reserve pieces of the other store's product) · money (a JOD price list sold in USD) · owner (reports of one store carry the other's product)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-11](../02-fix-plan.md#f-11))

logical rule — «an order's lines are products of the order's store». Code: `orders/route.ts:408` `where: { id: { in: productIds }, ...inStore(companyId, storeId) }` and the 404 sentence; the same check in the offers lookup of that door and in `PATCH /api/orders/[id]` when a line changes product. Tests (fail before, pass after): route test «a product of another store is refused before anything is written» + its control (own store → 200). What could break: seeded/legacy products with `storeId null` (100 in the seed) — `inStore` must keep whatever rule the product LIST uses for them; protected by `src/app/api/a-store-reads-its-own.test.ts` and the orders route tests. Migration no · money yes (which price list) · stock yes · customer data no.

---

<a id="a-010"></a>
## A-010 — «انتهت مهلة الطلب … وحاول مجدداً» on «طلب سريع جديد»: the second press is a second order (the browser form sends no Idempotency-Key)

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Orders and the order window |
| Class | race |
| Proof | run in the local app + failing test |
| Closed by | [F-04](../02-fix-plan.md#f-04) |
| Found as | `frontend-02` |

**Where**

- `src/lib/api-client.ts:12` (`REQUEST_TIMEOUT_MS = 15_000`), `:45-46` (`throw new Error('انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.')` — the abort ends the BROWSER's request only)
- `src/components/orders/CreateOrderModal.tsx:223` (`apiFetch('/api/orders', { method: 'POST', … })`, no key), `:309` (`toast.failed(err.message)`), `:311` (`setLoading(false)` — the button is lit again with every field kept), `:362`
- `src/app/api/orders/route.ts:186-193` (`const key = req.headers.get('idempotency-key'); return key && key.trim() ? withAppIdempotency(req, key, createOrder) : createOrder(req);`), `src/lib/app-idempotency.ts:17` («WITHOUT THE HEADER NOTHING CHANGES — the browser's form sends none and is answered exactly as before»)
- nothing else refuses the twin at creation: `src/app/api/orders/route.ts:829` (`handleIntakeDuplicates(… door: 'MANUAL_FORM' …)` — decides nothing unless the owner has switched a duplicates rule on, AGENTS.md P4)
- same construction: `src/components/orders/AiOrderModal.tsx:216,271,273` (`POST /api/orders/ai-intake`; 0 hits for `idempot` in that route) and `src/components/orders/ImportOrdersDialog.tsx:126-157,166-171` (one `POST /api/orders` per row through `apiJson`; a row that timed out is kept on screen as failed with that sentence, and «pressing import again» is designed to send exactly those rows again)

**What happens**

a `POST /api/orders` that the server finishes after second 15 (a busy morning, the minutes after a deploy — `src/lib/poll-timeout.ts:4-11` describes that server; or a phone whose connection drops after the request left) HAS created the order. The form says it failed and to try again; the retry is a new order: a second number and a second row in the queue. With «الزبون على الخط — أكّده الآن» ticked the first one stays unconfirmed (its confirm call was never made) and the second is created and confirmed.
What stands behind it, later and by a person: the advisory twin flag, «توأم الطلب يلحق السحب», and the confirm door's question on a second yes for the same product (`TWIN_CONFIRMED`, `src/lib/confirm-now.ts:20-28`). None of them stops the twin from being made.

**What should happen**

the retry of the same typed order is recognisably the same request, and the door answers with the first order — which it already does for any caller that sends the header.

**Steps to reproduce**

1. Account with `orders.create`: «الطلبات» → «طلب جديد» → phone 0790000001, «زبون تجريبي», address, governorate, a product. 2. DevTools → Network → a custom throttling profile with 16000 ms latency. Press «إنشاء الطلب». 3. After 15 s: toast «انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.», dialog intact, button enabled. Remove the throttle, press again → success. 4. «الطلبات»: two orders for 0790000001, seconds apart.

**Proof**

test-proof — [`frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx.md`](../proofs/frontend/a-timed-out-order-is-sent-again-as-the-same-order.test.tsx.md) (real `CreateOrderModal`; the first POST rejects with the timeout sentence, she presses again; the two identical bodies must carry one and the same `Idempotency-Key`):
```
× the second press sends the SAME order again — the same Idempotency-Key — not a new one
AssertionError: expected null to be truthy
```

**Who is hurt**

customer (called twice; two parcels if the twin is acknowledged or missed), girls (a twin to notice and cancel by hand), stock and money (a second COD shipment when nobody notices), owner (duplicated rows after an import retry).

**Confidence** — high for the mechanism (test + the route's own note). How often an answer takes 15 s is not measured here; RV1900 records staff seeing the same sentence.

**Backlog** — none found for this form (related: RV1900 — the sentence seen on «متابعة الشحن»; RV652 — «الضغطة التانية آمنة» on dispatch, the same idea on one door).

**Lead's note** — Proven again by the lead in the running app at 1280px ([`runtime/quick-order-slow.mjs.md`](../proofs/runtime/quick-order-slow.mjs.md)): the answer of `POST /api/orders` was held 17 seconds; after 16 the dialog said «انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.» with the button live; the second press answered «تم إنشاء الطلب SY1-2026-0083 بنجاح»; the server then held TWO orders for the one phone (SY1-2026-0082 and SY1-2026-0083, same line, 7.00 each). The browser sent two POSTs and no `Idempotency-Key`.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-04](../02-fix-plan.md#f-04))

rule — «a typed order travels under one key until the form is reset». Code: `CreateOrderModal` makes a key when the form opens/resets (`crypto.randomUUID()`), sends it as `Idempotency-Key` on every submit of that draft, and takes a new one when the body changes (the door refuses a different body under an old key); the same for `AiOrderModal` (its route must learn the header) and one key per row in `ImportOrdersDialog`. Tests: the file above; «a changed body gets a new key»; a route test that a repeated key returns the first order. Risk: low — the ledger exists and the app door already uses it. Migration: no. Money/stock/customer-data: ORDER CREATION is touched (a fixed blocker class — the owner's go is needed).

---

<a id="a-011"></a>
## A-011 — after the arrows the edit lock is released for the wrong order: the order she edited stays locked up to 5 minutes, and the first one stays locked while she walks the list

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | logic |
| Proof | failing test + code read |
| Closed by | [F-02](../02-fix-plan.md#f-02) |
| Found as | `orders-04` · `frontend-12` (found by more than one auditor, merged) |

**Where**

src/components/orders/OrderDetailModal.tsx:161 (`useOrderOwnership(orderId)` — the PROP) · :169-177 and :179-183 (both releases use the prop: `fetch(`/api/orders/${orderId}/lock`, { method: 'DELETE', keepalive: true })`, `releaseLockRef.current(orderId)`) · :359-361 (`ownership.acquireLock(order.id)` — the LOADED order) · src/hooks/useOrderOwnership.ts:99-101 (the heartbeat stops only when the prop changes) · :143-160 (`lockedOrderIdRef.current = orderId`, heartbeat) · :185-192 · no card releases after «حفظ» or «إلغاء» (`releaseLock` is called only at OrderDetailModal.tsx:181) · doors that refuse a foreign lock: src/app/api/orders/[id]/route.ts:1066-1075 · src/app/api/orders/[id]/confirmation/route.ts:141-152 (unless `orders.unlock`) · src/app/api/orders/[id]/shipping/route.ts:114 · src/app/api/orders/[id]/delivery-included/route.ts:115

**What happens**

(a) window opened on A, arrows to B, «تعديل» on B → lock on B. On close the window sends `DELETE /api/orders/A/lock`; B keeps the lock until it runs out (up to 5 minutes), and a colleague's save, yes or shipping move on B answers 423 «هذا الطلب يتم تعديله حالياً بواسطة …». (b) «تعديل» on A, then the arrows: the heartbeat renews A's lock every 45 s for as long as her window stays open on other orders.

**What should happen**

the lock follows the order being edited and is released when she leaves it (arrows, save, cancel, close).

**Steps to reproduce**

1. Open A. 2. «الطلب التالي» → B. 3. «تعديل» on B, «حفظ». 4. Close the window. 5. Another user opens B within 5 minutes → 423.

**Proof**

code-proof (lines quoted above; `releaseLock` at useOrderOwnership.ts:186-192 deletes the id it is handed, and the window hands it the prop).

**Who is hurt**

girls and supervisor (an order nobody is editing answers «قيد التعديل» for minutes) · a customer on the line with another agent.

**Confidence** — medium-high (read, not run). A jsdom test of the window with the real hook, counting the DELETE urls, would make it high.

**Backlog** — none found

**Also found as `frontend-12`** — *After the arrows, the edit lock is released on the order the window was FIRST opened on, not on the order she edited*

- Where: `src/components/orders/OrderDetailModal.tsx:161` (`useOrderOwnership(orderId)` — the prop), `:361` (`ownership.acquireLock(order.id)` — the order SHOWN), `:169-177` (unmount: `fetch(`/api/orders/${orderId}/lock`, { method: 'DELETE', keepalive: true })` — the prop), `:179-183` (close: `releaseLockRef.current(orderId)` — the prop); `src/hooks/useOrderOwnership.ts:157` (`lockedOrderIdRef.current = orderId` — what is really locked), `:46-50` (the heartbeat renews THAT id every 45 s), `:99-101,105-110` (stop and reset are keyed on the prop, which the arrows never change), `:185-192`; `src/lib/lock-config.ts:6-7` (5 minutes, 45 seconds); door `src/app/api/orders/[id]/route.ts:1061-1076` (423 `ORDER_LOCKED` «هذا الطلب يتم تعديله حالياً بواسطة …» for everybody else).
- What that auditor saw: open A, «الطلب التالي» to B, «تعديل» on B (the lock is taken on B), close the window → `DELETE /api/orders/A/lock` (she holds none there) and nothing for B: B answers 423 to colleagues until the lock runs out. And an order she edited and then left by the arrow keeps being renewed every 45 s for as long as the window stays open on other orders.
- Proof: test-proof — third test of [`frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx.md`](../proofs/frontend/a-form-left-open-does-not-ride-the-arrows-onto-the-next-order.test.tsx.md):
  ```
  × is released on THAT order when the window closes — not on the order the window was first opened on
  AssertionError: released: ["/api/orders/o1/lock"]: expected [ '/api/orders/o1/lock' ] to include '/api/orders/o2/lock'
  ```
  The «renewed while she walks on» half is code-proof (`useOrderOwnership.ts:46-50,99-101`).
- Backlog: none found for this cause. Same symptom from other writers: RV1666, RV1523 (the owner's note there: «القفل بينتهي لحاله بمدة قصيرة» — hence منخفض).

**Independent check of `orders-04`** — CONFIRMED

- Evidence re-read: src/components/orders/OrderDetailModal.tsx:174 — ``fetch(`/api/orders/${orderId}/lock`, { method: 'DELETE', keepalive: true }).catch(() => {});`` (the prop) against :361 — `const lock = await ownership.acquireLock(order.id);` (the loaded order). src/hooks/useOrderOwnership.ts:99-101 — `useEffect(() => { stopHeartbeat(); }, [orderId, stopHeartbeat]);`, while the arrows only run `await loadOrder(targetId);` (OrderDetailModal.tsx:279), so the prop never moves.
- Corrections: (1) All cited lines hold. The shipping door's condition is at src/app/api/orders/[id]/shipping/route.ts:108 (`if (editLockHeldByAnother(order, user))`); :114 is that block's `code: 'ORDER_LOCKED'`. (2) Step 5: opening B is not refused; the 423 comes on the colleague's «تعديل», save, yes or shipping move. (3) "Up to 5 minutes" is not the bound on the orders list (read, not run). There the window stays mounted and closing sets the prop to null (src/components/screens/OrdersScreen.tsx:1317-1319), so the second release (`if (!isOpen && inEditMode && orderId)`) never runs, `releaseLock` is never called and `lockedOrderIdRef.current` stays B. On her next return to the tab the hook renews B and restarts the heartbeat (useOrderOwnership.ts:84-87 — `else if (lockedOrderIdRef.current) { void renewLock().then((ok) => { if (ok) startHeartbeat(); }); }`). The server renews even an expired lock: src/lib/order-locks.ts:130 — `where: { id: params.orderId, lockedById: params.userId },` has no expiry condition. B then stays locked while she stays on the orders list with the tab in view. On the desk and the preparation screen the window unmounts on close, and the 5-minute bound holds.
- Backlog: not in the backlog (greps: `useOrderOwnership`, `lockedOrderIdRef`, «قفل التعديل»). Neighbours only: RV1666 and RV1523 (a release or a return does not clear `lockedById`, so the next agent can get 423) and RV28 (the hook turns every 409 of the claim door into «محجوز عند زميل»).
- On the severity: fits; the author's reason for lowering it (a 5-minute bound) does not hold on the orders list if correction 3 is right.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-02](../02-fix-plan.md#f-02))

*`orders-04`* — release `lockedOrderIdRef.current` instead of the prop in both effects; `navigateToOrder` releases before it loads; the cards call a release after save and cancel. Tests: a hook test «arrows, edit, close → DELETE goes to the edited order»; «the heartbeat stops when the loaded order changes». Risk: low. migration no · money/stock/customer-data no.

*`frontend-12`* — release `lockedOrderIdRef.current` (the hook knows what it locked) on close / unmount and when the shown order changes. Tests: the one above + «the arrow releases the order she leaves». Risk: low. Migration: no. Money/stock/customer-data: no.

---

<a id="a-012"></a>
## A-012 — «بيانات التتبع» remembers a courier she picked and cancelled (or picked on the previous order) and assigns it on the next «حفظ»; «— بدون —» cannot be chosen

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-17](../02-fix-plan.md#f-17) |
| Found as | `orders-06` |

**Where**

src/components/orders/ShippingSection.tsx:105 (`providerId` state) · :322 (opening resets tracking, fee and reason — not `providerId`) · :500 (`value={providerId || order.deliveryProviderId || ''}`) · :501 · :535 («إلغاء» only closes) · :543-544 (`assign_provider` whenever `providerId` differs from the stored one) · :588 (cleared only after a full success) · :115-120 · src/components/orders/OrderDetailModal.tsx:733 (no key)

**What happens**

she opens «رقم التتبع», picks courier X, presses «إلغاء». Later — the same order, or another one reached by the arrows — she opens the form to type a tracking number: the select shows X, and «حفظ» sends `assign_provider` X before the tracking. Choosing «— بدون —» sets an empty value and the select jumps back to the stored courier.

**What should happen**

the form opens on the order's stored courier every time; «— بدون —» clears, or is not offered.

**Steps to reproduce**

1. «رقم التتبع» → pick another courier → «إلغاء». 2. «رقم التتبع» again → type a number → «حفظ». 3. The order now has the courier of step 1.

**Proof**

code-proof (lines quoted above).

**Who is hurt**

money (the delivery fee and the settlement follow the courier) · stock/shipping (the parcel is listed under the wrong company) · supervisor.

**Confidence** — medium-high (read; the select is in sight, so an attentive user sees X). A jsdom test would make it high.

**Backlog** — none found

**Independent check of `orders-06`** — CONFIRMED

- Evidence re-read: src/components/orders/ShippingSection.tsx:500 — `value={providerId || order.deliveryProviderId || ''}`; :535 — `onClick={() => setOpenForm(null)}` («إلغاء»); :543-544 — `if (providerId && providerId !== (order.deliveryProviderId ?? '')) {` then `const r1 = await submit({ action: 'assign_provider', deliveryProviderId: providerId });`.
- Corrections: none on the lines. To add: `setProviderId('')` exists only at :588 (every use of the state is at 105, 500, 501, 543, 544, 588). The window's own comment claims the opposite — src/components/orders/OrderDetailModal.tsx:255-257 says the three cards «are keyed off the order they are handed and reset themselves» — while `<ShippingSection` at :733 has no key and stays mounted across the arrows (the skeleton is drawn only `if (!order && loading)`, :290). The server door checks the tenant only (src/app/api/orders/[id]/shipping/route.ts:369-380). «— بدون —» jumps back only when the order has a stored courier.
- Backlog: not in the backlog (greps: `providerId`, «بيانات التتبع», `ShippingSection`; RV2204 and RV2211 are about report cache keys).
- On the severity: fits; the select is in sight, and the money hurt is indirect (the door writes the courier, not the fee).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-17](../02-fix-plan.md#f-17))

`setProviderId('')` in the opening handler and on «إلغاء»/`onClose`; key the section by `order.id`; drop the «— بدون —» option or send an explicit clear. Tests: «cancel then reopen shows the stored courier»; «the arrows do not carry the pick». Risk: low. migration no · money: indirectly (the fee follows the courier).

---

<a id="a-013"></a>
## A-013 — the decision on a change request is written by id alone, not «where it is still pending»

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | race |
| Proof | failing test |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `orders-07` |

**Where**

src/app/api/control/change-requests/[id]/route.ts:99-100 (the status is read before, outside the transaction) · :158-167 (`tx.orderChangeRequest.update({ where: { id }, data: { status: parsed.data.decision, … } })`) — against the conditional writes of the same file's revoke (:263-267) and withdraw (:357-361), and of `decideRequest` in src/lib/piece-correction/requests.ts

**What happens**

two answers that cross — a supervisor's approval and the requester's «اسحب طلبي», or two supervisors, one approving and one rejecting — both pass the check and the later write wins. A withdrawn request becomes APPROVED and shows under «بانتظار التطبيق», or a rejected one becomes approved after the requester was told it was refused; two decision notes and two notifications are written.

**What should happen**

the write itself says `status: 'PENDING'` (`updateMany` and a count check → 409 `ALREADY_DECIDED`).

**Steps to reproduce**

1. A request is PENDING. 2. Decider presses approve while the requester presses «اسحب طلبي» (or a second decider presses reject). 3. Both answer 200; the request ends as whatever landed last.

**Proof**

test-proof — [`orders/a-decision-is-written-only-on-a-request-still-pending.test.ts.md`](../proofs/orders/a-decision-is-written-only-on-a-request-still-pending.test.ts.md) → `the decision is written by id alone — it lands on a request that is no longer pending: expected { Object (id) } to match object { status: 'PENDING' }` (the `where` the route sent: `{ id: "11111111-2222-4333-8444-555555555555" }`)

**Who is hurt**

supervisor and owner (a decision overwritten) · customer (an edit its requester withdrew can still be applied to the order).

**Confidence** — high for the unconditional write (test). The window is small: two presses inside one request's duration.

**Backlog** — none found (RV477 · RV622 · RV628 are other gaps of the same door)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

`tx.orderChangeRequest.updateMany({ where: { id, companyId, status: 'PENDING' }, … })`; `count !== 1` → 409 `ALREADY_DECIDED`, before the note is written. Tests: the one above. Risk: low. migration no · money/stock no.

---

<a id="a-014"></a>
## A-014 — «ملاحظات داخلية»: Enter twice writes the note twice

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `orders-08` |

**Where**

src/components/orders/OrderNotes.tsx:80-90 (`send()` has no `if (busy) return`; `setDraft('')` only after the POST answers) · :154-159 (Enter → `send()`) · :164 (only the button is disabled by `busy`) · the notes door writes one row per POST and the card says «تُضاف ولا تُعدَّل» (:169)

**What happens**

a held Enter or a double tap posts the same text twice; the note cannot be removed.

**What should happen**

one note typed, one note written.

**Steps to reproduce**

1. Type a note. 2. Press Enter twice quickly. 3. Two identical notes.

**Proof**

test-proof — [`orders/one-note-is-sent-once.test.tsx.md`](../proofs/orders/one-note-is-sent-once.test.tsx.md) → `the same note was posted more than once: expected [ 'POST /api/orders/o1/notes', …(1) ] to deeply equal [ 'POST /api/orders/o1/notes' ]`

**Who is hurt**

girls and supervisor (a thread with doubled lines that stay for good).

**Confidence** — high (test).

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

a ref guard at the top of `send` (state lags one render), or clear the box before the await and put the text back on failure. Test: the one above. Risk: none. migration no.

---

<a id="a-015"></a>
## A-015 — one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | run in the local app + failing test |
| Closed by | [F-35](../02-fix-plan.md#f-35) |
| Found as | `orders-09` · `frontend-08` (found by more than one auditor, merged) |

**Where**

src/components/ui/Modal.tsx:103-104 (Escape → `onCloseRef.current()`) · :145 (one `keydown` listener on `window` per open Modal; none asks whether it is the top one) · :243 (scrim `onClick={onClose}`) · :275 (X) · dialogs opened inside the window: src/components/orders/ConfirmationActions.tsx:542 · src/components/orders/ShippingSection.tsx:408, :440, :473, :496 · src/components/orders/OrderPieceCorrection.tsx:209 · src/components/orders/CustomerHistory.tsx:134 · src/components/orders/TwinConfirmedDialog.tsx:60 · src/components/ui/Confirm.tsx:152 (every `useAsk` / `useConfirm`, «ليش بدّه يتعدّل؟» included) · src/components/screens/confirmation/ActionDialogs.tsx:364 · (src/components/ui/ProductPicker.tsx:323-325 closes its own list only)

**What happens**

with the «تأكيد الطلب» form, or «ليش بدّه يتعدّل؟», open, Escape closes it and the order window behind it; whatever was typed in the cards is gone.

**What should happen**

Escape closes the dialog on top only; the window asks before it closes over unsaved changes.

**Steps to reproduce**

1. Open an order, open «تعديل» and type. 2. Open any form of the window. 3. Escape. 4. The form and the window are both closed.

**Proof**

test-proof — [`orders/escape-closes-only-the-dialog-on-top.test.tsx.md`](../proofs/orders/escape-closes-only-the-dialog-on-top.test.tsx.md) → `the order window was closed by the same Escape that closed the form on top of it: expected "vi.fn()" to not be called at all, but actually been called 1 times`

**Who is hurt**

girls (typed data lost in the middle of a call).

**Confidence** — high (test).

**Backlog** — RV2274 (the nested Escape, product-wide). The silent drop on close: none found.

**Also found as `frontend-08`** — *One Escape closes every dialog that is open: declining a question asked from inside the order window closes the order window, and the edit with it*

- Where: `src/components/ui/Modal.tsx:102-104` + `:145` (`window.addEventListener('keydown', handleKeyDown)` — one listener per open `Modal`, no notion of «topmost»); `src/components/ui/Confirm.tsx:152` (the question is itself `<Modal … onClose={() => close(false)}>`). Questions asked while a form dialog is open: `src/components/orders/CustomerCard.tsx:183`, `src/components/orders/OrderLinesCard.tsx:351` (the reason of an edit on a confirmed order — «تعديل الطلب» / «طلب تعديل»), `src/components/orders/useOrderPatch.ts:45` («سبب التعديل»), `src/components/orders/DeliveryIncludedBox.tsx:84`, `src/components/orders/WholesaleSwitch.tsx:47` — all inside the order window (`OrderDetailModal.tsx:510`); `src/components/screens/tracking/TransferDialog.tsx:86`; `src/components/settings/CourierCredentials.tsx:99`; `src/components/settings/waybill-editor/WaybillEditor.tsx:270,305`.
- What that auditor saw: with the reason question open over the order window, Escape runs both listeners: the question answers «no» and the window's `onClose` runs — the window closes and the edit she was about to justify is gone.
- Proof: test-proof — [`frontend/one-escape-closes-one-dialog.test.tsx.md`](../proofs/frontend/one-escape-closes-one-dialog.test.tsx.md) (kit `Modal` + real `ConfirmProvider`):
  ```
  × Escape declines the question and leaves the dialog underneath open
  AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
  ```
- Backlog: RV2274 («مودال فوق مودال … وEscape بيسكّر الاتنين» — «قديم بكل المنتج وبلوحة المفاتيح بس»), RV1916 (the Telegram dialogs — «تجميلي»). New here: in the order window it also discards the edit.

**Lead's note** — The lead ran the two neighbouring cases in the running app at both widths ([`runtime/back-refresh.mjs.md`](../proofs/runtime/back-refresh.mjs.md)): with the lines form open and changed, F5 re-opens the window with the form closed and the draft gone, and the browser's Back lands on the previous screen with the draft gone — neither asks (no `beforeunload` handler exists on the system side). After F5 the edit lock stays on the order until it expires (five minutes at most; her own lock does not stop her own next edit).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-35](../02-fix-plan.md#f-35))

*`orders-09`* — a stack inside `Modal.tsx` (push on open, pop on close; only the top one answers Escape); a `closeGuard` for the question. Tests: the one above + «X over a draft asks». Risk: medium — a shared part used by every screen; a PR of its own. migration no.

*`frontend-08`* — a module-level stack of open modals in `Modal.tsx`; only the last one handles Escape and Tab. Tests: the file above; `Sheet.test.tsx:99` stays green. Risk: low. Migration: no. Money/stock/customer-data: no.

---

<a id="a-016"></a>
## A-016 — «الطلبات»: the rows ticked for printing or export are un-ticked by the list's own refresh (every 30 seconds, and each time she comes back to the window)

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `orders-10` |

**Where**

src/components/screens/OrdersScreen.tsx:352 (`useLiveRefresh(() => loadOrdersRef.current(paginationRef.current.page), { everyMs: 30_000 })`) · :267 (`setSelected(new Set())` on every successful load) · :426 (comment: «it clears whenever the rows underneath change» — it clears when they do not, too) · src/hooks/useLiveRefresh.ts:166-181 (focus · visibility · online · the interval) · :108-112 (the hook's own note calls the same loss on another screen a bug: «a clerk's whole selection, gone»)

**What happens**

she ticks rows for «طباعة البوالص»; within thirty seconds, or when she returns from another window, «محدَّد: N طلب» disappears and every tick is cleared, with the same rows on screen.

**What should happen**

a refresh keeps the ticks of rows that are still listed and drops only the ids that left.

**Steps to reproduce**

1. /orders, tick two rows. 2. Wait 30 seconds (or switch window and come back). 3. No row is ticked; the bar is gone.

**Proof**

test-proof — [`orders/the-ticks-survive-the-refresh.test.tsx.md`](../proofs/orders/the-ticks-survive-the-refresh.test.tsx.md) (real screen, real hook) → `AssertionError: the list refreshed itself with the same rows and her two ticks were thrown away: expected { first: false, second: false, …(1) } to deeply equal { Object (first, second, ...) }` (`- "bar": true, "first": true, "second": true` / `+ "bar": false, "first": false, "second": false`)

**Who is hurt**

girls and the warehouse (a hand-picked batch must be printed or exported inside thirty seconds; with «إظهار كل النتائج» and a hundred rows it cannot be).

**Confidence** — high (test). Whether clearing on every refresh was ever a decision: the comment at :426 says it was not.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

in `loadOrders`, `setSelected((prev) => new Set([...prev].filter((id) => rows.some((o) => o.id === id))))`; keep the full clear in `applyFilters` (:415). Tests: the one above + «a row that left the list loses its tick». Risk: low. migration no.

---

<a id="a-017"></a>
## A-017 — The product list behind «طلب سريع جديد» and the lines editor is empty for the whole visit after one failed read — or after the dialog was merely closed before the catalogue answered

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `frontend-06` |

**Where**

- `src/hooks/useProducts.ts:87-106` — `/** Asked once, and not again when a form is closed and reopened. */ const asked = useRef(false);` · `if (!enabled || asked.current) return; asked.current = true;` · `.then((data) => { if (!cancelled) setProducts(data.products ?? []); })` · `.catch(() => undefined)` · cleanup `cancelled = true` runs when `enabled` turns false
- mounted for the life of the screen: `src/components/screens/OrdersScreen.tsx:1305-1312` (`<CreateOrderModal isOpen={createModalOpen} …/>`, `<AiOrderModal isOpen={aiModalOpen} …/>` are always rendered; `isOpen` only flips `enabled` — `CreateOrderModal.tsx:105`, `AiOrderModal.tsx:123`); `src/components/orders/OrderLinesCard.tsx:126` (`enabled: open`, for the life of the order window)
- `src/components/orders/CreateOrderModal.tsx:158` (`if (!isOpen || products.length === 0 || !currency) return;` — with no products the lines are never set up, and nothing is said)
- other callers (enabled from mount, so only the failed-read half applies): `screens/confirmation/ActionDialogs.tsx:329`, `screens/StockExitsScreen.tsx:554`, `screens/StockTransfersScreen.tsx:553`, `screens/StockCountsScreen.tsx:390`, `screens/finance/ManualMatching.tsx:222`, `screens/OrdersScreen.tsx:149`, `screens/LandingLibraryScreen.tsx:57`, `screens/LandingPageDetailScreen.tsx:30`

**What happens**

(1) if the one `GET /api/products` fails (the 15 s timeout, a dropped connection), `products` stays `[]`, `asked` stays true, and closing and reopening the dialog asks nothing. (2) With no failure at all: she opens «طلب جديد» (or «تعديل» on «بيانات الطلب») and closes it before the WHOLE catalogue has answered — the cleanup marks the read cancelled, the good answer is dropped, `asked` is already true, and every later open has no products. In both cases the picker is simply empty — what the hook's own note calls «reads as "المنتج مش موجود"» — until the page is reloaded.

**What should happen**

a read that did not deliver is said («تعذّر تحميل المنتجات — أعد المحاولة») or asked again on the next open; an answer that arrives after the dialog closed is kept.

**Steps to reproduce**

(1) `/orders` → DevTools: block `GET /api/products` once → «طلب جديد»: empty product list, no message → unblock, close, «طلب جديد» again: still empty and no new `GET /api/products`. (2) `/orders` → Slow 3G → «طلب جديد» → Esc at once → wait → «طلب جديد»: no products; only a reload brings them back.

**Proof**

test-proof — [`frontend/a-failed-catalogue-read-is-asked-again.test.tsx.md`](../proofs/frontend/a-failed-catalogue-read-is-asked-again.test.tsx.md):
```
× is asked for again when the dialog is opened again after a failed read
AssertionError: expected "vi.fn()" to be called 2 times, but got 1 times
× is there when she opens the dialog again — a GOOD answer is not thrown away for the whole visit
AssertionError: expected [] to have a length of 1 but got +0
```

**Who is hurt**

sellers and girls (cannot enter or edit an order while the customer is on the phone; the cause is invisible), supervisor (hears «المنتجات اختفت»).

**Confidence** — high.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

in `useProducts` keep the answer whenever it arrives (drop the `cancelled` gate for the data, or do not cancel on `enabled` turning false), and on failure set an `error` and clear `asked.current` so the next open (or a «أعد المحاولة» press) asks again; the two order dialogs draw the kit's load-failed state. Tests: the file above + «the dialog says the catalogue did not load». Risk: low. Migration: no. Money/stock/customer-data: no.

---

<a id="a-018"></a>
## A-018 — an override that takes an order off «مؤكَّد» keeps its reserved stock, and its lines can then be edited through neither door

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Orders and the order window |
| Class | stock |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `orders-12` |

**Where**

src/app/api/orders/[id]/confirmation/route.ts:461-475 (the override: `orders.unlock` and a note of five characters) · :480-481 (what it passes: CONFIRMED → FOLLOW_UP_REQUIRED, CONFIRMED → IN_PROGRESS) · :704-706 (`reserveOrderLines` only when `target === 'CONFIRMED'`; the route never calls `releaseOrderLines` — grep) · src/app/api/orders/[id]/route.ts:1911-1927 (`LINES_COMMITTED` when `reservedQty > 0` on the direct path) · src/lib/change-request-apply.ts:240-246 (`NOT_CONFIRMED` for a request on an unconfirmed order)

**What happens**

after the override the order is «قيد المعالجة» again with its stock still reserved. A direct lines save answers «لا يمكن تعديل بنود طلب حُجزت بضاعته أو خرج للشحن…»; a change request answers «الطلب لم يُؤكَّد بعد — عدّله مباشرة من شاشته».

**What should happen**

leaving CONFIRMED releases the reservation in the same transaction, or the override is refused.

**Steps to reproduce**

1. A confirmed order. 2. `POST /api/orders/[id]/confirmation` `{ action: 'contact_result', result: 'ANSWERED', note: '…' }` by a holder of `orders.unlock`. 3. `reservedQty` is unchanged; both edit doors refuse.

**Proof**

code-proof (lines quoted above).

**Who is hurt**

stock (held by an unconfirmed order) · supervisor (a dead end).

**Confidence** — medium — reachable only with `orders.unlock`, and not from the order window's own buttons (hidden on a decided order, ConfirmationActions.tsx:324 and :471); not run.

**Backlog** — none found

**Independent check of `orders-12`** — CONFIRMED

- Evidence re-read: src/app/api/orders/[id]/confirmation/route.ts:463 — `const isOverride = can(user, 'orders.unlock') && note && note.trim().length >= 5;`; :704-705 — `if (target === 'CONFIRMED') {` / `await reserveOrderLines(tx, id, { allowNegativeStock: country.allowNegativeStock });` is the route's only reservation call (no `releaseOrderLines` in the file). src/app/api/orders/[id]/route.ts:1916 — `OR: [...(prep || viaRequest ? [] : [{ reservedQty: { gt: 0 } }]), …]` leads to 409 `LINES_COMMITTED` (:1920-1927).
- Corrections: (1) The override transition is pinned by the repo's tests as existing behaviour: src/app/api/orders/[id]/confirmation/a-cancel-on-an-open-trolley-is-refused.test.ts:213-229 («an order on no trolley keeps the override as it always was — the transition is written»; after the handover it «goes through, as before» → `confirmationStatus: 'IN_PROGRESS'`). The reservation is asserted nowhere. So "or the override is refused" would overturn pinned tests; and a release on leaving CONFIRMED would also run in the pinned after-handover case, where the parcel is already with the courier — the fix must exclude it. (2) It is a dead end for the lines only. Confirming again is allowed and `reserveOrderLines` is a top-up (src/lib/reservation.ts:374-375 — `const need = item.quantity + item.freeQuantity - item.reservedQty;` / `if (need <= 0) {`); reject and cancel release through `endOrder`. (3) The steps also need `orders.confirm` (confirmation/route.ts:118) and `orders.contact_log` (:289) and an `expectedVersion`. No screen sends a note with `contact_result`, so it takes a hand-made request. (4) The override block is 458-475.
- Backlog: not in the backlog (greps: `releaseOrderLines`, `LINES_COMMITTED`, `orders.unlock` with the reservation). RV604 is another override: confirming through PATCH without the twin guard.
- On the severity: fits (منخفض): three keys and a hand-made request, and the stock stays held only until the order is confirmed again or ended.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

call `releaseOrderLines` when `from === 'CONFIRMED'` and the target is neither CONFIRMED nor an ending. Tests: a route test for the transition. Risk: medium (stock). migration no · stock yes.

---

<a id="a-019"></a>
## A-019 — A change request raised by somebody who may decide it is stored «APPROVED — طُبِّق مباشرةً» before anything is applied

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Orders and the order window |
| Class | logic |
| Proof | run in the local app |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `lead-13` |

**Where**

`src/app/api/orders/[id]/change-requests/route.ts:489` (`readyToApply`), `:498-512` (writes `status: 'APPROVED'`, `decidedById`, and the note «طُبِّق مباشرةً — رافعُه يملك البتَّ فيه…») · the apply is a SECOND request the browser makes: `src/components/orders/raiseEditRequest.ts:64-69` (`PATCH /api/orders/:id { changeRequestId, expectedVersion }`) · the queue knows the in-between state: `src/app/api/control/change-requests/route.ts:52-59` (`AWAITING_APPLY` = APPROVED with `appliedAt: null`)

**What happens**

when the second request does not arrive or is refused (a newer version, a lost line, any caller that is not the browser), the order is unchanged and the request says «طُبِّق مباشرةً» with the raiser as its decider; the answer of the first call still reads `status: "PENDING"`.

**What should happen**

the note says «applied» only once `appliedAt` is written; better, the door applies in the same transaction when the raiser may decide.

**Steps to reproduce**

1. as a supervisor (`control.change_requests`) `POST /api/orders/:id/change-requests` with an address and quantity change and a reason. 2. answer 201, `request.status: "PENDING"`, `readyToApply: true`. 3. read the row: `APPROVED`, `decidedById` = her, `appliedAt` null, the note above; the order still has the old quantity and total.

**Proof**

runtime-proof — the scenario builder's CR1 on the local app ([`runtime/scenario-notes.md`](../proofs/runtime/scenario-notes.md) §1.10) + the lines above.

**Who is hurt**

supervisor (a history line that says applied on an order that was not changed; she is told only if her tab is still open)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

write the «applied» note in the apply step (`PATCH` with `changeRequestId`), keep «وافق — ينتظر التطبيق» until then; or carry out the apply inside the POST when `readyToApply`. Tests: route test «an approved-by-raiser request that was not applied does not say it was». Risk: low; protected by `raising-a-lines-request.test.ts` and `the-holder-changes-her-own-order-until-it-enters-a-batch.test.ts`. Migration no.

---

<a id="a-020"></a>
## A-020 — A note typed in «ملاحظات داخلية» but not added is not saved by a decision, and one order window fires about seventeen reads (the governorates four times)

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | run in the local app |
| Closed by | [F-48](../02-fix-plan.md#f-48) |
| Found as | `lead-10` |

**Where**

`src/components/orders/OrderNotes.tsx:62` (`draft`), `src/components/orders/OrderDetailModal.tsx:751`; reads counted on one opening of the window: `/api/geo/regions` ×4, `/api/attendance/mark` ×2, `/api/notifications` ×2, `/api/abandoned-carts/summary` ×2, `/api/me/work` ×2 and twelve per-order reads.

**What happens**

she types «العميل يريد التوصيل بعد الخامسة» and presses «تأكيد الطلب»: the order is confirmed, the note is not on it (it is still in the box until the window closes, then it is gone). Opening one order costs ~17 GETs.

**What should happen**

the note box is one of the drafts of A-001; the window reads the governorates once.

**Steps to reproduce**

1. open a NEW order. 2. type in «اكتب ملاحظة لمن يكمل هذا الطلب…», do not press «أضف الملاحظة». 3. «تأكيد الطلب» → «تأكيد». 4. `GET /api/orders/<id>/notes` → empty.

**Proof**

runtime-proof — [`runtime/s-multi.mjs.md`](../proofs/runtime/s-multi.mjs.md) (scenario s6: `notes saved: []`) and [`runtime/look.mjs.md`](../proofs/runtime/look.mjs.md) (the API line).

**Who is hurt**

girls (a note she believes is on the order) · everyone on a phone (slow window)

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-48](../02-fix-plan.md#f-48))

`OrderNotes` registers in the drafts registry; the window passes the governorates it already holds to its cards (one read). Risk: none. Migration no.

---

<a id="a-021"></a>
## A-021 — «رسوم التوصيل ($)» is written in dollars in every store, its help line prints an old measurement, and the money boxes step by 0.01 in a JOD store

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Orders and the order window |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `orders-14` · `shipping-14` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* «رسوم التوصيل ($)» is written in dollars, and the money boxes step by 0.01 in a JOD store

**Where**

src/components/orders/ShippingSection.tsx:510 (`'رسوم التوصيل ($)'`) · :513 (`step="0.01"`) · src/components/orders/OrderLinesCard.tsx:522 (`step="0.01"` on «الخصم على الطلب»)

**What happens**

the label shows «$» whatever the store's currency; a three-decimal currency gets a 0.01 step (the typed characters are still sent as typed).

**What should happen**

the currency code from the order, the step from `minorUnit`.

**Steps to reproduce**

open «رقم التتبع» in a JOD store.

**Proof**

code-proof (the lines above).

**Who is hurt**

girls (a wrong unit beside a money box).

**Confidence** — high (read).

**Backlog** — none found

**Also found as `shipping-14`** — *The fee box says «رسوم التوصيل ($)» in every store, and its help line prints an old measurement*

- Where: src/components/orders/ShippingSection.tsx:509-523
- What that auditor saw: `label={ar ? 'رسوم التوصيل ($)' : 'Delivery Fee ($)'}` with `step="0.01"` (the stores work in other currencies, one with three decimals), and the help text «فارغة = لم تُسجَّل بعد (وهي حالة 30 من 56 طلباً). …» — a count taken once, drawn for everyone.
- Proof: code-proof (quoted).

**Independent check of `orders-14`** — CONFIRMED

- Evidence re-read: src/components/orders/ShippingSection.tsx:510 — `label={ar ? 'رسوم التوصيل ($)' : 'Delivery Fee ($)'}` and :513 — `step="0.01"`; src/components/orders/OrderLinesCard.tsx:522 — `type="number" min="0" step="0.01" dir="ltr"`.
- Corrections: none. The section takes no `currency` prop (:95), and neither file has a `<form>`, so the step blocks no save, as the finding says.
- Backlog: not in the backlog for these two boxes or the «$» label. Same class elsewhere: RV190 (the line price box), RV220 (the product window's base price), RV1925 (the expense amount).
- On the severity: fits.

**Independent check of `shipping-14`** — CONFIRMED

- Evidence re-read: 1. src/components/orders/ShippingSection.tsx:510 `label={ar ? 'رسوم التوصيل ($)' : 'Delivery Fee ($)'}`, 513 `step="0.01"`, 521 «فارغة = لم تُسجَّل بعد (وهي حالة 30 من 56 طلباً). صفر مكتوب = الشركة لا تأخذ أجرة على هذا الطلب، ويُحاسَب صفراً.»
  2. All three are literals: nothing in the input (509-524) reads the order's currency or the store.
- Corrections: none; lines exact. To add: the figure «30 من 56» is drawn only in the Arabic text (the English line, 522, has none), and `step` is a hint here, not a refusal — the fault is the sign and the stale figure, not a blocked three-decimal fee.
- Backlog: not found in BACKLOG_P2.md / docs.
- On the severity: agree منخفض (cosmetic, on a money box).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

*`orders-14`* — pass `currency` to the section; label and step from it. Risk: none. migration no · money: no arithmetic.

*`shipping-14`* — the label and the step from the order's currency; drop the figure. Risk — none. Migration — no.

