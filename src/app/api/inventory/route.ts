import { NextResponse } from 'next/server';
import { z } from 'zod';
import { count, money } from '@/lib/numeric-input';
import { apiErrorResponse } from '@/lib/api-error';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { inStore } from '@/lib/store-filter';
import { logAudit } from '@/lib/audit';
import { can, requirePermission } from '@/lib/authorization';
import { maySeeCost } from '@/lib/cost-visibility';
import { drawDownStock, onHandTotal, receiveStock } from '@/lib/receiving';
import { zodMessage } from '@/lib/zod-message';
import { parseVariantOptions } from '@/lib/product-variants';
import { ReceiveVariantsRefused, landReceivedVariants, receiptReason, receiveVariantsRefusalBody, receivedVariants } from '@/lib/receive-variants';
import { variantCountsField, variantLinesField } from '@/lib/variant-lines';
import {
  DIFFERENCE_NEEDS_COUNT_KEY_AR,
  correctColours,
  correctionsAr,
  countedVariants,
  sendToSecondHand,
  waitsForSecondHandAr,
  type CountedVariant,
} from '@/lib/count-variants';
import { StockCountRefused, expectedPieces } from '@/lib/stock-counts';
import { countRefusalOf } from '@/lib/stock-count-door';
import { resolveUnitCost } from '@/lib/unit-cost';
import { lockProductsStock, reservedElsewhere, reservedForProducts } from '@/lib/reservation';
import { MAX_WINDOW_DAYS, stockHealth, summariseStock, type StockFacts } from '@/lib/stock-health';
import { DAY_MS, deliveredPerProduct, ledgerDepthDays } from '@/lib/stock-ledger';
import { IntakePlaceRefused, intakePlace, intakeRefusalBody, storeIsPlaced } from '@/lib/warehouse-intake';
import { COUNT_MATCHES_AR, differenceWaitsAr, expectedInWarehouse, offTheShelfOrHandedWhere, quickCountVerdict } from '@/lib/warehouse-count';
import { reachesWarehouse, warehousesOfStore, warehousesReachedBy } from '@/lib/warehouses';
import { unitsWithCourier } from '@/lib/warehouse-placement';
import { unsourcedHolds, warehouseHolds } from '@/lib/warehouse-figures';
import { NO_BATCHES, batchFiguresOf } from '@/lib/inventory-batch-figures';
import { placesOf, shownPlaces } from '@/lib/stock-places';
import { LIST_READ, readPageBuckets } from '@/lib/stock-buckets-page';
import type { SessionUser } from '@/types/auth';

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('inventory.view');
    // What the goods COST is the cost key's (PR-10): the shelf and the verdict stay for the stock key.
    const showCost = maySeeCost(user);

    // This store's goods, and only this store's. Stock is the clearest case
    // of all: a count that includes another store's warehouse is not a
    // slightly wrong number, it is a number for a place you cannot ship from.
    const products = await db.product.findMany({ where: inStore(companyId, storeId) });

    // WHAT EACH PRODUCT'S BATCHES ADD UP TO — asked of the database (F-48 · A-063), not made out of every row the store ever wrote.
    // The `include: { batches }` that stood here read every batch of every product, eleven columns each, on every load; a return writes a
    // new batch per line, so it only grew. `batchFiguresOf` asks for the seven figures this screen shows (see its header), equal to what
    // the old loop made of the rows — proved on a real PostgreSQL by `scripts/verify-on-postgres/inventory-batches.mjs`.
    const placed = await storeIsPlaced(storeId);
    const figures = await batchFiguresOf(db, { companyId, productIds: products.map((p) => p.id), showCost, placed });

    const movements = await db.inventoryMovement.findMany({
      where: inStore(companyId, storeId),
      include: {
        product: { select: { name: true, sku: true } },
        batch: { select: { batchNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    // ── WHAT EACH PRODUCT IS DOING, not merely how much of it there is ──
    //
    // The owner's ask: «تنظيم أكثر — AI + Score. ملاحظات: قارب على الانتهاء
    // يعني، ماشي بطيء… إلخ. يحتاج مخزون. تنبيهات». The verdict is computed
    // HERE as well as rendered on the screen, from the one function in
    // `stock-health`, because the alerts row is a count the server owes the
    // client — a screen that counts its own alerts from a filtered list
    // counts the page it is showing, not the store.
    const now = new Date();
    const since = new Date(now.getTime() - MAX_WINDOW_DAYS * DAY_MS);
    const [ledgerDays, delivered] = await Promise.all([
      ledgerDepthDays(companyId, storeId, now),
      deliveredPerProduct(companyId, storeId, since),
    ]);

    // RESERVED UNITS COME FROM `reservation.reservedForProducts` — ONE GROUPED
    // READ, BUILT FROM THE SAME FILTER AS THE PER-PRODUCT ONE.
    //
    // This asked `reservedElsewhere` of each product in turn on purpose: a
    // `groupBy` written HERE would have been a second copy of the "order
    // still open" predicate, in a route, beside the one in `reservation.ts`.
    // That predicate is five statuses long and it decides whether a unit may
    // be promised twice; the day somebody adds a sixth status to one copy,
    // this screen starts reporting stock that is already sold as available,
    // and it will look like working software. The price of the rule having
    // one home was 425 ms for 114 products (228 statements, at once, on the
    // main pool). The grouped read now lives in `reservation.ts` too and is
    // built from the very same `holdingWhere`, so the rule still has one home
    // and the screen asks twice instead of 228 times.
    const reserved = await reservedForProducts(db, { companyId, storeId, productIds: products.map((p) => p.id) });

    // WHERE THE UNITS ARE — only for a store placed in warehouses (W2c). A store that is not placed answers exactly as before.
    const places = placed
      ? await storePlaces(user, companyId, storeId, products.map((p) => p.id))
      : null;
    // 13/12 (the stock buckets, PR-4): and — the same figures the product page and the products list print (`stock-buckets-page`) — each product's
    // buckets, for the card's tiles. `null` (could not be read) leaves the key out and nothing else changes. A store that is not placed asks nothing.
    const placeBuckets = places ? await readPageBuckets(db, { companyId, productIds: products.map((p) => p.id), options: LIST_READ }) : null;

    const stockSummary = products.map((p) => {
      const f = figures.get(p.id) ?? NO_BATCHES;
      const { produced, sold, remaining, lastUnitCost } = f;
      const sales = delivered.get(p.id);
      const firstStocked = f.firstStocked;
      const facts: StockFacts = {
        // `remaining` is the same sum `reservation.onHand` returns, taken
        // from the batches already in hand rather than asked for again.
        onHand: remaining,
        reserved: reserved.get(p.id) ?? 0,
        // Runs, not rows: a row split off when goods changed place is the same run (`batch-grade.countRuns`).
        batchCount: f.runs,
        deliveredUnits: sales?.units ?? 0,
        deliveredLines: sales?.lines ?? 0,
        ledgerDays,
        daysSinceLastSale: sales ? Math.max(0, (now.getTime() - sales.lastAt.getTime()) / DAY_MS) : null,
        daysStocked: firstStocked ? Math.max(0, (now.getTime() - firstStocked.getTime()) / DAY_MS) : null,
      };

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        status: p.status,
        sourceType: p.sourceType === 'PURCHASED' ? 'PURCHASED' : 'MANUFACTURED',
        // 20/12: a product with colours or sizes is received colour by colour — the «استلام» window asks for its table.
        ...(parseVariantOptions(p.variantOptions).length > 0 ? { hasOptions: true } : {}),
        produced,
        sold,
        remaining,
        /*
         * HELD FOR OPEN ORDERS, sent rather than left to be recovered.
         *
         * It was computed exactly here (from `reservedElsewhere`) and fed
         * into `stockHealth`, and then left out of this row — so the screen
         * printed «محجوز» as `remaining − health.available`. That identity
         * holds only while this row's `remaining` is the very expression
         * passed in as `facts.onHand`; with a store-wide `remaining` of 12
         * against an on-hand 8 and 5 reserved, the card printed 9.
         *
         * The screen's own header says «NOT ONE WORD OF THE VERDICT IS
         * DECIDED HERE». That was true of the verdict and not of the third
         * tile on every card.
         */
        reserved: reserved.get(p.id) ?? 0,
        batchesCount: f.runs,
        // Omitted, not zeroed or nulled, for a caller without `costs.view`: a null says «never costed» and a zero «cost nothing».
        ...(showCost
          ? {
              lastUnitCost,
              /** Batches (runs) whose cost is zero — every unit out of them reads as pure profit. */
              zeroCostBatches: f.zeroCostRuns,
            }
          : {}),
        /** The verdict, its reason, its score and the bands behind it. */
        health: stockHealth(facts, MAX_WINDOW_DAYS),
        /**
         * Placed store only (W2c): the same units, by place — per warehouse, «بالطريق», with no place — and the units of
         * this store's orders that are out with the courier. Absent for a store that is not placed.
         */
        ...(places
          ? {
              places: {
                ...shownPlaces(placesOf(f.placeRows, places.order), places.withCourier.get(p.id) ?? 0, {
                  order: places.order,
                  holds: places.holds,
                  productId: p.id,
                  reserved: reserved.get(p.id) ?? 0,
                  unsourced: places.unsourced.get(p.id) ?? 0,
                  withShipped: true,
                }),
                ...(placeBuckets?.get(p.id) ? { buckets: placeBuckets.get(p.id) } : {}),
              },
            }
          : {}),
      };
    });

    // Counted over the WHOLE store, before any search term narrows the list.
    // An alerts row that counts what is on screen tells you about your
    // filter, which is the one thing you already know.
    const summary = summariseStock(stockSummary.map((s) => s.health));

    return NextResponse.json({
      stockSummary,
      movements,
      /** How deep the delivery record is — every rate on the screen rests on it. */
      ledgerDays: Math.round(ledgerDays * 10) / 10,
      ...summary,
      /**
       * Placed store only (W2c): its warehouses, by name, for the filter and the chips — and, on each, whether THIS person
       * may receive goods into it (`reachesWarehouse`, the rule the receive door asks). Absent for a store not placed.
       */
      ...(places ? { warehouses: places.warehouses } : {}),
      // 27/11: the old stock still has no warehouse — the screen offers its press (`old-stock-home.ts`).
      ...(places?.oldStockPending && stockSummary.some((s) => s.places && (s.places.unsourcedWithCourier !== 0 || (s.places.unplaced ?? s.places.withCourier) !== 0))
        ? { oldStockPending: true }
        : {}),
    });
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}

/**
 * A PLACED STORE'S WAREHOUSES, AND THE UNITS OUT WITH THE COURIER (W2c) — three reads, whatever the number of products.
 *
 *   warehouses   the running warehouses of the store's country (`warehousesOfStore`, name order), then any other warehouse
 *                a batch of the store names (a stopped one cannot hold units — the stop door refuses — but a name is
 *                never left as a bare id). `mayReceive` = this person reaches it (`warehouses.reachesWarehouse`, the very
 *                rule the receive door asks) and it is running.
 *   withCourier  units of this store's orders that have left and still hold their reservation — the placement's own
 *                figure (`warehouse-placement.unitsWithCourier`), so the two screens cannot disagree.
 */
async function storePlaces(user: SessionUser, companyId: string, storeId: string, productIds: string[]) {
  const [own, withCourier, named] = await Promise.all([
    warehousesOfStore(companyId, storeId),
    unitsWithCourier(db, { companyId, storeId, productIds }),
    db.productionBatch.groupBy({
      by: ['warehouseId'],
      where: { ...inStore(companyId, storeId), warehouseId: { not: null } },
    }),
  ]);
  const ownIds = new Set(own.map((w) => w.id));
  const others = named.map((n) => n.warehouseId).filter((id): id is string => !!id && !ownIds.has(id));
  const stopped = others.length
    ? await db.warehouse.findMany({ where: { companyId, id: { in: others } }, orderBy: { name: 'asc' }, select: { id: true, name: true } })
    : [];
  const reached = new Set((await warehousesReachedBy(user, companyId, own.map((w) => ({ ...w, companyId })))).map((w) => w.id));
  const warehouses = [
    ...own.map((w) => ({ id: w.id, name: w.name, mayReceive: reached.has(w.id) })),
    ...stopped.map((w) => ({ id: w.id, name: w.name, mayReceive: false })),
  ];
  const order = warehouses.map((w) => w.id);
  const [holds, unsourced, placement] = await Promise.all([
    // 13/12: with the courier's units too (`withShipped`) — a placed store's card says «بالمستودع · محجوز · مشحون · متاح», warehouse by warehouse.
    warehouseHolds(db, { companyId, storeId, warehouseIds: order, productIds, withShipped: true }),
    // The same line as `withCourier` above (the owner, 29/11: off the shelf from the printed waybill; 13/12: or on a batch the courier has).
    unsourcedHolds(db, { companyId, storeId, productIds, left: { AND: [offTheShelfOrHandedWhere()] } }),
    db.warehousePlacement.findUnique({ where: { storeId }, select: { oldStockWarehouseId: true } }),
  ]);
  return { warehouses, order, withCourier, holds, unsourced, oldStockPending: !placement?.oldStockWarehouseId };
}

/** The unit cost of this product's newest costed stock in this store, if any. */
async function previousUnitCost(companyId: string, storeId: string | null, productId: string) {
  const last = await db.productionBatch.findFirst({
    where: { ...inStore(companyId, storeId), productId, costPerUnit: { gt: 0 } },
    orderBy: { productionDate: 'desc' },
    select: { costPerUnit: true },
  });
  return last?.costPerUnit ?? null;
}

/** A recount that found units of something never costed. Carried out of the transaction. */
class UncostedSurplus extends Error {}

/** The «available» the counter saw is not the live one under the lock (F-21 · A-058): nothing is written. */
class CountBasisMoved extends Error {
  constructor(readonly shown: number, readonly now: number) {
    super('COUNT_BASIS_MOVED');
  }
}

/**
 * POST /api/inventory — the two things a person may do to stock by hand.
 *
 * There used to be one endpoint that took a signed quantity and a movement
 * type of your choosing. It was a third door into stock beside production
 * and receiving, and the loosest of the three: it added units at a cost of
 * zero and labelled them whatever the caller said. Units at zero cost drag
 * the weighted average down, so every order costed afterwards reported a
 * profit that was never made.
 *
 * Two named actions replace it:
 *
 *   receive  — goods bought ready, at what they cost. Only for a product
 *              that is actually bought; a made one goes through a production
 *              run, where its costs are broken down.
 *
 *   recount  — what is AVAILABLE disagrees with the system. You enter what
 *              you COUNTED, not a difference, and the correction is derived.
 *              Typing a delta means doing the subtraction in your head at
 *              the exact moment you are already unsure of the number.
 *
 *              THE COUNT IS OF THE AVAILABLE, NOT OF «ON THE SHELF» (the
 *              owner, 8/11: «الجرد بدي اياه للمتاح وليس على الرف»). The shelf
 *              figure is what the batches hold, and the batches still hold
 *              the units of an order that has left in a courier's bag but
 *              not been delivered — nobody can count those on the shelf.
 *              What a person standing at the shelf counts is the free stock:
 *              the available, shelf minus what open orders hold
 *              (`reservedElsewhere`). The correction moves the shelf by the
 *              difference, so the available afterwards is what was counted.
 */
export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('inventory.adjust');

    const body = await req.json().catch(() => null);
    const parsed = z
      .discriminatedUnion('action', [
        z.object({
          action: z.literal('receive'),
          productId: z.string().min(10).max(64),
          quantity: count(1_000_000, 1),
          /**
           * NOT `.default(0)`. An empty field is not a price of zero, and
           * treating it as one is how 89 batches on this database came to
           * report every unit sold out of them as pure profit. What a blank
           * means is decided by `resolveUnitCost`, with the product's own
           * history in hand.
           */
          unitCost: money(1_000_000).optional(),
          /** Only ever read when the cost really is zero — a sample, a gift. */
          zeroCostReason: z.string().max(200).optional().nullable(),
          note: z.string().max(200).optional().nullable(),
          /**
           * The warehouse the goods landed in (the warehouse plan, W2a). Read only when the store is placed in warehouses,
           * where it is required (`warehouse-intake.intakePlace`). `.catch` because the old schema stripped any such
           * field: a body the old door accepted is never refused for it.
           */
          warehouseId: z.string().max(64).optional().nullable().catch(undefined),
          /**
           * 20/12: how many of each colour came in (`receive-variants.ts`). Required for a product with active combinations,
           * refused for one without; their sum is `quantity`.
           */
          variants: variantLinesField.optional().nullable(),
        }),
        z.object({
          action: z.literal('recount'),
          productId: z.string().min(10).max(64),
          /** The AVAILABLE stock that was physically counted — what is free, not what open orders already hold. */
          countedQuantity: count(1_000_000),
          /** Why the count and the system disagree. Never optional. */
          reason: z.string().min(3).max(200),
          /**
           * F-21 (A-058): the «available» the counter SAW on her screen. Given, the count is compared with it under the product's stock
           * lock and refused (409 COUNT_BASIS_MOVED) when the available is not that any more. Absent: counted against the live figure, as before.
           */
          shownAvailable: z.number().int().min(-10_000_000).max(10_000_000).optional(),
          /**
           * The warehouse that was counted (the warehouse plan, W2b). Read only for a store placed in warehouses, where it
           * is required and the count is of what is PHYSICALLY there. `.catch`: a body the old door accepted is never refused for it.
           */
          warehouseId: z.string().max(64).optional().nullable().catch(undefined),
          /**
           * 20/12: how many of each colour were counted (`count-variants.ts`), zero included. Every colour of a product with
           * colours, refused for one without; their sum is `countedQuantity`.
           */
          variants: variantCountsField.optional().nullable(),
        }),
      ])
      .safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: zodMessage(parsed.error) },
        { status: 400 }
      );
    }
    const input = parsed.data;

    const product = await db.product.findFirst({
      // Found, or not found. A product of another store is not refused
      // here — it is simply not a product this caller can name.
      where: { id: input.productId, ...inStore(companyId, storeId) },
      select: { id: true, name: true, sourceType: true, variantOptions: true },
    });
    if (!product) {
      return NextResponse.json({ error: 'المنتج غير موجود في شركتك' }, { status: 404 });
    }

    if (input.action === 'receive') {
      // A made product priced as a purchase loses its cost breakdown, and
      // the production reports then describe a run that never happened.
      if (product.sourceType === 'MANUFACTURED') {
        return NextResponse.json(
          {
            error: `«${product.name}» منتج مصنّع — تُضاف كميته من تشغيلات الإنتاج ببنود كلفتها.`,
            code: 'WRONG_DOOR',
          },
          { status: 409 }
        );
      }

      // What this delivery cost, by the one rule all three doors now share.
      const priced = resolveUnitCost({
        given: input.unitCost,
        previous: await previousUnitCost(companyId, storeId, product.id),
        zeroCostReason: input.zeroCostReason,
      });
      if (!priced.ok) {
        return NextResponse.json({ error: priced.message, code: priced.code }, { status: 400 });
      }

      const note = input.note?.trim() || null;
      const result = await db.$transaction(async (tx) => {
        // Which colours came in, checked before anything is written; an empty list for a product without options.
        const variants = await receivedVariants(tx, { companyId, product, quantity: input.quantity, variants: input.variants });
        const reason = receiptReason(note, variants);
        const received = await receiveStock(tx, {
          companyId,
          storeId,
          productId: product.id,
          quantity: input.quantity,
          unitCost: priced.unitCost,
          note,
          ...(reason ? { ledgerReason: reason } : {}),
          createdById: user.id,
          warehouseId: input.warehouseId,
          mayUse: (w) => reachesWarehouse(user, companyId, w),
        });
        if (variants.length > 0) {
          await landReceivedVariants(tx, {
            companyId,
            storeId,
            userId: user.id,
            lines: variants,
            batch: { id: received.batch.id, warehouseId: received.batch.warehouseId ?? null },
            reason,
          });
        }
        return { ...received, variants };
        // Each colour is its own few statements: a product of many sizes needs more than the default 5s. Kept under the window's own 15s.
      }, { timeout: 12_000, maxWait: 2_000 });

      await logAudit({
        companyId,
        userId: user.id,
        action: 'STOCK_RECEIVED',
        entity: 'Product',
        entityId: product.id,
        // The cost that was actually written, and where it came from —
        // a carried-forward price and a typed one are not the same fact.
        newData: {
          quantity: input.quantity,
          unitCost: priced.unitCost,
          costSource: priced.source,
          batch: result.batch.batchNumber,
          ...(result.variants.length > 0 ? { variants: result.variants.map((v) => ({ variantId: v.variantId, label: v.label, quantity: v.quantity })) } : {}),
        },
      });

      return NextResponse.json({
        success: true,
        balanceAfter: result.balanceAfter,
        batchNumber: result.batch.batchNumber,
      });
    }

    // ── recount ──

    /*
     * A STORE PLACED IN WAREHOUSES IS COUNTED BY WAREHOUSE (the warehouse plan, W2b — the owner's decision 4, 20/11).
     *
     * 19/11 (W2a) refused it here by name (`PLACED_STORE_COUNT_WAITS`) until the owner said what a count counts. He has:
     * what is PHYSICALLY in the warehouse — the parcels that left with the courier are not on the keeper's shelf, the
     * confirmed orders still waiting there are. So the count names its warehouse (required, checked by the receiving
     * door's own rule — `intakePlace`, under the product's stock lock), and is compared with
     * `warehouse-count.expectedInWarehouse`. And his second rule: a difference is approved by ANOTHER person. This count
     * has one hand, so it writes no difference at all — a match is recorded, a difference is recorded and refused (409)
     * with what to do next. The store total is never written from here for a placed store. A store that is not placed
     * counts exactly as before, below.
     */
    if (await storeIsPlaced(storeId)) {
      const found = await db.$transaction(async (tx) => {
        const warehouseId = await intakePlace(tx, {
          companyId,
          storeId,
          productId: product.id,
          warehouseId: input.warehouseId,
          mayUse: (w) => reachesWarehouse(user, companyId, w),
        });
        // A placement is never undone, so a placed store stays placed; this only satisfies the type.
        if (!warehouseId) throw new Error('placed store without a warehouse');
        const facts = await expectedInWarehouse(tx, { companyId, storeId, productId: product.id, warehouseId });
        const name = (await tx.warehouse.findFirst({ where: { id: warehouseId, companyId }, select: { name: true } }))?.name ?? '';
        // 20/12: a product with colours is judged colour by colour too, by the very figure its count sheet would freeze.
        const colours = await countedVariants(tx, { companyId, product, counted: input.countedQuantity, variants: input.variants });
        const expected = colours.length === 0 ? null : await expectedPieces(tx, { companyId, storeId, productId: product.id, warehouseId, variantIds: colours.map((c) => c.variantId) });
        return { warehouseId, name, facts, colours: colours.map((c) => ({ ...c, expected: expected?.get(c.variantId) ?? 0 })) };
      });
      const verdict = quickCountVerdict(input.countedQuantity, found.facts);
      const matches = verdict.matches && found.colours.every((c) => c.counted === c.expected);
      // A colour count that differs goes to a blind sheet: what the book holds is on the sheet, for its approver, and not in this line.
      const blind = !matches && found.colours.length > 0;
      await logAudit({
        companyId,
        userId: user.id,
        action: 'STOCK_RECOUNTED',
        entity: 'Product',
        entityId: product.id,
        previousData: { warehouseId: found.warehouseId, warehouseName: found.name, ...(blind ? {} : found.facts) },
        newData: {
          counted: input.countedQuantity,
          basis: 'PHYSICAL',
          warehouseId: found.warehouseId,
          warehouseName: found.name,
          ...(blind ? { matches: false } : { difference: verdict.difference }),
          // Nothing is written by this count: a match needs nothing, a difference waits for a second person.
          written: false,
          reason: input.reason,
          ...(found.colours.length > 0 ? { variants: found.colours.map(({ variantId, label, counted }) => ({ variantId, label, counted })) } : {}),
        },
      });
      if (matches) {
        return NextResponse.json({ success: true, difference: 0, warehouseId: found.warehouseId, message: COUNT_MATCHES_AR(found.name) });
      }
      if (found.colours.length > 0) {
        return await secondHandAnswer({ user, companyId, storeId, productId: product.id, counted: input.countedQuantity, reason: input.reason.trim(), ...found });
      }
      const ar = differenceWaitsAr(found.name, input.countedQuantity, verdict.difference);
      return NextResponse.json(
        { error: ar, errorAr: ar, code: 'COUNT_DIFFERENCE_NEEDS_SECOND_HAND', difference: verdict.difference, warehouseId: found.warehouseId },
        { status: 409 }
      );
    }
    /*
     * THE FIGURES THE COUNT IS JUDGED BY ARE READ UNDER THE PRODUCT'S STOCK LOCK, IN THE TRANSACTION THAT WRITES (F-21 · A-058).
     * Read outside it, a confirmation or a delivery between the read and the write changed the difference — even its sign — and the
     * counter was told nothing. Now the lock is taken first, the shelf and what open orders hold are read, the figure she saw
     * (`shownAvailable`) is compared with the live one, and only then is anything written.
     */
    const outcome = await db.$transaction(async (tx) => {
      await lockProductsStock(tx, companyId, [product.id]);
      // The store's opening placement takes this very lock: one that committed since the question above makes this count one person's
      // write in a placed store — refused, and she counts again by warehouse.
      if (await storeIsPlaced(storeId, tx)) {
        throw new IntakePlaceRefused('WAREHOUSE_REQUIRED', 'هالمتجر توزّع على مخازن هلّق. حدّث الصفحة واختار المخزن اللي عدّيته.', 409);
      }
      const onHand = await onHandTotal(tx, companyId, product.id);
      // What open orders already hold: the very figure the balances screen prints as «محجوز», so the two cannot disagree.
      const reserved = await reservedElsewhere(tx, companyId, product.id, undefined, storeId);
      const available = onHand - reserved;
      if (input.shownAvailable !== undefined && input.shownAvailable !== available) throw new CountBasisMoved(input.shownAvailable, available);
      // 20/12: every colour was counted (an empty list for a product without colours) — asked before anything is written.
      const colours = await countedVariants(tx, { companyId, product, counted: input.countedQuantity, variants: input.variants });
      const correct = () => correctColours(tx, { companyId, storeId, userId: user.id, productId: product.id, lines: colours, reason: input.reason.trim() });

      /*
       * A SHELF THAT HOLDS LESS THAN WHAT IS PROMISED CANNOT BE COUNTED BY ITS AVAILABLE.
       *
       * With `reserved` above `onHand` the available is negative, and `counted − available` would add units to the shelf to
       * cover the promises — stock that nobody found, entering at a cost. That is a reservation without goods, a fact about the
       * open orders, not a count. It is refused by name; goods really received go through «استلام».
       */
      if (available < 0) return { kind: 'RESERVED_EXCEEDS_SHELF' as const, onHand, reserved };

      const difference = input.countedQuantity - available;
      if (difference === 0) return { kind: 'MATCHES' as const, onHand, reserved, available, moved: await correct() };

      if (difference > 0) {
        // Found more than the system knew. It enters at the cost of the
        // stock already there, not at zero: units at zero cost silently
        // lower the average and overstate the profit of everything sold
        // afterwards.
        //
        // AND WHEN THERE IS NO SUCH STOCK, this door stops rather than
        // falling back to zero, which is what `?? 0` used to do here. A
        // surplus of something we have never costed is not an adjustment,
        // it is a delivery nobody recorded — and it has a price.
        const existing = await tx.productionBatch.findFirst({
          where: { ...inStore(companyId, storeId), productId: product.id, quantityRemaining: { gt: 0 } },
          orderBy: { productionDate: 'desc' },
          select: { costPerUnit: true },
        });
        const carried = resolveUnitCost({ given: undefined, previous: existing?.costPerUnit ?? null });
        if (!carried.ok) {
          throw new UncostedSurplus(
            `«${product.name}» زاد ${difference} وحدةً ولا كلفةَ سابقةً تُبنى عليها. ` +
              'استلمها من باب «استلام بضاعة جاهزة» بكلفتها، ثمّ اجرد.'
          );
        }
        await receiveStock(tx, {
          companyId,
          storeId,
          productId: product.id,
          quantity: difference,
          unitCost: carried.unitCost,
          batchNumber: `ADJ-${Date.now().toString(36).toUpperCase()}`,
          note: input.reason.trim(),
          createdById: user.id,
        });
      } else {
        await drawDownStock(tx, {
          companyId,
          // The same shelf the surplus half writes to. Without it a stocktake
          // in one store took its shortfall out of another store's batches.
          storeId,
          productId: product.id,
          quantity: Math.abs(difference),
          allowNegative: false,
        });
      }

      const moved = await correct();
      const movement = await tx.inventoryMovement.create({
        data: {
          companyId,
          /*
           * THE SHELF THAT WAS COUNTED. Both halves of this transaction
           * already carry it — `receiveStock` for the surplus and
           * `drawDownStock` for the shortfall, the latter under a comment
           * saying why — and the ledger line that explains them did not, so
           * a stocktake moved this store's batches and then reported the
           * adjustment in no store at all.
           *
           * `requireContext()` throws `STORE_REQUIRED` rather than
           * returning a null store, and the product was looked up one query
           * earlier with this same `inStore(companyId, storeId)` — so «the
           * store the counter is standing in» and «the product's own store»
           * are one proven value, not two sources that could disagree.
           */
          storeId,
          productId: product.id,
          type: 'MANUAL_ADJUSTMENT',
          quantity: difference,
          balanceAfter: await onHandTotal(tx, companyId, product.id),
          reason: `جرد المتاح: عُدّ ${input.countedQuantity} والنظام ${available} (الرف ${onHand}، محجوز ${reserved}) — ${input.reason.trim()}` + (moved.length > 0 ? ` — الألوان: ${correctionsAr(moved)}` : ''),
          createdById: user.id,
        },
      });
      return { kind: 'WRITTEN' as const, difference, onHand, reserved, available, moved, balanceAfter: movement.balanceAfter };
      // Each colour is its own few statements (the receipt's own ceiling, above).
    }, { timeout: 12_000, maxWait: 2_000 });

    if (outcome.kind === 'RESERVED_EXCEEDS_SHELF') {
      return NextResponse.json(
        {
          error:
            `«${product.name}»: المحجوز لطلبات مفتوحة (${outcome.reserved}) أكبر مما على الرف (${outcome.onHand}). ` +
            'صحّح الطلبات المحجوزة أوّلاً، ثمّ اجرد المتاح.',
          code: 'RESERVED_EXCEEDS_SHELF',
        },
        { status: 409 }
      );
    }
    const { moved } = outcome;
    const coloursMoved = moved.length > 0 ? { variants: moved.map((m) => ({ variantId: m.variantId, label: m.label, available: m.available, counted: m.counted })) } : {};
    if (outcome.kind === 'MATCHES' && moved.length > 0) {
      // The total is right and the colours under it were not: the product's batches and its ledger have nothing to say, the audit does.
      await logAudit({
        companyId,
        userId: user.id,
        action: 'STOCK_RECOUNTED',
        entity: 'Product',
        entityId: product.id,
        previousData: { onHand: outcome.onHand, reserved: outcome.reserved, available: outcome.available },
        newData: { counted: input.countedQuantity, basis: 'AVAILABLE', difference: 0, reason: input.reason, ...coloursMoved },
      });
      return NextResponse.json({
        success: true,
        difference: 0,
        balanceAfter: outcome.onHand,
        message: `المجموع مطابق، وتصحّح توزيع الألوان: ${correctionsAr(moved)}.`,
      });
    }
    if (outcome.kind === 'MATCHES') {
      return NextResponse.json({
        success: true,
        difference: 0,
        balanceAfter: outcome.onHand,
        message: 'الجرد مطابق — لم يُسجَّل أي تعديل.',
      });
    }
    const { difference, onHand, reserved, available, balanceAfter } = outcome;

    await logAudit({
      companyId,
      userId: user.id,
      action: 'STOCK_RECOUNTED',
      entity: 'Product',
      entityId: product.id,
      previousData: { onHand, reserved, available },
      newData: { counted: input.countedQuantity, basis: 'AVAILABLE', difference, reason: input.reason, ...coloursMoved },
    });

    return NextResponse.json({
      success: true,
      difference,
      balanceAfter,
      ...(moved.length > 0 ? { message: `${difference > 0 ? `سُجّلت زيادة ${difference}` : `سُجّل نقص ${Math.abs(difference)}`} — ${correctionsAr(moved)}.` } : {}),
    });
  } catch (error) {
    if (error instanceof CountBasisMoved) {
      const ar = `تغيّر المتاح من ${error.shown} إلى ${error.now} منذ فتحت الشاشة — حدّث الصفحة وأعد العدّ.`;
      return NextResponse.json({ error: ar, errorAr: ar, code: 'COUNT_BASIS_MOVED', shownAvailable: error.shown, available: error.now }, { status: 409 });
    }
    if (error instanceof IntakePlaceRefused) return NextResponse.json(intakeRefusalBody(error), { status: error.status });
    if (error instanceof StockCountRefused) return countRefusalOf(error)!;
    if (error instanceof ReceiveVariantsRefused) return NextResponse.json(receiveVariantsRefusalBody(error), { status: error.status });
    /*
     * A RECOUNT'S SURPLUS OF SOMETHING NEVER COSTED IS REFUSED IN WORDS, NOT AS A 500. The recount throws it inside its
     * transaction (nothing written), and this — the door that runs the recount — is where it is answered. It used to be
     * caught only in GET's handler, which never throws it, so the person counting got «حدث خطأ داخلي» instead of the
     * sentence telling them to receive the goods with their cost first.
     */
    if (error instanceof UncostedSurplus) {
      return NextResponse.json({ error: error.message, errorAr: error.message, code: 'UNIT_COST_REQUIRED' }, { status: 400 });
    }
    return apiErrorResponse(error);
  }
}

