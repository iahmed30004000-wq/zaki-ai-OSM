import { describe, expect, it, vi } from 'vitest';

/**
 * F-49 (review) — «A RETURNED PARCEL» IS ASKED IN ITS OWN COMPANY (AND STORE).
 *
 * `returnedParcelWhere` is the inner set of every «is this a returned parcel's replacement» question (the returns bucket, the
 * win-back buckets once the returns are split, and the seven counters of «التوزيع»). Unscoped, the inner set was every
 * returned parcel of every company; scoped, it reads through `[companyId, shippingStatus]`. A replacement is raised in its
 * source's own company and store (`winback-creator.ts` copies both), so the answer is the same: the predicate is the old
 * one plus the scope, nothing else.
 */

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: vi.fn(async () => []) }));

import { fromReturnedParcelWhere, notFromReturnedParcelWhere, returnedFromCourierWhere, returnedParcelWhere } from './returns-from-courier';
import { receiptCameBackWhere } from './written-off';
import { stageWhere } from '@/app/api/confirmation/distribution/orders/query';

const OLD = { shippingStatus: 'RETURNED', shippedAt: { not: null }, returnReceipt: { is: receiptCameBackWhere() } };
const scope = { companyId: 'c1', storeId: 's1' };

describe('the inner set of a returned parcel', () => {
  it('is the old predicate plus the company and the store — nothing else moved', () => {
    const { companyId, storeId, ...rest } = returnedParcelWhere(scope) as Record<string, unknown>;
    expect({ companyId, storeId }).toEqual(scope);
    expect(rest).toEqual(OLD);
  });

  it('the company alone when the store is not known', () => {
    expect(returnedParcelWhere({ companyId: 'c1' })).toEqual({ companyId: 'c1', ...OLD });
  });

  it('every wrapper carries the scope into it', () => {
    const inner = { companyId: 'c1', storeId: 's1', ...OLD };
    expect(fromReturnedParcelWhere(scope)).toEqual({ replaces: { is: inner } });
    expect(notFromReturnedParcelWhere(scope)).toEqual({ OR: [{ replacesOrderId: null }, { NOT: { replaces: { is: inner } } }] });
    expect(returnedFromCourierWhere(scope)).toMatchObject({ companyId: 'c1', storeId: 's1', replaces: { is: inner } });
  });

  it.each(['NEW', 'NO_ANSWER', 'DEFERRED_DUE', 'DEFERRED_LATER', 'WINBACK', 'RETURNED'] as const)(
    '«التوزيع» stage %s asks it in the store it reads',
    (g) => {
      const w = JSON.stringify(stageWhere(g, new Date('2026-12-10T10:00:00Z'), scope, { lastAttemptIds: [], forced: { noAnswer: false, winback: false } }));
      expect(w).toContain('"replaces":{"is":{"companyId":"c1","storeId":"s1","shippingStatus":"RETURNED"');
    }
  );
});
