# s4-customer-draft.mjs

An unsaved address / governorate is dropped by «تأكيد الطلب».

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-003** — An unsaved change of the address or the governorate in «معلومات العميل» is dropped by «تأكيد الطلب»: the order is confirmed to the old address

```js
// S4 — customer card draft (new address + governorate) left unsaved, then «تأكيد الطلب».
import { launch, contextFor, WIDTHS, mkOrder, serverOrder, line, openWindow, said, writes, settle } from './ow.mjs';
const A = await mkOrder({ sku: 'AUD-SY-CREAM', name: 'زبون العنوان' });
const browser = await launch();
const ctx = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS.desk);
const { page, log, dlg } = await openWindow(ctx, A);
console.log('before:', line(await serverOrder(A)));
await dlg.getByRole('button', { name: 'تعديل', exact: true }).nth(0).click();
await page.waitForTimeout(500);
const idx = await dlg.locator('input').evaluateAll((els) => els.findIndex((e) => e.value === 'شارع تجريبي ١'));
if (idx < 0) throw new Error('address box not found');
await dlg.locator('input').nth(idx).fill('حلب — شارع جديد ٢٠ (العنوان الصحيح)');
await dlg.locator('select').filter({ hasText: 'اختر المحافظة' }).first().selectOption({ label: 'حلب' });
console.log('1. customer form open: address → «حلب — شارع جديد ٢٠», governorate → حلب. NOT saved.');
await page.screenshot({ path: 's4-1-draft.png' });
console.log('2. «تأكيد الطلب» → «تأكيد»');
const n = log.api.length;
await dlg.getByRole('button', { name: 'تأكيد الطلب', exact: true }).first().click();
await page.waitForTimeout(500);
const top = page.getByRole('dialog').last();
console.log('   dialog says:', JSON.stringify((await top.innerText()).replace(/\s+/g, ' ').slice(0, 200)));
await top.getByRole('button', { name: 'تأكيد', exact: true }).click();
await settle(page, 5000);
console.log('   writes:', writes(log, n).join(' | '), ' said:', JSON.stringify(await said(page)));
console.log('after:', line(await serverOrder(A)));
const still = await dlg.evaluate((d) => ({ formOpen: !![...d.querySelectorAll('button')].find((b) => b.innerText.includes('حفظ بيانات العميل')) })).catch(() => null);
console.log('   customer form still open on screen:', JSON.stringify(still));
await page.screenshot({ path: 's4-2-after.png' });
await browser.close();
```
