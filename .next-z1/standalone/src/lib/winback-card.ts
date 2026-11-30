import type { Prisma } from '@prisma/client';
import { db } from './db';
import { can } from './authorization';
import { logAudit } from './audit';
import { computeCod, roundMinor } from './money';
import { OPEN_CONFIRMATION, needsRegionFirst, REGION_REQUIRED_MESSAGE } from './confirmation-queue';
import { REJECTION_REASON_AR } from './confirmation-workflow';
import { callProofOn } from './call-proof-switch';
import { callProofState } from './call-proof';
import type { CallProofState } from './call-proof-words';
import { readConfirmationRule } from './confirmation-rule-settings';
import { orderRuleOnce } from './order-numbers';
import { deskCallKey } from './call-helper/desk';
import { deskCallIntent } from './call-helper/core';
import { waNumber } from './message-templates';
import { ruleFor } from './phone-rules';
import { noteCustomersHandedOut } from './pii-alert';
import { orderMatchesOffer, type AllowedOffer } from './winback-offers';
import { offersOfOrder, winbackRulesFor, WINBACK_ORDER_SELECT } from './winback-confirm-guard';
import type { SessionUser } from '@/types/auth';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «كرت طلب الاسترجاع» (the confirmation centre, 2.5-D) — what her card reads, and the one thing it writes: WHICH OFFER SHE PICKED.
 *
 * She picks among the offers the server priced (`offersOfOrder`); the browser sends an offer's id and the order's version, and nothing
 * else — no price, no discount, no quantity. Picking writes the order as that offer (its own pieces, its price, its delivery policy, the
 * cost of its own pieces) and records the pick on the terms. The decision itself is not taken here: «تأكيد» and «موعد» go through the
 * confirmation door and «لا يرد» through the contact door, where every gate of the desk already is, and where the win-back's own rules are
 * enforced (`winback-confirm-guard.ts`, the contact door's final close).
 *
 * WHO: the agent holding the order (`confirmation.work`), or a manager (`orders.assign` + `confirmation.winback`). Nobody else reads a
 * byte of it: no agent sees another's order.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface CardCtx {
  user: SessionUser;
  companyId: string;
  storeId?: string | null;
  country: { code: string; minorUnit: number; currencyCode: string };
}

export type CardRefusal = { ok: false; status: number; code: string; errorAr: string };
const refuse = (status: number, code: string, errorAr: string): CardRefusal => ({ ok: false, status, code, errorAr });

const SELECT = {
  ...WINBACK_ORDER_SELECT,
  orderNumber: true,
  version: true,
  confirmationStatus: true,
  shippingStatus: true,
  shippingBatchId: true,
  claimedById: true,
  claimedAt: true,
  lockedById: true,
  lockExpiresAt: true,
  regionId: true,
  quantity: true,
  freeQuantity: true,
  productNameSnapshot: true,
  postponedUntil: true,
  nextFollowUpAt: true,
  postponePreferredTime: true,
  winbackListUserId: true,
  customer: { select: { fullName: true, city: true, address: true, rawPhone: true } },
  items: { select: { productId: true, productName: true, quantity: true, freeQuantity: true, lineTotal: true } },
  replaces: {
    select: {
      orderNumber: true, rejectionReason: true, estimatedCostOfGoods: true, quantity: true, freeQuantity: true,
      items: { select: { quantity: true, freeQuantity: true } },
    },
  },
} as const;

async function loadForCard(ctx: CardCtx, orderId: string) {
  const order = await db.order.findFirst({
    where: { id: orderId, companyId: ctx.companyId, ...(ctx.storeId ? { storeId: ctx.storeId } : {}) },
    select: SELECT,
  });
  if (!order) return refuse(404, 'NOT_FOUND', 'الطلب مش موجود.');
  const holder = order.claimedById === ctx.user.id && can(ctx.user, 'confirmation.work');
  const manager = can(ctx.user, 'orders.assign') && can(ctx.user, 'confirmation.winback');
  if (!holder && !manager) return refuse(403, 'NOT_YOURS', 'هالطلب مش بإيدك.');
  return { ok: true as const, order, holder };
}

export interface WinbackCard {
  /** False: not a win-back under acting new rules — the caller draws the ordinary card. Nothing else is answered then. */
  active: true;
  order: {
    id: string;
    orderNumber: string;
    version: number;
    status: string;
    ended: boolean;
    product: string | null;
    pieces: number;
    total: number;
    currency: string;
    minorUnit: number;
    oldOrderNumber: string | null;
    lostReasonAr: string | null;
    appointmentAt: string | null;
    preferredTime: string | null;
    /** Set when «تأكيد» is refused until the governorate is chosen. */
    regionRequiredAr: string | null;
  };
  customer: { name: string; city: string | null; address: string | null; phone: string | null };
  pricing: 'DISCOUNT' | 'NORMAL';
  productActive: boolean;
  offers: AllowedOffer[];
  /** Her pick, only while it still stands: the same price now, and the order still says it. */
  selectedOfferId: string | null;
  attempts: number;
  callProof: (CallProofState & { serverNow: number }) | null;
  callHelperLink: string | null;
  /** The country's dial code, for the WhatsApp link of a local number. */
  dialCode: string | null;
}

