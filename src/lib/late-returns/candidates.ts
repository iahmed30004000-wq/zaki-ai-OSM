import type { Prisma } from '@prisma/client';
import type { db as Db } from '../db';
import { COURIER_SAID } from '../couriers/courier-said';
import { noBarcodeWhere, sinceOf, viewScope, waitedAtLeastWhere } from '../returns-filters';

type Client = Pick<typeof Db, 'order' | 'orderActivity'>;

/**
 * WHO ENTERS THE CHECK — read fresh every time (the scan's batches, the send, the download), so a parcel received in the
 * meantime is out of the sheet without anybody removing it.
 *
 *   1. a parcel on «بانتظار الاستلام» (the returns desk's own scope, `viewScope('pending')`) of this courier in this store, with a
 *      barcode, that has waited `days` whole days or more — by the same moment the desk's «المدّة» column shows;
 *   2. a parcel still «خرج للتوصيل» whose courier's newest word on its timeline (the COURIER_SAID line the poll writes, only when the
 *      word changes) is «راجع», said `days` days ago or more, and that nobody recorded since.
 *
 * Late parcels with no barcode (the old system's) are only COUNTED: there is nothing to ask the courier and nothing to send.
 */

export interface Candidate {
  id: string;
  orderNumber: string;
  trackingNumber: string;
  /** Our date of the return — the desk's moment, or the day the courier first said «راجع». The courier's answer carries none. */
  since: Date;
  kind: 'PENDING' | 'COURIER_SAID';
}

const DAY = 86_400_000;
/** A courier's late pile is tens to a few hundreds; the bound only keeps one read finite. */
export const MAX_CANDIDATES = 1000;

const HAS_BARCODE: Prisma.OrderWhereInput = { AND: [{ trackingNumber: { not: null } }, { NOT: { trackingNumber: '' } }] };

export async function lateCandidates(
  client: Client,
  p: { companyId: string; storeId: string; providerId: string; days: number; now: Date }
): Promise<{ candidates: Candidate[]; noBarcode: number }> {
  const pending = viewScope('pending', { companyId: p.companyId, storeId: p.storeId });
  const late: Prisma.OrderWhereInput = { ...pending, deliveryProviderId: p.providerId };
  const cutoff = new Date(p.now.getTime() - p.days * DAY);

  const [waiting, noBarcode, outForDelivery] = await Promise.all([
    client.order.findMany({
      where: { ...late, AND: [waitedAtLeastWhere(p.days, p.now), HAS_BARCODE] },
      select: { id: true, orderNumber: true, trackingNumber: true, returnedAt: true, failedAt: true, deliveredAt: true, updatedAt: true },
      // Past the bound the OLDEST stay in: the order's own age stands in for the return's (no index orders by the coalesce).
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_CANDIDATES,
    }),
    client.order.count({ where: { ...late, AND: [waitedAtLeastWhere(p.days, p.now), noBarcodeWhere] } }),
    client.order.findMany({
      where: { companyId: p.companyId, storeId: p.storeId, deliveryProviderId: p.providerId, shippingStatus: 'OUT_FOR_DELIVERY', AND: [HAS_BARCODE] },
      select: { id: true, orderNumber: true, trackingNumber: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_CANDIDATES * 3,
    }),
  ]);

  const out: Candidate[] = [];
  // A barcode of spaces only is no barcode: counted with the old ones, never asked about.
  let blank = 0;
  for (const o of waiting) {
    const since = sinceOf(o);
    const barcode = o.trackingNumber?.trim() ?? '';
    if (!barcode) blank += 1;
    if (!since || !barcode) continue;
    out.push({ id: o.id, orderNumber: o.orderNumber, trackingNumber: barcode, since, kind: 'PENDING' });
  }

  if (outForDelivery.length > 0) {
    // The newest courier word of each, in one read: ordered by order then newest first, one row per order.
    const lines = await client.orderActivity.findMany({
      where: { companyId: p.companyId, orderId: { in: outForDelivery.map((o) => o.id) }, action: COURIER_SAID },
      orderBy: [{ orderId: 'asc' }, { createdAt: 'desc' }],
      distinct: ['orderId'],
      select: { orderId: true, newStatus: true, createdAt: true },
    });
    const said = new Map(lines.map((l) => [l.orderId, l]));
    for (const o of outForDelivery) {
      const line = said.get(o.id);
      const barcode = o.trackingNumber?.trim() ?? '';
      if (!line || line.newStatus !== 'RETURNED' || line.createdAt > cutoff || !barcode) continue;
      out.push({ id: o.id, orderNumber: o.orderNumber, trackingNumber: barcode, since: line.createdAt, kind: 'COURIER_SAID' });
    }
  }

  // The oldest first: the order of the sheet, and the order the courier is asked in.
  out.sort((a, b) => a.since.getTime() - b.since.getTime() || a.id.localeCompare(b.id));
  return { candidates: out.slice(0, MAX_CANDIDATES), noBarcode: noBarcode + blank };
}
