# api.mjs

A small HTTP client for the LOCAL app only; it refuses any other address.

```js
// Tiny HTTP client for the LOCAL app only. Keeps one cookie jar per signed-in user.
import fs from 'node:fs';
export const BASE = process.env.AUDIT_BASE || 'http://localhost:3100';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) throw new Error('local only');
const envFile = fs.readFileSync('<scratch>/env.sh', 'utf8');
export const FIXTURE_PASSWORD = /SEED_DEMO_PASSWORD="([^"]+)"/.exec(envFile)[1];

const STATE_DIR = '<scratch>/walk/state';
export class Session {
  constructor(email) { this.email = email; this.cookies = new Map(); }
  cookieHeader() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '); }
  absorb(res) {
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (v === '' || /Max-Age=0/i.test(c)) this.cookies.delete(k); else this.cookies.set(k, v);
    }
  }
  async call(method, path, body, extra = {}) {
    const headers = { Origin: BASE, Cookie: this.cookieHeader(), ...(extra.headers || {}) };
    let payload;
    if (body !== undefined && !(body instanceof FormData)) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    else payload = body;
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    this.absorb(res);
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: res.status, json, text, headers: res.headers };
  }
  get(p) { return this.call('GET', p); }
  post(p, b) { return this.call('POST', p, b ?? {}); }
  put(p, b) { return this.call('PUT', p, b ?? {}); }
  patch(p, b) { return this.call('PATCH', p, b ?? {}); }
  del(p, b) { return this.call('DELETE', p, b); }
  async login(password = FIXTURE_PASSWORD) {
    // One sign-in per account, kept in a file: the login door allows 8 sign-ins per account in five minutes and an
    // account holds two devices, so a sign-in per script run locks the scripts out and ends their own sessions.
    const file = `${STATE_DIR}/api_${this.email.replace(/[^a-z0-9]+/gi, '_')}.json`;
    if (password === FIXTURE_PASSWORD && fs.existsSync(file)) {
      try {
        const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
        this.cookies = new Map(kept.cookies);
        const probe = await this.get('/api/context');
        if (probe.status === 200) return kept.user;
        this.cookies = new Map();
      } catch { this.cookies = new Map(); }
    }
    let r;
    for (let i = 0; i < 8; i++) {
      r = await this.post('/api/auth/login', { email: this.email, password });
      if (r.status !== 429) break;
      await new Promise((res) => setTimeout(res, 40000));
    }
    if (r.status !== 200) throw new Error(`login ${this.email}: ${r.status} ${r.text.slice(0, 200)}`);
    if (password === FIXTURE_PASSWORD) {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      const session = [...this.cookies].filter(([k]) => k === 'salesflow_session');
      fs.writeFileSync(file, JSON.stringify({ cookies: session, user: r.json }));
    }
    return r.json;
  }
}
export async function signIn(email, password) { const s = new Session(email); await s.login(password); return s; }
export const show = (label, r, n = 600) => console.log(label, r.status, (r.text || '').slice(0, n));
```
