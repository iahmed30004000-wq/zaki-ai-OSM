import type { Prisma } from '@prisma/client';
import type { CounterStepInput } from '../stock-counter';
import { COUNTER_MODE_PREFIX, parseMode, rememberShadowGate, shadowGateAnswer, shadowGateGeneration, shadowGateTtl } from './counter-mode';
import { availableKey, chooseWarehouses, type WarehouseNeed } from './shadow-warehouse';

/**
 * SHADOW MODE — THE ORDER SYSTEM WRITES THE COUNTERS BESIDE TODAY'S LOGIC (step S26, 03-build-plan; this file is S26b: reserve and release).
 *
 * In a country whose switch `erp.counter.mode:<countryId>` says SHADOW, the legacy code decides and answers exactly as it does today; AFTER it, in the SAME
 * transaction, the matching counter op is applied (`applyCounterOp`), which also stages the `stock.*` events. With the switch OFF (the default, and what anything
 * unreadable means) this file costs one read of one settings row and writes nothing. With ON nothing happens here either: that is S27.
 *
 * A SHADOW WRITE NEVER FAILS, DELAYS OR CHANGES THE ORDER:
 *   · it runs inside a SAVEPOINT. Whatever goes wrong inside (a refusal of the counter, a missing link, a lock that cannot be had in `SHADOW_LOCK_TIMEOUT` (400 ms — below the deadlock detector's 1 s), an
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
/**
 * Written in `reservedWarehouseId` of a line the shadow did NOT put on a counter (an unlinked product, a lock it gave up on, a refusal…): the line is held, but on no counter,
 * so its release must not touch one. Cleared when the line lets go. Not a warehouse id — S27 must read it as «held on no counter», never as a place.
 */
export const NOT_ON_COUNTER = 'none';
/** Shorter than PostgreSQL's `deadlock_timeout` (1 s), so the shadow gives up BEFORE the deadlock detector could pick the legacy transaction as its victim. */
export const SHADOW_LOCK_TIMEOUT = '400ms';

type Tx = Prisma.TransactionClient;

/** What the legacy writer just did to one line (or add-on): `delta` > 0 reserved that many more units, < 0 released that many. */
export interface HoldChange {
  kind: 'LINE' | 'ADDON';
  id: string;
  delta: number;
  /** For a reserve: the units the line held BEFORE this call (0 for a first hold). A stale warehouse on a line that held nothing is ignored. */
  before?: number;
}

export type ShadowDiffCode =
  | 'ITEM_NOT_LINKED'
  | 'VARIANT_NOT_LINKED'
  | 'VARIANT_PIECES_MISMATCH'
  | 'NO_WAREHOUSE_LINK'
  | 'NO_WAREHOUSE'
  | 'WOULD_REFUSE'
  | 'COUNTER_REFUSED'
  | 'DELIVERED_NOT_SHIPPED'
  | 'LOCK_TIMEOUT'
  | 'SHADOW_ERROR';

/** Savepoint names are unique per process; `shadow-shelf.ts` takes its numbers from here too. */
let savepointSeq = 0;
export const nextSavepoint = () => `shadow_${++savepointSeq}`;

/** Writes the difference (never throws). Ids and numbers only: no customer field, ever. */
export async function diff(tx: Tx, companyId: string, orderId: string, code: ShadowDiffCode, detail: Record<string, unknown> = {}): Promise<void> {
  // in a savepoint of its own: a failed insert must not leave the order's transaction aborted
  try {
    await tx.$executeRawUnsafe('SAVEPOINT shadow_diff');
  } catch {
    return;
  }
  try {
    // One row per (order, code): the same condition met again by an edit or a retry of the same order is not a new difference.
    const known = await tx.auditLog.findFirst({ where: { companyId, entity: 'Order', entityId: orderId, action: SHADOW_DIFF_ACTION, newData: { startsWith: `{"code":"${code}"` } }, select: { id: true } });
    if (!known) {
      await tx.auditLog.create({
        data: { companyId, userId: null, action: SHADOW_DIFF_ACTION, entity: 'Order', entityId: orderId, newData: JSON.stringify({ code, ...detail }) },
      });
    }
    await tx.$executeRawUnsafe('RELEASE SAVEPOINT shadow_diff');
  } catch {
    try {
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT shadow_diff');
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT shadow_diff');
    } catch {
      // an audit row that cannot be written must not hurt the order either
    }
  }
}

