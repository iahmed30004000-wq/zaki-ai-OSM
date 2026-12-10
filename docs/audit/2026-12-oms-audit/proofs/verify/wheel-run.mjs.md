# wheel-run.mjs

Drives `wheel.html` in headless Chrome (no network). Result of the run: focused box 250 → 249 on one notch, the page did not scroll; unfocused it stayed 250; with a `wheel → blur()` guard it stayed 250.

```js
// Drives a local headless Chrome over the DevTools PIPE (no TCP port) against a local file.
// Question: does a FOCUSED <input type="number"> change its value when the wheel is rolled with the pointer over it?
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [, , chrome, pagePath, profileDir] = process.argv;
const pageUrl = pathToFileURL(pagePath).href;

const child = spawn(
  chrome,
  [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-pipe',
    `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check',
    // Nothing leaves this machine: no background services, every name unresolvable, every request to a dead local proxy.
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-default-apps',
    '--disable-domain-reliability', '--disable-client-side-phishing-detection', '--metrics-recording-only',
    '--proxy-server=http://127.0.0.1:1', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication',
    '--window-size=1200,800',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] }
);

const toChrome = child.stdio[3];
const fromChrome = child.stdio[4];
let nextId = 1;
const waiting = new Map();
let buffer = Buffer.alloc(0);

fromChrome.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  let end;
  while ((end = buffer.indexOf(0)) !== -1) {
    const text = buffer.subarray(0, end).toString('utf8');
    buffer = buffer.subarray(end + 1);
    let msg;
    try { msg = JSON.parse(text); } catch { continue; }
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  }
});

function send(method, params = {}, sessionId) {
  const id = nextId++;
  const payload = { id, method, params, ...(sessionId ? { sessionId } : {}) };
  toChrome.write(JSON.stringify(payload) + '\0');
  return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function evaluate(sessionId, expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}

async function oneCase(variant, focused) {
  const { targetId } = await send('Target.createTarget', { url: `${pageUrl}#${variant}` });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  for (let i = 0; i < 50; i++) {
    if (await evaluate(sessionId, 'window.__ready === true').catch(() => false)) break;
    await sleep(100);
  }
  const rect = await evaluate(
    sessionId,
    `(() => { const b = document.getElementById('amount'); b.value = '250'; ${focused ? 'b.focus();' : 'b.blur();'}
       const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, focused: document.activeElement === b }; })()`
  );
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y }, sessionId);
  await sleep(150);
  // One notch down (deltaY > 0 scrolls the page down), with the pointer on the box.
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rect.x, y: rect.y, deltaX: 0, deltaY: 100 }, sessionId);
  await sleep(500);
  const afterDown = await evaluate(sessionId, `({ value: document.getElementById('amount').value, scrollY: Math.round(window.scrollY), seen: window.__wheelSeen, focused: document.activeElement === document.getElementById('amount') })`);
  await send('Target.closeTarget', { targetId });
  return { variant, focusedBefore: rect.focused, afterOneNotchDown: afterDown };
}

const killer = setTimeout(() => { console.error('timeout'); child.kill('SIGKILL'); process.exit(2); }, 60_000);

try {
  const version = await send('Browser.getVersion');
  console.log('browser:', version.product);
  const cases = [
    ['react', true],
    ['react', false],
    ['bare', true],
    ['bare', false],
    ['guard', true],
  ];
  for (const [variant, focused] of cases) {
    console.log(JSON.stringify(await oneCase(variant, focused)));
  }
} catch (e) {
  console.error('failed:', e.message);
  process.exitCode = 1;
} finally {
  clearTimeout(killer);
  try { await send('Browser.close'); } catch { /* already gone */ }
  setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 1500).unref();
}
```
