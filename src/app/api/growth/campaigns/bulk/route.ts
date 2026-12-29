import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { inStore } from '@/lib/store-filter';
import { zodMessage } from '@/lib/zod-message';
import { campaignProductId } from '@/lib/campaigns';

/**
 * POST /api/growth/campaigns/bulk — «تحديد… زر حذف الكل». Delete the chosen campaigns, by the rule the single
 * delete already keeps: a campaign that brought orders is ENDED instead, so every order still knows where it came
 * from; one that brought none is deleted. Nothing about an order changes here.
 *
 * `action: 'setProducts'` (26/12) — «ربط منتج بالحملات»: `items: [{ id, productId }]`. It fills `Campaign.productId` of campaigns that
 * advertise NO product at all, and NEVER overwrites one that has a product of its own or a landing page naming one (those come back as
 * skipped `HAS_PRODUCT`). The product must be this store's. It is the person's confirmation of what the proposals screen showed; it
 * changes no order, no spend and no formula, and the per-campaign figures only read the new product.
 */

const deleteSchema = z.object({ action: z.literal('delete'), ids: z.array(z.string().uuid()).min(1).max(1000) });
const setProductsSchema = z.object({
  action: z.literal('setProducts'),
  items: z.array(z.object({ id: z.string().uuid(), productId: z.string().uuid() })).min(1).max(1000),
});
const schema = z.discriminatedUnion('action', [deleteSchema, setProductsSchema]);

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('campaigns.manage');
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });

    if (parsed.data.action === 'setProducts') return setProducts(parsed.data.items, { user, companyId, storeId });

    const found = await db.campaign.findMany({
      where: { id: { in: [...new Set(parsed.data.ids)] }, ...inStore(companyId, storeId) },
      select: { id: true, name: true, _count: { select: { orders: true } } },
    });
    const withOrders = found.filter((c) => c._count.orders > 0).map((c) => c.id);
    const empty = found.filter((c) => c._count.orders === 0).map((c) => c.id);

    await db.$transaction([
      db.campaign.updateMany({ where: { id: { in: withOrders } }, data: { status: 'ENDED' } }),
      db.campaign.deleteMany({ where: { id: { in: empty } } }),
    ]);
    await logAudit({
      companyId, userId: user.id, action: 'CAMPAIGNS_BULK_DELETED', entity: 'Store', entityId: storeId ?? companyId,
      newData: { deleted: empty.length, ended: withOrders.length, names: found.slice(0, 50).map((c) => c.name) },
    });
    return NextResponse.json({ success: true, deleted: empty.length, ended: withOrders.length });
  } catch (e) {
    return apiErrorResponse(e);
  }
}

type SkipCode = 'NOT_FOUND' | 'PRODUCT_NOT_FOUND' | 'HAS_PRODUCT';

async function setProducts(
  items: { id: string; productId: string }[],
  who: { user: { id: string }; companyId: string; storeId: string | null }
) {
  const { user, companyId, storeId } = who;
  // One answer per campaign: the first line for an id wins, a repeat is ignored.
  const wanted = new Map<string, string>();
  for (const it of items) if (!wanted.has(it.id)) wanted.set(it.id, it.productId);

  const [campaigns, products] = await Promise.all([
    db.campaign.findMany({
      where: { id: { in: [...wanted.keys()] }, ...inStore(companyId, storeId) },
      select: { id: true, productId: true, landingPage: { select: { productId: true } } },
    }),
    db.product.findMany({ where: { id: { in: [...new Set(wanted.values())] }, ...inStore(companyId, storeId) }, select: { id: true } }),
  ]);
  const campaignOf = new Map(campaigns.map((c) => [c.id, c]));
  const productIds = new Set(products.map((p) => p.id));

  const skipped: { id: string; code: SkipCode }[] = [];
  const written: { id: string; productId: string }[] = [];
  let set = 0;
  for (const [id, productId] of wanted) {
    const c = campaignOf.get(id);
    if (!c) { skipped.push({ id, code: 'NOT_FOUND' }); continue; }
    if (!productIds.has(productId)) { skipped.push({ id, code: 'PRODUCT_NOT_FOUND' }); continue; }
    // `campaignProductId`: a page's product or the column — either one is «a product»; none is overwritten.
    if (campaignProductId(c) !== null) { skipped.push({ id, code: 'HAS_PRODUCT' }); continue; }
    // The write repeats the condition: a campaign that got a product between the read and now is left as it is.
    // (and a landing page that got a product between the read and now counts as «a product» too)
    const done = await db.campaign.updateMany({
      where: { id, productId: null, OR: [{ landingPageId: null }, { landingPage: { productId: null } }], ...inStore(companyId, storeId) },
      data: { productId },
    });
    if (done.count === 1) { set += 1; written.push({ id, productId }); }
    else skipped.push({ id, code: 'HAS_PRODUCT' });
  }

  await logAudit({
    companyId, userId: user.id, action: 'CAMPAIGNS_BULK_PRODUCT_SET', entity: 'Store', entityId: storeId ?? companyId,
    newData: { set, skipped: skipped.length, requested: wanted.size, pairs: written.slice(0, 200) },
  });
  return NextResponse.json({ success: true, set, skipped });
}
