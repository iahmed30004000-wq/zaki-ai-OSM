# two-tabs.mjs

Two tabs, one store cookie: the old tab writes into the other store.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-123** — The chosen store is one cookie for the whole browser: a second tab keeps the old store's name and currency while every read and every write goes to the other store — «احفظ» in the rules editor writes store A's whole draft as store B's rules

```js
// admin-03 at runtime: one browser, two tabs, the store switched in tab B. LOCAL app, fake data.
import { launch, contextFor, watch, settle, BASE, WIDTHS, M } from './ow.mjs';
const browser = await launch();
const ctx = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS.desk, { storeSlug: 'sy1' });
const A = await ctx.newPage(); const logA = watch(A);
await A.goto(BASE + '/orders', { waitUntil: 'domcontentloaded' }); await settle(A);
const header = async (p) => (await p.locator('header').first().innerText()).replace(/\s+/g, ' ').slice(0, 160);
const firstRows = async (p) => p.evaluate(() => [...new Set((document.querySelector('main')?.innerText ?? document.body.innerText).match(/\b(?:SY1|ORD|OTH)-2026-\d+/g) ?? [])].slice(0, 6));
console.log('A header before :', await header(A));
console.log('A rows before   :', JSON.stringify(await firstRows(A)));
// tab B: the same browser — switch the store the way the picker does (POST /api/context)
const B = await ctx.newPage();
await B.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' }); await settle(B);
const sw = await B.evaluate(async ([countryId, storeId]) => { const r = await fetch('/api/context', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ countryId, storeId }) }); return r.status; }, [M.jo.id, M.joStore.id]);
console.log('B switched store to JO main:', sw);
// tab A: NOT reloaded. The list refreshes itself (30 s tick / focus). Force the same read the screen makes:
await A.bringToFront();
await A.evaluate(() => window.dispatchEvent(new Event('focus')));
await A.waitForTimeout(3500);
console.log('A header after  :', await header(A));
console.log('A rows after    :', JSON.stringify(await firstRows(A)));
// soft navigation inside tab A (sidebar link) — the layout is kept, the page is new
const link = A.locator('a[href="/products"]').first();
if (await link.count()) { await link.click(); await settle(A); }
console.log('A url           :', A.url().replace(BASE, ''));
console.log('A header on /products :', await header(A));
const prods = await A.evaluate(() => [...new Set((document.querySelector('main')?.innerText ?? '').match(/AUD-(?:SY|JO)-[A-Z]+/g) ?? [])].slice(0, 8));
console.log('A products      :', JSON.stringify(prods));
await A.screenshot({ path: 'two-tabs-A-after.png' });
// a write from tab A's own page (what «حملة جديدة» sends): which store receives it?
const made = await A.evaluate(async () => { const r = await fetch('/api/growth/campaigns', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'حملة تجربة تبويبين', platform: 'META', startDate: '2026-12-10' }) }); return { s: r.status, t: (await r.text()).slice(0, 300) }; });
console.log('A POST /api/growth/campaigns:', JSON.stringify(made));
const where = await A.evaluate(async () => { const r = await fetch('/api/context'); return (await r.text()).slice(0, 200); });
console.log('context now:', where);
// where did the campaign land? ask each store's list through a separate API session
const { apiAs } = await import('./ow.mjs');
const api = await apiAs('walk-admin@audit.test');
for (const [label, c, st] of [['SY sy1', M.sy.id, M.syStore.id], ['JO main', M.jo.id, M.joStore.id]]) {
  await api.post('/api/context', { countryId: c, storeId: st });
  const r = await api.get('/api/growth/campaigns?period=all');
  const names = (r.json?.campaigns ?? r.json?.rows ?? []).map((x) => x.name);
  console.log('campaigns in', label, ':', JSON.stringify(names));
}
await browser.close();
```
