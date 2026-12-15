import type { db } from './db';
import { offShelfOfVariants } from './product-variants';
import { bucketsForProducts, bucketsForVariants, unattributedBuckets, type StockBuckets } from './stock-buckets';
import { JIT_MODE, PAGE_READ, PLAN_CACHE_MODE, SNAPSHOT_START, STATEMENT_TIMEOUT, pageBucketsOf, type PageBuckets } from './stock-buckets-page';
import { placesOfVariants } from './variant-stock';

/**
 * THE NUMBER ON THE COLOUR CARD IS THE SHELF (the owner's model of 13/12) — and the book is what the door writes.
 *
 * A combination's stored count (`ProductVariant.onHand`, or `ProductVariantStock.onHand` for one warehouse) is the BOOK: it
 * goes down only when a delivery takes the piece (`drawDownVariants`), so a piece the courier is carrying — or that is packed
 * under an order's name on our floor — is still in it. The card used to say «المخزون هو العدد الموجود على الرف» while showing
 * that book, and a person who counted the shelf and typed what she found wrote the courier's pieces out of the books (and the
 * delivery that followed took them from a count that never had them). The hoodie of 13/12 is the case.
 *
 *   offShelf  = the pieces of the lines that still hold stock and whose parcel is off the shelf (`offShelfOfVariants`: the very
 *               figure the count sheet takes off a combination's rows)
 *   onShelf   = stored − offShelf              what a person standing there should find
 *   stored    = typed + offShelf               what the door writes when she types a count
 *
 * Nothing here is stored: it is the same rows read two ways. `shelfCountOf` is the decision about ONE typed number (pure);
 * `readVariantShelf` is everything the card prints, read in ONE read-only snapshot (the page's own settings, BACKLOG STK-25).
 */

/** The screen loaded a figure that is no longer the shelf's: nothing is written, she is told to reload (F-21 · A-056). */
export class ShelfCountMoved extends Error {
  constructor(readonly was: number, readonly now: number) {
    super('SHELF_COUNT_MOVED');
    this.name = 'ShelfCountMoved';
  }
}

/**
 * A count came with no basis for a combination that has pieces off the shelf: the same typed number could mean the old book
 * («المخزون» as the card used to print it) or the shelf, and writing it as either would move a count she did not mean to move.
 * A page opened before this change, or a caller that sends no `onHandWas`, meets this — nothing is written.
 */
export class ShelfBasisMissing extends Error {
  constructor(readonly offShelf: number) {
    super('SHELF_BASIS_MISSING');
    this.name = 'ShelfBasisMissing';
  }
}

/**
 * A changed count for a combination that has pieces off the shelf on orders that name NO warehouse (a placed store: the old parcels, from before
 * an order was tied to the warehouse it left). Which warehouse's shelf they left is not on any row, so a count of ONE warehouse cannot add them
 * back — it would write them out of the books, the very thing this door exists not to do. Nothing is written; the count sheet says «بلا مخزن» to
 * the approver (a second person) and the owner's old-stock rule decides where they belong.
 */
export class ShelfNoWarehouse extends Error {
  constructor(readonly pieces: number) {
    super('SHELF_NO_WAREHOUSE');
    this.name = 'ShelfNoWarehouse';
  }
}

export type ShelfCount = { write: false } | { write: true; onHand: number };

