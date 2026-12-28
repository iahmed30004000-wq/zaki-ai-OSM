import { db } from '../db';
import { courierScope } from '../couriers/scope';
import { effectiveMode, lateReturnsRules, splitKey, type Mode } from './config';
import { readStates, type Bucket } from './state';

/**
 * «المتأخر عند الشركات» — WHAT THE RETURNS SCREEN'S CARD SHOWS, one block per courier of THIS store whose setting is not OFF:
 * the sheet's count, the three inside lists (by order number, so a person can open each), the parcels the courier did not answer
 * about and the old ones with no barcode, the check's state, and the last send — when, to whom by name, and whether WhatsApp
 * says it arrived. No phone of a person and nothing of a customer.
 */

export const INSIDE_LISTS = ['WAREHOUSE_CHECK', 'NEEDS_PERSON', 'REVIEW'] as const satisfies readonly Bucket[];
export type InsideList = (typeof INSIDE_LISTS)[number];
/** Order numbers drawn per list; the count beside them is the whole list. */
export const LIST_SHOWN = 50;

export interface CourierBlock {
  providerId: string;
  name: string;
  mode: Mode;
  /** What the system acts on: ON that is incomplete reads OFF. */
  acting: Mode;
  days: number;
  alertAfter: number;
  sheetCount: number;
  lists: Record<InsideList, { count: number; orders: { id: string; number: string }[] }>;
  noAnswer: number;
  noBarcode: number;
  scan: { day: string; startedAt: string; doneAt: string | null; manual: boolean; outage: string | null } | null;
  scanRequested: boolean;
  lastSend: {
    day: string;
    at: string;
    count: number;
    byMe: boolean;
    recipients: { name: string; status: string; kind: string | null; delivery: string | null }[];
  } | null;
  repeated: number;
}

export async function lateReturnsView(p: { companyId: string; storeId: string; userId: string }): Promise<CourierBlock[]> {
  const rules = await lateReturnsRules(db, p.companyId);
  const mine = Object.entries(rules).filter(([k, r]) => splitKey(k)?.storeId === p.storeId && r.mode !== 'OFF');
  if (mine.length === 0) return [];
  const states = await readStates(p.companyId);
  const providerIds = mine.map(([k]) => splitKey(k)!.providerId);
  const couriers = new Map(
    (await db.deliveryProvider.findMany({ where: { id: { in: providerIds }, ...courierScope(p.companyId, p.storeId) }, select: { id: true, name: true } })).map((c) => [c.id, c.name])
  );

  // Every order number the lists name, in one read (scoped to this store).
  const listIds = new Set<string>();
  for (const [k] of mine) {
    const scan = states[k]?.scan;
    for (const b of INSIDE_LISTS) for (const id of (scan?.answers[b] ?? []).slice(0, LIST_SHOWN)) listIds.add(id);
  }
  const numbers = new Map(
    listIds.size > 0
      ? (await db.order.findMany({ where: { id: { in: [...listIds] }, companyId: p.companyId, storeId: p.storeId }, select: { id: true, orderNumber: true } })).map((o) => [o.id, o.orderNumber])
      : []
  );

  // What WhatsApp said about each message sent (the webhook writes it on the row).
  const wamids = mine.flatMap(([k]) => (states[k]?.send?.recipients ?? []).map((r) => r.wamid).filter((w): w is string => !!w));
  const delivery = new Map(
    wamids.length > 0
      ? (await db.whatsAppMessage.findMany({ where: { companyId: p.companyId, externalMessageId: { in: wamids } }, select: { externalMessageId: true, status: true } })).map((m) => [m.externalMessageId, m.status])
      : []
  );

  const blocks: CourierBlock[] = [];
  for (const [k, rule] of mine) {
    const providerId = splitKey(k)!.providerId;
    if (!couriers.has(providerId)) continue;
    const s = states[k];
    const scan = s?.scan ?? null;
    const list = (b: InsideList) => {
      const all = scan?.answers[b] ?? [];
      return { count: all.length, orders: all.slice(0, LIST_SHOWN).filter((id) => numbers.has(id)).map((id) => ({ id, number: numbers.get(id)! })) };
    };
    blocks.push({
      providerId,
      name: couriers.get(providerId)!,
      mode: rule.mode,
      acting: effectiveMode(rule),
      days: rule.days,
      alertAfter: rule.alertAfter,
      sheetCount: scan?.answers.AT_COURIER?.length ?? 0,
      lists: { WAREHOUSE_CHECK: list('WAREHOUSE_CHECK'), NEEDS_PERSON: list('NEEDS_PERSON'), REVIEW: list('REVIEW') },
      noAnswer: scan?.answers.NO_ANSWER?.length ?? 0,
      noBarcode: scan?.noBarcode ?? 0,
      scan: scan ? { day: scan.day, startedAt: scan.startedAt, doneAt: scan.doneAt, manual: scan.manual, outage: scan.outage } : null,
      scanRequested: s?.scanRequested ?? false,
      lastSend: s?.send
        ? {
            day: s.send.day,
            at: s.send.at,
            count: s.send.count,
            byMe: s.send.byUserId === p.userId,
            recipients: s.send.recipients.map((r) => ({
              name: r.name,
              status: r.status,
              kind: r.kind ?? null,
              delivery: r.wamid ? (delivery.get(r.wamid) ?? null) : null,
            })),
          }
        : null,
      repeated: s?.alerted.length ?? 0,
    });
  }
  return blocks.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
