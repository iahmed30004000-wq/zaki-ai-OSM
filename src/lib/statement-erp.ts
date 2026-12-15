import type { Prisma } from '@prisma/client';
import { db } from './db';
import { zonedParts } from './business-calendar';
import { moneyModeOf } from './erp/money-mode';
import { erpLinkSwitch } from './erp/switch';
import { pokeErp, recordErpEvent, type OutboxClient } from './erp/outbox';
import { minorUnitFor } from './currencies';
import {
  APPROVED, CORRECTED, MATCHED, approvedData, approvedKey, collectedKey, collectionData, correctedData, correctedKey, matchedData, matchedKey, orderData, sameFigure, toMinor, zeroOf,
  type ApprovedReceipt, type FigureLine, type OrderFigure,
} from './erp/statement-money';
import { isManualDraftHash } from './manual-statement-rules';
import { openLineWhere } from './statement-open-lines';

/**
 * THE COURIER STATEMENT'S MONEY, TOLD TO THE ERP (S30) — the reading half. The payloads are built in `erp/statement-money.ts`; here the figures are READ from what the settlement already
 * holds (the match rows, the order's lines) and handed to the outbox.
 *
 *   OFF     none of this runs past one read of the country's switch: every door answers and writes exactly what it always did.
 *   SHADOW  the doors do what they always did AND these facts are written to the outbox.
 *   ON      the same facts (the ERP wallet is the only wallet; the approval's own wallet movement is the second half of S30 and is refused for an ON country until its migration lands).
 *
 * WHEN. After a door's own transaction committed, never inside it and never able to fail it (the pattern of `erp/announce.ts`): a fact lost to a crash in between is told by the next door
 * that touches the statement (every door asks again, and an unchanged fact is silence). Each fact is built under the company's outbox lock (`recordErpEvent` with `build`), so two doors
 * at once tell it once, in order, and the later one reads the later state.
 *
 *   · `statement.matched` — once per statement, when it has rows and none of them is still a question (`openLineWhere`, the one rule the approval waits on). The key carries the company and
 *     the statement; a second ask finds the key and says nothing. A re-run of the matching on a statement already told says nothing either.
 *   · `statement.order_corrected` — once per CHANGE of an order's told figures (its collected, its fee, its delivered pieces), numbered per order; an unchanged order says nothing.
 *
 * WHICH ORDERS CARRY MONEY: the rows the close settles (`settleStatement`) — MATCHED, and MISMATCHED answered «اعتُمد رقم الشركة» — with a positive NET. A line at zero or below (a parcel
 * that came back, the company's return fee) carries none. «رقمنا هو المعتمد» is a claim on the company, not income, and a row nobody answered holds the statement back from being matched at all.
 * collected = net + fee (the gross, as the close writes it on the order); courier_fee = the line's fee.
 *
 * WHAT IS NOT TOLD: an order whose goods the ERP cannot key — a product with no ERP item, a variant piece with no ERP variant, variant pieces that do not add up to the line — would be told
 * to the ERP without the pieces its income is split by. The whole fact waits (nothing is written) until the order is linked; the next door asks again.
 */

type Tx = Prisma.TransactionClient;

interface Ctx {
  companyId: string;
  statementId: string;
  storeId: string;
  courierCode: string;
  courierName: string;
  currency: string;
  minorUnit: number;
}

/** A fact already in the outbox (staged or numbered) under this key — its payload, or null. */
async function eventByKey(tx: OutboxClient, companyId: string, key: string): Promise<Record<string, unknown> | null> {
  const rows = await tx.$queryRaw<{ payload: Record<string, unknown> }[]>`
    SELECT "payload" FROM "erp_outbox" WHERE "company_id" = ${companyId} AND "key" = ${key}
    UNION ALL
    SELECT "payload" FROM "erp_outbox_pending" WHERE "company_id" = ${companyId} AND "key" = ${key}
    LIMIT 1`;
  return rows[0]?.payload ?? null;
}

/**
 * The lines of orders as the contract keys them: the ERP item of the product, the ERP variant of the piece, and the pieces that reached the customer —
 * `deliveredQty` when a partial delivery recorded one, else the whole line (the rule `shadow-deliver` uses, so the stock and the money speak of the same pieces).
 * A line with variants is spread over them in variant-key order, filling each in turn (the counter's own order). Returns the orders that cannot be keyed.
 */
