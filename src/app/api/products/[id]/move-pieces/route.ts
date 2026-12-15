import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { maySeeCost } from '@/lib/cost-visibility';
import { withAppIdempotency } from '@/lib/app-idempotency';
import { reachesWarehouse, warehousesOfStore, warehousesReachedBy } from '@/lib/warehouses';
import { storeIsPlaced } from '@/lib/warehouse-intake';
import { parseVariantOptions } from '@/lib/product-variants';
import { matchSuccessor } from '@/lib/piece-correction/successor';
import {
  MOVE_MAX_LINES,
  MOVE_MAX_UNITS_PER_LINE,
  MOVE_REASON_MAX,
  MOVE_REASON_MIN,
  movable,
  readMovePreview,
  refusalOf,
  runMove,
  type MoveResult,
} from '@/lib/piece-correction/product-move';
import type { SessionUser } from '@/types/auth';

/**
 * /api/products/[id]/move-pieces — THE OWNER MOVES FREE PIECES FROM THIS PRODUCT TO ANOTHER, BY HAND, WITH THEIR REAL COLOURS (13/12).
 *
 *   GET  ?to=<productId>&warehouse=<id> → what can move: the store's other products, the warehouses the person reaches (a placed
 *        store), and — once `to` (and, for a placed store, `warehouse`) is named — each colour's FREE pieces and the target's
 *        counterpart by option id and value id. Nothing is written, and no cost is told.
 *   POST { toProductId, warehouseId?, reason, orderNumber?, lines: [{ fromVariantId?, toVariantId?, quantity }], dryRun? }
 *        → the move. `dryRun: true` carries the WHOLE move out and rolls it back (the cost, the rounding and every refusal, from the
 *        very code that writes — never a second calculation); it writes nothing and needs no key. A real move needs an
 *        `Idempotency-Key` header: the same key and body answer the first answer back, a different body under the key is refused.
 *
 * WHO: BOTH `inventory.adjust` (it writes stock) AND `products.piece_correction` (the owner's key for correcting real colours) —
 * checked BEFORE anything is claimed or read, so a person with only one of them is told no and burns no key. Every rule about what
 * may move, the cost and the ledger lives in `lib/piece-correction/product-move.ts`; this door adds the session (the store is the
 * caller's, a warehouse is one she reaches), the key and the audit row.
 *
 * COST: the figures of what the pieces cost travel only to a caller who may see cost (`maySeeCost`) and are ABSENT for the rest —
 * a zero is the claim «this cost nothing». The audit row carries order numbers, product and combination ids and units — no money.
 */

const FORBIDDEN_AR = 'نقل القطع بين منتجين مش من صلاحيّاتك — بدك «تعديل المخزون» و«تصحيح الألوان بالقطعة» مع بعض.';
const KEY_REQUIRED_AR = 'ما انبعت مفتاح تكرار للنقلة — حدّث الصفحة وجرّب كمان مرة.';
const INVALID_AR = 'بيانات النقلة ناقصة أو غلط: المنتج الهدف، السبب، وكمّية وحدة على الأقل.';
const NOT_REACHED_AR = 'هالمخزن مش من المخازن اللي إلك وصول عليها.';

const refuse = (status: number, code: string, ar: string) => NextResponse.json({ error: ar, errorAr: ar, code }, { status });

const id64 = z.string().trim().min(1).max(64);
const bodySchema = z.object({
  toProductId: id64,
  warehouseId: id64.nullish(),
  reason: z.string().trim().min(MOVE_REASON_MIN).max(MOVE_REASON_MAX),
  orderNumber: id64.nullish(),
  lines: z
    .array(z.object({ fromVariantId: id64.nullish(), toVariantId: id64.nullish(), quantity: z.number().int().min(1).max(MOVE_MAX_UNITS_PER_LINE) }))
    .min(1)
    .max(MOVE_MAX_LINES),
  dryRun: z.boolean().optional(),
});

/** Both keys, or no. */
function denied(user: SessionUser) {
  return can(user, 'inventory.adjust') && can(user, 'products.piece_correction') ? null : refuse(403, 'MOVE_FORBIDDEN', FORBIDDEN_AR);
}

/** The warehouses of the store's country that this person reaches (a placed store only). */
async function reachedWarehouses(user: SessionUser, companyId: string, storeId: string) {
  const own = await warehousesOfStore(companyId, storeId);
  return warehousesReachedBy(user, companyId, own.map((w) => ({ ...w, companyId })));
}

