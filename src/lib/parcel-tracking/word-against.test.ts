import { describe, expect, it } from 'vitest';
/**
 * «الشركة صارت تقول عكس حالتنا» (item ب) — the one rule the sweep alerts on and the screen draws red.
 */
import { AGAINST_AR, agreesWithClosed, wordAgainst } from './word-against';
import { parseAutoDelivery, keepsAsking, AUTO_DELIVERY_DEFAULTS } from '../auto-delivery';

describe('a word against a closed order', () => {
  it('delivered (or part) and the company says «راجع» or «ملغاة»', () => {
    expect(wordAgainst('DELIVERED', 'RETURNED')).toBe('DELIVERED_BUT_RETURNED');
    expect(wordAgainst('PARTIALLY_DELIVERED', 'CANCELLED')).toBe('DELIVERED_BUT_RETURNED');
  });
  it('returned and the company says «تم التوصيل» or «جزئي»', () => {
    expect(wordAgainst('RETURNED', 'DELIVERED')).toBe('RETURNED_BUT_DELIVERED');
    expect(wordAgainst('RETURNED', 'PARTIALLY_DELIVERED')).toBe('RETURNED_BUT_DELIVERED');
  });
  it('anything else is not against it: the same word, a postponement, no word, an order on the road', () => {
    for (const [state, said] of [
      ['DELIVERED', 'DELIVERED'], ['DELIVERED', 'FAILED_DELIVERY'], ['RETURNED', 'RETURNED'], ['RETURNED', 'FAILED_DELIVERY'],
      ['DELIVERED', null], ['SHIPPED', 'RETURNED'], ['OUT_FOR_DELIVERY', 'DELIVERED'],
    ] as const) {
      expect(wordAgainst(state, said)).toBeNull();
    }
  });
  it('the agreeing word, for keeping it again after another one', () => {
    expect(agreesWithClosed('DELIVERED', 'DELIVERED')).toBe(true);
    expect(agreesWithClosed('RETURNED', 'RETURNED')).toBe(true);
    expect(agreesWithClosed('PARTIALLY_DELIVERED', 'PARTIALLY_DELIVERED')).toBe(true);
    expect(agreesWithClosed('DELIVERED', 'RETURNED')).toBe(false);
    expect(agreesWithClosed('RETURNED', null)).toBe(false);
  });
  it('each sentence names the fix that already exists, in plain Arabic', () => {
    expect(AGAINST_AR.DELIVERED_BUT_RETURNED.fix).toContain('تراجع عن التسليم');
    expect(AGAINST_AR.RETURNED_BUT_DELIVERED.fix).toContain('تراجع عن المرتجع');
    for (const v of Object.values(AGAINST_AR)) expect(v.line).toContain('الحالة ما تغيّرت');
  });
});

describe('the switch «يضل يسأل»', () => {
  it('ships OFF, with the owner\'s 30 days', () => {
    expect(AUTO_DELIVERY_DEFAULTS.keepAsking).toEqual({});
    expect(AUTO_DELIVERY_DEFAULTS.keepAskingDays).toBe(30);
    expect(keepsAsking(parseAutoDelivery(undefined), 'p1', 's1')).toBe(false);
  });
  it('per courier per store; only `true` counts; days out of bounds read as 30', () => {
    const s = parseAutoDelivery({ keepAsking: { 'p1:s1': true, 'p2:s1': 'yes', bad: true }, keepAskingDays: 999 });
    expect(keepsAsking(s, 'p1', 's1')).toBe(true);
    expect(keepsAsking(s, 'p1', 's2')).toBe(false);
    expect(keepsAsking(s, 'p2', 's1')).toBe(false);
    expect(keepsAsking(s, 'p1', null)).toBe(false);
    expect(Object.keys(s.keepAsking)).toEqual(['p1:s1']);
    expect(s.keepAskingDays).toBe(30);
    expect(parseAutoDelivery({ keepAskingDays: 45 }).keepAskingDays).toBe(45);
  });
});
