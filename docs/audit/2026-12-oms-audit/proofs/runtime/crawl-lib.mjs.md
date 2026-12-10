# crawl-lib.mjs

Browser helpers of the walk (sign-in kept per account, the inventory of a screen).

```js
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright');
import fs from 'node:fs';
import path from 'node:path';
export const BASE = process.env.AUDIT_BASE || 'http://localhost:3100';
const envFile = fs.readFileSync('<scratch>/env.sh', 'utf8');
export const FIXTURE_PASSWORD = /SEED_DEMO_PASSWORD="([^"]+)"/.exec(envFile)[1];
export const WIDTHS = { desk: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } };

export async function launch() { return chromium.launch(); }

const STATE_DIR = '<scratch>/walk/state';
/**
 * One signed-in browser context. The sign-in is done ONCE per account and kept in a state file: the login door counts
 * every sign-in per address (20 in five minutes) and an account holds two devices, so signing in for every pass would
 * lock the walk out and end its own earlier sessions.
 */
export async function contextFor(browser, email, size, opts = {}) {
  const { storeSlug: _s, fresh, ...ctxOpts } = opts;
  const base = { viewport: size, locale: 'ar', isMobile: size.width < 500, hasTouch: size.width < 500, deviceScaleFactor: 1, ...ctxOpts };
  if (!email) return browser.newContext(base);
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const want = opts.storeSlug ?? process.env.AUDIT_STORE ?? 'sy1';
  const stateFile = `${STATE_DIR}/${email.replace(/[^a-z0-9]+/gi, '_')}__${want}.json`;
  if (!fresh && fs.existsSync(stateFile)) {
    const ctx = await browser.newContext({ ...base, storageState: stateFile });
    const probe = await ctx.request.get(BASE + '/api/context');
    if (probe.ok()) return ctx;
    await ctx.close();
  }
  const ctx = await browser.newContext(base);
  let r;
  for (let i = 0; i < 8; i++) {
    r = await ctx.request.post(BASE + '/api/auth/login', { data: { email, password: FIXTURE_PASSWORD }, headers: { Origin: BASE } });
    if (r.status() !== 429) break;
    await new Promise((res) => setTimeout(res, 45000));
  }
  if (!r.ok()) throw new Error('login failed ' + email + ' ' + r.status());
  const c = await (await ctx.request.get(BASE + '/api/context')).json();
  for (const country of c.countries ?? []) {
    const sel = await ctx.request.post(BASE + '/api/context', { data: { countryId: country.id }, headers: { Origin: BASE } });
    const body = await sel.json().catch(() => ({}));
    const list = body.stores ?? (await (await ctx.request.get(BASE + '/api/context')).json()).stores ?? [];
    const store = list.find((s) => s.slug === want);
    if (store) { await ctx.request.post(BASE + '/api/context', { data: { countryId: country.id, storeId: store.id }, headers: { Origin: BASE } }); break; }
  }
  await ctx.storageState({ path: stateFile });
  return ctx;
}

/** Everything a person could press or fill, as drawn right now. */
export async function inventory(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const txt = (el) => (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const labelOf = (el) => {
      if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
      if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return l.innerText.replace(/\s+/g, ' ').trim(); }
      const wrap = el.closest('label'); if (wrap) return wrap.innerText.replace(/\s+/g, ' ').trim().slice(0, 80);
      return el.getAttribute('placeholder') || el.getAttribute('name') || '';
    };
    const main = document.querySelector('main') || document.body;
    const q = (sel, root = document) => [...root.querySelectorAll(sel)].filter(vis);
    const vw = document.documentElement.clientWidth;
    const overflowers = [];
    for (const el of q('main *, [role=dialog] *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > vw + 2 || r.left < -2)) {
        // skip elements inside a horizontal scroller
        let p = el.parentElement, scrolled = false;
        while (p && p !== document.body) { const s = getComputedStyle(p); if ((s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden' || s.overflowX === 'clip') ) { scrolled = true; break; } p = p.parentElement; }
        if (!scrolled) overflowers.push({ tag: el.tagName.toLowerCase(), cls: (el.className?.toString?.() || '').slice(0, 80), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 50), left: Math.round(r.left), right: Math.round(r.right) });
      }
    }
    const small = [];
    for (const el of q('main button, main a[href], main [role=button], main input[type=checkbox], main select')) {
      const r = el.getBoundingClientRect();
      if (r.height < 36 || r.width < 36) small.push({ text: txt(el).slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return {
      title: document.title,
      h1: q('h1, h2').slice(0, 12).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 80)),
      tabs: q('[role=tab]').map((e) => ({ text: txt(e), selected: e.getAttribute('aria-selected') })),
      buttons: q('button, [role=button]', main).map((e) => ({ text: txt(e), disabled: e.disabled || e.getAttribute('aria-disabled') === 'true' })),
      links: q('a[href]', main).map((e) => ({ text: txt(e), href: e.getAttribute('href') })).slice(0, 150),
      inputs: q('input, textarea, select', main).map((e) => ({ tag: e.tagName.toLowerCase(), type: e.getAttribute('type') || '', label: labelOf(e).slice(0, 80), value: (e.value || '').slice(0, 30), disabled: e.disabled })),
      tables: q('table', main).map((t) => [...t.querySelectorAll('th')].map((th) => th.innerText.replace(/\s+/g, ' ').trim()).slice(0, 30)),
      dialogs: q('[role=dialog]').map((d) => (d.getAttribute('aria-label') || d.querySelector('h2,h3')?.innerText || '').slice(0, 80)),
      alerts: q('[role=alert]').map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 160)),
      scrollWidth: document.documentElement.scrollWidth, clientWidth: vw,
      bodyOverflowX: document.documentElement.scrollWidth > vw + 2,
      overflowers: overflowers.slice(0, 12),
      smallTargets: small.slice(0, 25), smallCount: small.length,
      textLen: (main.innerText || '').length,
      nav: q('nav a[href]').map((e) => ({ text: txt(e), href: e.getAttribute('href') })).slice(0, 80),
    };
  });
}

export function watch(page) {
  const log = { console: [], pageErrors: [], failed: [], api: [] };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.console.push({ type: m.type(), text: m.text().slice(0, 400) }); });
  page.on('pageerror', (e) => log.pageErrors.push(String(e).slice(0, 500)));
  page.on('requestfailed', (r) => log.failed.push({ url: r.url().replace(BASE, ''), err: r.failure()?.errorText }));
  page.on('response', async (res) => {
    const u = res.url();
    if (!u.startsWith(BASE + '/api/')) return;
    const req = res.request();
    const timing = req.timing();
    log.api.push({ m: req.method(), p: u.replace(BASE, '').slice(0, 200), s: res.status(), ms: Math.round(timing.responseEnd > 0 ? timing.responseEnd : -1) });
  });
  return log;
}

export async function settle(page, ms = 6000) {
  try { await page.waitForLoadState('networkidle', { timeout: ms }); } catch {}
  await page.waitForTimeout(350);
  // the first-visit tour covers the screen: tick «do not explain again» and skip it
  try {
    const skip = page.getByRole('button', { name: 'تخطّي' });
    if (await skip.isVisible({ timeout: 300 })) {
      const never = page.getByText('ما بدي أشرح مرة ثانية');
      if (await never.isVisible({ timeout: 200 }).catch(() => false)) await never.click({ timeout: 1000 }).catch(() => {});
      await skip.click({ timeout: 1000 });
      await page.waitForTimeout(250);
    }
  } catch {}
}

export function saveJson(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 1)); }
```
