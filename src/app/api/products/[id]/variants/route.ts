import { NextResponse } from 'next/server';
import { announceProduct } from '@/lib/erp/announce';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { authorize } from '@/lib/authorization';
import { inStore } from '@/lib/store-filter';
import { zodMessage } from '@/lib/zod-message';
import { logAudit } from '@/lib/audit';
import { apiErrorResponse } from '@/lib/api-error';
import {
  MAX_COMBINATIONS,
  MAX_OPTIONS,
  MAX_VALUES,
  VARIANT_SELECT,
  freeOfVariants,
  labelFor,
  offShelfOfVariants,
  parseVariantOptions,
  valuesOf,
} from '@/lib/product-variants';
import { ShelfBasisMissing, ShelfCountMoved, ShelfNoWarehouse, shelfCountOf, type ShelfCount } from '@/lib/variant-shelf';
import {
  VariantCountRefused,
  countPlace,
  countPlacedVariants,
  countReason,
  lockVariants,
  countRefusalBody,
  placesOfVariants,
  variantsArePlaced,
} from '@/lib/variant-stock';
import { reachesWarehouse } from '@/lib/warehouses';
import { placedWarehouseChoices } from '@/lib/placed-warehouse-choices';

/**
 * /api/products/[id]/variants — A PRODUCT'S OPTIONS AND COMBINATIONS (the owner, 2026-11-18).
 *
 *   GET  → { options, combinations: [{ id, values, label, sku, priceDelta, onHand, held, free, status }] }
 *   PUT  { options, combinations: [{ values, sku?, priceDelta, onHand, active }] } → the same, saved.
 *
 * WHO — reading is `products.view`; saving is `products.edit`, and a change of any combination's price delta also needs
 * `products.change_price`, as a change of the base price does on the product's own PATCH.
 *
 * WHAT — the options are written to `Product.variantOptions`; each combination is matched to its row by its values (so
 * an id stays the same while the seller edits a count or a delta, and old orders keep pointing at it). A combination
 * that is no longer in the list is ARCHIVED, never deleted: an order may name it. Saving no options at all turns the
 * product back into one without variants (every combination archived) — sold exactly as before.
 *
 * `onHand` is the counted number on the shelf for that combination; `held` is what confirmed orders hold of it, and
 * `free` what is left to promise. The product's batches are not touched here: they stay the ledger of the product.
 *
 * 13/12 (the stock buckets, PR-4) — A PUT's `onHand` IS THE SHELF, and the door writes the book. The stored count goes down only
 * when a delivery takes the piece, so what is with the courier (or packed under an order's name) is still in it; a person who
 * counts the shelf and types what she found used to write those pieces out of the books. Now `stored = typed + the pieces off the
 * shelf` (`variant-shelf.shelfCountOf`; `product-variants.offShelfOfVariants`, the very figure the count sheet subtracts), per
 * warehouse for a placed store. `onHandWas` is the number the box held when she loaded it — `GET …/variants/stock` says it
 * (`onShelf`): a box she did not touch writes nothing, one she changed is written only if the shelf is still what she saw, and a
 * combination with pieces off the shelf and NO `onHandWas` is refused (`VARIANT_COUNT_BASIS_MISSING`) — an old page would
 * otherwise write the old book as the shelf. `GET` itself is unchanged: its `onHand` is the book, as it always was.
 * A PLACED store adds one refusal: a changed count of a combination with pieces off the shelf on orders that name NO warehouse is refused
 * (`VARIANT_OFF_SHELF_NO_WAREHOUSE`, 409) — those pieces cannot be added back to ONE warehouse's count, so writing it would drop them from the
 * books (the count sheet shows them to its approver as «بلا مخزن»). The reads under the lock are READ COMMITTED (the variant rows are locked,
 * the orders are not): a press of «سُلّمت للشركة» or a return receipt that commits between the read and the commit moves the shelf by that
 * parcel and the 409 above cannot see it — the window is milliseconds, the count sheet has the same one, and the next count fixes the figure.
 *
 * 19/11 (W8a) — A STORE PLACED IN WAREHOUSES. A combination's count lives per warehouse (`variant-stock.ts`), so:
 *   GET  adds `placed: true` and, per combination, `places: [{ warehouseId (null = «بلا مكان»), onHand }]`.
 *   PUT  `{ …, warehouseId, reason }` is a COUNT of that warehouse: each combination's `onHand` is what the warehouse
 *        holds of it, checked by the receiving door's rule (the store's country, running, reached by the person); a
 *        changed count needs a reason, and every change is a ledger line. Without `warehouseId` the PUT may still save
 *        options, labels, prices and status, but every `onHand` it sends must be the combination's present total (a new
 *        one: 0) — a changed number without a warehouse is refused (`WAREHOUSE_REQUIRED`), never written over the places.
 * 22/11 (F1): the placed GET also says which warehouses this person may count in — `warehouses: [{ id, name }]` and
 * `defaultWarehouseId` (`placed-warehouse-choices.ts`, the list the count's own check accepts) — so the screen offers them.
 * A store that is NOT placed answers and writes exactly as before: the fields above are neither read nor returned.
 */

const valueSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(40),
  swatch: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
});
const optionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  values: z.array(valueSchema).min(1).max(MAX_VALUES),
});
const comboSchema = z.object({
  values: z.array(z.string().trim().min(1).max(40)).min(1).max(MAX_OPTIONS),
  sku: z.string().trim().max(80).nullable().optional(),
  priceDelta: z.number().finite().min(-1_000_000).max(1_000_000),
  // A number she CHANGED may not be negative (checked below); an untouched box sends back what it was loaded with, and the shelf can read negative
  // when the book holds fewer pieces than the orders have taken off it (13/12) — a count is what fixes that.
  onHand: z.number().int().min(-10_000_000).max(10_000_000),
  // F-21 (A-056): the count the screen LOADED for this row — since 13/12 the SHELF's figure (`onShelf` of `GET …/variants/stock`). With it, an untouched count is not written at all, and a changed one is refused when the shelf moved since.
  onHandWas: z.number().int().min(-10_000_000).max(10_000_000).optional(),
  active: z.boolean().optional().default(true),
});
const body = z.object({
  options: z.array(optionSchema).max(MAX_OPTIONS),
  combinations: z.array(comboSchema).max(MAX_COMBINATIONS),
});

async function productOf(id: string) {
  const { user, companyId, storeId } = await requireContext();
  const product = await db.product.findFirst({
    where: { id, ...inStore(companyId, storeId) },
    select: { id: true, companyId: true, storeId: true, categoryId: true, name: true, basePrice: true, variantOptions: true },
  });
  if (!product || product.companyId !== companyId) return { user, companyId, product: null };
  return { user, companyId, product };
}

