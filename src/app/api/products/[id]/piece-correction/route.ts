import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { inStore } from '@/lib/store-filter';
import { logAudit } from '@/lib/audit';
import { apiErrorResponse } from '@/lib/api-error';
import { parseVariantOptions } from '@/lib/product-variants';

/**
 * /api/products/[id]/piece-correction — «تصحيح الألوان والمرتجع بالقطعة» for ONE product (the owner, 7/12).
 *
 *   GET → { enabled, successorProductId, candidates: [{ id, name }] } — reading is `products.view`; the candidates are the
 *         store's OTHER products that have options (colours/sizes), the only ones that can receive pieces.
 *   PUT { enabled, successorProductId } → saved — `products.piece_correction` (the owner by default; grantable).
 *
 * OFF for every product until the owner turns it on, and then only for that product. The successor receives the sound
 * pieces of a returned order of this product, matched by option id and value id (`piece-correction/successor.ts`); empty = the
 * pieces land on this same product. A product cannot be its own successor, nor point at one that points back at it.
 * Nothing about stock changes here: the switch changes how a FUTURE return and a future colour change are handled.
 */
const body = z.object({ enabled: z.boolean(), successorProductId: z.string().trim().min(1).max(64).nullable().optional() });

async function productOf(id: string) {
  const ctx = await requireContext();
  const product = await db.product.findFirst({
    where: { id, ...inStore(ctx.companyId, ctx.storeId) },
    select: { id: true, companyId: true, storeId: true, name: true, variantOptions: true, pieceCorrection: true, successorProductId: true },
  });
  return { ...ctx, product: product && product.companyId === ctx.companyId ? product : null };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId, product } = await productOf(id);
    if (!can(user, 'products.view')) return NextResponse.json({ error: 'غير مصرّح' }, { status: 403 });
    if (!product) return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 404 });
    const others = await db.product.findMany({
      where: { ...inStore(companyId, storeId), id: { not: id }, status: { not: 'ARCHIVED' } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, variantOptions: true },
    });
    return NextResponse.json({
      enabled: product.pieceCorrection,
      successorProductId: product.successorProductId,
      hasOptions: parseVariantOptions(product.variantOptions).length > 0,
      candidates: others.filter((o) => parseVariantOptions(o.variantOptions).length > 0).map((o) => ({ id: o.id, name: o.name })),
      mayEdit: can(user, 'products.piece_correction'),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, product } = await productOf(id);
    if (!can(user, 'products.piece_correction')) {
      return NextResponse.json({ error: 'تشغيل تصحيح الألوان بالقطعة ليس من صلاحيّاتك.', code: 'PIECE_CORRECTION_FORBIDDEN' }, { status: 403 });
    }
    if (!product) return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 404 });
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 });
    const successorId = parsed.data.successorProductId ?? null;
    if (parsed.data.enabled && parseVariantOptions(product.variantOptions).length === 0) {
      return NextResponse.json({ error: 'هذا المنتج بلا ألوان أو مقاسات — ما في شي يتصحح بالقطعة.', code: 'NO_OPTIONS' }, { status: 409 });
    }
    if (successorId) {
      if (successorId === id) return NextResponse.json({ error: 'المنتج ما بيكون بديل نفسه.', code: 'SUCCESSOR_SELF' }, { status: 400 });
      const successor = await db.product.findFirst({
        where: { id: successorId, companyId, storeId: product.storeId },
        select: { id: true, variantOptions: true, successorProductId: true },
      });
      if (!successor) return NextResponse.json({ error: 'المنتج البديل غير موجود بنفس المتجر.', code: 'SUCCESSOR_NOT_FOUND' }, { status: 404 });
      if (parseVariantOptions(successor.variantOptions).length === 0) {
        return NextResponse.json({ error: 'المنتج البديل بلا ألوان أو مقاسات — ما بيستقبل قطع.', code: 'SUCCESSOR_NO_OPTIONS' }, { status: 409 });
      }
      if (successor.successorProductId === id) return NextResponse.json({ error: 'البديل بيشير على هذا المنتج — دائرة.', code: 'SUCCESSOR_CYCLE' }, { status: 409 });
    }
    await db.product.update({ where: { id }, data: { pieceCorrection: parsed.data.enabled, successorProductId: successorId } });
    await logAudit({
      companyId, userId: user.id, action: 'PRODUCT_PIECE_CORRECTION', entity: 'Product', entityId: id,
      previousData: { enabled: product.pieceCorrection, successorProductId: product.successorProductId },
      newData: { enabled: parsed.data.enabled, successorProductId: successorId },
    });
    return NextResponse.json({ ok: true, enabled: parsed.data.enabled, successorProductId: successorId });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
