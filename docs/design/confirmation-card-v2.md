# بطاقة التأكيد v2 — المصدر الوحيد للحقيقة (Parts 4 · 5 · 6)

> من المشرف (8/12). اتبعه حرفياً. حُفظ بالمستودع مع PR الجزء 4.

## WHAT ALREADY EXISTS (extend it; do not build a second one)
- Order address today:
  - Order.regionId (= المحافظة, the Region model, which drives the delivery fee);
  - Order.deliveryAddress (free text);
  - Customer keeps only its latest address.
  - There is NO area (المنطقة) field.
- Pieces:
  - ProductVariant has optionValues (in the order of Product.variantOptions) and onHand, plus per-warehouse counts (variant-stock.ts).
  - Variant choice already has a door, /api/orders/[id]/pieces, and a girl's picker that hides what is gone (the-girls-picker-hides-what-is-gone.test.ts).
  - After «أكّدت», a colour change is a request (after-the-yes-a-colour-is-a-request.test.ts).
  - Part 5 EXTENDS this picker inline on the card. It does not write a new one.
- Contact proof already exists: the contact-attempts door and the «أكّدت» guard. Keep both.
- Duplicate: /api/orders/[id]/duplicate-suspect. Courier notes: src/lib/couriers/courier-said*.ts. Win-back offers: src/lib/winback-card.ts (offersOfOrder; the browser sends only offerId + expectedVersion).
- Syria place names: reference/couriers/basha-villages.json, through src/lib/couriers/places.ts with foldArabic and normalizePlace.
- Jordan: there is no area list in the repo (Captain Delivery).

## NEW DATA (one additive migration, ⏸ do not merge it until the supervisor checks it)
- Order.deliveryArea String? (the area name as chosen).
- Order.deliveryAreaRef String? (the id or code of the list entry it came from; null when typed free).
- Nothing else changes in the schema. No backfill. Old orders keep a null area.
- Area sources, chosen by the order's country:
  1. SY: the Basha list. Show the villages and cities under the region that matches the order's governorate, using the same folding rule as places.ts (exact equality after folding; never «contains» on the governorate itself). Inside that governorate, the girl's typed text is matched by folded «contains».
  2. JO: there is no courier list yet. Suggest the distinct deliveryArea values of the store's earlier orders in the same region, most used first. Free text is accepted, and saved with deliveryAreaRef = null.
     Add an owner setting per store, «قايمة المناطق»: upload or paste lines «المحافظة | المنطقة». When a store has a list, only listed areas are accepted.
     Say in your PR text that Jordan has no list yet.

## THE CARD — LAYOUT, TOP TO BOTTOM (phone first, 360px wide, RTL)
1. Header row:
   - order number (LTR, bold) at the start;
   - the case badge at the end.
2. Meta line, muted 14px: «زبون · <city or governorate> · <source> · <age>». Never print the customer's name in the meta line. Name and phone stay where they are today.
3. Product line, in a soft box: «<product> — <offer label> <price>». A multi-line order shows one line per product.
4. Case info box (Part 4). Only for cases that have facts. Soft neutral box, 13px. Each fact is «<label>: <value>», with the label in medium weight.
5. Missing chips row (Part 5). Only before «أكّدت».
6. Inline fields: they open under the chips when a chip is tapped. The fields that are already missing open by themselves when the card opens.
7. Save line, 12px green: «✓ انحفظ — <field>». On a save failure, red: «ما انحفظ — جرّبي كمان مرة», and the field keeps what she typed.
8. Action buttons. They wrap; each is at least 44px high.
   - Order: اتصال · واتساب · لا رد · أجّلت · رفض · تعديل الطلب.
   - «أكّدت» goes on its own full-width row at the bottom.

