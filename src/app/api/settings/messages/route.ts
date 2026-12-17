import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { db } from '@/lib/db';
import {
  SITUATIONS,
  SITUATION_KEYS,
  TEMPLATE_VARS,
  orderDetailsContext,
  normalizeTemplate,
  type FillContext,
} from '@/lib/message-templates';
import { STALE_TEMPLATES_AR, StaleTemplates, saveTemplates, storedTemplatesFor, type StoredTemplates } from '@/lib/message-templates-store';
import { STORE_LANGUAGES, storeLanguageSchema } from '@/lib/store-languages';

/**
 * GET/PUT /api/settings/messages — the sentences sent to customers.
 *
 * Reading them needs no special permission: the tracking screen loads them
 * on every visit, and an agent who cannot read the list cannot send
 * anything. Writing them is settings work.
 *
 * F-46 (A-119): the list carries a VERSION. GET returns it beside the list; PUT
 * names the version it was built on, and a save built on a list somebody else
 * has since saved is refused with 409 `STALE_VERSION` and the stored version —
 * nothing is written, and the screen keeps its draft. A list stored before the
 * version existed takes one save that names none (`message-templates-store.ts`).
 */

const schema = z.object({
  templates: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60),
        name: z.string().trim().min(2).max(60),
        channel: z.enum(['SMS', 'WHATSAPP', 'BOTH']),
        body: z.string().trim().min(5).max(1000),
        // Optional on the way in: a client that predates situations still
        // saves, and its templates land in "غير مصنّفة" rather than being
        // filed under a moment nobody chose.
        situation: z.enum(SITUATION_KEYS as [string, ...string[]]).optional(),
        lang: storeLanguageSchema.optional(),
        active: z.boolean().optional(),
      })
    )
    .max(40),
  /** The version the list was built on, as GET gave it. Absent or null = built on a list that had none. */
  version: z.string().trim().min(1).max(40).nullable().optional(),
});

/**
 * A REAL order to preview against.
 *
 * The editor used to preview every template against a made-up order, which
 * checks the spelling of the placeholders and nothing else: a template can
 * read perfectly against "محمد / SY-2026-0150" and come out with a hole in
 * it on the orders this shop actually takes, because nobody here ever fills
 * in a governorate, or the courier is set after the message goes.
 *
 * So it is the most recent real order of this store — and it is behind the
 * settings permission, which the ungated read below is not: the tracking
 * screen loads the templates on every visit and has no business being
 * handed a customer it did not ask for.
 */
async function sampleOrder(companyId: string, storeId: string): Promise<FillContext | null> {
  const order = await db.order.findFirst({
    where: { companyId, storeId },
    orderBy: { createdAt: 'desc' },
    select: {
      orderNumber: true, totalAmount: true, currency: true, trackingNumber: true, createdAt: true,
      items: { select: { productName: true, quantity: true, freeQuantity: true }, orderBy: { createdAt: 'asc' }, take: 20 },
      customer: { select: { fullName: true } },
      region: { select: { name: true } },
      deliveryProvider: { select: { name: true } },
      store: { select: { name: true } },
    },
  });
  if (!order) return null;
  return {
    orderNumber: order.orderNumber,
    customerName: order.customer?.fullName ?? null,
    amount: order.totalAmount,
    currency: order.currency,
    courier: order.deliveryProvider?.name ?? null,
    barcode: order.trackingNumber,
    region: order.region?.name ?? null,
    storeName: order.store?.name ?? null,
    ...orderDetailsContext({ createdAt: order.createdAt, items: order.items }),
    // A real customer's address is not shown to whoever edits wordings (it would also be a door handing out addresses
    // uncounted): the preview shows a stand-in for where the word goes.
    address: 'عنوان الزبون الكامل',
  };
}

export async function GET(req: Request) {
  try {
    const { companyId, storeId } = await requireContext();
    const wantsSample = new URL(req.url).searchParams.get('sample') === '1';
    if (wantsSample) await requirePermission('settings.messages');

    const { templates, version } = await storedTemplatesFor(companyId);
    return NextResponse.json({
      templates,
      version,
      vars: TEMPLATE_VARS,
      situations: SITUATIONS,
      languages: STORE_LANGUAGES,
      ...(wantsSample ? { sample: await sampleOrder(companyId, storeId) } : {}),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('settings.messages');

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    // Two templates sharing an id would make the picker send the wrong one.
    const ids = parsed.data.templates.map((t) => t.id);
    if (new Set(ids).size !== ids.length) {
      return NextResponse.json({ error: 'يوجد قالبان بنفس المعرّف', code: 'DUPLICATE_ID' }, { status: 400 });
    }

    let saved: StoredTemplates;
    try {
      saved = await saveTemplates(
        companyId,
        // Normalised here too: what is stored is always a whole template, so
        // nothing downstream has to cope with a half-written one.
        parsed.data.templates.map((t) => normalizeTemplate(t)),
        { version: parsed.data.version ?? null, byUserId: user.id }
      );
    } catch (error) {
      if (error instanceof StaleTemplates) {
        return NextResponse.json(
          { error: STALE_TEMPLATES_AR, errorAr: STALE_TEMPLATES_AR, code: 'STALE_VERSION', version: error.version },
          { status: 409 }
        );
      }
      throw error;
    }

    await logAudit({
      companyId,
      userId: user.id,
      action: 'MESSAGE_TEMPLATES_UPDATED',
      entity: 'Company',
      entityId: companyId,
      newData: { count: saved.templates.length, names: saved.templates.map((t) => t.name), version: saved.version },
    });

    return NextResponse.json({ templates: saved.templates, version: saved.version });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
