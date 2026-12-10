# Findings — Shipping: batches, tracking, deliveries, returns

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **12 findings** — 7 عالي · 3 متوسط · 2 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-043](#a-043) | عالي | After «احذف الدفعة», every «إنشاء شحنة» that needs a new batch answers 409 | failing test | [F-16](../02-fix-plan.md#f-16) |
| [A-044](#a-044) | عالي | «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word | failing test | [F-18](../02-fix-plan.md#f-18) |
| [A-045](#a-045) | عالي | «إنشاء شحنة» writes a new courier, fee and COD and keeps the old waybill seal and the hand-typed barcode | failing test | [F-17](../02-fix-plan.md#f-17) |
| [A-046](#a-046) | عالي | The order window changes «شركة التوصيل» of a parcel that is on another courier's trolley, or already with him | failing test | [F-17](../02-fix-plan.md#f-17) |
| [A-047](#a-047) | عالي | «تحويل» away from a مندوب is one unconditional write that keeps his fee and his waybill | failing test | [F-17](../02-fix-plan.md#f-17) |
| [A-048](#a-048) | عالي | «إغلاق الشحنة — سُلّمت للشركة» stamps what is on the trolley at the press, not what she counted | code read (independently re-read: confirmed) | [F-19](../02-fix-plan.md#f-19) |
| [A-049](#a-049) | عالي | A delivery or a return recorded at the ops desks tells no installed app and queues no conversion | code read (independently re-read: confirmed) | [F-20](../02-fix-plan.md#f-20) |
| [A-050](#a-050) | متوسط | The returns desk's door receives any order of the store, in any state | failing test | [F-19](../02-fix-plan.md#f-19) |
| [A-051](#a-051) | متوسط | «استلام الكل» receives what entered the list after she counted | code read (independently re-read: corrected) | [F-19](../02-fix-plan.md#f-19) |
| [A-052](#a-052) | متوسط | The single «استلم» / «رفض / ملغى» door takes no row lock | failing test | [F-19](../02-fix-plan.md#f-19) |
| [A-053](#a-053) | منخفض | The batch PATCH still rewrites the batch's courier, and answers every unnamed error «حدث خطأ داخلي» | code read (independently re-read: corrected) | [F-19](../02-fix-plan.md#f-19) |
| [A-054](#a-054) | منخفض | «أقرّ بالتنبيه وأتابع» stays ticked when the list reloads with another warning | code read (independently re-read: confirmed) | [F-19](../02-fix-plan.md#f-19) |

---

<a id="a-043"></a>
## A-043 — After «احذف الدفعة», every «إنشاء شحنة» that needs a new batch answers 409

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic |
| Proof | failing test |
| Closed by | [F-16](../02-fix-plan.md#f-16) |
| Found as | `shipping-01` |

**Where**

src/app/api/shipping-batches/[id]/route.ts:184 → src/app/api/ops/shipments/route.ts:455,462 → prisma/schema.prisma:1896 → src/lib/api-error.ts:169-178; the same arithmetic in src/app/api/shipping-batches/route.ts:128-131 (no UI caller); UI src/components/screens/ShippingBatchesScreen.tsx:295-305, 864-884

**What happens**

the number of a new batch is the company's row count plus one — `const count = await tx.shippingBatch.count({ where: { companyId } });` and ``batchNumber: `BATCH-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}` ``. The delete removes a row (`db.shippingBatch.deleteMany({ where: { id, companyId, storeId, status: 'READY', orders: { none: {} } } })`). When the deleted batch was not the company's newest, count+1 is the number of a batch that exists; `@@unique([companyId, batchNumber])` refuses it and the door answers 409 `DUPLICATE` «هذا السجل موجود مسبقاً. ابحث عنه بدلاً من إنشائه من جديد.» on every press, for every courier and warehouse of the company that has no open batch (the count is company-wide, across stores). When the deleted batch was the newest, its number is given to the next batch. The delete's own question promises the opposite: «…بتنحذف، وأول شحنة جاية لنفس الشركة بتفتح دفعة جديدة.»

**What should happen**

201 and a number no batch of the company carries.

**Steps to reproduce**

1. `/ops/batches` → an empty «قيد التجميع» batch that is not the last one made → «احذف الدفعة» → `نحذف BATCH-…؟` → «احذف الدفعة». 2. `/ops/shipments/new` → «شركة الشحن (للشحنة)» = a courier with no open batch → tick an order → «إنشاء شحنة (1)» → «أنشئ الشحنة». 3. «هذا السجل موجود مسبقاً. ابحث عنه بدلاً من إنشائه من جديد.» — and again on every later press.

**Proof**

test-proof, [`shipping/a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts.md`](../proofs/shipping/a-deleted-empty-batch-does-not-block-the-next-shipment.test.ts.md):
```
× the next shipment that needs a NEW batch is created, with a number nobody else carries
-   "code": null,
-   "error": null,
-   "status": 201,
+   "code": "DUPLICATE",
+   "error": "هذا السجل موجود مسبقاً. ابحث عنه بدلاً من إنشائه من جديد.",
+   "status": 409,
× and it is not a one-off: every later press for that courier is created too
AssertionError: expected [ 409, 409, 409 ] to deeply equal [ 201, 201, 201 ]
Tests  2 failed | 1 passed (3)
```

**Who is hurt**

warehouse and supervisor (no shipment for any courier without an open trolley, and the sentence sends them to look for a duplicate); customer (parcels do not leave); owner (a hand repair in the database).

**Confidence** — high for the logic. Whether production already holds a deleted non-newest batch is unknown; one read of the batch numbers against the row count would tell.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-16](../02-fix-plan.md#f-16))

rule — a batch number never comes from a row count. Code — both creators (ops/shipments/route.ts:455-462, shipping-batches/route.ts:128-131): next number = highest existing suffix of the year + 1, and retry the transaction on P2002 as the transfer door does for order numbers (ops/tracking/transfer/route.ts:292-297). Tests — the file above fails before, passes after; add «two presses for two couriers at once both get a batch». Risk — low, numbering only. Migration — no. money/stock/customer-data — no.

---

<a id="a-044"></a>
## A-044 — «تحويل» after handover: the replacement lands on the new company's trolley «جاهز للشحن», unpriced, and the handover leaves it without a word

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic (state) · money |
| Proof | failing test |
| Closed by | [F-18](../02-fix-plan.md#f-18) |
| Found as | `shipping-02` |

**Where**

src/lib/couriers/transfer.ts:156-162 (REPLACE: `nextStatus: 'READY_FOR_SHIPPING'`; its test src/lib/couriers/transfer.test.ts:50-52 says «starts the replacement in preparation, to be assigned from scratch») → src/app/api/ops/tracking/transfer/route.ts:113-138 (a company must have an open batch), 241-255, 330 → src/lib/replacement-order.ts:493-495, 564-581 → src/app/api/shipping-batches/[id]/route.ts:320-323, 333-336, 428 → src/lib/batch-steps.ts:45 → src/lib/batching-guard.ts:76-80, 122 → src/app/api/ops/shipments/route.ts:408-409, 511-514 → src/lib/couriers/dispatch.ts:113, 127-130 → src/lib/operations.ts:70 → src/lib/settlement.ts:793 → src/components/screens/ShippingBatchesScreen.tsx:864

**What happens**

the route raises the replacement with `shippingStatus: plan.nextStatus, deliveryProviderId: to.id, shippingBatchId: openBatch?.id ?? null` (comment: «Straight onto the open trolley of the company it is going to — there is nothing left to decide about it.») and answers «…وصدر الطلب البديل N — يدخل تجهيز الشحنة». That state — on a trolley and not «جاهز للاستلام» — is read by no door of the trolley: (a) the handover stamps only `{ shippingBatchId: id, …, shippingStatus: 'READY_FOR_PICKUP' }`, moves the batch to «سُلّمت للشركة» and answers `{ success: true, batch }`; the replacement stays «جاهز للشحن» inside a handed-over batch. If it is the only parcel the press answers «الدفعة فاضية — ما في طرد يتسلّم للشركة.» for a card that says «1 طلب», and «احذف الدفعة» is not offered (`b._count.orders === 0`). (b) The send to a courier by API claims only `"shippingStatus" = 'READY_FOR_PICKUP'` and reports it as `LEFT_THE_BATCH`; the handover's unsent check is computed over the same members, so it is not named. (c) «إنشاء شحنة» lists it under «جاهزة للشحن» (the waiting branch of `shipmentListWhere` has no «unbatched» condition) and refuses it every time: `if (order.shippingBatchId) return ALREADY_BATCHED_AR;` = «الطلب داخل دفعة أصلاً — حدّث القائمة قبل ما تكمّل». (d) It is never priced: `createReplacement` leaves the fee out on purpose («The delivery fee is zero on a replacement… this one is priced when it joins a shipment.»; `shippingCost: 0`, no `deliveryFee`, `settlementStatus: 'NOT_APPLICABLE'`), and the only writer of the fee, the COD snapshot and `PENDING_COLLECTION` is «إنشاء شحنة» (511-514), which refuses it. `expectedAmountFor` then reads `Number(order.deliveryFee ?? 0)` and expects the whole COD from the new company. (e) `/ops/preparation` lists `['NOT_READY', 'PACKING']` only, so the sentence «يدخل تجهيز الشحنة» shows it nowhere. The only way forward is the order window: «بدء التغليف» then «جاهز للاستلام» (`orders.change_status`), which no ops screen says. A transfer to a مندوب does not hit this (no trolley is required, the replacement waits on «إنشاء شحنة»).

**What should happen**

a replacement is either on the trolley as a full joiner (جاهز للاستلام, priced, pending collection) or off the trolley waiting for «إنشاء شحنة»; the handover never closes a trolley over a member in silence, and a trolley that holds a parcel is not called empty.

**Steps to reproduce**

1. Company B has an open batch on `/ops/batches`. 2. `/ops/tracking` → a parcel «مشحون» with company A → «المزيد» → «تحويل» → «الجهة الجديدة» = B → «تحويل الشحنة» → «سُحبت الشحنة من A وصدر الطلب البديل N — يدخل تجهيز الشحنة». 3. `/ops/preparation`: N is not there. `/ops/shipments/new` «جاهزة للشحن»: N is there; «إنشاء شحنة» → «الطلب داخل دفعة أصلاً — حدّث القائمة قبل ما تكمّل». 4. `/ops/batches` → B's batch → «إغلاق الشحنة — سُلّمت للشركة»: the other parcels become «مشحون», N stays «جاهز للشحن», nothing is said. 5. N's order window: «رسوم التوصيل» is «غير مسجّلة».

**Proof**

test-proof, two files:
```
proofs/shipping/a-replacement-raised-by-a-transfer-is-not-put-on-a-trolley-unready.test.ts.md
× the replacement is on the trolley as «جاهز للاستلام», or not on a trolley at all — never on a trolley and not ready
-   "consistent": true,
+   "consistent": false,
  "onTrolley": "open-batch",
  "status": "READY_FOR_SHIPPING",
Tests  1 failed | 1 passed (2)

proofs/shipping/the-handover-does-not-leave-a-trolley-member-behind-without-a-word.test.ts.md
× a trolley that also holds the replacement «تحويل» put on it («جاهز للشحن»): refused with its number, or handed over whole — never closed over it in silence
  "batch": "SHIPPED",
-   "leftBehind": [],
+   "leftBehind": [
+     "JO-2026-0999 (READY_FOR_SHIPPING)",
+   ],
  "onTheTrolley": 2,
  "status": 200,
× a trolley whose only parcel is that replacement is not told «الدفعة فاضية»
  "onTheTrolley": 1,
-   "toldItIsEmpty": null,
+   "toldItIsEmpty": "الدفعة فاضية — ما في طرد يتسلّم للشركة.",
Tests  2 failed | 1 passed (3)
```
(a) and the first link are proven by the tests; (b)–(e) are read from the quoted lines.

**Who is hurt**

warehouse/supervisor (an order no ops screen moves; a batch that can be neither handed over nor deleted); customer (the replacement does not go out, or goes out while the system says «جاهز للشحن»); money (the replacement is never priced: the expected remittance is the whole COD and its delivery cost is missing from the order).

**Confidence** — high on the code; medium on reach. A count of orders with `replacesOrderId` set, a batch, and «جاهز للشحن» (or a shipped replacement with no fee) would raise it.

**Backlog** — none found (RV300 is the old REPLACE before handover, since removed)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-18](../02-fix-plan.md#f-18))

rule — a parcel on a trolley is «جاهز للاستلام», priced and pending collection; anything else is not on a trolley. Code — one of two roads (the owner's choice, below): (1) the transfer raises the replacement with no trolley, so «إنشاء شحنة» prices and batches it; or (2) it joins as every joiner does (status, `resolveDeliveryFee` / `codForOrder`, `PENDING_COLLECTION`, after `assertReadyToShip`). Either way: the handover refuses and names a member that is neither «جاهز للاستلام» nor already with the courier; `shipmentListWhere` adds `shippingBatchId: null` to its waiting branch. Files — ops/tracking/transfer/route.ts, shipping-batches/[id]/route.ts, batching-guard.ts. Tests — the two files above fail before and pass after. Risk — road 2 writes a fee (money arithmetic: the owner's blocker). Migration — no (rows already in this state need one read, not a migration). money — yes; stock/customer-data — no.

---

<a id="a-045"></a>
## A-045 — «إنشاء شحنة» writes a new courier, fee and COD and keeps the old waybill seal and the hand-typed barcode

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic · money |
| Proof | failing test |
| Closed by | [F-17](../02-fix-plan.md#f-17) |
| Found as | `shipping-03` |

**Where**

src/app/api/ops/shipments/route.ts:87-89, 183, 385-399, 495-520 → src/lib/order-cancel.ts:552-561 (the hold keeps them), 747-784, 815-826 (the sister move clears them) → src/lib/couriers/dispatch.ts:336-339 → src/app/api/shipping-batches/[id]/route.ts:351 → src/lib/waybill.ts:111-121, 173-187; the two other doors that change a COD do clear the seal: src/app/api/orders/[id]/delivery-included/route.ts:156, src/app/api/orders/[id]/route.ts:2366-2381; UI src/components/screens/ShippingBatchesScreen.tsx:463-534

**What happens**

the batch write sets `deliveryProviderId`, `deliveryFee: fee.fee`, `totalAmount: money.cod`, the status and the settlement — never `labelPrintedAt`, `trackingNumber` or `courierSendStartedAt`, and it does not read the barcode at all. Three roads reach it with a stale seal: (a) «أجّل الشحن» on a manual courier's trolley (the dialog itself says «…وتبقى بضاعته وبوليصته محفوظتين»; the code: «A number typed by hand for a courier nobody calls stays: it is on the label that stays.») → tab «مؤجَّلة الشحن» → another courier → «إنشاء شحنة» — the very road the transfer door's FEE_DIFFERS sentence advises («أجّل الطلب وضعه بدفعتها ليتحسب من جديد»); (b) the same courier after its fee row changed; (c) an unbatched order that already carries a courier (the replacement of a transfer to a مندوب; a courier set in the order window) whose waybill was printed, then shipped with another courier — the list prices by the chosen courier, «not a filter». Consequences: with a courier by API the old barcode makes the send skip the parcel (`if (order.trackingNumber) { … skipped: 'ALREADY_SENT' }`) and the handover's check pass (`const unsent = members.filter((m) => !m.trackingNumber);`), so the new courier is never told; with any courier the order stays «مطبوعة» for a paper that names another courier or another amount, and nobody is told to print again — the transfer door says «بوليصته القديمة بطلت، اطبع له بوليصة جديدة.», this door says nothing.

**What should happen**

when the batch write changes the courier or the COD of an order, what the old paper said is void: the seal and the old barcode are cleared (the old courier's parcel released first) or the press is refused until somebody attests, and the answer names the orders to print again.

**Steps to reproduce**

(road a) 1. `/ops/batches` → manual courier A's open batch → «طباعة بوالص الدفعة» (and «لصق الباركودات» for a typed barcode). 2. Parcel row → «أجّل الشحن» → days → «نفِّذ». 3. `/ops/shipments/new` → «مؤجَّلة الشحن» → «شركة الشحن (للشحنة)» = B → tick it → «إنشاء شحنة (1)» → «أنشئ الشحنة». 4. The order is B's with B's fee and COD, still «مطبوعة» and still carrying A's barcode; for a B by API, «رحّل إلى الشركة واجلب الباركود» skips it and «إغلاق الشحنة — سُلّمت للشركة» does not name it.

**Proof**

test-proof, [`shipping/a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts.md`](../proofs/shipping/a-held-parcel-rebatched-does-not-keep-a-waybill-that-says-something-else.test.ts.md):
```
× put on courier B's batch: A's waybill stamp and A's barcode do not stay on the order
  "cod": 25,
  "courier": "11111111-1111-4111-8111-11111111111b",
-   "oldBarcodeStays": false,
-   "oldStampStays": false,
+   "oldBarcodeStays": true,
+   "oldStampStays": true,
× put back on courier A's batch after A's fee changed (3 → 5): the waybill that says 23 does not stay «مطبوعة» on an order of 25
-   "oldStampStays": false,
+   "oldStampStays": true,
× never held at all — waybill printed at «التجهيز» for the order's own courier A, then «إنشاء شحنة» with courier B: A's stamp does not stay
-   "oldStampStays": false,
+   "oldStampStays": true,
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

customer and money (a box can leave under a paper with the old amount or the old courier); supervisor (a parcel the API courier never received, later reported missing by the poll); warehouse (no word that a reprint is due).

**Confidence** — high for the write; medium for how often. A count of batched orders whose `labelPrintedAt` is older than `deliveryAssignedAt` would raise it.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-17](../02-fix-plan.md#f-17))

rule above. Code — `POST /api/ops/shipments`: select `trackingNumber` and `totalAmount`, compare with what it is about to write, and when the courier or the COD differs clear the three columns after releasing the old courier's parcel (`releaseCourierParcel`, order-cancel.ts:633), or refuse with the attestation `moveBeforeHandover` already asks; return the list of orders to reprint. Tests — the file above. Risk — a parcel alive at an API courier must be cancelled there first (the helper exists). Migration — no. money — the amounts written do not change; stock/customer-data — no.

---

<a id="a-046"></a>
## A-046 — The order window changes «شركة التوصيل» of a parcel that is on another courier's trolley, or already with him

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic |
| Proof | failing test |
| Closed by | [F-17](../02-fix-plan.md#f-17) |
| Found as | `shipping-04` |

**Where**

src/components/orders/ShippingSection.tsx:222, 285, 304-326, 498-507, 543-546 → src/app/api/orders/[id]/shipping/route.ts:369-380, 555-556 → doctrine it breaks: src/lib/couriers/transfer.ts:6-10 → what then reads the courier: src/lib/settlement.ts:1035-1040, 1263-1267; src/lib/jobs/definitions/sync-courier-status.ts:88-94; src/lib/couriers/dispatch.ts:264, 273-278, 345-347; a repo test pins the 200 for another reason: src/app/api/ops/a-stale-list-cannot-rebatch.test.ts:275-295

**What happens**

`case 'assign_provider'` checks that the courier is the company's and writes `deliveryProviderId`, `deliveryAssignedAt`, `deliveryAssignedById` — it asks nothing about the state, the batch, the barcode, the fee or the printed waybill, and tells no courier. The form is drawn for «جاهز للشحن», «قيد التغليف» and «جاهز للاستلام» (so for a parcel on an open trolley); a hand-made request passes for «مشحون» and «تم التسليم» too. The order stays in the old courier's batch with his fee, COD, barcode and label: his handover stamps it, his statement line no longer finds it by barcode (the search is scoped to the statement's courier), the new courier's «left out» sweep lists it, and the poll asks the new courier about the old barcode.

**What should happen**

once an order is on a trolley or with a courier, its courier changes only through «تحويل»; this door refuses and says so.

**Steps to reproduce**

1. A parcel on courier A's open trolley. 2. Orders → open it → «الشحن والتوصيل» → «رقم التتبع» → «بيانات التتبع» → «شركة التوصيل» = B → «حفظ». 3. The window says B; `/ops/batches` still holds it in A's batch.

**Proof**

test-proof, [`shipping/the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts.md`](../proofs/shipping/the-order-window-does-not-rename-the-courier-of-a-parcel-that-is-already-his.test.ts.md) (three cases: on A's open trolley · «مشحون» · «تم التسليم» not yet collected):
```
AssertionError: expected { status: 200, …(1) } to deeply equal { status: 409, wroteCourier: null }
-   "status": 409,
-   "wroteCourier": null,
+   "status": 200,
+   "wroteCourier": "11111111-1111-4111-8111-11111111111b",
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

money (the parcel falls out of the old courier's statement match and into the new one's sweep); supervisor (tracking follows the wrong courier); owner.

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-17](../02-fix-plan.md#f-17))

`assign_provider` refuses (409, pointing to «تحويل») when `shippingBatchId` is set or the parcel has left (`handedToCourier`); the form hides the select in those states. Tests — the file above; the negative at a-stale-list-cannot-rebatch.test.ts:275-295 must be rewritten (it expects 200 on «جاهز للاستلام»). Risk — low. Migration — no. money/stock/customer-data — no.

---

<a id="a-047"></a>
## A-047 — «تحويل» away from a مندوب is one unconditional write that keeps his fee and his waybill

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | money · race |
| Proof | failing test |
| Closed by | [F-17](../02-fix-plan.md#f-17) |
| Found as | `shipping-05` |

**Where**

src/app/api/ops/tracking/transfer/route.ts:53-63, 192-216 (and 222-223, where the sister branch does carry the version) → src/lib/couriers/transfer.ts:131-140 → what the move before handover does instead: src/lib/order-cancel.ts:747-784, 815-838 → src/lib/settlement.ts:793, 811

**What happens**

`tx.order.update({ where: { id: order.id }, data: { deliveryProviderId: to.id, shippingBatchId: openBatch?.id ?? null, shippingStatus: plan.nextStatus, trackingNumber: null, shippedAt: null, version: { increment: 1 } } })`. The agent's `deliveryFee` and `totalAmount` stay, his `labelPrintedAt` stays, no fee row is asked of the new company (the move before handover refuses with NO_FEE_ROW / FEE_DIFFERS), no attestation, no lock on the target trolley, and the order was read outside the transaction with no version in the condition — an «استلم» recorded in between is written back to «جاهز للاستلام».

**What should happen**

the same rules as the move before handover: refused or re-priced when the fee differs, the old seal cleared, written only if the order is still as read.

**Steps to reproduce**

`/ops/tracking` → a parcel with a مندوب → «المزيد» → «تحويل» → «الجهة الجديدة» = a company whose fee is not his → «استلام وتحويل» → «استُلمت الشحنة من … وأُسنِدت إلى …».

**Proof**

test-proof, [`shipping/a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts.md`](../proofs/shipping/a-transfer-from-an-agent-does-not-keep-his-fee-and-his-waybill.test.ts.md):
```
× is refused like the move before handover (FEE_DIFFERS), or the order takes the new company's fee
-   "feeWritten": 5,
+   "feeWritten": "UNTOUCHED (stays the agent's 2)",
× does not leave the agent's waybill «مطبوعة» on a parcel that now rides the company's trolley
-   "labelPrintedAt": null,
+   "labelPrintedAt": "UNTOUCHED (the old stamp stays)",
× writes only if the order is still as it was read (the version it read is in the condition)
  "id": "66666666-6666-4666-8666-666666666666",
-   "version": 5,
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

money (the expected remittance is COD minus the agent's fee while the company keeps its own: a difference on each such parcel at matching); warehouse (a stale «مطبوعة»).

**Confidence** — high

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-17](../02-fix-plan.md#f-17))

the DIRECT move goes through the same helper rules as `moveBeforeHandover` (fee compared or re-priced by the owner's rule, label cleared, version in the condition, target trolley locked). Tests — the file above. Risk — a money rule (the owner). Migration — no. money — yes.

---

<a id="a-048"></a>
## A-048 — «إغلاق الشحنة — سُلّمت للشركة» stamps what is on the trolley at the press, not what she counted

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | race |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-19](../02-fix-plan.md#f-19) |
| Found as | `shipping-06` |

**Where**

src/components/screens/ShippingBatchesScreen.tsx:197, 252-259, 890, 1205-1219 → src/app/api/shipping-batches/[id]/route.ts:276, 320-323, 358-362, 409-419, 428 → src/app/api/ops/shipments/route.ts:450-453

**What happens**

the press sends only the status (`body: JSON.stringify({ status, ...(acknowledgeUnsent ? { acknowledgeUnsent: true } : {}) })`); the server's one condition is the batch's status (`where: { id, companyId, storeId, status: batch.status }`); the members are read at that moment (`members = await tx.order.findMany({ where: { shippingBatchId: id, …, shippingStatus: 'READY_FOR_PICKUP' }`), all are stamped «مشحون», `order.shipped` goes out for each, and the answer carries no count (`{ success: true, batch: updated }`). Other people's «إنشاء شحنة» join the same open batch by design («ONE OPEN TROLLEY PER COURIER»). The screen refreshes on focus only (no timer) and the desk asks no question (`if (phone) void confirmShip(b); else void setStatus(b, 'SHIPPED');`). «تحقّق من الطرود» checks against the list read when the sheet opened, so a parcel added later is told «… ليس من هذه الدفعة — لا تسلّمه معها.» and is then stamped by the press. A courier by API would name the late ones as unsent; a manual courier gets nothing.

**What should happen**

the press carries what she saw (a count or the ids); a trolley that holds something else is refused with the difference; the answer says how many were handed over.

**Steps to reproduce**

1. A opens `/ops/batches`, counts the 40 parcels of a batch. 2. B, at `/ops/shipments/new`, ships 3 more with the same courier. 3. A, whose card still says «40 طلب», presses «إغلاق الشحنة — سُلّمت للشركة». 4. 43 orders are «مشحون» and announced; 3 boxes are still on the table.

**Proof**

code-proof (the lines quoted above).

**Who is hurt**

customer (told «shipped» for a box on the table); supervisor (three parcels «مشحون» that no driver has); owner.

**Confidence** — medium — nothing but two people is needed, but I did not run two sessions; a browser run would raise it.

**Backlog** — none found (RV1466 is the tooltip's wording; RV300 the lock of `assign_batch`)

**Independent check of `shipping-06`** — CONFIRMED

- Evidence re-read: 1. src/app/api/shipping-batches/[id]/route.ts:222-224 reads only `status, notes, deliveryProviderId, acknowledgeUnsent`; the one condition is `where: { id, companyId, storeId, status: batch.status }` (276); members are read at the press (320-323) and all stamped (358-361); `if (stamped.count !== members.length) throw new MembersMoved();` (362) catches only a parcel that LEFT (its own comment, 311-313: «a parcel cancelled or held a moment ago makes the count short»), never one that joined; one `order.shipped` per member (409-419); the answer is `{ success: true, batch: updated }` (428).
  2. src/app/api/ops/shipments/route.ts:441-453 «ONE OPEN TROLLEY PER COURIER»: every «إنشاء شحنة» joins the READY batch of that courier.
  3. src/components/screens/ShippingBatchesScreen.tsx:258 `body: JSON.stringify({ status, ...(acknowledgeUnsent ? { acknowledgeUnsent: true } : {}) })`; 890 the desk asks nothing; the phone question (205-212) carries no count; 197 `useLiveRefresh(load, { key: place })` = focus / visibility / online only, no timer (src/hooks/useLiveRefresh.ts); 1212 «… ليس من هذه الدفعة — لا تسلّمه معها.» against the list read when the sheet opened.
  4. Guards looked for and not found: no count or ids in the body; no constraint or trigger in prisma/schema.prisma or prisma/migrations (the only trigger is the audit log's); src/proxy.ts checks the origin only for `/api/`.
  5. My test [`verify/verify4-batch-door.test.ts.md`](../proofs/verify/verify4-batch-door.test.ts.md) (the real handler over a fake db, no database): 40 parcels + 3 that joined, PATCH `{status:'SHIPPED', expectedCount:40}` → 200, 43 stamped, 43 events, answer keys `batch, success`.
- Corrections: none; every cited line is exact. To add, not to change: with an API courier the three late parcels stop the press with BATCH_UNSENT (350-356) unless they were already sent to the courier; a window that regains focus reloads the card with the new count; that three boxes are still on the table is the physical premise, which code cannot show.
- Backlog: not found in BACKLOG_P2.md / docs (RV1466 is the tooltip's wording, RV300 the `assign_batch` lock; RV643-652 and RV884 are other things).
- On the severity: agree عالي, at its low end — two people and the shared trolley are enough and a manual courier gets no word, but no money or stock is written wrong: the harm is a false «مشحون», a sent `order.shipped`, and a parcel that falls out of the next handover.

**Lead's note** — The press pass met the button on the local copy: «إغلاق الشحنة — سُلّمت للشركة» on «الشحنات» answered `PATCH /api/shipping-batches/:id` 200 on one press, with no count restated and no question.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-19](../02-fix-plan.md#f-19))

body carries `expectedCount` (or the ids); the server compares inside the transaction and answers 409 with the numbers; the answer returns the count; the desk asks the phone's question with the count. Tests — a press with a stale count is refused and writes nothing. Risk — low. Migration — no.

---

<a id="a-049"></a>
## A-049 — A delivery or a return recorded at the ops desks tells no installed app and queues no conversion

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-20](../02-fix-plan.md#f-20) |
| Found as | `shipping-07` |

**Where**

the only emitters of these events: src/app/api/orders/[id]/shipping/route.ts:623, 638 and src/lib/parcel-swap-events.ts:34, 47. None in src/app/api/ops/tracking/deliver/route.ts, src/lib/parcel-tracking/deliver-many.ts, src/lib/partial-delivery.ts, src/lib/return-receipt.ts, src/app/api/ops/tracking/write-off/route.ts, src/lib/settlement.ts

**What happens**

a search of every non-test file for `emitAppEvent(` and `queueConversions(` returns the confirmation doors, `order.shipped` at the batch press (shipping-batches/[id]/route.ts:410), `order.cancelled` (order-cancel.ts:411, 421), and for delivered/returned only the order window's door and the parcel swap. «استلم», «استلم المحدد», «رفض / ملغى», «استلام مرتجع», «استلام الكل», «أغلقه كخسارة» and statement matching emit nothing.

**What should happen**

the six published events fire whichever door moved the order.

**Steps to reproduce**

`/ops/tracking` → «استلم» → the order is «تم التسليم»; no `order.delivered` webhook, no row queued for the ad platforms.

**Proof**

code-proof (the search above).

**Who is hurt**

customer (the replies system never hears the delivery); owner and media buyer (delivered conversions are missing for the normal road).

**Confidence** — high

**Backlog** — RV1738 (BACKLOG_P2.md:1529); RV2214 (1895) is the missing reverse event

**Independent check of `shipping-07`** — CONFIRMED

- Evidence re-read: 1. Every non-test caller of `emitAppEvent(` / `queueConversions(` under src: src/app/api/orders/[id]/shipping/route.ts:623, 638 (through `APP_EVENT_FOR`, 613-639) · src/lib/parcel-swap-events.ts:34, 47 · src/app/api/orders/[id]/confirmation/route.ts:807, 820 · src/app/api/shipping-batches/[id]/route.ts:410 · src/lib/order-cancel.ts:411, 421 · src/lib/public-order.ts:913, 933 · src/lib/v1/landing-chat.ts:401, 409 · src/lib/whatsapp/bot/order-door.ts:412, 420. Nothing else.
  2. Zero references in src/app/api/ops/tracking/deliver/route.ts, src/lib/parcel-tracking/deliver-many.ts, src/lib/partial-delivery.ts, src/lib/return-receipt.ts, src/app/api/ops/tracking/write-off/route.ts, src/lib/settlement.ts, src/app/api/ops/returns/route.ts, src/app/api/ops/returns/receive-all/route.ts, src/lib/couriers/apply-event.ts.
  3. No other road: `queueAppEvent` is called only from `emitAppEvent` (src/lib/apps/events.ts:277), `conversionDelivery.createMany` exists only at src/lib/conversions/emit.ts:71, there is no Prisma `$extends` / `$use` hook, and none of the 24 jobs (src/lib/jobs/definitions/index.ts:68-103) back-fills a missed event.
- Corrections: none on the code; the cited lines are exact. Conditions on the effect: an event is queued only for an installed, enabled app that asked for it (src/lib/apps/events.ts:291-308), and `queueConversions` acts only for a selling-page order with an enabled conversion and a pixel token — whether either is set up in production I could not read.
- Backlog: RV1738 (BACKLOG_P2.md:1529) — the same thing for `order.delivered` and `queueConversions` at the single and the bulk delivery door; recorded as an open question, not as intended («إذا مقصود بيندوّن، وإذا لا بيتحدد مين بيطلقو»), and docs/agents/BACKLOG_ROWS.md:920 marks it «(M) — held: needs owner». The «returned» half (rejection at tracking, the returns desk, receive-all, write-off, statement matching) is not in RV1738's wording. RV2214 (1895) is the missing reverse event, as the block says; RV145 (290) is the courier feed's silence, ruled «بيضل متل ما هو».
- On the severity: agree عالي if the replies system is installed as AGENTS.md describes (the production install is unreadable from here); the repo's own index rates it M, it corrupts no order, money or stock, and it already waits for the owner.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-20](../02-fix-plan.md#f-20))

as RV1738; the returned half is the same change. Migration — no.

---

<a id="a-050"></a>
## A-050 — The returns desk's door receives any order of the store, in any state

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic (state) |
| Proof | failing test |
| Closed by | [F-19](../02-fix-plan.md#f-19) |
| Found as | `shipping-09` |

**Where**

src/app/api/ops/returns/route.ts (POST) → src/lib/return-receipt.ts:166-188 (the only state refusal: «تم التسليم» and settled; its comment: «The returns list never offers one, but the door took any order id»), 297-456 → src/lib/stock-consumption.ts:536-583

**What happens**

an order still in the warehouse, a parcel waiting on a trolley, or a parcel sent out again after a failed attempt is received: a receipt is created, the order becomes «مرتجع» (`status: 'RETURNED'`, `settlementStatus: 'NOT_APPLICABLE'`), its reservation is zeroed, its commission reversed — without the cancel flow and without an event.

**What should happen**

only the states the pending list offers (and the rest of a partial delivery); anything else 409, nothing written.

**Steps to reproduce**

1. `/ops/returns` shows a parcel «فشل التوصيل». 2. In the order window somebody presses «إعادة شحن». 3. The clerk, on the list that did not refresh, opens «استلام مرتجع», ticks «أقرّ بأنني عددت البضاعة وفحصتها…» and confirms → the parcel on the road is «مرتجع» and its units are free to sell. Or any order id of the store in a hand-made request (`ops.returns`).

**Proof**

test-proof, [`shipping/a-return-is-received-only-for-a-parcel-that-left.test.ts.md`](../proofs/shipping/a-return-is-received-only-for-a-parcel-that-left.test.ts.md) (three states):
```
-   "commissionReversed": 0,
-   "orderWrite": null,
-   "receipt": 0,
-   "status": 409,
+   "commissionReversed": 1,
+   "orderWrite": { … "settlementStatus": "NOT_APPLICABLE", "shippingStatus": "RETURNED", "status": "RETURNED", … },
+   "receipt": 1,
+   "status": 201,
Tests  3 failed | 1 passed (4)
```

**Who is hurt**

stock (units counted free while the box is in a van or on the packing table); agents (commission reversed); the order (ended outside the cancel flow).

**Confidence** — high for the door; the stale-list road was not run in a browser.

**Backlog** — none found

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-19](../02-fix-plan.md#f-19))

`receiveReturn` asks the pending list's own states before it writes; 409 `NOT_A_RETURN` otherwise. Tests — the file above. Risk — a parcel «تم التسليم» not yet settled is accepted today (decision 3). Migration — no. stock — yes (a guard only).

---

<a id="a-051"></a>
## A-051 — «استلام الكل» receives what entered the list after she counted

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | race |
| Proof | code read (independently re-read: corrected) |
| Closed by | [F-19](../02-fix-plan.md#f-19) |
| Found as | `shipping-10` |

**Where**

src/components/screens/ReturnsScreen.tsx:306, 656-659, 679, 703, 712, 720, 730 → src/app/api/ops/returns/receive-all/route.ts:44-56, 94-98, 109-113

**What happens**

the dialog says «رح أستلم {total} مرتجع، كل اللي بالقائمة بالفلاتر الحالية — مش بس هالصفحة.», «ما في تراجع بعد الضغطة.» and asks «أقرّ إني عددت وفحصت المرتجعات»; the body is `{ ...filters, countedAndInspected: true, cursor, … }` — no count, no ids, no moment — and the server walks whatever the filter holds now (`{ ...viewScope('pending', …), AND: [...filters.clauses, …cursor] }`), receiving each «كامل وسليم». A parcel marked «رفض / ملغى» at tracking in between is received while it is still in the courier's van; the progress line then reads «استلمت 43 من 40».

**What should happen**

only what was in the list when she counted, or a refusal that says how many arrived since.

**Steps to reproduce**

1. `/ops/returns` «بانتظار الاستلام» shows 40; she counts 40 boxes → «استلام الكل (40)». 2. Tracking records «رفض / ملغى» on 3 parcels. 3. She ticks the box → «نعم، استلم الكل» → 43 received.

**Proof**

code-proof (the lines quoted above).

**Who is hurt**

stock (3 parcels free on the shelf's books while in a van, and gone from the list that would have chased them).

**Confidence** — medium (read, not run)

**Backlog** — none found (RV1961 is the age filter's drift, RV1969 the missing rate limit)

**Independent check of `shipping-10`** — CORRECTED

- Evidence re-read: 1. src/app/api/ops/returns/receive-all/route.ts:44-56 — the schema is `view, status, courier, age, barcode, q, countedAndInspected, cursor, warehouseId`: no count, no ids, no moment; 94-97 `const where = { ...viewScope('pending', { companyId, storeId }), AND: [...filters.clauses, ...(body.cursor ? [{ id: { gt: body.cursor } }] : [])] }`, built anew at each request; 109-112 `receiveReturn(…, { orderId: id, receivedQty: 'WHOLE', damagedQty: 0, chargeCourierFee: false, note, … }, { bulk: true })`.
  2. Pending = RETURN_REQUESTED / RETURNED / FAILED_DELIVERY / PARTIALLY_DELIVERED with no receipt (src/lib/returns-filters.ts); a rejection at tracking lands there (src/lib/partial-delivery.ts:306-307, nothing taken → `'RETURNED'`); src/lib/return-receipt.ts has no «entered after» refusal.
  3. src/components/screens/ReturnsScreen.tsx:306 the total is `pagination.total` of the last list load; 659 `body: JSON.stringify({ ...filters, countedAndInspected: true, cursor, ...(warehouses ? { warehouseId: into } : {}) })`; 712, 720, 730 as quoted.
  4. My test [`verify/verify4-receive-all.test.ts.md`](../proofs/verify/verify4-receive-all.test.ts.md) (real handler, fake db): 43 pending, a body that also carries `expectedTotal: 40` → 200, `received: 43`, 43 calls to `receiveReturn`; the `where` keys are `AND, companyId, returnReceipt, shippingStatus, storeId`.
- Corrections: one sentence is wrong: the progress line does not read «استلمت 43 من 40». 43 parcels are one chunk (50), so `setTotals(t)` (662) and `onDone(…)` (669 → `setReceivingAll(false)`, 598-600) run together and the dialog is gone; what she is left with is the result line «استلمت 43 · …», with no «من 40» beside it. So the true number is told afterwards; what is missing is the comparison and any undo. Missing conditions: the door needs `ops.returns_receive_all`, which the file's own header (32-33) calls «granted to nobody; the owner's full access holds it», and a narrowing filter would keep a new arrival out.
- Backlog: not found in BACKLOG_P2.md / docs. RV1961 (BACKLOG_P2.md:1774) is the age filter's drift per chunk — its reason cell leans on the same end count («والعدّ بالآخر بيقول كم انستلم بالضبط»); RV1969 (1789) is the missing rate limit. Neither is this.
- On the severity: agree متوسط — a stock effect with no undo, in a narrow window behind an owner-only key, and the result line does show the true number.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-19](../02-fix-plan.md#f-19))

the body carries the moment of the count (or the total); the server walks only what was pending before it and reports the rest. Tests — a parcel that enters after the moment is not received. Risk — low; behind the owner-only key `ops.returns_receive_all`. Migration — no. stock — yes.

---

<a id="a-052"></a>
## A-052 — The single «استلم» / «رفض / ملغى» door takes no row lock

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | race |
| Proof | failing test |
| Closed by | [F-19](../02-fix-plan.md#f-19) |
| Found as | `shipping-11` |

**Where**

src/app/api/ops/tracking/deliver/route.ts:198-199 → src/lib/partial-delivery.ts:180, 214, 319, 358; the bulk door does lock: src/lib/parcel-tracking/deliver-many.ts:133

**What happens**

two presses on one parcel at the same moment are both recorded; «استلم» with «رفض / ملغى» leaves it both delivered and returned.

**What should happen**

one stands, the other is told.

**Steps to reproduce**

two people press on the same row together (or the row and «استلم المحدد»).

**Proof**

test-proof, [`shipping/the-single-deliver-door-records-one-parcel-once.test.ts.md`](../proofs/shipping/the-single-deliver-door-records-one-parcel-once.test.ts.md):
```
-   "attempts": 1,
-   "customerDelivered": 1,
-   "orderWrites": 1,
-   "recorded": 1,
+   "attempts": 2,
+   "customerDelivered": 2,
+   "orderWrites": 2,
+   "recorded": 2,
…
  "orderWrites": [
+     "DELIVERED",
    "RETURNED",
  ],
Tests  2 failed | 1 passed (3)
```

**Who is hurt**

stock and the customer's counters (counted twice).

**Confidence** — high (the test fakes two interleaved transactions; no real database)

**Backlog** — RV1732 (BACKLOG_P2.md:1523)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-19](../02-fix-plan.md#f-19))

as RV1732 (the bulk door's lock in the single door). Migration — no.

---

<a id="a-053"></a>
## A-053 — The batch PATCH still rewrites the batch's courier, and answers every unnamed error «حدث خطأ داخلي»

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | logic |
| Proof | code read (independently re-read: corrected) |
| Closed by | [F-19](../02-fix-plan.md#f-19) |
| Found as | `shipping-12` |

**Where**

src/app/api/shipping-batches/[id]/route.ts:214-215, 222-224, 261-269, 429-430 (DELETE in the same file answers through `apiErrorResponse`, 205-206) → src/lib/couriers/dispatch.ts:264

**What happens**

`{ deliveryProviderId }` (key `orders.change_status`, no UI caller) changes the batch's courier in any state and touches no order; the send then goes through the batch's courier while the orders name another. The handler's last line is `catch (error: any) { return NextResponse.json({ error: 'حدث خطأ داخلي' }, { status: 400 }); }` — an expired session at «إغلاق الشحنة» reads as an internal error. The 403 sentence carries a slip: «راجع مدير النطام».

**What should happen**

the field is removed or refused once the batch holds orders; errors go through `apiErrorResponse`.

**Steps to reproduce**

a hand-made PATCH; or let the session expire and press «إغلاق الشحنة — سُلّمت للشركة».

**Proof**

code-proof (quoted).

**Who is hurt**

supervisor (a wrong sentence); a latent door.

**Confidence** — high

**Backlog** — none found

**Independent check of `shipping-12`** — CORRECTED

- Evidence re-read: 1. src/app/api/shipping-batches/[id]/route.ts:214-215 `if (!can(user, 'orders.change_status'))` and the 403 text «… راجع مدير النطام إن كان من عملك.»; 222-224 the body takes `deliveryProviderId`; 261-269 `findFirst({ where: { id: deliveryProviderId, companyId } })` then `updateData.deliveryProviderId = provider.id;` with no look at the batch's state or its orders; 429-430 `catch (error: any) { return NextResponse.json({ error: 'حدث خطأ داخلي' }, { status: 400 }); }`, while DELETE in the same file answers through `apiErrorResponse` (205-206).
  2. src/lib/couriers/dispatch.ts:264 `const adapter = adapterFor(batch.provider);` — the send follows the batch's courier. The screen's only caller of this PATCH sends the status alone (src/components/screens/ShippingBatchesScreen.tsx:258).
  3. My test [`verify/verify4-batch-door.test.ts.md`](../proofs/verify/verify4-batch-door.test.ts.md) (fake db): PATCH `{deliveryProviderId}` on a SHIPPED batch with orders → 200, the batch's courier rewritten, `order.updateMany` never called; `requireContext` rejecting → 400 «حدث خطأ داخلي»; `can()` false → 403 with «النطام».
- Corrections: «known: none found» is wrong for two of the three parts: RV646 already records the word slip and the catch-all 400; only the courier rewrite is new. And «the send then goes through the batch's courier while the orders name another» needs its condition: the dispatch refuses any batch that is not READY (src/lib/couriers/dispatch.ts:262 `BATCH_NOT_READY`) and a courier of another store (249 `COURIER_NOT_IN_STORE`), so the mismatch reaches a send only on a READY batch with a courier of this store.
- Backlog: RV646 (BACKLOG_P2.md:830; docs/agents/BACKLOG_ROWS.md:997, size S) — «`PATCH /api/shipping-batches/[id]` بيرد «مدير النطام» بدل «مدير النظام» … وبيلفّ أي خطأ داخله بـ«حدث خطأ داخلي» مع 400 … بدل `apiErrorResponse`»; left untouched as out of scope («خارج التعريف؛ لم يُلمس»), not declared intended. The courier rewrite: not found in BACKLOG_P2.md / docs.
- On the severity: agree منخفض — no screen sends the field; a wrong sentence and a latent door.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-19](../02-fix-plan.md#f-19))

drop `deliveryProviderId` from the PATCH (the transfer door is the way), use `apiErrorResponse`, fix the word. Risk — none seen. Migration — no.

---

<a id="a-054"></a>
## A-054 — «أقرّ بالتنبيه وأتابع» stays ticked when the list reloads with another warning

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Shipping: batches, tracking, deliveries, returns |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-19](../02-fix-plan.md#f-19) |
| Found as | `shipping-13` |

**Where**

src/components/screens/ShipmentsNewScreen.tsx:152, 401, 510, 714-720 → src/app/api/ops/shipments/route.ts:420-423

**What happens**

a reload clears the selection (`setSelected({})`) and never the acknowledgements; the server takes the tick for any soft block of that order (`if (block.hard || !acknowledgedOrderIds.includes(order.id)) reasons.push(block.message);`). A tick given to one warning passes a different one that appeared later.

**What should happen**

the tick is tied to the warning it was given for, or cleared with the selection.

**Steps to reproduce**

tick the box on a row with a soft warning → change a filter and come back with a different warning on the row → the box is still ticked → «إنشاء شحنة».

**Proof**

code-proof (quoted).

**Who is hurt**

warehouse (a warning nobody read).

**Confidence** — high

**Backlog** — none found

**Independent check of `shipping-13`** — CONFIRMED

- Evidence re-read: 1. src/components/screens/ShipmentsNewScreen.tsx:152 `const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});` — the setter's only call in the file is the checkbox (717), so nothing ever clears it; the reload clears only `setSelected({});` (401); 510 sends `acknowledgedOrderIds: orderIds.filter((id) => acknowledged[id])`.
  2. src/app/api/ops/shipments/route.ts:422 `if (block.hard || !acknowledgedOrderIds.includes(order.id)) reasons.push(block.message);` — the yes is per order, never per warning.
  3. Soft blocks that can appear later (src/lib/operations.ts): RECENT_RETURN, PREVIOUS_SHIPMENT_IN_TRANSIT, DUPLICATE_IN_BATCH, and STOCK_SHORTAGE where the country allows negative stock. No server or client guard ties the tick to a block code.
- Corrections: none; lines exact (the box is 714-720). To add: the new warning is still drawn beside the already-ticked box and the row has to be selected again after the reload, so it is unread rather than hidden; the map lives only as long as the screen stays open.
- Backlog: not found in BACKLOG_P2.md / docs.
- On the severity: agree منخفض.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-19](../02-fix-plan.md#f-19))

clear `acknowledged` where the selection is cleared, or send the block codes that were acknowledged. Risk — none. Migration — no.

