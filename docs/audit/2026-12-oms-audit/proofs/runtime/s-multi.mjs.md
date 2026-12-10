# s-multi.mjs

Several order-window scenarios: note not added (s6), piece colour not saved (s7), double press (s8), two people (s9), offline (s12).

Ran against the local copy only (`http://localhost:3100`, a throw-away Postgres, invented data). Its output is quoted in the finding.

Proves:

- **A-004** — A colour changed in «المقاس واللون لكل قطعة» but not saved is dropped by «تأكيد الطلب», and the box silently flips back
- **A-006** — A refused «تأكيد» shows a green tick and writes the reason behind the dialog; the window never re-reads after the refusal, and every retry writes one more call line «CONFIRMED» on an order that is not
- **A-020** — A note typed in «ملاحظات داخلية» but not added is not saved by a decision, and one order window fires about seventeen reads (the governorates four times)

```js
// More order-window experiments on fresh fake orders (LOCAL app). Usage: node s-multi.mjs s6 s7 s8 s9 s11 s12
import { launch, contextFor, WIDTHS, mkOrder, serverOrder, apiAs, line, openWindow, said, writes, settle, BASE } from './ow.mjs';
const want = new Set(process.argv.slice(2));
const browser = await launch();
const ctx = await contextFor(browser, 'walk-admin2@audit.test', WIDTHS.desk);
const attempts = async (id) => { const s = await apiAs(); const r = await s.get(`/api/orders/${id}/contact-attempts`); const a = r.json?.attempts ?? r.json ?? []; return (Array.isArray(a) ? a : []).map((x) => `${x.channel ?? x.type ?? ''}:${x.result ?? x.outcome ?? ''}`); };
const notes = async (id) => { const s = await apiAs(); const r = await s.get(`/api/orders/${id}/notes`); const a = r.json?.notes ?? r.json ?? []; return (Array.isArray(a) ? a : []).map((x) => x.body ?? x.text ?? x.note); };
const confirmVia = async (page, dlg) => { await dlg.getByRole('button', { name: 'تأكيد الطلب', exact: true }).first().click(); await page.waitForTimeout(400); return page.getByRole('dialog').last().getByRole('button', { name: 'تأكيد', exact: true }); };

if (want.has('s6')) {
  console.log('\n== S6 — a note typed in «ملاحظات داخلية» but not added, then confirm');
  const id = await mkOrder({ sku: 'AUD-SY-CREAM', name: 'زبون الملاحظة' });
  const { page, log, dlg } = await openWindow(ctx, id);
  await dlg.getByPlaceholder('اكتب ملاحظة لمن يكمل هذا الطلب…').fill('العميل يريد التوصيل بعد الخامسة مساءً');
  const n = log.api.length;
  await (await confirmVia(page, dlg)).click();
  await settle(page, 4000);
  console.log('   writes:', writes(log, n).join(' | '));
  console.log('   server:', line(await serverOrder(id)), '· notes saved:', JSON.stringify(await notes(id)));
  console.log('   note box now holds:', JSON.stringify(await dlg.getByPlaceholder('اكتب ملاحظة لمن يكمل هذا الطلب…').inputValue().catch(() => '(gone)')));
  await page.close();
}
if (want.has('s7')) {
  console.log('\n== S7 — a piece colour changed on screen but «حفظ القطع» not pressed, then confirm');
  const id = await mkOrder({ name: 'زبون اللون' });
  const { page, log, dlg } = await openWindow(ctx, id);
  const sel = () => dlg.locator('select').filter({ hasText: 'S · أسود' }).first();
  await sel().selectOption({ index: 1 });
  await dlg.getByRole('button', { name: 'حفظ القطع' }).click();
  await settle(page, 3000);
  const s = await apiAs();
  const savedPieces = async () => ((await s.get(`/api/orders/${id}/pieces`)).json?.lines ?? []).map((l) => l.units.map((u) => u.variantName ?? u.label ?? u.variantId?.slice(0, 6)));
  console.log('   saved pieces:', JSON.stringify(await savedPieces()), '· box shows:', await sel().evaluate((e) => e.selectedOptions[0].innerText));
  await sel().selectOption({ index: 5 });
  console.log('   she changes the box to:', await sel().evaluate((e) => e.selectedOptions[0].innerText), '(not saved)');
  const n = log.api.length;
  await (await confirmVia(page, dlg)).click();
  await settle(page, 4000);
  console.log('   writes:', writes(log, n).join(' | '));
  console.log('   server:', line(await serverOrder(id)), '· saved pieces:', JSON.stringify(await savedPieces()));
  console.log('   box shows after confirm:', await sel().evaluate((e) => e.selectedOptions[0].innerText).catch(() => '(gone)'));
  await page.close();
}
if (want.has('s8')) {
  console.log('\n== S8 — «تأكيد» pressed twice in the same instant');
  const id = await mkOrder({ sku: 'AUD-SY-CREAM', name: 'زبون النقرتين' });
  const { page, log, dlg } = await openWindow(ctx, id);
  const btn = await confirmVia(page, dlg);
  const n = log.api.length;
  await btn.evaluate((b) => { b.click(); b.click(); });
  await settle(page, 5000);
  console.log('   writes:', writes(log, n).join(' | '));
  console.log('   server:', line(await serverOrder(id)), '· attempts:', JSON.stringify(await attempts(id)));
  await page.close();
}
if (want.has('s9')) {
  console.log('\n== S9 — two people on one order: B saves 2 pieces while A still sees 1, then A confirms');
  const id = await mkOrder({ sku: 'AUD-SY-CREAM', name: 'زبون الشخصين' });
  const { page, log, dlg } = await openWindow(ctx, id);
  const other = await apiAs('walk-admin@audit.test');
  const p = (await serverOrder(id));
  const r = await other.patch('/api/orders/' + id, { expectedVersion: p.version, items: [{ productId: p.productId, quantity: 2, unitPrice: '18', priceChecked: true }], discountAmount: 0, customerNotes: null, reason: 'طلب العميل قطعتين' });
  console.log('   B saved 2 pieces:', r.status, (r.text || '').slice(0, 120));
  console.log('   server now:', line(await serverOrder(id)));
  const n = log.api.length;
  await (await confirmVia(page, dlg)).click();
  await settle(page, 5000);
  console.log('   A pressed confirm → writes:', writes(log, n).join(' | '));
  console.log('   A was told:', JSON.stringify(await said(page)));
  const visible = await page.getByRole('dialog').last().innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 260));
  console.log('   top dialog now:', JSON.stringify(visible));
  console.log('   server:', line(await serverOrder(id)), '· attempts:', JSON.stringify(await attempts(id)));
  await page.screenshot({ path: 's9-after.png' });
  await page.close();
}
if (want.has('s11')) {
  console.log('\n== S11 — the page dies between the two requests of «تأكيد» (attempt logged, confirmation never sent)');
  const id = await mkOrder({ sku: 'AUD-SY-CREAM', name: 'زبون نصف التأكيد' });
  const { page, log, dlg } = await openWindow(ctx, id);
  await page.route('**/api/orders/*/confirmation', (route) => route.abort('connectionfailed'));
  const n = log.api.length;
  await (await confirmVia(page, dlg)).click();
  await settle(page, 4000);
  console.log('   writes:', writes(log, n).join(' | '), '· failed:', JSON.stringify(log.failed.slice(-2)));
  console.log('   she was told:', JSON.stringify(await said(page)), '· top dialog:', JSON.stringify((await page.getByRole('dialog').last().innerText()).replace(/\s+/g, ' ').slice(0, 200)));
  console.log('   server:', line(await serverOrder(id)), '· attempts:', JSON.stringify(await attempts(id)));
  await page.close();
}
if (want.has('s12')) {
  console.log('\n== S12 — offline when «تأكيد» is pressed');
  const id = await mkOrder({ sku: 'AUD-SY-CREAM', name: 'زبون بلا شبكة' });
  const { page, log, dlg } = await openWindow(ctx, id);
  const btn = await confirmVia(page, dlg);
  await ctx.setOffline(true);
  await btn.click();
  await page.waitForTimeout(2500);
  console.log('   she was told:', JSON.stringify(await said(page)), '· top dialog:', JSON.stringify((await page.getByRole('dialog').last().innerText()).replace(/\s+/g, ' ').slice(0, 260)));
  await page.screenshot({ path: 's12-offline.png' });
  await ctx.setOffline(false);
  console.log('   server:', line(await serverOrder(id)), '· attempts:', JSON.stringify(await attempts(id)));
  await page.close();
}
await browser.close();
```
