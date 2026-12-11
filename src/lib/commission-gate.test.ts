import { describe, expect, it } from 'vitest';
import { gateProblem, gateVerdict } from './commission-gate';

/** الحاجز (ج٣): «أكثر من 70٪» is strictly more, on the exact share — not on the rounded whole number the tiers read. */
const GATE = { gateMinRate: 70 };
const v = (counts: { confirmed: number; delivered: number }, rule: object = GATE) => gateVerdict({ gateMinRate: 70, ...rule }, counts);

describe('gateVerdict', () => {
  it('the owner’s examples: 75% pays, 66.7% does not, 90% pays', () => {
    expect(v({ confirmed: 160, delivered: 120 }).open).toBe(true);
    expect(v({ confirmed: 150, delivered: 100 })).toEqual({ open: false, reason: 'GATE_BELOW' });
    expect(v({ confirmed: 100, delivered: 90 }).open).toBe(true);
  });

  it('exactly 70% does NOT pass «more than 70»; it passes when the gate is inclusive', () => {
    expect(v({ confirmed: 100, delivered: 70 })).toEqual({ open: false, reason: 'GATE_BELOW' });
    expect(v({ confirmed: 100, delivered: 70 }, { gateInclusive: true }).open).toBe(true);
    expect(v({ confirmed: 100, delivered: 69 }, { gateInclusive: true }).open).toBe(false);
  });

  it('70.4% passes strictly — the exact share, not the rounded 70', () => {
    // 352 of 500 = 70.4%, which the tiers' whole-number rate calls 70.
    expect(v({ confirmed: 500, delivered: 352 }).open).toBe(true);
    expect(v({ confirmed: 500, delivered: 350 }).open).toBe(false);
  });

  it('a line with decimals is compared exactly', () => {
    expect(gateVerdict({ gateMinRate: 70.5 }, { confirmed: 200, delivered: 141 }).open).toBe(false); // exactly 70.5
    expect(gateVerdict({ gateMinRate: 70.5, gateInclusive: true }, { confirmed: 200, delivered: 141 }).open).toBe(true);
    expect(gateVerdict({ gateMinRate: 70.5 }, { confirmed: 200, delivered: 142 }).open).toBe(true);
  });

  it('a sample below the floor: HOLD (the default) pays nothing, PAY ignores the gate', () => {
    const rule = { gateMinSample: 30 };
    expect(v({ confirmed: 10, delivered: 10 }, rule)).toEqual({ open: false, reason: 'GATE_SAMPLE_SMALL' });
    expect(v({ confirmed: 10, delivered: 10 }, { ...rule, gateBelowSample: 'HOLD' }).open).toBe(false);
    expect(v({ confirmed: 10, delivered: 0 }, { ...rule, gateBelowSample: 'PAY' }).open).toBe(true);
    // At the floor the gate applies normally.
    expect(v({ confirmed: 30, delivered: 20 }, rule)).toEqual({ open: false, reason: 'GATE_BELOW' });
  });

  it('nobody confirmed anything: no rate to clear, so nothing is paid even with «PAY»', () => {
    expect(v({ confirmed: 0, delivered: 0 }, { gateBelowSample: 'PAY' })).toEqual({ open: false, reason: 'GATE_SAMPLE_SMALL' });
  });

  it('a rule with no gate is always open', () => {
    expect(gateVerdict({ gateMinRate: null }, { confirmed: 0, delivered: 0 }).open).toBe(true);
  });
});

describe('gateProblem', () => {
  it('a rule with no gate fields has no problem', () => {
    expect(gateProblem({ period: 'PER_ORDER' })).toBeNull();
  });
  it('a gate needs a span, a line in 0..100, a whole sample ≥ 1 and a known below-sample choice', () => {
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70 })).toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70, gateInclusive: true, gateMinSample: 30, gateBelowSample: 'PAY' })).toBeNull();
    // Only the span with a wait before it is read: the others are measured before the orders are delivered.
    for (const period of ['PER_ORDER', 'DAILY', 'WEEKLY', 'MONTHLY']) expect(gateProblem({ period, gateMinRate: 70 }), period).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 101 })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: -1 })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70, gateMinSample: 0 })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70, gateMinSample: 2.5 })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70, gateBelowSample: 'MAYBE' })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70, gateMinSample: 10_000_000_000 })).not.toBeNull();
    // The column keeps hundredths; 100% strictly can never be exceeded.
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70.555 })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 70.55 })).toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 100 })).not.toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: 100, gateInclusive: true })).toBeNull();
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateMinRate: Infinity })).not.toBeNull();
  });
  it('the other gate fields without a line are refused, not silently dropped', () => {
    expect(gateProblem({ period: 'EVERY_N_DAYS', gateInclusive: true })).not.toBeNull();
  });
});