async function view(
  companyId: string,
  product: { id: string; storeId: string | null; variantOptions: string | null },
  user: Awaited<ReturnType<typeof requireContext>>['user']
) {
  const options = parseVariantOptions(product.variantOptions);
  const rows = await db.productVariant.findMany({
    where: { companyId, productId: product.id },
    orderBy: [{ status: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    select: VARIANT_SELECT,
  });
  const free = await freeOfVariants(db, { companyId, productId: product.id, rows, storeId: product.storeId });
  const out = {
    options,
    combinations: rows.map((r) => ({
      id: r.id,
      values: valuesOf(r),
      label: r.label,
      sku: r.sku,
      priceDelta: r.priceDelta,
      onHand: r.onHand,
      held: r.onHand - (free.get(r.id) ?? r.onHand),
      free: free.get(r.id) ?? r.onHand,
      status: r.status,
    })),
  };
  // 19/11 (W8a): a placed store's combinations say where their pieces are. Any other store: the answer above, unchanged.
  if (!(await variantsArePlaced(db, product.storeId))) return out;
  const places = await placesOfVariants(db, rows);
  // 22/11 (F1): and which warehouses this person may count in — the list the PUT accepts (`placed-warehouse-choices.ts`).
  const choices = await placedWarehouseChoices(user, companyId, product.storeId);
  return {
    ...out,
    placed: true,
    warehouses: choices?.warehouses ?? [],
    defaultWarehouseId: choices?.defaultWarehouseId ?? null,
    combinations: out.combinations.map((c) => ({ ...c, places: places.get(c.id) ?? [] })),
  };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { user, companyId, product } = await productOf(id);
    if (!product) return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 404 });
    if (!authorize(user, 'products.view', product).allowed) {
      return NextResponse.json({ error: 'عرض المنتجات ليس من صلاحيّاتك.' }, { status: 403 });
    }
    return NextResponse.json(await view(companyId, product, user));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { user, companyId, product } = await productOf(id);
    if (!product) return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 404 });
    if (!authorize(user, 'products.edit', product).allowed) {
      return NextResponse.json({ error: 'تعديل المنتج ليس من صلاحيّاتك.' }, { status: 403 });
    }

    const raw: unknown = await req.json().catch(() => null);
    const parsed = body.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const { options, combinations } = parsed.data;
    // Ids unique, every combination one known value per option, no combination twice.
    const optionIds = new Set(options.map((o) => o.id));
    if (optionIds.size !== options.length) return NextResponse.json({ error: 'اسم خيار مكرر.' }, { status: 400 });
    for (const o of options) {
      if (new Set(o.values.map((v) => v.id)).size !== o.values.length) {
        return NextResponse.json({ error: `قيمة مكررة في «${o.name}».` }, { status: 400 });
      }
    }
    const keys = new Set<string>();
    for (const c of combinations) {
      if (c.values.length !== options.length || c.values.some((v, i) => !options[i].values.some((x) => x.id === v))) {
        return NextResponse.json({ error: 'تركيبة لا تطابق الخيارات. أعد تحميل الصفحة.' }, { status: 400 });
      }
      const key = JSON.stringify(c.values);
      if (keys.has(key)) return NextResponse.json({ error: 'تركيبة مكررة.' }, { status: 400 });
      keys.add(key);
    }
    if (options.length > 0 && combinations.filter((c) => c.active).length === 0) {
      return NextResponse.json({ error: 'فعّل تركيبة واحدة على الأقل، أو احذف الخيارات.' }, { status: 400 });
    }

    const existing = await db.productVariant.findMany({ where: { companyId, productId: id }, select: VARIANT_SELECT });
    const byKey = new Map(existing.map((r) => [JSON.stringify(valuesOf(r)), r]));
    // A count she typed is never negative; the only negative a box may carry is the one it was loaded with, of a combination that exists, and she left alone.
    if (combinations.some((c) => c.onHand < 0 && !(c.onHand === c.onHandWas && byKey.has(JSON.stringify(c.values))))) {
      return NextResponse.json({ error: 'العدد ما بيكون بالسالب.' }, { status: 400 });
    }

    // A price delta that changes is a price change: the same key the base price asks for.
    const deltaChanged = combinations.some((c) => (byKey.get(JSON.stringify(c.values))?.priceDelta ?? 0) !== c.priceDelta);
    if (deltaChanged && !authorize(user, 'products.change_price', product).allowed) {
      return NextResponse.json({ error: 'تغيير فرق السعر ليس من صلاحيّاتك. اطلبها من مدير النظام.', code: 'PRICE_CHANGE_FORBIDDEN' }, { status: 403 });
    }

    const cleanOptions = options.map((o) => ({
      id: o.id,
      name: o.name,
      values: o.values.map((v) => ({ id: v.id, label: v.label, swatch: v.swatch ?? null })),
    }));

    // 19/11 (W8a): a store placed in warehouses saves through its own path — the counts are a warehouse's, with a reason.
    if (await variantsArePlaced(db, product.storeId)) {
      const extra = (raw && typeof raw === 'object' ? raw : {}) as { warehouseId?: unknown; reason?: unknown };
      const counted = await savePlaced({ user, companyId, product, cleanOptions, combinations, existing, byKey, warehouseId: extra.warehouseId, reason: extra.reason });
      if (counted instanceof NextResponse) return counted;
      await logAudit({
        companyId,
        userId: user.id,
        action: 'PRODUCT_VARIANTS_SET',
        entity: 'Product',
        entityId: id,
        previousData: { options: parseVariantOptions(product.variantOptions).map((o) => o.name), combinations: existing.filter((r) => r.status === 'ACTIVE').length },
        newData: {
          options: cleanOptions.map((o) => o.name),
          combinations: combinations.filter((c) => c.active).length,
          ...(counted.warehouseId ? { count: { warehouseId: counted.warehouseId, reason: counted.reason, changed: counted.changed } } : {}),
        },
      });
      const freshPlaced = await db.product.findFirst({ where: { id }, select: { id: true, storeId: true, variantOptions: true } });
      await announceProduct(companyId, id);
      return NextResponse.json(await view(companyId, freshPlaced ?? product, user));
    }

    await db.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: { variantOptions: cleanOptions.length > 0 ? JSON.stringify(cleanOptions) : null },
      });
      // A COUNT IS WRITTEN ONLY WHEN THE PERSON ON THE SCREEN CHANGED IT (F-21 · A-056). The rows are locked in id order (the order a delivery
      // keeps) and read again: a count the screen did not touch is not in the write at all; one it changed is written only if the shelf still
      // holds what the screen loaded — otherwise nothing is saved and she is told which size moved.
      // 13/12: what she types is the SHELF — the stored count is that plus the pieces off the shelf, read under the same lock (`shelfCountOf`).
      const sent = (cleanOptions.length > 0 ? combinations : []).filter((c) => byKey.has(JSON.stringify(c.values)));
      const nowOnHand = new Map<string, number>();
      let offShelf = new Map<string, number>();
      // Every existing row of the product is locked (one statement, id order — a delivery's own order), so no write below meets a delivery half-way.
      if (existing.length > 0) await lockVariants(tx, existing.map((r) => r.id));
      if (sent.length > 0) {
        const ids = sent.map((c) => byKey.get(JSON.stringify(c.values))!.id);
        for (const r of await tx.productVariant.findMany({ where: { id: { in: ids } }, select: { id: true, onHand: true } })) nowOnHand.set(r.id, r.onHand);
        offShelf = await offShelfOfVariants(tx, { companyId, productId: id, variantIds: ids, storeId: product.storeId });
      }
      const kept = new Set<string>();
      for (const [i, c] of (cleanOptions.length > 0 ? combinations : []).entries()) {
        const key = JSON.stringify(c.values);
        const { onHand, ...rest } = {
          label: labelFor(cleanOptions, c.values),
          sku: c.sku?.trim() || null,
          priceDelta: c.priceDelta,
          onHand: c.onHand,
          status: c.active ? 'ACTIVE' : 'ARCHIVED',
          sortOrder: i,
        };
        const row = byKey.get(key);
        let data: typeof rest & { onHand?: number } = { ...rest, onHand };
        if (row) {
          // `rest` alone (no `onHand`): she did not touch this count — whatever the book holds now stays.
          const decided = decideShelfCount(rest.label, { typed: onHand, was: c.onHandWas, stored: nowOnHand.get(row.id) ?? row.onHand, offShelf: offShelf.get(row.id) ?? 0 });
          data = decided.write ? { ...rest, onHand: decided.onHand } : rest;
        }
        if (row) {
          kept.add(row.id);
          await tx.productVariant.update({ where: { id: row.id }, data });
        } else {
          await tx.productVariant.create({ data: { companyId, productId: id, optionValues: key, ...data } });
        }
      }
      const gone = existing.filter((r) => !kept.has(r.id) && r.status !== 'ARCHIVED').map((r) => r.id);
      if (gone.length > 0) await tx.productVariant.updateMany({ where: { id: { in: gone } }, data: { status: 'ARCHIVED' } });
    });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'PRODUCT_VARIANTS_SET',
      entity: 'Product',
      entityId: id,
      previousData: { options: parseVariantOptions(product.variantOptions).map((o) => o.name), combinations: existing.filter((r) => r.status === 'ACTIVE').length },
      newData: { options: cleanOptions.map((o) => o.name), combinations: combinations.filter((c) => c.active).length },
    });

    const fresh = await db.product.findFirst({ where: { id }, select: { id: true, storeId: true, variantOptions: true } });
    await announceProduct(companyId, id);
    return NextResponse.json(await view(companyId, fresh ?? product, user));
  } catch (error) {
    if (error instanceof VariantCountRefused) return NextResponse.json(countRefusalBody(error), { status: error.status });
    if (error instanceof VariantCountMoved) return NextResponse.json({ error: error.message, errorAr: error.message, code: 'VARIANT_COUNT_MOVED' }, { status: 409 });
    if (error instanceof VariantBasisMissing) return NextResponse.json({ error: error.message, errorAr: error.message, code: 'VARIANT_COUNT_BASIS_MISSING' }, { status: 409 });
    if (error instanceof VariantNoWarehouse) return NextResponse.json({ error: error.message, errorAr: error.message, code: 'VARIANT_OFF_SHELF_NO_WAREHOUSE' }, { status: 409 });
    return apiErrorResponse(error);
  }
}

