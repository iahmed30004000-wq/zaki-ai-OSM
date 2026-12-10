# verify4-pure.test.ts

Written by the independent reader of the shipping and intake findings. Unlike the tests of the other folders this one **passes today**: it runs the real handler over a fake database and pins what the code does now (the behaviour the finding describes). After the fix its expectations are turned round.

Supports:

- **A-094** — one hanging app endpoint holds the only worker loop: every other job waits behind «deliver-app-events»
- **A-096** — a WhatsApp message delivered late moves the conversation's «last message» and the 24-hour window backwards
- **A-129** — An app's webhook address is checked for «https://» and nothing else: the worker will post to an address inside the server's own network and show the answer's code

```ts
import { describe, expect, it } from 'vitest';
import { newTickState, tick } from '@/lib/jobs/tick';
import { isDue } from '@/lib/jobs/schedule';
import { serviceWindow } from '@/lib/whatsapp/service-window';
import { parseCompatEndpoint } from '@/lib/ai-endpoint';

/**
 * verify4 — small PURE checks, written by the verifier. Nothing here touches a database, a network or the repository.
 * Each test states the claim of a finding and passes when the code behaves as the finding says (so a PASS = the claim holds).
 */

describe('intake-12 — the worker loop is one serial walk', () => {
  it('a job whose run takes 500 s makes every later job of the same walk start 500 s late, and is due again at once', async () => {
    let clock = 1_000_000_000_000;
    const started: Record<string, number[]> = {};
    const last = new Map<string, Date>();
    const jobs = [
      { name: 'deliver-app-events', everySeconds: 60 },
      { name: 'deliver-conversions', everySeconds: 60 },
      { name: 'release-stale-claims', everySeconds: 300 },
    ];
    const deps = {
      isParked: async () => false,
      lastRun: async (n: string) => (last.has(n) ? { startedAt: last.get(n)! } : null),
      attempt: async (job: { name: string }) => {
        (started[job.name] ??= []).push(clock);
        last.set(job.name, new Date(clock));
        // fifty due rows, each waiting the full 10 s of `deliverOne`'s abort
        if (job.name === 'deliver-app-events') clock += 50 * 10_000;
        return 0;
      },
      now: () => clock,
    };
    const state = newTickState();
    const t0 = clock;
    await tick(jobs, state, deps);
    // the two jobs behind it started only after the 500 s
    expect(started['deliver-conversions'][0] - t0).toBe(500_000);
    expect(started['release-stale-claims'][0] - t0).toBe(500_000);
    // and the slow job is due again the moment it ends (it STARTED 500 s ago, its interval is 60 s)
    expect(isDue(jobs[0], last.get('deliver-app-events')!, new Date(clock))).toBe(true);
    // the next walk (one second later, as scripts/worker.ts sleeps) runs it again FIRST, for another 500 s
    clock += 1000;
    await tick(jobs, state, deps);
    expect(started['deliver-app-events'].length).toBe(2);
    // deliver-conversions (60 s) ran twice in ~1001 s instead of ~16 times
    expect(started['deliver-conversions'].length).toBe(2);
    expect(started['deliver-conversions'][1] - started['deliver-conversions'][0]).toBe(501_000);
  });
});

describe('intake-14 — the window is counted from whatever lastInboundAt holds', () => {
  it('09:00 written over 20:00 closes the window at 10:00 next morning; 20:00 would leave it open', () => {
    const d1_0900 = new Date('2026-12-01T09:00:00Z');
    const d1_2000 = new Date('2026-12-01T20:00:00Z');
    const d2_1000 = new Date('2026-12-02T10:00:00Z').getTime();
    expect(serviceWindow(d1_2000, d2_1000).open).toBe(true);
    expect(serviceWindow(d1_0900, d2_1000).open).toBe(false);
  });
});

describe('intake-15 — the registration rule against the house rule for an outside address', () => {
  // the exact refine of src/app/api/apps/route.ts:122
  const registers = (v: string) => /^https:\/\/.+/i.test(v);
  const inside = ['https://10.0.0.5/x', 'https://localhost:8443/hook', 'https://db/hook', 'https://127.0.0.1/', 'https://169.254.169.254/latest'];
  it('the app registration accepts every one of them', () => {
    for (const u of inside) expect(registers(u), u).toBe(true);
  });
  it('parseCompatEndpoint (the model address rule) refuses every one of them', () => {
    for (const u of inside) expect(parseCompatEndpoint(u).ok, u).toBe(false);
  });
  it('and both accept an ordinary public https name', () => {
    expect(registers('https://hooks.example.com/zaki')).toBe(true);
    expect(parseCompatEndpoint('https://hooks.example.com/zaki').ok).toBe(true);
  });
});
```