/** Raw, so that the legacy row's `updatedAt` is not touched by the shadow. */
async function setLineWarehouse(tx: Tx, kind: 'LINE' | 'ADDON', id: string, warehouse: string | null): Promise<void> {
  if (kind === 'LINE') await tx.$executeRaw`UPDATE "order_items" SET "reserved_warehouse_id" = ${warehouse} WHERE "id" = ${id}`;
  else await tx.$executeRaw`UPDATE "order_add_ons" SET "reserved_warehouse_id" = ${warehouse} WHERE "id" = ${id}`;
}

/** The lines this change reserved FIRST (they held nothing before): if the shadow did not put them on a counter, they are marked as held on none. */
async function markNotOnCounter(tx: Tx, changes: readonly HoldChange[], except: ReadonlySet<string> = new Set()): Promise<void> {
  for (const c of changes) {
    if (c.delta > 0 && (c.before ?? 0) <= 0 && !except.has(`${c.kind}:${c.id}`)) await setLineWarehouse(tx, c.kind, c.id, NOT_ON_COUNTER);
  }
}

export const isLockTimeout = (e: unknown) => /55P03|lock timeout|could not obtain lock/i.test(`${(e as { message?: string })?.message ?? ''}${(e as { code?: string })?.code ?? ''}${(e as { meta?: { code?: string } })?.meta?.code ?? ''}`);

const insideShadow = new WeakSet<object>();
/**
 * Runs `work` as the shadow's own savepoint work: the guarded reads inside it need no savepoint of their own (see `guardedRead`). THE RULE THAT MAKES THAT SAFE: nothing inside `work` may catch
 * a statement error and go on (the transaction would stay aborted, 25P02) and nothing else may run on the same `tx` at the same time (`Promise.all` would lose its savepoint).
 */
export async function withinShadow<T>(tx: object, work: () => Promise<T>): Promise<T> {
  if (insideShadow.has(tx)) return work();
  insideShadow.add(tx);
  try {
    return await work();
  } finally {
    insideShadow.delete(tx);
  }
}

/**
 * A read the shadow does on the order's own connection, in a savepoint of its own. A `try/catch` in JavaScript does not protect the transaction: a statement that fails in PostgreSQL
 * leaves it aborted (25P02) and the legacy statements after it would fail with it — also with the switch OFF, which is where these reads happen on every reserve and release.
 * So a failed read is rolled back to its savepoint and answers null: the order goes on as if the shadow did not exist.
 */
export async function guardedRead<T>(tx: Tx, read: () => Promise<T>): Promise<T | null> {
  // Inside the shadow's own savepoint (`withinShadow`) a failed read is already caught by it (rollback to the savepoint + one SHADOW_DIFF): a savepoint of its own would be two more statements for nothing.
  if (insideShadow.has(tx)) return read();
  try {
    await tx.$executeRawUnsafe('SAVEPOINT shadow_read');
  } catch {
    return null; // the transaction is already unusable: nothing the shadow can do
  }
  try {
    const answer = await read();
    await tx.$executeRawUnsafe('RELEASE SAVEPOINT shadow_read');
    return answer;
  } catch {
    try {
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT shadow_read');
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT shadow_read');
    } catch {
      // nothing more to do: the legacy code meets the same state the shadow met
    }
    return null;
  }
}

/**
 * Do the counters STILL hold units for these lines of the order (reserved or off the shelf)? Asked after a release the shadow may have skipped (a lock timeout, a refusal, a missing warehouse): a caller that
 * holds the same units again under a new line id must not do it while the old ones are still held, or the counters count them twice. A failed read answers `true` (do nothing more).
 */
