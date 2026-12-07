import type { PrismaClient } from '@prisma/client';

/**
 * يحوّل كل عرض فيه «قطع مجانية» إلى عرض بعدد قطع كامل (قرار المالك 7/12: الهدية كلام تسويقي، العرض = النص + عدد القطع + السعر).
 *
 *   quantity := quantity + freeQuantity        freeQuantity := 0
 *
 * ── ما يضمنه ──
 *   • يُجرَّب أولاً بلا كتابة (الافتراضي)، ولا يكتب إلا مع `--apply`. التجربة تطبع: المنتج · اسم العرض · q+f القديم · q الجديد · السعر · مخفي.
 *   • idempotent: العرض الذي freeQuantity فيه صفر لا يُلمس، والكتابة شرطها أن الصف ما زال كما قُرئ (لا يُضاف مرتين ولا فوق تعديل جديد).
 *   • لا يغيّر شيئاً غير هذين الحقلين: id · الاسم · السعر · compareAtPrice · hidden · isDefault · status · الخصم · التوصيل · الانتهاء كلها كما هي.
 *   • لا يمسّ أي طلب ولا أي حركة مخزون: الطلبات القديمة تبقى quantity + freeQuantity كما كُتبت.
 *   • كل عرض يتحوّل يُكتب له سطر تدقيق `OFFER_GIFT_FOLDED` (الأرقام قبل وبعد).
 *   • لا يغيّر الاسم أبداً (نص المالك): يطبع تحذيراً فقط إذا ما زال الاسم يذكر هدية.
 */

export interface Deps {
  db: PrismaClient;
  log: (line: string) => void;
}

export interface FoldRow {
  offerId: string;
  companyId: string;
  product: string;
  offer: string;
  was: { quantity: number; free: number };
  quantity: number;
  price: number;
  hidden: boolean;
  status: string;
  warnings: string[];
}

export interface FoldReport {
  applied: boolean;
  rows: FoldRow[];
  /** Offers whose write found the row already moved (another edit, or another run) and was left alone. */
  skipped: string[];
}

/** The name is the owner's text: it is never rewritten, only flagged when it still talks about a gift. */
const GIFT_WORDS = /مجان|هدي|gift|free/i;

export async function foldGiftOffers(deps: Deps, opts: { apply: boolean }): Promise<FoldReport> {
  const { db, log } = deps;
  const found = await db.offer.findMany({
    where: { freeQuantity: { gt: 0 } },
    orderBy: [{ productId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      companyId: true,
      name: true,
      quantity: true,
      freeQuantity: true,
      sellingPrice: true,
      hidden: true,
      status: true,
      product: { select: { name: true } },
    },
  });

  const rows: FoldRow[] = found.map((o) => ({
    offerId: o.id,
    companyId: o.companyId,
    product: o.product?.name ?? '',
    offer: o.name,
    was: { quantity: o.quantity, free: o.freeQuantity },
    quantity: o.quantity + o.freeQuantity,
    price: o.sellingPrice,
    hidden: o.hidden === true,
    status: o.status,
    warnings: GIFT_WORDS.test(o.name) ? ['الاسم ما زال يذكر هدية — تُرك كما كتبه المالك'] : [],
  }));

  log(`${opts.apply ? 'تطبيق' : 'تجربة (بلا كتابة)'} — ${rows.length} عرض فيه قطع مجانية`);
  log('المنتج | العرض | القديم (q+f) | الجديد (q) | السعر | مخفي | الحالة');
  for (const r of rows) {
    log(`${r.product} | ${r.offer} | ${r.was.quantity}+${r.was.free} | ${r.quantity} | ${r.price} | ${r.hidden ? 'نعم' : 'لا'} | ${r.status}${r.warnings.length ? ` | ⚠ ${r.warnings.join('؛ ')}` : ''}`);
  }

  const report: FoldReport = { applied: opts.apply, rows, skipped: [] };
  if (!opts.apply) return report;

  for (const r of rows) {
    await db.$transaction(async (tx) => {
      // Conditional on the row as it was read: a second run, or an edit in between, finds it moved and writes nothing.
      const moved = await tx.offer.updateMany({
        where: { id: r.offerId, quantity: r.was.quantity, freeQuantity: r.was.free },
        data: { quantity: r.quantity, freeQuantity: 0 },
      });
      if (moved.count !== 1) {
        report.skipped.push(r.offerId);
        return;
      }
      await tx.auditLog.create({
        data: {
          companyId: r.companyId,
          userId: null,
          action: 'OFFER_GIFT_FOLDED',
          entity: 'Offer',
          entityId: r.offerId,
          previousData: JSON.stringify({ quantity: r.was.quantity, freeQuantity: r.was.free }),
          newData: JSON.stringify({ quantity: r.quantity, freeQuantity: 0, note: 'الهدية كلام تسويقي: القطع كلها بالكمية (قرار المالك 7/12)' }),
        },
      });
    });
  }
  log(`تم: ${rows.length - report.skipped.length} عرض، وتُرك ${report.skipped.length}`);
  return report;
}