## BADGES (case → text → tone)
- NEW → «جديد» → blue.
- NO_ANSWER_DUE → «لا رد · المحاولة n من max» → amber. n and max come from the plan the contact door uses.
- DEFERRED_DUE → «مؤجل · حان موعده» → purple.
- WINBACK from a cancel → «استرجاع · كان ملغى» → teal.
- RETURN (parcel came back) → «مرتجع · رجع من الشركة» → coral.
- Taken through the callback button → «الزبون رجع رن» → pink. It replaces the case badge for that hold.
- Duplicate suspect → an extra red badge «مكرر؟» beside the case badge.
- Product with variants → append « · <product short name>» only when the badge has room. Otherwise skip it.
- Use the repo's existing tokens: --sys-warning, the success token and so on. No new hex colours in components.

## CASE INFO BOX — EXACT LINES
- NEW: no box. The meta line carries «من صفحة الهبوط / من المودريتور / يدوي · قبل X دقيقة/ساعة».
- NO_ANSWER: «آخر مين سحبه: <agent> — <relative day> <HH:mm> · <outcome word>», then «قبلها: <agent> — <time> · <outcome>», at most 2 lines. If WhatsApp was sent after no answer, add « · انبعتله واتساب». Under the buttons, on the last attempt only: «آخر محاولة: إذا ما رد بيتسكّر تلقائي حسب القواعد».
- DEFERRED: «الموعد: <day> <HH:mm> — الوقت المفضّل <window>», «مين أجّله: <agent> — <time> · «<note>»», «مرات التأجيل: <n>». The button reads «أجّلت مرة تانية» instead of «أجّلت».
- WINBACK (cancel): «الطلب القديم: <number> — انلغى من <n> أيام», «السبب: <reason Arabic> · ألغاه: <agent>».
  - Then the offer picks as large tiles side by side. Each tile has the big price on top and the label under it: «7 د / قطعة وحدة», «15 د / 3 قطع».
  - One tile is selected; the selected border is 1.5px blue.
  - Under the tiles: «السعر بينختار، ما بينكتب».
  - The reject button reads «ما بدو».
- RETURN: «الطرد القديم: <number> — رجع من <courier> قبل <n> أيام», «الشركة بتقول: <courier note, one line>».
  - If the pieces are back on the shelf, add « · القطع رجعت عالرف».
  - Then the same offer tiles, and «ما بدو».
- CALLBACK: «كان «<old case>» عند <agent> · بينسجّل اتصال من الزبون، فبيفتح التأكيد بلا ما ترن». No «اتصال», «واتساب» or «لا رد» buttons on this hold.
- DUPLICATE: a red line «في طلب تاني شغّال لنفس الرقم: <number> — <status>». It links to that order.
- Times:
  - Amman or Damascus local time by store;
  - «اليوم/أمس/<weekday>» for under 7 days, otherwise d/m;
  - 24-hour HH:mm.
- Missing data: a fact that is missing is not printed. Never show "undefined", "null", "—" or an empty label.

## MISSING CHIPS (Part 5)
- Order: مكالمة · المحافظة · المنطقة · العنوان · القطع. Only the fields on the store's «لازم قبل التأكيد» list are shown.
- Missing → a button chip, amber: «ناقص: <field>».
- Done → a green, non-button chip: «✓ <field>: <short value>».
  - Value for المحافظة and المنطقة: the name.
  - Value for العنوان: «✓ العنوان» only. Never print the address in the chip.
  - Value for القطع: «خمري L ×2 · كحلي XL».
- Tapping «ناقص: مكالمة» focuses the اتصال button. Every other chip opens its field and focuses it.
- «أكّدت» while anything is missing: disabled, with a dashed border, reading «أكّدت — ناقص A و B».
  - Every missing field is listed, joined by « و».
  - When complete, it reads «✓ أكّدت», solid green.
- The server re-checks the same list. Its refusal sentence is «ما بينأكد — ناقص: A، B».

## FIELDS
Behaviour shared by every field:
- Inputs are 16px (so iOS does not zoom) and at least 44px high.
- Autosave runs 600ms after typing stops, and on blur, with the order's expectedVersion.
- A version conflict reloads the card and keeps what she typed in the field.
- The same permissions as today: before «أكّدت» she edits freely; after it, the change is a request or an edit by permission, and the chips are gone.

