# d4-noanswer-double.mjs

Held: a double tap on «لا يرد» on the desk at 390px.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- (supporting material; no single finding)

```js
// Desk: a double tap on «لا يرد» — one attempt or two? LOCAL app, fake data.
import { launch, contextFor, watch, settle, BASE, WIDTHS } from '../walk/crawl-lib.mjs';
const browser = await launch();
const ctx = await contextFor(browser, 'walk-agent@audit.test', WIDTHS.phone);
const page = await ctx.newPage(); const log = watch(page);
const posts = [];
page.on('response', async (res) => { const rq = res.request(); if (rq.method() !== 'GET' && res.url().includes('/api/')) posts.push(`${rq.method()} ${res.url().replace(BASE, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')} ${res.status()}`); });
await page.goto(BASE + '/confirmation/mine', { waitUntil: 'domcontentloaded' }); await settle(page);
const btns = async () => page.evaluate(() => [...document.querySelector('main').querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() + (b.disabled ? ' (shut)' : '')).filter(Boolean).slice(0, 30));
console.log('desk buttons:', JSON.stringify(await btns()));
let na = page.getByRole('button', { name: /لا يرد/ }).first();
if (!(await na.count())) { const pull = page.getByRole('button', { name: /اسحب الطلب التالي/ }).first(); if (await pull.count()) { await pull.click(); await settle(page, 4000); console.log('pulled; buttons:', JSON.stringify(await btns())); } na = page.getByRole('button', { name: /لا يرد/ }).first(); }
const before = await na.innerText().catch(() => '?');
await na.dblclick({ timeout: 4000 }).catch((e) => console.log('dblclick failed', String(e).slice(0, 120)));
await page.waitForTimeout(3500);
console.log('«لا يرد» label before:', before.replace(/\s+/g, ' '), '| writes after a double tap:', JSON.stringify(posts));
console.log('buttons after:', JSON.stringify(await btns()));
await page.screenshot({ path: 'd4-after.png', fullPage: true });
await browser.close();
```
