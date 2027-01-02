import { roundMinor } from '../money';

/**
 * THE COURIER STATEMENT'S MONEY, AS THE ERP IS TOLD OF IT (S30) — the pure half: figures in whole minor units, the three payloads and their keys. No database, no clock.
 *
 *   statement.matched          the first time no line of a statement is left undecided: the orders that carry money (their collected and fee, their delivered pieces) and the total
 *   statement.order_corrected  a later change to one order's figures (a decision changed, a partial delivery, «صلّح الطلب»): the NEW figures; the ERP posts the difference and never rewrites the first
 *   collection.recorded        a hand collection of one order into an ERP wallet (the collect door)
 *
 * MONEY IS NEVER RECOMPUTED HERE. The figures are the ones the settlement already holds on the match row — `statementAmount` (the NET the courier hands over) and `statementFee` — and the GROSS
 * is net + fee exactly as the close writes it onto the order (`amountOf` in statement-close). Here they are only moved into whole minor units so that the contract's rule (the statement's `total`
 * is the sum of its orders' `collected − courier_fee`) holds to the last digit whatever the floats say: every figure is rounded ONCE to the currency's minor unit and everything after is integer.
 *
 * Nothing about a customer is read or written: ids, amounts, a currency, a day, and per line the ERP's own item key and the pieces. `pii-guard.ts` reads every payload before it is staged.
 */

export const MATCHED = 'statement.matched' as const;
export const CORRECTED = 'statement.order_corrected' as const;
export const COLLECTED = 'collection.recorded' as const;
export const APPROVED = 'statement.approved' as const;

/** Whole minor units of a figure (`12.5` at 3 digits → 12500). Rounded once, half away from zero, like every other money figure here (`roundMinor`). */
export function toMinor(value: number | string | { toString(): string } | null | undefined, minorUnit: number): number {
  const digits = Math.max(0, Math.min(6, Math.trunc(minorUnit)));
  return Math.round(roundMinor(Number(value ?? 0), digits) * 10 ** digits);
}

/** A decimal as the contract writes it: text with the currency's own digits, never a JSON number. */
export function decimalOfMinor(minor: number, minorUnit: number): string {
  const digits = Math.max(0, Math.min(6, Math.trunc(minorUnit)));
  const text = (minor / 10 ** digits).toFixed(digits);
  return /^-0(\.0+)?$/.test(text) ? text.slice(1) : text;
}

/** One piece-bearing line of an order, as the contract keys it. */
export interface FigureLine {
  orderItemId: string;
  itemKey: string;
  variantKey: string;
  deliveredPieces: number;
}

/** One order's money on a statement, in whole minor units. */
export interface OrderFigure {
  orderId: string;
  collected: number;
  fee: number;
  lines: FigureLine[];
}

const byLine = (a: FigureLine, b: FigureLine) =>
  a.orderItemId < b.orderItemId ? -1 : a.orderItemId > b.orderItemId ? 1 : a.variantKey < b.variantKey ? -1 : a.variantKey > b.variantKey ? 1 : 0;

/** The contract's per-order object (`orders[]` of `statement.matched`, and the body of `statement.order_corrected` beside the ids). Lines are in one fixed order. */
export function orderData(f: OrderFigure, minorUnit: number) {
  return {
    order_id: f.orderId,
    collected: decimalOfMinor(f.collected, minorUnit),
    courier_fee: decimalOfMinor(f.fee, minorUnit),
    lines: [...f.lines].sort(byLine).map((l) => ({ order_item_id: l.orderItemId, item_key: l.itemKey, variant_key: l.variantKey, delivered_pieces: l.deliveredPieces })),
  };
}

export interface MatchedFact {
  statementId: string;
  storeId: string;
  courierCode: string;
  courierName: string;
  currency: string;
  minorUnit: number;
  orders: OrderFigure[];
}

/** `statement.matched`. `total` is the sum of the orders' `collected − courier_fee`, in whole minor units, so the ERP's check holds exactly. */
export function matchedData(f: MatchedFact): Record<string, unknown> {
  const orders = [...f.orders].sort((a, b) => (a.orderId < b.orderId ? -1 : a.orderId > b.orderId ? 1 : 0));
  const total = orders.reduce((sum, o) => sum + (o.collected - o.fee), 0);
  return {
    statement_id: f.statementId,
    store_id: f.storeId,
    courier_code: f.courierCode,
    courier_name: f.courierName,
    currency: f.currency.trim().toUpperCase(),
    total: decimalOfMinor(total, f.minorUnit),
    orders: orders.map((o) => orderData(o, f.minorUnit)),
  };
}

/** `statement.order_corrected`: the order's NEW figures, whole (the ERP posts the difference to what it already holds). */
export function correctedData(statementId: string, f: OrderFigure, minorUnit: number): Record<string, unknown> {
  return { statement_id: statementId, ...orderData(f, minorUnit) };
}

/** Do two told figures say the same thing? Compared as the contract writes them, so a re-ordered line list is the same figure. */
export function sameFigure(a: ReturnType<typeof orderData>, b: ReturnType<typeof orderData>): boolean {
  return JSON.stringify({ c: a.collected, f: a.courier_fee, l: a.lines }) === JSON.stringify({ c: b.collected, f: b.courier_fee, l: b.lines });
}

