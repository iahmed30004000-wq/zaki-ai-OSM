import { describe, expect, it } from 'vitest';
import { collectedKey, correctedKey, decimalOfMinor, matchedData, matchedKey, orderData, sameFigure, toMinor, zeroOf } from './statement-money';
import { customerKeysIn } from './pii-guard';

describe('S30 · the statement facts, pure', () => {
  it('whole minor units: rounded once, half away from zero, never a float', () => {
    expect(toMinor(27, 3)).toBe(27000);
    expect(toMinor('1.5', 3)).toBe(1500);
    expect(toMinor(2.675, 2)).toBe(268);
    expect(toMinor(-2.675, 2)).toBe(-268);
    expect(toMinor(null, 3)).toBe(0);
    expect(toMinor(0.1 + 0.2, 3)).toBe(300);
    expect(toMinor(10, 0)).toBe(10);
  });

  it('decimals are text with the currency\'s own digits, and zero never carries a sign', () => {
    expect(decimalOfMinor(30000, 3)).toBe('30.000');
    expect(decimalOfMinor(-5, 3)).toBe('-0.005');
    expect(decimalOfMinor(0, 3)).toBe('0.000');
    expect(decimalOfMinor(-0, 2)).toBe('0.00');
    expect(decimalOfMinor(1234, 0)).toBe('1234');
  });

  it('the matched total is the sum of collected − fee in whole minor units; orders and lines come out in one fixed order', () => {
    const f = (orderId: string, collected: number, fee: number) => ({ orderId, collected, fee, lines: [{ orderItemId: 'b', itemKey: 'k', variantKey: '', deliveredPieces: 1 }, { orderItemId: 'a', itemKey: 'k', variantKey: '', deliveredPieces: 2 }] });
    const data = matchedData({ statementId: 's', storeId: 'st', courierCode: 'C', courierName: 'N', currency: 'jod', minorUnit: 3, orders: [f('o2', 11500, 1500), f('o1', 30000, 3000)] }) as Record<string, any>;
    expect(data.total).toBe('37.000');
    expect(data.currency).toBe('JOD');
    expect(data.orders.map((o: any) => o.order_id)).toEqual(['o1', 'o2']);
    expect(data.orders[0].lines.map((l: any) => l.order_item_id)).toEqual(['a', 'b']);
    expect(customerKeysIn(data)).toEqual([]);
  });

  it('two figures that say the same thing are the same however their lines were listed; zeroOf keeps the lines at no pieces', () => {
    const a = orderData({ orderId: 'o', collected: 100, fee: 10, lines: [{ orderItemId: 'a', itemKey: 'k', variantKey: '', deliveredPieces: 1 }, { orderItemId: 'b', itemKey: 'k', variantKey: '', deliveredPieces: 2 }] }, 2);
    const b = orderData({ orderId: 'o', collected: 100, fee: 10, lines: [{ orderItemId: 'b', itemKey: 'k', variantKey: '', deliveredPieces: 2 }, { orderItemId: 'a', itemKey: 'k', variantKey: '', deliveredPieces: 1 }] }, 2);
    expect(sameFigure(a, b)).toBe(true);
    expect(sameFigure(a, { ...b, collected: '1.01' })).toBe(false);
    const z = zeroOf(a);
    expect(z).toMatchObject({ collected: '0.00', courier_fee: '0.00' });
    expect(z.lines.map((l) => l.delivered_pieces)).toEqual([0, 0]);
  });

  it('every key carries the company, so one company\'s retry never stands for another\'s', () => {
    expect(matchedKey('c1', 's1')).toBe('c1:statement.matched:s1');
    expect(correctedKey('c1', 's1', 'o1', 2)).toBe('c1:statement.order_corrected:s1:o1:2');
    expect(collectedKey('c1', 'o1')).toBe('c1:collection.recorded:o1');
    expect(matchedKey('c2', 's1')).not.toBe(matchedKey('c1', 's1'));
  });
});
