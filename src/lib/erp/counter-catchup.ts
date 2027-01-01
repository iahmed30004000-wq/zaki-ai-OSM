import type { Prisma, PrismaClient } from '@prisma/client';
import { CONFIRMATION_REFUSED, DELIVERED_SHIPPING } from '../order-state';
import { handedToCourier } from '../order-seal';
import { applyCounterOp, type CounterStepInput } from '../stock-counter';
import { counterModeOf } from './counter-mode';
import { counterPreparedOf } from './counter-prepared';
import { lineSteps, nameWarehouses, readLineEvents, readLineTargets, type LineEvents, type LineTarget } from './counter-orders';
import type { ShadowOrder } from './shadow';
import { shadowDeliver } from './shadow-deliver';
import { shadowReturn } from './shadow-return';
import { lockOrderProducts } from './shadow-shelf';

/**
 * THE HOURLY CATCH-UP OF A WATCHED COUNTRY (BACKLOG ERP-S26c-7(d), ERP-S26c-10(i)) — the orders the shadow left behind, brought to their state before the counters are judged.
 *
 * The shadow never makes an order pay for it: a press mirrors at most `TX_MAX_WRITES` orders (a shipment close can hold three hundred), a counter row it cannot lock in 400 ms is given up, and a
 * hold is counted where it was reserved until somebody says the shipment leaves from another warehouse. What it leaves behind was for ever: nothing asked again. Here, for a country in SHADOW:
 *
 *   1. one read-only look finds the orders whose own events do not say what the order's state says (`readLineTargets` against `readLineEvents`);
 *   2. each is settled in a transaction of its own, read again under its products' locks, by what the order IS:
 *        · it still holds stock, never left the building, or was cancelled → its lines are brought to the shelves (RESERVE / SHIP / UNSHIP / RELEASE, to the warehouse it ships from);
 *        · it was delivered → `shadowDeliver`; the returns desk counted it → `shadowReturn` with the receipt's own figures. Both move only what the order's events still hold.
 *      Anything else (a delivery that was undone, an order nobody can place) is left: the comparison shows it.
 *
 * The ops are the order system's own (source OMS), so the ERP hears them like any other. IT HIDES NOTHING: how many orders it settled is in the job's line, and a difference no order explains —
 * stock moved by a writer that does not tell the counters — stays a difference. It never touches an order but for the shadow's own column.
 *
 * Only for a country prepared order by order (`PreparedMark.byOrder`): before that its earlier orders are one sum with no name, and naming them again would count them twice.
 */

/** Orders one run may settle, and how long it may work: the next hour goes on from there. */
export const CATCH_UP_ORDERS = 1_000;
export const CATCH_UP_MS = 3 * 60_000;
const LOOK_TIMEOUT_MS = 2 * 60_000;

type Tx = Prisma.TransactionClient;
export interface CatchUp {
  /** orders whose events did not say what the order says */
  behind: number;
  settled: number;
}
const NOTHING: CatchUp = { behind: 0, settled: 0 };
const isCancelled = (o: { confirmationStatus: string; shippingStatus: string }) => o.shippingStatus === 'CANCELLED' || (CONFIRMATION_REFUSED as readonly string[]).includes(o.confirmationStatus);
const isDelivered = (s: string) => (DELIVERED_SHIPPING as readonly string[]).includes(s);

/** The steps that bring ONE order's lines to what the shelves say. `targets` and `events` are this order's. A line that cannot be placed on a row keeps what it has. Pure. */
export function holdSteps(who: { orderId: string; orderNumber: string; storeId: string }, targets: readonly LineTarget[], events: readonly LineEvents[]): CounterStepInput[] {
  const lines = new Map<string, { want: LineTarget['rows']; have: LineEvents[] }>();
  for (const t of targets) lines.set(t.lineId, { want: t.rows, have: [] });
  for (const e of events) {
    const l = lines.get(e.lineId) ?? { want: [], have: [] };
    l.have.push(e);
    lines.set(e.lineId, l);
  }
  return [...lines.keys()].sort().flatMap((lineId) => {
    const l = lines.get(lineId)!;
    return l.want === null ? [] : lineSteps({ ...who, lineId }, l.have, l.want);
  });
}

/** Is this order behind? A parcel the books consumed can only hold too much (units owed back that the counters never had are not theirs to follow). Pure. */
export function isBehind(targets: readonly LineTarget[], events: readonly LineEvents[]): boolean {
  if (targets.some((t) => t.holds)) return holdSteps({ orderId: 'x', orderNumber: 'x', storeId: 'x' }, targets, events).length > 0;
  return events.some((e) => e.reserved > 0 || e.shipped > targets.filter((t) => t.lineId === e.lineId).reduce((a, t) => a + (t.rows ?? []).reduce((b, r) => b + r.shipped, 0), 0));
}

