/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ORDERS BESIDE THE CHAT (the owner, 02/12: «شاشة الواتساب تعرض المحادثة مع الطلب والمنتج والحالة وأزرار أكّد/عدّل/ألغي/رنّة»).
 *
 * The customer's latest orders, drawn beside the thread: product, pieces, total, region, the confirmation status, and what
 * the agent's presses need — the order's `version` (the confirmation door refuses a decision without `expectedVersion`),
 * whether it carries a contact attempt (the reasons that need a word with the customer are shut without one), and the
 * customer's number for «رنّة».
 *
 * WHICH ORDERS:
 *   · the conversation's customer, or — a number that wrote before it was linked — any order whose customer has this
 *     number (`phoneKeysAnyStore`, the same keys the order bot finds them by);
 *   · inside the viewer's own envelope of orders (`orderListWhere`): a chat is not a way round the orders key;
 *   · and of the conversation's number's country only, when that number serves one: Jordan's chat shows Jordan's orders.
 *
 * Nothing here changes an order. Every press goes through its own door (the confirmation door, the order page).
 * ═══════════════════════════════════════════════════════════════════════
 */
import type { Prisma } from '@prisma/client';
import { db } from '../db';
import { orderListWhere } from '../rbac';
import { phoneKeysAnyStore } from '../phone-rules';
import { CONFIRMATION_STATUS_AR } from '../confirmation-workflow';
import type { SessionUser } from '@/types/auth';

export const INBOX_ORDERS_SHOWN = 3;

export interface InboxOrder {
  id: string;
  orderNumber: string;
  version: number;
  status: string;
  confirmationStatus: string;
  confirmationStatusAr: string;
  shippingStatus: string;
  product: string | null;
  pieces: number;
  totalAmount: number;
  currency: string;
  region: string | null;
  phone: string | null;
  attempts: number;
  createdAt: string;
}

/** The WHERE: his orders (by customer or by number), in the viewer's envelope, of the number's country when it has one. */
export function inboxOrdersWhere(
  viewer: SessionUser,
  companyId: string,
  conv: { customerId: string | null; customerPhone: string },
  countryId: string | null
): Prisma.OrderWhereInput {
  const keys = phoneKeysAnyStore(`+${conv.customerPhone}`);
  const his: Prisma.OrderWhereInput[] = [];
  if (conv.customerId) his.push({ customerId: conv.customerId });
  if (keys.length) his.push({ customer: { phone: { in: keys } } });
  const and: Prisma.OrderWhereInput[] = [
    // No customer and no key: nothing — never «every order of the company».
    { OR: his.length ? his : [{ id: '__none__' }] },
    orderListWhere(viewer) as Prisma.OrderWhereInput,
  ];
  if (countryId) and.push({ OR: [{ countryId }, { countryId: null, store: { countryId } }] });
  return { companyId, AND: and };
}

export async function inboxOrders(
  viewer: SessionUser,
  companyId: string,
  conv: { customerId: string | null; customerPhone: string },
  countryId: string | null
): Promise<InboxOrder[]> {
  const rows = await db.order.findMany({
    where: inboxOrdersWhere(viewer, companyId, conv, countryId),
    orderBy: { createdAt: 'desc' },
    take: INBOX_ORDERS_SHOWN,
    select: {
      id: true,
      orderNumber: true,
      version: true,
      status: true,
      confirmationStatus: true,
      shippingStatus: true,
      totalAmount: true,
      currency: true,
      createdAt: true,
      productNameSnapshot: true,
      product: { select: { name: true } },
      items: { select: { productName: true, quantity: true } },
      region: { select: { name: true } },
      customer: { select: { rawPhone: true, phone: true } },
      _count: { select: { contactAttempts: true } },
    },
  });
  return rows.map((o) => {
    const items = Array.isArray(o.items) ? o.items : [];
    const names = [...new Set(items.map((i) => i.productName).filter(Boolean))];
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      version: o.version,
      status: o.status,
      confirmationStatus: o.confirmationStatus,
      confirmationStatusAr: (CONFIRMATION_STATUS_AR as Record<string, string>)[o.confirmationStatus] ?? o.confirmationStatus,
      shippingStatus: o.shippingStatus,
      product: names.length ? names.join('، ') : o.productNameSnapshot ?? o.product?.name ?? null,
      pieces: items.reduce((n, i) => n + (Number(i.quantity) || 0), 0),
      totalAmount: Number(o.totalAmount),
      currency: o.currency,
      region: o.region?.name ?? null,
      phone: o.customer?.rawPhone || o.customer?.phone || null,
      attempts: o._count?.contactAttempts ?? 0,
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt),
    };
  });
}
