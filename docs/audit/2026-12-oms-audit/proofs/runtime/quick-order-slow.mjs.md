# quick-order-slow.mjs

«طلب سريع جديد» on a slow line: the second press is a second order.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-010** — «انتهت مهلة الطلب … وحاول مجدداً» on «طلب سريع جديد»: the second press is a second order (the browser form sends no Idempotency-Key)

```js
// «طلب سريع جديد» on a slow line: the answer of POST /api/orders is held for 17 seconds (the client gives up at 15),
// she reads «انتهت مهلة الطلب…» and presses again. LOCAL app, fake customer. How many orders does the server hold?
import { launch, contextFor, WIDTHS, BASE, settle, watch, apiAs } from './ow.mjs';
const width = process.argv[2] || 'desk';
const phone = '09331' + String(Date.now() % 100000).padStart(5, '0');
const browser = await launch();
const ctx = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS[width]);
const page = await ctx.newPage();
const log = watch(page);
let held = 0;
await page.route('**/api/orders', async (route) => {
  if (route.request().method() !== 'POST') return route.continue();
  held++;
  const n = held;
  if (n === 1) {
    // the request REACHES the server at once; only its answer is late (a slow line on the way back)
    const resp = await route.fetch();
    await new Promise((r) => setTimeout(r, 17000));
    return route.fulfill({ response: resp }).catch(() => {});
  }
  return route.continue();
});
await page.goto(BASE + '/orders', { waitUntil: 'domcontentloaded' }); await settle(page);
await page.getByRole('button', { name: 'إدخال طلب سريع' }).first().click();
const dlg = page.getByRole('dialog').last();
await dlg.locator('input[type=tel]').first().fill(phone);
await dlg.getByPlaceholder('مثال: عبدالله عبدالقادر').fill('زبون المهلة');
await dlg.getByLabel('المحافظة').selectOption({ index: 1 });
await dlg.getByPlaceholder('الشارع، البناء، المنطقة...').fill('شارع تجريبي ٧');
await page.waitForTimeout(500);
const submit = dlg.getByRole('button', { name: /إنشاء الطلب/ });
console.log('1. form filled; submit:', (await submit.innerText()).trim(), 'disabled =', await submit.isDisabled());
if (await submit.isDisabled()) { console.log('   boxes:', JSON.stringify(await dlg.evaluate((d) => [...d.querySelectorAll('input,select,textarea')].map((e) => `${e.tagName.toLowerCase()}:${e.getAttribute('placeholder') || ''}=${(e.value || '').slice(0, 12)}`)))); }
const t0 = Date.now();
await submit.click();
console.log('2. pressed «إنشاء الطلب» — the answer is held 17 s');
await page.waitForTimeout(15800);
const words = async () => page.evaluate(() => [...document.querySelectorAll('[role=dialog] [role=alert], [role=dialog] .text-red-500, [role=dialog] [class*=danger], [role=alert], [role=status]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4));
console.log(`   after ${Math.round((Date.now() - t0) / 1000)} s the dialog says:`, JSON.stringify(await words()), '| submit disabled =', await submit.isDisabled().catch(() => 'gone'));
await page.screenshot({ path: `quick-order-slow-${width}-1.png` });
console.log('3. she presses «إنشاء الطلب» again');
await submit.click({ timeout: 3000 }).catch((e) => console.log('   click:', String(e).split('\n')[0]));
await page.waitForTimeout(4000);
console.log('   after the second press:', JSON.stringify(await words()), '| dialog still open =', await dlg.isVisible().catch(() => false));
const s = await apiAs('walk-admin2@audit.test');
const found = await s.get('/api/orders?page=1&limit=25&q=' + phone + '&status=all&productId=all&source=all');
const rows = (found.json?.orders ?? []).map((o) => `${o.orderNumber} ${o.status} total=${o.totalAmount}`);
console.log('4. orders on the server for this phone:', rows.length, JSON.stringify(rows));
console.log('   POST /api/orders sent by the browser:', held, '| answers seen:', JSON.stringify(log.api.filter((a) => a.m === 'POST' && a.p === '/api/orders').map((a) => a.s)));
await browser.close();
```
