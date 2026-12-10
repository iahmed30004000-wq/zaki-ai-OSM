# Findings — Storefront and landing pages

Part of [01-findings.md](../01-findings.md) (the method, the severity scale and the index of all 136 findings are there). This file: **12 findings** — 1 عالي · 8 متوسط · 3 منخفض. Each is closed by one step of [02-fix-plan.md](../02-fix-plan.md).

| ID | Sev. | Finding | Proof | Fix |
|---|---|---|---|---|
| [A-097](#a-097) | عالي | A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active | run in the local app + failing test | [F-32](../02-fix-plan.md#f-32) |
| [A-098](#a-098) | متوسط | An order loses its campaign whenever it is not sent from the very address the ad opened | failing test | [F-41](../02-fix-plan.md#f-41) |
| [A-099](#a-099) | متوسط | The receipt after the order prints the page's price, not the amount the order was taken at | failing test | [F-32](../02-fix-plan.md#f-32) |
| [A-100](#a-100) | متوسط | One withdrawn product (or one ended offer) locks the whole cart, and the page cannot say which line | failing test | [F-42](../02-fix-plan.md#f-42) |
| [A-101](#a-101) | متوسط | «إلغاء النشر» on the page's own screen takes a live page down with one press and no question | failing test | [F-43](../02-fix-plan.md#f-43) |
| [A-102](#a-102) | متوسط | The editor calls text typed during a save «saved», and it has no guard on leaving | failing test | [F-43](../02-fix-plan.md#f-43) |
| [A-103](#a-103) | متوسط | Changing the slug of a published page kills the old address, and the screen only says «تم الحفظ» | code read (independently re-read: confirmed) | [F-43](../02-fix-plan.md#f-43) |
| [A-104](#a-104) | متوسط | A lost or slow answer turns a taken order into an error on retry: no receipt, no Purchase, the cart stays full | code read (independently re-read: confirmed) | [F-32](../02-fix-plan.md#f-32) |
| [A-105](#a-105) | متوسط | Public images are resized on every request: no stored variant, no ETag, no limit | code read (independently re-read: confirmed) | [F-44](../02-fix-plan.md#f-44) |
| [A-106](#a-106) | منخفض | The cached landing page can stay stale for longer than «a minute», and some changes never refresh it | code read (independently re-read: confirmed) | [F-44](../02-fix-plan.md#f-44) |
| [A-107](#a-107) | منخفض | The shelf's «من …» price ignores the offer's discount, so it differs from what the door charges | failing test | [F-42](../02-fix-plan.md#f-42) |
| [A-108](#a-108) | منخفض | The landing-pages list shows the newest 100 pages of a store and says nothing about the rest | code read (independently re-read: confirmed) | [F-43](../02-fix-plan.md#f-43) |

---

<a id="a-097"></a>
## A-097 — A published landing page keeps taking orders for a product set «غير نشط» or «نفد المخزون», and for a store that is not active

| | |
|---|---|
| Severity | **عالي** (high) |
| Area | Storefront and landing pages |
| Class | logic (stock) |
| Proof | run in the local app + failing test |
| Closed by | [F-32](../02-fix-plan.md#f-32) |
| Found as | `storefront-02` · `intake-10` (found by more than one auditor, merged) |

*Title as the auditor wrote it:* The landing-page door takes orders for a product set «غير نشط» or «نفد المخزون»

**Where**

- `src/app/api/public/landing-pages/[slug]/orders/route.ts:87-92` — `db.landingPage.findFirst({ where: { slug, isPublished: true }, … product: { select: { id: true, basePrice: true, name: true, image: true } }` (no `status`), `:108` only `if (!lp.store || !lp.productId || !lp.product)`, `:128` `products: [lp.product]`. The store's `status` is not asked either.
- `src/lib/public-order.ts` — no product-status check anywhere in the door (its only «هذا المنتج غير متاح للطلب حاليًا», `:507`, is for a basket worth 0).
- `src/components/landing/LandingPageView.tsx` — the page's own product is read without `status`; the page and form are drawn as before (`status: 'ACTIVE'` is asked only of the after-order recommendations, `:104`).
- The other three public doors refuse: `src/app/api/public/stores/[store]/products/[sku]/orders/route.ts:91` (`status: 'ACTIVE', basePrice: { gt: 0 }`), `…/stores/[store]/quote/route.ts:153` and the cart door (same filter), `src/lib/v1/landing-door.ts:381` (`p.status !== 'ACTIVE' || p.store.status !== 'ACTIVE'`, pinned by `src/lib/v1/the-landing-door.test.ts:236` «refuses a paused store or a retired product before anything is written»).

**What happens**

a product the seller withdrew (`INACTIVE`) or marked out of stock (`OUT_OF_STOCK`) keeps selling through every published landing page that names it; the order is created `NEW` and reaches the confirmation queue. The shop's own door for the same product answers 404 at the same moment.

**What should happen**

one rule on all doors — a product that is not `ACTIVE` takes no order (or, if the owner wants «نفد المخزون» to keep taking orders, the same on all doors — «قرار لأحمد» 1).

**Steps to reproduce**

1. «المنتجات» → edit a product that has a published landing page → status «نفد المخزون» (or «غير نشط») → save. 2. Open `/lp/<slug>`: page and order form unchanged. 3. `POST /api/public/landing-pages/<slug>/orders` with a valid body (name «زبون تجريبي», phone `0790000001`, city, address) → `200 { success: true, orderNumber }`. 4. `POST /api/public/stores/<store>/products/<sku>/orders` with the same body → `404`.

**Proof**

test-proof — [`storefront/the-landing-door-refuses-a-withdrawn-product.test.ts.md`](../proofs/storefront/the-landing-door-refuses-a-withdrawn-product.test.ts.md) (real route; the DB fake honours a `product.status` filter if the route sends one; `createPublicOrder` mocked to see whether the door was reached; the ACTIVE control passes).
```
Tests  2 failed | 1 passed (3)
× a product set «غير نشط» is refused before anything is written
  AssertionError: الباب استلم طلب على منتج «غير نشط»: expected "vi.fn()" to not be called at all, but actually been called 1 times
× a product set «نفد المخزون» is refused before anything is written
  AssertionError: الباب استلم طلب على منتج «نفد المخزون»: expected "vi.fn()" to not be called at all, but actually been called 1 times
```

**Who is hurt**

girls confirm an order that cannot be shipped; the customer reads «تم تسجيل طلبك بنجاح» for goods the seller withdrew; ad money keeps flowing to a page that should have stopped. Stock itself is not corrupted (the door reserves nothing).

**Confidence** — high (route read in full, door grepped for `status`); a run against a real database row would raise it further.

**Backlog** — none found.

**Also found as `intake-10`** — *a published landing page of this system keeps taking orders for a product marked «غير نشط» or «نفد المخزون», and for a store that is not active*

- Where: - `src/app/api/public/landing-pages/[slug]/orders/route.ts:87-110` — the page is read by `{ slug, isPublished: true }`; `product: { select: { id: true, basePrice: true, name: true, image: true } }` (no status), the store without its status; then `createPublicOrder`, which never asks either
  - the other doors of the same product: `public/stores/[store]/products/[sku]/orders/route.ts:91` and `public/stores/[store]/orders/route.ts:124-125` (`status: 'ACTIVE'`, `basePrice: { gt: 0 }`) · `src/lib/v1/landing-door.ts:381` `if (!p?.store || p.status !== 'ACTIVE' || p.store.status !== 'ACTIVE') return null;`
  - the status is a person's choice, not a stock count: `src/components/products/ProductEditDialog.tsx:162`, `src/components/screens/ProductsScreen.tsx:741`; `src/lib/product-status.ts` «a withdrawn product»; nothing unpublishes the page when the status changes
- What that auditor saw: somebody sets a product to «غير نشط» or «نفد المخزون»; the storefront and the Zaki Pages door stop selling it at once; its published page goes on creating orders.
- Proof: test-proof — [`intake/a-page-of-a-withdrawn-product-takes-no-order.test.ts.md`](../proofs/intake/a-page-of-a-withdrawn-product-takes-no-order.test.ts.md) (the real route; the order engine is a counter), 3 failed | 1 passed:
  ```
  pass CONTROL: of an ACTIVE product in an ACTIVE store hands the order to the engine
  FAIL of a product the owner made «غير نشط» takes no order
  FAIL of a product marked «نفد المخزون» takes no order
  FAIL of a store that is not ACTIVE takes no order
       AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times          (:67)
  ```

**Lead's note** — Proven by the lead in the running app ([`runtime/sf02.mjs.md`](../proofs/runtime/sf02.mjs.md)): the product was set INACTIVE, then OUT_OF_STOCK, through `PATCH /api/products/:id` (200, stored); `GET /lp/<slug>` still answered 200 and `POST /api/public/landing-pages/<slug>/orders` answered 200 twice (orders SY1-2026-0076 and SY1-2026-0077 were created); the store's own cart door refused the same product with «لم يعد أيٌّ من منتجات السلة متاحاً» (400).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-32](../02-fix-plan.md#f-32))

*`storefront-02`* — rule — the product's status is asked by every public door, in the door's own read. Code — add `status` to the product (and store) select in `landing-pages/[slug]/orders/route.ts:87-104` and refuse 409 with the door's existing sentence; in `LandingPageView.tsx` draw the form closed with the same sentence when the product is not `ACTIVE`. Tests — the two failing cases; `src/lib/v1/the-landing-door.test.ts` stays green. Risk — a page whose product is marked «نفد المخزون» stops converting at once (the owner's call which statuses stop the sale). Migration: no. Order creation: yes, a refusal is added (fixed blocker «order creation changed» — needs the owner's go). Money/customer-data: no.

*`intake-10`* — - rule: the page's door refuses with the sentence it already has (`:109` «هذه الصفحة لا تقبل الطلبات حاليًا», 409) when the product or the store is not ACTIVE.
- code: that route only — add `status` to both selects and one condition. The page itself (`src/app/lp/**`) is the storefront agent's.
- tests that must fail before and pass after: the file above.
- risk: an owner who keeps a page selling on purpose while the product is «نفد المخزون» would lose those orders — so his word comes first.
- migration: no · money/stock/customer-data: no.

---

<a id="a-098"></a>
## A-098 — An order loses its campaign whenever it is not sent from the very address the ad opened

| | |
|---|---|
| Severity | **متوسط** (medium) — the area auditor proposed عالي; see the lead's note |
| Area | Storefront and landing pages |
| Class | logic |
| Proof | failing test |
| Closed by | [F-41](../02-fix-plan.md#f-41) |
| Found as | `storefront-03` |

**Where**

- `src/components/landing/OrderForm.tsx:246-265` — the note says «From the URL if it is still there, otherwise from where it was put the first time it was seen»; the code is `campaignCode()` and its ONLY caller is the submit, `:491` `campaign: campaignCode(),`. Nothing stores the code when the page is opened.
- `src/components/storefront/CheckoutForm.tsx:104-108` — `body: JSON.stringify({ ...values, items: cartToOrderItems(cart.lines) })` — no `campaign` key.
- The server is ready: `src/app/api/public/stores/[store]/orders/route.ts:149` `resolveCampaign(store.companyId, store.id, (raw as { campaign?: unknown } | null)?.campaign)`.
- In-shop links carry no code: `src/components/storefront/ProductCard.tsx:100` `href={`/s/${slug}/p/${encodeURIComponent(product.handle)}`}`.
- The intent, `src/app/s/[store]/page.tsx:30-31`: «a redirect lost the ?c= campaign code, and with it the credit for every sale an ad brought».

**What happens**

(a) every cart order (`/s/<store>/checkout`) is created with no campaign, whatever link brought the visitor; (b) a visitor whose ad opened `/s/<store>?c=CODE` (the shop's home or shelf) and who orders from a product page `/s/<store>/p/<sku>` sends an empty code — session storage was never written. Only an order sent from a URL that still carries `?c=` is credited.

**What should happen**

the code seen on arrival is kept for the visit at first sight and sent with every order of that visit, from the single-product form and from the cart.

**Steps to reproduce**

1. Open `/s/<store>?c=SPRING1` (a multi-product shop). 2. Click a product → `/s/<store>/p/<sku>`. 3. Order from the form → request body has `"campaign":""`. 4. Or add to the cart → `/s/<store>/checkout` → the request body has no `campaign` key. In both cases `Order.campaignId` is null.

**Proof**

test-proof, two files. [`storefront/a-cart-order-carries-the-campaign-that-brought-it.test.tsx.md`](../proofs/storefront/a-cart-order-carries-the-campaign-that-brought-it.test.tsx.md) (real `CheckoutForm` + `useCart`):
```
Tests  1 failed (1)
× is sent with the campaign code the shopper arrived with
  AssertionError: طلب السلة طلع بلا رمز الحملة: ["full_name","phone","city","address","items"]: expected undefined to be 'SPRING1'
```
[`storefront/an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx.md`](../proofs/storefront/an-order-one-page-after-the-ad-still-carries-its-campaign.test.tsx.md) (real `OrderForm`; the control — ordering on the address the ad opened — passes):
```
Tests  1 failed | 1 passed (2)
× ordering one page later — the ad opened the store, she ordered from another product — still carries the code
  AssertionError: الطلب طلع بلا رمز الحملة اللي جابت الزبونة: expected '' to be 'SPRING1'
```

**Who is hurt**

owner / media buyer — campaign reports under-count orders and revenue for shops with many products; a winning ad looks like a losing one. The size depends on how many ads point at a shop's home/shelf and on the share of cart orders (not measured — no production data read).

**Confidence** — high on the mechanism (two failing tests); low on the size of the effect.

**Backlog** — none found.

**Lead's note** — The auditor proposed عالي. The lead graded it متوسط: no order, money or stock is wrong — the order is taken; what is lost is its campaign, so the campaign reports and the conversion feed are short.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-41](../02-fix-plan.md#f-41))

rule — the code is remembered when it is first seen, not when an order is sent. Code — move `campaignCode` to a shared module (e.g. `src/lib/campaign-code.ts`); call it once on mount from the public shell (`StorefrontShell` client piece / `BrowserVisit`); add `campaign: campaignCode()` to `CheckoutForm.tsx:107`. Tests — the two failing cases; `src/components/storefront/the-store-reports-its-sale.test.tsx` stays green. Risk — low (attribution only). Migration: no. Order creation: only the `campaignId` of new orders, through the existing `resolveCampaign`. Money/stock/customer-data: no.

---

<a id="a-099"></a>
## A-099 — The receipt after the order prints the page's price, not the amount the order was taken at

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | money (display) |
| Proof | failing test |
| Closed by | [F-32](../02-fix-plan.md#f-32) |
| Found as | `storefront-04` |

**Where**

`src/lib/public-order.ts:916` (the door answers `total: Number(order.totalAmount)`, its own arithmetic) · `src/components/landing/OrderForm.tsx:526-552` (on success the answer's `total` feeds the pixel only, then `setTotals(null);`) · `:951` `{fmt(state === 'success' && totals ? totals.total : offer ? offer.price : basePrice)} {currency}` · `:962` «تدفعه عند الاستلام».

**What happens**

the page holds the price it was rendered with. If the seller edits the bundle's price (offers are edited in place), or the page is an old tab or a cached copy (A-106), the order is created at the NEW price and the receipt states the OLD one under «تدفعه عند الاستلام». The customer is told nowhere.

**What should happen**

after the order every figure on the receipt is the door's answer; a change is said in one line.

**Steps to reproduce**

1. Open `/lp/<slug>` (bundle at 22). 2. In another window the seller changes the bundle to 25 and saves. 3. Submit from the first window. 4. The order is written with total 25; the page shows «طلبك · 22 JOD · تدفعه عند الاستلام».

**Proof**

test-proof — [`storefront/the-receipt-says-what-the-order-was-taken-at.test.tsx.md`](../proofs/storefront/the-receipt-says-what-the-order-was-taken-at.test.tsx.md) (real `OrderForm`; control passes).
```
Tests  1 failed | 1 passed (2)
× the receipt after the order > states the total the door answered with when the price changed after the page was opened
  AssertionError: الإيصال بيقول سعر الصفحة القديم، والطلب انكتب بسعر تاني: expected '22 JOD' to be '25 JOD'
```

**Who is hurt**

customer and girls — a written amount that the confirmation call and the courier then contradict; a refusal at the door costs a delivery. The order's own money is right (the server price wins).

**Confidence** — high.

**Backlog** — none found. Related and known: RV559 (delivery fee not in the shown amount), RV265 (`fmt` prints 2 decimals for JOD).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-32](../02-fix-plan.md#f-32))

rule — the receipt is the server's. Code — `OrderForm.tsx:552` keep the answer (`setTotals({ total: json.total, … })` or a `placedTotal` state) and draw `:951` from it; when it differs from the figure shown before the press, add one line. Whether to REFUSE instead is «قرار لأحمد» 2. Tests — the failing case; `src/components/landing/the-order-form-reads-like-a-youcan-form.test.tsx` stays green. Risk: low. Migration: no. Money arithmetic: unchanged (display only). Customer-data: no.

---

<a id="a-100"></a>
## A-100 — One withdrawn product (or one ended offer) locks the whole cart, and the page cannot say which line

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-42](../02-fix-plan.md#f-42) |
| Found as | `storefront-05` |

**Where**

`src/lib/public-order.ts:146` `return { ok: false, fieldErrors: { items: 'أحد المنتجات لم يعد متاحاً. أعد تحميل الصفحة.' } };` (`:160`, `:164` «يرجى اختيار أحد العروض.») — no product or offer id · `src/app/api/public/stores/[store]/quote/route.ts:153` (`status: 'ACTIVE'`), `:172` `{ error: Object.values(resolved.fieldErrors)[0] ?? 'تعذّر تسعير السلة' }` → 400 · `src/components/storefront/useCart.ts:104-119` (on a refusal `setQuote(null); setError(body.error)`; names and prices of ALL lines come from the quote) · `src/components/storefront/CartView.tsx` (no quote → every line «…», total «—», «إتمام الطلب» stays). The cart is in `localStorage` (`zaki.cart.<slug>`) with no expiry, so «أعد تحميل الصفحة» sends the same lines again.

**What happens**

the shopper sees nameless lines («…» · «الكمية» · «إزالة»), the sentence «أحد المنتجات لم يعد متاحاً. أعد تحميل الصفحة.», and no way to know which line to remove; reloading changes nothing; checkout is refused the same way.

**What should happen**

the gone line is named and removable (or dropped with a notice) and the rest stays orderable.

**Steps to reproduce**

1. Put two products in the cart. 2. The seller sets one «غير نشط» (or its chosen offer ends). 3. Open `/s/<store>/cart` → `POST /api/public/stores/<store>/quote` answers `400 {"error":"أحد المنتجات لم يعد متاحاً. أعد تحميل الصفحة."}` → both lines are drawn «…».

**Proof**

test-proof — [`storefront/one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx.md`](../proofs/storefront/one-withdrawn-product-does-not-lock-the-whole-cart.test.tsx.md) (real quote route, real `resolvePublicLines`, real `useCart` + `CartView`; the control with two live products passes).
```
Tests  2 failed | 1 passed (3)
× the door says WHICH line is gone, so the page can act on it
  AssertionError: الجواب ما بيسمّي السطر اللي راح: {"error":"أحد المنتجات لم يعد متاحاً. أعد تحميل الصفحة."}: expected … to contain 'p-gone'
× the cart page still names the line that can be bought
  AssertionError: السلة ما بتسمّي ولا سطر — كل الأسطر «…»: …الكميةإزالة……الكميةإزالة…أحد المنتجات لم يعد متاحاً. أعد تحميل الصفحة.المجموع—الدفع عند الاستلام — لا شيء يُدفع الآن.إتمام الطلب: expected null not to be null
```

**Who is hurt**

customer — a returning shopper with an old basket cannot buy; the shop loses the order silently.

**Confidence** — high.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-42](../02-fix-plan.md#f-42))

rule — a refusal about one line names that line. Code — `resolvePublicLines` returns `gone: [{ productId, offerId }]`; `quote/route.ts:170-173` passes it; `useCart` keeps each line's name from the moment it was added and marks the gone one; `CartView` draws «لم يعد متاحاً — إزالة» and prices the rest. Tests — the two failing cases; `src/components/storefront/the-cart-checkout-asks-what-the-shop-asks.test.tsx` stays green. Risk: low. Migration: no. Order creation: no (the order door keeps refusing). Money: no.

---

<a id="a-101"></a>
## A-101 — «إلغاء النشر» on the page's own screen takes a live page down with one press and no question

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | frontend |
| Proof | failing test |
| Closed by | [F-43](../02-fix-plan.md#f-43) |
| Found as | `storefront-06` |

**Where**

`src/lib/landing-publish.ts:1-23` (the rule: «النشر بتأكيد» … «COMING DOWN IS THE PRESS THAT NEEDS THE QUESTION MORE» … «ONE SOURCE FOR BOTH BUTTONS») · `src/components/screens/LandingPagesScreen.tsx:162` (the list asks: `if (!(await confirm(publishQuestion(!lp.isPublished, publicUrl(lp))))) return;`) · `src/components/screens/LandingPageEditorScreen.tsx:519` (the editor asks) · `src/components/screens/LandingPageDetailScreen.tsx:148-157` — the third button does not: `await crmApi(`/api/landing-pages/${lpId}`, { method: 'PATCH', body: JSON.stringify({ isPublished: !lp.isPublished }) });` (label `:308` `{lp.isPublished ? 'إلغاء النشر' : 'نشر الصفحة'}`).

**What happens**

on `/store/landing-pages/<id>` one press of «إلغاء النشر» sends the PATCH; every ad pointing at the page lands on «غير موجود» until somebody notices. «نشر الصفحة» publishes with one press too.

**What should happen**

the same question as the other two buttons (the body that names the address and the paid clicks).

**Steps to reproduce**

1. Open `/store/landing-pages/<id>` of a published page. 2. Press «إلغاء النشر». 3. No dialog; the badge turns «مسودة».

**Proof**

test-proof — [`storefront/the-page-screen-asks-before-taking-a-live-page-down.test.tsx.md`](../proofs/storefront/the-page-screen-asks-before-taking-a-live-page-down.test.tsx.md) (real screen inside the real `ConfirmProvider`).
```
Tests  1 failed (1)
× sends nothing until the seller has answered the question
  AssertionError: الصفحة انسحبت من النشر بكبسة وحدة بلا سؤال: expected [ Array(1) ] to deeply equal []
  received: "PATCH /api/landing-pages/lp1 {\"isPublished\":false}"
```

**Who is hurt**

owner / money — paid clicks to a dead page after a slip of the hand (the button sits beside «المحرّر»).

**Confidence** — high.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-43](../02-fix-plan.md#f-43))

rule — every publish toggle asks through `publishQuestion`. Code — `LandingPageDetailScreen.tsx:148` add `if (!(await confirm(publishQuestion(!lp.isPublished, <public address>, false)))) return;`. Tests — the failing case. Risk: none. Migration: no. Money/stock/customer-data: no.

---

<a id="a-102"></a>
## A-102 — The editor calls text typed during a save «saved», and it has no guard on leaving

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | draft-loss / race |
| Proof | failing test |
| Closed by | [F-43](../02-fix-plan.md#f-43) |
| Found as | `storefront-07` |

**Where**

`src/components/screens/LandingPageEditorScreen.tsx:483-506` (`saveDraft`: the PUT is awaited, then `setDirty(false);` unconditionally at `:500`; the code areas stay editable while `saving`) · `:555-567` (`publishEdits`: `if (dirty) { await crmApi(…/content, { method: 'PUT', … }) }` then POST — with the flag wrongly false the PUT is skipped and the OLDER draft is published) · `:680` (header back button `onClick={() => router.push(`/store/landing-pages/${lp.id}`)}`, no check of `dirty`) · no `beforeunload` listener anywhere in `src` (grep), no autosave.

**What happens**

(a) press «حفظ كمسودة», keep typing while the request is in flight; when it answers, «تغييرات غير محفوظة» disappears although the last lines were never sent; a following «نشر التعديلات» publishes the draft without them; closing the tab loses them. (b) with real unsaved changes, the back button, a sidebar link, a refresh or closing the tab discards them without a question.

**What should happen**

«saved» is true only when what was sent equals what is on the screen; leaving with unsaved work asks first.

**Steps to reproduce**

1. Open `/store/landing-pages/<id>/editor` in «HTML» mode. 2. Type a line, press «حفظ كمسودة». 3. Before the answer arrives (slow network) type a second line. 4. The answer arrives: the «تغييرات غير محفوظة» mark is gone. 5. Press «نشر التعديلات» → only `POST …/content` is sent; the second line is not on the published page.

**Proof**

test-proof for (a) — [`storefront/what-is-typed-during-a-save-is-still-unsaved.test.tsx.md`](../proofs/storefront/what-is-typed-during-a-save-is-still-unsaved.test.tsx.md) (real screen; the PUT is held open while a second line is typed).
```
Tests  1 failed (1)
× stays on for what was typed after «حفظ كمسودة» was pressed and before its answer arrived
  AssertionError: السطر الثاني مش محفوظ، والشاشة بتقول ما في شي غير محفوظ: expected null not to be null
```
code-proof for (b): the lines quoted above.

**Who is hurt**

whoever builds the page — lost text, and a published page that is not what the screen shows.

**Confidence** — high for (a); for (b) high that no guard exists, not tried in a browser.

**Backlog** — none found (RV413 ب covers `base`/409 and «askBeforeSwitchingStore», not this).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-43](../02-fix-plan.md#f-43))

rule — compare content, not a flag. Code — in `saveDraft`, `publishEdits` and `togglePublish` remember the payload string that was sent and after the answer `setDirty(contentPayload() !== sent)` (latest state through a ref); add a `beforeunload` listener while `dirty` and a question before `router.push` at `:680`. Tests — the failing case + a new one for the leave question. Risk: low. Migration: no. Money/stock/customer-data: no.

---

<a id="a-103"></a>
## A-103 — Changing the slug of a published page kills the old address, and the screen only says «تم الحفظ»

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-43](../02-fix-plan.md#f-43) |
| Found as | `storefront-09` |

**Where**

`src/app/api/landing-pages/[id]/route.ts:330-345` (on a slug change → `suggestSlugRedirect(…)`) · `src/lib/store-redirects.ts:278-305` («Suggested, never applied» … `suggested: true`; with `storeId` null nothing is written: `if (!args.storeId || …) return;`) · `src/components/screens/LandingPageDetailScreen.tsx:117-136` (`save()` → `setSaveMsg('تم الحفظ')`; no word in the file about the old address or the waiting suggestion — grep «المسارات» / «تحويل»: none) · the suggestion is accepted on `/store?tab=address&sec=routes` («حوّلها» → `PATCH /api/store/redirects/<id>`, permission `storefront.manage`, which a person holding only `landing_pages.*` does not have).

**What happens**

«الرابط (slug)» of a published page is edited and saved; `/lp/<old>` answers «غير موجود» at once; the ads keep sending paid clicks there; the only trace is a card on another screen («اقتراح ينتظر قرارك»).

**What should happen**

the save says what happened to the old address and links to the decision (or asks before saving).

**Steps to reproduce**

1. `/store/landing-pages/<id>` of a published page. 2. Change «الرابط (slug)» → «حفظ التعديلات» → «تم الحفظ». 3. Open `/lp/<old-slug>` → not found. 4. `/store?tab=address&sec=routes` shows the suggestion waiting.

**Proof**

code-proof — the lines above.

**Who is hurt**

owner / money — paid clicks to a dead address until somebody visits «المسارات».

**Confidence** — high on the chain; not run in a browser.

**Backlog** — none found.

**Independent check of `storefront-09`** — CONFIRMED

- Evidence re-read: src/lib/store-redirects.ts:284, :298-301 — `if (!args.storeId || args.oldSlug === args.newSlug) return;` · `kind: 302, isActive: true, suggested: true,` while the resolver reads only `where: { isActive: true, suggested: false },` (:209).
  src/components/screens/LandingPageDetailScreen.tsx:130 — `setSaveMsg('تم الحفظ');` — the PATCH answer is not read and the file has no word about the old address or «المسارات».
  Accepting asks `storefront.manage` (src/app/api/store/redirects/[id]/route.ts:38); the slug edit asks `landing_pages.edit` (src/app/api/landing-pages/[id]/route.ts:156-162).
- Corrections: none; all cited lines hold (the suggestion call is at landing-pages/[id]/route.ts:335-340).
- Backlog: not in the backlog. RV413 part د is about re-checking `mayClaimFrom` when a redirect is accepted; RV414 part ب about a dead redirect row holding an address.
- On the severity: fits.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-43](../02-fix-plan.md#f-43))

rule — a change that breaks a live address is said where it is made. Code — the PATCH answer carries `redirectSuggested: true`; `LandingPageDetailScreen.save()` draws a sentence with the link to «المسارات» and asks before saving a slug change on a published page. Whether the 302 applies by itself is «قرار لأحمد» 4. Tests — a screen test (a save with a changed slug shows the sentence). Risk: none. Migration: no.

---

<a id="a-104"></a>
## A-104 — A lost or slow answer turns a taken order into an error on retry: no receipt, no Purchase, the cart stays full

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | logic |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-32](../02-fix-plan.md#f-32) |
| Found as | `storefront-10` |

**Where**

`src/lib/storefront-fetch.ts:21,30` (the cart's calls abort after 20 s: «انتهت المهلة. تحقّق من اتصالك وحاول ثانية.») · `src/lib/public-order.ts:521-530` (`rateLimit(`pub_order_dup:${surface.dedupeScope}:${normalizedPhone}`, 1, 5 * 60_000)` → `429 { error: 'تم استلام طلبك بالفعل. سنتواصل معك قريبًا' }` — no order number, total or add-on token) · `src/components/storefront/CheckoutForm.tsx:110-131` (`cart.clear()`, `trackEvent('Purchase', …)` and the move to `/thanks` only when `res.ok && body?.orderNumber`; anything else is `setError(body.error)`, drawn at `:231` `role="alert"` in the danger colour) · `src/components/landing/OrderForm.tsx:553-563` (same: `setState('error')`) · the in-repo public doors take no idempotency key (grep: none), while `/api/v1` requires one (`src/lib/v1/idempotency.ts:15` «every write at `/api/v1` carries `Idempotency-Key`, the FIRST answer is stored and replayed»).

**What happens**

the request reaches the server and the order is created, but the answer is lost (20 s timeout, dropped mobile connection). The shopper is told to try again; the retry inside 5 minutes is answered 429 and drawn as a red error. She gets no order number, no thank-you page, no after-order offer; the browser Purchase event never fires for that order; on the cart path the basket is still full. After 5 minutes (or after a process restart — the slot is in memory) the same press creates a second order.

**What should happen**

a retry of the same press returns the first answer (order number and total), so the receipt, the Purchase event and the cart clearing happen once.

**Steps to reproduce**

1. `/s/<store>/checkout`, fill the form, press submit on a connection that drops after the request left. 2. «انتهت المهلة…». 3. Press again → «تم استلام طلبك بالفعل. سنتواصل معك قريبًا» in red, the cart still lists the products. 4. Wait 5 minutes, press again → a second order.

**Proof**

code-proof — the lines above (not reproduced with a real network drop).

**Who is hurt**

customer (thinks the shop is broken, may order twice), owner (a real sale with no browser Purchase unless the server-side Purchase is configured), girls (a second order to sort out).

**Confidence** — medium — the chain is read; the failure needs a network fault to show. A test with a fetch that rejects after the server handled it would raise it.

**Backlog** — the in-memory limiter is RV1266 / RV2489; the retry path itself — none found.

**Independent check of `storefront-10`** — CONFIRMED

- Evidence re-read: src/lib/public-order.ts:521, :527-528 — ``const dup = rateLimit(`pub_order_dup:${surface.dedupeScope}:${normalizedPhone}`, 1, 5 * 60_000);`` · `status: 429, body: { error: 'تم استلام طلبك بالفعل. سنتواصل معك قريبًا' },` — the slot is kept once the order is saved (:387 `if (held.key && !held.saved) releaseRateLimit(held.key);`).
  src/components/storefront/CheckoutForm.tsx:110-113, :130 — `if (res.ok && body?.orderNumber) { … cart.clear();` … else `setError(typeof body?.error === 'string' ? body.error : 'تعذّر إرسال الطلب');`, drawn at :231 `role="alert"` in `var(--store-danger)`.
  No idempotency key in `public-order.ts` or under `src/app/api/public` (grep for «idempot» is empty); the doors do not read the request's abort signal.
- Corrections: the 20-second abort is the cart's only (src/lib/storefront-fetch.ts:21, :30); the landing form uses a bare `fetch` with no deadline (src/components/landing/OrderForm.tsx:519), so there the trigger is a dropped connection or a reload. The red line read on retry itself says the order was received — «error» is the styling and the missing receipt, not the words.
- Backlog: the retry path is not in the backlog. RV1266 (BACKLOG_P2.md:1137) is the in-memory `rate-limit.ts` as written for the call-helper doors and RV2489 (:2302) the per-IP limit of `api/webhooks/pages/leads` — both only loosely about this limiter.
- On the severity: fits, at the upper edge: the order is safe and the shopper is told it was received; lost are the number, the browser Purchase, the cart clearing and the after-order offer, plus a possible second order after five minutes.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-32](../02-fix-plan.md#f-32))

rule — one press is one order, and its answer can be asked for again. Code — the two forms create a key once per filled form and send it; `createPublicOrder` stores the first answer per (door scope, key) and replays it (the mechanism of `src/lib/v1/idempotency.ts`). Smallest step: treat 429 from `pub_order_dup` as a notice, not an error, and clear the cart. Tests — a door test (same key twice → one order, same answer) and a form test (a retry after a rejected fetch ends on the receipt). Risk: medium. Migration: probably yes for a stored key (the v1 table may be reusable). Order creation: yes (fixed blocker — needs the owner's go). Money/customer-data: no.

---

<a id="a-105"></a>
## A-105 — Public images are resized on every request: no stored variant, no ETag, no limit

| | |
|---|---|
| Severity | **متوسط** (medium) |
| Area | Storefront and landing pages |
| Class | performance |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-44](../02-fix-plan.md#f-44) |
| Found as | `storefront-11` |

**Where**

`src/app/api/public/media/[...parts]/route.ts:49` (`readStoredFile`), `:69-79` (`sharp(Buffer.concat(chunks)).resize(width, null, …).webp({ quality: 82 }).toBuffer()` on each request with `?w=`), `:86` (`'Cache-Control': 'public, max-age=86400'` — the browser's cache only); no `rateLimit`, no `ETag` / `If-None-Match` in the file · `src/lib/responsive-image.ts:39` `IMAGE_WIDTHS = [320, 480, 640, 960]`, `:57` every image is asked through `srcset` with `?w=`.

**What happens**

every new visitor makes the app server read the original and run one WebP resize per image on the page (a shelf of 12 products = 12 resizes). The route's own comment names the risk («a way to ask one server for a thousand renders of one file») and limits only the list of widths — the same width can be asked a thousand times, by visitors or by anyone with a loop, with no session and no limit.

**What should happen**

a width is rendered once and served from storage afterwards; repeat requests cost a file read or a 304.

**Steps to reproduce**

`GET /api/public/media/<owner>/<file>?w=320` twice → two full resizes (no shared cache, no validator).

**Proof**

code-proof — the lines above. Not measured (no profiling); no cache in front of the app is described in `docs/ops/DEPLOY.md`.

**Who is hurt**

everyone on the same server during an ad burst — the resizes share the CPU with the order doors and the staff screens.

**Confidence** — medium — the code path is certain; the real cost needs a measurement under load or knowledge of a CDN in front.

**Backlog** — none found (RV1945 is about the upload pipeline).

**Independent check of `storefront-11`** — CONFIRMED

- Evidence re-read: src/app/api/public/media/[...parts]/route.ts:69-71, :76-79 — `const asked = Number(new URL(req.url).searchParams.get('w'));` · `if (width) {` … `const out = await sharpModule(Buffer.concat(chunks)).resize(width, null, { withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();` — on every request; nothing is written back to storage.
  Same file :86 — `'Cache-Control': preview ? 'private, no-store' : 'public, max-age=86400',` — no `ETag`, `If-None-Match` or `rateLimit` in the file.
  src/lib/responsive-image.ts:39, :57 — `IMAGE_WIDTHS = [320, 480, 640, 960]` · ``IMAGE_WIDTHS.map((w) => `${url}?w=${w} ${w}w`)``.
- Corrections: the `known:` line is wrong — RV2310 is this finding, with the same file and lines. «the browser's cache only»: the header is `public`, so a shared cache in front would hold it too; `docs/ops/DEPLOY.md` names none.
- Backlog: RV2310 (BACKLOG_P2.md:2051, open) — «باب الصور العام بيعيد ترميز كل نسخة `?w=` بكل طلب. | `src/app/api/public/media/[...parts]/route.ts:69-91`». RV1945 (:1703) is the upload pipeline and EXIF, as stated.
- On the severity: fits as a code fact; the cost is unmeasured (the finding says so) and the backlog lists it with no blocker reason.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-44](../02-fix-plan.md#f-44))

store the variant beside the original (`<file>.w<width>.webp`) on first render and read it first; add `ETag` and answer 304; add a per-IP limit like the other public routes. Tests — a route test (the second request does not call the resizer). Risk: low. Migration: no. Money/stock/customer-data: no.

---

<a id="a-106"></a>
## A-106 — The cached landing page can stay stale for longer than «a minute», and some changes never refresh it

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Storefront and landing pages |
| Class | caching |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-44](../02-fix-plan.md#f-44) |
| Found as | `storefront-12` |

**Where**

`src/app/lp-cached/[slug]/page.tsx:15` `export const revalidate = 60;` (its comment: «at most a minute later on its own») · `src/lib/landing-cache-path.ts:16` `return env.LP_PAGE_CACHE === '1';` · Next's own guide in this repo (`node_modules/next/dist/docs/01-app/02-guides/incremental-static-regeneration.md`): «After 60 seconds has passed, the next request will still return the cached (now stale) page» · `src/lib/landing-cache.ts:20-45` `refreshLandingPages` is called from `landing-pages/[id]/content`, `landing-pages/[id]` (PATCH, DELETE), the recommendations routes, `offers/**`, `products/[id]` PATCH, `store/theme` (publish, revert) — and NOT from `api/reviews/[id]`, `api/reviews/mode`, the tracking-pixel settings, the regions, the store's identity, a time-based offer ending (`endsAt`, `src/lib/offers.ts:491`), or the stock figure the urgency block prints (`LandingPageView.tsx:440-443`).

**What happens**

with the switch on, a page nobody visited since 23:00 still gives its first visitor at 09:00 the copy built at 23:00 — an offer that ended at midnight, a review that staff hid, an old pixel id. Choosing the ended offer is refused by the door with «يرجى اختيار أحد العروض.» (`public-order.ts:160`).

**What should happen**

what the comment promises.

**Steps to reproduce**

1. `LP_PAGE_CACHE=1`. 2. Open `/lp/<slug>` (built). 3. Hide a review on `/store?tab=content&sec=reviews` («إخفاء» → «إخفاء وتسجيل السبب»). 4. No visit for an hour. 5. The next visitor still sees the review; the one after sees it gone.

**Proof**

code-proof — the lines above and the quoted guide.

**Who is hurt**

customer (an offer that cannot be ordered, a hidden review still shown), owner (a pixel change that does not take at once).

**Confidence** — medium — depends on the switch being on in production; the staleness rule is Next's documented behaviour, not measured here.

**Backlog** — none found.

**Independent check of `storefront-12`** — CONFIRMED

- Evidence re-read: src/app/lp-cached/[slug]/page.tsx:15 — `export const revalidate = 60;` under the comment «at most a minute later on its own» (:10-11); node_modules/next/dist/docs/01-app/02-guides/incremental-static-regeneration.md:100 — «After 60 seconds has passed, the next request will still return the cached (now stale) page».
  `refreshLandingPages` is called only from landing-pages/[id] (:328, :425), its content and recommendations routes, offers (route.ts:143, :207; [id]/route.ts:107, :142, :160), products/[id] (:335) and store/theme (:152, :202) — no caller under `api/reviews` or the pixel settings (grep of all callers).
  What those changes feed is read at render and kept in the cached copy: src/components/landing/LandingPageView.tsx:443 `availableStock(db, companyId, product.id, undefined, lp.storeId)` with `shownReviews` and `offerEndings` just below.
- Corrections: «some changes never refresh it» should read «never refresh it at once»: they are still picked up by the timed refresh, on the second visit after the minute (the finding's own step 5). `expireTime` is not set in `next.config.ts`, so the default stale window applies. The switch is off unless the env says exactly `1` (src/lib/landing-cache-path.ts:16).
- Backlog: not in the backlog (searched `LP_PAGE_CACHE`، «كاش»، `lp-cached`، `refreshLandingPages`).
- On the severity: fits («منخفض», and only with the switch on).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-44](../02-fix-plan.md#f-44))

call `refreshLandingPages({ productId, companyId })` from the two reviews routes and from the pixel settings save; for offer endings refresh from whatever already watches `endsAt` or let the form read offer availability itself; correct the comment. Tests — route tests that the refresher is called. Risk: low. Migration: no. Money: no.

---

<a id="a-107"></a>
## A-107 — The shelf's «من …» price ignores the offer's discount, so it differs from what the door charges

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Storefront and landing pages |
| Class | money (display) |
| Proof | failing test |
| Closed by | [F-42](../02-fix-plan.md#f-42) |
| Found as | `storefront-13` |

**Where**

`src/lib/storefront.ts:278` and `:428` (`select: { quantity: true, freeQuantity: true, sellingPrice: true }` — no `discount`), `:297-298` / `:440-441` (`o.sellingPrice / units`), `:310` / `:458` (`fromPrice`), used at `:517`, `:581` and by the product JSON-LD; the charged price is `sellingPrice − discount` (`src/lib/offers.ts:907-912`, `allocateDiscount`). The file's own promise (`storefront.ts:230-236`): «a listing can never advertise a price the checkout will not honour».

**What happens**

a bundle of 2 at 25 with a discount of 3 is charged 22 (11 a piece); the shelf says «من 12.5». The shelf is always HIGHER than the door, never lower.

**What should happen**

the shelf's figure is computed from what the door charges.

**Steps to reproduce**

an offer `{ quantity: 2, sellingPrice: 25, discount: 3 }` on a shown product → the card on `/s/<store>/shop`.

**Proof**

test-proof — [`storefront/the-shelf-price-is-the-price-the-door-charges.test.ts.md`](../proofs/storefront/the-shelf-price-is-the-price-the-door-charges.test.ts.md) (real `storefrontProducts`; control passes).
```
Tests  1 failed | 1 passed (2)
× a bundle reduced by 3 — charged 22 for two — is 11 a piece, as the door charges it
  AssertionError: الرف بيقول سعر القطعة قبل التخفيض، والباب بيحاسب بعده: expected 12.5 to be 11
```

**Who is hurt**

owner — the shop advertises a worse price than it sells at (and so does the product's structured data).

**Confidence** — high on the arithmetic; whether any live offer carries a discount was not read.

**Backlog** — none found.

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-42](../02-fix-plan.md#f-42))

select `discount` and compute through the same helper as `offers.ts:907-912`. Tests — the failing case. Risk: low. Migration: no. Money arithmetic: a displayed figure changes (flag it in the PR). Customer-data: no.

---

<a id="a-108"></a>
## A-108 — The landing-pages list shows the newest 100 pages of a store and says nothing about the rest

| | |
|---|---|
| Severity | **منخفض** (low) |
| Area | Storefront and landing pages |
| Class | frontend |
| Proof | code read (independently re-read: confirmed) |
| Closed by | [F-43](../02-fix-plan.md#f-43) |
| Found as | `storefront-14` |

**Where**

`src/components/screens/LandingPagesScreen.tsx:77` `crmApi('/api/landing-pages?limit=100')` (no page control, no «N من M») · `src/app/api/landing-pages/route.ts:49` `readLimit(searchParams, 50, 100)`, `:59` `orderBy: { createdAt: 'desc' }`, `:70` the answer carries `pagination`, which the screen never reads. The same screen, `:84-89`, records the identical bug already fixed for products («reach only 100 of the 114 products»).

**What happens**

page 101 and older cannot be reached from the list (no edit, unpublish or delete button), and «اعرض كل الصفحات المنشورة» counts only the loaded rows (`:210`).

**What should happen**

every page is reachable, or the screen says how many it is not showing.

**Steps to reproduce**

a store with 101 pages → `/store/landing-pages` lists 100.

**Proof**

code-proof — the lines above.

**Who is hurt**

owner — an old published page that cannot be found to take it down.

**Confidence** — high on the code; it bites only past 100 pages per store.

**Backlog** — none found.

**Independent check of `storefront-14`** — CONFIRMED

- Evidence re-read: src/components/screens/LandingPagesScreen.tsx:77-78 — `const data = await crmApi('/api/landing-pages?limit=100'); setPages(data.landingPages || []);` — `pagination` is never read; no page control or search in the file.
  src/app/api/landing-pages/route.ts:49, :59, :70 — `const limit = readLimit(searchParams, 50, 100);` · `orderBy: { createdAt: 'desc' },` · `pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },`.
  LandingPagesScreen.tsx:210 — `const hidden = pages.filter((p) => p.isPublished && !p.showInStore).length;` (counts loaded rows only).
- Backlog: not in the backlog (searched `LandingPagesScreen`، `limit=100`); RV339 and RV351 name the screen for other things.
- On the severity: fits (latent: the route's own comment counts 44 pages, route.ts:34).

**How the auditor would fix it** (consolidated, with the tests and the risk, in step [F-43](../02-fix-plan.md#f-43))

read `pagination` and page the list. Tests — a screen test with `total: 101`. Risk: none. Migration: no.