/**
 * 20/12 («بموافقة شخص تاني»): THE DIFFERENCE OF A PRODUCT WITH COLOURS, in a store placed in warehouses. The counter's figures go on a
 * count sheet, submitted, and a second person decides (`count-variants.sendToSecondHand`). The sheet is blind, so she is told that
 * there IS a difference and never how much. Opening a sheet stops the warehouse's hand movements, so it asks the sheet's own key.
 */
async function secondHandAnswer(p: {
  user: SessionUser;
  companyId: string;
  storeId: string;
  productId: string;
  counted: number;
  reason: string;
  warehouseId: string;
  name: string;
  colours: readonly CountedVariant[];
}): Promise<NextResponse> {
  const { user, companyId, storeId, productId, warehouseId } = p;
  if (!can(user, 'inventory.count')) {
    const ar = DIFFERENCE_NEEDS_COUNT_KEY_AR(p.name);
    return NextResponse.json({ error: ar, errorAr: ar, code: 'COUNT_DIFFERENCE_NEEDS_SECOND_HAND', warehouseId }, { status: 409 });
  }
  try {
    const sheet = await sendToSecondHand(db, {
      companyId,
      storeId,
      userId: user.id,
      warehouseId,
      productId,
      counted: p.counted,
      lines: p.colours,
      reason: p.reason,
      mayUse: (w) => reachesWarehouse(user, companyId, w),
    });
    const audit = { companyId, userId: user.id, entity: 'StockCount', entityId: sheet.countId };
    await logAudit({ ...audit, action: 'STOCK_COUNT_OPENED', newData: { warehouseId, scope: 'CHOSEN', lines: 1, by: user.name, from: 'RECOUNT' } });
    if (sheet.submitted) await logAudit({ ...audit, action: 'STOCK_COUNT_SUBMITTED', newData: { status: 'SUBMITTED', warehouseId, lines: 1, by: user.name } });
    return NextResponse.json({ success: true, waits: true, countId: sheet.countId, warehouseId, message: waitsForSecondHandAr(p.name, sheet.submitted) });
  } catch (e) {
    // Another sheet of this warehouse opened in between: its own sentence, and nothing of this press is left.
    const refused = countRefusalOf(e);
    if (refused) return refused;
    throw e;
  }
}
