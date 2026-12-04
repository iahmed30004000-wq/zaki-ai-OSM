import type { Prisma } from '@prisma/client';
import { db } from './db';
import { logAudit } from './audit';
import { computeCod, roundMinor } from './money';
import { orderRefFields } from './order-ref';
import { orderPrefixOf } from './order-prefix';
import {
  maxWinbackDiscount, LOST_STATUSES, returnedAfterShipping, returnLabel, winbackVerdict, type WinbackSource,
} from './winback';
import { winbackRule } from './winback-rule';
import { customerWinbackVerdicts } from './winback-customer';
import { winbackUnitCost, type Pieces } from './winback-prices';
import { nothingCameBack } from './written-off';
import { costWhenEveryLineHasAFigure, fixedCostsOf } from './product-fixed-cost';
import { winbackPolicy } from './winback-policy';
import {
  allowedWinbackOffers, effectiveWinbackRule, originalUnits, pickInitialOffer, pricingOf, readWinbackProductOffers,
  type AllowedOffer, type WinbackTerms,
} from './winback-offers';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ONE WIN-BACK CREATOR — every door that raises a win-back order comes through `offerOne`: the single press («اعرضه من جديد»), the
 * bulk run («وزّع على الموظفات») and the automatic drop (`winback-auto-drop.ts`, run by the scheduler).
 *
 * It lived inside `api/confirmation/winback/route.ts` until stage 6 of the confirmation centre, and moved here so the scheduler's job
 * can call it (a route file may export nothing but its handlers). The arithmetic of the old doors moved as it was.
 *
 * UNDER A STORE'S NEW WIN-BACK RULES (`winbackPolicy`, null everywhere else): the verdict is asked under the store's reasons and
 * «after N days»; the order is written on one of the PRODUCT'S OWN OFFERS at the server's price (`winback-offers.ts`) — a typed
 * discount and «أسعار الاسترجاع» (1 or 3 pieces) are refused; it carries `winbackTerms` and is born out of the general pull, for a
 * private list.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface WinbackCtx {
  companyId: string;
  storeId?: string | null;
  country: { orderPrefix: string; minorUnit: number; currencyCode?: string | null };
  /** Who made the offer. `id: null` is the scheduler: no staff account raised the order. */
  user: { id: string | null; name: string };
}

export type Offered =
  | { ok: true; status: 200; body: { success: true; order: { id: string; orderNumber: string } }; storeId: string | null; offer: AllowedOffer | null }
  | { ok: false; status: number; body: Record<string, unknown> };

export const PRICES_FROM_OFFERS_AR = 'هالمتجر على قواعد الاسترجاع الجديدة: السعر من عروض المنتج وخصم القاعدة، وما بينكتب خصم باليد ولا سعر قديم.';
export const NO_WINBACK_OFFER_AR = 'المنتج موقوف أو ما إلو عرض متاح للاسترجاع.';

const refusal = (status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}): Offered => ({
  ok: false,
  status,
  body: { error: errorAr, errorAr, code, ...extra },
});

export const WINBACK_ALREADY_OPEN_AR = 'الزبون عنده طلب استرجاع مفتوح — ما بينعمل إله تاني.';

/** The note every win-back is born with — and how a second chance raised without the mark (the single press under the old rules) is still known as one. */
export const WINBACK_NOTE_LEAD = 'محاولةُ استرجاع لـ';

class WinbackAlreadyOpen extends Error {}

/**
 * ONE OPEN WIN-BACK PER CUSTOMER — SAME PHONE, SAME STORE — ASKED INSIDE THE TRANSACTION THAT WOULD CREATE THE NEXT ONE (the owner, 3/12).
 *
 * The lock comes first: one per phone of his (an advisory lock Postgres releases at commit or rollback), in a fixed order. So two offers made in the same instant — two
 * presses, a press and the automatic drop, two records of one phone — queue, and the second one reads what the first has written. Open = a win-back not lost, delivered,
 * returned or cancelled. It throws, so the transaction writes nothing. No phone reaches a log or an error.
 */
