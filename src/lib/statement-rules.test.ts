import { describe, expect, it, vi } from 'vitest';
/**
 * «الكشف يحل السطور الواضحة لحاله» (item ج) — THE RULE ITSELF: the owner's tests, figure by figure.
 *
 *   نقص ٢ ← انحل لحاله · نقص ٢٫٥ ← إقرار · نقص ٥ ← إقرار · نقص ٥٫٠١ ← تفسير · الأرقام فاضية ← متل اليوم
 *   راجع بسالب ٣ والحد ٤ ← رسم رجوع · سالب ٦ ← بيستنى شخص
 */
import { NO_RULE, feeWithin, hasOldShape, parseRule, parseRules, tierOf, type StatementRule } from './statement-rules';
import { answerByRule, ruleSays, tierTotals, type RuleCandidate } from './statement-rules-apply';

const RULE: StatementRule = { allowUpTo: 2, ackUpTo: 5, returnFeeUpTo: 4, oldNumber: '#####' };
const delivered = (expected: number, stated: number, over: Partial<RuleCandidate> = {}): RuleCandidate => ({
  matchId: 'm1', orderId: 'o1', shippingStatus: 'DELIVERED', expected, stated, status: 'تم التوصيل', ...over,
});

describe('the tiers of a shortfall', () => {
  it.each([
    [2, 'ALLOW'],
    [1.99, 'ALLOW'],
    [2.5, 'ACK'],
    [5, 'ACK'],
    [5.01, 'EXPLAIN'],
    [40, 'EXPLAIN'],
  ])('a shortfall of %s → %s', (gap, tier) => {
    expect(tierOf(RULE, gap, 2)).toBe(tier);
  });

  it('the numbers empty → nothing (today); no shortfall → nothing', () => {
    expect(tierOf(NO_RULE, 2, 2)).toBeNull();
    expect(tierOf({ ...NO_RULE, returnFeeUpTo: 4 }, 2, 2)).toBeNull();
    expect(tierOf(RULE, 0, 2)).toBeNull();
    expect(tierOf(RULE, -3, 2)).toBeNull();
  });

  it('only one number: the allowance alone sends everything above it to an explanation; «أقرّ» alone has no automatic tier', () => {
    expect(tierOf({ ...NO_RULE, allowUpTo: 2 }, 2.5, 2)).toBe('EXPLAIN');
    expect(tierOf({ ...NO_RULE, ackUpTo: 5 }, 1, 2)).toBe('ACK');
  });

  it('measured in the currency’s minor unit: 2.004 is 2.00', () => {
    expect(tierOf(RULE, 2.004, 2)).toBe('ALLOW');
    expect(tierOf(RULE, 2.006, 2)).toBe('ACK');
  });
});

describe('what the rule says about a row', () => {
  it('a delivered line short by 2 → by itself; 2.5 and 5 → «أقرّ»; 5.01 → nothing (an explanation)', () => {
    expect(ruleSays(RULE, delivered(20, 18), 2)).toBe('ALLOW');
    expect(ruleSays(RULE, delivered(20, 17.5), 2)).toBe('ACK');
    expect(ruleSays(RULE, delivered(20, 15), 2)).toBe('ACK');
    expect(ruleSays(RULE, delivered(20, 14.99), 2)).toBeNull();
  });

  it('the rule empty → nothing at all', () => {
    expect(ruleSays(NO_RULE, delivered(20, 18), 2)).toBeNull();
  });

  it('only on a line that says delivered: «راجع», «جزئي» or «مؤجل» beside a shortfall is a person’s', () => {
    expect(ruleSays(RULE, delivered(20, 18, { status: 'تم توصيلها بشكل جزئي' }), 2)).toBeNull();
    expect(ruleSays(RULE, delivered(20, 18, { status: 'مؤجلة' }), 2)).toBeNull();
    // A blank word on an order we hold as delivered is the company's figure for it; on a parcel still on the road it is not.
    expect(ruleSays(RULE, delivered(20, 18, { status: null }), 2)).toBe('ALLOW');
    expect(ruleSays(RULE, delivered(20, 18, { status: null, shippingStatus: 'SHIPPED' }), 2)).toBeNull();
    expect(ruleSays(RULE, delivered(20, 18, { shippingStatus: 'SHIPPED' }), 2)).toBe('ALLOW');
  });

  it('more than ours is never a shortfall', () => {
    expect(ruleSays(RULE, delivered(20, 21), 2)).toBeNull();
  });

  it('a «راجع» line of −3 with the figure 4 → a return fee; −6 → a person; on an order we hold as RETURNED only, with no fee of ours yet', () => {
    const back = (stated: number, over: Partial<RuleCandidate> = {}) => delivered(0, stated, { shippingStatus: 'RETURNED', status: 'تم ارجاعها', ...over });
    expect(ruleSays(RULE, back(-3), 2)).toBe('RETURN_FEE');
    expect(ruleSays(RULE, back(-4), 2)).toBe('RETURN_FEE');
    expect(ruleSays(RULE, back(-6), 2)).toBeNull();
    expect(ruleSays(RULE, back(-3, { shippingStatus: 'RETURN_REQUESTED' }), 2)).toBeNull();
    expect(ruleSays(RULE, back(-3, { expected: -2 }), 2)).toBeNull();
    expect(ruleSays(RULE, back(-3, { status: 'تم التوصيل' }), 2)).toBeNull();
    expect(ruleSays({ ...RULE, returnFeeUpTo: null }, back(-3), 2)).toBeNull();
    expect(feeWithin(RULE, null, 2)).toBe(false);
  });
});

