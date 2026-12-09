import type { Prisma } from '@prisma/client';
import { db } from './db';
import { REJECTION_REASON_AR } from './confirmation-workflow';
import { winbackBucketSettings } from './confirmation-center/rules-engine/engine-switch';
import { LOST_STATUSES, returnLabel, returnWhy } from './winback';
import { hasWinbackTerms } from './winback-offers';
import { winbackPolicy } from './winback-policy';
import { priceOf, readWinbackPrices } from './winback-prices';
import { isWinbackOrder } from './winback-private-list';
import type { WinbackDeskFacts } from './type-badge';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT A WIN-BACK CARD ON «طلباتي» SAYS (the owner, 2/12: one screen — she never opens another to learn what this call is). Server only; every figure and word is written
 * here: the lost order (number, pieces, total, why and when it was lost, before or after it shipped), the new offer, the 1 / 3 options while the offer cards do not act,
 * the opening line. Its attempts, its dates and when it is owed are every order's — nothing here counts them. Read only for the held orders that ARE win-backs; a desk with none reads nothing more than their ids.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const BEFORE_SHIPPING_AR = 'ملغي قبل الشحن';
export const AFTER_SHIPPING_CARD_AR = 'ملغي بعد الشحن / مرتجع';
const NO_REASON_AR = 'ما في سبب مسجّل';

/** The line she may open with — by why it was lost. No name, no number, and no discount the server did not set. */
export function winbackOpener(reason: string | null | undefined, afterShipping: boolean): string {
  if (afterShipping) return 'مرحبا، طلبك السابق رجع لعنّا — صار معك شي بالتوصيل؟ إذا بعدك بدك ياه منجهّزلك ياه من جديد.';
  if (reason === 'PRICE_TOO_HIGH' || reason === 'FOUND_CHEAPER_ELSEWHERE') return 'مرحبا، بخصوص طلبك السابق: في عرض جديد على نفس المنتج، بتحب أحكيلك عنه؟';
  if (reason === 'CUSTOMER_CHANGED_MIND' || reason === 'CUSTOMER_DOES_NOT_WANT_PRODUCT') return 'مرحبا، حبّينا نرجع نسألك عن طلبك السابق — إذا لسا مهتم، في عرض جديد عليه.';
  if (reason?.startsWith('NO_ANSWER')) return 'مرحبا، جرّبنا نوصلك بخصوص طلبك السابق وما قدرنا — بعدك بدك ياه؟';
  return 'مرحبا، عم نتواصل معك بخصوص طلبك السابق — في عرض جديد عليه، بتحب تسمعه؟';
}

const SELECT = {
  id: true, replacesOrderId: true, winbackListAt: true, winbackTerms: true, productId: true, quantity: true, freeQuantity: true, totalAmount: true, currency: true,
  replaces: {
    select: {
      orderNumber: true, quantity: true, freeQuantity: true, totalAmount: true, currency: true, rejectionReason: true, returnReason: true, deliveryFailureReason: true, shippedAt: true,
      items: { select: { quantity: true, freeQuantity: true } },
      // The courier's name and whether the goods are back on the shelf: the card's «مرتجع» lines (card v2, Part 4). Names only — no customer field.
      deliveryProvider: { select: { name: true } },
      returnReceipt: { select: { inspectedAt: true, stockRestored: true } },
      statusLogs: { where: { statusType: 'CONFIRMATION', newValue: { in: [...LOST_STATUSES] } }, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, changer: { select: { name: true } } } },
    },
  },
} satisfies Prisma.OrderSelect;

const piecesOf = (o: { quantity: number | null; freeQuantity: number | null; items?: { quantity: number; freeQuantity: number | null }[] }): number =>
  o.items?.length ? o.items.reduce((n, l) => n + l.quantity + (l.freeQuantity ?? 0), 0) : (o.quantity ?? 0) + (o.freeQuantity ?? 0);

/** The held orders among these that are win-backs, with what their cards say. */
export async function winbackDeskFacts(scope: { companyId: string; storeId: string }, orderIds: readonly string[]): Promise<Map<string, WinbackDeskFacts>> {
  const out = new Map<string, WinbackDeskFacts>();
  if (orderIds.length === 0) return out;
  const read = await db.order.findMany({ where: { ...scope, id: { in: [...orderIds] }, replacesOrderId: { not: null }, winbackListAt: { not: null } }, select: SELECT });
  const rows = (read ?? []).filter((r) => isWinbackOrder(r));
  if (rows.length === 0) return out;
  const [settings, prices] = await Promise.all([winbackBucketSettings(scope.companyId, scope.storeId), readWinbackPrices(scope.companyId)]);
  // A row priced by the store's new win-back rules, while they act, is worked on its offers — never the 1 / 3 switch. Asked only when such a row is here.
  const newRules = rows.some((r) => hasWinbackTerms(r)) ? await winbackPolicy(db, scope.companyId, scope.storeId) : null;
  for (const r of rows) {
    const old = r.replaces;
    const after = !!old && (!!old.shippedAt || !!old.returnReceipt);
    const reason = old?.rejectionReason ?? null;
    const lostAt = old?.statusLogs?.[0]?.createdAt ?? old?.returnReceipt?.inspectedAt ?? null;
    const offersCard = !!newRules && hasWinbackTerms(r);
    const entry = prices[r.productId];
    out.set(r.id, {
      card: !settings.deskOn ? null : {
        old: old
          ? {
              number: old.orderNumber,
              pieces: piecesOf(old),
              total: Number(old.totalAmount ?? 0),
              currency: old.currency,
              how: after ? AFTER_SHIPPING_CARD_AR : BEFORE_SHIPPING_AR,
              reasonAr: reason ? (REJECTION_REASON_AR[reason] ?? NO_REASON_AR) : after ? returnLabel(old) : NO_REASON_AR,
              lostAt: lostAt ? new Date(lostAt).toISOString() : null,
              lostBy: old.statusLogs?.[0]?.changer?.name ?? null,
              returned: after,
              courier: after ? (old.deliveryProvider?.name ?? null) : null,
              courierSaid: after ? returnWhy(old) : null,
              backOnShelf: after && old.returnReceipt?.stockRestored === true,
            }
          : null,
        offer: { pieces: (r.quantity ?? 0) + (r.freeQuantity ?? 0), total: Number(r.totalAmount ?? 0), currency: r.currency },
        options: !offersCard && entry && entry.currency === r.currency ? { one: priceOf(entry, 1), three: priceOf(entry, 3) } : null,
        offersCard,
        opener: winbackOpener(reason, after),
      },
    });
  }
  return out;
}