export async function stillHeldOnCounter(tx: Tx, companyId: string, orderId: string, lineIds: readonly string[]): Promise<boolean> {
  if (lineIds.length === 0) return false;
  const rows = await guardedRead(tx, () => tx.$queryRaw<{ held: bigint | null }[]>`
    SELECT COALESCE(SUM("d_reserved" + "d_shipped"), 0) AS held FROM "stock_counter_events"
    WHERE "company_id" = ${companyId} AND "order_id" = ${orderId} AND "order_item_id" = ANY(${[...new Set(lineIds)]})`);
  if (!rows) return true;
  return Number(rows[0]?.held ?? 0) > 0;
}

export type ShadowOrder = { companyId: string; orderNumber: string; store: { id: string; countryId: string; country: { allowNegativeStock: boolean } | null } };

/**
 * The order, when the country of its store is in SHADOW (and the store is a real one); null in every other case, and on any error. ONE read — the order, its store, its
 * country and the country's switch — so with the switch OFF (the default) the whole cost of this file on a release, and on a reserve that holds something, is this one statement.
 */
export async function shadowOrderOf(tx: Tx, orderId: string): Promise<ShadowOrder | null> {
  return (await shadowOrdersOf(tx, [orderId])).get(orderId) ?? null;
}

/**
 * Is ANY country in SHADOW? (`counter-mode.ts`, THE GATE.) Asked once per few seconds per process; with none, no order write asks anything about its order. Unreadable = «maybe»: the
 * per-order read decides, and nothing is remembered. With the gate off (tests) it is always «maybe».
 */
async function anyCountryInShadow(tx: Tx): Promise<boolean> {
  const known = shadowGateAnswer();
  if (known !== null) return known;
  if (shadowGateTtl() === 0) return true;
  const generation = shadowGateGeneration(); // a forget while the settings are being read must win over this answer
  const rows = await guardedRead(tx, () => tx.systemSetting.findMany({ where: { key: { startsWith: COUNTER_MODE_PREFIX } }, select: { value: true } }));
  if (!rows) return true;
  const on = rows.some((r) => parseMode(r.value) === 'SHADOW');
  rememberShadowGate(on, generation);
  return on;
}

/** What this transaction already learned about its orders (an order's store and country do not change under it): «in SHADOW» (the order) or «not» (null). An order that was not found is NOT remembered: it may be created a moment later. */
const learned = new WeakMap<object, Map<string, ShadowOrder | null>>();
const learnedOf = (tx: object) => {
  let m = learned.get(tx);
  if (!m) learned.set(tx, (m = new Map()));
  return m;
};

/**
 * The same for many orders at once — ONE statement however many (a label press, a shipment close): the orders whose country is in SHADOW, by id. Empty on any failure.
 * Never asks twice in one transaction (what it learned is kept, so `shadowDeliver` → `shadowShelf` → … on one order, or a bulk door that asked for all its orders first, pay once), and
 * asks nothing at all while no country is in SHADOW.
 */
export async function shadowOrdersOf(tx: Tx, orderIds: readonly string[]): Promise<Map<string, ShadowOrder>> {
  const out = new Map<string, ShadowOrder>();
  if (orderIds.length === 0) return out;
  const memo = learnedOf(tx);
  const want = [...new Set(orderIds)].filter((o) => !memo.has(o));
  if (want.length > 0 && (await anyCountryInShadow(tx))) {
    const rows = await guardedRead(
      tx,
      () => tx.$queryRaw<
        { order_id: string; company_id: string; order_number: string; store_id: string; is_test: boolean; country_id: string; allow_negative: boolean; mode_raw: string | null }[]
      >`SELECT o."id" AS order_id, o."companyId" AS company_id, o."orderNumber" AS order_number, s."id" AS store_id, s."is_test" AS is_test, s."countryId" AS country_id,
               c."allowNegativeStock" AS allow_negative, ss."value" AS mode_raw
        FROM "orders" o
        JOIN "stores" s ON s."id" = o."storeId"
        JOIN "countries" c ON c."id" = s."countryId"
        LEFT JOIN "system_settings" ss ON ss."key" = ${COUNTER_MODE_PREFIX} || s."countryId"
        WHERE o."id" = ANY(${want})`,
    );
    for (const r of rows ?? []) {
      const inShadow = !r.is_test && parseMode(r.mode_raw) === 'SHADOW'; // a bench store, any other mode, or a read that failed: never touches a counter
      memo.set(r.order_id, inShadow ? { companyId: r.company_id, orderNumber: r.order_number, store: { id: r.store_id, countryId: r.country_id, country: { allowNegativeStock: r.allow_negative === true } } } : null);
    }
  }
  for (const o of orderIds) {
    const m = memo.get(o);
    if (m) out.set(o, m);
  }
  return out;
}

