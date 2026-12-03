import { describe, expect, it, vi } from 'vitest';

/**
 * «تأكيد الطلب» from the company's number (the owner, 3/12/2026): a template whose blanks are the order's store, lines,
 * total with delivery and address — in four blanks or in five — filled from the order itself, one line each as Meta takes them.
 */

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('./connection', () => ({ getActiveConnection: vi.fn(), effectiveStatus: vi.fn() }));
vi.mock('../company-settings', () => ({ updateCompanySettings: vi.fn() }));

import {
  needsOrderDetails,
  parseAfterNoAnswer,
  templateBodyValues,
  templateOrderFacts,
  totalForCustomer,
  validateAfterNoAnswer,
  type TemplateOrderFacts,
} from './after-no-answer';

const ORDER: TemplateOrderFacts = {
  orderNumber: 'JO1-0042',
  storeName: 'صحة بلس الأردن',
  items: [
    { productName: 'كريم الأعشاب', quantity: 2, freeQuantity: 0 },
    { productName: 'زيت الأرغان', quantity: 1, freeQuantity: 1 },
  ],
  totalAmount: 25,
  currency: 'JOD',
  address: 'عمّان - شارع الجامعة',
};

describe('the two new choices are saved and read', () => {
  it.each(['order_details', 'order_details_qty'] as const)('%s', (params) => {
    const saved = validateAfterNoAnswer({ byDialCode: { '962': 'COMPANY' }, templateName: 'order_confirm', templateLang: 'ar', templateParams: params });
    expect(saved).toMatchObject({ ok: true, value: { templateParams: params } });
    expect(parseAfterNoAnswer({ templateParams: params }).templateParams).toBe(params);
    expect(needsOrderDetails(params)).toBe(true);
  });

  it('the older three read nothing more', () => {
    for (const p of ['none', 'name', 'name_order'] as const) expect(needsOrderDetails(p)).toBe(false);
  });

  it('an unknown choice is still refused in Arabic', () => {
    const r = validateAfterNoAnswer({ templateParams: 'everything' });
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.errorAr).toMatch(/[؀-ۿ]/);
  });
});

describe('what fills the blanks', () => {
  it('four: store, the lines with their quantities, the total, the address', () => {
    expect(templateBodyValues('order_details', { customerName: 'سارة', orderNumber: 'JO1-0042', details: ORDER })).toEqual([
      'صحة بلس الأردن',
      'كريم الأعشاب × 2، زيت الأرغان × 1 (+ 1 هدية)',
      '25 دينار أردني',
      'عمّان - شارع الجامعة',
    ]);
  });

  it('five: store, the names, the quantity (gifts not counted), the total, the address', () => {
    expect(templateBodyValues('order_details_qty', { customerName: 'سارة', orderNumber: 'JO1-0042', details: ORDER })).toEqual([
      'صحة بلس الأردن',
      'كريم الأعشاب، زيت الأرغان',
      '3',
      '25 دينار أردني',
      'عمّان - شارع الجامعة',
    ]);
  });

  it('one product: its name and its own quantity', () => {
    const one = { ...ORDER, items: [{ productName: 'كريم الأعشاب', quantity: 2, freeQuantity: 0 }] };
    expect(templateBodyValues('order_details_qty', { customerName: null, orderNumber: null, details: one }).slice(1, 3)).toEqual(['كريم الأعشاب', '2']);
  });

  it('every value is one line, never empty — Meta refuses a new line, a tab, five spaces, or nothing', () => {
    const messy = { ...ORDER, storeName: null, address: 'عمّان\nشارع الجامعة\t\tبناية      7', items: [] };
    const values = templateBodyValues('order_details_qty', { customerName: null, orderNumber: null, details: messy });
    expect(values).toHaveLength(5);
    for (const v of values) {
      expect(v).not.toBe('');
      expect(v).not.toMatch(/[\n\t]| {5}/);
    }
    expect(values[0]).toBe('—');
    expect(values[4]).toBe('عمّان شارع الجامعة بناية 7');
  });

  it('a very long address is cut, not refused', () => {
    const long = { ...ORDER, address: 'ش'.repeat(500) };
    expect(templateBodyValues('order_details', { customerName: null, orderNumber: null, details: long })[3].length).toBeLessThanOrEqual(200);
  });
});

describe('the total as the customer reads it', () => {
  it.each([
    [25, 'JOD', '25 دينار أردني'],
    [12.5, 'JOD', '12.5 دينار أردني'],
    [1.234, 'JOD', '1.234 دينار أردني'],
    [350000, 'SYP', '350,000 ليرة سورية'],
    [40, 'XYZ', '40 XYZ'],
    [40, null, '40'],
  ])('%s %s → %s', (amount, currency, text) => {
    expect(totalForCustomer(amount, currency)).toBe(text);
  });

  it('no amount: nothing (the blank becomes «—»)', () => {
    expect(totalForCustomer(null, 'JOD')).toBeNull();
  });
});

describe('reading the order', () => {
  const row = {
    orderNumber: 'JO1-0042',
    totalAmount: 25,
    currency: 'JOD',
    deliveryAddress: '',
    store: { name: 'صحة بلس الأردن' },
    customer: { address: 'عمّان - شارع الجامعة' },
    items: ORDER.items,
  };

  it('by its id, within the company; the customer’s address when the order has none', async () => {
    const findFirst = vi.fn(async (_a: unknown) => row);
    const facts = await templateOrderFacts({ order: { findFirst } } as never, 'c1', { orderId: 'o1' });
    expect(findFirst.mock.calls[0][0]).toMatchObject({ where: { id: 'o1', companyId: 'c1' } });
    expect(findFirst.mock.calls[0][0]).not.toHaveProperty('orderBy');
    expect(facts).toEqual({ ...ORDER, orderNumber: 'JO1-0042' });
  });

  it('by the customer: the latest order', async () => {
    const findFirst = vi.fn(async (_a: unknown) => ({ ...row, deliveryAddress: 'الزرقاء' }));
    const facts = await templateOrderFacts({ order: { findFirst } } as never, 'c1', { customerId: 'cu1' });
    expect(findFirst.mock.calls[0][0]).toMatchObject({ where: { customerId: 'cu1', companyId: 'c1' }, orderBy: { createdAt: 'desc' } });
    expect(facts?.address).toBe('الزرقاء');
  });

  it('none: null', async () => {
    expect(await templateOrderFacts({ order: { findFirst: async () => null } } as never, 'c1', { orderId: 'x' })).toBeNull();
  });
});
