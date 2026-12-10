# the-seven-counters-count-a-returned-parcels-order-once.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-029** — The seven counters of «التوزيع» count a returned parcel's replacement twice once it is «لا رد» or «مؤجل»

```ts
import { describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (area: confirmation) — the seven counters over «التوزيع».
 *
 * The rule the code wrote down (`src/components/confirmation/distribution/list/model.ts:37`):
 *   «الأربعة الأولى والخامس والسادس مفصولة عن بعض (طلب بعدّاد وحد)» — NEW · NO_ANSWER · DEFERRED_DUE · DEFERRED_LATER · WINBACK · RETURNED are disjoint.
 * «مرتجع» is every OPEN replacement of a returned parcel, whatever its confirmation status; only «جديد» and «استرجاع» leave it out
 * (`query.ts › stageWhere`). So the same order, once it has one «لا يرد» or one postponement, is counted under «لا رد» / «مؤجل …» AND under «مرتجع».
 *
 * The assertion is the one the existing test makes for NEW and WINBACK
 * (`the-seven-counters-split-the-list-by-stage.test.ts`, «leave the returned parcel’s replacement out»), asked of the other three. FAILS today.
 */

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: vi.fn(async () => []) }));

import { stageWhere } from '@/app/api/confirmation/distribution/orders/query';

const NOW = new Date('2026-12-10T10:00:00Z');
const scope = { companyId: 'c1', storeId: 's1' };
const ctx = { lastAttemptIds: [], forced: { noAnswer: false, winback: false } };

describe('a returned parcel’s replacement is in «مرتجع» and in no other of the six', () => {
  it('sanity: «جديد» and «استرجاع» already leave it out (today’s pinned behaviour)', () => {
    for (const g of ['NEW', 'WINBACK'] as const) expect(JSON.stringify(stageWhere(g, NOW, scope, ctx))).toContain('"replacesOrderId":null');
  });

  it.each(['NO_ANSWER', 'DEFERRED_DUE', 'DEFERRED_LATER'] as const)('«%s» leaves it out too', (g) => {
    const w = JSON.stringify(stageWhere(g, NOW, scope, ctx));
    // TODAY: the where is the status alone — an order that replaces a returned parcel and is NO_ANSWER / POSTPONED matches this counter
    // and «مرتجع» (open + replaces a returned parcel) at the same time.
    expect(w).toContain('"replacesOrderId":null');
  });
});
```