/** Ask once for all the orders a bulk door is about to walk (a shipment close, a bulk receipt): every later `shadowOrderOf` of one of them is answered from memory. */
export async function primeShadowOrders(tx: Tx, orderIds: readonly string[]): Promise<void> {
  await shadowOrdersOf(tx, orderIds);
}

/**
 * The holds a release is about to let go of — read BEFORE the legacy writer clears them (it clears `reservedQty`, which is where the figure lives). Empty, at the cost of
 * the two reads above, outside SHADOW. Pass the result to `shadowHold` after the release.
 */
export async function holdsToRelease(tx: Tx, orderId: string): Promise<ShadowRelease | null> {
  const order = await shadowOrderOf(tx, orderId);
  if (!order) return null;
  const held = await guardedRead(tx, async () => [
    await tx.orderItem.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, reservedQty: true } }),
    await tx.orderAddOn.findMany({ where: { orderId, reservedQty: { gt: 0 } }, select: { id: true, reservedQty: true } }),
  ] as const);
  if (!held) return null;
  const [lines, addOns] = held;
  return {
    order,
    changes: [
      ...lines.map((l) => ({ kind: 'LINE' as const, id: l.id, delta: -l.reservedQty })),
      ...addOns.map((a) => ({ kind: 'ADDON' as const, id: a.id, delta: -a.reservedQty })),
    ],
  };
}

/** What `holdsToRelease` found: the order (already resolved, so `shadowHold` need not read it again) and the holds about to be let go. */
export interface ShadowRelease {
  order: ShadowOrder;
  changes: HoldChange[];
}

/**
 * Apply the counter side of a change of holds, in SHADOW mode only. Never throws; costs two small reads in every other mode.
 * Call it AFTER the legacy writer has written `reservedQty`, inside the same transaction, with the changes that writer made.
 */
