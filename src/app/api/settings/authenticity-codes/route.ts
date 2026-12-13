import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { zodMessage } from '@/lib/zod-message';
import { logAudit } from '@/lib/audit';
import { AUTHENTICITY_CODE_MAX, normalizeAuthenticityCode } from '@/lib/authenticity';
import { typed } from '@/lib/text-search';
import { readLimit, readPage } from '@/lib/numeric-input';

/**
 * GET/POST/DELETE /api/settings/authenticity-codes — the owner's own list, read on `settings.view`; adding and deleting on `settings.edit` (the system card's own edit key).
 *
 * One add at a time, as asked: no bulk import. `GET` also returns the company's active stores, so the screen can
 * show the exact `/verify/[id]` link to share for each — the same id the public route resolves the company by.
 */

const CAP = 500;
/** The codes of one page; the screen asks for the next one with `page`. */
const PAGE = 100;

export async function GET(req?: Request) {
  try {
    const { companyId } = await requireContext();
    await requirePermission('settings.view');

    // F-48 / A-067: the list is read BY PAGES and searched ON THE SERVER — a company that prints a code per piece passes 500 quickly, and what lay beyond the first 500 could be
    // neither seen nor deleted. `?q=` matches the code or its note; `?page=` / `?limit=` page; `total` is the COUNT of what matches, not the length of what came.
    const params = req ? new URL(req.url).searchParams : new URLSearchParams();
    const term = params.get('q')?.trim() || '';
    const limit = readLimit(params, PAGE, 300);
    const pageNo = readPage(params);
    // A deep offset forces a scan for nothing a person reads: the ceiling is a hundred thousand rows (past it, search).
    const skip = Math.min((pageNo - 1) * limit, 100_000);
    // `?productId=` — the codes tagged to ONE product (the product's own editor lists them, and must not depend on which page they fall in).
    const forProduct = params.get('productId')?.trim() || '';
    const where = { companyId, ...(forProduct ? { productId: forProduct } : {}), ...(term ? { OR: [{ code: typed(term) }, { note: typed(term) }] } : {}) };

    const [codes, total, stores, products] = await Promise.all([
      db.authenticityCode.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        select: { id: true, code: true, note: true, productId: true, scanCount: true, lastScanAt: true, createdAt: true },
      }),
      db.authenticityCode.count({ where }),
      // The stores and the picker's names are read on the FIRST page only: a press of «اعرض المزيد» keeps what the screen already holds.
      pageNo > 1 ? Promise.resolve([]) : db.store.findMany({ where: { companyId, status: 'ACTIVE' }, select: { id: true, name: true } }),
      // 25/11 («باركود المنتجات»): the products a code may be tagged to — a tagged code reads «أصلي» on that product's
      // own page and on no other product's.
      pageNo > 1 ? Promise.resolve([]) : db.product.findMany({ where: { companyId }, orderBy: { name: 'asc' }, take: CAP, select: { id: true, name: true } }),
    ]);

    // The NAME of each tagged code's product comes WITH the code (the column is a plain text, not a relation): a product beyond the picker's first 500 names was written «منتج محذوف» while it existed.
    const ids = [...new Set(codes.map((c) => c.productId).filter((x): x is string => !!x))];
    const named = ids.length ? await db.product.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, name: true } }) : [];
    const nameOf = new Map(named.map((p) => [p.id, p.name]));

    return NextResponse.json({
      codes: codes.map((c) => ({ ...c, productName: c.productId ? nameOf.get(c.productId) ?? null : null })),
      total,
      hasMore: skip + codes.length < total,
      stores,
      products,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

const schema = z.object({
  // The owner reads these, so they are Arabic — the bare zod sentence («Too big: expected string to have <=64 characters») is what showed.
  code: z
    .string()
    .trim()
    .min(3, 'الرمز قصير — 3 أحرف على الأقل')
    // A pasted verify link may be longer than its code; the code inside is held to AUTHENTICITY_CODE_MAX below.
    .max(1000, `الرمز طويل — ${AUTHENTICITY_CODE_MAX} حرفاً على الأكثر`),
  note: z.string().trim().max(500).nullable().optional(),
  productId: z.string().trim().max(100).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.edit');

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const code = normalizeAuthenticityCode(parsed.data.code);
    if (!code) {
      return NextResponse.json(
        { error: `الرمز غير صالح — من 3 إلى ${AUTHENTICITY_CODE_MAX} حرفاً (أي حروف أو أرقام أو رموز أو روابط)` },
        { status: 400 }
      );
    }

    // 25/11: a code tagged to a product reads «أصلي» on that product's page only — so the tag must be one of THIS
    // company's products, never a stray id (the column stays a plain text, not a foreign key, as decided on 19/11).
    const productId = parsed.data.productId || null;
    if (productId && !(await db.product.findFirst({ where: { id: productId, companyId }, select: { id: true } }))) {
      return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 400 });
    }

    const existing = await db.authenticityCode.findUnique({ where: { companyId_code: { companyId, code } } });
    if (existing) {
      return NextResponse.json({ error: 'هذا الرمز مُضاف مسبقاً' }, { status: 409 });
    }

    const row = await db.authenticityCode.create({
      data: {
        companyId,
        code,
        note: parsed.data.note || null,
        productId,
        createdById: user.id,
      },
    });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'AUTHENTICITY_CODE_CREATED',
      entity: 'AuthenticityCode',
      entityId: row.id,
      newData: { code: row.code, productId: row.productId },
    });

    return NextResponse.json({ code: row }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.edit');

    const body = (await req.json().catch(() => null)) as { id?: string } | null;
    if (!body?.id) {
      return NextResponse.json({ error: 'حدّد الرمز' }, { status: 400 });
    }

    const row = await db.authenticityCode.findFirst({ where: { id: body.id, companyId }, select: { id: true, code: true } });
    if (!row) {
      return NextResponse.json({ error: 'الرمز غير موجود' }, { status: 404 });
    }

    await db.authenticityCode.delete({ where: { id: row.id } });
    await logAudit({
      companyId,
      userId: user.id,
      action: 'AUTHENTICITY_CODE_DELETED',
      entity: 'AuthenticityCode',
      entityId: row.id,
      previousData: { code: row.code },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
