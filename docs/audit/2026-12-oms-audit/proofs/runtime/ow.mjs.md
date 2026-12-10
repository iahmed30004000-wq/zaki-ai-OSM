# ow.mjs

Helpers of the order-window scripts (a fake order, a signed-in session, the window).

```js
// Helpers for order-window experiments on the LOCAL app (fake data only).
import { launch, contextFor, watch, settle, BASE, WIDTHS } from '../walk/crawl-lib.mjs';
import { signIn } from '../walk/api.mjs';
import fs from 'node:fs';
export { launch, contextFor, watch, settle, BASE, WIDTHS };
export const M = JSON.parse(fs.readFileSync(new URL('../walk/manifest.json', import.meta.url), 'utf8'));
let phoneSeq = Number(process.env.PHONE_SEQ || (Date.now() % 100000));
/** One NEW fake order through the manual door. Returns its id. */
export async function mkOrder({ sku = 'AUD-SY-TSHIRT', offerName = 'قطعة واحدة', who = 'walk-admin2@audit.test', name = 'زبون تجريبي', extra = {} } = {}) {
  const s = await apiAs(who);
  const p = M.products[sku];
  const offer = p.offers[offerName];
  const region = M.regions.SY[0];
  const phone = '09330' + String(phoneSeq++ % 100000).padStart(5, '0');
  const r = await s.post('/api/orders', { customerName: name, customerPhone: phone, customerAddress: 'شارع تجريبي ١', customerCity: region.name, regionId: region.id, productId: p.id, offerId: offer?.id ?? null, quantity: offer?.quantity ?? 1, sellingPrice: offer?.sellingPrice ?? p.basePrice, source: 'MANUAL', ...extra });
  if (r.status !== 200) throw new Error('mkOrder ' + r.status + ' ' + r.text.slice(0, 300));
  return r.json.order.id;
}
const sessions = new Map();
export async function apiAs(who = 'walk-admin2@audit.test') {
  if (!sessions.has(who)) { const s = await signIn(who); await s.post('/api/context', { countryId: M.sy.id, storeId: M.syStore.id }); sessions.set(who, s); }
  return sessions.get(who);
}
export async function serverOrder(id, who) { const s = await apiAs(who); return (await s.get('/api/orders/' + id)).json?.order; }
export function line(o) { return `v${o.version} ${o.confirmationStatus}/${o.status} qty=${o.quantity} offer=${o.offer?.name ?? o.offerId ?? '—'} selling=${o.sellingPrice} total=${o.totalAmount} addr=«${o.customer?.address ?? o.customerAddress ?? ''}» region=${o.region?.name ?? o.regionId ?? ''} claimedBy=${(o.claimedById ?? '—').slice(0, 6)}`; }
export async function openWindow(ctx, id) {
  const page = await ctx.newPage();
  const log = watch(page);
  await page.goto(BASE + '/orders?highlight=' + id, { waitUntil: 'domcontentloaded' });
  await settle(page);
  return { page, log, dlg: page.getByRole('dialog').first() };
}
export const said = (page) => page.evaluate(() => [...document.querySelectorAll('[role=alert], [role=status], [data-sonner-toast], .toast')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8));
export const writes = (log, from = 0) => log.api.slice(from).filter((a) => a.m !== 'GET').map((a) => `${a.m} ${a.p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')} ${a.s}`);
```
