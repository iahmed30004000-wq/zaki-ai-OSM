# press.mjs

The press pass: every button of every screen, on a throw-away copy of the local database.

```js
// Press every button of every screen once (on a COPY of the scratch database, port 3103) and record what happens:
// a dialog (its title, fields and buttons), a menu, a navigation, the API calls made, a page error, a toast.
// A dialog is read and then closed with «إلغاء»/Escape — its own buttons are listed, not pressed.
// Rows that repeat (a table's rows, a list's cards) are pressed once: the first row stands for the rest.
// Usage: AUDIT_BASE=http://localhost:3103 node press.mjs <email> <urls.json> <outDir> <desk|phone> [--store=sy1] [--shard=i/n]
import { launch, contextFor, watch, settle, saveJson, BASE, WIDTHS } from './crawl-lib.mjs';
import fs from 'node:fs';
const [,, email, listFile, outDir, wname = 'desk', ...flags] = process.argv;
if (!/localhost:3103|127\.0\.0\.1:3103/.test(BASE)) { console.error('press.mjs runs only against the database copy on port 3103'); process.exit(1); }
let urls = JSON.parse(fs.readFileSync(listFile, 'utf8'));
const flag = (n) => (flags.find((f) => f.startsWith(`--${n}=`)) || '').slice(n.length + 3) || undefined;
const storeSlug = flag('store');
const shard = flag('shard');
if (shard) { const [i, n] = shard.split('/').map(Number); urls = urls.filter((_, k) => k % n === i); }
const SKIP = /تسجيل الخروج|^خروج$|اخرج من كل الأجهزة|عاين كـ|سجّل خروج/;
const MAX = 40, MAX_TAB = 14;
const browser = await launch();
const ctx = await contextFor(browser, email, WIDTHS[wname], { storeSlug });
const results = [];
const scope = 'main button:visible, main [role=button]:visible';
const OVER = '[role=dialog]:visible, [role=alertdialog]:visible, [role=menu]:visible, [role=listbox]:visible';
const readButtons = (page) => page.locator(scope).evaluateAll((els) => els.map((b) => {
  const t = (b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const row = b.closest('tr, li, [role=row], article');
  let rep = false;
  if (row) { let p = row.previousElementSibling; while (p) { if (p.tagName === row.tagName && (p.matches('[role=button]') || p.querySelector('button, [role=button]'))) { rep = true; break; } p = p.previousElementSibling; } }
  return { t, d: b.disabled || b.getAttribute('aria-disabled') === 'true', rep, tab: b.getAttribute('role') === 'tab' };
}));
const readOverlay = (page) => page.evaluate(() => {
  const txt = (e) => (e?.innerText || e?.getAttribute?.('aria-label') || '').replace(/\s+/g, ' ').trim();
  const dlgs = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].filter((d) => d.offsetWidth || d.offsetHeight);
  const d = dlgs[dlgs.length - 1];
  const menu = [...document.querySelectorAll('[role=menu], [role=listbox]')].filter((m) => m.offsetWidth || m.offsetHeight).pop();
  const out = {};
  if (d) out.dialog = {
    title: txt(d.querySelector('h1,h2,h3,[id$=title]')).slice(0, 90) || d.getAttribute('aria-label') || '',
    inputs: [...d.querySelectorAll('input, select, textarea')].filter((e) => e.type !== 'hidden').map((e) => ({ tag: e.tagName.toLowerCase(), type: e.getAttribute('type') || '', label: (e.labels?.[0] ? txt(e.labels[0]) : e.getAttribute('aria-label') || e.getAttribute('placeholder') || '').slice(0, 60), disabled: e.disabled })).slice(0, 40),
    buttons: [...d.querySelectorAll('button, [role=button]')].map((b) => ({ text: txt(b).slice(0, 50), disabled: b.disabled || b.getAttribute('aria-disabled') === 'true' })).slice(0, 40),
    count: dlgs.length,
  };
  if (menu) out.menu = [...menu.querySelectorAll('[role=menuitem], [role=option], button, a')].map((e) => txt(e).slice(0, 50)).filter(Boolean).slice(0, 30);
  const toasts = [...document.querySelectorAll('[role=alert], [role=status], [data-sonner-toast]')].map((e) => txt(e).slice(0, 140)).filter(Boolean).slice(0, 4);
  if (toasts.length) out.toasts = toasts;
  return out;
});
const norm = (t) => t.replace(/[0-9٠-٩]+([.,:/-][0-9٠-٩]+)*/g, '#').slice(0, 40);
async function open(page, url) { await page.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 45000 }); await settle(page, 2500); }
async function closeOverlays(page) {
  for (let k = 0; k < 3; k++) {
    if (!(await page.locator(OVER).count())) return true;
    const cancel = page.locator('[role=dialog]:visible, [role=alertdialog]:visible').last().getByRole('button', { name: /^(إلغاء|الغاء|إغلاق|أغلق|تراجع|لا|رجوع|ليس الآن)$/ }).first();
    if (await cancel.count()) await cancel.click({ timeout: 1200 }).catch(() => {}); else await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  }
  return !(await page.locator(OVER).count());
}
/** Press the buttons listed in `names` (already read from the page); `enter` re-enters the tab after a reload. */
async function pressAll(page, log, url, names, done, out, limit, enter) {
  let pressed = 0;
  for (let i = 0; i < names.length && pressed < limit; i++) {
    const { t, d, rep, tab } = names[i];
    if (rep) continue;
    const key = norm(t) || `(icon #${i})`;
    if (done.has(key)) continue; done.add(key);
    if (d) { out.push({ button: t || key, shut: true }); continue; }
    if (SKIP.test(t)) { out.push({ button: t, skipped: true }); continue; }
    const p = { button: t || key }; if (tab) p.tab = true;
    const apiFrom = log.api.length, errFrom = log.pageErrors.length, conFrom = log.console.length;
    let dirty = false;
    try {
      let b = page.locator(scope).nth(i);
      const now = await b.evaluate((e) => (e.innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 60), null, { timeout: 1500 }).catch(() => null);
      if (now !== t && t) b = page.locator(scope).filter({ hasText: t }).first();
      await b.click({ timeout: 2000 });
      await page.waitForTimeout(550);
      Object.assign(p, await readOverlay(page));
      const here = page.url().replace(BASE, '');
      if (here.split('?')[0].split('#')[0] !== url.split('?')[0]) { p.navigated = here; dirty = true; }
      else if (here !== url) { p.query = here; dirty = true; }
    } catch (e) { p.error = String(e).split('\n')[0].slice(0, 140); dirty = true; }
    p.api = log.api.slice(apiFrom).map((a) => `${a.m} ${a.p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').slice(0, 90)} ${a.s}`);
    if (!p.api.length) delete p.api;
    if (log.pageErrors.length > errFrom) p.pageErrors = log.pageErrors.slice(errFrom).map((x) => x.slice(0, 200));
    const cons = log.console.slice(conFrom).filter((c) => c.type === 'error').map((c) => c.text.slice(0, 160));
    if (cons.length) p.console = cons;
    out.push(p); pressed++;
    try {
      if (!p.navigated && !(await closeOverlays(page))) { p.stuck = true; dirty = true; }
      if (dirty) { await open(page, url); if (enter) await enter(); }
    } catch { /* next button */ }
  }
}
for (const url of urls) {
  const page = await ctx.newPage();
  const log = watch(page);
  const rec = { url, width: wname, presses: [], tabs: [] };
  const t0 = Date.now();
  try {
    await open(page, url);
    rec.landed = page.url().replace(BASE, '');
    const names = await readButtons(page);
    rec.total = names.length; rec.repeated = names.filter((n) => n.rep).length;
    const done = new Set();
    await pressAll(page, log, url, names, done, rec.presses, MAX, null);
    // the other tabs of the screen: enter each, press what it alone holds
    const tabs = names.filter((n) => n.tab && n.t && !n.d).map((n) => n.t).slice(0, 8);
    for (const tab of tabs) {
      if (Date.now() - t0 > 240000) { rec.cut = 'time'; break; }
      const enter = async () => { await page.locator('main [role=tab]:visible').filter({ hasText: tab }).first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(600); };
      await open(page, url); await enter();
      const inTab = await readButtons(page);
      const tr = { tab, total: inTab.length, presses: [] };
      await pressAll(page, log, url, inTab, done, tr.presses, MAX_TAB, enter);
      rec.tabs.push(tr);
    }
  } catch (e) { rec.error = String(e).slice(0, 200); }
  rec.ms = Date.now() - t0;
  results.push(rec);
  saveJson(`${outDir}/press.json`, results);
  const n = [...rec.presses, ...rec.tabs.flatMap((t) => t.presses)];
  console.log(wname, url, 'buttons', rec.total ?? '?', 'pressed', n.filter((x) => !x.shut && !x.skipped).length, 'dialogs', n.filter((x) => x.dialog).length, 'nav', n.filter((x) => x.navigated).length, 'writes', n.reduce((s, x) => s + (x.api ?? []).filter((a) => !a.startsWith('GET')).length, 0), 'errors', n.filter((x) => x.pageErrors).length, 'missed', n.filter((x) => x.error).length, Math.round(rec.ms / 1000) + 's');
  await page.close();
}
await browser.close();
```
