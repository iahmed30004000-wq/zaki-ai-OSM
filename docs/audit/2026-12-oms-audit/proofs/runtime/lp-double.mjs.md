# lp-double.mjs

Held: a double press on the landing page's order button.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- (supporting material; no single finding)

```js
// Public landing page: double press on the order button, then a slow network + second press. LOCAL app, fake data.
import { launch, watch, settle, BASE, WIDTHS } from './ow.mjs';
const browser = await launch();
async function run(label, { phone, slowMs = 0, presses = 2 }) {
  const ctx = await browser.newContext({ viewport: WIDTHS.phone, locale: 'ar' });
  const page = await ctx.newPage(); const log = watch(page);
  const posts = [];
  page.on('request', (r) => { if (r.method() === 'POST' && /\/orders$/.test(new URL(r.url()).pathname)) posts.push({ at: Date.now(), url: new URL(r.url()).pathname }); });
  if (slowMs) await page.route('**/api/public/landing-pages/**/orders', async (route) => { await new Promise((r) => setTimeout(r, slowMs)); await route.continue(); });
  await page.goto(BASE + '/lp/audit-sy-cream', { waitUntil: 'domcontentloaded' }); await settle(page);
  await page.locator('input[name=full_name]').fill('زبون تجربة الضغط المزدوج');
  await page.locator('input[name=phone]').fill(phone);
  await page.locator('input[name=address]').fill('شارع تجريبي ٩');
  await page.locator('button', { hasText: 'اختر المدينة' }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `lp-double-${label}-city.png` });
  await page.getByText('دمشق', { exact: true }).last().click({ timeout: 4000 });
  await page.waitForTimeout(300);
  const submit = page.locator('button[type=submit]').first();
  const states = [];
  for (let i = 0; i < presses; i++) { states.push(await submit.isDisabled().catch(() => 'gone')); await submit.click({ timeout: 2000, force: true }).catch((e) => states.push('click-failed')); if (slowMs) await page.waitForTimeout(250); }
  await page.waitForTimeout(slowMs + 2500);
  console.log(label, '| button disabled before each press:', JSON.stringify(states), '| POSTs sent:', posts.length, '| answers:', JSON.stringify(log.api.filter((a) => a.m === 'POST' && /orders$/.test(a.p)).map((a) => a.s)), '| url:', page.url().replace(BASE, '').slice(0, 80));
  await page.screenshot({ path: `lp-double-${label}.png` });
  await ctx.close();
}
await run('fast', { phone: '0930000903' });
await run('slow', { phone: '0930000902', slowMs: 3000 });
await browser.close();
```
