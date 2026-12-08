import { describe, expect, it, vi } from 'vitest';
import { PIPELINE, countPipeline, pipelineStage, type PipelineStage } from './order-pipeline';
import { DOOR_MIN_SAMPLE, byConfirmationRate, deliveryOutlook, doorSuccessOf } from './delivery-outlook';

/**
 * THE OWNER'S BOARD (08/12).
 *
 *   «اللوحة لازم تكون ديناميكية: لو طلب جديد وانسحب بيصير قيد، لو تأكد بينسحب من القيد بيصير مؤكد، لو انلغى بيصير ملغي، لو
 *   انشحن بينسحب من المؤكد للمشحون، لو رُفض بيصير ملغي بعد الشحن، ولو المرفوض استلمه مسؤول المخزون بيصير تم استلام الطلب الملغي»
 *
 *   «نسبة التأكيد — أعلى تأكيد أول وحدة — ونسبة التسليم من اللي أكّدتها، وكم قيد التسليم، وجنبها نسبة تقريبية»
 */

const CONFIRMATION = ['NEW', 'IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED', 'CONFIRMED', 'REJECTED', 'CANCELLED'];
const SHIPPING = [
  'NOT_READY', 'READY_FOR_PACKING', 'PACKING', 'PACKED', 'READY_FOR_SHIPPING', 'READY_FOR_PICKUP', 'SHIPPED', 'OUT_FOR_DELIVERY',
  'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED',
];

const at = (confirmationStatus: string, shippingStatus = 'NOT_READY', claimed = false, returnReceived = false) =>
  pipelineStage({ confirmationStatus, shippingStatus, claimed, returnReceived });