export async function catchUpCountry(client: PrismaClient, p: { companyId: string; countryId: string }): Promise<CatchUp> {
  const until = Date.now() + CATCH_UP_MS;
  const ids = await client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      if ((await counterModeOf(tx, p.countryId)) !== 'SHADOW' || !(await counterPreparedOf(tx, p.countryId))?.byOrder) return [];
      const targets = groupByOrder(await readLineTargets(tx, p));
      const events = groupByOrder(await readLineEvents(tx, p));
      return [...new Set([...targets.keys(), ...events.keys()])].filter((id) => isBehind(targets.get(id) ?? [], events.get(id) ?? [])).sort();
    },
    { timeout: LOOK_TIMEOUT_MS, maxWait: 10_000 }
  );
  if (ids.length === 0) return NOTHING;
  let settled = 0;
  for (const id of ids.slice(0, CATCH_UP_ORDERS)) {
    if (Date.now() > until) break;
    try {
      if (await client.$transaction((tx) => settleOrder(tx, p, id), { timeout: 20_000, maxWait: 10_000 })) settled++;
    } catch {
      // one order that cannot be settled now (a lock, a refusal) does not stop the others: nothing of it was written, the comparison shows it and the next hour asks again
    }
  }
  return { behind: ids.length, settled };
}

function groupByOrder<T extends { orderId: string }>(rows: readonly T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const list = m.get(r.orderId);
    if (list) list.push(r);
    else m.set(r.orderId, [r]);
  }
  return m;
}

/** One order, in its own transaction. Answers whether its events say now what the order says. */
async function settleOrder(tx: Tx, p: { companyId: string; countryId: string }, orderId: string): Promise<boolean> {
  const { companyId, countryId } = p;
  if ((await counterModeOf(tx, countryId)) !== 'SHADOW') return false; // switched while the job was working
  // a counter row held by somebody else is waited for a little, never for long: the next hour asks again
  await tx.$executeRaw`SELECT set_config('lock_timeout', '3s', true)`;
  await lockOrderProducts(tx, companyId, orderId, []);
  const order = await tx.order.findFirst({
    where: { id: orderId, companyId },
    select: { orderNumber: true, storeId: true, confirmationStatus: true, shippingStatus: true, shippedAt: true, shippingBatch: { select: { status: true } }, returnReceipt: { select: { receivedQty: true } }, store: { select: { country: { select: { allowNegativeStock: true } } } } },
  });
  if (!order?.storeId) return false;
  const read = async () => ({ targets: await readLineTargets(tx, { companyId, countryId, orderIds: [orderId] }), events: await readLineEvents(tx, { companyId, countryId, orderIds: [orderId] }) });
  const now = await read();
  if (!isBehind(now.targets, now.events)) return true; // its own writer got there first

  const apply = async (steps: CounterStepInput[]) => {
    if (steps.length === 0) return;
    const r = await applyCounterOp(tx, { companyId, key: `shadow:catchup:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
    if (!r.ok) throw new Error(r.code); // nothing of this order is kept
  };
  const gone = handedToCourier({ shippingStatus: order.shippingStatus, shippedAt: order.shippedAt, batchStatus: order.shippingBatch?.status ?? null });
  if (now.targets.some((t) => t.holds) || !gone || isCancelled(order)) {
    await apply(holdSteps({ orderId, orderNumber: order.orderNumber, storeId: order.storeId }, now.targets, now.events));
    await nameWarehouses(tx, now.targets);
  } else {
    // it left the building, and the counter never heard even that: shipped first, for the delivery and the return take their units from `shipped`
    await apply(now.events.filter((e) => e.reserved > 0).map((e) => ({ op: 'SHIP', qty: e.reserved, warehouseId: e.warehouseId, itemKey: e.itemKey, variantKey: e.variantKey, orderId, orderItemId: e.lineId, orderNumber: order.orderNumber, storeId: order.storeId! })));
    const known: ShadowOrder = { companyId, orderNumber: order.orderNumber, store: { id: order.storeId, countryId, country: order.store?.country ?? null } };
    if (isDelivered(order.shippingStatus)) await shadowDeliver(tx, orderId, known);
    if (order.returnReceipt) await shadowReturn(tx, orderId, { sound: order.returnReceipt.receivedQty, receiverWarehouseId: await receiverOf(tx, companyId, orderId) }, known);
  }
  const after = await read();
  return !isBehind(after.targets, after.events);
}

/** The warehouse whose shelf took the parcel back: the one its RETURN lines name. None, or more than one: the row it left. */
async function receiverOf(tx: Tx, companyId: string, orderId: string): Promise<string | null> {
  const products = [...(await tx.orderItem.findMany({ where: { orderId }, select: { productId: true } })), ...(await tx.orderAddOn.findMany({ where: { orderId }, select: { productId: true } }))].map((l) => l.productId);
  const rows = await tx.inventoryMovement.findMany({ where: { companyId, productId: { in: products }, referenceId: orderId, type: 'RETURN', quantity: { gt: 0 }, warehouseId: { not: null } }, select: { warehouseId: true }, distinct: ['warehouseId'] });
  return rows.length === 1 ? rows[0].warehouseId : null;
}
