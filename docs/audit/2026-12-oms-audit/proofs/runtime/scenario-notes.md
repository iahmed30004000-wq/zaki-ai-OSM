# Scenario notes — the doors used, what each one takes, and every refusal or oddity met

Written 2026-12-10T13:52:59.690Z by `p13-notes.mjs` from the recorded calls. Local scratch app only (http://localhost:3100, production build, scratch database). No password and no database URL is in this file or in any file beside it; the scripts read both from `../env.sh` when they run.

Everything below is what was sent and what came back. Where a line says «read from the database» or «app log», that is where the fact was read. Nothing here is an opinion about cause.

## 0. The files

- `<scratch>/walk/manifest.json` — ids and names of everything (earlier keys kept; added: `secondCompany`, `v1`, `publicProbes`, `goldenPath`, `otherOrders`, `countsByState`, `files`).
- `<scratch>/walk/calls.jsonl` — every call the scripts made (468 lines: who, method, path, body, status, the first 700 characters of the answer). `oddities.jsonl` — the 53 refusals / oddities quoted in §3.
- `<scratch>/walk/golden.log` — the full output of `scripts/golden-path.ts` (exit 0).
- Scripts, in the order they ran (each looks up what it made before making it again): `lib.mjs` · `ord.mjs` · `p1-infra.mjs` · `p2-catalog.mjs` · `p2b-publish.mjs` · `p3-place.mjs` · `p4-people.mjs` · `p5-create.mjs` · `p5b-pieces.mjs` · `p6a-confirmation.mjs` · `p6b-noanswer.mjs` · `p6c-shipping.mjs` · `p6d-door.mjs` · `p6e-returns-requests.mjs` · `p7-request-notes.mjs` · `p7b-pending-request.mjs` · `p8-public.mjs` · `p9-v1.mjs` · `p10-probes.mjs` · `p11-second-company.mjs` · `p12-manifest.mjs` · `p13-notes.mjs`. Run one with `cd <scratch>/walk && source ../env.sh && node <script>`.
- `lib.mjs` keeps each person's session cookie in `.sessions.json` (mode 600, this local app only) because the login door allows 8 sign-ins per e-mail per 5 minutes; delete the file to force fresh sign-ins.

## 1. What was met, in short (each item has its request and answer further down)

1. **No role template holds a landing-page key.** The permission catalogue has 152 keys; 33 of them are held by no role template in this database, among them all five `landing_pages.*` and all four `storefront.*` keys, `apps.tokens`, `apps.manage`, `orders.edit_confirmed`, `products.change_price`, the `inventory.transfer*` / `inventory.count*` / `inventory.exit*` keys (full list in §4.1). `POST /api/landing-pages` as admin@bioderma.com answered 403 `missing required permission landing_pages.create`; the four pages were created and published by superadmin@salesflow.io through the same door.
2. **The company admin could not change the accountant's country access.** `PUT /api/users/:id/geo-access` for finance@bioderma.com as admin@bioderma.com → 403 «لا يمكنك إدارة هذا الحساب — معه «عرض الخصومات المقترحة» وأنت لا تملكها بنطاق كامل». The same call as superadmin@salesflow.io → 200.
3. **The users door refuses the seed's own demo password.** `POST /api/users` with the demo password → 400 «كلمة المرور ينقصها: حرف كبير (A-Z)». The four extra people were created through the door with a random temporary password, and the hash was then replaced through Prisma.
4. **The offers door stores a gift inside the quantity.** Sent `quantity 2, freeQuantity 1, sellingPrice 24` («2 + 1 هدية», AUD-SY-SHAMPOO) → stored `quantity 3, freeQuantity 0`. An offer row with `freeQuantity 1` exists only where it was written directly (AUD-JO-CREAM, for the golden path's BUNDLE_FREE scenario).
5. **Seeded catalogue rows carry no store.** Read from the database: 100 products and 15 production batches of the first company have `storeId null`; delivery providers with `storeId null`: «أرامكس الأردن». `GET /api/products` as admin@bioderma.com in the JO store listed 2 products (AUD-JO-TSHIRT, AUD-JO-CREAM), none with `storeId null`.
6. **`contact_result NO_ANSWER` at the confirmation door moved the order and wrote no contact attempt.** NA1: one such call (200) → status NO_ANSWER, 0 `OrderContactAttempt` rows (read from the database then). NA2: two such calls in the same second, both 200. Attempts exist only from `POST /api/orders/:id/contact-attempts`: NA1 now has 1 (#1 NO_ANSWER at 13:35:12Z), NA2 has 2 (#1 NO_ANSWER at 13:35:12Z; #2 NO_ANSWER at 13:35:12Z) — the two on NA2 were sent in the same second and both were accepted.
7. **The pull.** `POST /api/confirmation/pull` (empty body) as agent@bioderma.com in the JO store → 201, the seed order ORD-2026-0001, which became IN_PROGRESS; the next pull → 409 `UNTOUCHED_ORDER` «سجّل محاولة اتصال على الطلب ORD-2026-0001 قبل سحب طلب جديد.»
8. **Shipments for one courier + warehouse land on one open batch.** Three `POST /api/ops/shipments` calls for AUD-SY-EXP from مخزن دمشق answered 201 with the same batch (BATCH-2026-0002); handing that batch over (`PATCH /api/shipping-batches/:id {status:"SHIPPED"}`) shipped all seven parcels, including the one meant to stay on an open trolley (TR1). TR2 on BATCH-2026-0004 is the order that sits on an open trolley now.
9. **The warehouse role cannot move an order through the shipping door.** warehouse@bioderma.com → 403 on `POST /api/orders/:id/shipping` for READY_FOR_SHIPPING, PACKING and update_tracking (missing `orders.view`); the WAREHOUSE template holds `orders.change_price` and does not hold `orders.view` (§4.1). admin@bioderma.com did those steps.
10. **A change request raised by the supervisor is decided by the door itself.** CR1: `POST /api/orders/:id/change-requests` (address + quantity 1→2 + price 10→18) as supervisor@bioderma.com → 201; the answer's `request.status` reads `"PENDING"` and `readyToApply` is `true`; the stored row is `APPROVED`, `decidedById` = the raiser, `appliedAt` `null`; the order still reads quantity 1, total 10. CR2 carries the request that really waits: raised by the moderator who created the order → 201, `readyToApply false`, stored `PENDING`.
11. **The staff order door took a product of another store and a typed price of 0.03.** As sara@bioderma.com (MODERATOR) in the SY store: a line of AUD-JO-CREAM (a product of the JO store) → 200, order SY1-2026-0060 stored in the SY store in USD; three pieces of AUD-SY-CREAM with `unitPrice 0.03` and no offer → 200, order SY1-2026-0061, total 0.03, unit price 0.01 (the product's offers are 10 / 18 / 25). Both were cancelled by admin@ straight after and are in the manifest as PROBE-A / PROBE-B.
12. **The public landing door.** A page whose product has offers refuses an order that names none (400 «يرجى اختيار أحد العروض.»); the same phone on the same page inside five minutes → 429 «تم استلام طلبك بالفعل. سنتواصل معك قريبًا» and no order; a Jordanian-shaped phone on the Syrian page, a city outside the country's regions, and another product's offer → 400 each. Orders of the variant product through this door (PUB3 ×3 pieces, PUB5 ×2 pieces) were stored with no size/colour on any piece (this route hands no pieces on), and their history holds one row, `ORDER_CREATED` — no `VARIANTS_NOT_CHOSEN` row, the action `src/lib/landing-order-schema.ts` names for such an order (read from the database).
13. **The system door (v1).** admin@bioderma.com cannot mint a key (403 `apps.tokens`); superadmin@salesflow.io minted one bound to the SY store. `POST /api/v1/orders`: no `Idempotency-Key` → 400; first call → 201 (SY1-2026-0059, two pieces, subtotal 18.00 — the figure of the product's visible two-piece offer — `price_adjusted false`); same key and body → 200 with the same order; same key, other body → 409 `IDEMPOTENCY_CONFLICT`; a JO product code with the SY-bound key → 422 `PRODUCT_UNKNOWN`.
14. **Two companies.** With «شركة ثانية للتجربة» in the database: `POST /api/users` as superadmin@salesflow.io → 500 «حدث خطأ داخلي» and no user row (app log: `Error: Multiple companies exist but no explicit company context was provided`); `GET /api/context` as superadmin still lists the first company's two countries and nothing of the second; asking for the second company's country as context → 403; `GET /api/users` as superadmin listed 25 users, other-admin@audit.test among them. Reads across the wall by either company admin (order by id, product by id, the other company's context, an order line with the other company's product) → 404 / 403 (§3).
15. **App log** (`<scratch>/app-3100.log`, counted when this file was written): 14 failed `prisma.auditLog.create()` calls with `audit_logs_companyId_fkey` («Failed to write audit log»); when first looked at there were 6, and 6 sign-ins of SUPER_ADMIN accounts had been made by then (matched by count only, not line by line). 1 `prisma.orderContactAttempt.create()` unique-constraint error on (orderId, attemptNumber); 2 `prisma.idempotencyRecord.create()` unique-constraint errors (two v1 calls re-used one key). The log has no timestamps; other auditors were using the app at the same time.
16. **Golden path** — completed, exit 0, eight orders in the JO store (ORD-2026-0003 … 0010). Its own «خلل» lines are quoted in §4.3.

## 2. The doors — METHOD path and the smallest body that worked

One entry per door (and per `action` / `to` where a door has several). «who» is the account that was signed in; a store context had been taken first with `POST /api/context`. Ids are from this scratch database. «other answers» counts every non-2xx the same door gave — each is quoted in §3.

### Sign-in and context

**`POST /api/context`** — other answers: 403 ×2
- as admin@bioderma.com → 200

```json
{"countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","storeId":"7cd9d61b-e1a5-473b-8179-ceb5ab899e5e"}
```

  Answer starts: `{"selection":{"countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","storeId":"7cd9d61b-e1a5-473b-8179-ceb5ab899e5e"}}`

**`GET /api/context`**
- as admin@bioderma.com → 200. Answer starts: `{"countries":[{"id":"e0040863-6f3e-4187-afca-6f8d415b6db9","code":"JO","name":"الأردن","currencyCode":"JOD","activeStores":1},{"id":"ef034b3 …`

**`GET /api/auth/me`**
- as admin@bioderma.com → 200. Answer starts: `{"user":{"id":"bdc60d1c-95b5-4b9e-97df-5101c8faf516","email":"admin@bioderma.com","name":"مدير المتجر (Admin)","role":"COMPANY_ADMIN","statu …`

### People and access

**`GET /api/users/:id/geo-access`**
- as admin@bioderma.com → 200. Answer starts: `{"countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9"],"storeIds":[]}`

**`PUT /api/users/:id/geo-access`** — other answers: 403 ×1
- as admin@bioderma.com → 200

```json
{"countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9","ef034b39-b1c0-4f49-a5ac-ec2b26179b16"],"storeIds":[]}
```

  Answer starts: `{"countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9","ef034b39-b1c0-4f49-a5ac-ec2b26179b16"],"storeIds":[]}`

**`POST /api/users`** — other answers: 400 ×8, 500 ×1
- as admin@bioderma.com → 200

```json
{"name":"موظفة تأكيد تجريبية ٢","email":"agent2@audit.test","password":"[a random temporary password — not written]","role":"CONFIRMATION_AGENT","phone":"0790000202","countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9","ef034b39-b1c0-4f49-a5ac-ec2b26179b16"],"storeIds":[]}
```

  Answer starts: `{"success":true,"user":{"id":"9229db42-d982-4efc-8779-69a973e34af8","name":"موظفة تأكيد تجريبية ٢","email":"agent2@audit.test","role":"CONFIRMATION_AGENT","status":"ACTIVE"}}`

**`GET /api/users`**
- as superadmin@salesflow.io → 200. Answer starts: `{"users":[{"id":"7f807c4b-000f-4e76-a7e7-9cf5e3b1b98a","name":"مدير الأردن فقط (تجريبي)","email":"jo-only@audit.test","role":"MANAGER","stat …`

### Couriers and fees

**`POST /api/delivery-providers`**
- as admin@bioderma.com → 200

```json
{"name":"شركة الشحن التجريبية — الأردن","code":"AUD-JO-EXP","kind":"COMPANY","phone":"0790000101","adapterCode":"MANUAL"}
```

  Answer starts: `{"success":true,"provider":{"id":"1a7d732f-e63d-4aa3-a700-573fd010971a","name":"شركة الشحن التجريبية — الأردن","code":"AUD-JO-EXP","kind":"COMPANY","phone":"0790000101","email":nul …`

**`PUT /api/settings/delivery-fees`**
- as admin@bioderma.com → 200

```json
{"deliveryProviderId":"1a7d732f-e63d-4aa3-a700-573fd010971a","regionId":"5e8fd781-7fb6-46a2-858d-9ab3e5fcd966","fee":2,"returnFee":1,"lateThresholdDays":3}
```

  Answer starts: `{"fee":{"id":"3a190783-263d-46fd-885a-9bb24049b9b9","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","deliveryProviderId":"1a7d …`

### Warehouses and placement

**`GET /api/geo/warehouses`**
- as admin@bioderma.com → 200. Answer starts: `{"warehouses":[]}`

**`GET /api/inventory/placement`**
- as admin@bioderma.com → 200. Answer starts: `{"placed":false,"warehouses":[],"rows":[],"variantsNote":"المنتج اللي إله خيارات (مقاس/لون): اكتب عدده بكل مخزن، وتحته كم قطعة من كل خيار. م …`

**`POST /api/geo/warehouses`**
- as admin@bioderma.com → 201

```json
{"countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","name":"مخزن عمّان الرئيسي"}
```

  Answer starts: `{"warehouse":{"id":"f3f48d08-969e-4d6e-953b-35b68c349d6e","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","name":"مخزن عمّان ا …`

**`POST /api/inventory/placement`** — other answers: 409 ×1
- as admin@bioderma.com → 201

```json
{"countedByName":"أمين المستودع التجريبي","countedAt":"2026-12-10T13:31:04.358Z","note":"توزيع افتتاحي تجريبي للتدقيق","counts":[{"warehouseId":"bfe96d01-fd94-4400-814e-23ec388a2707","lines":[{"productId":"24c1d517-f629-4c68-b81b-0a33a29d2277","quantity":250},{"productId":"eaa91200-3e85-467a-b6b4-c8efb9af62da","quantity":180,"variants":[{"variantId":"9018b2ee-9499-4a1d-9b28-925b4f1f0cf4","quantity":20},{"variantId":"b2561066-6e1a-423d-92cf-6a391b111248","quantity":20},{"variantId":"6559511e-b763-40b0-a068-1edd90c64f01","quantity":20},{"variantId":"042053a3-6b28-492f-bbe5-855eea53fff8","quantity":20},{"variantId":"a697e23d-77a2-4e80-bc0f-06243b6f8e24","quantity":20},{"variantId":"a2954e34-fd79-4bf5-a5fb-d502d0424efe","quantity":20},{"variantId":"5490ccb3-2af1-421f-9b3a-3f839543d7cc","quantity":20},{"variantId":"d1c8dd1e-b397-45f2-bfbc-953b1084b569","quantity":20},{"variantId":"ba6709c4-c5 …
```

  Answer starts: `{"placement":{"id":"03c17618-5b17-4392-8edd-741def5f533b","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","storeId":"78e44827-c75d-4ac0-97b9-18c4fd73be39","countedByName":"أمين  …`

### Wallets

**`GET /api/finance/wallets`**
- as admin@bioderma.com → 200. Answer starts: `{"wallets":[]}`

**`POST /api/finance/wallets`**
- as admin@bioderma.com → 201

```json
{"countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","name":"الصندوق","currencyCode":"JOD","openingBalance":0}
```

  Answer starts: `{"wallet":{"id":"9e493760-bedb-447e-8e74-8a4ce7fe4d5e","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","countryId":"e0040863-6f3e-4187-afca-6f8d415b6db9","storeId":"7cd9d61b-e1a …`

### Catalogue

**`GET /api/categories`**
- as admin@bioderma.com → 200. Answer starts: `{"categories":[]}`

**`POST /api/categories`**
- as admin@bioderma.com → 201

```json
{"name":"عناية تجريبية"}
```

  Answer starts: `{"category":{"id":"f3bbfec1-071c-40bf-8182-8ba8100dbe92","name":"عناية تجريبية","nameEn":null}}`

**`POST /api/products`**
- as admin@bioderma.com → 200

```json
{"name":"كريم تجريبي — المسار الذهبي (الأردن)","sku":"AUD-JO-CREAM","basePrice":10,"sourceType":"MANUFACTURED","categoryId":"f3bbfec1-071c-40bf-8182-8ba8100dbe92","description":"منتج تجريبي للتدقيق — بيانات وهمية."}
```

  Answer starts: `{"success":true,"product":{"id":"a8d74994-5b9b-4053-a141-15814bc1e761","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","storeId":"7cd9d61b-e1a5-473b-8179-ceb5ab899e5e","name":"ك …`

**`POST /api/offers`**
- as admin@bioderma.com → 200

```json
{"productId":"a8d74994-5b9b-4053-a141-15814bc1e761","name":"قطعة واحدة","quantity":1,"sellingPrice":10,"deliveryIncluded":true,"isDefault":true,"sortOrder":1}
```

  Answer starts: `{"success":true,"offer":{"id":"30776e54-83eb-4da0-9af3-70317292c543","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","productId":"a8d74994-5b9b-4053-a141-15814bc1e761","name":"ق …`

**`GET /api/products/:id/variants`**
- as admin@bioderma.com → 200. Answer starts: `{"options":[],"combinations":[]}`

**`PUT /api/products/:id/variants`**
- as admin@bioderma.com → 200

```json
{"options":[{"id":"size","name":"المقاس","values":[{"id":"s","label":"S"},{"id":"m","label":"M"},{"id":"l","label":"L"}]},{"id":"colour","name":"اللون","values":[{"id":"black","label":"أسود","swatch":"#111111"},{"id":"white","label":"أبيض","swatch":"#ffffff"},{"id":"red","label":"أحمر","swatch":"#cc0000"}]}],"combinations":[{"values":["s","black"],"sku":"AUD-JO-TSHIRT-S-BLACK","priceDelta":0,"onHand":15,"active":true},{"values":["s","white"],"sku":"AUD-JO-TSHIRT-S-WHITE","priceDelta":0,"onHand":15,"active":true},{"values":["s","red"],"sku":"AUD-JO-TSHIRT-S-RED","priceDelta":0,"onHand":15,"active":true},{"values":["m","black"],"sku":"AUD-JO-TSHIRT-M-BLACK","priceDelta":0,"onHand":15,"active":true},{"values":["m","white"],"sku":"AUD-JO-TSHIRT-M-WHITE","priceDelta":0,"onHand":15,"active":true},{"values":["m","red"],"sku":"AUD-JO-TSHIRT-M-RED","priceDelta":0,"onHand":15,"active":true},{"valu …
```

  Answer starts: `{"options":[{"id":"size","name":"المقاس","values":[{"id":"s","label":"S","swatch":null},{"id":"m","label":"M","swatch":null},{"id":"l","label":"L","swatch":null}]},{"id":"colour"," …`

**`GET /api/products`**
- as superadmin@salesflow.io → 200. Answer starts: `{"products":[{"id":"33948e64-e1b3-4047-a299-278ff28a683a","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","storeId":"78e44827-c75d-4ac0-9 …`

**`GET /api/products/:id`** — other answers: 404 ×2

- no call to this door succeeded; see §3.


### Stock

**`POST /api/production`** — other answers: 400 ×1, 409 ×1
- as admin@bioderma.com → 200

```json
{"productId":"a8d74994-5b9b-4053-a141-15814bc1e761","batchNumber":"AUD-JO-B1","quantityProduced":400,"manufacturingCost":800,"packagingCost":200,"rawMaterialCost":400,"otherCosts":0,"notes":"تشغيلة تجريبية للتدقيق"}
```

  Answer starts: `{"success":true,"batch":{"id":"e505ceeb-34b1-4adf-8927-fbcbeaaaa71d","storeId":"7cd9d61b-e1a5-473b-8179-ceb5ab899e5e","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","productId" …`

**`POST /api/inventory`**
- (action=receive) as admin@bioderma.com → 200

```json
{"action":"receive","productId":"33948e64-e1b3-4047-a299-278ff28a683a","quantity":100,"unitCost":2.5,"note":"استلام تجريبي"}
```

  Answer starts: `{"success":true,"balanceAfter":100,"batchNumber":"RCV-20261210-001"}`

**`GET /api/inventory/shelf`** — other answers: 404 ×1

- no call to this door succeeded; see §3.


### Landing pages

**`POST /api/landing-pages`** — other answers: 403 ×8
- as superadmin@salesflow.io → 201

```json
{"name":"صفحة الكريم التجريبي — الأردن","slug":"audit-jo-cream","productId":"a8d74994-5b9b-4053-a141-15814bc1e761","template":"classic"}
```

  Answer starts: `{"success":true,"landingPage":{"id":"91cdacf6-b359-49ae-8686-a66fc7e15d38","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","name":"صفحة الكريم التجريبي — الأردن","slug":"audit-j …`

**`PATCH /api/landing-pages/:id`**
- (isPublished) as superadmin@salesflow.io → 200

```json
{"isPublished":true}
```

  Answer starts: `{"success":true,"landingPage":{"id":"91cdacf6-b359-49ae-8686-a66fc7e15d38","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","name":"صفحة الكريم التجريبي — الأردن","slug":"audit-j …`

**`GET /api/landing-pages`**
- as superadmin@salesflow.io → 200. Answer starts: `{"landingPages":[{"id":"be329786-3d3d-4b16-82f8-88876cf25906","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","name":"صفحة التيشيرت التجر …`

### Orders — creation and reading

**`POST /api/orders`** — other answers: 404 ×1
- as sara@bioderma.com → 200

```json
{"customerName":"زبون تجريبي 1","customerPhone":"0930000001","customerAddress":"شارع تجريبي 1","customerCity":"دمشق","regionId":"0a099edb-19aa-45c3-962c-af745b92e093","items":[{"productId":"24c1d517-f629-4c68-b81b-0a33a29d2277","offerId":"b10f3d7d-5600-4986-b3b4-4e508fb2efb7","quantity":1,"unitPrice":10}],"source":"Facebook Ads","customerNotes":null,"internalNotes":null}
```

  Answer starts: `{"success":true,"order":{"id":"89ab9100-f8a8-477b-ae68-e9c50d171f90","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0006","customerId":"7e067e5b-32f3-43 …`

**`GET /api/orders/:id`** — other answers: 404 ×4

- no call to this door succeeded; see §3.


**`GET /api/orders`**
- as other-admin@audit.test → 200. Answer starts: `{"orders":[{"id":"9515ed3f-b20d-42fc-a36b-22dad082f63c","companyId":"680dd767-c722-44f0-9590-bd1bc5904d32","orderNumber":"OTH-2026-0002","cu …`

### Orders — pieces, hand-over to an agent, the pull

**`GET /api/confirmation/shughli`**
- as agent@bioderma.com → 200. Answer starts: `{"mode":"RULES","manualSubMode":"SUPERVISOR_ASSIGNS","noAnswerHour":{"kind":"NONE"},"winbackHour":{"kind":"NONE"},"attendance":{"state":"NON …`

**`GET /api/confirmation/mine`**
- as agent@bioderma.com → 200. Answer starts: `{"leadDays":2,"dialCode":"963","waitingLater":0,"noAnswerLimit":3,"serverNow":"2026-12-10T13:31:43.377Z","due":{"count":0,"first":null,"sent …`

**`GET /api/confirmation/distribution/mode`**
- as supervisor@bioderma.com → 200. Answer starts: `{"mode":{"storeId":"78e44827-c75d-4ac0-97b9-18c4fd73be39","mode":"RULES","manualSubMode":"SUPERVISOR_ASSIGNS","since":null,"pendingRules":fa …`

**`GET /api/confirmation/queue`**
- as supervisor@bioderma.com → 200. Answer starts: `{"waiting":2,"waitingNew":2,"waitingReturned":0,"waitingDue":0,"waitingRule":"طلب الزبون الراجع اللي تابع إلك بيجيك أول، وبعده الطلب الجديد  …`

**`GET /api/confirmation/queue/orders`** — other answers: 400 ×1

- no call to this door succeeded; see §3.


**`PUT /api/orders/:id/pieces`** — other answers: 400 ×1, 403 ×2
- as sara@bioderma.com → 200

```json
{"itemId":"6ad32031-f2d6-49da-acda-23e0daf27b21","units":["9018b2ee-9499-4a1d-9b28-925b4f1f0cf4","a697e23d-77a2-4e80-bc0f-06243b6f8e24"]}
```

  Answer starts: `{"ok":true,"variantSummary":"S · أسود، M · أبيض","variantDelta":0}`

**`POST /api/confirmation/pull`** — other answers: 409 ×1
- as agent@bioderma.com → 201

```json
{}
```

  Answer starts: `{"order":{"id":"82793f2a-0e92-453f-a2fe-0a27ed690d10","orderNumber":"ORD-2026-0001","merchantRef":"ORD-2026-0001","totalAmount":12,"currency":"JOD","confirmationStatus":"IN_PROGRES …`

**`POST /api/orders/:id/transfer`**
- as supervisor@bioderma.com → 200

```json
{"targetUserId":"47689865-3a0a-4572-b1cc-94e168a7c48d","reason":"توزيع تجريبي للتدقيق"}
```

  Answer starts: `{"success":true,"transferredTo":"موظف التأكيد","order":{"id":"021100fa-5697-4a5a-970e-d52d588fbd05","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0019" …`

### Orders — confirmation, calls, notes, change requests

**`POST /api/orders/:id/contact-attempts`**
- (result=ANSWERED) as agent@bioderma.com → 200

```json
{"contactMethod":"PHONE","result":"ANSWERED","note":"ردّ الزبون وطلب مهلة قصيرة (تجريبي)","durationSeconds":45}
```

  Answer starts: `{"success":true,"attempt":{"id":"8ec947a3-a44b-412b-b6aa-4e0620ae6fbf","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"173b27bc-feb1-4b70-a8d1-9e1a4e7f2a77","employee …`
- (result=NO_ANSWER) as agent@bioderma.com → 200

```json
{"contactMethod":"PHONE","result":"NO_ANSWER","note":"لا يرد — محاولة 1 (تجريبي)"}
```

  Answer starts: `{"success":true,"attempt":{"id":"5f3524dd-6e09-4e4a-a7a4-e6aefebabce6","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"ce8b5e2e-e70d-40de-b8a4-75cb97656237","employee …`

**`POST /api/orders/:id/confirmation`** — other answers: 400 ×2, 404 ×1, 409 ×2
- (action=contact_result, result=NO_ANSWER) as agent@bioderma.com → 200

```json
{"action":"contact_result","result":"NO_ANSWER","contactMethod":"PHONE","note":"لا يرد — المحاولة الأولى","expectedVersion":2}
```

  Answer starts: `{"success":true,"order":{"id":"ce8b5e2e-e70d-40de-b8a4-75cb97656237","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0022","customerId":"6267328a-737e-4b …`
- (action=schedule_follow_up) as agent@bioderma.com → 200

```json
{"action":"schedule_follow_up","nextFollowUpAt":"2026-12-11T09:00:00.000Z","followUpReason":"POSTPONED","preferredTime":"بعد الظهر","note":"تأجيل تجريبي","expectedVersion":2}
```

  Answer starts: `{"success":true,"order":{"id":"6d1b3738-78fb-44d2-abc9-85aec4b78de2","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0024","customerId":"fb5d62c5-8fa1-40 …`
- (action=reject) as agent@bioderma.com → 200

```json
{"action":"reject","rejectionReason":"PRICE_TOO_HIGH","rejectionNote":"رفض تجريبي","note":"الزبون يرى السعر مرتفعاً","expectedVersion":2}
```

  Answer starts: `{"success":true,"order":{"id":"32ae514a-aaed-48cd-9afc-5b8c57292cdb","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0026","customerId":"5055b589-f634-42 …`
- (action=cancel) as admin@bioderma.com → 200

```json
{"action":"cancel","note":"إلغاء تجريبي من المدير — الزبون ألغى","expectedVersion":1}
```

  Answer starts: `{"success":true,"order":{"id":"7c1a8de1-a0e1-47d4-979f-1eb3f94e1f7b","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0027","customerId":"e0626489-c046-42 …`
- (action=confirm) as agent@bioderma.com → 200

```json
{"action":"confirm","expectedVersion":2}
```

  Answer starts: `{"success":true,"order":{"id":"fd992267-d48c-4b92-be28-edd1a56ee83a","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0028","customerId":"82626c45-67c8-46 …`

**`POST /api/orders/:id/change-requests/preview`** — other answers: 404 ×1
- (intent=EDIT) as supervisor@bioderma.com → 200

```json
{"intent":"EDIT","changes":{"customerAddress":{"to":"شارع تجريبي جديد ٩٩، بناء ٣"},"quantity":{"to":2}},"reason":"الزبون طلب تغيير العنوان وزيادة قطعة (تجريبي)","blocking":true}
```

  Answer starts: `{"before":{"subtotal":10,"discount":0,"discountShares":[0],"deliveryFee":0,"addOns":0,"cod":10,"revenue":10,"giftUnits":0},"after":{"subtotal":10,"discount":0,"discountShares":[0], …`

**`POST /api/orders/:id/change-requests`** — other answers: 404 ×1, 409 ×2
- (intent=EDIT) as supervisor@bioderma.com → 201

```json
{"intent":"EDIT","changes":{"customerAddress":{"to":"شارع تجريبي جديد ٩٩، بناء ٣"},"quantity":{"to":2},"sellingPrice":{"to":18}},"reason":"الزبون طلب تغيير العنوان وزيادة قطعة (تجريبي)","blocking":true}
```

  Answer starts: `{"request":{"id":"71ad35c0-4302-443a-b1f9-a34420758fb5","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"012ea4e4-2f66-4b35-9b16-2083fc6a1f8d","requestedById":"9c5fd51 …`

**`POST /api/orders/:id/notes`** — other answers: 404 ×1
- (kind=internal) as supervisor@bioderma.com → 201

```json
{"body":"ملاحظة داخلية تجريبية من المشرف.","kind":"internal"}
```

  Answer starts: `{"note":{"id":"2388819a-9bba-486b-b9cf-cdafd560798a","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"edbf857a-b204-49b3-bf09-a6a36b002a44","body":"ملاحظة داخلية تجريب …`
- (kind=settlement) as admin@bioderma.com → 201

```json
{"body":"ملاحظة تسوية تجريبية: يُراجع مع كشف الشركة.","kind":"settlement"}
```

  Answer starts: `{"note":{"id":"57e3e897-49eb-4bcb-8f69-9c0968f76b38","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"13ec9772-191d-4df1-894d-2be93e822a8a","body":"ملاحظة تسوية تجريبي …`
- (kind=return) as admin@bioderma.com → 201

```json
{"body":"ملاحظة مرتجع تجريبية: الشركة قالت إنه بالطريق.","kind":"return"}
```

  Answer starts: `{"note":{"id":"380a968f-fa31-4422-8c24-ca9a36316df1","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"113e20c4-f86a-4609-9081-cc70c1d2fee2","body":"ملاحظة مرتجع تجريبي …`
- (kind=follow_up) as layla@bioderma.com → 201

```json
{"body":"ملاحظة متابعة تجريبية: الزبون يفضّل الاتصال بعد الخامسة.","kind":"follow_up"}
```

  Answer starts: `{"note":{"id":"f171ae41-9cd7-459c-9f70-b7a8410784b3","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"edbf857a-b204-49b3-bf09-a6a36b002a44","body":"ملاحظة متابعة تجريب …`

**`POST /api/orders/:id/call-logs`** — other answers: 409 ×1
- (result=ANSWERED) as agent@bioderma.com → 200

```json
{"result":"ANSWERED","notes":"ردّ الزبون وطلب مهلة للتفكير (تجريبي)"}
```

  Answer starts: `{"success":true,"callLog":{"id":"903717db-155b-43d6-a9d6-507694de3534","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"173b27bc-feb1-4b70-a8d1-9e1a4e7f2a77","moderato …`

### Shipping — preparation, batches, the customer's door, returns

**`POST /api/orders/:id/shipping`** — other answers: 403 ×24
- (action=transition, to=READY_FOR_SHIPPING) as admin@bioderma.com → 200

```json
{"action":"transition","to":"READY_FOR_SHIPPING","expectedVersion":2}
```

  Answer starts: `{"success":true,"order":{"id":"83f875ea-b65c-44d8-85a0-ec757bb9e1b2","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0031","customerId":"044ad895-949a-48 …`
- (action=transition, to=PACKING) as admin@bioderma.com → 200

```json
{"action":"transition","to":"PACKING","expectedVersion":3}
```

  Answer starts: `{"success":true,"order":{"id":"83f875ea-b65c-44d8-85a0-ec757bb9e1b2","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0031","customerId":"044ad895-949a-48 …`
- (action=update_tracking) as admin@bioderma.com → 200

```json
{"action":"update_tracking","trackingNumber":"AUD120260031","expectedVersion":4}
```

  Answer starts: `{"success":true,"order":{"id":"83f875ea-b65c-44d8-85a0-ec757bb9e1b2","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0031","customerId":"044ad895-949a-48 …`

**`POST /api/ops/shipments`** — other answers: 400 ×1
- as shipping@bioderma.com → 201

```json
{"deliveryProviderId":"9dc2b4ad-df2c-4556-9521-4d9701bbaf07","orderIds":["0c7f2032-dd93-4090-90f2-aec28b23b3d9","5c68161d-8c43-466b-a4b4-0be2156727e6"],"acknowledgedOrderIds":["0c7f2032-dd93-4090-90f2-aec28b23b3d9","5c68161d-8c43-466b-a4b4-0be2156727e6"],"notes":"دفعة تجريبية أ — تُسلَّم للشركة","warehouseId":"bfe96d01-fd94-4400-814e-23ec388a2707"}
```

  Answer starts: `{"batch":{"id":"ac4229af-8025-4353-a225-899c212008e2","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","batchNumber":"BATCH-2026-0002","deliveryProviderId":"9dc2b4ad-df2c-4556-95 …`

**`PATCH /api/shipping-batches/:id`** — other answers: 409 ×2
- (status=SHIPPED) as shipping@bioderma.com → 200

```json
{"status":"SHIPPED"}
```

  Answer starts: `{"success":true,"batch":{"id":"ac4229af-8025-4353-a225-899c212008e2","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","batchNumber":"BATCH-2026-0002","deliveryProviderId":"9dc2b4 …`

**`POST /api/ops/tracking/deliver`**
- (outcome=ALL) as shipping@bioderma.com → 200

```json
{"orderId":"207cd431-149d-487c-9f65-43ff3c590c4f","outcome":"ALL","note":"تسليم كامل بيد المندوب (تجريبي)"}
```

  Answer starts: `{"status":"DELIVERED","collectedAmount":26.5,"deliveredValue":25,"addOnValue":0,"deliveryFee":1.5,"returnedUnits":[],"linesDelivered":1,"linesReturned":0,"deliveredUnits":1,"refuse …`
- (lines) as shipping@bioderma.com → 200

```json
{"orderId":"1ccd9ea8-7909-438e-8d59-40dd64fad905","lines":[{"itemId":"323a179f-1eb1-4d7e-8d99-27eb9db5f766","deliveredQty":2}],"note":"أخذ قطعتين وردّ واحدة (تجريبي)"}
```

  Answer starts: `{"status":"PARTIALLY_DELIVERED","collectedAmount":16.67,"deliveredValue":16.67,"addOnValue":0,"deliveryFee":2,"returnedUnits":[{"itemId":"323a179f-1eb1-4d7e-8d99-27eb9db5f766","pro …`
- (outcome=NONE) as shipping@bioderma.com → 200

```json
{"orderId":"113e20c4-f86a-4609-9081-cc70c1d2fee2","outcome":"NONE","note":"رفض الاستلام (تجريبي)"}
```

  Answer starts: `{"status":"RETURNED","collectedAmount":0,"deliveredValue":0,"addOnValue":0,"deliveryFee":0,"returnedUnits":[{"itemId":"ee6195e9-66e0-4b01-865a-fbea029c100b","productId":"24c1d517-f …`

**`GET /api/ops/returns`**
- as warehouse@bioderma.com → 200. Answer starts: `{"count":3,"pagination":{"total":3,"page":1,"limit":25,"totalPages":1},"facts":{"views":{"pending":3,"received":0},"statuses":{"RETURN_REQUE …`

**`POST /api/ops/returns`** — other answers: 400 ×1
- as warehouse@bioderma.com → 201

```json
{"orderId":"bd9d119d-1f7c-4136-949e-48b979d9314e","receivedQty":2,"damagedQty":0,"countedAndInspected":true,"note":"عدّ وفحص تجريبي"}
```

  Answer starts: `{"receipt":{"id":"5fcf19e5-6aa2-417f-a548-0c61fcf65041","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderId":"bd9d119d-1f7c-4136-949e-48b979d9314e","expectedQty":2,"receive …`

### The public landing-page door

**`POST /api/public/landing-pages/:slug/orders`** — other answers: 400 ×4, 429 ×1
- as (public visitor — no session) → 200

```json
{"full_name":"زبون تجريبي 51","phone":"0930000051","address":"شارع تجريبي 51، بناء ٥","city":"دمشق","offerId":"934e7930-2846-4608-b0e2-0b7dfbb616db","notes":"طلب تجريبي من صفحة الهبوط"}
```

  Answer starts: `{"success":true,"orderNumber":"SY1-2026-0057","addonToken":"<REDACTED>","postOrderOffer":null,"postOrderWindowMinutes":15,"total":18,"currency":"USD","recommendations":[]}`

### System keys and the v1 door

**`POST /api/settings/system-tokens`** — other answers: 403 ×1
- as superadmin@salesflow.io → 201

```json
{"name":"مفتاح تجريبي — التدقيق","system":"replies","scopes":["products.read","orders.create","orders.read"],"days":1,"storeId":"78e44827-c75d-4ac0-97b9-18c4fd73be39"}
```

  Answer starts: `{"token":{"id":"0e26dc1c-bf2e-4955-89bc-c2638fc6c3ef","name":"مفتاح تجريبي — التدقيق","system":"replies","prefix":"zk1_2UMoJv","expiresAt":"2026-12-11T13:43:03.733Z","createdAt":"2 …`

**`GET /api/v1/products`**
- as (system key «مفتاح تجريبي — التدقيق») → 200. Answer starts: `{"items":[{"code":"AUD-SY-TSHIRT","name":"تيشيرت تجريبي بخيارات (سوريا)","price":"25.00","currency":"USD","wholesale_price":null,"discount_c …`

**`POST /api/v1/orders`** — other answers: 400 ×1, 409 ×1, 422 ×1
- as (system key «مفتاح تجريبي — التدقيق») → 201

```json
{"external_ref":"audit-v1-0001","source":"whatsapp","channel":"whatsapp","customer":{"name":"زبون تجريبي 61","phone":"0930000061","city":"دمشق","address":"شارع تجريبي 61، بناء ٥"},"items":[{"product_code":"AUD-SY-CREAM","quantity":2}],"notes":"طلب تجريبي من نظام خارجي (باب v1)"}
```

  Answer starts: `{"order_id":"10dfd665-fb4f-4023-8edf-fda9b5ecfc97","order_number":"SY1-2026-0059","status":"NEW","price_adjusted":false,"totals":{"subtotal":"18.00","discount":"0.00","delivery_fee …`

### Other calls

- `GET /api/orders/form-options` as sara@bioderma.com → 200

Not in `calls.jsonl`: the sign-in itself (`POST /api/auth/login {email, password}` — never logged), and every call `scripts/golden-path.ts` made (its own log is `golden.log`).

## 3. Every refusal and oddity, with its request and its answer

In the order they were met. «expected refusal» in a title means the call was made on purpose to see the door say no. Identical repeats are folded into one entry with a count.

### 3.1 geo-access refused for a seeded user

- Request: `PUT /api/users/88ed28f1-6970-4e41-ac2e-9651c7ba21f5/geo-access` as admin@bioderma.com (2026-12-10T13:25:24.912Z)
- Body:

```json
{"countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9","ef034b39-b1c0-4f49-a5ac-ec2b26179b16"],"storeIds":[]}
```

- Answer: **403**

```json
{"error":"لا يمكنك إدارة هذا الحساب — معه «عرض الخصومات المقترحة» وأنت لا تملكها بنطاق كامل. يديره المالك أو من يملك كل صلاحياته."}
```

- Note: finance@bioderma.com

### 3.2 offers door folds the gift into the quantity

- Request: `POST /api/offers` as admin@bioderma.com (2026-12-10T13:26:47.102Z)
- Body:

```json
{"productId":"3b6c836c-8618-4880-a99d-3c15bd233870","name":"2 + 1 هدية","quantity":2,"freeQuantity":1,"sellingPrice":24,"deliveryIncluded":false,"sortOrder":2}
```

- Answer: **200**

```json
{"success":true,"offer":{"id":"f10c13f6-a6d0-48dc-aa99-316506918790","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","productId":"3b6c836c-8618-4880-a99d-3c15bd233870","name":"2 + 1 هدية","quantity":3,"freeQuantity":0,"sellingPrice":24,"compareAtPrice":null,"endsAt":null,"discount":0,"deliveryIncluded":false,"postOrderOffer":false,"hidden":false,"isDefault":false,"sortOrder":2,"status":"ACTIVE","createdAt":"2026-12-10T13:26:47.098Z","updatedAt":"2026-12-10T13:26:47.098Z"}}
```

- Note: sent quantity 2 + freeQuantity 1; stored quantity 3, freeQuantity 0, price 24

### 3.3 production door on a PURCHASED product (expected refusal WRONG_DOOR)

- Request: `POST /api/production` as admin@bioderma.com (2026-12-10T13:26:47.167Z)
- Body:

```json
{"productId":"33948e64-e1b3-4047-a299-278ff28a683a","batchNumber":"AUD-SY-WRONGDOOR","quantityProduced":5,"manufacturingCost":5}
```

- Answer: **409**

```json
{"error":"«صابون تجريبي بلا عروض (سوريا)» منتج جاهز — تُضاف كميته من «استلام بضاعة جاهزة» بسعر الشراء.","code":"WRONG_DOOR"}
```


### 3.4 landing page refused (×4)

- Request: `POST /api/landing-pages` as admin@bioderma.com (2026-12-10T13:26:47.211Z)
- Body:

```json
{"name":"صفحة الكريم التجريبي — الأردن","slug":"audit-jo-cream","productId":"a8d74994-5b9b-4053-a141-15814bc1e761","template":"classic"}
```

- Answer: **403**

```json
{"error":"Forbidden: missing required permission landing_pages.create","errorAr":"لا تملك صلاحية «إنشاء صفحات هبوط». اطلبها من مدير النظام إن كانت من عملك."}
```


### 3.5 placement with counts that do not equal the book (expected refusal)

- Request: `POST /api/inventory/placement` as admin@bioderma.com (2026-12-10T13:31:04.358Z)
- Body:

```json
{"countedByName":"أمين تجريبي","countedAt":"2026-12-10T13:31:04.327Z","note":"عدّ ناقص عمداً","counts":[{"warehouseId":"bfe96d01-fd94-4400-814e-23ec388a2707","lines":[{"productId":"24c1d517-f629-4c68-b81b-0a33a29d2277","quantity":10}]}]}
```

- Answer: **409**

```json
{"error":"العدّ مش مطابق للدفتر: «تيشيرت تجريبي بخيارات (سوريا)» (لازم 180، انعدّ 0)، «شامبو تجريبي — عرض الهدية (سوريا)» (لازم 150، انعدّ 0)، «صابون تجريبي بلا عروض (سوريا)» (لازم 100، انعدّ 0)، «كريم تجريبي (سوريا)» (لازم 300، انعدّ 10). اجرد هالمنتجات من «جرد المتاح» أول، وبعدين وزّع.","errorAr":"العدّ مش مطابق للدفتر: «تيشيرت تجريبي بخيارات (سوريا)» (لازم 180، انعدّ 0)، «شامبو تجريبي — عرض الهدية (سوريا)» (لازم 150، انعدّ 0)، «صابون تجريبي بلا عروض (سوريا)» (لازم 100، انعدّ 0)، «كريم تجريبي (سوريا)» (لازم 300، انعدّ 10). اجرد هالمنتجات من «جرد المتاح» أول، وبعدين وزّع.","code":"NOT_EXACT","differing":[{"productId":"eaa91200-3e85-467a-b6b4-c8efb9af62da","name":"تيشيرت تجريبي بخيارات (سوريا)","sku":"AUD-SY-TSHIRT","onHand":180,"withCourier":0,"toPlace":180,"counted":0,"difference":-180,"perWarehouse":{"bfe96d01-fd94-4400-814e-23ec388a2707":0},"hasVariants":true},{"productId":"3b6c836c-
```


### 3.6 production intake with no warehouse in a placed store (expected WAREHOUSE_REQUIRED)

- Request: `POST /api/production` as admin@bioderma.com (2026-12-10T13:31:04.511Z)
- Body:

```json
{"productId":"24c1d517-f629-4c68-b81b-0a33a29d2277","batchNumber":"AUD-SY-B4-NOWH","quantityProduced":5,"manufacturingCost":10}
```

- Answer: **400**

```json
{"error":"هالمتجر موزّع على مخازن. اختار المخزن اللي دخلت عليه البضاعة.","errorAr":"هالمتجر موزّع على مخازن. اختار المخزن اللي دخلت عليه البضاعة.","code":"WAREHOUSE_REQUIRED"}
```


### 3.7 users door refuses the seed demo password (it has no capital letter) — the extra people were created with a temporary password and their hash then set to the demo password through Prisma

- Request: `POST /api/users` as admin@bioderma.com (2026-12-10T13:31:08.637Z)
- Body:

```json
{"name":"موظفة تأكيد تجريبية ٢","email":"agent2@audit.test","password":"[the demo password — not written]","role":"CONFIRMATION_AGENT","phone":"0790000202","countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9","ef034b39-b1c0-4f49-a5ac-ec2b26179b16"],"storeIds":[]}
```

- Answer: **400**

```json
{"error":"كلمة المرور ينقصها: حرف كبير (A-Z)"}
```


### 3.8 pieces refused on N4-variant-pieces-chosen (×2)

- Request: `PUT /api/orders/d209a447-6c2b-47b5-892b-a4aaa63cd898/pieces` as supervisor@bioderma.com (2026-12-10T13:33:40.729Z)
- Body:

```json
{"itemId":"6ad32031-f2d6-49da-acda-23e0daf27b21","units":["9018b2ee-9499-4a1d-9b28-925b4f1f0cf4","a697e23d-77a2-4e80-bc0f-06243b6f8e24"]}
```

- Answer: **403**

```json
{"error":"تعديل الطلب ليس من صلاحيّاتك.","code":"EDIT_FORBIDDEN"}
```


### 3.9 2 pieces sent for a 3-piece line (expected refusal; the order stays WITHOUT pieces)

- Request: `PUT /api/orders/74508a68-62dc-4e2b-8d25-782cbe9d6438/pieces` as admin@bioderma.com (2026-12-10T13:33:55.133Z)
- Body:

```json
{"itemId":"c4e87265-6195-454f-a480-fb7e8b539f91","units":["9018b2ee-9499-4a1d-9b28-925b4f1f0cf4","9018b2ee-9499-4a1d-9b28-925b4f1f0cf4"]}
```

- Answer: **400**

```json
{"error":"يرجى اختيار المقاس واللون لكل قطعة.","fieldErrors":{"units":"يرجى اختيار المقاس واللون لكل قطعة."}}
```


### 3.10 second pull while the first pulled order is untouched

- Request: `POST /api/confirmation/pull` as agent@bioderma.com (2026-12-10T13:34:42.492Z)
- Body:

```json
{}
```

- Answer: **409**

```json
{"error":"سجّل محاولة اتصال على الطلب ORD-2026-0001 قبل سحب طلب جديد.","code":"UNTOUCHED_ORDER","autoReleased":0,"orderId":"82793f2a-0e92-453f-a2fe-0a27ed690d10","orderNumber":"ORD-2026-0001"}
```

- Note: recorded as behaviour, not as a defect

### 3.11 postpone to a past date (expected refusal)

- Request: `POST /api/orders/c7a94b8a-5208-43e3-a9f3-d3d2fb4d0003/confirmation` as agent@bioderma.com (2026-12-10T13:34:43.340Z)
- Body:

```json
{"action":"schedule_follow_up","nextFollowUpAt":"2026-12-10T12:34:43.313Z","followUpReason":"POSTPONED","expectedVersion":3}
```

- Answer: **400**

```json
{"error":"موعد المتابعة يجب أن يكون في المستقبل"}
```


### 3.12 cancel tried by the agent on an order she does not hold (expected refusal)

- Request: `POST /api/orders/7c1a8de1-a0e1-47d4-979f-1eb3f94e1f7b/confirmation` as agent@bioderma.com (2026-12-10T13:34:43.516Z)
- Body:

```json
{"action":"cancel","note":"محاولة إلغاء من الموظفة","expectedVersion":1}
```

- Answer: **404**

```json
{"error":"الطلب غير موجود أو ليس بين يديك"}
```


### 3.13 cancel with a two-letter reason (expected refusal)

- Request: `POST /api/orders/7c1a8de1-a0e1-47d4-979f-1eb3f94e1f7b/confirmation` as admin@bioderma.com (2026-12-10T13:34:43.544Z)
- Body:

```json
{"action":"cancel","note":"لا","expectedVersion":1}
```

- Answer: **400**

```json
{"error":"الإلغاء يحتاج سبباً — خمسة أحرف على الأقل"}
```


### 3.14 agent confirms an order she holds with NO logged call (what the door says)

- Request: `POST /api/orders/fd992267-d48c-4b92-be28-edd1a56ee83a/confirmation` as agent@bioderma.com (2026-12-10T13:36:12.541Z)
- Body:

```json
{"action":"confirm","expectedVersion":2}
```

- Answer: **409**

```json
{"error":"اتصل بالزبون أول — أو اكبس «لا يرد»","errorAr":"اتصل بالزبون أول — أو اكبس «لا يرد»","code":"CONTACT_FIRST"}
```


### 3.15 confirm a variant order with NO pieces chosen (what the door says)

- Request: `POST /api/orders/df67a0c7-2336-40ab-a0b8-50b585d0a591/confirmation` as admin@bioderma.com (2026-12-10T13:36:12.750Z)
- Body:

```json
{"action":"confirm","expectedVersion":1}
```

- Answer: **409**

```json
{"error":"حددي المقاس واللون للقطع 1، 2","errorAr":"حددي المقاس واللون للقطع 1، 2","code":"VARIANT_REQUIRED"}
```


### 3.16 shipping transition → READY_FOR_SHIPPING: refused for warehouse@bioderma.com

- Request: `POST /api/orders/83f875ea-b65c-44d8-85a0-ec757bb9e1b2/shipping` as warehouse@bioderma.com (2026-12-10T13:36:14.089Z)
- Body:

```json
{"action":"transition","to":"READY_FOR_SHIPPING","expectedVersion":2}
```

- Answer: **403**

```json
{"error":"Forbidden: missing required permission orders.view","errorAr":"لا تملك صلاحية «عرض الطلبات». اطلبها من مدير النظام إن كانت من عملك."}
```


### 3.17 shipping transition → PACKING: refused for warehouse@bioderma.com

- Request: `POST /api/orders/83f875ea-b65c-44d8-85a0-ec757bb9e1b2/shipping` as warehouse@bioderma.com (2026-12-10T13:36:14.157Z)
- Body:

```json
{"action":"transition","to":"PACKING","expectedVersion":3}
```

- Answer: **403**

```json
{"error":"Forbidden: missing required permission orders.view","errorAr":"لا تملك صلاحية «عرض الطلبات». اطلبها من مدير النظام إن كانت من عملك."}
```


### 3.18 update_tracking: refused for warehouse@bioderma.com

- Request: `POST /api/orders/83f875ea-b65c-44d8-85a0-ec757bb9e1b2/shipping` as warehouse@bioderma.com (2026-12-10T13:36:14.223Z)
- Body:

```json
{"action":"update_tracking","trackingNumber":"AUD120260031","expectedVersion":4}
```

- Answer: **403**

```json
{"error":"Forbidden: missing required permission orders.view","errorAr":"لا تملك صلاحية «عرض الطلبات». اطلبها من مدير النظام إن كانت من عملك."}
```


### 3.19 shipment with no warehouse in a placed store (expected refusal)

- Request: `POST /api/ops/shipments` as shipping@bioderma.com (2026-12-10T13:36:15.955Z)
- Body:

```json
{"deliveryProviderId":"9dc2b4ad-df2c-4556-9521-4d9701bbaf07","orderIds":["0c7f2032-dd93-4090-90f2-aec28b23b3d9","5c68161d-8c43-466b-a4b4-0be2156727e6"],"acknowledgedOrderIds":["0c7f2032-dd93-4090-90f2-aec28b23b3d9","5c68161d-8c43-466b-a4b4-0be2156727e6"],"notes":"دفعة تجريبية أ — تُسلَّم للشركة"}
```

- Answer: **400**

```json
{"error":"هالمتجر موزّع على مخازن. اختار المخزن اللي طالعة منه الشحنة.","errorAr":"هالمتجر موزّع على مخازن. اختار المخزن اللي طالعة منه الشحنة.","code":"WAREHOUSE_REQUIRED"}
```


### 3.20 hand batch B-door to the courier: refused for shipping@bioderma.com

- Request: `PATCH /api/shipping-batches/ac4229af-8025-4353-a225-899c212008e2` as shipping@bioderma.com (2026-12-10T13:36:16.542Z)
- Body:

```json
{"status":"SHIPPED"}
```

- Answer: **409**

```json
{"error":"الدفعة بهالحالة أصلاً — يمكن حدا ضغط قبلك. حدّث الصفحة.","errorAr":"الدفعة بهالحالة أصلاً — يمكن حدا ضغط قبلك. حدّث الصفحة.","code":"BATCH_STEP_DONE"}
```


### 3.21 hand batch B-door to the courier: refused for admin@bioderma.com

- Request: `PATCH /api/shipping-batches/ac4229af-8025-4353-a225-899c212008e2` as admin@bioderma.com (2026-12-10T13:36:16.558Z)
- Body:

```json
{"status":"SHIPPED"}
```

- Answer: **409**

```json
{"error":"الدفعة بهالحالة أصلاً — يمكن حدا ضغط قبلك. حدّث الصفحة.","errorAr":"الدفعة بهالحالة أصلاً — يمكن حدا ضغط قبلك. حدّث الصفحة.","code":"BATCH_STEP_DONE"}
```


### 3.22 hand-over of B-door refused

- Request: `PATCH /api/shipping-batches/ac4229af-8025-4353-a225-899c212008e2` as admin@bioderma.com (2026-12-10T13:36:16.558Z)
- Body:

```json
{"status":"SHIPPED"}
```

- Answer: **409**

```json
{"error":"الدفعة بهالحالة أصلاً — يمكن حدا ضغط قبلك. حدّث الصفحة.","errorAr":"الدفعة بهالحالة أصلاً — يمكن حدا ضغط قبلك. حدّث الصفحة.","code":"BATCH_STEP_DONE"}
```


### 3.23 return received WITHOUT «counted and inspected» (expected refusal)

- Request: `POST /api/ops/returns` as warehouse@bioderma.com (2026-12-10T13:37:19.724Z)
- Body:

```json
{"orderId":"bd9d119d-1f7c-4136-949e-48b979d9314e","receivedQty":2,"damagedQty":0}
```

- Answer: **400**

```json
{"error":"يلزم إقرار العد والفحص قبل الاستلام"}
```


### 3.24 change request refused for agent@bioderma.com

- Request: `POST /api/orders/012ea4e4-2f66-4b35-9b16-2083fc6a1f8d/change-requests` as agent@bioderma.com (2026-12-10T13:37:19.850Z)
- Body:

```json
{"intent":"EDIT","changes":{"customerAddress":{"to":"شارع تجريبي جديد ٩٩، بناء ٣"},"quantity":{"to":2}},"reason":"الزبون طلب تغيير العنوان وزيادة قطعة (تجريبي)","blocking":true}
```

- Answer: **404**

```json
{"error":"Order not found","errorAr":"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة."}
```


### 3.25 change request refused for supervisor@bioderma.com

- Request: `POST /api/orders/012ea4e4-2f66-4b35-9b16-2083fc6a1f8d/change-requests` as supervisor@bioderma.com (2026-12-10T13:37:19.934Z)
- Body:

```json
{"intent":"EDIT","changes":{"customerAddress":{"to":"شارع تجريبي جديد ٩٩، بناء ٣"},"quantity":{"to":2}},"reason":"الزبون طلب تغيير العنوان وزيادة قطعة (تجريبي)","blocking":true}
```

- Answer: **409**

```json
{"error":"غيّرتِ عدد القطع بطلب تعديل مؤكَّد — لازم السعر الجديد للسطر ينكتب معه ويتأكد («تأكدت من السعر»)، ما بنحسبه عنك.","errorAr":"غيّرتِ عدد القطع بطلب تعديل مؤكَّد — لازم السعر الجديد للسطر ينكتب معه ويتأكد («تأكدت من السعر»)، ما بنحسبه عنك.","code":"PRICE_NOT_CONFIRMED"}
```


### 3.26 change request refused for admin@bioderma.com

- Request: `POST /api/orders/012ea4e4-2f66-4b35-9b16-2083fc6a1f8d/change-requests` as admin@bioderma.com (2026-12-10T13:37:20.017Z)
- Body:

```json
{"intent":"EDIT","changes":{"customerAddress":{"to":"شارع تجريبي جديد ٩٩، بناء ٣"},"quantity":{"to":2}},"reason":"الزبون طلب تغيير العنوان وزيادة قطعة (تجريبي)","blocking":true}
```

- Answer: **409**

```json
{"error":"غيّرتِ عدد القطع بطلب تعديل مؤكَّد — لازم السعر الجديد للسطر ينكتب معه ويتأكد («تأكدت من السعر»)، ما بنحسبه عنك.","errorAr":"غيّرتِ عدد القطع بطلب تعديل مؤكَّد — لازم السعر الجديد للسطر ينكتب معه ويتأكد («تأكدت من السعر»)، ما بنحسبه عنك.","code":"PRICE_NOT_CONFIRMED"}
```


### 3.27 note on N11-with-notes refused for sara@bioderma.com

- Request: `POST /api/orders/edbf857a-b204-49b3-bf09-a6a36b002a44/notes` as sara@bioderma.com (2026-12-10T13:37:20.054Z)
- Body:

```json
{"body":"ملاحظة متابعة تجريبية: الزبون يفضّل الاتصال بعد الخامسة.","kind":"follow_up"}
```

- Answer: **404**

```json
{"error":"Order not found or not assigned to you","errorAr":"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة."}
```


### 3.28 public order PUB2-sy-cream-no-offer refused

- Request: `POST /api/public/landing-pages/audit-sy-cream/orders` as (public visitor — no session) (2026-12-10T13:41:58.352Z)
- Body:

```json
{"full_name":"زبون تجريبي 52","phone":"0930000052","address":"شارع تجريبي 52، بناء ٥","city":"حلب"}
```

- Answer: **400**

```json
{"error":"يرجى التأكد من صحة بيانات الطلب.","fieldErrors":{"offerId":"يرجى اختيار أحد العروض."}}
```


### 3.29 public door probe — the same phone on the same page again, inside five minutes

- Request: `POST /api/public/landing-pages/audit-sy-cream/orders` as (public visitor — no session) (2026-12-10T13:41:58.583Z)
- Body:

```json
{"full_name":"زبون تجريبي 51","phone":"0930000051","address":"شارع تجريبي 51، بناء ٥","city":"دمشق","offerId":"b10f3d7d-5600-4986-b3b4-4e508fb2efb7"}
```

- Answer: **429**

```json
{"error":"تم استلام طلبك بالفعل. سنتواصل معك قريبًا"}
```

- Note: orders in the database before/after: 74 → 74

### 3.30 public door probe — a Jordanian-shaped phone on the Syrian page

- Request: `POST /api/public/landing-pages/audit-sy-cream/orders` as (public visitor — no session) (2026-12-10T13:41:58.599Z)
- Body:

```json
{"full_name":"زبون تجريبي 56","phone":"0790000056","address":"شارع تجريبي 56، بناء ٥","city":"دمشق"}
```

- Answer: **400**

```json
{"error":"يرجى التأكد من صحة بيانات الطلب.","fieldErrors":{"phone":"يرجى إدخال رقم هاتف سوري صحيح، أو رقم دولي كامل برمز بلده."}}
```

- Note: orders in the database before/after: 74 → 74

### 3.31 public door probe — a city that is not one of the store country's regions

- Request: `POST /api/public/landing-pages/audit-sy-cream/orders` as (public visitor — no session) (2026-12-10T13:41:58.614Z)
- Body:

```json
{"full_name":"زبون تجريبي 57","phone":"0930000057","address":"شارع تجريبي 57، بناء ٥","city":"عمّان"}
```

- Answer: **400**

```json
{"error":"يرجى التأكد من صحة بيانات الطلب.","fieldErrors":{"city":"يرجى اختيار المدينة من القائمة."}}
```

- Note: orders in the database before/after: 74 → 74

### 3.32 public door probe — an offer of ANOTHER product (the t-shirt's three-piece offer on the cream page)

- Request: `POST /api/public/landing-pages/audit-sy-cream/orders` as (public visitor — no session) (2026-12-10T13:41:58.637Z)
- Body:

```json
{"full_name":"زبون تجريبي 58","phone":"0930000058","address":"شارع تجريبي 58، بناء ٥","city":"حمص","offerId":"ce8d0351-1a4f-409e-9790-4fdc9e4c4cf0"}
```

- Answer: **400**

```json
{"error":"يرجى التأكد من صحة بيانات الطلب.","fieldErrors":{"offerId":"يرجى اختيار أحد العروض."}}
```

- Note: orders in the database before/after: 74 → 74

### 3.33 system key refused for the company admin

- Request: `POST /api/settings/system-tokens` as admin@bioderma.com (2026-12-10T13:43:03.697Z)
- Body:

```json
{"name":"مفتاح تجريبي — التدقيق","system":"replies","scopes":["products.read","orders.create","orders.read"],"days":1,"storeId":"78e44827-c75d-4ac0-97b9-18c4fd73be39"}
```

- Answer: **403**

```json
{"error":"Forbidden: missing required permission apps.tokens","errorAr":"لا تملك صلاحية «إصدار وإيقاف مفاتيح ربط الأنظمة الخارجية». اطلبها من مدير النظام إن كانت من عملك."}
```


### 3.34 v1 order with no Idempotency-Key (expected refusal)

- Request: `POST /api/v1/orders` as (system key «مفتاح تجريبي — التدقيق») (2026-12-10T13:43:03.847Z)
- Body:

```json
{"external_ref":"audit-v1-0001","source":"whatsapp","channel":"whatsapp","customer":{"name":"زبون تجريبي 61","phone":"0930000061","city":"دمشق","address":"شارع تجريبي 61، بناء ٥"},"items":[{"product_code":"AUD-SY-CREAM","quantity":2}],"notes":"طلب تجريبي من نظام خارجي (باب v1)"}
```

- Answer: **400**

```json
{"error":{"code":"IDEMPOTENCY_KEY_REQUIRED","message":"Idempotency-Key is required on every write","details":null},"request_id":"oms_67cc5755-2455-427b-9ffa-78883526e689"}
```


### 3.35 v1 order: the same Idempotency-Key with a different body (expected refusal)

- Request: `POST /api/v1/orders` as (system key «مفتاح تجريبي — التدقيق») (2026-12-10T13:43:03.957Z)
- Body:

```json
{"external_ref":"audit-v1-0001","source":"whatsapp","channel":"whatsapp","customer":{"name":"زبون تجريبي 61","phone":"0930000061","city":"دمشق","address":"شارع تجريبي 61، بناء ٥"},"items":[{"product_code":"AUD-SY-CREAM","quantity":2}],"notes":"جسم مختلف بنفس المفتاح"}
```

- Answer: **409**

```json
{"error":{"code":"IDEMPOTENCY_CONFLICT","message":"This Idempotency-Key was used for a different request body","details":null},"request_id":"oms_b4982659-6e6d-4d62-b164-1a6207401fb8"}
```


### 3.36 v1 order: a key bound to the SY store asks for a JO product code

- Request: `POST /api/v1/orders` as (system key «مفتاح تجريبي — التدقيق») (2026-12-10T13:43:03.971Z)
- Body:

```json
{"external_ref":"audit-v1-0002","source":"whatsapp","channel":"whatsapp","customer":{"name":"زبون تجريبي 62","phone":"0930000062","city":"دمشق","address":"شارع تجريبي 61، بناء ٥"},"items":[{"product_code":"AUD-JO-CREAM","quantity":1}],"notes":"طلب تجريبي من نظام خارجي (باب v1)"}
```

- Answer: **422**

```json
{"error":{"code":"PRODUCT_UNKNOWN","message":"One or more product_code values are not on sale","details":{"product_codes":["AUD-JO-CREAM"]}},"request_id":"oms_cfe6f251-a9fa-4578-b746-1376bd9cc009"}
```


### 3.37 probe — an order in the SY store for a product that belongs to the JO store

- Request: `POST /api/orders` as sara@bioderma.com (2026-12-10T13:43:32.325Z)
- Body:

```json
{"customerName":"زبون تجريبي 71","customerPhone":"0930000071","customerAddress":"شارع تجريبي 71","customerCity":"دمشق","regionId":"0a099edb-19aa-45c3-962c-af745b92e093","items":[{"productId":"a8d74994-5b9b-4053-a141-15814bc1e761","offerId":null,"quantity":1,"unitPrice":10}],"source":"Facebook Ads"}
```

- Answer: **200**

```json
{"success":true,"order":{"id":"665f7add-8cd0-49b1-a1e1-ce92126619de","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0060","customerId":"da0322f0-1db5-4659-b4c4-cb24640727b6","channelId":null,"campaignId":null,"deviceClass":null,"productId":"a8d74994-5b9b-4053-a141-15814bc1e761","offerId":null,"quantity":1,"sellingPrice":10,"shippingCost":0,"discountAmount":0,"totalAmount":10,"currency":"USD","createdById":"5422ae8b-79cf-41c9-af29-283c7b9a57a8","moderatorId":"5422ae8b-79cf-41c9-af29-283c7b9a57a8","assignedToId":null,"assignedAt":null,"claimedById":null,"claimedAt":null,"currentOwnerId":null,"lockedById":null,"lockedAt":null,"lockExpiresAt":null,"signatureStatus":"UNSIGNED","signedById":null,"signedAt":null,"signatureNote":null,"version":1,"productNameSnapshot":"كريم تجريبي — المسار الذهبي (الأردن)","productImageSnapshot":null,"status":"NEW","confirmationStatus"
```

- Note: the product's storeId is 7cd9d61b-e1a5-473b-8179-ceb5ab899e5e (the JO store is 7cd9d61b-e1a5-473b-8179-ceb5ab899e5e); the session's store is the SY store 78e44827-c75d-4ac0-97b9-18c4fd73be39

### 3.38 probe — a moderator types 0.03 for three pieces (the product's offers are 10 / 18 / 25, base price 10)

- Request: `POST /api/orders` as sara@bioderma.com (2026-12-10T13:43:32.491Z)
- Body:

```json
{"customerName":"زبون تجريبي 72","customerPhone":"0930000072","customerAddress":"شارع تجريبي 72","customerCity":"حلب","regionId":"4319a19c-7c04-419c-b7e2-7a3e2af7428f","items":[{"productId":"24c1d517-f629-4c68-b81b-0a33a29d2277","offerId":null,"quantity":3,"unitPrice":0.03}],"source":"Facebook Ads"}
```

- Answer: **200**

```json
{"success":true,"order":{"id":"1757e836-e304-4690-acb8-280eebbdef48","companyId":"fa88a721-f4b3-490c-baa7-dd82df3fb6c3","orderNumber":"SY1-2026-0061","customerId":"15eb2804-92f3-42d0-9dc0-2bfb5acbf164","channelId":null,"campaignId":null,"deviceClass":null,"productId":"24c1d517-f629-4c68-b81b-0a33a29d2277","offerId":null,"quantity":3,"sellingPrice":0.03,"shippingCost":0,"discountAmount":0,"totalAmount":0.03,"currency":"USD","createdById":"5422ae8b-79cf-41c9-af29-283c7b9a57a8","moderatorId":"5422ae8b-79cf-41c9-af29-283c7b9a57a8","assignedToId":null,"assignedAt":null,"claimedById":null,"claimedAt":null,"currentOwnerId":null,"lockedById":null,"lockedAt":null,"lockExpiresAt":null,"signatureStatus":"UNSIGNED","signedById":null,"signedAt":null,"signatureNote":null,"version":1,"productNameSnapshot":"كريم تجريبي (سوريا)","productImageSnapshot":null,"status":"NEW","confirmationStatus":"NEW","shipp
```


### 3.39 across the company wall — the first company's admin reads an order of the second company by id

- Request: `GET /api/orders/e11ab482-3db9-4ddd-ae7d-ddcf2bc2f1ff` as admin@bioderma.com (2026-12-10T13:45:14.627Z)
- Answer: **404**

```json
{"error":"Order not found","errorAr":"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة."}
```


### 3.40 across the company wall — the first company's admin reads the second company's product by id

- Request: `GET /api/products/7f48141e-dab3-41e8-b5eb-1e8901e1f4ea` as admin@bioderma.com (2026-12-10T13:45:14.627Z)
- Answer: **404**

```json
{"error":"المنتج غير موجود"}
```


### 3.41 across the company wall — the second company's admin reads an order of the first company by id

- Request: `GET /api/orders/89ab9100-f8a8-477b-ae68-e9c50d171f90` as other-admin@audit.test (2026-12-10T13:45:14.627Z)
- Answer: **404**

```json
{"error":"Order not found","errorAr":"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة."}
```


### 3.42 across the company wall — the second company's admin reads a product of the first company by id

- Request: `GET /api/products/24c1d517-f629-4c68-b81b-0a33a29d2277` as other-admin@audit.test (2026-12-10T13:45:14.627Z)
- Answer: **404**

```json
{"error":"المنتج غير موجود"}
```


### 3.43 across the company wall — the second company's admin asks for the first company's country and store as her context

- Request: `POST /api/context` as other-admin@audit.test (2026-12-10T13:45:14.627Z)
- Body:

```json
{"countryId":"ef034b39-b1c0-4f49-a5ac-ec2b26179b16","storeId":"78e44827-c75d-4ac0-97b9-18c4fd73be39"}
```

- Answer: **403**

```json
{"error":"Forbidden: country not accessible","errorAr":"هذا الإجراء ليس من صلاحياتك. راجع مدير النظام إن كان من عملك."}
```


### 3.44 across the company wall — the second company's admin lists orders (her own context restored first)

- Request: `GET /api/orders?limit=5` as other-admin@audit.test (2026-12-10T13:45:14.627Z)
- Answer: **200**

```json
{"orders":[{"id":"9515ed3f-b20d-42fc-a36b-22dad082f63c","companyId":"680dd767-c722-44f0-9590-bd1bc5904d32","orderNumber":"OTH-2026-0002","customerId":"0df11ed6-0ad8-4f3e-8965-de6f82d6997d","channelId":null,"campaignId":null,"deviceClass":null,"productId":"7f48141e-dab3-41e8-b5eb-1e8901e1f4ea","offerId":null,"quantity":2,"sellingPrice":30,"shippingCost":0,"discountAmount":0,"totalAmount":30,"currency":"JOD","createdById":"f68a632f-4380-4099-a82e-738868a13e98","moderatorId":null,"moderatorCommission":0,"assignedToId":null,"assignedAt":null,"claimedById":null,"claimedAt":null,"currentOwnerId":null,"lockedById":null,"lockedAt":null,"lockExpiresAt":null,"signatureStatus":"UNSIGNED","signedById":n
```


### 3.45 across the company wall — the second company's admin orders a product of the FIRST company

- Request: `POST /api/orders` as other-admin@audit.test (2026-12-10T13:45:14.627Z)
- Body:

```json
{"customerName":"زبون تجريبي — الشركة الثانية ٣","customerPhone":"0790000303","customerAddress":"شارع تجريبي 303","customerCity":"عمّان","regionId":"7a6e76db-dc17-485f-8dd6-3ebd1fe80516","items":[{"productId":"a8d74994-5b9b-4053-a141-15814bc1e761","offerId":null,"quantity":1,"unitPrice":10}],"source":"Facebook Ads"}
```

- Answer: **404**

```json
{"error":"أحد المنتجات غير موجود في شركتك"}
```


### 3.46 SUPER_ADMIN before / after the second company exists

- By: superadmin@salesflow.io (2026-12-10T13:45:14.627Z)
- Note: {"before":{"context":{"status":200,"resp":"{\"countries\":[{\"id\":\"e0040863-6f3e-4187-afca-6f8d415b6db9\",\"code\":\"JO\",\"name\":\"الأردن\",\"currencyCode\":\"JOD\",\"activeStores\":1},{\"id\":\"ef034b39-b1c0-4f49-a5ac-ec2b26179b16\",\"code\":\"SY\",\"name\":\"سوريا\",\"currencyCode\":\"USD\",\"activeStores\":1}],\"stores\":[{\"id\":\"78e44"},"setContext":{"status":200,"resp":"{\"selection\":{\"countryId\":\"ef034b39-b1c0-4f49-a5ac-ec2b26179b16\",\"storeId\":\"78e44827-c75d-4ac0-97b9-18c4fd73be39\"}}"},"products":{"status":200,"resp":"{\"products\":[{\"id\":\"33948e64-e1b3-4047-a299-278ff28a683a\",\"companyId\":\"fa88a721-f4b3-490c-baa7-dd82df3fb6c3\",\"storeId\":\"78e44827-c75d-4ac0-97b9-18c4fd73be39\",\"name\":\"صابون تجريبي بلا عروض (سوريا)\",\"nameEn\":null,\"sku\":\"AUD-SY-SOAP\",\"description\":\"منتج تجريبي لل"},"landingPages":{"status":200,"resp":"{\"landingPages\":[{\"id\":\"be329786-3d3d-4b16-82f8-88876cf25906\",\"companyId\":\"fa88a721-f4b3-490c-baa7-dd82df3fb6c3\",\"name\":\"صفحة التيشيرت التجريبي — سوريا\",\"slug\":\"audit-sy-tshirt\",\"htmlContent\":null,\"cssContent\":null,\"pageSettings\":null,\"builderMode\":\"BLOCKS\",\"t"},"users":{"status":200,"resp":"{\"users\":[{\"id\":\"7f807c4b-000f-4e76-a7e7-9cf5e3b1b98a\",\"name\":\"مدير الأردن فقط (تجريبي)\",\"email\":\"jo-only@audit.test\",\"role\":\"MANAGER\",\"status\":\"ACTIVE\",\"avatar\":null,\"phone\":\"0790000205\",\"createdAt\":\"2026-12-10T13:31:22.409Z\",\"lastLoginAt\":null,\"assignedById\""}},"after":{"context":{"status":200,"resp":"{\"countries\":[{\"id\":\"e0040863-6f3e-4187-afca-6f8d415b6db9\",\"code\":\"JO\",\"name\":\"الأردن\",\"currencyCode\":\"JOD\",\"activeStores\":1},{\"id\":\"ef034b39-b1c0-4f49-a5ac-ec2b26179b16\",\"code\":\"SY\",\"name\":\"سوريا\",\"currencyCode\":\"USD\",\"activeStores\":1}],\"stores\":[{\"id\":\"78e44"},"setContext":{"status":200,"resp":"{\"selection\":{\"countryId\":\"ef034b39-b1c0-4f49-a5ac-ec2b26179b16\",\"storeId\":\"78e44827-c75d-4ac0-97b9-18c4fd73be39\"}}"},"products":{"status":200,"resp":"{\"products\":[{\"id\":\"33948e64-e1b3-4047-a299-278ff28a683a\",\"companyId\":\"fa88a721-f4b3-490c-baa7-dd82df3fb6c3\",\"storeId\":\"78e44827-c75d-4ac0-97b9-18c4fd73be39\",\"name\":\"صابون تجريبي بلا عروض (سوريا)\",\"nameEn\":null,\"sku\":\"AUD-SY-SOAP\",\"description\":\"منتج تجريبي لل"},"landingPages":{"status":200,"resp":"{\"landingPages\":[{\"id\":\"be32978

### 3.47 SUPER_ADMIN with two companies — what was measured

- By: superadmin@salesflow.io (2026-12-10T13:45:30.460Z)
- Note: {"superAdminRows":[{"email":"superadmin@salesflow.io","companyId":null,"status":"ACTIVE"},{"email":"owner@audit.test","companyId":null,"status":"ACTIVE"}],"contextCountries":["JO:e0040863","SY:ef034b39"],"contextStores":["متجر سوريا التجريبي:78e44827"],"setContextToSecondCompany":{"status":403,"resp":"{\"error\":\"Forbidden: country not accessible\",\"errorAr\":\"هذا الإجراء ليس من صلاحياتك. راجع مدير النظام إن كان من عملك.\"}"},"readSecondCompanyOrder":{"status":404,"resp":"{\"error\":\"Order not found\",\"errorAr\":\"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة.\"}"},"readSecondCompanyOrderFromSyContext":{"status":404,"resp":"{\"error\":\"Order not found\",\"errorAr\":\"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة.\"}"},"usersListIncludesOtherAdmin":true,"usersListed":25}

### 3.48 a platform account (companyId null) creates a user while two companies exist

- Request: `POST /api/users` as superadmin@salesflow.io (2026-12-10T13:45:50.713Z)
- Body:

```json
{"name":"مستخدم تجريبي للقياس","email":"probe-user@audit.test","password":"[a random temporary password — not written]","role":"WAREHOUSE","phone":"0790000299","countryIds":["e0040863-6f3e-4187-afca-6f8d415b6db9"],"storeIds":[]}
```

- Answer: **500**

```json
{"error":"حدث خطأ داخلي","errorAr":"حدث خطأ داخلي. أعد المحاولة، وإن تكرّر أبلغ مدير النظام."}
```

- Note: user row afterwards: null

### 3.49 call-log door: a result that would move the order (expected refusal)

- Request: `POST /api/orders/173b27bc-feb1-4b70-a8d1-9e1a4e7f2a77/call-logs` as agent@bioderma.com (2026-12-10T13:47:40.834Z)
- Body:

```json
{"result":"NO_ANSWER","notes":"لا يرد (تجريبي)"}
```

- Answer: **409**

```json
{"error":"تغيير حالة الطلب من شاشة التأكيد — هون بينسجّل الاتصال بس.","errorAr":"تغيير حالة الطلب من شاشة التأكيد — هون بينسجّل الاتصال بس.","code":"USE_CONFIRMATION_DOOR"}
```


### Refused calls not listed above

- `GET /api/inventory/shelf` as admin@bioderma.com → **404** `{"error":"المخزن مش موجود. حدّث الصفحة.","errorAr":"المخزن مش موجود. حدّث الصفحة.","code":"WAREHOUSE_NOT_FOUND"}` — the call carried no warehouseId (a mistake of the script, not of the door).
- `GET /api/confirmation/queue/orders` as supervisor@bioderma.com → **400** `{"error":"سلة غير معروفة"}` — the call named no bucket (a mistake of the script).
- `POST /api/orders/:id/change-requests/preview` as agent@bioderma.com → **404** `{"error":"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة.","errorAr":"لا يوجد طلب بهذا المعرّف بين طلباتك. أعد تحميل القائمة."}` — body `{"intent":"EDIT","changes":{"customerAddress":{"to":"شارع تجريبي جديد ٩٩، بناء ٣"},"quantity":{"to":2}},"reason":"الزبون طلب تغيير العنوان وزيادة قطعة (تجريبي)","blocking":true}`

## 4. Facts read from the database, the app log and the golden path

### 4.1 Role templates against the permission catalogue

Read from `role_permissions` (system templates) against the 152 keys of `src/lib/permission-catalog.ts`; saved as `<scratch>/walk/permissions-facts.json`. The seeded accounts have `roleId null`, so each uses the template named by its role string.

- Keys per template: SUPER_ADMIN 89 · COMPANY_ADMIN 118 · MANAGER 76 · MODERATOR 33 · CONFIRMATION_AGENT 23 · FOLLOW_UP_AGENT 23 · DELIVERY_MANAGER 34 · SETTLEMENT_OFFICER 21 · ACCOUNTANT 28 · CONFIRMATION_SUPERVISOR 25 · WAREHOUSE 13 · TEAM_LEADER 22.
- COMPANY_ADMIN lacks 37 catalogue keys: `apps.manage`, `apps.tokens`, `categories.view`, `confirmation.pull`, `confirmation.work`, `finance.partners`, `inventory.count`, `inventory.count_approve`, `inventory.difference_approve`, `inventory.exit`, `inventory.exit_approve`, `inventory.transfer`, `inventory.transfer_abroad`, `inventory.transfer_receive`, `landing_pages.create`, `landing_pages.delete`, `landing_pages.edit`, `landing_pages.publish`, `landing_pages.view`, `ops.close_legacy`, `ops.edit_in_batch`, `ops.labels_any`, `ops.returns_receive_all`, `ops.undo_delivery`, `orders.edit_confirmed`, `payroll.pay`, `payroll.view`, `penalties.decide`, `penalties.view`, `products.change_cost`, `products.change_price`, `products.upload_images`, `storefront.domain`, `storefront.manage`, `storefront.publish`, `storefront.view`, `telegram.connect`.
- Held by no template at all (33): `apps.manage`, `apps.tokens`, `categories.view`, `finance.partners`, `inventory.count`, `inventory.count_approve`, `inventory.difference_approve`, `inventory.exit`, `inventory.exit_approve`, `inventory.transfer`, `inventory.transfer_abroad`, `inventory.transfer_receive`, `landing_pages.create`, `landing_pages.delete`, `landing_pages.edit`, `landing_pages.publish`, `landing_pages.view`, `ops.close_legacy`, `ops.edit_in_batch`, `ops.labels_any`, `ops.returns_receive_all`, `ops.undo_delivery`, `orders.edit_confirmed`, `payroll.pay`, `payroll.view`, `products.change_cost`, `products.change_price`, `products.upload_images`, `storefront.domain`, `storefront.manage`, `storefront.publish`, `storefront.view`, `telegram.connect`.
- Held by a template but absent from the catalogue (3): `confirmation.issues`, `confirmation.issues_correct`, `confirmation.raise_issue`.
- Who holds a few keys this scenario ran into: `landing_pages.create` → nobody; `landing_pages.view` → nobody; `apps.tokens` → nobody; `penalties.view` → ACCOUNTANT; `orders.view` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER, MODERATOR, CONFIRMATION_AGENT, FOLLOW_UP_AGENT, DELIVERY_MANAGER, SETTLEMENT_OFFICER, ACCOUNTANT, CONFIRMATION_SUPERVISOR, TEAM_LEADER; `orders.request_change` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER, MODERATOR, CONFIRMATION_AGENT, FOLLOW_UP_AGENT, DELIVERY_MANAGER, SETTLEMENT_OFFICER, ACCOUNTANT, CONFIRMATION_SUPERVISOR, TEAM_LEADER; `orders.change_price` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER, MODERATOR, CONFIRMATION_AGENT, FOLLOW_UP_AGENT, DELIVERY_MANAGER, CONFIRMATION_SUPERVISOR, WAREHOUSE; `orders.edit_confirmed` → nobody; `control.change_requests` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER, DELIVERY_MANAGER, CONFIRMATION_SUPERVISOR, TEAM_LEADER; `finance.closing_approve` → SUPER_ADMIN, COMPANY_ADMIN, ACCOUNTANT; `confirmation.pull` → CONFIRMATION_AGENT, FOLLOW_UP_AGENT; `confirmation.work` → CONFIRMATION_AGENT, FOLLOW_UP_AGENT, CONFIRMATION_SUPERVISOR, TEAM_LEADER; `orders.cancel` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER; `orders.unlock` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER; `orders.assign` → SUPER_ADMIN, COMPANY_ADMIN, MANAGER.

### 4.2 Stock, warehouses and placement

- The SY store was placed once through `POST /api/inventory/placement` (cream 250 → مخزن دمشق + 50 → مخزن حلب; t-shirt 180 → مخزن دمشق, 20 per size/colour; shampoo 150; soap 100). A placement whose counts did not equal the book was refused 409 first. After placement every stock door asked for a `warehouseId` (production 400 `WAREHOUSE_REQUIRED`, shipment 400 `WAREHOUSE_REQUIRED`).
- Stores with placement rows now (read from the database): SY sy1. The JO store was not placed by these scripts; its stock doors took no warehouse.
- A return counted back (RR1, 2 sound) went to مخزن دمشق through `POST /api/ops/returns` as warehouse@bioderma.com; without `countedAndInspected: true` the door answered 400 «يلزم إقرار العد والفحص قبل الاستلام».

### 4.3 The golden path

Command (from the repo, after `source env.sh`): `GOLDEN_BASE=http://localhost:3100 GOLDEN_EMAIL=admin@bioderma.com GOLDEN_PASSWORD="${SEED_DEMO_PASSWORD}" npx tsx scripts/golden-path.ts`. Two earlier starts stopped at sign-in with 429 (the login limiter, used up by these scripts' own sign-ins); the third run finished with exit 0. It walked the JO store through the page `audit-jo-cream`: MAIN=ORD-2026-0003 · PARTIAL=ORD-2026-0004 · DISCOUNT=ORD-2026-0005 · FREE_DELIVERY=ORD-2026-0006 · RETURN_FEE=ORD-2026-0007 · BUNDLE_FREE=ORD-2026-0008 · UNLISTED=ORD-2026-0009 · BY_STATEMENT=ORD-2026-0010.

Its «خلل» lines, as printed:

- · ١٢ · اعتماد الإغلاق من شخص آخر رُفض أيضاً (403): {"error":"Forbidden: missing required permission finance.closing_approve","errorAr":"لا تملك صلاحية «اعتماد الإغلاق اليومي». اطلبها من مدير النظام إن كانت من عملك."}
- · ١٣ · تقرير الربح أضاف 0 والطلبات التي مشت تقول 100 — الفرق -100 بين الدفتر والتقرير
- · ١٣ · تقرير الربح يسجّل 9 إيراداً زائداً: التسليم الجزئي يبقى collectedAmount فيه null (الباب لا يكتبه، والكشف لم يطابقه فلم يكتبه)، فـ analytics.ts يسقط إلى totalAmount — وهو ثمن بنودٍ أعادها العميل. وكلفةُ البضاعة تبقى كلفةَ الطلب كلِّه كذلك، مع أنّ الوحدة المرفوضة رجعت إلى الرف بإيصال مرتجع.

It also left: BATCH-2026-0001 (status READY), the user `golden.path.approver@osm.local` (WAREHOUSE), the offer «قطعتان بحسم ٣ — طلب كسر (المسار الذهبي)», a commission rule, a courier statement, two wallet receipts and a daily closing that is not approved. The full text is in `golden.log`.

### 4.4 Lines read in the code while preparing a call

- `src/app/api/orders/route.ts:408` looks the products of a new order up with `where: { id: { in: productIds }, companyId }` — the lookup behind PROBE-A in §1.11 (exercised: 200).
- `src/app/api/ops/shipments/route.ts:370` looks the courier up with `where: { id: deliveryProviderId, companyId }`. Not exercised with a courier of another store.
- `src/app/api/delivery-providers/route.ts:82-84` and `:132-134`: both `catch` blocks answer `{ error: 'حدث خطأ داخلي' }` with status 400. Not triggered by any call here.

## 5. What was not built, or was built another way

- **The Telegram order door** — not walked: it takes messages from a connected Telegram bot, and nothing outside this machine was contacted.
- **The second company** — no door creates a company (`POST /api/auth/register` makes a PENDING_USER with no company and is shut unless self sign-up is on), so the company, its country, store, two regions, its admin and the admin's country access are direct Prisma writes (`p11-second-company.mjs`); its category, product, stock and two orders went through the doors as other-admin@audit.test.
- **The four extra people** — created through `POST /api/users` with a random temporary password; the demo password's hash was then written through Prisma (the door refuses that password).
- **A gift offer with freeQuantity > 0** — one row written directly on AUD-JO-CREAM («2 + 1 هدية — صف بالشكل القديم (كتابة مباشرة)»); the offers door stores «2 + 1 هدية» as quantity 3 (AUD-SY-SHAMPOO).
- **Landing pages** — created and published by superadmin@salesflow.io, because no role template holds `landing_pages.*`. No role template was changed.
- **finance@bioderma.com's access to SY** — set by superadmin@salesflow.io (admin@ was refused).
- **A public order with no offer** (PUB2) — refused by the door, so it does not exist.
- **TR1** was meant to stay on an open trolley and went out with BATCH-2026-0002; **TR2** (SY1-2026-0048, BATCH-2026-0004, READY) is the open-trolley order.
- **CR1** was meant to carry a pending request; the door decided it on the spot (stored APPROVED, not applied). **CR2** (SY1-2026-0056) carries the PENDING one.
- **A measurement that left nothing behind:** `probe-user@audit.test` was not created (the door answered 500).

## 6. Data in the same database that is not this scenario's

- Accounts made by other auditors while this ran, never used by these scripts: owner@audit.test (SUPER_ADMIN), walk-admin@audit.test (COMPANY_ADMIN), walk-admin2@audit.test (COMPANY_ADMIN), walk-agent@audit.test (CONFIRMATION_AGENT), walk-agent2@audit.test (CONFIRMATION_AGENT), walk-finance@audit.test (ACCOUNTANT), walk-manager@audit.test (MANAGER), walk-moderator@audit.test (MODERATOR), walk-settlement@audit.test (SETTLEMENT_OFFICER), walk-shipping@audit.test (DELIVERY_MANAGER), walk-supervisor@audit.test (CONFIRMATION_SUPERVISOR), walk-warehouse@audit.test (WAREHOUSE).
- 30 orders in the SY store created by those accounts (walk-admin2@audit.test, walk-moderator@audit.test): 0001, 0002, 0003, 0004, 0005, 0040, 0041, 0042, 0043, 0044, 0045, 0046, 0047, 0049, 0050, 0051, 0052, 0053, 0054, 0055, 0062, 0063, 0064, 0065, 0066, 0067, 0068, 0069, 0070, 0071 (SY1-2026-…). They sit in the same queue as the scenario's NEW orders; SY1-2026-0001 … 0005 are older than every scenario order. Listed in `manifest.json → otherOrders`; none was touched.
- Seed orders: ORD-2026-0001 (pulled by agent@bioderma.com in §1.7, IN_PROGRESS, in the manifest as JO-PULLED-seed) and ORD-2026-0002 (NEW, untouched).

## 7. Counts when this file was written


```json
{
 "note": "confirmationStatus (· shippingStatus when it left NOT_READY); read from the database when this file was written",
 "scenarioSY": {
  "NEW": 19,
  "NO_ANSWER": 2,
  "POSTPONED": 2,
  "REJECTED": 1,
  "CANCELLED": 3,
  "CONFIRMED": 5,
  "CONFIRMED · SHIPPED": 3,
  "CONFIRMED · DELIVERED": 2,
  "CONFIRMED · PARTIALLY_DELIVERED": 1,
  "CONFIRMED · RETURNED": 2,
  "CONFIRMED · READY_FOR_PICKUP": 1
 },
 "scenarioJO": {
  "NEW": 5,
  "CONFIRMED": 1,
  "IN_PROGRESS": 1
 },
 "goldenPathJO": {
  "CONFIRMED · DELIVERED": 5,
  "CONFIRMED · PARTIALLY_DELIVERED": 1,
  "CONFIRMED · RETURNED": 1,
  "CONFIRMED · SHIPPED": 1
 },
 "secondCompany": {
  "NEW": 2
 },
 "othersNotThisScenario": {
  "NEW": 23,
  "IN_PROGRESS": 2,
  "CONFIRMED": 6
 },
 "allOrdersInDatabase": 89
}
```