المحافظة:
- A select of the store country's active regions, in sortOrder.
- Changing it clears المنطقة and re-reads the delivery fee, as today.

المنطقة:
- Suggestions appear after 2 characters, at most 8 rows, each row at least 44px.
- With no governorate chosen, the list shows one disabled row: «اختاري المحافظة أول».
- No match against a list: «ما في منطقة بهالاسم عند شركة الشحن».
- Picking a row saves it. Typing again clears the saved value until a row is picked again (or until blur, for JO free text).

العنوان:
- A textarea, 2 rows, placeholder «الشارع، أقرب معلم، رقم العمارة».
- Valid when it has 5 or more characters after trimming.
- Suggestion: the deliveryAddress of the latest DELIVERED order with the same phone in the same store, excluding this order. It shows as a dashed blue button: «من طلبه القديم المسلَّم (<number>): <address> — استعمليه». One tap fills the field and saves.
- If there is no such order, show nothing.

القطع:
- One row per piece, free pieces included. Label: «القطعة n» plus «(مجانًا)» for free ones.
- A multi-line order groups its rows under each product name.
- Inside a row: the option values in Product.variantOptions order. The colour shows its swatch when the option value has a colour. The next option appears only after the previous one is picked.
- Every value shows the count left: onHand of the store's warehouse, minus what the other rows of THIS order already picked for the same combination. A value at 0 is disabled, struck through and labelled «نفد». A value the row already holds stays clickable.
- Changing an earlier option clears the later ones in that row.
- Rows 2 and on have «مثل اللي قبلها». It copies the previous row. If that combination has none left, it copies only the first option and leaves the rest empty.
- A product without variants shows no rows, and its chip is not shown.
- If every value of the first option is at 0, show «نفد كل شي من هالمنتج — غيّري العرض أو كلّمي المشرفة». «أكّدت» stays closed.
- Changing the offer through تعديل الطلب changes the number of rows. Picks in the remaining rows are kept, and extra picks are dropped.
- Nothing is reserved before «أكّدت», as today.

«تعديل الطلب»:
- An outlined blue button on every card.
- It opens inline, under the buttons, the fields the order window already lets her edit: العرض, رقم تاني, ملاحظة للمندوب. No modal on the phone.
- The existing window stays reachable from the order number.

## PART 6 — «التوزيع» AS THE SUPERVISOR BOARD
- Top: the mode bar, exactly as today.
- Then the counters row, one tap each to filter: جديد · لا رد · مؤجل حان · مؤجل لاحقاً · استرجاع · مرتجع · بإيد البنات.
- Then the girls strip, as today.
- Then the list. Each row is the same card header and badge as above, with the holder's name, read-only.
- The supervisor actions stay as they are today, under their permissions:
  - «إلى الطابور» on a postponed order (locked as today);
  - manual assignment of a cancelled or returned order (locked as today).
- Every manual action writes the existing log line.
- On a phone the counters wrap and the list is one column. No horizontal scroll anywhere.
- /confirmation/queue redirects to /confirmation/distribution?view=stages.
- /confirmation/follow-up redirects to /confirmation/distribution?view=deferred, plus a winback tab.

## ACCEPTANCE (run each before asking for merge)
- At 360×800, no page is wider than the screen on: شغلي, a card in every case, the التوزيع board and المطابقة.
- A girl on a 3-piece hoodie order can confirm in under 6 taps once the call is logged: choose colour and size for piece 1, then «مثل اللي قبلها» twice, then «أكّدت».
- The server refuses «أكّدت» for each missing field separately (one test per field), and accepts when all are present.
- The JO area free text saves, and the SY area accepts only Basha names.
- No customer name or phone appears in tests, logs or PR text.
- After each part, attach a screenshot at 360px of the changed screen to the PR.