export async function shadowHold(tx: Tx, orderId: string, changes: readonly HoldChange[], known?: ShadowOrder): Promise<void> {
  const real = changes.filter((c) => Number.isInteger(c.delta) && c.delta !== 0);
  if (real.length === 0) return;
  const order = known ?? (await shadowOrderOf(tx, orderId));
  if (!order) return;

  const companyId = order.companyId;
  const sp = nextSavepoint();
  // what the transaction's lock timeout is now, to put it back (a timeout set LOCAL survives RELEASE SAVEPOINT, and the legacy code goes on in this transaction).
  // If even this cannot be done the connection is not in a state to shadow anything: do nothing, say nothing, leave the order to the legacy code.
  let previous: string;
  try {
    [{ v: previous }] = await tx.$queryRaw<{ v: string }[]>`SELECT current_setting('lock_timeout') AS v`;
    await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
  } catch {
    return;
  }
  try {
    await tx.$executeRaw`SELECT set_config('lock_timeout', ${SHADOW_LOCK_TIMEOUT}, true)`;
    await withinShadow(tx, () => run(tx, { orderId, companyId, orderNumber: order.orderNumber, store: order.store, changes: real }));
  } catch (e) {
    // The rollback also undoes the short lock timeout (it was set after the savepoint) and frees every lock taken inside it. Only the error's name travels.
    try {
      await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
    } catch {
      throw e; // the transaction itself is unusable: nothing the shadow can do, and the legacy statements after it would fail the same way
    }
    await diff(tx, companyId, orderId, isLockTimeout(e) ? 'LOCK_TIMEOUT' : 'SHADOW_ERROR', isLockTimeout(e) ? {} : { error: (e as Error)?.name || 'unknown' });
    await markNotOnCounter(tx, real).catch(() => undefined);
    return;
  }
  try {
    await tx.$executeRaw`SELECT set_config('lock_timeout', ${previous}, true)`; // before the release: a failure here is rolled back with the savepoint, not left half done
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
  } catch {
    // never fails the order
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
  // the store's old-stock home: where a hold made before the counters existed is counted (the backfill); looked up once, only when needed
  let homeCache: string | null | undefined;
  const home = async () => {
    if (homeCache === undefined) homeCache = (await tx.warehousePlacement.findUnique({ where: { storeId: ctx.store.id }, select: { oldStockWarehouseId: true } }))?.oldStockWarehouseId ?? null;
    return homeCache;
  };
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
    // a line held on no counter stays so; a top-up of a hold made before the counters is counted at the home; a stale name on a line that held nothing is ignored
    if (line.warehouse === NOT_ON_COUNTER && (c.delta < 0 || (c.before ?? 0) > 0)) continue;
    let existing: string | null = c.delta < 0 || (c.before ?? 0) > 0 ? line.warehouse : null;
    if (!existing && (c.delta < 0 || (c.before ?? 0) > 0)) existing = await home();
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
    for (const p of parts) (c.delta > 0 ? reserves : releases).push({ changeKind: c.kind, id: c.id, productId: line.productId, itemKey: line.itemKey, variantKey: p.variantKey, qty: p.qty, existingWarehouse: existing });
  }
  if (unlinked.length) await diff(tx, companyId, orderId, 'ITEM_NOT_LINKED', { productIds: [...new Set(unlinked)].sort() });

  // 1b. the product locks of the legacy reservers come BEFORE any counter row (stock-counter.ts, lock order): taken here too, in key order, for the products of this change —
  // a release takes none of its own, and a transaction that reserves twice (a line edit, a replacement) must not meet a counter row before the next product lock.
  // Re-entrant inside one transaction; inside the savepoint, so a wait that exceeds the short timeout is given up with the savepoint.
  const productIds = [...new Set([...byId.values()].map((l) => l.productId))].sort();
  if (productIds.length) {
    const { lockProductsStock } = await import('../reservation');
    await lockProductsStock(tx, companyId, productIds);
  }
  // the warehouses a counter may be named for: this company's, in the store's country (a stale id on a line or a placement must not create a row for someone else's)
  const allowed = new Set((await tx.warehouse.findMany({ where: { companyId, countryId: ctx.store.countryId }, select: { id: true } })).map((w) => w.id));

  // 2. where each part goes
  const warehouseOfLine = new Map<string, string>(); // `${kind}:${id}` -> warehouse
  const steps: CounterStepInput[] = [];
  const base = { orderId, orderNumber: ctx.orderNumber, storeId: ctx.store.id };

  if (reserves.length) {
    const fresh = reserves.filter((p) => !p.existingWarehouse);
    let chosen: Map<string, string> | null = null;
    if (fresh.length) {
      const linkRows = await tx.storeWarehouseLink.findMany({
        where: { storeId: ctx.store.id, isActive: true, warehouseId: { in: [...allowed] } },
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
      if (!allowed.has(w)) {
        await diff(tx, companyId, orderId, 'NO_WAREHOUSE', { orderItemId: p.id, warehouseId: w });
        continue;
      }
      warehouseOfLine.set(lineKey, w); // one warehouse per line: the pieces of a line go together
      steps.push({ op: 'RESERVE', warehouseId: w, itemKey: p.itemKey, variantKey: p.variantKey, qty: p.qty, orderItemId: p.id, ...base });
    }
  }

  // A line the legacy lets go of while its parcel is OFF the shelf (a cancel after the handover, a swap's box, a line edited on a shipped order): the legacy gives the units back to the shelf,
  // so the counter takes them back from `shipped` first (UNSHIP) and then releases the hold — in the same call. What the line's own events say is on `shipped` is read once, only when there is a release.
  const shippedOf = new Map<string, number>();
  if (releases.length) {
    const rows = await tx.$queryRaw<{ order_item_id: string; warehouse_id: string; item_key: string; variant_key: string; shipped: bigint }[]>`
      SELECT "order_item_id", "warehouse_id", "item_key", "variant_key", SUM("d_shipped") AS shipped
      FROM "stock_counter_events"
      WHERE "company_id" = ${companyId} AND "order_id" = ${orderId} AND "order_item_id" = ANY(${[...new Set(releases.map((r) => r.id))]})
      GROUP BY "order_item_id", "warehouse_id", "item_key", "variant_key"
      HAVING SUM("d_shipped") > 0`;
    for (const r of rows) shippedOf.set(`${r.order_item_id}\u0000${r.warehouse_id}\u0000${r.item_key}\u0000${r.variant_key}`, Number(r.shipped));
  }
  for (const p of releases) {
    const w = p.existingWarehouse;
    if (!w || !allowed.has(w)) {
      await diff(tx, companyId, orderId, 'NO_WAREHOUSE', { orderItemId: p.id, ...(w ? { warehouseId: w } : {}) });
      continue;
    }
    const key = `${p.id}\u0000${w}\u0000${p.itemKey}\u0000${p.variantKey}`;
    const unship = Math.min(p.qty, shippedOf.get(key) ?? 0);
    if (unship > 0) {
      steps.push({ op: 'UNSHIP', warehouseId: w, itemKey: p.itemKey, variantKey: p.variantKey, qty: unship, orderItemId: p.id, ...base });
      shippedOf.set(key, (shippedOf.get(key) ?? 0) - unship);
    }
    steps.push({ op: 'RELEASE', warehouseId: w, itemKey: p.itemKey, variantKey: p.variantKey, qty: p.qty, orderItemId: p.id, ...base });
  }
  if (steps.length === 0) {
    await markNotOnCounter(tx, ctx.changes);
    await clearReleased();
    return;
  }

  // 3. the op, one call for the whole change
  // loaded here, not at the top: `reservation.ts` imports this file, and outside SHADOW nothing below is ever needed (nor its outbox, db and app-event imports)
  const { applyCounterOp } = await import('../stock-counter');
  const result = await applyCounterOp(tx, { companyId, key: `shadow:hold:${orderId}:${crypto.randomUUID()}`, source: 'OMS', allowNegative: true, steps });
  if (!result.ok) {
    await diff(tx, companyId, orderId, 'COUNTER_REFUSED', { refusal: result.code, step: result.step, rows: result.rows.map((r) => ({ warehouseId: r.warehouseId, itemKey: r.itemKey, variantKey: r.variantKey, available: r.available, reserved: r.reserved, shipped: r.shipped })) });
    await markNotOnCounter(tx, ctx.changes);
    return;
  }

  // 4. what the legacy code accepted but the counter would have refused
  if (ctx.store.country?.allowNegativeStock !== true) {
    const below = result.applied.filter((a) => a.op === 'RESERVE' && a.available < 0);
    if (below.length) await diff(tx, companyId, orderId, 'WOULD_REFUSE', { rows: below.map((a) => ({ warehouseId: a.warehouseId, itemKey: a.itemKey, variantKey: a.variantKey, available: a.available })) });
  }

  // 5. the warehouse is written on the line; a line that was reserved first and is on no counter says so; a line that let go of everything forgets its warehouse
  for (const [lineKey, w] of warehouseOfLine) {
    const [kind, id] = lineKey.split(':');
    await setLineWarehouse(tx, kind as 'LINE' | 'ADDON', id, w);
  }
  await markNotOnCounter(tx, ctx.changes, new Set(warehouseOfLine.keys()));
  await clearReleased();

  /** A line that let go of everything holds nothing on any counter any more: whatever it said (a warehouse, or «none») goes. Only when the legacy writer has cleared it. */
  async function clearReleased() {
    for (const c of ctx.changes) {
      if (c.delta >= 0) continue;
      const key = `${c.kind}:${c.id}`;
      if (warehouseOfLine.has(key)) continue;
      if (c.kind === 'LINE') await tx.$executeRaw`UPDATE "order_items" SET "reserved_warehouse_id" = NULL WHERE "id" = ${c.id} AND "reservedQty" = 0`;
      else await tx.$executeRaw`UPDATE "order_add_ons" SET "reserved_warehouse_id" = NULL WHERE "id" = ${c.id} AND "reservedQty" = 0`;
    }
  }
}
