# the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx

A measurement written by the audit — **not a failing test, and not a test to merge**. It passes: it counts how often an existing test of the repository would have failed, and shows that the fix holds. Kept here as text; to run it see [../README.md](../README.md) (set `AUDIT_OUT` to a file: the numbers are written there, because the default reporter does not print the console of a passing test).

Belongs to [Appendix C of 01-findings.md](../../01-findings.md#appendix-c) and step [F-00](../../02-fix-plan.md#f-00); the CI history behind it is [ci-history.md](ci-history.md).

It measures `src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx`, lines 155-164 — the case «the button sits beside the link, copies the number, and nothing is sent».

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { appendFileSync } from 'node:fs';
import { DEFAULT_WINBACK_RULE } from '@/lib/winback';

/**
 * AUDIT MEASUREMENT — not a test to merge.
 *
 * `src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx:155-164` waits for the row «ORD-W1», reads
 * how many times the server was asked (`asked`, line 161), presses the copy button and expects the count unchanged
 * (line 164) — «a press asks the server nothing». But the screen itself is not done asking. Until its first answer
 * arrives it draws only the loader (`WinbackScreen.tsx:206-212`); the commit that draws the rows is also the commit that
 * mounts `WinbackSettingsCard` (`WinbackScreen.tsx:301`), and the card reads `/api/settings/confirmation-center` from a
 * passive effect of its own mount (`WinbackSettingsCard.tsx:35`, `:44`). `findByText` returns one `setTimeout(0)` after
 * it saw the row; React runs that effect in its own scheduler task. When the effect runs after line 161, the count moves
 * from 1 to 2 with no copy involved, and line 164 fails «expected 2 to be 1» — what CI printed on `main` five times.
 *
 * Same mocks and the same answer as the real file.
 * PART 1 — each round: draw the screen, wait for the row, note which reads have started where line 161 counts them, then
 *          let the screen settle and note them again. Nothing is pressed.
 * PART 2 — the fix, each round: the real test's own lines, with the count read only after the screen's own reads are
 *          over; then the press, and the count must stay where it was — also after the screen has settled.
 */
const { apiJson, apiFetch } = vi.hoisted(() => ({ apiJson: vi.fn(), apiFetch: vi.fn() }));
vi.mock('@/lib/api-client', () => ({
  apiJson: (...a: unknown[]) => apiJson(...a),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), warn: vi.fn(), failed: vi.fn() }) }));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => vi.fn(), useTell: () => vi.fn(), useConfirm: () => vi.fn() }));

import { WinbackScreen } from '@/components/screens/WinbackScreen';

const ROUNDS = Number(process.env.ROUNDS ?? 200);
const WAIT = { timeout: 8000 };
/** Long enough for a debounced second read of the list (`usePagedList`, 250 ms) to show itself if there were one. */
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 400);
/** The measurement is written to a file: the default reporter does not print a passing test's console. */
const say = (line: string) => appendFileSync(process.env.AUDIT_OUT ?? '/dev/null', `${line}\n`);

let written: string[];
async function press(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
}
const copyOf = (number: string) => screen.getAllByRole('button', { name: `نسخ رقم الطلب ${number}` })[0];

beforeEach(() => {
  vi.clearAllMocks();
  written = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async (t: string) => void written.push(t)) },
  });
  apiJson.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method) throw new Error('a copy asked the server');
    return {
      rows: [
        {
          id: 'w1',
          orderNumber: 'ORD-W1',
          customer: { fullName: 'عميل تجريبي', phone: '0790000000' },
          product: 'ساعة',
          quantity: 1,
          sellingPrice: 40,
          discountAmount: 0,
          rejectionReason: 'PRICE_TOO_HIGH',
          rejectionNote: null,
          rejectedAt: '2026-09-20T10:00:00.000Z',
          verdict: { eligible: true, dueAt: '2026-10-04T10:00:00.000Z', maxDiscount: 10 },
        },
      ],
      pagination: { total: 1, page: 1, limit: 25, totalPages: 1 },
      facts: {
        views: { ready: 1, cooling: 0, skipped: 0 },
        reasons: [{ reason: 'PRICE_TOO_HIGH', count: 1 }],
        products: [{ name: 'ساعة', count: 1 }],
        periods: { '7': 1, '30': 1, '90': 1 },
        shipping: { before: 1, after: 0 },
      },
      rule: DEFAULT_WINBACK_RULE,
      canEditRule: false,
    };
  });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
});

