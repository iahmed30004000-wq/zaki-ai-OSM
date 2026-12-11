import type { Prisma } from '@prisma/client';
import type { CounterStepInput } from '../stock-counter';
import { counterModeOf } from './counter-mode';
import { availableKey, chooseWarehouses, type WarehouseNeed } from './shadow-warehouse';

/**
 * SHADOW MODE — THE ORDER SYSTEM WRITES THE COUNTERS BESIDE TODAY'S LOGIC (step S26, 03-build-plan; this file is S26b: reserve and release).
 *
 * In a country whose switch `erp.counter.mode:<countryId>` says SHADOW, the legacy code decides and answers exactly as it does today; AFTER it, in the SAME
 * transaction, the matching counter op is applied (`applyCounterOp`), which also stages the `stock.*` events. With the switch OFF (the default, and what anything
 * unreadable means) this file costs one read of one settings row and writes nothing. With ON nothing happens here either: that is S27.
 *
 * A SHADOW WRITE NEVER FAILS, DELAYS OR CHANGES THE ORDER:
 *   · it runs inside a SAVEPOINT. Whatever goes wrong inside (a refusal of the counter, a missing link, a lock that cannot be had in `SHADOW_LOCK_TIMEOUT`, an
 *     unexpected error) rolls back to the savepoint — the order's own writes stand untouched — and leaves ONE audit row `SHADOW_DIFF` saying what, in ids and numbers only;
 *   · the counter's refusals are soft: a RESERVE is applied with `allowNegative` (the counter follows what the legacy code already decided) and, when the country
 *     does not allow negative stock and the row went below zero, the difference is written as `SHADOW_DIFF` too — the comparison job reads those;
 *   · `lock_timeout` is short and put back afterwards, so a counter row held by the ERP's write door cannot hold an order for seconds.
 *
 * WHAT IT IS GIVEN: not a recount of the order but the CHANGE the legacy writer just made to a line's hold (`HoldChange`: + reserved, − released), because a line that was
 * held before the counters existed (the backfill wrote it to the store's old-stock home without naming an order) must be released from that home, not re-reserved.
 *
 * THE WAREHOUSE of a new hold is chosen by 02 §3.4 (`shadow-warehouse.ts`) and written on the line (`reservedWarehouseId`); a line that already names one keeps it.
 * A line with no name and a release is released from the store's old-stock home. A product that is not linked to an item (`erp_item_id`) cannot be on a counter: that is a
 * `SHADOW_DIFF` (`ITEM_NOT_LINKED`) the owner sees before the country is ever switched to ON. A bench store never touches a counter.
 *
 * LOCK ORDER (stock-counter.ts): the caller already holds the product advisory locks; counter rows are taken here in key order; the outbox only STAGES (S26a).
 */

export const SHADOW_DIFF_ACTION = 'SHADOW_DIFF';
export const SHADOW_LOCK_TIMEOUT = '2s';

type Tx = Prisma.TransactionClient;

/** What the legacy writer just did to one line (or add-on): `delta` > 0 reserved that many more units, < 0 released that many. */
export interface HoldChange {
  kind: 'LINE' | 'ADDON';
  id: string;
  delta: number;
}

export type ShadowDiffCode =
  | 'ITEM_NOT_LINKED'
  | 'VARIANT_NOT_LINKED'
  | 'VARIANT_PIECES_MISMATCH'
  | 'NO_WAREHOUSE_LINK'
  | 'NO_WAREHOUSE'
  | 'WOULD_REFUSE'
  | 'COUNTER_REFUSED'
  | 'LOCK_TIMEOUT'
  | 'SHADOW_ERROR';

let savepointSeq = 0;

/** Writes the difference (never throws). Ids and numbers only: no customer field, ever. */
async function diff(tx: Tx, companyId: string, orderId: string, code: ShadowDiffCode, detail: Record<string, unknown> = {}): Promise<void> {
  try {
    await tx.auditLog.create({
      data: { companyId, userId: null, action: SHADOW_DIFF_ACTION, entity: 'Order', entityId: orderId, newData: JSON.stringify({ code, ...detail }) },
    });
  } catch {
    // an audit row that cannot be written must not hurt the order either
  }
}

