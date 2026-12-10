# the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx

A measurement written by the audit — **not a failing test, and not a test to merge**. It passes: it counts how often an existing test of the repository would have failed, and shows that the fix holds. Kept here as text; to run it see [../README.md](../README.md) (set `AUDIT_OUT` to a file: the numbers are written there, because the default reporter does not print the console of a passing test).

Belongs to [Appendix C of 01-findings.md](../../01-findings.md#appendix-c) and step [F-00](../../02-fix-plan.md#f-00); the CI history behind it is [ci-history.md](ci-history.md).

It measures `src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx`, lines 216-218 — the case «a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door».

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import React from 'react';
import { appendFileSync } from 'node:fs';
import { docWith, fakeDoor, freshFake, type FakeState } from '@/components/confirmation/rules-editor/simple/state/engine.fixture';
import type { EngineEditor } from '@/components/confirmation/rules-editor/simple/state';

/**
 * AUDIT MEASUREMENT — not a test to merge.
 *
 * `src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx:216-218` waits for the
 * waiting-change banner to leave the page and then, on the next line and with no wait, asserts that the toast
 * «انلغى التعديل المعلّق» was said. The banner leaves in the COMMIT (`take(answer)`, useEngineEditor.ts:251); the toast is
 * said by a passive effect of that same commit (`EngineEditorMount.tsx:42-46`, on `stored`, set at useEngineEditor.ts:252).
 * `waitFor` returns one `setTimeout(0)` after it saw the commit; React runs the effect in its own scheduler task. Which of
 * the two comes first is the event loop's business.
 *
 * Same mount, same mocks, same fixture as the real file. Part 1 looks at the commit itself; part 2 repeats the real
 * file's three lines ROUNDS times and counts how often line 218 would have read an empty list.
 */
let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('@/components/confirmation/rules-editor/simple/state', async (original) => {
  const real = await original<typeof import('@/components/confirmation/rules-editor/simple/state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => null }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
const toasts: { kind: string; text: string }[] = [];
vi.mock('@/components/ui/Toast', () => ({
  useToast: () => ({
    done: (text: string) => toasts.push({ kind: 'done', text }),
    warn: (text: string) => toasts.push({ kind: 'warn', text }),
    failed: (text: string) => toasts.push({ kind: 'failed', text }),
  }),
}));

import { EngineEditorMount } from '@/components/confirmation/rules-editor/simple/versions/EngineEditorMount';

const ROUNDS = Number(process.env.ROUNDS ?? 200);
/** The measurement is written to a file: the default reporter does not print a passing test's console. */
const say = (line: string) => appendFileSync(process.env.AUDIT_OUT ?? '/dev/null', `${line}\n`);
const SAID = ['انلغى التعديل المعلّق'];
const pending = { document: docWith('r1', 'r2'), effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] };
const old = { version: 0, document: docWith('r1'), replacedAt: '2026-12-02T08:00:00.000Z', byUserId: null };

beforeEach(() => {
  window.localStorage.setItem('zaki.rulesEditor.mode', 'simple');
  toasts.length = 0;
});
afterEach(cleanup);

const mountWaiting = async () => {
  fake = freshFake({ pending, previous: [old] });
  toasts.length = 0;
  const utils = render(<EngineEditorMount lines={[]} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const pressCancel = (container: HTMLElement) =>
  fireEvent.click(within(container.querySelector('[data-pending-banner]') as HTMLElement).getByRole('button', { name: 'إلغاء' }));

describe('the toast of a cancelled waiting change', () => {
  it('PART 1 — at the commit that removes the banner the toast has not been said yet; it is said afterwards', async () => {
    const { container } = await mountWaiting();
    pressCancel(container);
    const saidAtTheCommit = await new Promise<string[]>((resolve) => {
      const seen = new MutationObserver(() => {
        if (container.querySelector('[data-pending-banner]')) return;
        seen.disconnect();
        resolve(toasts.map((t) => t.text));
      });
      seen.observe(container, { childList: true, subtree: true });
    });
    await waitFor(() => expect(toasts.map((t) => t.text)).toEqual(SAID));
    say(`part 1: said at the commit = ${JSON.stringify(saidAtTheCommit)} · said afterwards = ${JSON.stringify(toasts.map((t) => t.text))}`);
    expect(saidAtTheCommit).toEqual([]);
  });

  it(`PART 2 — the real file's three lines, ${ROUNDS} times: how often is the list still empty at line 218?`, async () => {
    let saidAtTheLine = 0;
    let emptyAtTheLine = 0;
    let saidAfterAWait = 0;
    for (let i = 0; i < ROUNDS; i++) {
      const { container } = await mountWaiting();
      pressCancel(container);
      await waitFor(() => expect(container.querySelector('[data-pending-banner]')).toBeNull()); // line 216
      expect(fake.pending).toBeNull(); //                                                           line 217
      if (toasts.length === 1) saidAtTheLine += 1; //                                               line 218's moment
      else emptyAtTheLine += 1;
      await waitFor(() => expect(toasts.map((t) => t.text)).toEqual(SAID)); // the fix: wait for what an effect says
      saidAfterAWait += 1;
      cleanup();
    }
    say(`part 2: ${JSON.stringify({ rounds: ROUNDS, saidAtTheLine, emptyAtTheLine, saidAfterAWait })}`);
    expect(saidAfterAWait).toBe(ROUNDS);
  }, 600_000);
});
```

## What it wrote

Run on the tree of this report's branch (`3fef20a` plus this folder — the test it measures, the screen it draws and the test tooling are byte-identical there to the audited commit `7af334d`), 200 rounds each time — once on the idle machine, once with eight busy processes beside it (four cores).

Idle:

```text
part 1: said at the commit = [] · said afterwards = ["انلغى التعديل المعلّق"]
part 2: {"rounds":200,"saidAtTheLine":196,"emptyAtTheLine":4,"saidAfterAWait":200}
```

Loaded:

```text
part 1: said at the commit = [] · said afterwards = ["انلغى التعديل المعلّق"]
part 2: {"rounds":200,"saidAtTheLine":198,"emptyAtTheLine":2,"saidAfterAWait":200}
```

- **Part 1**: at the commit that removes the banner the toast has not been said; it is said afterwards. The window exists every time.
- **Part 2**: on the line where the real test asserts it, the list was still empty in **4 of 200** rounds idle and **2 of 200** loaded — each of those is the red run CI printed. Waited for, the toast was said in **200 of 200** and **200 of 200**: the product is right, and the wait is the whole fix.
