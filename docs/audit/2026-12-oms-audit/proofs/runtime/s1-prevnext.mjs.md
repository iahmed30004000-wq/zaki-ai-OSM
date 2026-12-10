# s1-prevnext.mjs

The arrows with the lines form open: the draft of order A is saved onto order B.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-002** — «الطلب السابق / التالي» with the lines form open: the draft made on order A is saved onto order B

```js
// S1 — «الطلب السابق/التالي» with the lines form open: whose draft is saved onto which order?
import { launch, contextFor, WIDTHS, mkOrder, serverOrder, line, openWindow, said, writes, settle } from './ow.mjs';
const B = await mkOrder({ name: 'زبون ب (الأقدم)' });   // older
const A = await mkOrder({ name: 'زبون أ (الأحدث)' });   // newer
const browser = await launch();
const ctx = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS.desk);
const { page, log, dlg } = await openWindow(ctx, A);
page.on('response', async (res) => { const rq = res.request(); if (rq.method() !== 'GET' && res.url().includes('/api/orders/')) console.log('   >>', rq.method(), res.url().includes(A) ? 'ORDER-A' : res.url().includes(B) ? 'ORDER-B' : '?', res.status(), (rq.postData() || '').slice(0, 300), '→', (await res.text().catch(() => '')).slice(0, 300)); });
console.log('A before:', line(await serverOrder(A))); console.log('B before:', line(await serverOrder(B)));
await dlg.getByRole('button', { name: 'تعديل', exact: true }).nth(1).click();
await page.waitForTimeout(400);
await dlg.getByRole('button', { name: 'زد الكمية' }).click();
await dlg.getByRole('button', { name: 'زد الكمية' }).click();
await page.waitForTimeout(300);
console.log('1. order A: lines form open, quantity raised to 3 (offer «٣ قطع» adopted), NOT saved. Title:', await dlg.locator('h2, h3').first().innerText());
const prev = dlg.getByRole('button', { name: /الطلب السابق/ });
console.log('2. press «الطلب السابق (الأقدم)» — disabled?', await prev.isDisabled());
await prev.click();
await settle(page, 4000);
const state = await dlg.evaluate((d) => ({ title: d.querySelector('h2, h3')?.innerText, formOpen: !![...d.querySelectorAll('button')].find((b) => b.innerText.includes('حفظ بيانات الطلب')), qty: d.querySelector('button[aria-label="أنقص الكمية"]')?.parentElement?.querySelector('input')?.value, price: d.querySelector('input[placeholder="سعر السطر"]')?.value, customer: [...d.querySelectorAll('*')].find((e) => e.children.length === 0 && /زبون [أب] /.test(e.innerText || ''))?.innerText }));
console.log('   window now:', JSON.stringify(state));
await page.screenshot({ path: 's1-after-prev.png' });
if (state.formOpen) {
  const n = log.api.length;
  const save = dlg.getByRole('button', { name: 'حفظ بيانات الطلب' });
  console.log('3. «حفظ بيانات الطلب» — disabled?', await save.isDisabled());
  if (!(await save.isDisabled())) { await save.click(); await settle(page, 4000); }
  const top = page.getByRole('dialog').last();
  if ((await page.getByRole('dialog').count()) > 1) {
    console.log('4. the reason dialog opened:', JSON.stringify((await top.innerText()).replace(/\s+/g, ' ').slice(0, 120)));
    await top.locator('textarea, input[type=text]').first().fill('العميل طلب ثلاث قطع');
    await top.getByRole('button', { name: 'احفظ التعديل' }).click();
    await settle(page, 4000);
  }
  console.log('   writes:', writes(log, n).join(' | '), ' said:', JSON.stringify(await said(page)));
}
console.log('A after:', line(await serverOrder(A))); console.log('B after:', line(await serverOrder(B)));
await browser.close();
```