async function refuseASecondWinback(
  tx: Prisma.TransactionClient,
  ask: { companyId: string; storeId: string | null; customerId: string | null; phones: readonly (string | null | undefined)[] }
): Promise<void> {
  const phones = [...new Set(ask.phones.filter((p): p is string => !!p))].sort();
  const keys = phones.length ? phones : ask.customerId ? [ask.customerId] : [];
  if (keys.length === 0) return;
  for (const key of keys) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`winback-open:${ask.storeId ?? ask.companyId}:${key}`}::text, 0))`;
  const sameCustomer: Prisma.OrderWhereInput[] = [
    ...(ask.customerId ? [{ customerId: ask.customerId }] : []),
    ...(phones.length ? [{ customer: { is: { OR: [{ phone: { in: phones } }, { altPhone: { in: phones } }] } } }] : []),
  ];
  const open = await tx.order.findMany({
    where: {
      companyId: ask.companyId,
      ...(ask.storeId ? { storeId: ask.storeId } : {}),
      replacesOrderId: { not: null },
      confirmationStatus: { notIn: [...LOST_STATUSES] },
      shippingStatus: { notIn: ['DELIVERED', 'PARTIALLY_DELIVERED', 'RETURNED', 'CANCELLED'] },
      AND: [{ OR: sameCustomer }, { OR: [{ winbackListAt: { not: null } }, { internalNotes: { startsWith: WINBACK_NOTE_LEAD } }] }],
    },
    select: { id: true },
    take: 1,
  });
  if (open.length > 0) throw new WinbackAlreadyOpen();
}

/**
 * ONE OFFER — the win-back creator. The single press («اعرضه من جديد») hands it the discount a person typed; the bulk run hands it
 * `priced`: the owner's win-back price for this order (`winback-prices.ts`), computed by the server. With `priced` the discount is
 * whatever brings the new order's TOTAL to that price, delivery included (`priceIncludesDelivery` on the new order, so nothing is added
 * on top at the shipment), and it is the one discount the rule's ceiling does not stop — the owner set it per product. Everything else
 * — the verdict, the lines, the money through `computeCod`, the cost, the number, the note, the audit — is the same code for both.
 */
export async function offerOne(
  { user, companyId, storeId, country }: WinbackCtx,
  input: { orderId: string; discount: number; note?: string; priced?: { price: number; pieces: Pieces } }
): Promise<Offered> {
  const { orderId, note, priced } = input;
  let discount = input.discount;
  {
    // The rule the list drew by — read again here, because the offer is where it is enforced.
    const companyRule = await winbackRule(companyId);

    const order = await db.order.findFirst({
      where: { id: orderId, companyId, ...(storeId ? { storeId } : {}) },
      include: {
        replacedBy: { select: { orderNumber: true } },
        replaces: { select: { orderNumber: true } },
        // A parcel that came back is offered only once the desk has received it — and cools from that day.
        returnReceipt: { select: { inspectedAt: true, receivedQty: true, damagedQty: true, missingQty: true } },
        // Whether somebody closed this customer for good («إلغاء نهائي»).
        customer: { select: { winbackNeverAt: true, phone: true, altPhone: true } },
        // The new order is born in this order's store, so it is numbered under that store's own prefix («SY1»).
        store: { select: { orderPrefix: true } },
      },
    });
    if (!order) return { ok: false, status: 404, body: { error: 'الطلب غير موجود' } };
    /*
     * «ما بيرجع ينعرض أبداً» IS ENFORCED HERE, NOT ONLY IN THE LISTS. Every list leaves such a customer out (`WINBACK_NOT_NEVER`), but this
     * door took any order id: a screen loaded before the press, or a request sent by hand, made him a new order all the same.
     */
    if (order.customer?.winbackNeverAt) {
      const closed = 'الزبون مسكّر نهائياً على الاسترجاع («إلغاء نهائي») — ما بينعرض عليه مرة تانية.';
      return { ok: false, status: 409, body: { error: closed, errorAr: closed, code: 'WINBACK_NEVER' } };
    }

    // The STORE'S new rules, by the order's own store. Null = today, line for line below.
    const policy = await winbackPolicy(db, companyId, order.storeId);
    const rule = policy ? effectiveWinbackRule(companyRule, policy) : companyRule;
    // Under the new rules nothing priced outside them gets in: no typed figure, no 1-or-3 price.
    if (policy && (priced || discount !== 0)) return refusal(409, 'WINBACK_PRICES_FROM_OFFERS', PRICES_FROM_OFFERS_AR);

    const lastRejection = await db.orderStatusLog.findFirst({
      where: { orderId, statusType: 'CONFIRMATION', newValue: { in: [...LOST_STATUSES] } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    // The same verdict the list drew, re-taken here. A row that was eligible
    // when the screen loaded may not be when the button is pressed.
    const source: WinbackSource = {
      confirmationStatus: order.confirmationStatus,
      rejectionReason: order.rejectionReason,
      rejectedAt: lastRejection?.createdAt ?? null,
      shippedAt: order.shippedAt,
      shippingStatus: order.shippingStatus,
      returnReceivedAt: order.returnReceipt && !nothingCameBack(order.returnReceipt) ? order.returnReceipt.inspectedAt : null,
      returnNothingCameBack: order.returnReceipt ? nothingCameBack(order.returnReceipt) : false,
      deliveryFailureReason: order.deliveryFailureReason,
      replacedByOrderNumber: order.replacedBy?.orderNumber ?? null,
      replacesOrderNumber: order.replaces?.orderNumber ?? null,
      sellingPrice: Number(order.sellingPrice ?? 0),
      discountAmount: Number(order.discountAmount ?? 0),
      createdAt: order.createdAt,
    };
    const verdict = winbackVerdict(source, new Date(), rule);
    if (!verdict.eligible) {
      return { ok: false, status: 409, body: { error: verdict.reason, code: verdict.code } };
    }
    /*
     * AND THE CUSTOMER, NOT ONLY THE ORDER (the owner's amendment): a customer who cancelled two orders or more is not rung again,
     * unless he later placed an order himself and it was delivered (`winback-customer.ts`). Asked here, so the single press and the
     * bulk run refuse alike.
     */
    const customer = (await customerWinbackVerdicts(db, { companyId, storeId }, [order.customerId])).get(order.customerId);
    if (customer && !customer.eligible) {
      return { ok: false, status: 409, body: { error: customer.reason, errorAr: customer.reason, code: customer.code } };
    }
    // What the new order's note says it is winning back: the rejection code it always printed, or — for a parcel
    // that came back, which has no rejection code and printed «(null)» — the return, in words.
    const lostAs = returnedAfterShipping(source) ? returnLabel(order) : order.rejectionReason;

    const ceiling = maxWinbackDiscount(
      {
        sellingPrice: Number(order.sellingPrice ?? 0),
        discountAmount: Number(order.discountAmount ?? 0),
      },
      rule.maxDiscountShare
    );
    // The owner's per-product win-back price (`priced`, computed by the server) is the one discount the ceiling does not stop.
    if (!priced && discount > ceiling) {
      return {
        ok: false,
        status: 400,
        body: {
          error: `أقصى خصمٍ على هذا الطلب ${ceiling} — والمحسوم عليه سابقاً داخلٌ في الحساب`,
          code: 'DISCOUNT_TOO_LARGE',
          maxDiscount: ceiling,
        },
      };
    }

    /**
     * THE GOODS — READ OFF THE ORDER WE ARE TRYING TO WIN BACK.
     *
     * This route created an Order and no `OrderItem` at all: the only one of
     * the six order doors that did not. `assertReadyToShip` refuses a lineless
     * order by name («الطلب بلا أسطر — لا يمكن تجهيزه»), `reserveOrderLines`
     * finds nothing to hold, and the preparation screen has no row to pick —
     * so every win-back offer ever accepted was an order that could never
     * ship. The customer we deliberately went back to win is recorded as
     * having ordered and then receives nothing.
     *
     * WHERE THE LINES COME FROM, and there is no guessing in it. A win-back
     * is this order again at a lower price: the row written below already
     * copies `productId`, `quantity`, `freeQuantity`, `offerId` and the two
     * product snapshots from it. The lines are the same goods, so they are
     * the ORIGINAL ORDER'S OWN `OrderItem` rows — which is exactly what
     * `createReplacement` does for the transfer and the reorder, the two
     * other doors that raise a fresh order against `replacesOrderId`.
     *
     * `unitPrice` IS PER UNIT and is taken as it stands. Measured on this
     * database: ORD-2026-0056 is 2 × 12.50 with `sellingPrice` 25 and
     * `lineTotal` 25 — so `sellingPrice` is the order's SUBTOTAL, not a unit
     * price, and the computation below used to hand it to `computeCod` as a
     * unit price AND multiply it by the quantity again. ORD-2026-0052 (3 ×
     * 12, subtotal 36) would have been won back at 108. That is the same
     * mistake the orders PATCH records fixing — «multiplying a price that is
     * already the line's total by the quantity again» — and it was invisible
     * here because a one-unit order gives the right answer.
     *
     * AN ORDER WITH NO LINES OF ITS OWN still has to be winnable: the single
     * product columns are that order's own record of what was bought, and
     * `OrderLinesCard` already shows them as one line when `items` is empty.
     * The unit price is the subtotal divided ONCE, the same rule every other
     * door applies to a figure that is a total for its quantity.
     */
    const sourceLines = await db.orderItem.findMany({
      where: { orderId: order.id },
      orderBy: { createdAt: 'asc' },
      select: {
        productId: true, productName: true, quantity: true, freeQuantity: true, unitPrice: true,
      },
    });
    const quantity = order.quantity ?? 1;
    const lines = sourceLines.length
      ? sourceLines.map((l) => ({
          productId: l.productId,
          productName: l.productName,
          quantity: l.quantity,
          freeQuantity: l.freeQuantity,
          unitPrice: Number(l.unitPrice),
        }))
      : [
          {
            productId: order.productId,
            productName: order.productNameSnapshot ?? '',
            quantity,
            freeQuantity: order.freeQuantity ?? 0,
            unitPrice: quantity > 0 ? Number(order.sellingPrice ?? 0) / quantity : Number(order.sellingPrice ?? 0),
          },
        ];

    /*
     * UNDER THE STORE'S NEW RULES: one of the product's own offers, at the server's price — the one the new order is first written on.
     * She picks among all of them on her card before she may confirm.
     */
    let offered: AllowedOffer | null = null;
    let offeredUnitCost = 0;
    if (policy) {
      if (new Set(lines.map((l) => l.productId)).size !== 1) return refusal(409, 'MIXED_PRODUCTS', 'الطلب فيه أكتر من منتج');
      const productId = lines[0].productId;
      const lostCost = order.estimatedCostOfGoods;
      const original = {
        estimatedCostOfGoods: lostCost,
        quantity,
        freeQuantity: order.freeQuantity,
        items: sourceLines,
      };
      const catalogue = order.storeId
        ? await readWinbackProductOffers(db, { companyId, storeId: order.storeId, productIds: [productId], minorUnit: country.minorUnit })
        : null;
      // An offer has no currency of its own: it is the store's. An order in another one is not priced from it.
      if (country.currencyCode && order.currency !== country.currencyCode) return refusal(409, 'CURRENCY_MISMATCH', 'عملة الطلب غير عملة عروض المتجر.');
      const figure = (await fixedCostsOf(db, companyId, [productId])).get(productId);
      offeredUnitCost = winbackUnitCost(figure, Number(order.estimatedCostOfGoods ?? 0), originalUnits(original)).unit;
      const allowed = allowedWinbackOffers({
        offers: catalogue?.offers.get(productId) ?? [],
        discounts: policy.discounts,
        pricing: pricingOf(policy, order.rejectionReason),
        minorUnit: country.minorUnit,
        unitCost: offeredUnitCost,
      });
      offered = pickInitialOffer(allowed, { offerId: order.offerId, units: originalUnits(original) });
      if (!offered) return refusal(409, 'NO_WINBACK_OFFER', NO_WINBACK_OFFER_AR);
    }

    // A price the server set (the owner's 1-or-3, or an offer of the product) is the order's whole price: no discount rides on it.
    const serverPrice = offered ? offered.price : priced?.price;
    const carried = Number(order.discountAmount ?? 0);
    // The win-back price is the order's TOTAL with the delivery inside it: the new order says so, so the shipment adds nothing on top.
    // An offer says for itself whether the delivery is inside its price.
    const includesDelivery = offered ? offered.deliveryIncluded : priced ? true : (order.priceIncludesDelivery ?? false);
    /*
     * THE OWNER'S TWO OPTIONS (his ruling 25/11, «1 modified») — ORDER CREATION CHANGES HERE ON HIS WORD, for the bulk run only.
     *
     * A priced offer is not the cancelled order's goods at a discount any more: it is ONE line of the same product, at 1 or 3 pieces
     * (three in all, no gift), whose total is the configured price — whatever quantity the cancelled order had. The unit price is the
     * total shared over the pieces; the money still goes through `computeCod` below, with no discount. A typed offer (the single
     * press) is exactly what it was: the copied lines and the discount on them.
     */
    if (priced && new Set(lines.map((l) => l.productId)).size !== 1) {
      return { ok: false, status: 409, body: { error: 'الطلب فيه أكتر من منتج', errorAr: 'الطلب فيه أكتر من منتج', code: 'MIXED_PRODUCTS' } };
    }
    const goods = offered
      ? [{ productId: lines[0].productId, productName: lines[0].productName, quantity: offered.quantity, freeQuantity: offered.freeQuantity, unitPrice: offered.price / offered.quantity }]
      : priced
        ? [{ productId: lines[0].productId, productName: lines[0].productName, quantity: priced.pieces, freeQuantity: 0, unitPrice: priced.price / priced.pieces }]
        : lines;
    if (serverPrice !== undefined) discount = 0;
    // The discount is the WHOLE of it, not a second helping on top of what
    // came off before — the ceiling above already subtracted the old one.
    // A priced offer carries none: its price IS its total.
    const totalDiscount = serverPrice !== undefined ? 0 : carried + discount;
    /*
     * THROUGH THE ONE DOOR, NOT A FORMULA OF ITS OWN.
     *
     * This was `Math.max(0, unit * quantity - totalDiscount)` — the COD
     * computed a second time, by hand, in a route nobody thinks of as a
     * money route. Three things it got wrong and `computeCod` does not:
     * it rounded nowhere, so a Jordanian order carried a float; it ignored
     * `priceIncludesDelivery`, which the row below faithfully copies and
     * which decides whether a fee is inside the price or on top of it; and
     * it clamped a negative to zero instead of clamping the DISCOUNT to the
     * subtotal, which is where the clamp belongs.
     *
     * «If the same figure is computed in two different places in the code,
     * that is a defect even when the two agree today.»
     */
    const money = computeCod({
      lines: goods.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPrice })),
      discount: totalDiscount,
      deliveryFee: 0,
      priceIncludesDelivery: includesDelivery,
      minorUnit: country.minorUnit,
    });
    const totalAmount = money.cod;
    // The bulk run's promise, held where the money is made: the new order's total IS the owner's price, to the minor unit.
    if (serverPrice !== undefined && totalAmount !== roundMinor(serverPrice, country.minorUnit)) {
      return { ok: false, status: 409, body: { error: 'تعذّر الوصول لسعر الاسترجاع على هالطلب', errorAr: 'تعذّر الوصول لسعر الاسترجاع على هالطلب', code: 'PRICE_MISMATCH' } };
    }

    /*
     * WHAT THE GOODS COST — THE OWNER'S FIGURES WHEN EVERY LINE HAS ONE, ELSE THE CANCELLED ORDER'S COST (3/11: «صلّحهن»).
     *
     * A win-back is the cancelled order again, and it used to carry that order's cost as it stood — so a fixed cost an admin set
     * after the original was written was ignored until the parcel was delivered (RV575). Now, when EVERY line has a figure, the
     * cost is Σ figure × units (the gift included) — what any door writes today. Otherwise the copied cost stays exactly as it
     * was: a mixed order's cost already holds the figure's money (the doors write it since Stage 2), and sharing it out by units
     * would move money between lines (the money review of #175, B1). Cost only — the price, the total and the lines above are
     * computed before this and do not read it.
     */
    const figures = await fixedCostsOf(db, companyId, [...new Set(lines.map((l) => l.productId))]);
    // A priced offer is NEW goods (1 or 3 pieces, not the cancelled order's): costed for ITS OWN pieces (`winbackUnitCost`) — the owner's
    // fixed figure per piece, else the cancelled order's own cost over its own pieces — × the new pieces. A typed offer keeps the copy rule.
    // An offer of the product is new goods too: its own pieces, paid and free, at the same per-piece cost.
    const estimatedCostOfGoods = offered
      ? roundMinor(offeredUnitCost * offered.units, country.minorUnit)
      : priced
        ? roundMinor(
            winbackUnitCost(figures.get(goods[0].productId), Number(order.estimatedCostOfGoods ?? 0), lines.reduce((n, l) => n + l.quantity + (l.freeQuantity ?? 0), 0)).unit * priced.pieces,
            country.minorUnit
          )
        : costWhenEveryLineHasAFigure(
            lines.map((l) => ({ productId: l.productId, units: l.quantity + (l.freeQuantity ?? 0) })),
            figures,
            country.minorUnit
          ) ?? order.estimatedCostOfGoods;
    // The owner's price never sells the goods below what they cost (the F12 review): refused on the row, nothing written.
    // (An offer discounted under its cost never reaches here — `allowedWinbackOffers` leaves it out.)
    if (priced && totalAmount < estimatedCostOfGoods) {
      return { ok: false, status: 409, body: { error: 'سعر الاسترجاع أقل من تكلفة البضاعة', errorAr: 'سعر الاسترجاع أقل من تكلفة البضاعة', code: 'PRICE_BELOW_COST' } };
    }

    // What the new rules keep on the order: why it was lost and its product. No price — the server prices each time it is asked.
    const terms: WinbackTerms | null = offered
      ? { v: 1, reason: order.rejectionReason ?? null, returned: returnedAfterShipping(source), productId: goods[0].productId, selected: null }
      : null;
    const offeredAs = offered ? `على عرض «${offered.name}» بسعر ${offered.price}` : `بخصم ${discount}`;

    /**
     * THE ORDER NUMBER RETRIES HERE TOO, which it could not before.
     *
     * The attempt was the literal `0`, and nothing caught a P2002 — so two
     * orders created in the same second raced for one number and the loser
     * handed a raw Prisma conflict to whoever pressed «اعرض استرجاعاً».
     * `nextOrderNumber` takes an attempt precisely so the retry asks for
     * the NEXT number instead of the same one again, and a constant 0 asks
     * for the same one forever.
     *
     * Four of the six order doors already looped this way; this was the
     * fifth, found by the walk in `an-order-and-its-lines-are-one-write`
     * rather than by reading — a guard that counted ARGUMENTS was happy
     * with `0`, which is the lesson: an argument is not an attempt.
     */
    const now = new Date();
    const created = await db.$transaction(async (tx) => {
      // The first thing the transaction does: one open win-back per customer, or nothing is written.
      await refuseASecondWinback(tx, { companyId, storeId: order.storeId, customerId: order.customerId, phones: [order.customer?.phone, order.customer?.altPhone] });
      let fresh: { id: string; orderNumber: string } | null = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const prefix = orderPrefixOf(order.store?.orderPrefix, country.orderPrefix);
          const refs = await orderRefFields(tx, companyId, prefix, attempt, now);
          fresh = await tx.order.create({
        data: {
          companyId,
          countryId: order.countryId,
          storeId: order.storeId,
          regionId: order.regionId,
          ...refs,
          replacesOrderId: order.id,
          customerId: order.customerId,
          productId: order.productId,
          // The cancelled order's offer was for ITS quantity; a priced offer is one of the owner's two options, not that offer.
          offerId: offered ? offered.offerId : priced ? null : order.offerId,
          quantity: offered ? offered.quantity : priced ? priced.pieces : quantity,
          freeQuantity: offered ? offered.freeQuantity : priced ? 0 : order.freeQuantity,
          // The subtotal of the lines written below, so the row and its own
          // lines can never disagree — the same column the orders PATCH and
          // `createReplacement` write from `money.subtotal`.
          sellingPrice: money.subtotal,
          discountAmount: totalDiscount,
          shippingCost: 0,
          totalAmount,
          currency: order.currency,
          priceIncludesDelivery: includesDelivery,
          productNameSnapshot: order.productNameSnapshot,
          productImageSnapshot: order.productImageSnapshot,
          moderatorId: order.moderatorId,
          // Who made the offer — the account that ENTERED this order (RV8). The ORIGINAL's creator is not copied.
          createdById: user.id,
          estimatedCostOfGoods,
          // F12: a bulk-run order is born a win-back order — out of the general pull until it is on a list (`handToList`).
          // Under the new rules every win-back is born so: it goes to a private list, never the pool.
          ...(priced || offered ? { winbackListAt: now } : {}),
          ...(terms ? { winbackTerms: terms as unknown as Prisma.InputJsonValue } : {}),
          // Straight into the pool, held by nobody: whoever is free calls it,
          // and it is an ordinary new order from there on. No second queue.
          status: 'NEW',
          confirmationStatus: 'NEW',
          shippingStatus: 'NOT_READY',
          settlementStatus: 'NOT_APPLICABLE',
          source: order.source,
          customerNotes: order.customerNotes,
          internalNotes: `${WINBACK_NOTE_LEAD}${order.orderNumber} (${lostAs}) ${offeredAs}${note ? ` — ${note}` : ''}`,
          version: 1,
        },
        select: { id: true, orderNumber: true },
          });
          break;
        } catch (e: unknown) {
          if ((e as { code?: string })?.code === 'P2002' && attempt < 4) continue;
          throw e;
        }
      }
      if (!fresh) throw new Error('Failed to generate a unique order number');

      /**
       * AND ITS LINES, IN THE SAME TRANSACTION AS THE ORDER.
       *
       * Inside the transaction because an order that exists without its
       * lines is precisely the defect this closes — a half-written order
       * must not survive a failure here.
       *
       * The shares and the line totals are `computeCod`'s own allocation, as
       * `POST /api/orders` and `createPublicOrder` write them: a partial
       * return refunds the wrong amount when a line carries a share it
       * worked out for itself.
       *
       * NOTHING IS RESERVED HERE, and that is the rule rather than an
       * omission. This order enters at NEW, and stock is held when it is
       * CONFIRMED — `reserveOrderLines` in `PATCH /api/orders/[id]/
       * confirmation`. The replacement path reserves at creation because it
       * is born CONFIRMED with a customer already waiting on a parcel; a
       * win-back offer nobody has accepted yet must not hold goods.
       */
      await tx.orderItem.createMany({
        data: goods.map((l, i) => ({
          companyId,
          orderId: fresh.id,
          productId: l.productId,
          productName: l.productName,
          quantity: l.quantity,
          freeQuantity: l.freeQuantity,
          unitPrice: l.unitPrice,
          discountShare: money.discountShares[i] ?? 0,
          lineTotal: money.lineTotals[i] ?? 0,
          addedById: user.id,
          addedStage: 'INTAKE',
        })),
      });

      return fresh;
    }).catch((error: unknown) => {
      if (error instanceof WinbackAlreadyOpen) return null;
      throw error;
    });
    if (!created) return refusal(409, 'WINBACK_ALREADY_OPEN', WINBACK_ALREADY_OPEN_AR);

    await db.orderNote.create({
      data: {
        companyId,
        orderId: order.id,
        authorId: user.id,
        kind: 'internal',
        body: `عُرض استرجاعٌ ${offeredAs} — الطلب الجديد ${created.orderNumber}`,
      },
    });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'WINBACK_OFFERED',
      entity: 'Order',
      entityId: order.id,
      previousData: { rejectionReason: order.rejectionReason },
      newData: {
        newOrderId: created.id,
        newOrderNumber: created.orderNumber,
        discount,
        by: user.name,
        ...(priced ? { winbackPrice: priced.price } : {}),
        ...(offered ? { winbackPrice: offered.price, offerId: offered.offerId } : {}),
      },
    });

    return { ok: true, status: 200, body: { success: true, order: created }, storeId: order.storeId ?? null, offer: offered };
  }
}