export type CardRead = CardRefusal | { ok: true; card: WinbackCard | { active: false } };

export async function readWinbackCard(ctx: CardCtx, orderId: string, now: Date = new Date()): Promise<CardRead> {
  const loaded = await loadForCard(ctx, orderId);
  if (!loaded.ok) return loaded;
  const { order, holder } = loaded;
  const policy = await winbackRulesFor(db, ctx.companyId, order, now);
  if (!policy) return { ok: true, card: { active: false } };
  const read = await offersOfOrder(db, { companyId: ctx.companyId, order, policy, minorUnit: ctx.country.minorUnit, currencyCode: ctx.country.currencyCode, now });
  if (!read) return refuse(409, 'WINBACK_TERMS_UNREADABLE', 'شروط الاسترجاع المحفوظة على الطلب مش مفهومة. بلّغي المشرفة.');

  const picked = read.terms.selected;
  const pickedOffer = picked ? read.offers.find((o) => o.offerId === picked.offerId) : undefined;
  const standing = !!pickedOffer && pickedOffer.price === picked!.price && orderMatchesOffer(order, read.terms.productId, pickedOffer, ctx.country.minorUnit);

  const attempts = await db.orderContactAttempt.findMany({
    where: { orderId, companyId: ctx.companyId },
    select: { createdAt: true, result: true, employeeId: true, attemptNumber: true },
  });
  let callProof: WinbackCard['callProof'] = null;
  if (await callProofOn(db, ctx.companyId)) {
    const { proofSeconds } = await orderRuleOnce(db, ctx.companyId, orderId, () => readConfirmationRule(db, ctx.companyId))();
    callProof = { ...callProofState({ attempts, employeeId: ctx.user.id, claimedAt: order.claimedAt ?? null, now, proofSeconds }), serverNow: now.getTime() };
  }

  // «مساعد الاتصال»: signed only for the agent holding it, with her own paired phone — as her desk signs it.
  const key = holder ? await deskCallKey(ctx.companyId, ctx.user.id) : null;
  const callHelperLink = key ? deskCallIntent(key, orderId, waNumber(order.customer?.rawPhone ?? '', ruleFor(ctx.country.code)?.dialCode ?? null), now.getTime()) ?? null : null;

  // The customer's contact details leave the building: counted against whoever asked, as on every list that hands one out.
  await noteCustomersHandedOut({ companyId: ctx.companyId, storeId: order.storeId ?? '', user: ctx.user, where: 'كرت الاسترجاع', rows: [{ phone: order.customer?.rawPhone ?? '' }] });

  return {
    ok: true,
    card: {
      active: true,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        version: order.version,
        status: order.confirmationStatus,
        ended: !OPEN_CONFIRMATION.includes(order.confirmationStatus),
        product: order.productNameSnapshot,
        pieces: (order.quantity ?? 0) + (order.freeQuantity ?? 0),
        total: Number(order.totalAmount ?? 0),
        currency: order.currency,
        minorUnit: ctx.country.minorUnit,
        oldOrderNumber: order.replaces?.orderNumber ?? null,
        lostReasonAr: read.terms.returned ? 'مرتجع بعد الشحن' : read.terms.reason ? (REJECTION_REASON_AR[read.terms.reason] ?? null) : null,
        appointmentAt: (order.postponedUntil ?? order.nextFollowUpAt)?.toISOString() ?? null,
        preferredTime: order.postponePreferredTime,
        regionRequiredAr: needsRegionFirst(order) ? REGION_REQUIRED_MESSAGE : null,
      },
      customer: {
        name: order.customer?.fullName ?? '',
        city: order.customer?.city ?? null,
        address: order.customer?.address ?? null,
        phone: order.customer?.rawPhone ?? null,
      },
      pricing: read.pricing,
      productActive: read.productActive,
      offers: read.offers,
      selectedOfferId: standing ? picked!.offerId : null,
      attempts: attempts.length,
      callProof,
      callHelperLink,
      dialCode: ruleFor(ctx.country.code)?.dialCode ?? null,
    },
  };
}

export type Picked = CardRefusal | { ok: true; version: number; total: number; offerId: string };