const isLockTimeout = (e: unknown) => /55P03|lock timeout|could not obtain lock/i.test(`${(e as { message?: string })?.message ?? ''}${(e as { code?: string })?.code ?? ''}${(e as { meta?: { code?: string } })?.meta?.code ?? ''}`);

type ShadowOrder = { companyId: string; orderNumber: string; store: { id: string; countryId: string; country: { allowNegativeStock: boolean } | null } };

/** The order, when the country of its store is in SHADOW (and the store is a real one); null in every other case, and on any error. One read of the order, one of the switch. */
async function shadowOrderOf(tx: Tx, orderId: string): Promise<ShadowOrder | null> {
  let order;
  try {
    order = await tx.order.findUnique({
      where: { id: orderId },
      select: { companyId: true, orderNumber: true, store: { select: { id: true, isTest: true, countryId: true, country: { select: { allowNegativeStock: true } } } } },
    });
  } catch {
    return null;
  }
  const store = order?.store;
  if (!order || !store || store.isTest || !store.countryId) return null; // a bench store, or an order with no store, never touches a counter
  if ((await counterModeOf(tx, store.countryId)) !== 'SHADOW') return null;
  return { companyId: order.companyId, orderNumber: order.orderNumber, store: { id: store.id, countryId: store.countryId, country: store.country } };
}

/**
 * The holds a release is about to let go of — read BEFORE the legacy writer clears them (it clears `reservedQty`, which is where the figure lives). Empty, at the cost of
 * the two reads above, outside SHADOW. Pass the result to `shadowHold` after the release.
 */
export async function holdsToRelease(tx: Tx, orderId: string): Promise<HoldChange[]> {
  if (!(await shadowOrderOf(tx, orderId))) return [];
  try {
    const [lines, addOns] = await Promise.all([
      tx.orderItem.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, reservedQty: true } }),
      tx.orderAddOn.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, reservedQty: true } }),
    ]);
    return [
      ...lines.map((l) => ({ kind: 'LINE' as const, id: l.id, delta: -l.reservedQty })),
      ...addOns.map((a) => ({ kind: 'ADDON' as const, id: a.id, delta: -a.reservedQty })),
    ];
  } catch {
    return [];
  }
}

/**
 * Apply the counter side of a change of holds, in SHADOW mode only. Never throws; costs two small reads in every other mode.
 * Call it AFTER the legacy writer has written `reservedQty`, inside the same transaction, with the changes that writer made.
 */
