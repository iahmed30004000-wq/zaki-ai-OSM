# The two real cases, 200 times in a row

The two test cases of the repository that [Appendix C of 01-findings.md](../../01-findings.md#appendix-c) is about, run as they are and run with the change of step [F-00](../../02-fix-plan.md#f-00) — the «fails before, passes after» of that step. Nothing was changed in the repository: the runs were made on copies in a scratch folder.

## What was run

Four copies, two of each test file:

- `src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx` — the case «a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door»
- `src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx` — the case «the button sits beside the link, copies the number, and nothing is sent»

A copy differs from the real file in three ways and no other:

1. its relative imports are written with the `@/` alias, because the copy lies outside `src/`;
2. the one case carries the option `{ repeats: 199 }` — vitest 5.0.0 then runs it 200 times in one go, `beforeEach` and `afterEach` included, and lists every round that failed;
3. the «with F-00» copy carries the change of the step. The «as it is» copy does not.

The whole difference between the real file and its «with F-00» copy:

```diff
--- a/src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx
+++ b/src/components/confirmation/rules-editor/simple/versions/the-save-bar-and-versions.test.tsx
@@ -2,16 +2,16 @@
 import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
 import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
 import React from 'react';
-import { ERROR_CONFLICT, docWith, fakeDoor, freshFake, ruleOf, type FakeState } from '../state/engine.fixture';
-import { DIRTY_FIRST_AR, type EngineEditor } from '../state';
+import { ERROR_CONFLICT, docWith, fakeDoor, freshFake, ruleOf, type FakeState } from '@/components/confirmation/rules-editor/simple/state/engine.fixture';
+import { DIRTY_FIRST_AR, type EngineEditor } from '@/components/confirmation/rules-editor/simple/state';
 
 let fake: FakeState;
 /** The editor the mount itself holds — the test reaches the mount's ONE hook through this spy and makes edits the way the builder (RE3c2) will: through `apply`. */
 let tap: EngineEditor;
 vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
 vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
-vi.mock('../state', async (original) => {
-  const real = await original<typeof import('../state')>();
+vi.mock('@/components/confirmation/rules-editor/simple/state', async (original) => {
+  const real = await original<typeof import('@/components/confirmation/rules-editor/simple/state')>();
   return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
 });
 vi.mock('@/lib/db', () => ({ db: {} }));
@@ -34,8 +34,8 @@
   }),
 }));
 
-import { EngineEditorMount, VERSIONS_HREF } from './EngineEditorMount';
-import { conflictCountAr } from './conflictsText';
+import { EngineEditorMount, VERSIONS_HREF } from '@/components/confirmation/rules-editor/simple/versions/EngineEditorMount';
+import { conflictCountAr } from '@/components/confirmation/rules-editor/simple/versions/conflictsText';
 
 /**
  * RE3c1 — THE SAVE BAR, THE WAITING-CHANGE BANNER AND «النسخ السابقة», mounted as the page mounts them (the shell + one `useEngineEditor`), against an in-memory door.
@@ -207,7 +207,7 @@
   const pending = { document: docWith('r1', 'r2'), effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] };
   const old = { version: 0, document: docWith('r1'), replacedAt: '2026-12-02T08:00:00.000Z', byUserId: null };
 
-  it('a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door', async () => {
+  it('a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door', { repeats: 199 }, async () => {
     fake = freshFake({ pending, previous: [old] });
     const { container } = await mount();
     const banner = container.querySelector('[data-pending-banner]') as HTMLElement;
@@ -215,7 +215,7 @@
     fireEvent.click(within(banner).getByRole('button', { name: 'إلغاء' }));
     await waitFor(() => expect(container.querySelector('[data-pending-banner]')).toBeNull());
     expect(fake.pending).toBeNull();
-    expect(toasts.map((t) => t.text)).toEqual(['انلغى التعديل المعلّق']);
+    await waitFor(() => expect(toasts.map((t) => t.text)).toEqual(['انلغى التعديل المعلّق']));
   });
 
   it('the panel\'s own «إلغاء التعديل المعلّق» does the same', async () => {
```

```diff
--- a/src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx
+++ b/src/components/screens/a-copy-button-sits-beside-every-order-number.test.tsx
@@ -1,6 +1,6 @@
 // @vitest-environment jsdom
 import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
-import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
+import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
 import React from 'react';
 import { DEFAULT_WINBACK_RULE } from '@/lib/winback';
 
@@ -41,8 +41,8 @@
 vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), warn: vi.fn(), failed: vi.fn() }) }));
 vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => vi.fn(), useTell: () => vi.fn(), useConfirm: () => vi.fn() }));
 
-import { DiscountAlertsScreen } from './DiscountAlertsScreen';
-import { WinbackScreen } from './WinbackScreen';
+import { DiscountAlertsScreen } from '@/components/screens/DiscountAlertsScreen';
+import { WinbackScreen } from '@/components/screens/WinbackScreen';
 import { ProductRecentOrders } from '@/components/products/ProductRecentOrders';
 
 vi.setConfig({ testTimeout: 20000 });
@@ -150,7 +150,7 @@
     });
   });
 
-  it('the button sits beside the link, copies the number, and nothing is sent', async () => {
+  it('the button sits beside the link, copies the number, and nothing is sent', { repeats: 199 }, async () => {
     render(<WinbackScreen />);
     await screen.findByText('ORD-W1', undefined, WAIT);
     const link = screen.getByRole('link', { name: 'ORD-W1' });
@@ -158,6 +158,8 @@
     // beside it: the same cluster as the number
     expect(link.parentElement!.contains(copyOf('ORD-W1'))).toBe(true);
 
+    // the screen's own reads are over before anything is counted
+    await waitFor(() => expect(apiJson.mock.calls.map((c) => String(c[0]).split('?')[0])).toContain('/api/settings/confirmation-center'), WAIT);
     const asked = apiJson.mock.calls.length;
     await press(copyOf('ORD-W1'));
     expect(written).toEqual(['ORD-W1']);
```

Each copy was run alone, six times, on the idle machine, on the tree of this report's branch (`3fef20a` plus this folder — the two test files, the screens they draw and the test tooling are byte-identical there to the audited commit `7af334d`):

```bash
JWT_SECRET=x npx vitest run --config <a config whose include is the scratch folder and whose alias @ is src/> <the copy> -t '<the name of the case>'
```

The same can be done in the repository itself without a copy: put `{ repeats: 199 }` on the case, run the file with `-t`, and take the option off again before anything is committed.

## What it showed

Rounds that failed, out of 200, in each run:

| Copy | Run 1 | Run 2 | Run 3 | Run 4 | Run 5 | Run 6 | Failing rounds | Red runs |
|---|---|---|---|---|---|---|---|---|
| save-bar case — as it is on `main` | **3** | **3** | **4** | **2** | **4** | 0 | 16 of 1,200 | 5 of 6 |
| save-bar case — with F-00 | 0 | 0 | 0 | 0 | 0 | 0 | 0 of 1,200 | 0 of 6 |
| copy-button case — as it is on `main` | **2** | **1** | **2** | **6** | **1** | **4** | 16 of 1,200 | 6 of 6 |
| copy-button case — with F-00 | 0 | 0 | 0 | 0 | 0 | 0 | 0 of 1,200 | 0 of 6 |

**As they are, the two cases fail — with the very lines CI printed.** The save-bar case (run 1):

```text
 FAIL  the waiting change and the versions > a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door
 FAIL  the waiting change and the versions > a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door
 FAIL  the waiting change and the versions > a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door
AssertionError: expected [] to deeply equal [ 'انلغى التعديل المعلّق' ]

- Expected
+ Received

- [
-   "انلغى التعديل المعلّق",
- ]
+ []

 ❯ save-bar.unfixed.test.tsx:218:39
    216|     await waitFor(() => expect(container.querySelector('[data-pending-…
    217|     expect(fake.pending).toBeNull();
    218|     expect(toasts.map((t) => t.text)).toEqual(['انلغى التعديل المعلّق'…
       |                                       ^
    219|   });
    220|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 20 skipped (21)
   Start at  16:28:48
   Duration  11.86s (tests 72%, import 15%, transform 8%, environment 5%)
```

The copy-button case (run 1):

```text
 FAIL  «استرجاع العملاء» — a row that carries the phone still copies only the number > the button sits beside the link, copies the number, and nothing is sent
 FAIL  «استرجاع العملاء» — a row that carries the phone still copies only the number > the button sits beside the link, copies the number, and nothing is sent
AssertionError: expected 2 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 2

 ❯ copy-button.unfixed.test.tsx:164:39
    162|     await press(copyOf('ORD-W1'));
    163|     expect(written).toEqual(['ORD-W1']);
    164|     expect(apiJson.mock.calls.length).toBe(asked);
       |                                       ^
    165|     expect(screen.queryByRole('button', { name: 'نسخ رقم هاتف الزبون' …
    166|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 3 skipped (4)
   Start at  16:29:13
   Duration  8.07s (tests 62%, import 25%, environment 7%, transform 7%)
```

**With F-00 neither failed a single round** in 1,200 each.

**It is a rate, not a certainty.** One of the 12 «as it is» runs passed all 200 rounds (the save-bar case: 1; the copy-button case: 0). A green run before the change is therefore run again, not believed — and a single green run of the suite in CI says nothing about these two cases at all.

Why they fail is measured on the two neighbouring pages: [the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx](the-toast-of-a-cancelled-change-is-said-a-task-after-the-banner-leaves.test.tsx.md) and [the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx](the-winback-screen-starts-a-second-read-after-its-rows-are-drawn.test.tsx.md).
