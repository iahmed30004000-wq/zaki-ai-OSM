# look.mjs

What one order window reads when it opens.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-020** — A note typed in «ملاحظات داخلية» but not added is not saved by a decision, and one order window fires about seventeen reads (the governorates four times)

```js
// Open one URL as one user at one width, print what is on screen. LOCAL only.
import { launch, contextFor, inventory, watch, settle, BASE, WIDTHS } from '../walk/crawl-lib.mjs';
const [,, email, url, width = 'desk', shot] = process.argv;
const browser = await launch();
const ctx = await contextFor(browser, email, WIDTHS[width]);
const page = await ctx.newPage();
const log = watch(page);
await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
await settle(page);
const inv = await inventory(page);
console.log('URL', page.url().replace(BASE, ''));
console.log('H', JSON.stringify(inv.h1));
console.log('DIALOGS', JSON.stringify(inv.dialogs));
const all = await page.evaluate(() => [...document.querySelectorAll('button, [role=button], input, select, textarea, [role=tab]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => `${e.tagName.toLowerCase()}${e.type ? ':' + e.type : ''} «${(e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 50)}»${e.disabled ? ' [off]' : ''}`));
console.log(all.join('\n'));
console.log('API', log.api.map((a) => `${a.m} ${a.p} ${a.s}`).join(' | '));
console.log('ERR', JSON.stringify(log.console.filter((c) => c.type === 'error').slice(0, 5)), JSON.stringify(log.pageErrors));
if (shot) await page.screenshot({ path: shot, fullPage: false });
await browser.close();
```
