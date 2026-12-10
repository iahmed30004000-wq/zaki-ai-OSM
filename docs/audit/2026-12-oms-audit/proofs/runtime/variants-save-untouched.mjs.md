# variants-save-untouched.mjs

Held: «حفظ المقاسات والألوان» on an untouched form.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- (supporting material; no single finding)

```js
// The press pass saw «حفظ المقاسات والألوان» answer 400 on a form nobody touched. What does the door say, and the screen?
import { launch, contextFor, WIDTHS, BASE, settle } from './ow.mjs';
const id = process.argv[2];
const browser = await launch();
const ctx = await contextFor(browser, 'press-1@audit.test', WIDTHS.desk);
const page = await ctx.newPage();
let body = null, sent = null;
page.on('response', async (r) => { if (r.url().includes('/variants') && r.request().method() === 'PUT') { body = await r.text().catch(() => null); sent = r.request().postData(); } });
await page.goto(BASE + '/products/' + id, { waitUntil: 'domcontentloaded' }); await settle(page);
const btn = page.getByRole('button', { name: 'حفظ المقاسات والألوان' });
console.log('button found:', await btn.count(), 'disabled:', await btn.first().isDisabled().catch(() => null));
await btn.first().click();
await page.waitForTimeout(1500);
console.log('door answered:', (body || '').slice(0, 400));
console.log('sent:', (sent || '').slice(0, 500));
const near = await btn.first().evaluate((b) => { const card = b.closest('section, div[class*=card], form') || b.parentElement.parentElement; return [...card.querySelectorAll('p, [role=alert], [role=status], span')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter((t) => t && t.length < 160).slice(-8); });
console.log('words near the button:', JSON.stringify(near));
console.log('alerts on the page:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role=alert], [role=status]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 5))));
await page.screenshot({ path: 'variants-save-untouched.png', fullPage: false });
await browser.close();
```