/** A size's count changed on the shelf after the screen loaded it, and she typed a new number over it (F-21 · A-056): nothing of the save is written. */
class VariantCountMoved extends Error {
  constructor(label: string, was: number, now: number) {
    super(`تغيّر عدد «${label}» من ${was} إلى ${now} منذ فتحت الشاشة — أعد تحميل الصفحة ثم أعد الحفظ.`);
    this.name = 'VariantCountMoved';
  }
}

/** A count came with no basis for a combination that has pieces off the shelf (13/12): an old page, or a caller that sent no `onHandWas`. Nothing is written. */
class VariantBasisMissing extends Error {
  constructor(label: string) {
    super(`عدد «${label}» ما بيتكتب من هالصفحة: في قطع منه مع الشحن والصفحة اللي عندك قديمة. أعد تحميل الصفحة ثم أعد الحفظ.`);
    this.name = 'VariantBasisMissing';
  }
}

/**
 * A placed store's count of a combination that has pieces off the shelf on orders naming NO warehouse (13/12): they are in no warehouse's figure, so a count
 * of one warehouse cannot add them back and would write them out of the books. Nothing is written; the count sheet (a second person approves it, and it
 * shows these pieces as «بلا مخزن») is where such a combination is counted.
 */
class VariantNoWarehouse extends Error {
  constructor(label: string, pieces: number) {
    super(`ما بنقدر نحفظ عدّ «${label}» من هالبطاقة: فيه ${pieces} قطعة طالعة عن الرف بطلبات ما إلها مخزن، وما بنعرف من أي مخزن طلعت — لو انحفظ العدّ بينمحوا من الدفاتر. عدّو من «ورقة الجرد» (بتنبّه «بلا مخزن» والمعتمِد إيد تانية).`);
    this.name = 'VariantNoWarehouse';
  }
}

