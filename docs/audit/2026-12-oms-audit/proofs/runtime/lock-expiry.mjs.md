# lock-expiry.mjs

The edit lock after its five minutes, two users.

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-006** — A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not

```js
// «After the lock expires»: she opens the lines form (the lock is hers), leaves the tab for more than the lock's five minutes
// (her heartbeat stops while the tab is hidden), a colleague opens the same order for edit and saves; she comes back and saves.
// LOCAL app, fake order. The five minutes are simulated by moving lockExpiresAt into the past in the scratch database.
import { launch, contextFor, WIDTHS, mkOrder, serverOrder, apiAs, openWindow, said, writes, line } from './ow.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const pw = fs.readFileSync('<scratch>/.pgpw', 'utf8').trim();
const sql = (q) => execFileSync('psql', ['-h', '127.0.0.1', '-p', '54330', '-U', 'postgres', '-d', 'scratch_audit', '-Atc', q], { env: { ...process.env, PGPASSWORD: pw } }).toString().trim();
const width = process.argv[2] || 'desk';
const id = await mkOrder({ name: 'زبون القفل' });
const browser = await launch();
const ctxA = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS[width]);
const { page, log, dlg } = await openWindow(ctxA, id);
console.log('0. server:', line(await serverOrder(id)));
console.log('1. A opens «بيانات الطلب» → «تعديل» and raises the quantity to 2 (not saved)');
await dlg.getByRole('button', { name: 'تعديل', exact: true }).nth(1).click();
await page.waitForTimeout(700);
await dlg.getByRole('button', { name: 'زد الكمية' }).click();
console.log('   lock on the server:', sql(`select (select email from users u where u.id = o."lockedById"), o."lockExpiresAt" > now() from orders o where id='${id}'`));
console.log('2. more than five minutes pass with the tab hidden (lockExpiresAt moved into the past)');
await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
sql(`update orders set "lockExpiresAt" = now() - interval '1 minute' where id='${id}'`);
console.log('3. B (another admin) opens the order for edit and saves quantity 3 at 54');
const B = await apiAs('walk-admin@audit.test');
const lockB = await B.post('/api/orders/' + id + '/lock', {});
console.log('   B POST /lock →', lockB.status, JSON.stringify(lockB.json).slice(0, 120));
const cur = await serverOrder(id);
const saveB = await B.patch('/api/orders/' + id, { expectedVersion: cur.version, items: [{ productId: cur.productId, quantity: 3, unitPrice: '54', priceChecked: true }], discountAmount: 0, customerNotes: null, reason: 'طلب العميل ثلاث قطع' });
console.log('   B PATCH →', saveB.status, saveB.json?.error ?? '', '| server:', line(await serverOrder(id)));
await B.call('DELETE', '/api/orders/' + id + '/lock');
console.log('4. A comes back to the tab');
const from = log.api.length;
await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
await page.waitForTimeout(1500);
console.log('   calls on return:', JSON.stringify(log.api.slice(from).map((a) => `${a.m} ${a.p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')} ${a.s}`)));
const screen = async () => dlg.evaluate((d) => ({
  formOpen: !![...d.querySelectorAll('button')].find((b) => b.innerText.includes('حفظ بيانات الطلب')),
  qtyBox: d.querySelector('button[aria-label="أنقص الكمية"]')?.parentElement?.querySelector('input')?.value ?? null,
  saveOff: [...d.querySelectorAll('button')].find((b) => b.innerText.includes('حفظ بيانات الطلب'))?.disabled ?? null,
  words: [...d.querySelectorAll('[role=alert], [role=status]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 5),
}));
console.log('   screen:', JSON.stringify(await screen()), '| said:', JSON.stringify(await said(page)));
await page.screenshot({ path: `lock-expiry-${width}-1-back.png` });
console.log('5. A presses «حفظ بيانات الطلب» (her form still says 2 pieces of an order that is now 3 at 54)');
const reason = dlg.locator('textarea, input').filter({ hasNot: page.locator('[type=number]') });
const before = log.api.length;
const save = dlg.getByRole('button', { name: /حفظ بيانات الطلب/ });
if (await save.count()) {
  if (await save.isDisabled()) {
    // the form asks for a reason before it saves
    const boxes = await dlg.evaluate((d) => [...d.querySelectorAll('input, textarea, select')].map((e) => `${e.tagName.toLowerCase()} «${e.getAttribute('aria-label') || e.getAttribute('placeholder') || ''}»`));
    console.log('   save is off; boxes:', JSON.stringify(boxes.slice(0, 14)));
    const why = dlg.locator('textarea[placeholder*="سبب"], input[placeholder*="سبب"]').first();
    if (await why.count()) await why.fill('العميل طلب قطعتين');
    const tick = dlg.getByText('تأكدت من السعر').first();
    if (await tick.count()) await tick.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  await save.click({ timeout: 3000 }).catch((e) => console.log('   click:', String(e).split('\n')[0]));
  await page.waitForTimeout(1800);
}
console.log('   calls:', JSON.stringify(writes(log, before)));
console.log('   screen:', JSON.stringify(await screen()), '| said:', JSON.stringify(await said(page)));
await page.screenshot({ path: `lock-expiry-${width}-2-after-save.png` });
console.log('   server:', line(await serverOrder(id)));
await browser.close();
```