export async function readOrderLines(tx: Tx, companyId: string, orderIds: string[]): Promise<{ lines: Map<string, FigureLine[]>; unkeyed: Set<string> }> {
  const lines = new Map<string, FigureLine[]>();
  const unkeyed = new Set<string>();
  if (orderIds.length === 0) return { lines, unkeyed };
  const [items, addOns] = await Promise.all([
    tx.orderItem.findMany({
      where: { companyId, orderId: { in: orderIds } },
      orderBy: { id: 'asc' },
      select: {
        id: true, orderId: true, quantity: true, freeQuantity: true, deliveredQty: true,
        product: { select: { erpItemId: true } },
        variants: { select: { quantity: true, freeQuantity: true, variant: { select: { erpVariantId: true } } } },
      },
    }),
    tx.orderAddOn.findMany({ where: { companyId, orderId: { in: orderIds } }, orderBy: { id: 'asc' }, select: { id: true, orderId: true, quantity: true, product: { select: { erpItemId: true } } } }),
  ]);
  const push = (orderId: string, l: FigureLine) => lines.set(orderId, [...(lines.get(orderId) ?? []), l]);
  for (const id of orderIds) lines.set(id, []);
  for (const it of items) {
    const whole = it.quantity + it.freeQuantity;
    let left = Math.max(0, Math.min(whole, it.deliveredQty ?? whole));
    const itemKey = it.product?.erpItemId ?? '';
    if (it.variants.length === 0) {
      if (left > 0 && !itemKey) unkeyed.add(it.orderId);
      else if (itemKey) push(it.orderId, { orderItemId: it.id, itemKey, variantKey: '', deliveredPieces: left });
      continue;
    }
    const pieces = it.variants.map((v) => ({ qty: v.quantity + v.freeQuantity, variantKey: v.variant?.erpVariantId ?? '' }));
    if (pieces.reduce((s, p) => s + p.qty, 0) !== whole || (left > 0 && (!itemKey || pieces.some((p) => !p.variantKey)))) {
      unkeyed.add(it.orderId);
      continue;
    }
    if (!itemKey) continue; // nothing delivered on a line of a product the ERP does not know: no pieces to split by
    for (const p of [...pieces].sort((a, b) => (a.variantKey < b.variantKey ? -1 : a.variantKey > b.variantKey ? 1 : 0))) {
      const take = Math.min(p.qty, left);
      left -= take;
      if (take === 0 && !p.variantKey) continue; // a piece nothing was delivered of and the ERP has no variant for: no line to key
      push(it.orderId, { orderItemId: it.id, itemKey, variantKey: p.variantKey, deliveredPieces: take });
    }
  }
  for (const a of addOns) {
    const itemKey = a.product?.erpItemId ?? '';
    if (itemKey) push(a.orderId, { orderItemId: a.id, itemKey, variantKey: '', deliveredPieces: Math.max(0, a.quantity) });
    else if (a.quantity > 0) unkeyed.add(a.orderId);
  }
  return { lines, unkeyed };
}