const doorOf = (call: unknown[]) => String(call[0]).split('?')[0].replace('/api/', '');

describe('the reads of «استرجاع العملاء» when it is drawn', () => {
  it(`PART 1 — ${ROUNDS} times: which reads had started when the row was found, and which in the end?`, async () => {
    const atTheLine: Record<string, number> = {};
    const inTheEnd: Record<string, number> = {};
    let writes = 0;
    for (let i = 0; i < ROUNDS; i++) {
      apiJson.mockClear();
      render(<WinbackScreen />);
      await screen.findByText('ORD-W1', undefined, WAIT); // line 155
      const asked = apiJson.mock.calls.map(doorOf).join(' → '); // line 161's moment
      atTheLine[asked] = (atTheLine[asked] ?? 0) + 1;
      // nothing is pressed: whatever is asked from here on is the screen's own doing
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      const end = apiJson.mock.calls.map(doorOf).join(' → ');
      inTheEnd[end] = (inTheEnd[end] ?? 0) + 1;
      for (const call of apiJson.mock.calls) if ((call[1] as RequestInit | undefined)?.method) writes += 1;
      cleanup();
    }
    say(`part 1: ${JSON.stringify({ rounds: ROUNDS, settleMs: SETTLE_MS, readsStartedWhenTheRowWasFound: atTheLine, readsInTheEnd: inTheEnd, writes }, null, 1)}`);
    expect(writes).toBe(0);
  }, 900_000);

  it(`PART 2 — the fix, ${ROUNDS} times: count once the screen has finished asking, then press`, async () => {
    let held = 0;
    let moved = 0;
    for (let i = 0; i < ROUNDS; i++) {
      apiJson.mockClear();
      written = [];
      render(<WinbackScreen />);
      await screen.findByText('ORD-W1', undefined, WAIT);
      // the fix: the screen's own reads are over before anything is counted
      await waitFor(() => expect(apiJson.mock.calls.map(doorOf)).toContain('settings/confirmation-center'), WAIT);
      const asked = apiJson.mock.calls.length;
      await press(copyOf('ORD-W1'));
      expect(written).toEqual(['ORD-W1']);
      const rightAfter = apiJson.mock.calls.length;
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      if (rightAfter === asked && apiJson.mock.calls.length === asked) held += 1;
      else moved += 1;
      cleanup();
    }
    say(`part 2: ${JSON.stringify({ rounds: ROUNDS, countHeldAfterThePress: held, countMoved: moved })}`);
    expect(held).toBe(ROUNDS);
  }, 900_000);
});
```

## What it wrote

Run on the tree of this report's branch (`3fef20a` plus this folder — the test it measures, the screen it draws and the test tooling are byte-identical there to the audited commit `7af334d`), 200 rounds each time — once on the idle machine, once with eight busy processes beside it (four cores).

Idle:

```text
part 1: {
 "rounds": 200,
 "settleMs": 300,
 "readsStartedWhenTheRowWasFound": {
  "confirmation/winback → settings/confirmation-center": 196,
  "confirmation/winback": 4
 },
 "readsInTheEnd": {
  "confirmation/winback → settings/confirmation-center": 200
 },
 "writes": 0
}
part 2: {"rounds":200,"countHeldAfterThePress":200,"countMoved":0}
```

Loaded:

```text
part 1: {
 "rounds": 200,
 "settleMs": 300,
 "readsStartedWhenTheRowWasFound": {
  "confirmation/winback → settings/confirmation-center": 198,
  "confirmation/winback": 2
 },
 "readsInTheEnd": {
  "confirmation/winback → settings/confirmation-center": 200
 },
 "writes": 0
}
part 2: {"rounds":200,"countHeldAfterThePress":200,"countMoved":0}
```

- **Part 1**: the screen always ends with two reads — its list, then its settings card — and no write. Where the real test counts the calls, only the first had started in **4 of 200** rounds idle and **2 of 200** loaded: in each of those the count then moves from 1 to 2 with nothing pressed, which is «expected 2 to be 1».
- **Part 2**: with the count read only after the settings card's read has started, the count held through the press — and through 300 ms more — in **200 of 200** and **200 of 200**.