/** What the caller may be told about a finished (or rehearsed) move. */
function told(r: MoveResult, user: SessionUser) {
  const cost = maySeeCost(user) ? { costOut: r.costOut, costIn: r.costIn, unitCost: r.unitCost, roundingGap: r.roundingGap } : {};
  return {
    moveId: r.moveId,
    dryRun: r.dryRun,
    units: r.units,
    fromReturnBatch: r.fromReturnBatch,
    warehouseId: r.warehouseId,
    from: r.from,
    to: r.to,
    lines: r.lines,
    ...cost,
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    const no = denied(user);
    if (no) return no;

    const query = new URL(req.url).searchParams;
    const toId = query.get('to')?.trim() || null;
    const askedWarehouse = query.get('warehouse')?.trim() || null;

    // Without a target the dialog needs the store's other products to choose from; with one it needs only the two it names — never the
    // whole catalogue again at every change of target or warehouse (the list is the first call's answer, and the dialog keeps it).
    const products = await db.product.findMany({
      where: toId ? { companyId, storeId, id: { in: [id, toId] } } : { companyId, storeId, OR: [{ id }, { status: { not: 'ARCHIVED' } }] },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, status: true, variantOptions: true },
    });
    const from = products.find((p) => p.id === id);
    if (!from) return refuse(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
    if (from.status === 'ARCHIVED') return refuse(409, 'PRODUCT_ARCHIVED', `المنتج «${from.name}» مؤرشف — ما بينقل منو. رجّعو أول.`);
    const hasOptions = (raw: string | null) => parseVariantOptions(raw).length > 0;
    const fromHasOptions = hasOptions(from.variantOptions);

    const placed = await storeIsPlaced(storeId);
    const warehouses = placed ? (await reachedWarehouses(user, companyId, storeId)).map((w) => ({ id: w.id, name: w.name })) : [];

    const base = {
      placed,
      warehouses,
      from: { id: from.id, name: from.name, hasOptions: fromHasOptions },
      ...(toId
        ? {}
        : {
            candidates: products
              .filter((p) => p.id !== id && p.status !== 'ARCHIVED')
              .map((p) => ({ id: p.id, name: p.name, hasOptions: hasOptions(p.variantOptions) })),
          }),
    };
    if (!toId) return NextResponse.json({ ...base, preview: null });

    const to = products.find((p) => p.id === toId && p.id !== id && p.status !== 'ARCHIVED');
    if (!to) return refuse(404, 'PRODUCT_NOT_FOUND', 'المنتج الهدف غير موجود بهالمتجر.');
    // A placed store moves inside ONE warehouse, which the person must reach: without one named there is nothing to read yet.
    if (placed && !askedWarehouse) return NextResponse.json({ ...base, preview: null, needsWarehouse: true });
    const placeId = placed ? (warehouses.find((w) => w.id === askedWarehouse)?.id ?? null) : null;
    if (placed && !placeId) return refuse(403, 'WAREHOUSE_NOT_REACHED', NOT_REACHED_AR);

    const state = await readMovePreview(db, { companyId, storeId, fromProductId: id, toProductId: to.id, placeId });
    const toHasOptions = hasOptions(to.variantOptions);
    return NextResponse.json({
      ...base,
      preview: {
        to: { id: to.id, name: to.name, hasOptions: toHasOptions },
        compatible: fromHasOptions === toHasOptions,
        warehouseId: placeId,
        /** What the product itself can give: the least of the store's free pieces and (a placed store) the warehouse's. */
        free: movable(state.frees.productStore, state.frees.productPlace, state.placed),
        variants: state.fromVariants.map((v) => {
          const f = state.frees.variants.get(v.id);
          return {
            id: v.id,
            label: v.label,
            status: v.status,
            onHand: v.onHand,
            free: movable(f?.freeStore ?? 0, f?.freePlace, state.placed),
            // The same match the move itself makes (option id and value id — never the label).
            suggestedToVariantId: matchSuccessor(from.variantOptions, v, to.variantOptions, state.toVariants),
          };
        }),
        toVariants: state.toVariants.map((v) => ({ id: v.id, label: v.label, status: v.status })),
      },
    });
  } catch (error) {
    const refusal = refusalOf(error);
    if (refusal) return NextResponse.json(refusal.body, { status: refusal.status });
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const ctx = await requireContext();
    const no = denied(ctx.user);
    if (no) return no;

    const carry = async (request: Request) => {
      try {
        const parsed = bodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return refuse(400, 'INVALID', INVALID_AR);
        const input = parsed.data;
        const { user, companyId, storeId } = ctx;
        const result = await runMove(
          db,
          {
            companyId,
            storeId,
            userId: user.id,
            minorUnit: ctx.country.minorUnit,
            fromProductId: id,
            toProductId: input.toProductId,
            warehouseId: input.warehouseId ?? null,
            reason: input.reason,
            orderNumber: input.orderNumber ?? null,
            lines: input.lines.map((l) => ({ fromVariantId: l.fromVariantId ?? null, toVariantId: l.toVariantId ?? null, quantity: l.quantity })),
            mayUse: (w) => reachesWarehouse(user, companyId, w),
          },
          { dryRun: input.dryRun === true }
        );
        if (!result.dryRun) {
          // After the commit, and it never throws (`logAudit` writes the failure to the log): a lost audit row must not release the key.
          await logAudit({
            companyId,
            userId: user.id,
            action: 'PRODUCT_PIECES_MOVED',
            entity: 'Product',
            entityId: id,
            newData: {
              moveId: result.moveId,
              toProductId: result.to.id,
              warehouseId: result.warehouseId,
              orderNumber: input.orderNumber ?? null,
              reason: input.reason,
              units: result.units,
              lines: result.lines.map((l) => ({ fromVariantId: l.fromVariantId, toVariantId: l.toVariantId, quantity: l.quantity })),
            },
          });
        }
        return NextResponse.json(told(result, user), { status: result.dryRun ? 200 : 201 });
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return NextResponse.json(refusal.body, { status: refusal.status });
        throw error;
      }
    };

    // A rehearsal writes nothing: no key, no ledger claim. A real move never runs without one.
    const peek = (await req.clone().json().catch(() => null)) as { dryRun?: unknown } | null;
    if (peek?.dryRun === true) return await carry(req);
    const key = req.headers.get('idempotency-key')?.trim();
    if (!key) return refuse(400, 'IDEMPOTENCY_KEY_REQUIRED', KEY_REQUIRED_AR);
    return await withAppIdempotency(req, key, carry);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