/**
 * WHAT ONE TYPED NUMBER DOES TO ONE COMBINATION'S STORED COUNT — pure.
 *
 *   typed     the number in the box: what she counted ON THE SHELF
 *   was       the number the box held when the screen loaded it (the shelf's figure as the door told her); absent when the caller sent none
 *   stored    the combination's stored count NOW, read under the lock (the warehouse's own, for a placed store)
 *   offShelf  its pieces off the shelf NOW (the same warehouse's orders, for a placed store)
 *   noWarehouse  a placed store only: its pieces off the shelf on orders that name NO warehouse (store-wide). Absent = none / not asked.
 *
 * A box she did not touch (`typed === was`) writes nothing. A box she changed is written only when the shelf is still what she
 * saw (`stored − offShelf === was`) — otherwise a delivery, a press of «سُلّمت للشركة» or another count moved it under her and
 * `ShelfCountMoved` says so. With no `was`, a combination with nothing off the shelf is written as typed (as it always was); one
 * with pieces off the shelf is refused (`ShelfBasisMissing`) — never guessed. A changed box of a combination with pieces off the shelf
 * that no warehouse owns is refused too (`ShelfNoWarehouse`): they cannot be added back to a warehouse's count, so the count cannot be written.
 */
export function shelfCountOf(p: { typed: number; was: number | undefined; stored: number; offShelf: number; noWarehouse?: number }): ShelfCount {
  const none = p.noWarehouse ?? 0;
  if (p.was === undefined) {
    if (p.offShelf !== 0) throw new ShelfBasisMissing(p.offShelf);
    if (none > 0) throw new ShelfNoWarehouse(none);
    return { write: true, onHand: p.typed };
  }
  if (p.typed === p.was) return { write: false };
  if (none > 0) throw new ShelfNoWarehouse(none);
  const now = p.stored - p.offShelf;
  if (now !== p.was) throw new ShelfCountMoved(p.was, now);
  return { write: true, onHand: p.typed + p.offShelf };
}

/** One combination's book and shelf, in one place. */
export interface ShelfFigure {
  /** The stored count (the book): what `ProductVariant.onHand` — or the warehouse's own row — holds. */
  onHand: number;
  /** Pieces still held by orders whose parcel is off the shelf: with the courier, coming back, or packed and waiting. */
  offShelf: number;
  /** `onHand − offShelf` — what is on the shelf. Negative when the book holds fewer than the orders have taken off it (a count fixes it). */
  onShelf: number;
}

export interface VariantShelf {
  /**
   * Every combination of the product (archived too), store-wide: the shelf, and the buckets the owner's model names. `noWarehouse` (a placed store
   * only, and only when it is more than 0): the combination's pieces off the shelf on orders that name no warehouse — in the store-wide `offShelf`,
   * in no warehouse's: the card does not take a count of that combination (`ShelfNoWarehouse`).
   */
  combinations: Record<string, ShelfFigure & { buckets: PageBuckets; noWarehouse?: number }>;
  /** A placed store only: the same shelf figure per warehouse the person may count in → per combination. */
  warehouses?: Record<string, Record<string, ShelfFigure>>;
  /** The product's own buckets minus the combinations' sum (`unattributedBuckets`) — `null` when the colours add up to the batches. */
  gap: PageBuckets | null;
}

const figureOf = (onHand: number, offShelf: number): ShelfFigure => ({ onHand, offShelf, onShelf: onHand - offShelf });

const isZero = (b: StockBuckets) => b.free === 0 && b.booked === 0 && b.shipped.total === 0 && b.inWarehouse === 0 && b.owned === 0;

/**
 * EVERYTHING THE COLOUR CARD PRINTS ABOUT STOCK, OR `null` WHEN IT COULD NOT BE READ.
 *
 * ONE `REPEATABLE READ READ ONLY` transaction on the main pool with the page's own settings (`stock-buckets-page`: the statement
 * limit, a plan per run, no JIT — measured, BACKLOG STK-9) and its own ceiling: the card's readers (combinations × lines × the
 * ledger) must not wait on a generic plan, and the figures only add up (`booked ≥ 0`) when they are read from one instant. It
 * never throws and never writes: a read that fails is `null`, the door leaves the figures out, and the card goes on with the
 * old ones — a dash is better than a wrong number, and a card that does not load is worse.
 *
 * `warehouseIds` are the warehouses of a placed store this person may count in: each costs one statement (the pieces off the
 * shelf of the orders sourced from it), and the placed store as a whole one more (the pieces off the shelf on orders that name no
 * warehouse — `noWarehouse`); the stored count per warehouse is the one `placesOfVariants` reads for the card.
 * «مسلَّم» is not asked: the card does not print it, and it is two more statements.
 */