describe('the old number’s shape — read character by character', () => {
  it('# a digit, ? anything, the rest itself, the whole length', () => {
    expect(hasOldShape('#####', '12345')).toBe(true);
    expect(hasOldShape('#####', '1234')).toBe(false);
    expect(hasOldShape('#####', '123456')).toBe(false);
    expect(hasOldShape('#####', '12a45')).toBe(false);
    expect(hasOldShape('KS-####', 'ks-0042')).toBe(true);
    expect(hasOldShape('??-#', 'AB-7')).toBe(true);
    expect(hasOldShape(null, '12345')).toBe(false);
    expect(hasOldShape('#####', null)).toBe(false);
  });
});

describe('the stored document — anything not understood is empty', () => {
  it('drops broken figures, a «أقرّ» figure not above the allowance, and a shape with no # or ?', () => {
    expect(parseRule({ allowUpTo: -1, ackUpTo: 'x', returnFeeUpTo: 1e9, oldNumber: '12345' })).toEqual(NO_RULE);
    expect(parseRule({ allowUpTo: 5, ackUpTo: 2 })).toEqual({ ...NO_RULE, allowUpTo: 5 });
    expect(parseRule({ oldNumber: '(.*)+' })).toEqual(NO_RULE);
    // «?» alone would park every line of that length.
    expect(parseRule({ oldNumber: '?????' })).toEqual(NO_RULE);
    expect(parseRule({ oldNumber: '????#' }).oldNumber).toBe('????#');
    expect(parseRules({ rules: { 'p1:s1': RULE, bad: RULE, 'p2:s1': {} } })).toEqual({ 'p1:s1': RULE });
    expect(parseRules('nonsense')).toEqual({});
  });
});