export async function shadowHold(tx: Tx, orderId: string, changes: readonly HoldChange[]): Promise<void> {
  const real = changes.filter((c) => Number.isInteger(c.delta) && c.delta !== 0);
  if (real.length === 0) return;
  const order = await shadowOrderOf(tx, orderId);
  if (!order) return;

  const companyId = order.companyId;
  const sp = `shadow_${++savepointSeq}`;
  // what the transaction's lock timeout is now, to put it back (a timeout set LOCAL survives RELEASE SAVEPOINT, and the legacy code goes on in this transaction)
  const [{ v: previous }] = await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`;
  await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
  try {
    await tx.$executeRaw`SELECT set_config('lock_timeout', ${SHADOW_LOCK_TIMEOUT}, true)`;
    await run(tx, { orderId, companyId, orderNumber: order.orderNumber, store: order.store, changes: real });
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
    await tx.$executeRaw`SELECT set_config('lock_timeout', ${previous}, true)`;
  } catch (e) {
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
    // The rollback also undid the short lock timeout (it was set after the savepoint). Only the error's name travels.
    await diff(tx, companyId, orderId, isLockTimeout(e) ? 'LOCK_TIMEOUT' : 'SHADOW_ERROR', isLockTimeout(e) ? {} : { error: (e as Error)?.name || 'unknown' });
  }
}

interface Ctx {
  orderId: string;
  companyId: string;
  orderNumber: string;
  store: { id: string; countryId: string; country: { allowNegativeStock: boolean } | null };
  changes: readonly HoldChange[];
}

interface Part {
  changeKind: 'LINE' | 'ADDON';
  id: string;
  productId: string;
  itemKey: string;
  variantKey: string;
  qty: number; // > 0
  existingWarehouse: string | null;
}

async function run(tx: Tx, ctx: Ctx): Promise<void> {
  const { companyId, orderId } = ctx;
  const lineIds = ctx.changes.filter((c) => c.kind === 'LINE').map((c) => c.id);
  const addOnIds = ctx.changes.filter((c) => c.kind === 'ADDON').map((c) => c.id);
  const [lines, addOns] = await Promise.all([
    lineIds.length
      ? tx.orderItem.findMany({
          where: { id: { in: lineIds }, orderId },
          select: { id: true, productId: true, reservedWarehouseId: true, product: { select: { erpItemId: true } }, variants: { select: { quantity: true, freeQuantity: true, variant: { select: { erpVariantId: true } } } } },
        })
      : [],
    addOnIds.length
      ? tx.orderAddOn.findMany({ where: { id: { in: addOnIds }, orderId }, select: { id: true, productId: true, reservedWarehouseId: true, product: { select: { erpItemId: true } } } })
      : [],
  ]);
  const byId = new Map<string, { kind: 'LINE' | 'ADDON'; productId: string; itemKey: string | null; warehouse: string | null; pieces: { qty: number; variantKey: string | null }[] }>();
  for (const l of lines) byId.set(`LINE:${l.id}`, { kind: 'LINE', productId: l.productId, itemKey: l.product?.erpItemId ?? null, warehouse: l.reservedWarehouseId, pieces: l.variants.map((v) => ({ qty: v.quantity + v.freeQuantity, variantKey: v.variant?.erpVariantId ?? null })) });
  for (const a of addOns) byId.set(`ADDON:${a.id}`, { kind: 'ADDON', productId: a.productId, itemKey: a.product?.erpItemId ?? null, warehouse: a.reservedWarehouseId, pieces: [] });

  // 1. split every change into the parts a counter row knows (an item, or an item's pieces)
  const reserves: Part[] = [];
  const releases: Part[] = [];
  const unlinked: string[] = [];
  for (const c of ctx.changes) {
    const line = byId.get(`${c.kind}:${c.id}`);
    if (!line) continue;
    if (!line.itemKey) {
      unlinked.push(line.productId);
      continue;
    }
    const want = Math.abs(c.delta);
    let parts: { variantKey: string; qty: number }[];
    if (line.pieces.length === 0) parts = [{ variantKey: '', qty: want }];
    else if (line.pieces.reduce((s, p) => s + p.qty, 0) !== want) {
      await diff(tx, companyId, orderId, 'VARIANT_PIECES_MISMATCH', { orderItemId: c.id, delta: c.delta, pieces: line.pieces.reduce((s, p) => s + p.qty, 0) });
      continue;
    } else if (line.pieces.some((p) => !p.variantKey)) {
      await diff(tx, companyId, orderId, 'VARIANT_NOT_LINKED', { orderItemId: c.id, productId: line.productId });
      continue;
    } else parts = line.pieces.filter((p) => p.qty > 0).map((p) => ({ variantKey: p.variantKey as string, qty: p.qty }));
    for (const p of parts) (c.delta > 0 ? reserves : releases).push({ changeKind: c.kind, id: c.id, productId: line.productId, itemKey: line.itemKey, variantKey: p.variantKey, qty: p.qty, existingWarehouse: line.warehouse });
  }
  if (unlinked.length) await diff(tx, companyId, orderId, 'ITEM_NOT_LINKED', { productIds: [...new Set(unlinked)].sort() });

  // 2. where each part goes
  const warehouseOfLine = new Map<string, string>(); // `${kind}:${id}` -> warehouse
  const steps: CounterStepInput[] = [];
  const base = { orderId, orderNumber: ctx.orderNumber, storeId: ctx.store.id };

  if (reserves.length) {
    const fresh = reserves.filter((p) => !p.existingWarehouse);
    let chosen: Map<string, string> | null = null;
    if (fresh.length) {
      const linkRows = await tx.storeWarehouseLink.findMany({
        where: { storeId: ctx.store.id, isActive: true, warehouseId: { in: (await tx.warehouse.findMany({ where: { companyId, countryId: ctx.store.countryId }, select: { id: true } })).map((w) => w.id) } },
        select: { warehouseId: true, priority: true },
        orderBy: [{ priority: 'asc' }, { warehouseId: 'asc' }],
      });
      const links = linkRows.map((l) => l.warehouseId);
      if (links.length === 0) {
        await diff(tx, companyId, orderId, 'NO_WAREHOUSE_LINK', { storeId: ctx.store.id });
      } else {
        const counters = await tx.stockCounter.findMany({
          where: { companyId, warehouseId: { in: links }, itemKey: { in: [...new Set(fresh.map((p) => p.itemKey))] } },
          select: { warehouseId: true, itemKey: true, variantKey: true, available: true },
        });
        const available = new Map(counters.map((c) => [availableKey(c.warehouseId, c), c.available]));
        const needs: WarehouseNeed[] = fresh.map((p) => ({ id: `${p.changeKind}:${p.id}:${p.variantKey}`, itemKey: p.itemKey, variantKey: p.variantKey, qty: p.qty }));
        chosen = chooseWarehouses({ links, needs, available })?.warehouseOf ?? null;
      }
    }
    for (const p of reserves) {
      const lineKey = `${p.changeKind}:${p.id}`;
      const w = p.existingWarehouse ?? warehouseOfLine.get(lineKey) ?? chosen?.get(`${lineKey}:${p.variantKey}`) ?? null;
      if (!w) continue;
      warehouseOfLine.set(lineKey, w); // one warehouse per line: the pieces of a line go together
      steps.push({ op: 'RESERVE', warehouseId: w, itemKey: p.itemKey, variantKey: p.variantKey, qty: p.qty, orderItemId: p.id, ...base });
    }
  }

  if (releases.length) {
    let home: string | null | undefined;
    for (const p of releases) {
      let w = p.existingWarehouse;
      if (!w) {
        if (home === undefined) {
          home = (await tx.warehousePlacement.findUnique({ where: { storeId: ctx.store.id }, select: { oldStockWarehouseId: true } }))?.oldStockWarehouseId ?? null;
        }
        w = home;
      }
      if (!w) {
        await diff(tx, companyId, orderId, 'NO_WAREHOUSE', { orderItemId: p.id });
        continue;
      }
      steps.push({ op: 'RELEASE', warehouseId: w, itemKey: p.itemKey, variantKey: p.variantKey, qty: p.qty, orderItemId: p.id, ...base });
    }
  }
  if (steps.length === 0) return;

  // 3. the op, one call for the whole change
  // loaded here, not at the top: `reservation.ts` imports this file, and outside SHADOW nothing below is ever needed (nor its outbox, db and app-event imports)
  const { applyCounterOp } = await import('../stock-counter');
  const result = await applyCounterOp(tx, { companyId, key: `shadow:hold:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
  if (!result.ok) {
    await diff(tx, companyId, orderId, 'COUNTER_REFUSED', { refusal: result.code, step: result.step, rows: result.rows.map((r) => ({ warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey, available: r.available, reserved: r.reserved, shipped: r.shipped })) });
    return;
  }

  // 4. what the legacy code accepted but the counter would have refused
  if (ctx.store.country?.allowNegativeStock !== true) {
    const below = result.applied.filter((a) => a.op === 'RESERVE' && a.available < 0);
    if (below.length) await diff(tx, companyId, orderId, 'WOULD_REFUSE', { rows: below.map((a) => ({ warehouseId: a.warehouseId, itemKey: a.itemKey, variantKey: a.variantKey, available: a.available })) });
  }

  // 5. the warehouse is written on the line (and cleared on a line that has let go of everything)
  for (const [lineKey, w] of warehouseOfLine) {
    const [kind, id] = lineKey.split(':');
    if (kind === 'LINE') await tx.orderItem.update({ where: { id }, data: { reservedWarehouseId: w } });
    else await tx.orderAddOn.update({ where: { id }, data: { reservedWarehouseId: w } });
  }
  const released = new Set(releases.map((p) => `${p.changeKind}:${p.id}`));
  for (const key of released) {
    if (warehouseOfLine.has(key)) continue;
    const [kind, id] = key.split(':');
    if (kind === 'LINE') await tx.orderItem.updateMany({ where: { id, reservedQty: 0 }, data: { reservedWarehouseId: null } });
    else await tx.orderAddOn.updateMany({ where: { id, reservedQty: 0 }, data: { reservedWarehouseId: null } });
  }
}
