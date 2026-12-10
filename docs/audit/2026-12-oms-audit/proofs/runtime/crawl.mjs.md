# crawl.mjs

The walk: every screen at both widths.

```js
// Walk a list of URLs as one user at both widths; record inventory, errors, overflow, screenshots; click through tabs.
import { launch, contextFor, inventory, watch, settle, saveJson, BASE, WIDTHS } from './crawl-lib.mjs';
import fs from 'node:fs';
const [,, email, listFile, outDir, ...flags] = process.argv;
const urls = JSON.parse(fs.readFileSync(listFile, 'utf8'));
const shots = !flags.includes('--no-shots');
const only = (flags.find((f) => f.startsWith('--widths=')) || '').slice(9).split(',').filter(Boolean);
const storeSlug = (flags.find((f) => f.startsWith('--store=')) || '').slice(8) || undefined;
const browser = await launch();
const results = [];
for (const [wname, size] of Object.entries(WIDTHS)) {
  if (only.length && !only.includes(wname)) continue;
  const ctx = await contextFor(browser, email === 'anon' ? null : email, size, { storeSlug });
  for (const url of urls) {
    const page = await ctx.newPage();
    const log = watch(page);
    const rec = { url, width: wname, user: email };
    const t0 = Date.now();
    try {
      const resp = await page.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      rec.status = resp?.status();
      await settle(page);
      rec.finalUrl = page.url().replace(BASE, '');
      rec.loadMs = Date.now() - t0;
      rec.inv = await inventory(page);
      const slug = url.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'root';
      if (shots) await page.screenshot({ path: `${outDir}/shots/${wname}/${slug}.png`, fullPage: true }).catch(() => {});
      // tabs: click each role=tab once and inventory again
      const tabCount = await page.locator('[role=tab]:visible').count();
      rec.tabsWalked = [];
      for (let i = 0; i < Math.min(tabCount, 14); i++) {
        const tab = page.locator('[role=tab]:visible').nth(i);
        const name = (await tab.innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 60);
        try {
          await tab.click({ timeout: 4000 });
          await settle(page, 4000);
          const inv = await inventory(page);
          rec.tabsWalked.push({ name, inv });
          if (shots) await page.screenshot({ path: `${outDir}/shots/${wname}/${slug}__tab${i}.png`, fullPage: true }).catch(() => {});
        } catch (e) { rec.tabsWalked.push({ name, error: String(e).slice(0, 200) }); }
      }
    } catch (e) { rec.error = String(e).slice(0, 300); }
    rec.console = log.console; rec.pageErrors = log.pageErrors; rec.failed = log.failed; rec.api = log.api;
    results.push(rec);
    saveJson(`${outDir}/walk.json`, results);
    console.log(wname, url, rec.status ?? '', rec.finalUrl !== url ? '-> ' + rec.finalUrl : '', `${rec.loadMs ?? '?'}ms`, 'tabs', rec.tabsWalked?.length ?? 0, 'btn', rec.inv?.buttons.length ?? 0, 'consoleErr', log.console.filter((c) => c.type === 'error').length, 'pageErr', log.pageErrors.length, 'api4xx5xx', log.api.filter((a) => a.s >= 400).length, rec.inv?.bodyOverflowX ? 'OVERFLOW-X' : '', rec.error ?? '');
    await page.close();
  }
  await ctx.close();
}
await browser.close();
saveJson(`${outDir}/walk.json`, results);
```
