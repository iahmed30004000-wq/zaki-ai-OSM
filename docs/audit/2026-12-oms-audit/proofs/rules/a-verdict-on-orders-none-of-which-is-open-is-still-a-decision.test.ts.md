# a-verdict-on-orders-none-of-which-is-open-is-still-a-decision.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-037** — a «keep one» duplicates rule with no «مرحلة» chip makes «جرّب على أمس» answer 500 and loses the import's decision

```ts
import { describe, expect, it } from 'vitest';
import { planOf } from '@/lib/confirmation-center/rules-engine/duplicates/plan';
import { stageOf, type OrderShape } from '@/lib/confirmation-center/rules-engine/duplicates/shape';
import { dryRunDuplicates } from '@/lib/confirmation-center/rules-engine/duplicates/yesterday';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { OrderFacts } from '@/lib/confirmation-center/rules-engine/registry';
import { emptyDuplicatesForm, validateDuplicates } from '@/components/confirmation/rules-editor/simple/duplicates/model';

/**
 * AUDIT PROOF (rules-11) — a «keep one» verdict when none of the orders is open.
 *
 * `planOf` takes the open orders of the group and keeps the first of them: `keepOne(plan, open, [...open].sort(best)[0])`. With no open order that first one is `undefined` and `keepOne`
 * reads `keep.id` — a TypeError. Nothing between it and the callers catches it (`decide.ts › decideDuplicates`), so:
 *   · «جرّب على أمس» reads yesterday's orders «بحالتها اليوم» (`yesterday.ts › sideOf`): a pair of yesterday that was worked since (confirmed, or one of them refused) has no open order, and
 *     the dry-run door answers 500 for the whole card — the pull's replay with it (`dry-run/route.ts`: `await duplicatesDryRun(…)` under the route's one catch);
 *   · at the file import (orders arrive CONFIRMED) `handleIntakeDuplicates` swallows it with the decision row and the alert.
 * It needs a rule that keeps one and names no «مرحلة» — which the card «قواعد المكرر» lets her build: every chip is optional (`validateDuplicates` asks a name and a verdict or an alert).
 * A verdict that finds nothing to cancel is still a decision: keep, cancel nothing.
 */
const NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = { startMs: Date.parse('2026-12-09T00:00:00Z'), endMs: Date.parse('2026-12-10T00:00:00Z') };
const order = (id: string, over: Partial<OrderShape> = {}): OrderShape => ({
  id, orderNumber: `#${id}`, createdAtMs: NOW, confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', claimedById: null, followUpAtMs: null,
  lines: [{ productId: 'p1', quantity: 1, variant: null }], price: 10, offerId: null, name: 'SAME', address: 'SAME', ...over,
});
const FACTS: OrderFacts = { bucket: 'NEW', confirmationStatus: 'CONFIRMED', ageMinutes: 0, source: null, channelKind: null, productId: 'p1', offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 10, currency: 'USD' };

describe('rules-11 — a «keep one» verdict with no open order in the group', () => {
  it('the premise: two orders that were worked since they came in are not open', () => {
    expect([stageOf(order('new')), stageOf(order('old'))]).not.toContain('OPEN');
  });

  for (const verdict of ['KEEP_BEST_CANCEL_REST', 'KEEP_OLDEST', 'KEEP_ONE_CLEAR_VARIANT'] as const) {
    it(`«${verdict}» answers with a plan that cancels nothing — it does not throw`, () => {
      let plan: ReturnType<typeof planOf> | null = null;
      let thrown: string | null = null;
      try {
        plan = planOf(verdict, order('new', { createdAtMs: NOW + 1 }), [order('old')]);
      } catch (e) {
        thrown = (e as Error).name;
      }
      expect({ thrown, cancels: plan?.cancelIds ?? null }).toEqual({ thrown: null, cancels: [] });
    });
  }

  it('«جرّب على أمس» still answers for a rule built in «قواعد المكرر» with a name and «أبقي الأقدم» and no chip', () => {
    // The card's own form and its own check: a name, a verdict, nothing picked.
    const built = validateDuplicates({ ...emptyDuplicatesForm('owner-keep-oldest'), nameAr: 'أي مكرر: أبقي الأقدم', verdict: 'KEEP_OLDEST' });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const doc: EngineDocument = { version: 1, enabled: true, rules: [built.value], plans: [], assignments: [] };
    // Yesterday: the same customer ordered the same product twice; both were confirmed since.
    const yesterday = [order('first', { createdAtMs: DAY.startMs + 3_600_000 }), order('second', { createdAtMs: DAY.startMs + 7_200_000 })].map((shape) => ({ shape, facts: FACTS, customerId: 'cu1', productIds: ['p1'] }));
    let thrown: string | null = null;
    let decided: number | null = null;
    try {
      decided = dryRunDuplicates(doc, doc, yesterday, DAY, 'UTC').a.decided;
    } catch (e) {
      thrown = (e as Error).name;
    }
    expect({ thrown, decided }).toEqual({ thrown: null, decided: 1 });
  });
});
```
