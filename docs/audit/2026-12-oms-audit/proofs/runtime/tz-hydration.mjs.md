# tz-hydration.mjs

The hydration error of every page for a browser in Damascus or Amman.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-116** — Every page throws a React hydration error for browsers in Damascus or Amman: the watermark prints the local clock on the server (UTC) and on the client

```js
// Does a browser in the store's own timezone (Asia/Damascus) hydrate cleanly? The server clock is UTC.
import { launch, contextFor, watch, settle, BASE, WIDTHS } from '../walk/crawl-lib.mjs';
const browser = await launch();
for (const tz of ['UTC', 'Asia/Damascus', 'Asia/Amman']) {
  const ctx = await contextFor(browser, 'walk-admin@audit.test', WIDTHS.desk, { timezoneId: tz });
  for (const url of ['/dashboard', '/orders', '/confirmation/mine', '/finance/wallets']) {
    const page = await ctx.newPage();
    const log = watch(page);
    const t0 = Date.now();
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await settle(page, 4000);
    console.log(tz.padEnd(14), url.padEnd(20), 'pageErrors:', log.pageErrors.length, log.pageErrors[0]?.slice(0, 110) ?? '', `${Date.now() - t0}ms`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
```