/** The figure of an order the statement no longer carries money for: nothing collected, nothing kept, and every line it told at no pieces. */
export function zeroOf(told: ReturnType<typeof orderData>): ReturnType<typeof orderData> {
  return { order_id: told.order_id, collected: decimalOfMinor(0, decimalDigits(told.collected)), courier_fee: decimalOfMinor(0, decimalDigits(told.courier_fee)), lines: told.lines.map((l) => ({ ...l, delivered_pieces: 0 })) };
}
function decimalDigits(text: string): number {
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** Per company, once per statement. */
export const matchedKey = (companyId: string, statementId: string) => `${companyId}:${MATCHED}:${statementId}`;
/** Per company, per statement and order, numbered: the n-th correction of the same order is its own fact, a repeat of the n-th is the unique key's refusal, never a second event. */
export const correctedKey = (companyId: string, statementId: string, orderId: string, n: number) => `${companyId}:${CORRECTED}:${statementId}:${orderId}:${n}`;
/** Per company, once per order (an order is collected once: the hand door claims it SETTLED). */
export const collectedKey = (companyId: string, orderId: string) => `${companyId}:${COLLECTED}:${orderId}`;

export interface CollectionFact {
  orderId: string;
  storeId: string;
  walletId: string;
  /** whole minor units */
  amount: number;
  currency: string;
  minorUnit: number;
  day: string;
  lines: FigureLine[];
}

/** `collection.recorded` — one per order. */
export function collectionData(f: CollectionFact): Record<string, unknown> {
  return {
    order_id: f.orderId,
    store_id: f.storeId,
    wallet_id: f.walletId,
    amount: decimalOfMinor(f.amount, f.minorUnit),
    currency: f.currency.trim().toUpperCase(),
    occurred_on: f.day,
    lines: orderData({ orderId: f.orderId, collected: 0, fee: 0, lines: f.lines }, f.minorUnit).lines,
  };
}

/** Per company, once per statement: an approval is one act, and a second press is refused before it could say it twice. */
export const approvedKey = (companyId: string, statementId: string) => `${companyId}:${APPROVED}:${statementId}`;

/** The one word the ERP is told about a gap a person explained. The explanation itself is free text (it may name anybody) and never leaves the order system. */
export const GAP_EXPLAINED_CODE = 'EXPLAINED';

export interface ApprovedReceipt {
  receiptId: string;
  /** the ERP's wallet id */
  walletId: string;
  /** whole minor units of the receipt's own currency */
  amount: number;
  currency: string;
  minorUnit: number;
  day: string;
}

/**
 * What the approval says about the statement itself (the owner's order of 2/1/2027) — all OPTIONAL in the contract (`oms-erp.v1`: an optional field is v1,
 * anything else is v2 beside it): the statement's own number, the store, the courier, the currency and the AMOUNT DUE (the statement's claimed total, in its
 * currency and minor unit) — so the ERP can show the statement and take the receipt on its own screen, with no call back.
 */
export interface ApprovedHeader {
  statementNumber: string;
  storeId: string;
  courierCode: string;
  courierName: string;
  currency: string;
  /** whole minor units of the statement's currency */
  amountDue: number;
  minorUnit: number;
}

/**
 * `statement.approved`: the receipts (each with the ERP wallet it landed in), the gap and whether a person explained it. The statement's orders and total travel in `statement.matched`,
 * told before it in the same transaction when it had not been told yet — so this fact carries only what the approval itself decided.
 *
 * With a `header` (the approval always gives one since 2/1/2027) the fact also carries `statement_number`, `store_id`, `courier_code`, `courier_name`, `currency`, `amount_due` and
 * `receipt`: `"pending"` when NO receipt was entered (the ERP records how the money was received, and then the gap is the ERP's to say — it is sent as zero and not explained),
 * `"received"` otherwise. Without a header nothing beyond the original fields is written (the contract's first shape, byte for byte).
 */
export function approvedData(f: {
  statementId: string; receipts: ApprovedReceipt[]; gap: number; gapMinorUnit: number; explained: boolean; header?: ApprovedHeader;
}): Record<string, unknown> {
  const receipts = [...f.receipts].sort((a, b) => (a.receiptId < b.receiptId ? -1 : a.receiptId > b.receiptId ? 1 : 0));
  const pending = receipts.length === 0;
  return {
    statement_id: f.statementId,
    receipts: receipts.map((r) => ({
      receipt_id: r.receiptId,
      wallet_id: r.walletId,
      amount: decimalOfMinor(r.amount, r.minorUnit),
      currency: r.currency.trim().toUpperCase(),
      occurred_on: r.day,
    })),
    gap: decimalOfMinor(f.header && pending ? 0 : f.gap, f.gapMinorUnit),
    gap_explanation_code: f.explained && !(f.header && pending) ? GAP_EXPLAINED_CODE : null,
    ...(f.header
      ? {
          statement_number: f.header.statementNumber,
          store_id: f.header.storeId,
          courier_code: f.header.courierCode,
          courier_name: f.header.courierName,
          currency: f.header.currency.trim().toUpperCase(),
          amount_due: decimalOfMinor(f.header.amountDue, f.header.minorUnit),
          receipt: pending ? 'pending' : 'received',
        }
      : {}),
  };
}