/** The orders of the statement that carry money, as figures; the orders it names at all; the ones that cannot be keyed yet. */
async function readFigures(tx: Tx, ctx: Ctx, only?: string[]): Promise<{ carries: Map<string, OrderFigure>; named: Set<string>; blocked: Set<string> }> {
  const rows = await tx.settlementMatch.findMany({
    where: { statementId: ctx.statementId, companyId: ctx.companyId, orderId: only ? { in: only } : { not: null } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { orderId: true, result: true, resolution: true, statementAmount: true, statementFee: true },
  });
  const named = new Set<string>();
  const money = new Map<string, { collected: number; fee: number }>();
  for (const r of rows) {
    const orderId = r.orderId as string;
    if (named.has(orderId)) continue; // an order two rows name is carried by the first, as the close does
    named.add(orderId);
    const settles = r.result === 'MATCHED' || (r.result === 'MISMATCHED' && r.resolution === 'ACCEPTED_COURIER');
    const net = toMinor(r.statementAmount, ctx.minorUnit);
    if (!settles || net <= 0) continue;
    const fee = toMinor(r.statementFee, ctx.minorUnit);
    money.set(orderId, { collected: net + fee, fee });
  }
  const { lines, unkeyed } = await readOrderLines(tx, ctx.companyId, [...money.keys()]);
  const carries = new Map<string, OrderFigure>();
  const blocked = new Set<string>();
  for (const [orderId, m] of money) {
    if (unkeyed.has(orderId)) blocked.add(orderId);
    else carries.set(orderId, { orderId, collected: m.collected, fee: m.fee, lines: lines.get(orderId) ?? [] });
  }
  return { carries, named, blocked };
}

async function buildMatched(tx: Tx, ctx: Ctx): Promise<Record<string, unknown> | null> {
  if (await eventByKey(tx, ctx.companyId, matchedKey(ctx.companyId, ctx.statementId))) return null; // told once, never again
  const st = await tx.courierStatement.findFirst({ where: { id: ctx.statementId, companyId: ctx.companyId }, select: { fileHash: true } });
  if (!st || isManualDraftHash(st.fileHash)) return null; // an open draft is still being gathered
  const [rows, open] = await Promise.all([
    tx.settlementMatch.count({ where: { statementId: ctx.statementId, companyId: ctx.companyId } }),
    tx.settlementMatch.count({ where: { statementId: ctx.statementId, companyId: ctx.companyId, ...openLineWhere() } }),
  ]);
  if (rows === 0 || open > 0) return null;
  const { carries, blocked } = await readFigures(tx, ctx);
  if (blocked.size > 0) return null;
  return matchedData({
    statementId: ctx.statementId, storeId: ctx.storeId, courierCode: ctx.courierCode, courierName: ctx.courierName,
    currency: ctx.currency, minorUnit: ctx.minorUnit, orders: [...carries.values()],
  });
}

/** What the ERP was last told about this order on this statement: the n-th correction, else the matched fact's own entry, else nothing. */
async function lastTold(tx: Tx, ctx: Ctx, orderId: string): Promise<{ figure: ReturnType<typeof orderData>; n: number } | null> {
  let n = 0;
  let last: Record<string, unknown> | null = null;
  for (; n < 500; n++) {
    const found = await eventByKey(tx, ctx.companyId, correctedKey(ctx.companyId, ctx.statementId, orderId, n + 1));
    if (!found) break;
    last = found;
  }
  if (last) return { figure: last as unknown as ReturnType<typeof orderData>, n };
  const matched = await eventByKey(tx, ctx.companyId, matchedKey(ctx.companyId, ctx.statementId));
  const entry = ((matched?.orders as ReturnType<typeof orderData>[] | undefined) ?? []).find((o) => o.order_id === orderId);
  return entry ? { figure: entry, n: 0 } : null;
}

async function buildCorrected(tx: Tx, ctx: Ctx, orderId: string, counted: { n: number }): Promise<Record<string, unknown> | null> {
  // an order is corrected only against what the ERP already holds: before the matched fact there is nothing to correct (the matched fact will carry the figures as they are then)
  if (!(await eventByKey(tx, ctx.companyId, matchedKey(ctx.companyId, ctx.statementId)))) return null;
  const told = await lastTold(tx, ctx, orderId);
  const { carries, blocked } = await readFigures(tx, ctx, [orderId]);
  if (blocked.has(orderId)) return null;
  const current = carries.get(orderId);
  let now: ReturnType<typeof orderData>;
  if (current) now = orderData(current, ctx.minorUnit);
  else if (told) now = zeroOf(told.figure);
  else return null;
  if (told && sameFigure(told.figure, now)) return null;
  counted.n = (told?.n ?? 0) + 1;
  return correctedData(ctx.statementId, { orderId, collected: toMinor(now.collected, ctx.minorUnit), fee: toMinor(now.courier_fee, ctx.minorUnit), lines: now.lines.map((l) => ({ orderItemId: l.order_item_id, itemKey: l.item_key, variantKey: l.variant_key, deliveredPieces: l.delivered_pieces })) }, ctx.minorUnit);
}

async function contextOf(companyId: string, statementId: string): Promise<Ctx | null> {
  const st = await db.courierStatement.findFirst({ where: { id: statementId, companyId }, select: { storeId: true, currencyCode: true, deliveryProviderId: true } });
  if (!st) return null;
  const [store, courier] = await Promise.all([
    db.store.findFirst({ where: { id: st.storeId, companyId }, select: { id: true, country: { select: { minorUnit: true } } } }),
    db.deliveryProvider.findFirst({ where: { id: st.deliveryProviderId, companyId }, select: { code: true, name: true } }),
  ]);
  if (!store || !courier) return null;
  return { companyId, statementId, storeId: store.id, courierCode: courier.code, courierName: courier.name, currency: st.currencyCode, minorUnit: store.country.minorUnit };
}

/** Is this country's money swap on (SHADOW or ON) and the company's link on? One read each; false on anything unreadable. */
async function swapIsOn(companyId: string, countryId: string | null | undefined): Promise<boolean> {
  if ((await moneyModeOf(db, countryId)) === 'OFF') return false;
  return erpLinkSwitch(db, companyId);
}

/**
 * Called by every door that changes what a statement says, after its own transaction committed. Tells `statement.matched` the first time nothing is left undecided, and
 * `statement.order_corrected` for each of `orderIds` (all the statement's orders when omitted) whose figures are no longer what the ERP was told. Never throws.
 */
export async function announceStatementMoney(p: { companyId: string; countryId: string | null | undefined; statementId: string; orderIds?: string[] }): Promise<void> {
  try {
    if (!(await swapIsOn(p.companyId, p.countryId))) return;
    const ctx = await contextOf(p.companyId, p.statementId);
    if (!ctx) return;
    let wrote = 0;
    if ((await recordErpEvent(db, { companyId: ctx.companyId, type: MATCHED, key: matchedKey(ctx.companyId, ctx.statementId), build: (tx) => buildMatched(tx, ctx) })) !== null) {
      // told just now, with the figures as they stand: no order can differ from it yet
      await pokeErp(ctx.companyId);
      return;
    }
    // a statement the ERP was never told about has nothing to correct (one read, not one locked transaction per order)
    if (!(await eventByKey(db, ctx.companyId, matchedKey(ctx.companyId, ctx.statementId)))) return;
    let orderIds = p.orderIds;
    if (!orderIds) {
      const rows = await db.settlementMatch.findMany({ where: { statementId: ctx.statementId, companyId: ctx.companyId, orderId: { not: null } }, select: { orderId: true } });
      orderIds = [...new Set(rows.map((r) => r.orderId as string))];
    }
    for (const orderId of orderIds) {
      const counted = { n: 1 };
      const seq = await recordErpEvent(db, {
        companyId: ctx.companyId, type: CORRECTED,
        key: () => correctedKey(ctx.companyId, ctx.statementId, orderId, counted.n),
        build: (tx) => buildCorrected(tx, ctx, orderId, counted),
      });
      if (seq !== null) wrote += 1;
    }
    if (wrote > 0) await pokeErp(ctx.companyId);
  } catch (e) {
    console.error('announceStatementMoney failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}

/**
 * Called by every door that changes an ORDER's delivered pieces or state after it may have been matched (a partial delivery, «تراجع عن المرتجع», «تراجع عن إقفال القديمة» — the roads of
 * «صلّح الطلب»): every statement that names the order is asked about it. With the money swap off it is one settings read. Never throws.
 */
export async function announceOrderChange(p: { companyId: string; countryId: string | null | undefined; orderId: string }): Promise<void> {
  try {
    if (!(await swapIsOn(p.companyId, p.countryId))) return;
    const rows = await db.settlementMatch.findMany({ where: { companyId: p.companyId, orderId: p.orderId }, select: { statementId: true } });
    for (const statementId of [...new Set(rows.map((r) => r.statementId))]) {
      await announceStatementMoney({ companyId: p.companyId, countryId: p.countryId, statementId, orderIds: [p.orderId] });
    }
  } catch (e) {
    console.error('announceOrderChange failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}

export type CollectionOrder = { id: string; amount: number };

/**
 * `collection.recorded` — one per order of a hand collection, staged IN the collect door's own transaction (so the claim of the orders and the facts stand or fall together).
 * `amount` is the order's own expected figure in whole minor units (the door refuses a handed-over total that differs from them). Returns false when an order cannot be keyed
 * (nothing is staged then; the caller refuses before it writes anything — see `collectionLinesOf`).
 */
export async function stageCollections(
  tx: Tx,
  p: { companyId: string; storeId: string; walletId: string; currency: string; minorUnit: number; timezone: string; at: Date; orders: CollectionOrder[]; lines: Map<string, FigureLine[]> }
): Promise<number> {
  const z = zonedParts(p.at, p.timezone);
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${z.year}-${pad(z.month)}-${pad(z.day)}`;
  let staged = 0;
  for (const o of p.orders) {
    const id = await recordErpEvent(tx, {
      companyId: p.companyId, type: 'collection.recorded',
      data: collectionData({ orderId: o.id, storeId: p.storeId, walletId: p.walletId, amount: o.amount, currency: p.currency, minorUnit: p.minorUnit, day, lines: p.lines.get(o.id) ?? [] }),
      key: collectedKey(p.companyId, o.id),
    });
    if (id !== null) staged += 1;
  }
  return staged;
}

export type ApprovalStage =
  | { ok: true; told: 'APPROVED' | 'MATCHED_AND_APPROVED' | 'SKIPPED'; reason?: 'LINK_OFF' | 'RECEIPT_WITHOUT_ERP_WALLET' | 'NOT_MATCHED' | 'NO_CONTEXT' }
  | { ok: false; code: 'ERP_LINK_OFF' | 'ERP_RECEIPT_WITHOUT_WALLET' | 'ERP_STATEMENT_NOT_MATCHED' | 'ERP_STATEMENT_UNREADABLE' };

/**
 * `statement.approved` — staged IN the approval's own transaction (S30b), after the statement is claimed and its receipts read, so the money and the fact stand or fall together and a second
 * press (refused by the claim before it gets here) can never say it twice. The key is the company and the statement.
 *
 * ON: the ERP wallet is the only wallet — if the fact cannot be told the approval must not happen at all (money that left no trace in either book), so each reason is a refusal that rolls the
 * approval back: the link is off · a receipt has no ERP wallet (typed before the country went ON: delete it and type it again) · the statement is not yet «matched» (a line is still a question, or an order
 * cannot be keyed for the ERP) — the ERP must hold the statement's receivable before the wallet gets its money.
 * SHADOW: the approval is today's approval; the fact is told when it can be and a reason is returned when it could not (the caller writes it in the audit row) — never a refusal.
 *
 * `statement.matched` is told first, in the same transaction, when the statement had not been told yet and nothing is left undecided (so approving a statement whose last question was answered at the
 * same press needs no second act); the ERP numbers them in that order.
 */
export async function stageApproval(
  tx: Tx,
  p: {
    mode: 'SHADOW' | 'ON'; companyId: string; statementId: string; timezone: string; minorUnit: number; gap: number; explained: boolean;
    receipts: { id: string; erpWalletId: string | null; amount: { toString(): string } | number; currencyCode: string; receivedAt: Date }[];
  }
): Promise<ApprovalStage> {
  const on = p.mode === 'ON';
  if (!(await erpLinkSwitch(tx, p.companyId))) return on ? { ok: false, code: 'ERP_LINK_OFF' } : { ok: true, told: 'SKIPPED', reason: 'LINK_OFF' };
  if (p.receipts.some((r) => !r.erpWalletId)) return on ? { ok: false, code: 'ERP_RECEIPT_WITHOUT_WALLET' } : { ok: true, told: 'SKIPPED', reason: 'RECEIPT_WITHOUT_ERP_WALLET' };
  const ctx = await contextOf(p.companyId, p.statementId);
  if (!ctx) return on ? { ok: false, code: 'ERP_STATEMENT_UNREADABLE' } : { ok: true, told: 'SKIPPED', reason: 'NO_CONTEXT' };
  let told: 'APPROVED' | 'MATCHED_AND_APPROVED' = 'APPROVED';
  if (!(await eventByKey(tx, p.companyId, matchedKey(p.companyId, p.statementId)))) {
    const matched = await buildMatched(tx, ctx);
    if (!matched) return on ? { ok: false, code: 'ERP_STATEMENT_NOT_MATCHED' } : { ok: true, told: 'SKIPPED', reason: 'NOT_MATCHED' };
    await recordErpEvent(tx, { companyId: p.companyId, type: MATCHED, data: matched, key: matchedKey(p.companyId, p.statementId) });
    told = 'MATCHED_AND_APPROVED';
  }
  const z = (at: Date) => {
    const t = zonedParts(at, p.timezone);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
  };
  const receipts: ApprovedReceipt[] = p.receipts.map((r) => {
    const currency = r.currencyCode.trim().toUpperCase();
    const minorUnit = currency === ctx.currency.trim().toUpperCase() ? ctx.minorUnit : (minorUnitFor(currency) ?? ctx.minorUnit);
    return { receiptId: r.id, walletId: r.erpWalletId as string, amount: toMinor(r.amount, minorUnit), currency, minorUnit, day: z(r.receivedAt) };
  });
  const staged = await recordErpEvent(tx, {
    companyId: p.companyId, type: APPROVED, key: approvedKey(p.companyId, p.statementId),
    data: approvedData({ statementId: p.statementId, receipts, gap: toMinor(p.gap, p.minorUnit), gapMinorUnit: p.minorUnit, explained: p.explained }),
  });
  if (staged === null) return on ? { ok: false, code: 'ERP_LINK_OFF' } : { ok: true, told: 'SKIPPED', reason: 'LINK_OFF' };
  return { ok: true, told };
}
