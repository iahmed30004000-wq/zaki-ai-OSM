import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CENTER_SETTINGS_TODAY } from './confirmation-center/settings-model';
import { winbackPolicy } from './winback-policy';
import { winbackRulesFor } from './winback-confirm-guard';

/**
 * A STORE'S NEW WIN-BACK RULES ACT ONLY WHEN BOTH ARE TRUE: the store saved them, and the girls' new flow is on for it. Everything
 * else is today — and an ordinary order is never even asked about.
 */
const flow = vi.hoisted(() => ({ winbackFlowOn: vi.fn(async () => true) }));
vi.mock('./winback-flow-gate', () => flow);
vi.mock('./db', () => ({ db: {} }));

const rules = { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [] };
const SAVED = '2026-11-29T00:00:00.000Z';
const stored = (winback: unknown, effectiveAt: string = SAVED) =>
  JSON.stringify({
    confirmationCenter: {
      v: 1,
      stores: {
        s1: {
          v: 1,
          current: { ...CENTER_SETTINGS_TODAY, winback },
          savedAt: SAVED,
          byUserId: 'u',
          effectiveAt,
          previous: [{ rule: CENTER_SETTINGS_TODAY, replacedAt: effectiveAt, byUserId: null }],
        },
      },
    },
  });
const company = { findUnique: vi.fn() };
const client = { company } as never;
const NOW = new Date('2026-11-30T09:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  flow.winbackFlowOn.mockResolvedValue(true);
});

describe('winbackPolicy', () => {
  it('saved rules and the flow on: they act', async () => {
    company.findUnique.mockResolvedValue({ settings: stored(rules) });
    expect(await winbackPolicy(client, 'c1', 's1', NOW)).toEqual(rules);
    expect(flow.winbackFlowOn).toHaveBeenCalledWith('c1', 's1');
  });

  it('NEGATIVE: the one-click OFF — saved rules with the flow off are today', async () => {
    company.findUnique.mockResolvedValue({ settings: stored(rules) });
    flow.winbackFlowOn.mockResolvedValue(false);
    expect(await winbackPolicy(client, 'c1', 's1', NOW)).toBeNull();
  });

  it('NEGATIVE: rules waiting for their moment do not act yet', async () => {
    company.findUnique.mockResolvedValue({ settings: stored(rules, '2026-12-01T09:00:00.000Z') });
    expect(await winbackPolicy(client, 'c1', 's1', NOW)).toBeNull();
    expect(await winbackPolicy(client, 'c1', 's1', new Date('2026-12-02T00:00:00Z'))).toEqual(rules);
  });

  it('NEGATIVE: a store that saved none is today, and the switch is not even asked', async () => {
    for (const settings of [null, '{}', stored(null)]) {
      company.findUnique.mockResolvedValue({ settings });
      expect(await winbackPolicy(client, 'c1', 's1', NOW)).toBeNull();
    }
    company.findUnique.mockResolvedValue({ settings: stored(rules) });
    expect(await winbackPolicy(client, 'c1', 's2', NOW), 'another store’s rules').toBeNull();
    expect(await winbackPolicy(client, 'c1', null, NOW)).toBeNull();
    expect(flow.winbackFlowOn).not.toHaveBeenCalled();
  });

  it('an order with no win-back terms is never asked about: nothing is read', async () => {
    expect(await winbackRulesFor(client, 'c1', { winbackTerms: null, storeId: 's1' }, NOW)).toBeNull();
    expect(await winbackRulesFor(client, 'c1', { storeId: 's1' }, NOW)).toBeNull();
    expect(company.findUnique).not.toHaveBeenCalled();
    company.findUnique.mockResolvedValue({ settings: stored(rules) });
    expect(await winbackRulesFor(client, 'c1', { winbackTerms: { v: 1 }, storeId: 's1' }, NOW)).toEqual(rules);
  });
});
