# l4b.mjs

The offer and «السعر شامل التوصيل» after an edit of the lines.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-007** — After an edit of the lines the order keeps the OLD offer and the OLD «السعر شامل التوصيل» (the delivery fee is added to an offer that includes it, or not added to one that does not) — and the old gift count and cost estimate

```js
// L4b — delivery-included follows the OLD offer after a lines edit. LOCAL app.
import { apiAs, M, serverOrder } from './ow.mjs';
const pick = (o) => o && ({ n: o.orderNumber, qty: o.quantity, offer: o.offer?.name ?? o.offerId, selling: o.sellingPrice, ship: o.shippingCost, total: o.totalAmount, incl: o.priceIncludesDelivery });
const admin = await apiAs('walk-admin2@audit.test');
const soap = M.products['AUD-SY-SOAP'];
const offers = (await admin.get('/api/offers?productId=' + soap.id)).json?.offers ?? [];
const one = offers.find((o) => o.name === 'قطعة واحدة'), gift = offers.find((o) => o.name === 'قطعتين + هدية');
let n = Date.now() % 100000; const phone = () => '09334' + String(n++ % 100000).padStart(5, '0');
const base = (items) => ({ customerName: 'زبون التوصيل', customerPhone: phone(), customerAddress: 'شارع تجريبي', regionId: M.regions.SY[0].id, source: 'MANUAL', items });
let r = await admin.post('/api/orders', base([{ productId: soap.id, offerId: one.id, quantity: 1, unitPrice: 7 }]));
const a = r.json?.order?.id; console.log('A created on «قطعة واحدة» (delivery NOT included):', JSON.stringify(pick(await serverOrder(a))));
r = await admin.patch('/api/orders/' + a, { expectedVersion: 1, items: [{ productId: soap.id, quantity: gift.quantity, unitPrice: String(gift.sellingPrice), priceChecked: false }], discountAmount: 0, customerNotes: null, reason: 'العميل اختار عرض الهدية' });
console.log(`A after the card's edit to ${gift.quantity} pieces at ${gift.sellingPrice} (the picker showed «قطعتين + هدية», delivery INCLUDED):`, r.status, r.json?.error ?? JSON.stringify(pick(await serverOrder(a))));
r = await admin.post('/api/orders', base([{ productId: soap.id, offerId: gift.id, quantity: gift.quantity, unitPrice: gift.sellingPrice }]));
const b = r.json?.order?.id; console.log('B created on «قطعتين + هدية» (delivery INCLUDED):', JSON.stringify(pick(await serverOrder(b))));
r = await admin.patch('/api/orders/' + b, { expectedVersion: 1, items: [{ productId: soap.id, quantity: 1, unitPrice: '7', priceChecked: false }], discountAmount: 0, customerNotes: null, reason: 'العميل نزل لقطعة واحدة' });
console.log('B after the card\'s edit to 1 piece at 7 (the picker showed «قطعة واحدة», delivery NOT included):', r.status, r.json?.error ?? JSON.stringify(pick(await serverOrder(b))));
```