export async function readVariantShelf(
  client: Pick<typeof db, '$transaction'>,
  p: { companyId: string; productId: string; storeId: string | null; warehouseIds: readonly string[]; options?: typeof PAGE_READ }
): Promise<VariantShelf | null> {
  const startedAt = Date.now();
  try {
    return await client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(SNAPSHOT_START);
      await tx.$queryRaw`SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true), set_config('plan_cache_mode', ${PLAN_CACHE_MODE}, true), set_config('jit', ${JIT_MODE}, true)`;
      const rows = await tx.productVariant.findMany({ where: { companyId: p.companyId, productId: p.productId }, select: { id: true, onHand: true } });
      if (rows.length === 0) return { combinations: {}, gap: null };
      const variantIds = rows.map((r) => r.id);
      const [buckets, off, product] = await Promise.all([
        bucketsForVariants(tx, { companyId: p.companyId, productId: p.productId, storeId: p.storeId, variants: rows }),
        offShelfOfVariants(tx, { companyId: p.companyId, productId: p.productId, variantIds, storeId: p.storeId }),
        // The product's whole shelf, as the product page asks it (`stock-buckets-page`: «THE WHOLE SHELF, ON PURPOSE»).
        bucketsForProducts(tx, { companyId: p.companyId, storeId: null, productIds: [p.productId] }),
      ]);
      const combinations: VariantShelf['combinations'] = {};
      const list: StockBuckets[] = [];
      for (const r of rows) {
        const b = buckets.get(r.id);
        if (!b) continue;
        list.push(b);
        combinations[r.id] = { ...figureOf(r.onHand, off.get(r.id) ?? 0), buckets: pageBucketsOf(b) };
      }
      const answer: VariantShelf = { combinations, gap: null };
      const productBuckets = product.get(p.productId);
      if (productBuckets) {
        const gap = unattributedBuckets(productBuckets, list);
        if (!isZero(gap)) answer.gap = pageBucketsOf(gap);
      }
      if (p.warehouseIds.length > 0) {
        // Pieces off the shelf on orders that name no warehouse: in the store-wide figure above, in no warehouse's below (one more grouped read).
        const offNone = await offShelfOfVariants(tx, { companyId: p.companyId, productId: p.productId, variantIds, storeId: p.storeId, sourceWarehouseId: null });
        for (const r of rows) {
          const n = offNone.get(r.id) ?? 0;
          if (n > 0 && combinations[r.id]) combinations[r.id].noWarehouse = n;
        }
        const places = await placesOfVariants(tx, rows);
        const warehouses: NonNullable<VariantShelf['warehouses']> = {};
        for (const warehouseId of new Set(p.warehouseIds)) {
          const offHere = await offShelfOfVariants(tx, { companyId: p.companyId, productId: p.productId, variantIds, storeId: p.storeId, sourceWarehouseId: warehouseId });
          warehouses[warehouseId] = Object.fromEntries(
            rows.map((r) => {
              const here = places.get(r.id)?.find((x) => x.warehouseId === warehouseId && !x.inTransit)?.onHand ?? 0;
              return [r.id, figureOf(here, offHere.get(r.id) ?? 0)];
            })
          );
        }
        answer.warehouses = warehouses;
      }
      return answer;
    }, p.options ?? PAGE_READ);
  } catch (e) {
    // What KIND of failure and how long it took — never the message (it can carry a statement and its parameters).
    const code = (e as { code?: unknown } | null)?.code;
    console.warn(
      'The colour card’s stock could not be read, the card goes on without it:',
      e instanceof Error ? e.name : 'unknown',
      typeof code === 'string' && /^[A-Za-z0-9]{3,8}$/.test(code) ? code : '-',
      `${Date.now() - startedAt}ms`
    );
    return null;
  }
}