/** `shelfCountOf` with the door's own words for its three refusals. */
function decideShelfCount(label: string, p: Parameters<typeof shelfCountOf>[0]): ShelfCount {
  try {
    return shelfCountOf(p);
  } catch (e) {
    if (e instanceof ShelfCountMoved) throw new VariantCountMoved(label, e.was, e.now);
    if (e instanceof ShelfBasisMissing) throw new VariantBasisMissing(label);
    if (e instanceof ShelfNoWarehouse) throw new VariantNoWarehouse(label, e.pieces);
    throw e;
  }
}

type Combination = z.infer<typeof comboSchema>;
type ExistingRow = { id: string; onHand: number; status: string };

/**
 * THE PLACED STORE'S SAVE (W8a). The options, labels, deltas and status are written as the store-level path writes them
 * — but never `onHand`: that is `variant-stock.ts`'s alone. With a warehouse, each combination's `onHand` is that
 * warehouse's count and goes through `countPlacedVariants`; without one, a number that differs from the present total is
 * refused. Everything in ONE transaction, after the warehouse is checked under the product's stock lock.
 */
async function savePlaced(p: {
  user: Awaited<ReturnType<typeof requireContext>>['user'];
  companyId: string;
  product: { id: string; storeId: string | null };
  cleanOptions: { id: string; name: string; values: { id: string; label: string; swatch: string | null }[] }[];
  combinations: Combination[];
  existing: ExistingRow[];
  byKey: Map<string, ExistingRow>;
  warehouseId: unknown;
  reason: unknown;
}): Promise<NextResponse | { warehouseId: string | null; reason: string | null; changed: number }> {
  const named = typeof p.warehouseId === 'string' && p.warehouseId.trim().length > 0;
  const listed = p.cleanOptions.length > 0 ? p.combinations : [];
  if (!named && listed.some((c) => c.onHand !== (p.byKey.get(JSON.stringify(c.values))?.onHand ?? 0))) {
    const e = new VariantCountRefused('WAREHOUSE_REQUIRED');
    return NextResponse.json(countRefusalBody(e), { status: e.status });
  }
  const reason = countReason(p.reason);

  return db.$transaction(async (tx) => {
    // The warehouse first, under the product's stock lock (the split's order: that lock, then rows).
    const warehouseId = named
      ? await countPlace(tx, {
          companyId: p.companyId,
          storeId: p.product.storeId,
          productId: p.product.id,
          warehouseId: p.warehouseId,
          mayUse: (w) => reachesWarehouse(p.user, p.companyId, w),
        })
      : null;
    /*
     * 22/11 (F1, RV2597): EVERY COMBINATION ROW THIS SAVE WRITES, LOCKED FIRST — in ONE sorted statement (`lockVariants`),
     * after the product's stock lock (taken by `countPlace` when a warehouse is named) and before any read or write of a row. The loop below updates the rows in the
     * SCREEN's order; without this a delivery or a transfer (which lock the same rows sorted by id) and this save could
     * each hold one row the other waits for. The rows the loop creates are this transaction's own: nobody waits on them.
     */
    await lockVariants(tx, p.existing.map((r) => r.id));
    /*
     * 13/12: WHAT SHE TYPED IS THE WAREHOUSE'S SHELF. For each existing combination: what the warehouse holds of it now, the pieces
     * of the orders that left THAT warehouse that are still off its shelf now (`offShelfOfVariants` — the count sheet's own figure),
     * and the decision (`shelfCountOf`): untouched = no write; changed = typed + off the shelf, if the shelf is what she saw.
     * A count that changes nothing needs no reason; one that changes a number does — asked before anything is written.
     */
    const decided = new Map<string, ShelfCount>();
    if (warehouseId) {
      const places = await placesOfVariants(tx, p.existing);
      const inHere = (id: string) => places.get(id)?.find((x) => x.warehouseId === warehouseId)?.onHand ?? 0;
      const saved = listed.flatMap((c) => {
        const row = p.byKey.get(JSON.stringify(c.values));
        return row ? [{ c, row }] : [];
      });
      const off = await offShelfOfVariants(tx, {
        companyId: p.companyId,
        productId: p.product.id,
        variantIds: saved.map((n) => n.row.id),
        storeId: p.product.storeId,
        sourceWarehouseId: warehouseId,
      });
      // The pieces off the shelf on orders that name no warehouse: in no warehouse's figure, so a changed count of their combination is refused (`ShelfNoWarehouse`).
      const offNone = await offShelfOfVariants(tx, {
        companyId: p.companyId,
        productId: p.product.id,
        variantIds: saved.map((n) => n.row.id),
        storeId: p.product.storeId,
        sourceWarehouseId: null,
      });
      for (const { c, row } of saved) {
        decided.set(
          row.id,
          decideShelfCount(labelFor(p.cleanOptions, c.values), { typed: c.onHand, was: c.onHandWas, stored: inHere(row.id), offShelf: off.get(row.id) ?? 0, noWarehouse: offNone.get(row.id) ?? 0 })
        );
      }
      const changes =
        listed.some((c) => !p.byKey.has(JSON.stringify(c.values)) && c.onHand !== 0) ||
        saved.some(({ row }) => {
          const d = decided.get(row.id)!;
          return d.write && d.onHand !== inHere(row.id);
        });
      if (changes && !reason) throw new VariantCountRefused('REASON_REQUIRED');
    }
    await tx.product.update({
      where: { id: p.product.id },
      data: { variantOptions: p.cleanOptions.length > 0 ? JSON.stringify(p.cleanOptions) : null },
    });
    const kept = new Set<string>();
    const counts = new Map<string, number>();
    for (const [i, c] of listed.entries()) {
      const key = JSON.stringify(c.values);
      const data = {
        label: labelFor(p.cleanOptions, c.values),
        sku: c.sku?.trim() || null,
        priceDelta: c.priceDelta,
        status: c.active ? 'ACTIVE' : 'ARCHIVED',
        sortOrder: i,
      };
      const row = p.byKey.get(key);
      if (row) {
        kept.add(row.id);
        await tx.productVariant.update({ where: { id: row.id }, data });
        // An untouched box (`write: false`) is not in the count at all; a changed one is the shelf she typed plus what is off it.
        const d = decided.get(row.id);
        if (d?.write) counts.set(row.id, d.onHand);
      } else {
        const made = await tx.productVariant.create({ data: { companyId: p.companyId, productId: p.product.id, optionValues: key, ...data }, select: { id: true } });
        counts.set(made.id, c.onHand);
      }
    }
    const gone = p.existing.filter((r) => !kept.has(r.id) && r.status !== 'ARCHIVED').map((r) => r.id);
    if (gone.length > 0) await tx.productVariant.updateMany({ where: { id: { in: gone } }, data: { status: 'ARCHIVED' } });

    if (!warehouseId) return { warehouseId: null, reason: null, changed: 0 };
    // No reason = the check above found nothing to change: nothing is counted (a delivery since then is not undone).
    if (!reason) return { warehouseId, reason: null, changed: 0 };
    const changed = await countPlacedVariants(
      tx,
      { companyId: p.companyId, storeId: p.product.storeId, userId: p.user.id },
      { warehouseId, reason, counts }
    );
    return { warehouseId, reason, changed };
  });
}
