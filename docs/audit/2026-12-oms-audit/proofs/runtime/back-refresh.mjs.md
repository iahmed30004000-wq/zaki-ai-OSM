# back-refresh.mjs

F5 and the browser's Back with an open draft.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-015** — one Escape closes the form on top AND the order window; closing the window (X, scrim, Escape) drops every draft without a question

```js
// «Back button, refresh mid-action»: an open, unsaved draft in the order window, then F5, then the browser's Back.
// LOCAL app, fake order. Records whether the browser was asked to hold the page (a beforeunload question) and what is left.
import { launch, contextFor, WIDTHS, BASE, settle, watch, mkOrder, serverOrder, line } from './ow.mjs';
const width = process.argv[2] || 'desk';
const id = await mkOrder({ name: 'زبون الرجوع' });
const browser = await launch();
const ctx = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS[width]);
const page = await ctx.newPage();
const log = watch(page);
const asked = [];
page.on('dialog', async (d) => { asked.push(`${d.type()}: ${d.message().slice(0, 60)}`); await d.accept().catch(() => {}); });
const openDraft = async () => {
  const dlg = page.getByRole('dialog').first();
  await dlg.getByRole('button', { name: 'تعديل', exact: true }).nth(1).click();
  await page.waitForTimeout(600);
  await dlg.getByRole('button', { name: 'زد الكمية' }).click();
  await dlg.locator('textarea').first().fill('ملاحظة مكتوبة ولم تُحفظ').catch(() => {});
  return dlg.evaluate((d) => ({ formOpen: !![...d.querySelectorAll('button')].find((b) => b.innerText.includes('حفظ بيانات الطلب')), qty: d.querySelector('button[aria-label="أنقص الكمية"]')?.parentElement?.querySelector('input')?.value ?? null }));
};
const look = async () => page.evaluate(() => { const d = document.querySelector('[role=dialog]'); return { url: location.pathname + location.search, windowOpen: !!d, formOpen: !!d && !![...d.querySelectorAll('button')].find((b) => b.innerText.includes('حفظ بيانات الطلب')), qty: d?.querySelector('button[aria-label="أنقص الكمية"]')?.parentElement?.querySelector('input')?.value ?? null }; });
await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' }); await settle(page, 3000);
await page.goto(BASE + '/orders?highlight=' + id, { waitUntil: 'domcontentloaded' }); await settle(page);
console.log('0. server:', line(await serverOrder(id)));
console.log('1. draft open:', JSON.stringify(await openDraft()));
console.log('2. F5 (refresh)');
await page.reload({ waitUntil: 'domcontentloaded' }); await settle(page);
console.log('   asked to stay?', JSON.stringify(asked), '| after:', JSON.stringify(await look()));
console.log('   server:', line(await serverOrder(id)));
console.log('3. draft open again:', JSON.stringify(await openDraft()));
const n = asked.length; const apiFrom = log.api.length;
console.log('4. the browser\'s Back');
await page.goBack({ waitUntil: 'domcontentloaded' }).catch((e) => console.log('   back:', String(e).split('\n')[0])); await settle(page, 3000);
console.log('   asked to stay?', JSON.stringify(asked.slice(n)), '| after:', JSON.stringify(await look()));
console.log('   calls after Back:', JSON.stringify(log.api.slice(apiFrom).filter((a) => a.p.includes('/lock') || a.m !== 'GET').map((a) => `${a.m} ${a.p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')} ${a.s}`)));
console.log('   lock right after Back:', JSON.stringify((({ lockedById, lockExpiresAt }) => ({ locked: !!lockedById, lockExpiresAt }))(await serverOrder(id))));
console.log('5. Forward again');
await page.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {}); await settle(page);
console.log('   after:', JSON.stringify(await look()));
console.log('   server:', line(await serverOrder(id)));
console.log('   lock left on the order:', JSON.stringify((({ lockedById, lockExpiresAt }) => ({ locked: !!lockedById, lockExpiresAt }))(await serverOrder(id))));
console.log('   page errors:', JSON.stringify(log.pageErrors.slice(0, 3)));
await browser.close();
```
