import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE PRINT DOOR AND «تصميمي». A paper its layout holds prints it, with the order's own lines read inside its company and
 * store; a paper with no layout of its orientation, one too small for it, or a sticker, prints «التصميم الأساسي» — the
 * very page a store that never chose gets, with one sentence above it on screen saying why. Printing writes nothing here.
 */

const { db, requireContext, resolveDeliveryFee } = vi.hoisted(() => ({
  db: { order: { findMany: vi.fn(), updateMany: vi.fn() }, store: { findFirst: vi.fn() }, company: { findUnique: vi.fn() } },
  requireContext: vi.fn(),
  resolveDeliveryFee: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: (_u: unknown, key: string) => key !== 'ops.labels_any' }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/delivery-fees', async (orig) => ({
  ...(await orig<typeof import('@/lib/delivery-fees')>()),
  resolveDeliveryFee: (...a: unknown[]) => resolveDeliveryFee(...a),
}));

import { GET } from '@/app/api/ops/labels/print/route';
import { signLabelBatch } from '@/lib/labels';
import { PARCEL_SELECT } from '@/lib/waybill';
import { templateLayout } from '@/lib/waybill-templates';

const A = '11111111-1111-4111-8111-111111111111';
const order = {
  id: A, orderNumber: 'SY-1111', merchantRef: null, trackingNumber: 'JO7000000123',
  totalAmount: 32.5, currency: 'JOD', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_PICKUP',
  shippingBatchId: null, deliveryProviderId: 'p1', regionId: 'r1', priceIncludesDelivery: false,
  labelPrintedAt: null, createdAt: new Date('2026-09-20'), customerNotes: 'اتصل قبل',
  customer: { fullName: 'محمد', phone: '0791234567', rawPhone: '0791234567', altPhone: null, city: 'طرطوس', address: 'طرطوس - بانياس' },
  region: { name: 'طرطوس' }, deliveryProvider: { name: 'LogesTechs' },
  items: [{ productName: 'كريم', quantity: 2, freeQuantity: 1, unitPrice: 20, discountShare: 0, variantSummary: null }],
  addOns: [],
};
const parcel = {
  id: A, productId: 'prod-1', offer: null,
  items: [{ productId: 'prod-1', productName: 'كريم', quantity: 2, freeQuantity: 1, variantSummary: null }],
  addOns: [],
};
const store = { name: 'صحة بلس', logo: null, supportPhone: '0999000000' };
const TALL = templateLayout('a', { width: 100, height: 150 }, { name: store.name, supportPhone: store.supportPhone, logoUrl: null });

const stored = (entry: unknown) => db.company.findUnique.mockResolvedValue({ settings: JSON.stringify({ waybillPrint: { v: 1, stores: { s1: entry } } }) });
const chosen = (custom: unknown = { tall: TALL }) => stored({ hide: [], logo: 'store', design: 'custom', custom });

async function sheet(paper: { width: number; height: number } = { width: 100, height: 150 }) {
  const t = await signLabelBatch({ storeId: 's1', orderIds: [A], ...paper } as never);
  const res = await GET(new Request(`http://localhost/x?t=${t}`));
  expect(res.status).toBe(200);
  return (await res.text()).replace(/var TOKEN = [^;]+;/, '').replace(/<title>[^<]*<\/title>/, '');
}
/** The page with the one on-screen sentence taken out. */
const paperOnly = (html: string) => html.replace(/<div class="outside">[^<]*<\/div>\n/, '');

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', role: 'WAREHOUSE' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 3, code: 'JO' } });
  db.store.findFirst.mockResolvedValue(store);
  db.order.findMany.mockImplementation(async ({ select }: { select: unknown }) => (select === PARCEL_SELECT ? [parcel] : [order]));
  resolveDeliveryFee.mockResolvedValue({ fee: 3, lateThresholdDays: 5, returnFee: 0, source: 'TABLE' });
});

describe('«تصميمي» at the print door', () => {
  it('prints the layout, with the lines read inside this company and store, and stamps nothing', async () => {
    chosen();
    const html = await sheet();
    expect(html).toContain('wb wb-custom ');
    expect(html).toContain('JO7000000123');
    expect(html).not.toContain('<div class="outside">');
    expect(db.order.findMany.mock.calls.find((c) => c[0].select === PARCEL_SELECT)![0].where).toEqual({ id: { in: [A] }, companyId: 'c1', storeId: 's1' });
    // As it stands the page prints «أ»; «تصميمي» waits in a template for the browser to measure. Printing reports the
    // pages' orders alone.
    const [onPaper, waiting] = [html.slice(0, html.indexOf('<template')), html.slice(html.indexOf('<template'))];
    expect([...onPaper.matchAll(/data-order="([^"]+)"/g)].map((m) => m[1])).toEqual([A]);
    expect(onPaper).not.toContain('wb wb-custom ');
    expect(waiting).toContain('wb wb-custom ');
    expect(html).toContain('wbxPage(document);');
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['no layout of this orientation', { width: 150, height: 100 }, /ما في «تصميمي» محفوظ للورق العرضي/],
    ['a paper the layout cannot hold', { width: 70, height: 75 }, /ما بيوسع بأصغر خط مسموح/],
    ['a sticker under 70 mm', { width: 60, height: 40 }, /أقل من 70 مم/],
  ])('%s: «التصميم الأساسي», the same page as a store that never chose, and it says why', async (_n, paper, why) => {
    db.company.findUnique.mockResolvedValue({ settings: null });
    const never = await sheet(paper);
    db.order.findMany.mockClear();
    chosen();
    const html = await sheet(paper);
    expect(html).toMatch(why);
    expect(paperOnly(html)).toBe(never);
    expect(db.order.findMany).toHaveBeenCalledTimes(1);
  });

  it('a broken stored layout prints «التصميم الأساسي», never the broken one', async () => {
    chosen({ tall: { ...TALL, blocks: TALL.blocks.filter((b) => b.type !== 'barcode') } });
    const html = await sheet();
    expect(html).not.toContain('wb-custom');
    expect(html).toMatch(/ما في «تصميمي» محفوظ للورق الطولي/);
    expect(html).toContain('class="barcode"');
  });

  it('a layout filed under the wrong orientation is not printed', async () => {
    chosen({ wide: TALL });
    expect(await sheet({ width: 150, height: 100 })).not.toContain('wb-custom');
  });

  it('saved and not chosen prints the current waybill byte for byte', async () => {
    db.company.findUnique.mockResolvedValue({ settings: null });
    const never = await sheet();
    stored({ hide: [], logo: 'store', custom: { tall: TALL } });
    expect(await sheet()).toBe(never);
    expect(never).not.toContain('wb-');
  });
});