describe('the rules answer what they may — on the rows the matcher just wrote', () => {
  const fakeTx = (over: { requests?: unknown[]; holders?: unknown[]; shipping?: string } = {}) => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    return {
      updateMany,
      tx: {
        order: { findMany: vi.fn(async () => [{ id: 'o1', shippingStatus: over.shipping ?? 'DELIVERED', settlementStatus: 'PENDING_COLLECTION' }, { id: 'o2', shippingStatus: 'RETURNED', settlementStatus: 'PENDING_COLLECTION' }]) },
        orderChangeRequest: { findMany: vi.fn(async () => over.requests ?? []) },
        settlementMatch: { findMany: vi.fn(async () => over.holders ?? []), updateMany },
      },
    };
  };
  const scope = { companyId: 'c1', storeId: 's1', statementId: 'st1', minorUnit: 2 };

  it('the rule empty → nothing read, nothing written', async () => {
    const { tx, updateMany } = fakeTx();
    const out = await answerByRule(tx as never, { ...scope, rule: NO_RULE, rows: [delivered(20, 18)], unlinked: [{ matchId: 'm9', number: '12345' }] });
    expect(out).toEqual({ allowed: 0, returnFees: 0, parked: 0, awaitingAck: 0 });
    expect(updateMany).not.toHaveBeenCalled();
    expect(tx.order.findMany).not.toHaveBeenCalled();
  });

  it('short by 2 → «اعتُمد رقم الشركة» «ضمن السماح», by nobody; −3 on a return → its fee; 2.5 → counted for «أقرّ», nothing written', async () => {
    const { tx, updateMany } = fakeTx();
    const out = await answerByRule(tx as never, {
      ...scope, rule: RULE,
      rows: [
        delivered(20, 18),
        { matchId: 'm2', orderId: 'o2', shippingStatus: 'RETURNED', expected: 0, stated: -3, status: 'تم ارجاعها' },
        delivered(20, 17.5, { matchId: 'm3', orderId: 'o3' }),
      ],
      unlinked: [],
    });
    expect(out).toEqual({ allowed: 1, returnFees: 1, parked: 0, awaitingAck: 1 });
    expect(updateMany).toHaveBeenCalledTimes(2);
    const first = (updateMany.mock.calls as unknown as Array<[{ where: Record<string, unknown>; data: Record<string, unknown> }]>)[0][0];
    // One write per kind, each guarded the same way.
    expect(first.where).toMatchObject({ id: { in: ['m1'] }, resolution: null, appliedAt: null, statement: { matchingClosedAt: null } });
    expect(first.data).toMatchObject({ resolution: 'ACCEPTED_COURIER', resolutionNote: 'ضمن السماح', resolvedById: null, resolutionKind: 'WITHIN_ALLOWANCE' });
    const second = (updateMany.mock.calls as unknown as Array<[{ data: Record<string, unknown> }]>)[1][0];
    expect(second.data).toMatchObject({ resolution: 'ACCEPTED_COURIER', resolutionKind: 'RETURN_FEE_BY_RULE' });
  });

  it('the matrix still decides: an open cancel, or another statement holding the order, is left for a person', async () => {
    const a = fakeTx({ requests: [{ orderId: 'o1', intent: 'CANCEL' }] });
    expect((await answerByRule(a.tx as never, { ...scope, rule: RULE, rows: [delivered(20, 18)], unlinked: [] })).allowed).toBe(0);
    expect(a.updateMany).not.toHaveBeenCalled();
    const b = fakeTx({ holders: [{ orderId: 'o1' }] });
    expect((await answerByRule(b.tx as never, { ...scope, rule: RULE, rows: [delivered(20, 18)], unlinked: [] })).allowed).toBe(0);
  });

  it('a line with no order and the old shape is parked «قيد المراجعة»; another number is not', async () => {
    const { tx, updateMany } = fakeTx();
    updateMany.mockResolvedValueOnce({ count: 1 });
    const out = await answerByRule(tx as never, {
      ...scope, rule: { ...NO_RULE, oldNumber: '#####' }, rows: [],
      unlinked: [{ matchId: 'm8', number: '12345' }, { matchId: 'm9', number: 'KSA-77' }],
    });
    expect(out.parked).toBe(1);
    const call = (updateMany.mock.calls as unknown as Array<[{ where: { id: { in: string[] } }; data: Record<string, unknown> }]>)[0][0];
    expect(call.where.id.in).toEqual(['m8']);
    expect(call.data).toMatchObject({ resolution: 'UNDER_REVIEW', resolutionKind: 'PARKED_BY_RULE' });
  });
});

describe('the totals above the statement', () => {
  const r = (id: string, over: Record<string, unknown>) => ({
    id, result: 'MISMATCHED', orderId: `o-${id}`, resolution: null, resolutionKind: null, expectedAmount: 20, statementAmount: 18,
    order: { shippingStatus: 'DELIVERED' }, statementLine: { status: 'تم التوصيل' }, ...over,
  });
  it('each tier keeps its own count and sum — none is lost', () => {
    const t = tierTotals(RULE, [
      r('a', { resolution: 'ACCEPTED_COURIER', resolutionKind: 'WITHIN_ALLOWANCE' }),
      r('b', { statementAmount: 17 }),
      r('c', { statementAmount: 16, resolution: 'ACCEPTED_COURIER', resolutionKind: 'ACKNOWLEDGED' }),
      r('d', { statementAmount: 10 }),
      r('e', { expectedAmount: 0, statementAmount: -3, resolution: 'ACCEPTED_COURIER', resolutionKind: 'RETURN_FEE_BY_RULE', order: { shippingStatus: 'RETURNED' } }),
      r('f', { result: 'MISSING_IN_SYSTEM', orderId: null, order: null, resolution: 'UNDER_REVIEW', resolutionKind: 'PARKED_BY_RULE' }),
    ], 2)!;
    expect(t.allowed).toEqual({ count: 1, sum: 2 });
    expect(t.waiting).toEqual({ count: 1, sum: 3, ids: ['b'] });
    expect(t.acknowledged).toEqual({ count: 1, sum: 4 });
    expect(t.aboveAck).toEqual({ count: 1, sum: 10 });
    expect(t.returnFees).toEqual({ count: 1, sum: 3 });
    expect(t.parked).toBe(1);
  });
  it('no rule and nothing a rule wrote → null (the screen draws nothing new)', () => {
    expect(tierTotals(NO_RULE, [r('a', {})], 2)).toBeNull();
  });
});