describe('one tile per order, where it stands now', () => {
  it('every combination of the stored columns lands in exactly one known stage', () => {
    for (const c of CONFIRMATION)
      for (const s of SHIPPING)
        for (const claimed of [false, true])
          for (const back of [false, true]) expect(PIPELINE).toContain(at(c, s, claimed, back));
  });

  it('follows the owner’s sentence, step by step', () => {
    const walk: [string, PipelineStage][] = [
      ['a new order', at('NEW')],
      ['pulled', at('NEW', 'NOT_READY', true)],
      ['being worked', at('IN_PROGRESS')],
      ['no answer yet', at('NO_ANSWER')],
      ['confirmed', at('CONFIRMED')],
      ['confirmed, packed on our floor', at('CONFIRMED', 'PACKED')],
      ['confirmed, waiting for the pickup', at('CONFIRMED', 'READY_FOR_PICKUP')],
      ['handed to the company', at('CONFIRMED', 'SHIPPED')],
      ['out for delivery', at('CONFIRMED', 'OUT_FOR_DELIVERY')],
      ['delivered', at('CONFIRMED', 'DELIVERED')],
      ['partly delivered', at('CONFIRMED', 'PARTIALLY_DELIVERED')],
      ['refused at the door', at('CONFIRMED', 'FAILED_DELIVERY')],
      ['coming back', at('CONFIRMED', 'RETURN_REQUESTED')],
      ['received back by the store', at('CONFIRMED', 'RETURNED', false, true)],
      ['refused on the phone', at('REJECTED')],
      ['cancelled before it left', at('CONFIRMED', 'CANCELLED')],
      ['postponed', at('POSTPONED')],
    ];
    expect(Object.fromEntries(walk)).toEqual({
      'a new order': 'NEW',
      pulled: 'CONFIRMING',
      'being worked': 'CONFIRMING',
      'no answer yet': 'CONFIRMING',
      confirmed: 'CONFIRMED',
      'confirmed, packed on our floor': 'CONFIRMED',
      'confirmed, waiting for the pickup': 'CONFIRMED',
      'handed to the company': 'SHIPPED',
      'out for delivery': 'SHIPPED',
      delivered: 'DELIVERED',
      'partly delivered': 'DELIVERED',
      'refused at the door': 'CANCELLED_AFTER_SHIPPING',
      'coming back': 'CANCELLED_AFTER_SHIPPING',
      'received back by the store': 'RETURN_RECEIVED',
      'refused on the phone': 'CANCELLED_BEFORE_SHIPPING',
      'cancelled before it left': 'CANCELLED_BEFORE_SHIPPING',
      postponed: 'POSTPONED',
    });
  });

  it('NEGATIVE: the courier’s RETURNED without the store’s receipt is still «ملغي بعد الشحن»', () => {
    expect(at('CONFIRMED', 'RETURNED')).toBe('CANCELLED_AFTER_SHIPPING');
  });

  it('counts each order once — the tiles add up to the orders of the window, the pulled and the received split out', async () => {
    const groupBy = vi.fn(async (args: { where: unknown }) => {
      const w = JSON.stringify(args.where);
      if (w.includes('claimedById')) return [{ confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', _count: { _all: 3 } }];
      if (w.includes('returnReceipt')) return [{ confirmationStatus: 'CONFIRMED', shippingStatus: 'RETURNED', _count: { _all: 2 } }];
      return [
        { confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', _count: { _all: 10 } },
        { confirmationStatus: 'CONFIRMED', shippingStatus: 'NOT_READY', _count: { _all: 4 } },
        { confirmationStatus: 'CONFIRMED', shippingStatus: 'SHIPPED', _count: { _all: 6 } },
        { confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', _count: { _all: 7 } },
        { confirmationStatus: 'CONFIRMED', shippingStatus: 'RETURNED', _count: { _all: 5 } },
        { confirmationStatus: 'REJECTED', shippingStatus: 'NOT_READY', _count: { _all: 1 } },
      ];
    });
    const res = await countPipeline({ order: { groupBy } }, { companyId: 'c1' });
    const of = Object.fromEntries(res.stages.map((s) => [s.key, s.count]));
    expect(of).toEqual({
      NEW: 7,
      CONFIRMING: 3,
      CONFIRMED: 4,
      POSTPONED: 0,
      CANCELLED_BEFORE_SHIPPING: 1,
      SHIPPED: 6,
      DELIVERED: 7,
      CANCELLED_AFTER_SHIPPING: 3,
      RETURN_RECEIVED: 2,
    });
    expect(res.total).toBe(33);
    expect(res.stages.reduce((t, s) => t + s.count, 0)).toBe(res.total);
    // Every tile carries its Arabic name and the sentence that says what it holds.
    expect(res.stages.map((s) => s.label)).toEqual([
      'جديد', 'قيد التأكيد', 'مؤكد', 'مؤجل', 'ملغي قبل الشحن', 'مشحون', 'مسلّم', 'ملغي بعد الشحن', 'تم استلام المرتجع',
    ]);
    expect(res.stages.every((s) => s.rule.length > 0)).toBe(true);
  });
});

describe('what the confirmations became at the door', () => {
  it('delivery is out of the confirmed; the estimate adds the ones on the road at the row’s own door rate', () => {
    // 100 confirmed: 40 delivered, 10 back (door 80%), 30 on the road → (40 + 30 × 0.8) ÷ 100 = 64%.
    const o = deliveryOutlook({ confirmed: 100, delivered: 40, inDelivery: 30, cameBack: 10 }, 0.5);
    expect(o).toEqual({ inDelivery: 30, deliveryRate: 40, expectedDeliveryRate: 64, expectedFromStore: false });
  });

  it('a row with too few parcels decided at the door borrows the table’s rate, and says so', () => {
    const o = deliveryOutlook({ confirmed: 10, delivered: 2, inDelivery: 5, cameBack: 1 }, 0.6);
    expect(o.expectedDeliveryRate).toBe(50); // (2 + 5 × 0.6) ÷ 10
    expect(o.expectedFromStore).toBe(true);
  });

  it('NEGATIVE: nothing on the road, nothing to estimate — not «≈ 0%» for confirmations still on our shelf', () => {
    expect(deliveryOutlook({ confirmed: 4, delivered: 0, inDelivery: 0, cameBack: 0 }, 0.8)).toEqual({
      inDelivery: 0, deliveryRate: 0, expectedDeliveryRate: null, expectedFromStore: false,
    });
  });

  it('NEGATIVE: nothing to divide by, or no door rate to borrow — a dash, never a made-up figure', () => {
    expect(deliveryOutlook({ confirmed: 0, delivered: 0, inDelivery: 0, cameBack: 0 }, 0.9).expectedDeliveryRate).toBeNull();
    expect(deliveryOutlook({ confirmed: 8, delivered: 1, inDelivery: 6, cameBack: 1 }, null).expectedDeliveryRate).toBeNull();
    expect(doorSuccessOf({ delivered: DOOR_MIN_SAMPLE - 1, cameBack: 0 })).toBeNull();
  });
});

describe('highest confirmation rate first', () => {
  it('on rate, then on how many were confirmed; a row under ten decided orders after the rest', () => {
    const rows = [
      { name: 'كبير متوسط', confirmationRate: 60, decided: 100, confirmed: 60 },
      { name: 'عيّنة صغيرة', confirmationRate: 100, decided: 2, confirmed: 2 },
      { name: 'الأعلى', confirmationRate: 90, decided: 20, confirmed: 18 },
      { name: 'لا قرار', confirmationRate: null, decided: 0, confirmed: 0 },
      { name: 'نفس النسبة وأكثر', confirmationRate: 60, decided: 200, confirmed: 120 },
    ];
    expect(byConfirmationRate(rows).map((r) => r.name)).toEqual(['الأعلى', 'نفس النسبة وأكثر', 'كبير متوسط', 'عيّنة صغيرة', 'لا قرار']);
  });
});