/** HER PICK. `body` is exactly `{ offerId, expectedVersion }`: any other key — a price, a discount, a quantity — is refused whole. */
export async function selectWinbackOffer(ctx: CardCtx, orderId: string, body: unknown, now: Date = new Date()): Promise<Picked> {
  const o = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  if (!o || Object.keys(o).some((k) => k !== 'offerId' && k !== 'expectedVersion') || typeof o.offerId !== 'string' || !Number.isInteger(o.expectedVersion)) {
    return refuse(400, 'INVALID_BODY', 'اختاري عرض من العروض بس — السعر بيحسبه السيرفر وما بينبعت.');
  }
  const offerId = o.offerId;
  const expectedVersion = o.expectedVersion as number;

  const loaded = await loadForCard(ctx, orderId);
  if (!loaded.ok) return loaded;
  const { order } = loaded;
  if (!OPEN_CONFIRMATION.includes(order.confirmationStatus) || order.shippingStatus !== 'NOT_READY' || order.shippingBatchId) {
    return refuse(409, 'NOT_PENDING', 'الطلب انأكّد أو انسكّر — ما بيتغيّر عرضه.');
  }
  if (order.lockedById && order.lockedById !== ctx.user.id && order.lockExpiresAt && order.lockExpiresAt.getTime() > now.getTime()) {
    return refuse(423, 'ORDER_LOCKED', 'في حدا تاني بيعدّل الطلب هلّق. استنّي لحد ما يتركه.');
  }
  const policy = await winbackRulesFor(db, ctx.companyId, order, now);
  if (!policy) return refuse(409, 'WINBACK_RULES_OFF', 'قواعد الاسترجاع الجديدة مش شغّالة على هالطلب.');
  const read = await offersOfOrder(db, { companyId: ctx.companyId, order, policy, minorUnit: ctx.country.minorUnit, currencyCode: ctx.country.currencyCode, now });
  if (!read) return refuse(409, 'WINBACK_TERMS_UNREADABLE', 'شروط الاسترجاع المحفوظة على الطلب مش مفهومة. بلّغي المشرفة.');
  const offer = read.offers.find((x) => x.offerId === offerId);
  if (!offer) return refuse(409, 'WINBACK_OFFER_NOT_ALLOWED', 'هالعرض مش من العروض المسموحة لهالطلب. حدّثي الكرت.');

  const selected = { offerId, price: offer.price, at: now.toISOString(), byId: ctx.user.id };
  const terms = { ...read.terms, selected };
  // An order that already says this offer keeps its lines (and the sizes picked on them): only the pick is recorded.
  const rewrite = !orderMatchesOffer(order, read.terms.productId, offer, ctx.country.minorUnit);
  const money = computeCod({
    lines: [{ quantity: offer.quantity, unitPrice: offer.price / offer.quantity }],
    discount: 0,
    // A fee already on the order stays beside an offer whose price does not include it.
    deliveryFee: Number(order.deliveryFee ?? order.shippingCost ?? 0),
    priceIncludesDelivery: offer.deliveryIncluded,
    minorUnit: ctx.country.minorUnit,
  });
  if (rewrite && money.subtotal !== roundMinor(offer.price, ctx.country.minorUnit)) {
    return refuse(409, 'PRICE_MISMATCH', 'تعذّر الوصول لسعر العرض على هالطلب.');
  }
  const cost = roundMinor(read.unitCost * offer.units, ctx.country.minorUnit);
  const productName = order.items.find((l) => l.productId === read.terms.productId)?.productName ?? order.productNameSnapshot ?? '';

  const done = await db.$transaction(async (tx) => {
    const won = await tx.order.updateMany({
      where: { id: orderId, companyId: ctx.companyId, version: expectedVersion, confirmationStatus: { in: OPEN_CONFIRMATION }, shippingStatus: 'NOT_READY', shippingBatchId: null },
      data: {
        winbackTerms: terms as unknown as Prisma.InputJsonValue,
        ...(rewrite
          ? {
              offerId,
              quantity: offer.quantity,
              freeQuantity: offer.freeQuantity,
              sellingPrice: money.subtotal,
              discountAmount: 0,
              totalAmount: money.cod,
              priceIncludesDelivery: offer.deliveryIncluded,
              estimatedCostOfGoods: cost,
            }
          : {}),
        version: { increment: 1 },
      },
    });
    if (won.count !== 1) return false;
    if (rewrite) {
      await tx.orderItem.deleteMany({ where: { orderId } });
      await tx.orderItem.create({
        data: {
          companyId: ctx.companyId,
          orderId,
          productId: read.terms.productId,
          productName,
          quantity: offer.quantity,
          freeQuantity: offer.freeQuantity,
          unitPrice: offer.price / offer.quantity,
          discountShare: 0,
          lineTotal: money.lineTotals[0] ?? money.subtotal,
          addedById: ctx.user.id,
          addedStage: 'INTAKE',
        },
      });
    }
    await tx.orderActivity.create({
      data: { companyId: ctx.companyId, orderId, userId: ctx.user.id, action: 'WINBACK_OFFER_SELECTED', metadata: JSON.stringify({ offerId, price: offer.price, pieces: offer.units }) },
    });
    return true;
  });
  if (!done) return refuse(409, 'VERSION_CONFLICT', 'الطلب تغيّر من شي تاني — حدّثي الكرت.');
  const total = rewrite ? money.cod : Number(order.totalAmount ?? 0);
  await logAudit({
    companyId: ctx.companyId,
    userId: ctx.user.id,
    action: 'WINBACK_OFFER_SELECTED',
    entity: 'Order',
    entityId: orderId,
    previousData: { total: order.totalAmount, quantity: order.quantity, selected: read.terms.selected },
    newData: { total, quantity: offer.quantity, freeQuantity: offer.freeQuantity, offerId, price: offer.price, pricing: read.pricing, rewrote: rewrite },
  });
  return { ok: true, version: expectedVersion + 1, total, offerId };
}
