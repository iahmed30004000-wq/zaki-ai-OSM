import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «رابط التأكيد» — THE CUSTOMER'S PAGE SHOWS THE ORDER, NOT THE PERSON (2/12).
 *
 * A link can be forwarded. So the page says the store, his FIRST name, the goods, the total and the region — and never
 * the phone, the address, the full name or the order number, even when the row the database hands back carries them.
 */

const h = vi.hoisted(() => ({ db: { order: { findFirst: vi.fn() } } }));
vi.mock('@/lib/db', () => ({ db: h.db }));

import { readConfirmLink } from '@/lib/confirm-link';
import { confirmLinkToken } from '@/lib/confirm-link-token';
import { ConfirmLinkScreen } from './ConfirmLinkScreen';

const ID = '0f8c1b2a-1111-4222-8333-444455556666';
const NOW = new Date('2026-12-02T10:00:00.000Z');
const TOKEN = confirmLinkToken(ID, NOW).token;

const PHONE = '0952554562';
const ADDRESS = 'المزة فيلات غربية بناء 14';

function row(over: Record<string, unknown> = {}) {
  return {
    id: ID, companyId: 'co-1', orderNumber: 'SY-0042', version: 1, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY',
    shippingBatchId: null, trackingNumber: null, labelPrintedAt: null, currency: 'SYP', totalAmount: 250000,
    confirmLinkAnswer: null, confirmLinkAnsweredAt: null, confirmLinkNote: null,
    region: { name: 'دمشق' }, store: { name: 'متجر زاكي' }, country: { minorUnit: 0, allowNegativeStock: false },
    // A row that carries more than the select asks for — what a careless read would hand the page.
    deliveryAddress: ADDRESS,
    customer: { fullName: 'سارة الأحمد', phone: PHONE, rawPhone: PHONE, address: ADDRESS, phoneWorkingAt: null },
    items: [{ productId: 'p-1', productName: 'كريم الشعر', quantity: 2, freeQuantity: 1, variantSummary: null }],
    ...over,
  };
}

async function page(over: Record<string, unknown> = {}) {
  h.db.order.findFirst.mockResolvedValue(row(over));
  const read = await readConfirmLink(TOKEN, NOW);
  return renderToStaticMarkup(<ConfirmLinkScreen token={TOKEN} read={read} />);
}

beforeEach(() => vi.clearAllMocks());

describe('the page', () => {
  it('shows the store, the first name, the goods with the free piece, the total and the region — and the three buttons', async () => {
    const html = await page();
    for (const s of ['متجر زاكي', 'أهلين سارة', 'كريم الشعر × 2', '+1 هدية', '250,000 SYP', 'دمشق', 'أكّد الطلب', 'بدي عدّل', 'مش أنا']) {
      expect(html).toContain(s);
    }
    expect(html).toContain(`action="/api/public/confirm-link/${TOKEN}"`);
  });

  it('NEVER the phone, the address, the family name or the order number', async () => {
    for (const html of [await page(), await page({ confirmLinkAnswer: 'CHANGE', confirmLinkAnsweredAt: NOW, confirmLinkNote: ADDRESS })]) {
      expect(html).not.toContain(PHONE);
      expect(html).not.toContain('952554562');
      expect(html).not.toContain(ADDRESS);
      expect(html).not.toContain('المزة');
      expect(html).not.toContain('الأحمد');
      expect(html).not.toContain('SY-0042');
    }
  });

  it('after an answer: the answer, and no buttons to press again', async () => {
    const html = await page({ confirmationStatus: 'CONFIRMED', confirmLinkAnswer: 'CONFIRMED', confirmLinkAnsweredAt: NOW });
    expect(html).toContain('تأكّد طلبك');
    expect(html).not.toContain('name="answer"');
  });

  it('a cancelled order offers nothing to press', async () => {
    const html = await page({ confirmationStatus: 'CANCELLED' });
    expect(html).toContain('ما عاد ينعدّل');
    expect(html).not.toContain('name="answer"');
  });

  it('an order the team confirmed: no «أكّد», but «بدي عدّل» and «مش أنا» stay', async () => {
    const html = await page({ confirmationStatus: 'CONFIRMED' });
    expect(html).not.toContain('value="CONFIRM"');
    expect(html).toContain('value="CHANGE"');
    expect(html).toContain('value="NOT_MINE"');
  });

  it('a wrong link says so and shows nothing of any order', async () => {
    const html = renderToStaticMarkup(<ConfirmLinkScreen token="x" read={await readConfirmLink('x', NOW)} />);
    expect(html).toContain('هالرابط مش صحيح');
    expect(html).not.toContain('name="answer"');
  });
});
