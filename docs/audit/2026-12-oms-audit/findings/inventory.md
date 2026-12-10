# Findings — Products, offers and stock

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **13 findings** — 6 عالي · 3 متوسط · 4 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-055](#a-055) | عالي | «حذف المنتج» deletes the image files before it refuses, and deletes a product that holds stock or was sold as an add-on (its batches, its ledger and the add-on lines go with it by CASCADE) | failing test | [F-22](../02-fix-plan.md#f-22) |
| [A-056](#a-056) | عالي | «حفظ المقاسات والألوان» writes every combination's count as the screen loaded it: any save (a price, a SKU, a name) puts back the pieces delivered meanwhile, or wipes what came back | failing test | [F-21](../02-fix-plan.md#f-21) |
| [A-057](#a-057) | عالي | The count sheet: «احفظ العدّ» and «سلّم الجرد» send every box as it was loaded when the sheet opened, and overwrite what another keeper counted since | failing test | [F-21](../02-fix-plan.md#f-21) |
| [A-058](#a-058) | عالي | «جرد مخزون» (a store not distributed over warehouses): the screen shows «المتاح في النظام» and «الفرق الذي سيُسجَّل» from a list loaded when the page opened, and the door applies another difference to a newer figure | code read (independently re-read: confirmed) | [F-21](../02-fix-plan.md#f-21) |
| [A-059](#a-059) | عالي | «عروض المنتج»: the «تعديل» form holds a whole copy of the offer while the row's buttons stay live — «حفظ العرض» puts a paused offer back on sale and undoes «الافتراضي» and the order of the rows | failing test | [F-23](../02-fix-plan.md#f-23) |
| [A-060](#a-060) | عالي | The «ينتهي العرض» box is never sent: the seller sets an end date and the offer keeps selling after it | code read (independently re-read: confirmed) | [F-23](../02-fix-plan.md#f-23) |
| [A-061](#a-061) | متوسط | «حركات المخزون» shows the newest 100 movements only with no way to the older ones, and the product page's link «سجل حركات هذا المخزون» opens the whole ledger unfiltered | code read (independently re-read: confirmed) | [F-48](../02-fix-plan.md#f-48) |
| [A-062](#a-062) | متوسط | `GET /api/production` sends the cost of every batch to a holder of `production.view` who does not hold `costs.view` | code read (independently re-read: confirmed) | [F-12](../02-fix-plan.md#f-12) |
| [A-063](#a-063) | متوسط | «أرصدة المخزون», «المنتجات» and «التصنيع» read every batch ever written for the store on every load, with no pages — and a return writes a new batch per line | code read (independently re-read: confirmed) | [F-48](../02-fix-plan.md#f-48) |
| [A-064](#a-064) | منخفض | A store not distributed over warehouses: a delivery reads a size's count and writes it back as an absolute number with no lock — a return or a «المقاسات والألوان» save that lands between the two statements is lost | code read (independently re-read: partly) | [F-21](../02-fix-plan.md#f-21) |
| [A-065](#a-065) | منخفض | The product image gallery on a phone: «تعيين كرئيسية / تحريك / حذف» are invisible over the thumbnail yet take the touch, and no result of any of them is checked | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |
| [A-066](#a-066) | منخفض | Product edit: the SKU is checked for a duplicate across the whole company while the rule and the create door are per store, and `status` is written as whatever text arrives | code read (independently re-read: confirmed) | [F-49](../02-fix-plan.md#f-49) |
| [A-067](#a-067) | منخفض | «رموز الأصالة» and «باركود المنتجات»: the list is cut at 500 with no pages and no server search — what lies beyond can be neither seen nor deleted from the screen | code read (independently re-read: confirmed) | [F-48](../02-fix-plan.md#f-48) |

---

<a id="a-055"></a>
## A-055 — «حذف المنتج» deletes the image files before it refuses, and deletes a product that holds stock or was sold as an add-on (its batches, its ledger and the add-on lines go with it by CASCADE)

| | |
|---|---|
| Severity | **عالي** (high) — the area auditor proposed حرج; see the lead's note |
| Area | Products, offers and stock |
| Class | stock |
| Proof | failing test |
| Closed by | [F-22](../02-fix-plan.md#f-22) |
| Found as | `inventory-01` |

*Title as the auditor wrote it:* «حذف المنتج» يحذف ملفات الصور قبل أن يرفض، ويحذف منتجاً له مخزون وسطور طلبات (الدفعات والدفتر وسطور الإضافات تذهب بالـCASCADE)

**Where**

- `src/app/api/products/[id]/route.ts:349-352` — الحارس الوحيد: `include: { orders: { take: 1 }, images: true }` (أي الطلبات التي رأسها `Order.productId` هذا المنتج فقط)
- `src/app/api/products/[id]/route.ts:366-371` — `if (product.orders.length > 0) return 400 «لا يمكن حذف منتج مرتبط بطلبات…»`
- `src/app/api/products/[id]/route.ts:374-376` — `for (const img of product.images) { await deleteStoredFile(img.storageKey); }` ثم `:378` `await db.product.delete({ where: { id } })`
- `prisma/migrations/20260920021500_stage3_order_lines_notes/migration.sql:65` — `order_items_productId_fkey … ON DELETE RESTRICT`
- `prisma/migrations/20260910140000_landing_offers_recommendations/migration.sql:80` — `order_add_ons_productId_fkey … ON DELETE CASCADE`
- `prisma/migrations/0_init/migration.sql:384` و`:390` — `production_batches_productId_fkey` و`inventory_movements_productId_fkey … ON DELETE CASCADE`
- `prisma/migrations/20261119200000_stock_transfers/migration.sql:106` · `20261120100000_stock_exits/migration.sql:90` · `20261121100000_stock_counts/migration.sql:103` — سطور سندات النقل والإخراج والجرد `ON DELETE CASCADE`
- الواجهة: `src/components/screens/ProductsScreen.tsx` (`handleDelete` → `DELETE /api/products/{id}`)، قائمة الصف «حذف المنتج»، وتأكيدها «حذف المنتج «…» نهائياً؟ — ستُحذف صوره أيضاً، ولا يمكن التراجع.»

**What happens**

- (أ) منتج هو سطر ثانٍ في طلب (ليس رأس أي طلب): الحارس يمرّ، ملفات الصور تُحذف من التخزين، ثم قاعدة البيانات ترفض الحذف (`P2003` من `order_items_productId_fkey`) → جواب 500 عام، والمنتج باقٍ وصوره مكسورة في كل الشاشات وصفحات الهبوط.
- (ب) منتج عليه قطع على الرف (دفعات)، أو مباع كإضافة (`OrderAddOn`)، أو مذكور في سندات نقل/إخراج/جرد، وليس رأس أي طلب: يُحذف فعلاً. تذهب معه بالـCASCADE دفعاته (`production_batches` — القطع نفسها)، وكل دفتر حركاته (`inventory_movements`)، وسطور الإضافات على الطلبات الحقيقية (يبقى مبلغ الطلب كما هو وسطره اختفى، ومعه حجزه)، وسطور السندات المعتمدة. لا يوجد أي أثر غير سطر `PRODUCT_DELETED` في سجل التدقيق.

**What should happen**

الرفض يسبق أي حذف: لا يُحذف منتج له سطر طلب (`OrderItem`/`OrderAddOn`) أو دفعة أو حركة أو سطر سند؛ الجواب جملة عربية 409 «غيّر حالته إلى غير نشط»، وملفات الصور لا تُمسّ إلا بعد نجاح حذف السجل.

**Steps to reproduce**

1. (أ) من «الطلبات» أنشئ طلباً بسطرين: المنتج «أ» ثم المنتج «ب» (الزبون «زبون تجريبي»، 0790000001). «ب» ليس رأس أي طلب.
2. «المنتجات» ← صف «ب» ← قائمة الصف ← «حذف المنتج» ← أكّد. النتيجة: نافذة «تعذر حذف المنتج» بخطأ عام، وصور «ب» اختفت (الملفات حُذفت) والمنتج ما زال في القائمة.
3. (ب) أنشئ منتجاً «ج» (جاهز)، واستلم له 40 قطعة من «أرصدة المخزون» ← «استلام». لا تنشئ له طلباً.
4. «المنتجات» ← «ج» ← «حذف المنتج» ← أكّد. النتيجة: `{ success: true }`؛ الدفعة `RCV-…` وسطر حركتها (`PRODUCTION` — «إدخال / إنتاج»، `receiving.ts:118`) اختفيا من «سجل حركات المخزون»، والـ40 قطعة خرجت من الدفاتر بلا سند إخراج.

**Proof**

test-proof — [`inventory/deleting-a-product-is-refused-before-anything-is-lost.test.ts.md`](../proofs/inventory/deleting-a-product-is-refused-before-anything-is-lost.test.ts.md) (3 اختبارات، كلها تفشل اليوم):
```
× A. a product the database will not let go (a second line of an order) keeps its image files
  AssertionError: expected [ Array(1) ] to deeply equal []
  +   "companies/c-1/products/p-1/a-main.webp",
× B1. a product with pieces on the shelf is not deleted (its batches and ledger would cascade away)
  AssertionError: expected [ 'p-1' ] to deeply equal []
× B2. a product sold as an add-on of an order is not deleted (the add-on line would cascade away)
  AssertionError: expected [ 'p-1' ] to deeply equal []
Tests  3 failed (3)
```

**Who is hurt**

stock (قطع تختفي من الدفاتر بلا حركة) · money (سطر إضافة مدفوع يختفي من الطلب، وكلفة بضاعة تختفي من قيمة المخزون) · owner (صور منتج حيّ تُحذف ولا ترجع).

**Confidence** — high — المسار كله مقروء، وقواعد المفاتيح الأجنبية من ملفات الترحيل نفسها، والاختبار يشغّل الباب الحقيقي. يرفعها أكثر تشغيل على قاعدة بيانات حقيقية (لم أشغّل Postgres).

**Backlog** — RV1910 يذكر فقط أن `P2003` من `telegram_upsell_products` يرجع خطأً عاماً؛ حذف الصور قبل الرفض وحذف منتج له مخزون/إضافات: none found.

**Lead's note** — The auditor proposed حرج. The lead read the door and the foreign keys again and graded it عالي: the loss is real and silent, but it takes a deliberate, privileged «حذف المنتج» with its own confirmation — it is not ordinary daily work.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-22](../02-fix-plan.md#f-22))

- القاعدة: «المنتج الذي دخل الدفاتر لا يُحذف، يُعطَّل». الحذف مسموح فقط لمنتج بلا أي سطر طلب أو إضافة أو دفعة أو حركة أو سطر سند.
- الكود: في `DELETE` بـ`src/app/api/products/[id]/route.ts` استبدل `orders: { take: 1 }` بعدّ واحد داخل معاملة: `orderItem` · `orderAddOn` · `productionBatch` · `inventoryMovement` · `stockTransferLine` (`productId` و`toProductId`) · `stockExitLine` · `stockCountLine` · `telegramUpsellProduct`؛ أي واحد > 0 → 409 بجملة تسمّي السبب. انقل حلقة `deleteStoredFile` إلى ما بعد نجاح `db.product.delete` (والتقط `P2003` بجملة عربية — RV1910).
- اختبارات تفشل قبل وتنجح بعد: الملف أعلاه (A · B1 · B2)، واختبار رابع «منتج بلا أي أثر يُحذف وصوره بعده».
- الخطر: منخفض (باب نادر، يضيّق فقط). migration: لا (يُستحسن لاحقاً تحويل `production_batches`/`inventory_movements`/`order_add_ons` إلى RESTRICT — ترحيل مستقل بقرار). فلوس/مخزون/بيانات زبائن: مخزون وفلوس نعم (يحميهما)، بيانات زبائن لا.

---

<a id="a-056"></a>
## A-056 — «حفظ المقاسات والألوان» writes every combination's count as the screen loaded it: any save (a price, a SKU, a name) puts back the pieces delivered meanwhile, or wipes what came back

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Products, offers and stock |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-21](../02-fix-plan.md#f-21) |
| Found as | `inventory-02` |

*Title as the auditor wrote it:* «حفظ المقاسات والألوان» يكتب عدد كل تركيبة كما حمّلته الشاشة: أي حفظ (سعر، SKU، اسم) يُرجع القطع التي سُلّمت أو يمحو ما رجع في الأثناء

**Where**

- `src/components/products/ProductVariants.tsx:119-132` — `load()` يحمّل مرة عند فتح صفحة المنتج (البطاقة جزء من الصفحة، لا تبويب) (`setCombos(new Map(saved.map(...)))`)
- `src/components/products/ProductVariants.tsx:201-210` — جسم الحفظ لمتجر غير موزّع: `combinations: rows.map((r) => ({ …, onHand: Math.max(0, Math.trunc(Number(r.combo.onHand) || 0)), … }))` — كل الصفوف، بالعدد الذي في الشاشة
- `src/app/api/products/[id]/variants/route.ts:233-244` — `const data = { …, onHand: c.onHand, … }` ثم `tx.productVariant.update({ where: { id: row.id }, data })` لكل صف، بلا قفل وبلا مقارنة بما كان
- `src/lib/product-variants.ts:469-494` — التسليم ينقص العدد نفسه: `data: { onHand: Math.max(0, row.onHand - x.quantity - x.freeQuantity) }`؛ و`:544` المرتجع يزيده (`increment`)
- المقارنة: المتجر الموزّع محميّ من هذا بالذات — `route.ts:356` «No reason = … nothing is counted (a delivery since then is not undone)»

**What happens**

في متجر غير موزّع على مخازن، الشاشة ترسل عدد كل التركيبات كما كان لحظة فتح الصفحة، والباب يكتبه كما هو. لو سُلّم طلب (أو عُدّ مرتجع) بين فتح الصفحة والضغط على «حفظ المقاسات والألوان»، يرجع العدد إلى القديم: القطع المسلَّمة «ترجع» للرف، أو المرتجعة تختفي. لا رسالة ولا سطر دفتر (المتجر غير الموزّع لا يكتب `VariantStockMovement`).

**What should happen**

حفظٌ لم يغيّر عدد تركيبة لا يلمس عددها؛ وتغيير عدد = جرد يُقارن بما كان على الخادم (أو يُرفض بـ409 «تغيّر العدد منذ فتحت الشاشة»).

**Steps to reproduce**

1. متجر غير موزّع. منتج «قميص تجريبي» بخيار «المقاس»: M = 10، L = 10.
2. المالك يفتح «المنتجات» ← المنتج ← بطاقة «المقاسات والألوان» (في صفحة المنتج نفسها) ويترك الصفحة مفتوحة.
3. في نافذة أخرى يُسجَّل تسليم طلب فيه 3 × M (2 + 1 مجاناً) → `ProductVariant.onHand` لـM يصير 7.
4. المالك يكتب SKU للتركيبة L فقط ويضغط «حفظ المقاسات والألوان» → «تم الحفظ». عدد M رجع 10: ثلاث قطع غير موجودة صارت «متاحة»، والتأكيد التالي يعد زبوناً بقطعة غير موجودة.

**Proof**

test-proof — [`inventory/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts.md`](../proofs/inventory/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts.md) (الباب الحقيقي + `drawDownVariants` الحقيقية، والجسم كما تبنيه الشاشة):
```
× a save that changed only a SKU leaves the count where the delivery left it
AssertionError: expected 10 to be 7 // Object.is equality
- 7
+ 10
❯ …/saving-a-sku-does-not-put-back-the-pieces-a-delivery-took.test.ts:136:29
Tests  1 failed (1)
```

**Who is hurt**

stock (عدد التركيبة غلط بصمت) · girls (التأكيد يقبل أو يرفض مقاساً على رقم غلط — `lineVariantShortage` يقرأ `onHand`) · customer (وعد بمقاس غير موجود).

**Confidence** — high — الاختبار يفشل بالرقم نفسه. يرفعها: تأكيد المالك أن متجراً حيّاً واحداً على الأقل غير موزّع (المسار الموزّع محميّ).

**Backlog** — none found (RV2583 «ما في اختبار» على إعادة التحميل بعد الحفظ فقط؛ RV2597 عن قفل متبادل لا عن الكتابة فوق العدد).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-21](../02-fix-plan.md#f-21))

- القاعدة: عدد التركيبة لا يُكتب إلا إذا غيّره صاحب الشاشة، ويُكتب كفرق عمّا رأى لا كرقم مطلق.
- الكود: `ProductVariants.tsx` يرسل لكل صف `onHandWas` (ما حمّله) مع `onHand`؛ `variants/route.ts` (مسار غير الموزّع، `:225-251`): تحت `lockVariants` اقرأ الصف، إذا `onHand === onHandWas` لا تكتب `onHand` أصلاً؛ إذا تغيّر والصف على الخادم ≠ `onHandWas` → 409 بجملة «تغيّر عدد «M» من 10 إلى 7 منذ فتحت الشاشة — أعد التحميل». (بديل أبسط: لا ترسل الشاشة `onHand` للصفوف التي لم تُلمس، والباب يتجاهل الغائب.)
- اختبارات تفشل قبل وتنجح بعد: الملف أعلاه، واختبار «تغيير عدد على رقم قديم يُرفض 409». الملف الذهبي `variants.main-golden.json` يُعاد توليده لأن شكل الكتابة يتغيّر.
- الخطر: متوسط (الملف الذهبي يثبّت الكتابة الحالية لمتجر غير موزّع؛ يلزم تحديثه بقرار). migration: لا. فلوس/مخزون/بيانات زبائن: مخزون نعم.

---

<a id="a-057"></a>
## A-057 — The count sheet: «احفظ العدّ» and «سلّم الجرد» send every box as it was loaded when the sheet opened, and overwrite what another keeper counted since

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Products, offers and stock |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-21](../02-fix-plan.md#f-21) |
| Found as | `inventory-03` |

*Title as the auditor wrote it:* ورقة الجرد: «احفظ العدّ» و«سلّم الجرد» يرسلان كل الخانات كما حُمّلت عند فتح الورقة، فيُكتب العدّ القديم فوق ما عدّه أمين آخر بعد ذلك

**Where**

- `src/components/screens/StockCountsScreen.tsx:495-498` — `typedFrom(l)`: كل خانة تُملأ من عدّ الخادم عند فتح الورقة
- `:522-536` — `load(refill)`: «What the keeper has typed is kept across the screen's own refreshes; only the first read and a read after one of her presses fill the boxes from the server» → `setTyped((prev) => (refill || Object.keys(prev).length === 0 ? fresh : prev))` (التحديث الحيّ لا يجدّد الخانات)
- `:549-555` — `answers()`: يرسل **كل** سطر في خانته رقم صحيح، لا الأسطر التي لُمست فقط
- `:571-577` — `save` = `PATCH /api/inventory/counts/{id}` بـ`{ lines: answers() }`؛ `:600-611` «سلّم الجرد»: `if (answers().length > 0) await save();` ثم `POST …/submit`
- `src/lib/stock-counts.ts:412-430` — `recordAnswers`: لكل سطر وصل `updateMany({ where: { countId, productId }, data: { counted: l.counted, countedById: input.countedById, countedAt: now } })` بلا مقارنة بما كان، وتركيباته تُحذف وتُكتب من جديد («an answer replaces the one before it»)
- الباب نفسه يتوقّع أكثر من كاتب على الورقة: `writerIds` (`:412-415`) واختبار `stock-counts.test.ts:453` (المساعد يعيد عدّ سطر)

**What happens**

أمينة فتحت الورقة وسطر «كريم اليدين» فيه 5. زميلتها أعادت عدّه 7. الأولى تعدّ سطراً آخر فقط وتضغط «احفظ العدّ» (أو «سلّم الجرد»): طلبها يحمل «كريم اليدين» = 5 أيضاً، والباب يكتبه فوق 7 وباسمها. بعد «سلّم الجرد» الورقة تُجمَّد على 5 ويعتمد اليد الثانية فرقاً غلطاً يدخل المخزون والدفتر (`approveCount`). لا رسالة، وخانتها ما زالت تعرض 5 حتى بعد التحديث الحيّ.

**What should happen**

الحفظ يحمل الأسطر التي كتبت فيها هي فقط؛ أو الباب يرفض سطراً تغيّر عدّه منذ قرأته (`countedAt` الذي رأته ≠ الحالي → 409 «عدّه غيرك بعدك — حدّث الورقة»).

**Steps to reproduce**

1. «المخزون» ← «الجرد» ← «ورقة جرد جديدة» لمخزن فيه «كريم اليدين» و«قميص». الأمينة أ تكتب «كريم اليدين» = 5 و«احفظ العدّ».
2. الأمينة أ تبقي الورقة مفتوحة (أو تفتحها على جهاز ثانٍ). الأمينة ب تفتح الورقة نفسها، تصحّح «كريم اليدين» = 7، «احفظ العدّ».
3. الأمينة أ (خانتها ما زالت 5) تكتب «قميص» = 12 وتضغط «احفظ العدّ» أو «سلّم الجرد».
4. الخادم: «كريم اليدين» = 5 باسم أ. الورقة تُسلَّم ويُعتمد فرق «كريم اليدين» على 5 لا 7.

**Proof**

test-proof — [`inventory/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx.md`](../proofs/inventory/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx.md) (الشاشة الحقيقية بهيكل اختبار المستودع نفسه `the-stock-counts-screen-stays-blind.test.tsx`؛ يفشل اليوم):
```
× «احفظ العدّ» carries only the line I typed — not the line my colleague re-counted after I opened the sheet
AssertionError: expected [ '/api/inventory/counts/k1', …(2) ] to deeply equal [ '/api/inventory/counts/k1', …(2) ]
    "lines": [
      {
+       "counted": 5,
+       "productId": "p1",
+     },
+     {
        "counted": 12,
        "productId": "p2",
      },
❯ …/saving-my-count-does-not-send-back-a-line-somebody-else-recounted.test.tsx:118:25
Tests  1 failed (1)
```
والحلقة الثانية code-proof: `stock-counts.ts:416-420` يكتب كل سطر وصل بلا شرط.

**Who is hurt**

stock (فرق جرد غلط يُعتمد ويُكتب على الرف والدفتر) · supervisor (يعتمد رقماً لم يعدّه أحد أخيراً) · keeper (كشف عهدتها يحمل فرقاً ليس فرقها).

**Confidence** — high — الشاشة مثبتة باختبار يفشل، والباب مقروء سطراً سطراً. يرفعها أكثر: تشغيل الحالة بمتصفّحين على قاعدة تجريبية.

**Backlog** — none found (RV2629 عن قراءة أرقام الدفتر من خارج الورقة فقط)

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-21](../02-fix-plan.md#f-21))

- القاعدة: كل ضغطة حفظ تكتب ما غيّرته صاحبتها فقط، ولا تكتب فوق عدٍّ أحدث ممّا رأت.
- الكود: `StockCountsScreen.tsx › SheetDialog`: احفظ نسخة «كما حُمّل» بجانب `typed`، و`answers()` يرسل السطر فقط إذا اختلف عنها (وكل التركيبات لذلك السطر). للتحصين من الجهتين: `answersSchema` يقبل `seenCountedAt` اختيارياً لكل سطر، و`recordAnswers` يرفض `LINE_RECOUNTED` (409) إذا كان `countedAt` على السطر أحدث منه.
- اختبارات تفشل قبل وتنجح بعد: الملف أعلاه؛ واختبار باب «سطر عدّه غيري بعد قراءتي يُرفض ولا يُكتب». اختبارا الشاشة الحاليان (`:206` و`:221`) يبقيان خضراوين لأن الخانات فيهما تبدأ فارغة.
- الخطر: منخفض (لا يمسّ الاعتماد ولا التجميد). migration: لا. فلوس/مخزون/بيانات زبائن: مخزون نعم (يحميه).

---

<a id="a-058"></a>
## A-058 — «جرد مخزون» (a store not distributed over warehouses): the screen shows «المتاح في النظام» and «الفرق الذي سيُسجَّل» from a list loaded when the page opened, and the door applies another difference to a newer figure

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Products, offers and stock |
| Class | caching |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-21](../02-fix-plan.md#f-21) |
| Found as | `inventory-04` |

*Title as the auditor wrote it:* «جرد مخزون» (متجر غير موزّع): الشاشة تعرض «المتاح في النظام» و«الفرق الذي سيُسجَّل» من قائمة حُمّلت عند فتح الصفحة، والباب يطبّق فرقاً آخر على رقم جديد بلا قفل وبلا أن يقول

**Where**

- `src/components/screens/InventoryBalancesScreen.tsx:219-221` — `useEffect(() => { loadData(); }, [])`: القائمة تُحمَّل مرة واحدة؛ فتح النافذة (`:351` `onClick={() => setAdjustModalOpen(true)}`) لا يعيد التحميل
- `:332-335` — `const systemQty = selected?.health.available ?? 0;` · `const difference = typeof counted === 'number' ? counted - systemQty : null;`
- `:764-776` — «الفرق الذي سيُسجَّل» يطبع هذا الفرق المحلي
- `:239-246` — الجسم: `{ action: 'recount', productId, countedQuantity, reason }` — لا يحمل الرقم الذي رآه العادّ
- `:248-253` — بعد النجاح: `setAdjustModalOpen(false)` و`loadData()`؛ `data.difference` و`data.message` من الجواب لا يُعرضان
- `src/app/api/inventory/route.ts:490-493` — `const onHand = await onHandTotal(db, …)` · `const reserved = await reservedElsewhere(db, …)` · `const available = onHand - reserved;` — خارج المعاملة وبلا `lockProductsStock`
- `:514` `const difference = input.countedQuantity - available;` ثم `:525-568` يكتب الفرق (`receiveStock` دفعة `ADJ-…` أو `drawDownStock`)

**What happens**

العادّ يكتب ما عدّه مقابل رقم قديم على الشاشة، والخادم يحسب الفرق على «المتاح» لحظة الضغط. كل تأكيد أو إلغاء أو تسليم بين تحميل الصفحة والضغط يغيّر الفرق المكتوب — حتى إشارته — والنافذة تُغلق بلا أن تقول ما الذي سُجّل. مثال: الشاشة «المتاح 40»، عدّ 39 فرأى «−1 … يُخصم من أقدم دفعة»؛ في الأثناء تأكّد طلبان (المتاح صار 38) → الخادم يكتب **+1**: دفعة `ADJ-` بقطعة غير موجودة بكلفة آخر دفعة، بدل خصم قطعة. وإن كان الفرق على الخادم صفراً يجيب «الجرد مطابق — لم يُسجَّل أي تعديل» ولا يراها أحد (النافذة تُغلق) وهو يظن أنه سجّل نقصاً بسببه المكتوب.

**What should happen**

الرقم الذي يُقارَن به العدّ هو الرقم الذي رآه العادّ: الجسم يحمل «المتاح» المعروض، والباب — تحت قفل مخزون المنتج وداخل المعاملة — يرفض بـ409 «تغيّر المتاح من 40 إلى 38 منذ فتحت الشاشة؛ أعد العدّ أو حدّث» إن اختلف، والنافذة تعرض الفرق الذي كتبه الخادم.

**Steps to reproduce**

1. متجر غير موزّع. منتج «كريم تجريبي»: على الرف 50، محجوز 10 → «متاح 40».
2. المستخدم (معه `inventory.adjust`) يفتح «أرصدة المخزون» ويترك الصفحة.
3. موظفة تؤكّد طلبين جديدين للمنتج نفسه (المحجوز 12، المتاح 38).
4. المستخدم يضغط «جرد مخزون»، يختار المنتج: النافذة تقول «المتاح في النظام 40 — على الرف 50 · محجوز 10». يكتب «الكمية المتاحة المعدودة» 39 والسبب «قطعة تالفة». الشاشة: «الفرق الذي سيُسجَّل −1 — ناقص عن النظام — يُخصم من أقدم دفعة». يضغط «سجّل الجرد».
5. `POST /api/inventory` يجيب `{ success: true, difference: 1 }`؛ النافذة تُغلق. في «سجل حركات المخزون»: `MANUAL_ADJUSTMENT +1` «جرد المتاح: عُدّ 39 والنظام 38 (الرف 50، محجوز 12) — قطعة تالفة» ودفعة `ADJ-…` جديدة. الرف صار 51 والقطعة التالفة ما زالت محسوبة.

**Proof**

code-proof — الأسطر أعلاه. الحسم: الشاشة `:335` `counted - systemQty` (رقم التحميل) مقابل الخادم `:493` و`:514` (رقم لحظة الطلب)، والجسم `:239-246` بلا الرقم المعروض، والجواب `:608-612` (`difference`) لا يقرؤه `handleAdjustStock` (`:248-253`).

**Who is hurt**

stock (فرق جرد بعكس الحقيقة، ودفعة قطع وهمية بكلفة) · owner (يقرأ على الشاشة −1 ويُكتب +1) · money (قيمة المخزون ومتوسط الكلفة).

**Confidence** — medium-high — السلسلة مقروءة كلها؛ لم أشغّلها في متصفح. يرفعها اختبار مكوّن (jsdom) أو تجربة يدوية بالخطوات.

**Backlog** — none found (RV1494 عن خلط حدّ الشركة والمتجر، RV1574 عن عدّ القطع المحجوزة التي ما زالت على الرف — قرار المالك 8/11؛ كلاهما غير هذا).

**Independent check of `inventory-04`** — CONFIRMED

- Evidence re-read: src/components/screens/InventoryBalancesScreen.tsx:332-335 — `const systemQty = selected?.health.available ?? 0;` … `const difference = typeof counted === 'number' ? counted - systemQty : null;` (list read once, :219-221 `useEffect(() => { loadData(); }, [])`; body :239-246 carries no shown figure; :250 `setAdjustModalOpen(false)` and the answer's `difference`/`message` are never read).
  src/app/api/inventory/route.ts:490-493, :514 — `const onHand = await onHandTotal(db, companyId, product.id);` … `const available = onHand - reserved;` … `const difference = input.countedQuantity - available;` — all before the `db.$transaction` that opens at :525; no stock lock.
- Corrections: every cited line holds. The `known:` line is wrong: this exact finding, with the same fix, is already in the backlog (RV1498).
- Backlog: RV1498 (BACKLOG_P2.md:1240, open) — «الرقم اللي بالنافذة لقطة… والباب بيستعمل الرقم الحيّ… النافذة 380 وعدّت 390… الباب بيكتب -5 وين المعاينة قالت +10… `onHandTotal` و`reservedElsewhere` قراءتين برا المعاملة… الحل: … إرسال `expectedAvailable` والرد 409». RV1494 (company/store mix) and RV1574 (reserved units still on the shelf) are what the finding says they are.
- On the severity: fits on the code (the sign can flip). The backlog rated it non-blocking because the live figures the door used are written in the movement's reason (:592) and the audit row (:604).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-21](../02-fix-plan.md#f-21))

- القاعدة: العدّ يُقارَن بالرقم الذي عُرض على العادّ، أو يُرفض.
- الكود: `InventoryBalancesScreen.tsx`: أعد تحميل `/api/inventory` عند فتح النافذة، وأرسل `shownAvailable: systemQty`، واعرض `data.difference`/`data.message` قبل الإغلاق. `api/inventory/route.ts` (فرع `recount` غير الموزّع): انقل قراءة `onHandTotal`/`reservedElsewhere` إلى داخل `db.$transaction` بعد `lockProductsStock(tx, companyId, [productId])`، وإن وصل `shownAvailable` وخالف `available` → 409 `COUNT_BASIS_MOVED` بالرقمين.
- اختبارات تفشل قبل وتنجح بعد: «عدٌّ كُتب مقابل 40 والمتاح صار 38 يُرفض ولا يكتب دفعة»؛ «القراءة والكتابة في معاملة واحدة تحت قفل المخزون» (اختبار مصدر كالموجود لباقي الأبواب).
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: مخزون وكلفة نعم.

---

<a id="a-059"></a>
## A-059 — «عروض المنتج»: the «تعديل» form holds a whole copy of the offer while the row's buttons stay live — «حفظ العرض» puts a paused offer back on sale and undoes «الافتراضي» and the order of the rows

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Products, offers and stock |
| Class | draft-loss |
| Proof | failing test |
| Closed by | [F-23](../02-fix-plan.md#f-23) |
| Found as | `inventory-05` |

*Title as the auditor wrote it:* «عروض المنتج»: نموذج «تعديل» يحمل نسخة كاملة من العرض، وأزرار الصف تبقى شغّالة وهو مفتوح — «حفظ العرض» يُرجع العرض الموقوف للبيع ويلغي «الافتراضي» والترتيب

**Where**

- `src/components/products/ProductOffers.tsx:537-543` — «تعديل»: `setDraft({ ...o, quantity: String(o.quantity), sellingPrice: String(o.sellingPrice) })` (نسخة من الصف كله: `status` · `isDefault` · `sortOrder` · `discount` · `deliveryIncluded` · `postOrderOffer` · `hidden`)
- `:510-527` و`:548-555` و`:435-450` — «اجعله الافتراضي» · «إيقاف/تفعيل» · «حذف» · «لأعلى/لأسفل»: `disabled={busy}` فقط، لا تُعطَّل والنموذج مفتوح، و`patch()` (`:212-222`) و`applyMove()` (`:303-320`) لا يلمسان `draft`
- `:183-196` — جسم الحفظ: `isDefault: draft.isDefault, sortOrder: draft.sortOrder, status: draft.status, discount: draft.discount, …` ثم `:198` `PATCH /api/offers/${draft.id}`
- `src/app/api/offers/[id]/route.ts:75-90` — الباب يكتب كل ما وصل: `data: { ...columns, … }` («the keys of `input` ARE the edit»)
- `src/app/api/offers/[id]/route.ts:126-131` — «حذف» عرضٍ عليه طلبات = `status: 'INACTIVE'` (إيقاف)

**What happens**

بعد فتح «تعديل» على عرض، أي ضغطة على أزرار الصفوف تُكتب على الخادم، ثم «حفظ العرض» يرسل القيم القديمة التي نُسخت لحظة فتح النموذج فوقها. النتيجة بصمت: عرض أُوقف للتوّ يرجع `ACTIVE` (وتُعاد بناء صفحات الهبوط به — `refreshLandingPages`)، عرض «حُذف» فتقاعد يرجع للبيع، نجمة «الافتراضي» التي أُعطيت له تُنزع (`isDefault: false`) فيبقى المنتج بلا عرض افتراضي، وترتيبه يرجع.

**What should happen**

نموذج التعديل يرسل فقط الحقول التي يعرضها وغيّرها صاحبها (الاسم، العدد، السعر، قبل الخصم، النهاية، المربّعات الأربعة)؛ `status` و`sortOrder` ليسا من النموذج فلا يُرسلان. أو: أزرار الصفوف تُعطَّل والنموذج مفتوح.

**Steps to reproduce**

1. «المنتجات» ← منتج ← بطاقة «عروض المنتج». العرض «ثلاث قطع» نشط.
2. اضغط القلم «تعديل» على «ثلاث قطع» (النموذج يفتح تحت القائمة).
3. والنموذج مفتوح، اضغط العين «إيقاف» على الصف نفسه (لأن سعره غلط والصفحة شغّالة) → الخادم: `status: INACTIVE`، والصف يبهت.
4. صحّح الاسم في النموذج واضغط «حفظ العرض» → `PATCH /api/offers/{id}` بجسم فيه `"status":"ACTIVE"` → «تم الحفظ»؛ العرض رجع للبيع بسعره الغلط إن لم يُغيَّر السعر، وصفحات الهبوط أُعيد بناؤها.
5. بديل: في الخطوة 3 اضغط «حذف» وأكّد (العرض عليه طلبات → «تم إيقافه بدل حذفه») ثم «حفظ العرض» → يرجع `ACTIVE`.

**Proof**

test-proof — [`inventory/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx.md`](../proofs/inventory/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx.md) (البطاقة الحقيقية بهيكل اختبار المستودع `the-offers-card-keeps-its-figures-and-wire.test.tsx`، وبابٌ وهمي يكتب ما يصله كما يفعل `PATCH /api/offers/[id]`؛ يفشل اليوم):
```
× an offer I stopped stays stopped when I then save its open edit
AssertionError: expected 'ACTIVE' to be 'INACTIVE' // Object.is equality
Expected: "INACTIVE"
Received: "ACTIVE"
❯ …/an-offer-i-stopped-stays-stopped-when-i-save-its-open-edit.test.tsx:104:22
Tests  1 failed (1)
```
والسلسلة code-proof: `ProductOffers.tsx:538-542` (النسخة) + `:183-196` (الإرسال) + `:523`/`:551` (الأزرار غير معطّلة بـ`draft`) + `offers/[id]/route.ts:81-90` (الكتابة كما وصل). لا يوجد في الملف أي `setDraft(null)` داخل `patch`/`remove`/`applyMove`.

**Who is hurt**

money (عرض موقوف يرجع للبيع بسعره) · owner (يظن أنه أوقفه) · customer (يطلب على عرض ملغى).

**Confidence** — high — مثبتة باختبار مكوّن يفشل؛ لم تُشغَّل في متصفح حقيقي. ملاحظة للإصلاح: اختبار المستودع `the-offers-card-keeps-its-figures-and-wire.test.tsx:193` («an edit saved as it opened sends the stored row back, figure for figure») يثبّت شكل الجسم الحالي عند حفظٍ بلا أي ضغطة بينهما؛ تعطيل أزرار الصفوف والنموذج مفتوح يحلّ العطل دون لمسه، وتقليص الجسم يستلزم تحديثه.

**Backlog** — none found (RV219 عن `endsAt` فقط؛ RV253 عن علامة «بعد الطلب»).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-23](../02-fix-plan.md#f-23))

- القاعدة: النموذج لا يكتب إلا ما يعرضه؛ حالة العرض وترتيبه لهما أزرارهما.
- الكود: `ProductOffers.tsx › save()`: للعرض القائم (`draft.id`) أرسل فقط الحقول التي اختلفت عن الصف الحالي في `offers` (أو احذف `status`/`sortOrder` من الجسم، و`isDefault` إلا إذا تغيّر المربّع)؛ وعطّل أزرار الصفوف (`disabled={busy || !!draft}`) أو أغلق النموذج بسؤال عند ضغطها. أضف `endsAt` للجسم مع الإصلاح نفسه (RV219).
- اختبارات تفشل قبل وتنجح بعد: اختبار مكوّن «إيقاف العرض والنموذج مفتوح ثم الحفظ لا يرسل `status`»؛ اختبار باب موجود يثبت أن ما لم يُرسل لا يُكتب (`offers/[id]/route.test.ts:109`).
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: أسعار نعم (يحميها؛ لا يغيّر حساباً).

---

<a id="a-060"></a>
## A-060 — The «ينتهي العرض» box is never sent: the seller sets an end date and the offer keeps selling after it

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Products, offers and stock |
| Class | draft-loss |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-23](../02-fix-plan.md#f-23) |
| Found as | `inventory-06` |

*Title as the auditor wrote it:* خانة «ينتهي العرض» لا تُرسَل أبداً: البائع يضع تاريخ نهاية والعرض يبقى يبيع بعده

**Where**

`src/components/products/ProductOffers.tsx:618-626` (الخانة تكتب `draft.endsAt`) · `:183-196` (جسم الحفظ بلا `endsAt`) · `src/app/api/offers/[id]/route.ts:88` (`...('endsAt' in input ? { endsAt: endsAt ?? null } : {})` — الباب جاهز ولا يصله شيء) · `src/lib/offers.ts:491` (البيع يقف عند `endsAt` فقط)

**What happens**

«ينتهي العرض» تُملأ، «حفظ العرض» يقول «تم الحفظ»، والعمود `endsAt` يبقى NULL: العرض لا ينتهي والعدّاد لا يظهر. والنص تحت الخانة يقول «حين تضعه، يتوقّف العرض عن البيع في تلك اللحظة».

**What should happen**

القيمة المكتوبة تُرسل وتُحفظ (ومسحها يرسل `null`).

**Steps to reproduce**

1. بطاقة «عروض المنتج» ← «عرض جديد» أو «تعديل». 2. املأ «ينتهي العرض» بتاريخ الغد واحفظ. 3. أعد فتح «تعديل»: الخانة فارغة؛ `GET /api/offers?productId=…` يرجّع `endsAt: null`.

**Proof**

code-proof — `grep -n endsAt ProductOffers.tsx` يعطي ثلاثة أسطر فقط: النوع (`:50`) والخانة (`:622`, `:624`)؛ لا ذكر له في جسم `save()` (`:183-196`).

**Who is hurt**

money (عرض محدود المدة يبقى يبيع بسعره) · owner.

**Confidence** — high.

**Backlog** — RV219 (BACKLOG_P2.md:372) — ما زال مفتوحاً في الكود اليوم.

**Independent check of `inventory-06`** — CONFIRMED

- Evidence re-read: src/components/products/ProductOffers.tsx:183-196 — the save body is `productId, name, quantity, sellingPrice, compareAtPrice, discount, deliveryIncluded, postOrderOffer, hidden, isDefault, sortOrder, status`; `endsAt` occurs in the file only at :50, :622, :624.
  src/app/api/offers/[id]/route.ts:88 — `...('endsAt' in input ? { endsAt: endsAt ?? null } : {}),` and src/app/api/offers/route.ts:116 `endsAt: input.endsAt ?? null,`; sale cutoff src/lib/offers.ts:491 `OR: [{ endsAt: null }, { endsAt: { gt: now } }],`.
- Corrections: the promise sentence is at ProductOffers.tsx:644-645. One other screen writes the column, but only to clear it: src/components/landing-editor/AfterOrderPanel.tsx:332 sends `{ endsAt: null }` — no screen can set a date.
- Backlog: RV219 (BACKLOG_P2.md:372, open, marked ⚠️) — the same defect with the same lines; reference right.
- On the severity: fits. No countdown is drawn either (it reads the same empty column), so nothing false is shown to the shopper; the damage is the offer selling past the seller's intended end.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-23](../02-fix-plan.md#f-23))

أضف `endsAt: draft.endsAt` لجسم `save()` (مع قاعدة «أرسل ما تغيّر فقط» من البند السابق)؛ اختبار مكوّن يفشل قبل وينجح بعد. الخطر منخفض؛ migration لا؛ أسعار/عروض نعم.

---

<a id="a-061"></a>
## A-061 — «حركات المخزون» shows the newest 100 movements only with no way to the older ones, and the product page's link «سجل حركات هذا المخزون» opens the whole ledger unfiltered

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Products, offers and stock |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-48](../02-fix-plan.md#f-48) |
| Found as | `inventory-08` |

*Title as the auditor wrote it:* «حركات المخزون» تعرض أحدث 100 حركة فقط ولا طريق للأقدم، ورابط «سجل حركات هذا المخزون» في صفحة المنتج يفتح الدفتر كله بلا فلتر

**Where**

- `src/components/screens/InventoryMovementsScreen.tsx:70-80` — الطلب يحمل `q` و`type` و`warehouse` فقط (لا `before` ولا `product` ولا `limit`)
- `:211-214` — عند `hasMore`: «تُعرض أحدث الحركات — ضيّق البحث لرؤية أقدم منها.» (لا زر «أقدم»)
- `:207` — الحالة الفارغة: «…فوسّع الفترة أو راجع الفلاتر.» ولا يوجد في الشاشة أي اختيار فترة
- `src/app/api/inventory/movements/route.ts:34` (`product`) · `:37-38` (`limit` 100، أقصى 300 · `before`) · `:53` (`createdAt: { lt: new Date(before) }`) · `:117` (`hasMore`) — الباب يدعم الصفحات والمنتج ولا أحد يطلبهما
- `src/components/products/ProductStock.tsx:168-173` — `<Link href="/inventory/movements">… سجل حركات هذا المخزون</Link>` (بلا `?product=`)

**What happens**

متجر يكتب أكثر من 100 حركة (يوم أو يومان من التسليم والمرتجعات) لا يستطيع أحد فيه رؤية ما قبلها إلا بتخمين كلمة بحث تضيّق النتيجة إلى أقل من 100؛ منتج نشط (>100 حركة باسمه) لا يُرى أول تاريخه إطلاقاً. ورابط صفحة المنتج يعد بحركات «هذا المخزون» ويفتح حركات المتجر كله.

**What should happen**

زر «حركات أقدم» يرسل `before=<createdAt آخر سطر>`؛ الرابط يحمل `?product=<id>` والشاشة تقرؤه وتعرض شريحة باسم المنتج؛ وجملة «وسّع الفترة» تُحذف أو يُضاف اختيار فترة.

**Steps to reproduce**

1. «المخزون» ← «حركات المخزون» في متجر فيه أكثر من 100 حركة: يظهر 100 سطر وتحتها «تُعرض أحدث الحركات — ضيّق البحث لرؤية أقدم منها.».
2. اكتب اسم منتج له 300 حركة: ما زال 100 سطر والجملة نفسها؛ لا طريق لحركة الشهر الماضي.
3. «المنتجات» ← منتج ← «سجل حركات هذا المخزون»: تفتح `/inventory/movements` بكل منتجات المتجر.

**Proof**

code-proof — الأسطر أعلاه (`grep -n "before\|limit\|product" InventoryMovementsScreen.tsx` لا يعطي أي إرسال لها).

**Who is hurt**

owner/supervisor (تتبّع فرق جرد أو قطعة ناقصة يتوقف عند آخر 100 حركة) · keeper.

**Confidence** — high (قراءة مباشرة).

**Backlog** — none found (RV2300 عن إعادة السؤال مع كل ضغطة مفتاح في الشاشة نفسها)

**Independent check of `inventory-08`** — CONFIRMED

- Evidence re-read: src/components/screens/InventoryMovementsScreen.tsx:73-77 — `if (term.trim()) q.set('q', term.trim()); if (type !== 'all') q.set('type', type); if (warehouse !== 'all') q.set('warehouse', warehouse);` … `apiJson(`/api/inventory/movements?${q}`)`; :211-213 «تُعرض أحدث الحركات — ضيّق البحث لرؤية أقدم منها.»
  src/app/api/inventory/movements/route.ts:34, :37-38 — `const productId = q.get('product')?.trim();` · `const limit = readLimit(q, 100, 300); const before = q.get('before');` — supported, never asked.
  src/components/products/ProductStock.tsx:168-169 — `<Link href="/inventory/movements"`.
- Corrections: the «…فوسّع الفترة أو راجع الفلاتر» sentence (:207) is the `empty` prop of `Rows` and is never drawn: the empty list is caught earlier (:156-160, «وسّع البحث أو امسحه»). Drop that sub-point or call it dead text.
- Backlog: not in the backlog (searched «حركات»، `InventoryMovementsScreen`، `ProductStock`). RV2300 (BACKLOG_P2.md:2041) is the search re-asking on every keystroke, as stated.
- On the severity: fits.

**Lead's note** — The independent check asked to drop one sub-point of the Arabic text below («…فوسّع الفترة» is a sentence no screen draws); the two facts in the title stand.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-48](../02-fix-plan.md#f-48))

- القاعدة: الدفتر يُقرأ حتى أوله.
- الكود: `InventoryMovementsScreen.tsx`: حالة `before` + زر «حركات أقدم» يلحق الصفحة التالية بالقائمة؛ قراءة `?product=` من `useSearchParams` وإرساله؛ `ProductStock.tsx:169` → `/inventory/movements?product=${productId}`. الباب: اجعل المؤشر `(createdAt, id)` بدل `createdAt` وحده حتى لا تضيع حركتان بالطابع الزمني نفسه على حدّ الصفحة (حركات المعاملة الواحدة تُكتب بفارق ميلي ثوانٍ).
- اختبارات تفشل قبل وتنجح بعد: «الضغط على حركات أقدم يرسل before»، «الرابط من صفحة المنتج يفتح حركاته فقط».
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: لا.

---

<a id="a-062"></a>
## A-062 — `GET /api/production` sends the cost of every batch to a holder of `production.view` who does not hold `costs.view`

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Products, offers and stock |
| Class | permission |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-12](../02-fix-plan.md#f-12) |
| Found as | `inventory-09` |

*Title as the auditor wrote it:* `GET /api/production` يرسل كلفة كل دفعة لمن يحمل `production.view` دون `costs.view`

**Where**

- `src/app/api/production/route.ts:20-21` — `requireContext()` ثم `requirePermission('production.view')` فقط؛ لا `maySeeCost` في الملف
- `:23-39` — الدفعات تُرسل بكل أعمدتها (`totalCost` · `costPerUnit` · `rawMaterialCost` · `manufacturingCost` · `packagingCost` · `otherCost`) ومعها `costLines: { label, amount }`
- للمقارنة: كل باب آخر يعرض كلفة يسأل `maySeeCost(user)` (`src/lib/cost-visibility.ts`) — `api/inventory/route.ts:32`، `api/products/route.ts`، `products/[id]/stock`، `grades`، `stats`، `exits/month`، `counts/statement`، `transfers`

**What happens**

مستخدم بدور مخصّص فيه «عرض التصنيع» وليس فيه «عرض التكاليف» يفتح `/manufacturing` (أو يطلب `GET /api/production`) فيقرأ كلفة كل دفعة وبنودها — وهي الأرقام نفسها التي تُحجب عنه في «أرصدة المخزون» و«المنتجات».

**What should happen**

الباب يحجب أعمدة الكلفة وبنودها عمّن لا يحمل `costs.view` (`withoutCost`)، والشاشة ترسم «—» بدل الكلفة والدرجة.

**Steps to reproduce**

1. «الأدوار والصلاحيات»: مستخدم تجريبي بدور مخصّص: `production.view` نعم، `costs.view` لا.
2. بحسابه: `GET /api/production` → كل عنصر فيه `costPerUnit` و`totalCost` و`costLines`.
3. بحسابه: `GET /api/inventory` → لا حقل كلفة (محجوب).

**Proof**

code-proof — `grep -n "maySeeCost\|costs.view" src/app/api/production/route.ts` لا يعطي شيئاً؛ والاستعلام `:23-39` بلا `select` يحجب.

**Who is hurt**

owner (هامش الربح يُقرأ ممّن قرّر ألا يراه).

**Confidence** — high على الباب. ملاحظة: الأدوار الجاهزة اليوم تعطي المفتاحين معاً (نص RV375: «كل حامل `production.view` عنده `costs.view`»)، فالثغرة تظهر مع دور مخصّص.

**Backlog** — RV375 (مؤجَّل بسبب «إعادة تصميم شاشة»)

**Independent check of `inventory-09`** — CONFIRMED

- Evidence re-read: src/app/api/production/route.ts:20-21, :23-25 — `const { user, companyId, storeId, country } = await requireContext(); await requirePermission('production.view');` then `db.productionBatch.findMany({ where: inStore(companyId, storeId), include: { product…, costLines: { … select: { label: true, amount: true } } } …` — no `select` on the batch; `maySeeCost` / `withoutCost` / `costs.view` appear nowhere in the file.
  src/lib/permissions-core.ts:284, :337-339 — `if (usedFallback) { … for (const { key, from, byRole } of VISIBILITY_KEYS_FROM) {` — `costs.view` is derived from `production.view` only for a person with no stored role, so a stored role can hold one without the other.
- Corrections: column names are `totalProductionCost` and `otherCosts` (not `totalCost` / `otherCost`) — src/lib/cost-visibility.ts:32-39. A second way in besides a custom role: a per-user «منع» on `costs.view` (permissions-core.ts:274-277).
- Backlog: RV375 (BACKLOG_P2.md:528, open) — «`GET /api/production` كل من يحمل `production.view` يقرأها… إخفاؤها يحتاج إعادة تصميم. اليوم مكافئ لما قبل (كل حامل `production.view` عنده `costs.view`)»; reference right.
- On the severity: «متوسط» is the ceiling: it shows only for a custom role or a per-user deny; the backlog says the stock roles carry both keys.

**Lead's note** — The columns are `totalProductionCost` and `otherCosts`. It shows only for a custom role or a per-user deny (the seeded roles that hold `production.view` also hold `costs.view`), so متوسط is the ceiling.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-12](../02-fix-plan.md#f-12))

- القاعدة: مفتاح الكلفة واحد لكل الأبواب.
- الكود: `production/route.ts GET`: `const showCost = maySeeCost(user)`؛ عند `false` احذف أعمدة الكلفة و`costLines` من كل دفعة (ومن صفوفها المطويّة في `foldSplitRows`) وأرسل `seesCost: false`؛ `ManufacturingScreen.tsx`: أعمدة «الكلفة الكلية/كلفة الوحدة/درجة الكلفة» وزر «عدّل الكلفة» تُرسم فقط مع `seesCost`. (`PATCH /api/production/[id]` و`POST` يكتبان كلفة: يبقيان على `production.manage`، ويُسأل أحمد هل يلزمهما `costs.view` أيضاً.)
- اختبارات تفشل قبل وتنجح بعد: «حامل production.view بلا costs.view لا يصله أي حقل كلفة من `GET /api/production`» (على نمط `a-cost-nobody-may-see-is-not-drawn-as-a-zero.test.tsx`).
- الخطر: منخفض-متوسط (الشاشة تقيّم الدفعة بكلفتها — تحتاج حالة «بلا كلفة ظاهرة»). migration: لا. فلوس/مخزون/بيانات زبائن: يحجب أرقام كلفة، لا يغيّرها.

---

<a id="a-063"></a>
## A-063 — «أرصدة المخزون», «المنتجات» and «التصنيع» read every batch ever written for the store on every load, with no pages — and a return writes a new batch per line

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Products, offers and stock |
| Class | performance |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-48](../02-fix-plan.md#f-48) |
| Found as | `inventory-10` |

*Title as the auditor wrote it:* «أرصدة المخزون» و«المنتجات» و«التصنيع» تقرأ كل دفعة كُتبت في تاريخ المتجر مع كل تحميل، بلا صفحات — والمرتجع يكتب دفعة جديدة لكل سطر

**Where**

- `src/app/api/inventory/route.ts:37-66` — `db.product.findMany({ where: inStore(companyId, storeId), include: { batches: { orderBy: …, select: {…} } } })` — بلا `take`، وبلا شرط على `quantityRemaining`
- `src/app/api/products/route.ts:57-72` — القائمة: `include: { …, images: {…}, batches: { select: {…} } }`؛ `take` موجود فقط إذا أُرسل `?limit` (الشاشة `ProductsScreen` لا ترسله)
- `src/app/api/production/route.ts:23-39` — «التصنيع»: `db.productionBatch.findMany({ where: inStore(companyId, storeId), include: { product, costLines }, orderBy: { productionDate: 'desc' } })` — كل دفعات المتجر (تشغيلات، استلام، مرتجعات، تسويات) بلا `take`
- من يطلب القائمة الثقيلة: `ProductsScreen.tsx:236` · `ManufacturingScreen.tsx:279` · `src/hooks/useProducts.ts:95` (منتقي المنتج في نوافذ الجرد والنقل والإخراج والتشغيلة) — كلها `fetch('/api/products')` بلا `limit`
- `src/lib/stock-consumption.ts:672` — كل سطر مرتجع يكتب دفعة `RET-${order.orderNumber}-${line.productId.slice(0, 6)}`؛ و`src/app/api/inventory/route.ts:554` كل تسوية زيادة تكتب `ADJ-…`
- `src/components/screens/InventoryBalancesScreen.tsx:219-221` و`ProductsScreen` — يحمّلان القائمة كلها مرة ويرسمانها (الجوّال فقط يقسّم الرسم: `PHONE_PAGE = 20`)

**What happens**

حجم ما تقرؤه الشاشتان من القاعدة يكبر مع عدد الطلبات المرتجعة لا مع عدد المنتجات: متجر COD بـ100 طلب يومياً و25% مرتجع يكتب ~9,000 دفعة `RET-` في السنة، وكلها (الفارغة أيضاً) تُحمَّل وتُجمع في الذاكرة مع كل فتح لـ«أرصدة المخزون» ولقائمة «المنتجات» (وهذه تجلب معها كل صور كل منتج) ولشاشة «التصنيع»، ومع كل نافذة فيها منتقي منتج.

**What should happen**

الأرقام تُجمع في القاعدة (`groupBy` على `productId`: Σ المنتَج/المباع/المتبقّي، وآخر كلفة) أو تُقرأ الدفعات التي فيها رصيد فقط؛ والقائمتان بصفحات.

**Steps to reproduce**

1. قاعدة تجريبية: منتج واحد و10,000 دفعة `RET-` فارغة (كما يتركها عام من المرتجعات).
2. افتح `/inventory/balances`: `GET /api/inventory` يقرأ الـ10,000 صف ويمرّ عليها عدّة مرات (`reduce` × 4، `countRuns`، `placesOf`).
3. افتح `/products`: `GET /api/products` يقرأها ثانية مع الصور.

**Proof**

code-proof — الأسطر أعلاه؛ لا `take` ولا `where` على الدفعات في الاستعلامين. الفهارس موجودة (`@@index([companyId, productId])` على `production_batches`) فالكلفة في حجم القراءة لا في غياب الفهرس.

**Who is hurt**

owner/keeper (شاشتا المخزون تبطآن مع الزمن) · الخادم (ذاكرة لكل طلب).

**Confidence** — medium — القراءة مؤكدة؛ الأثر الفعلي يتوقف على عدد الدفعات في قاعدة الإنتاج (لم أقرأها). يرفعها: `SELECT count(*) FROM production_batches GROUP BY "productId" ORDER BY 1 DESC LIMIT 5`.

**Backlog** — none found

**Independent check of `inventory-10`** — CONFIRMED

- Evidence re-read: src/app/api/inventory/route.ts:37-40 — `db.product.findMany({ where: inStore(companyId, storeId), include: { batches: {` (no `take`, no filter on `quantityRemaining`).
  src/app/api/products/route.ts:47, :57-59 — `const take = limitRaw ? … : undefined;` · `db.product.findMany({ where, take, include: { … images…, batches: {…` ; src/app/api/production/route.ts:23-24 `db.productionBatch.findMany({ where: inStore(companyId, storeId),` (no `take`).
  src/lib/stock-consumption.ts:672 — ``const plain = `RET-${order.orderNumber}-${line.productId.slice(0, 6)}`;`` followed by `tx.productionBatch.create` inside `for (const line of returnLines)`.
- Corrections: none; the three callers with no `limit` are where cited (ProductsScreen.tsx:236, ManufacturingScreen.tsx:279, hooks/useProducts.ts:95).
- Backlog: not in the backlog (searched `RET-`، «الدفعات»، `api/inventory`، `ProductsScreen`). Nearest rows are different: RV369 (product page totals over the last 20 batches), RV2314 (grades read 90 days of lines).
- On the severity: fits as a growth risk; nothing was measured and the finding says so.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-48](../02-fix-plan.md#f-48))

- القاعدة: شاشة الرصيد تكلّف بقدر عدد المنتجات.
- الكود: `api/inventory/route.ts GET`: استبدال `include: { batches }` بـ`productionBatch.groupBy({ by: ['productId'], _sum: {…} })` + قراءة الدفعات الحيّة فقط (`quantityRemaining > 0`) لما يحتاج تفصيلاً (الأماكن، الدفعة القادمة، الدفعات بلا كلفة)؛ «آخر كلفة» باستعلام مرتّب `take: 1` لكل منتج أو `DISTINCT ON`. `api/products/route.ts`: الشيء نفسه، و`take` افتراضي مع بحث على الخادم. انتبه: `countRuns` و`firstStocked` يقرآن الدفعات الفارغة اليوم — يُحسبان بـ`min(productionDate)`/`count(distinct run)` في القاعدة.
- اختبارات تفشل قبل وتنجح بعد: اختبار يعدّ الصفوف المقروءة لمنتج بـN دفعة فارغة (يجب ألا يكبر مع N)؛ واختبارات الأرقام الحالية (`the-list-and-the-page-say-the-fixed-cost.test.ts` وغيرها) تبقى خضراء.
- الخطر: متوسط (أرقام المخزون والكلفة المعروضة تمرّ من هنا — المطلوب تطابق رقم برقم). migration: لا. فلوس/مخزون/بيانات زبائن: يعرض أرقام مخزون وكلفة ولا يكتبها.

---

<a id="a-064"></a>
## A-064 — A store not distributed over warehouses: a delivery reads a size's count and writes it back as an absolute number with no lock — a return or a «المقاسات والألوان» save that lands between the two statements is lost

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Products, offers and stock |
| Class | race |
| Proof | code read (independently re-read: partly) |
| Closed by | [F-21](../02-fix-plan.md#f-21) |
| Found as | `inventory-11` |

*Title as the auditor wrote it:* متجر غير موزّع: تسليمان متزامنان لنفس المقاس ينقصان عدده مرة واحدة (قراءة ثم كتابة رقم مطلق بلا قفل)

**Where**

- `src/lib/product-variants.ts:490-494` — `const row = await tx.productVariant.findFirst({ where: { id: x.variantId! }, select: { onHand: true } });` ثم `tx.productVariant.update({ …, data: { onHand: Math.max(0, row.onHand - x.quantity - x.freeQuantity) } })` (رقم مطلق محسوب من قراءة سابقة، لا `decrement`)
- `src/lib/stock-consumption.ts` — `consumeOrderStock` لا يأخذ `lockProductsStock` (`grep -n lockProductsStock src/lib/stock-consumption.ts` فارغ)؛ دفعات المنتج محميّة بكتابة مشروطة وإعادة محاولة (`drawDownStock`)، وعدد التركيبة لا
- للمقارنة: مسار المتجر الموزّع يقفل (`variant-stock.ts › lockVariants … FOR UPDATE`)، والمرتجع يستعمل `increment` (`product-variants.ts:544`)

**What happens**

طلبان فيهما «M» يُسجَّل تسليمهما في اللحظة نفسها (مستخدمان، أو مستخدم وإقفال كشف) في معاملتين: كلتاهما تقرأ `onHand = 10`، الأولى تكتب 9، والثانية (بعد انتظار قفل الصف) تكتب 9 أيضاً. عدد «M» يبقى أعلى بقطعة ممّا على الرف، ولا سطر دفتر للتركيبات في المتجر غير الموزّع يكشف ذلك.

**What should happen**

الإنقاص ذرّي: `updateMany({ where: { id, onHand: { gte: q } }, data: { onHand: { decrement: q } } })` مع أرضية صفر، أو `SELECT … FOR UPDATE` قبل القراءة كما في المسار الموزّع.

**Steps to reproduce**

1. متجر غير موزّع، «قميص» M = 10. طلبان مشحونان في كل منهما 1 × M.
2. أرسل في اللحظة نفسها `PATCH /api/orders/{a}/shipping` و`PATCH /api/orders/{b}/shipping` بحالة «تم التسليم».
3. عند التداخل: `ProductVariant.onHand` = 9 لا 8، بينما دفعات المنتج نقصت 2.

**Proof**

code-proof — السطران المقتبسان؛ مستوى العزل الافتراضي في Postgres (READ COMMITTED) لا يعيد تقييم رقم حُسب في التطبيق.

**Who is hurt**

stock (عدد مقاس أعلى من الحقيقي → تأكيد يعد بقطعة غير موجودة؛ يُصحَّح بالعدّ اليدوي).

**Confidence** — medium — السباق مؤكد بالقراءة؛ لم أشغّله على قاعدة (ممنوع هنا)، ونافذته ميلي ثوانٍ.

**Backlog** — none found (RV2597 عن القفل المتبادل في حفظ الخيارات، لا عن هذا)

**Independent check of `inventory-11`** — PARTLY

- Evidence re-read: the quoted lines exist — src/lib/product-variants.ts:491-493 `const row = await tx.productVariant.findFirst({ where: { id: x.variantId! }, select: { onHand: true } });` … `data: { onHand: Math.max(0, row.onHand - x.quantity - x.freeQuantity) }`.
  But the same transaction writes the product's batch row first: src/lib/stock-consumption.ts:253 `const result = await drawDownStock(tx, {` → src/lib/receiving.ts:259-262 `await tx.productionBatch.update({ where: { id: batch.id, quantityRemaining: batch.quantityRemaining }, data: {…} })`, and only then stock-consumption.ts:332 `await drawDownVariants(tx, input.orderId);` (one `db.$transaction`, src/app/api/orders/[id]/shipping/route.ts:544).
  Two deliveries of one size are of one product and take the same oldest batch row (receiving.ts:209 `orderBy: [{ productionDate: 'asc' }, { createdAt: 'asc' }]`): the second waits on that row lock until the first commits, then reads the size's count fresh.
- Corrections: the steps as written do not follow — with stock on the shelf («دفعات المنتج نقصت 2») the two transactions are serialized and M ends at 8, not 9. What is left of it: (a) two deliveries when the store's batches of that product hold nothing (no batch row is written; `allowNegative: true`) while the size's count is above zero; (b) the same absolute write against a writer that shares no batch row with it — a counted return (product-variants.ts:544 `onHand: { increment: back }`, which creates a new `RET-` batch) or the variants save — whose change, committed between :491 and :493, is overwritten. «`consumeOrderStock` takes no `lockProductsStock`» is true (grep empty). Retitle away from «تسليمان متزامنان».
- Backlog: not in the backlog. RV2597 (BACKLOG_P2.md:2498) is the deadlock between the variants save and delivery/transfer, as stated.
- On the severity: overstated for the stated scenario even at «منخفض»: it needs an empty shelf, or a return/variants save landing between two consecutive statements.

**Lead's note** — Narrowed by the independent check. The steps in the Arabic text below (two deliveries at once with stock on the shelf) do NOT follow: the two transactions are serialised by the batch row lock and the count ends right. What is left needs an empty shelf with a count above zero, or a return / a variants save landing between the read and the write. Kept منخفض.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-21](../02-fix-plan.md#f-21))

- القاعدة: كل إنقاص لعدد يُكتب كفرق تحت قفل، لا كرقم.
- الكود: `drawDownVariants` (المسار غير الموزّع): `await tx.$queryRaw\`SELECT id FROM "product_variants" WHERE id IN (…) ORDER BY id FOR UPDATE\`` ثم القراءة والكتابة، أو `updateMany` مشروط + `decrement`. الترتيب بالـid يتفادى القفل المتبادل (RV2597).
- اختبارات تفشل قبل وتنجح بعد: اختبار على قاعدة حقيقية بمعاملتين متداخلتين (لا يُثبت بالـmock)؛ واختبار وحدة أن الكتابة `decrement` لا رقم مطلق.
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: مخزون نعم.

---

<a id="a-065"></a>
## A-065 — The product image gallery on a phone: «تعيين كرئيسية / تحريك / حذف» are invisible over the thumbnail yet take the touch, and no result of any of them is checked

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Products, offers and stock |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `inventory-12` |

*Title as the auditor wrote it:* معرض صور المنتج على الجوّال: أزرار «تعيين كرئيسية/تحريك/حذف» غير مرئية فوق المصغّرة وتستقبل اللمس، ولا تُفحص نتيجة أي منها

**Where**

- `src/components/screens/ProductDetailScreen.tsx:302` — `<div className="absolute inset-0 … opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center …">` فوق زر تكبير المصغّرة (`:292-300`)، بلا `pointer-events-none` وبلا بديل للّمس
- `:305` — `<IconButton … label="تعيين كرئيسية" onClick={() => { void setPrimary(img.id); }}>` (ينفَّذ فوراً بلا سؤال)؛ `:308-317` «تحريك يسار/يمين»؛ `:318` «حذف» (يسأل)
- `:113-139` — `setPrimary` · `deleteImage` · `moveImage`: `await fetch(…)` ثم `loadProduct()` بلا فحص `res.ok` وبلا رسالة عند الرفض (التعليق `:303-304`: «the promise it returns is dropped as it always was»)

**What happens**

على شاشة لمس لا يوجد «hover»: الطبقة شفافة (`opacity-0`) لكنها فوق المصغّرة وتلتقط اللمسة. من يلمس مصغّرة ليكبّرها يضغط في الواقع زراً لا يراه — «تعيين كرئيسية» يغيّر الصورة الرئيسية للمنتج (التي تظهر في صفحات الهبوط والمتجر) فوراً، أو «تحريك» يبدّل الترتيب. وإذا رفض الخادم (صلاحية، انقطاع) لا يظهر شيء.

**What should happen**

على اللمس الأزرار ظاهرة دائماً تحت/بجانب المصغّرة (أو الطبقة `pointer-events-none` حتى تظهر)، وكل ضغطة تقول نجحت أم لا.

**Steps to reproduce**

1. من جوّال: «المنتجات» ← منتج له ثلاث صور ← بطاقة «معرض صور المنتج».
2. المس وسط المصغّرة الثانية لتكبيرها.
3. بدل التكبير: `PATCH /api/products/{id}/images` `{action:'setPrimary'}` أو `{action:'reorder'}` — والصورة الرئيسية/الترتيب تغيّر.

**Proof**

code-proof — الأسطر أعلاه؛ عنصر `opacity: 0` يبقى هدفاً للّمس ما لم يُمنع بـ`pointer-events`.

**Who is hurt**

owner (صورة المنتج الرئيسية تتغيّر دون قصد) · customer (يرى صورة أخرى في صفحة البيع).

**Confidence** — medium — قراءة الأصناف مؤكدة؛ لم تُجرَّب على جهاز لمس (المتصفحات تحاكي hover عند أول لمسة، وهذا لا يمنع وصول اللمسة للزر).

**Backlog** — none found

**Independent check of `inventory-12`** — CONFIRMED

- Evidence re-read: src/components/screens/ProductDetailScreen.tsx:302 — `<div className="absolute inset-0 bg-[var(--sys-sidebar)]/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center …">` — a later sibling of the zoom button (:289-300), no `pointer-events-none`; :305 `onClick={() => { void setPrimary(img.id); }}`.
  Same file :113-119 — `await fetch(`/api/products/${productId}/images`, { method: 'PATCH', … action: 'setPrimary' … }); loadProduct();` — no `res.ok` in `setPrimary`, `deleteImage` (:122-126) or `moveImage` (:128-139).
- Corrections: the `known:` line is wrong for the first half — the invisible overlay that takes the touch is already RV74. Not tried on a touch device (the finding says so).
- Backlog: RV74 (BACKLOG_P2.md:218, open) — «أزرار مصغّرات صور المنتج (رئيسية · تحريك · حذف) بتظهر بالتحويم فقط… وطبقتها الشفّافة بتلتقط لمسة بوسط المصغّرة فممكن تضغط «اجعلها رئيسية» وإنت ما شفتها». The second half (no result check on the three presses) is not in the backlog.
- On the severity: fits.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

- القاعدة: لا زر يعمل وهو غير مرئي.
- الكود: `ProductDetailScreen.tsx:302`: `pointer-events-none group-hover:pointer-events-auto` + على `useIsPhone` صفّ أزرار ظاهر تحت المصغّرة؛ الدوال الثلاث تفحص `res.ok` وتعرض `toast.failed`.
- اختبارات تفشل قبل وتنجح بعد: اختبار مصدر/مكوّن «الطبقة لا تستقبل اللمس وهي شفافة»، و«رفض الخادم يُقال».
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: لا.

---

<a id="a-066"></a>
## A-066 — Product edit: the SKU is checked for a duplicate across the whole company while the rule and the create door are per store, and `status` is written as whatever text arrives

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Products, offers and stock |
| Class | logic |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-49](../02-fix-plan.md#f-49) |
| Found as | `inventory-13` |

*Title as the auditor wrote it:* تعديل المنتج: فحص تكرار SKU على الشركة كلها بينما القاعدة والإنشاء على المتجر، و`status` يُكتب أي نص يصل

**Where**

- `src/app/api/products/[id]/route.ts:219-226` — «SKU uniqueness within company (excluding self)»: `db.product.findFirst({ where: { companyId, sku: sku.trim().toUpperCase(), id: { not: id } } })` → «يوجد منتج آخر بنفس رمز SKU»
- `src/app/api/products/route.ts:287` — الإنشاء يفحص `where: { companyId, storeId, sku: … }`؛ `prisma/schema.prisma:514` — `@@unique([companyId, storeId, sku])`
- `src/app/api/products/[id]/route.ts:320` — `...(status ? { status } : {})` و`products/route.ts:323` — `status: status || 'ACTIVE'`؛ العمود `status String @default("ACTIVE") // ACTIVE, INACTIVE, OUT_OF_STOCK` (نص حرّ، لا enum ولا فحص)
- `src/components/products/ProductEditDialog.tsx:122-126` — النموذج يرسل كل حقوله دائماً (`name, nameEn, sku, description, descriptionEn, basePrice, status, categoryId, sourceType`) لا ما تغيّر فقط

**What happens**

(أ) الرمز نفسه مسموح في متجر سوريا ومتجر الأردن عند الإنشاء، لكن تعديل رمز منتج إلى رمز موجود في المتجر الآخر يُرفض — ومن غيّر رمز منتجه ثم أراد إرجاعه يُمنع إن كان المتجر الآخر يحمله. (ب) طلب `PATCH` مباشر بـ`{"status":"ARCHIVED"}` (أو أي كلمة) يُحفظ؛ المنتج يختفي من البيع (الأبواب تسأل `status: 'ACTIVE'`) ويظهر في القائمة بالكلمة الخام (`productStatusAr` يطبع القيمة نفسها حين لا يعرفها — وتعليقه يقول «A status the schema does not name is a bug upstream»). (ج) محرّران لنفس المنتج: الحفظ الأخير يكتب فوق الأول كل الحقول (الاسم والسعر والحالة) ولو غيّر حقلاً واحداً.

**What should happen**

فحص التكرار على `(companyId, storeId, sku)` كالإنشاء والقاعدة؛ `status` يُقبل فقط من القائمة (`product-status.ts`)؛ النموذج يرسل ما تغيّر.

**Steps to reproduce**

1. متجر الأردن فيه «K-1». في متجر سوريا أنشئ منتجاً برمز «K-1» (يُقبل).
2. في سوريا: «تعديل المنتج» ← «رمز SKU» = «K-2» ← «حفظ التعديلات»، ثم أعده «K-1» ← «حفظ التعديلات» → «يوجد منتج آخر بنفس رمز SKU».
3. `PATCH /api/products/{id}` بجسم `{"status":"ARCHIVED"}` بحساب يحمل `products.edit` → 200 والحالة «ARCHIVED».

**Proof**

code-proof — الأسطر المقتبسة.

**Who is hurt**

owner (رسالة رفض غير مفهومة؛ حالة لا تعرفها الشاشات).

**Confidence** — high على (أ) و(ب) بالقراءة؛ (ج) سلوك «آخر حفظ يفوز» المعتاد.

**Backlog** — none found (قرار نطاق الـSKU نفسه في «قرار لأحمد»)

**Independent check of `inventory-13`** — CONFIRMED

- Evidence re-read: src/app/api/products/[id]/route.ts:219-222 — `// SKU uniqueness within company (excluding self)` … `where: { companyId, sku: sku.trim().toUpperCase(), id: { not: id } },` against src/app/api/products/route.ts:285-286 `where: { companyId, storeId, sku: sku.trim().toUpperCase() },` and prisma/schema.prisma:514 `@@unique([companyId, storeId, sku])`.
  src/app/api/products/[id]/route.ts:320 — `...(status ? { status } : {}),` — `status` is taken straight from the body (:146) with no check anywhere in the file; the label helper prints an unknown value raw (src/lib/product-status.ts:43 `PRODUCT_STATUS_AR[status as ProductStatus] ?? status`).
- Corrections: the create door's check spans products/route.ts:285-288 (not :287 alone); the dialog's body is `JSON.stringify(form)` at ProductEditDialog.tsx:124. No database CHECK on `products.status`.
- Backlog: not in the backlog (searched «SKU»، «رمز المنتج»، `products/[id]/route`); RV216 and RV223 there are about the base-price ceiling.
- On the severity: fits.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-49](../02-fix-plan.md#f-49))

- القاعدة: باب التعديل يطبّق قواعد باب الإنشاء.
- الكود: `[id]/route.ts:220-222` أضف `storeId: existing.storeId` للشرط؛ قبل `:320` (و`route.ts:323`) ارفض `status` خارج `PRODUCT_STATUSES` بـ400؛ `ProductEditDialog` يرسل الفرق فقط.
- اختبارات تفشل قبل وتنجح بعد: «رمز موجود في متجر آخر لا يمنع التعديل»، «حالة غير معروفة تُرفض 400».
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: لا (السعر محميّ بمفتاحه `products.change_price` وبسقف العروض).

---

<a id="a-067"></a>
## A-067 — «رموز الأصالة» and «باركود المنتجات»: the list is cut at 500 with no pages and no server search — what lies beyond can be neither seen nor deleted from the screen

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Products, offers and stock |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-48](../02-fix-plan.md#f-48) |
| Found as | `inventory-14` |

*Title as the auditor wrote it:* «رموز الأصالة» و«باركود المنتجات»: القائمة مقطوعة عند 500 بلا صفحات ولا بحث على الخادم — ما بعدها لا يُرى ولا يُحذف من الشاشة

**Where**

- `src/app/api/settings/authenticity-codes/route.ts:18` — `const CAP = 500;` · `:29` `take: CAP` للرموز · `:35` `db.product.findMany({ where: { companyId }, orderBy: { name: 'asc' }, take: CAP, … })`
- `src/components/settings/AuthenticityCodesCard.tsx:282` — «الرموز ({codes.length})» (يعدّ ما وصل لا ما في القاعدة) · `:304` — `products.find((p) => p.id === c.productId)?.name ?? 'منتج محذوف'` (منتج خارج أول 500 اسماً يُكتب «منتج محذوف» وهو موجود)
- `src/app/api/settings/product-verify-pages/route.ts:26` و`:44-48` — منتجات الشركة `take: CAP` (500، مرتّبة بالاسم)؛ `ProductBarcodesScreen.tsx:53-57` — البحث «دوّر على منتج بالاسم أو الرمز» يفلتر ما وصل فقط

**What happens**

شركة تطبع رمزاً لكل قطعة تتجاوز 500 رمز سريعاً: الشاشة تعرض «الرموز (500)»، والرموز الأقدم (ما بعد أحدث 500) لا يمكن رؤيتها ولا حذفها ولا طباعة QR لها من الشاشة؛ ومنتج ترتيبه بعد الـ500 لا يظهر في «باركود المنتجات» حتى بالبحث.

**What should happen**

بحث على الخادم (`?q=`) وصفحات، والعدّ من `count` لا من طول القائمة؛ اسم منتج الرمز يُجلب مع الرمز (`include: { product: { select: { name } } }`).

**Steps to reproduce**

1. قاعدة تجريبية فيها 501 رمز أصالة. افتح «الإعدادات» ← «رموز الأصالة»: العنوان «الرموز (500)»، ورمز واحد غير موجود في القائمة ولا طريق إليه.
2. شركة فيها 501 منتج: «باركود المنتجات» ← اكتب اسم المنتج الأخير أبجدياً → «ما في منتج بهالاسم.».

**Proof**

code-proof — الأسطر أعلاه.

**Who is hurt**

owner (رمز مسرَّب لا يستطيع حذفه من الشاشة إن كان خارج القطع).

**Confidence** — high بالقراءة — الرموز تُقرأ `orderBy: { createdAt: 'desc' }, take: 500` (`route.ts:26-31`)، فالمقطوع هو الأقدم.

**Backlog** — none found

**Independent check of `inventory-14`** — CONFIRMED

- Evidence re-read: src/app/api/settings/authenticity-codes/route.ts:18, :26-29, :35 — `const CAP = 500;` · `db.authenticityCode.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: CAP,` · `db.product.findMany({ where: { companyId }, orderBy: { name: 'asc' }, take: CAP, …`.
  src/components/settings/AuthenticityCodesCard.tsx:282, :304 — «الرموز ({codes.length})» · `products.find((p) => p.id === c.productId)?.name ?? 'منتج محذوف'`.
  src/app/api/settings/product-verify-pages/route.ts:44-47 — `db.product.findMany({ where: { companyId }, orderBy: { name: 'asc' }, take: CAP,`.
- Corrections: the client-side filter in src/components/screens/ProductBarcodesScreen.tsx is at :49-53 (not :53-57); the search box is at :90 and «ما في منتج بهالاسم.» at :99.
- Backlog: not in the backlog (searched «رموز الأصالة»، `authenticity`، «باركود المنتجات»، `product-verify-pages`).
- On the severity: fits (only past 500 codes or 500 products in one company).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-48](../02-fix-plan.md#f-48))

- القاعدة: كل ما في القاعدة يُوصَل إليه من الشاشة.
- الكود: البابان يقبلان `q` و`cursor` ويعيدان `total`؛ البطاقة والشاشة ترسلان البحث للخادم وتعرضان «اعرض المزيد».
- اختبارات تفشل قبل وتنجح بعد: «الرمز رقم 501 يُعثر عليه بالبحث»، «العدّ يساوي عدد القاعدة».
- الخطر: منخفض. migration: لا. فلوس/مخزون/بيانات زبائن: لا.

