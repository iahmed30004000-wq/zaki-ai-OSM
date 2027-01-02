import type { Prisma } from '@prisma/client';
import { db } from './db';
import { zonedParts } from './business-calendar';
import { moneyModeOf } from './erp/money-mode';
import { erpLinkSwitch } from './erp/switch';
import { pokeErp, recordErpEvent, type OutboxClient } from './erp/outbox';
import { minorUnitFor } from './currencies';
import { resolveErpWallet } from './erp/expense-money';
import {
  APPROVED, CORRECTED, MATCHED, approvedData, approvedKey, collectedKey, collectionData, correctedData, correctedKey, matchedData, matchedKey, orderData, sameFigure, toMinor, zeroOf,
  type ApprovedReceipt, type FigureLine, type OrderFigure,
} from './erp/statement-money';
import { isManualDraftHash } from './manual-statement-rules';
import { openLineWhere } from './statement-open-lines';
import { readStatementHeader } from './statement-header';

/**
 * THE COURIER STATEMENT'S MONEY, TOLD TO THE ERP (S30) — the reading half. The payloads are built in `erp/statement-money.ts`; here the figures are READ from what the settlement already
 * holds (the match rows, the order's lines) and handed to the outbox.
 *
 *   OFF     none of this runs past one read of the country's switch: every door answers and writes exactly what it always did.
 *   SHADOW  the doors do what they always did AND these facts are written to the outbox.
 *   ON      the same facts, and the ERP wallet is the only wallet (the approval writes no local wallet movement and stages `statement.approved` itself — `stageApproval` below).
 *
 * WHEN. After a door's own transaction committed, never inside it and never able to fail it (the pattern of `erp/announce.ts`). A fact lost to a crash in between is NOT lost for good:
 * `statement.matched` is asked again by every door that touches the statement, and the corrections are reconciled by a SWEEP — every door that names no order (match, close, settle-clean,
 * park-unlinked, the approval) asks about ALL the statement's orders, so the next such door tells what a crash lost (an unchanged fact is silence). A change that reaches no such door
 * (a partial delivery of one order) is told by its own door for that order only. Each fact is built under the company's outbox lock, so two doors at once tell it once, in order,
 * and the later one reads the later state; the corrections of one door are staged together in ONE locked transaction (one read of what was told before, not one per order).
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
 * to the ERP without the pieces its income is split by. So would an order that carries money while NO piece of it reached the customer (every line's delivered pieces at zero).
 * The whole fact waits (nothing is written) until the order is linked or its pieces put right; the next door asks again.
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
  /** The statement's own number and claimed total (`amount due`), told on `statement.approved` (the owner's order of 2/1/2027). */
  reference: string;
  claimedTotal: { toString(): string } | number;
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
 * A line with variants is spread over them in variant-key order, filling each in turn (the counter's own order). Returns the orders that cannot be keyed (`unkeyed`) and the
 * orders whose keyed lines say no piece reached the customer (`noPieces`) — the latter only means «held back» because every caller passes ONLY orders that carry money.
 */
export async function readOrderLines(
  tx: Tx,
  companyId: string,
  orderIds: string[]
): Promise<{ lines: Map<string, FigureLine[]>; unkeyed: Set<string>; noPieces: Set<string> }> {
  const lines = new Map<string, FigureLine[]>();
  const unkeyed = new Set<string>();
  const noPieces = new Set<string>();
  if (orderIds.length === 0) return { lines, unkeyed, noPieces };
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
  // An order whose keyed lines say NO piece reached the customer: its money has nothing to be split by in the ERP (16/12, the ERP's
  // review of S30 — it would stop the link). The callers ask only for orders that carry money, so such an order is held back like an
  // unkeyed one until its delivered pieces are put right.
  for (const id of orderIds) {
    if (unkeyed.has(id)) continue;
    if ((lines.get(id) ?? []).reduce((s, l) => s + l.deliveredPieces, 0) === 0) noPieces.add(id);
  }
  return { lines, unkeyed, noPieces };
}

/** The orders of the statement that carry money, as figures; the ones that cannot be keyed yet. */
async function readFigures(tx: Tx, ctx: Ctx, only?: string[]): Promise<{ carries: Map<string, OrderFigure>; blocked: Set<string> }> {
  const rows = await tx.settlementMatch.findMany({
    where: { statementId: ctx.statementId, companyId: ctx.companyId, orderId: only ? { in: only } : { not: null } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { orderId: true, result: true, resolution: true, statementAmount: true, statementFee: true },
  });
  const seen = new Set<string>();
  const money = new Map<string, { collected: number; fee: number }>();
  for (const r of rows) {
    const orderId = r.orderId as string;
    if (seen.has(orderId)) continue; // an order two rows name is carried by the first, as the close does
    seen.add(orderId);
    const settles = r.result === 'MATCHED' || (r.result === 'MISMATCHED' && r.resolution === 'ACCEPTED_COURIER');
    const net = toMinor(r.statementAmount, ctx.minorUnit);
    if (!settles || net <= 0) continue;
    const fee = toMinor(r.statementFee, ctx.minorUnit);
    money.set(orderId, { collected: net + fee, fee });
  }
  const { lines, unkeyed, noPieces } = await readOrderLines(tx, ctx.companyId, [...money.keys()]);
  const carries = new Map<string, OrderFigure>();
  const blocked = new Set<string>();
  for (const [orderId, m] of money) {
    if (unkeyed.has(orderId) || noPieces.has(orderId)) blocked.add(orderId);
    else carries.set(orderId, { orderId, collected: m.collected, fee: m.fee, lines: lines.get(orderId) ?? [] });
  }
  return { carries, blocked };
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

type Told = ReturnType<typeof orderData>;

/**
 * What the ERP was told about this statement's orders, in ONE read: the matched fact's own entries (number 0) and every correction (its number is the last part of its key) — for each order the
 * LAST figure told and its number. `matched` says whether the statement was told at all (a correction is only ever made against what the ERP already holds).
 */
async function toldFigures(tx: OutboxClient, ctx: Ctx): Promise<{ matched: boolean; last: Map<string, { figure: Told; n: number }> }> {
  const matched = await eventByKey(tx, ctx.companyId, matchedKey(ctx.companyId, ctx.statementId));
  const last = new Map<string, { figure: Told; n: number }>();
  if (!matched) return { matched: false, last };
  for (const o of (matched.orders as Told[] | undefined) ?? []) last.set(o.order_id, { figure: o, n: 0 });
  const prefix = `${ctx.companyId}:${CORRECTED}:${ctx.statementId}:`;
  const like = `${prefix.replace(/[\\%_]/g, '\\$&')}%`;
  const rows = await tx.$queryRaw<{ key: string; payload: Record<string, unknown> }[]>`
    SELECT "key", "payload" FROM "erp_outbox" WHERE "company_id" = ${ctx.companyId} AND "key" LIKE ${like}
    UNION ALL
    SELECT "key", "payload" FROM "erp_outbox_pending" WHERE "company_id" = ${ctx.companyId} AND "key" LIKE ${like}`;
  for (const r of rows) {
    const rest = r.key.slice(prefix.length); // <orderId>:<n>
    const cut = rest.lastIndexOf(':');
    const n = Number(rest.slice(cut + 1));
    const orderId = rest.slice(0, cut);
    if (!orderId || !Number.isInteger(n) || n < 1) continue;
    if (n > (last.get(orderId)?.n ?? 0)) last.set(orderId, { figure: r.payload as unknown as Told, n });
  }
  return { matched: true, last };
}

/** The corrections of `orderIds` that are due: an order whose figures are no longer what the ERP was last told (or that stopped carrying money, told at zero). Pure reads. */
async function planCorrections(tx: Tx, ctx: Ctx, orderIds: string[]): Promise<{ key: string; data: Record<string, unknown> }[]> {
  const { matched, last } = await toldFigures(tx, ctx);
  // an order is corrected only against what the ERP already holds: before the matched fact there is nothing to correct (the matched fact will carry the figures as they are then)
  if (!matched || orderIds.length === 0) return [];
  const { carries, blocked } = await readFigures(tx, ctx, orderIds);
  const out: { key: string; data: Record<string, unknown> }[] = [];
  for (const orderId of orderIds) {
    if (blocked.has(orderId)) continue;
    const told = last.get(orderId);
    const current = carries.get(orderId);
    let now: Told;
    if (current) now = orderData(current, ctx.minorUnit);
    else if (told) now = zeroOf(told.figure);
    else continue;
    if (told && sameFigure(told.figure, now)) continue;
    out.push({
      key: correctedKey(ctx.companyId, ctx.statementId, orderId, (told?.n ?? 0) + 1),
      data: correctedData(ctx.statementId, { orderId, collected: toMinor(now.collected, ctx.minorUnit), fee: toMinor(now.courier_fee, ctx.minorUnit), lines: now.lines.map((l) => ({ orderItemId: l.order_item_id, itemKey: l.item_key, variantKey: l.variant_key, deliveredPieces: l.delivered_pieces })) }, ctx.minorUnit),
    });
  }
  return out;
}

async function contextOf(client: Pick<Tx, 'courierStatement' | 'store' | 'deliveryProvider'>, companyId: string, statementId: string): Promise<Ctx | null> {
  const st = await client.courierStatement.findFirst({ where: { id: statementId, companyId }, select: { storeId: true, currencyCode: true, deliveryProviderId: true } });
  if (!st) return null;
  const [store, courier, header] = await Promise.all([
    client.store.findFirst({ where: { id: st.storeId, companyId }, select: { id: true, country: { select: { minorUnit: true } } } }),
    client.deliveryProvider.findFirst({ where: { id: st.deliveryProviderId, companyId }, select: { code: true, name: true } }),
    readStatementHeader(client, companyId, statementId),
  ]);
  if (!store || !courier || !header) return null;
  return { companyId, statementId, storeId: store.id, courierCode: courier.code, courierName: courier.name, currency: st.currencyCode, minorUnit: store.country.minorUnit, reference: header.reference, claimedTotal: header.claimedTotal };
}

/** Is this country's money swap on (SHADOW or ON) and the company's link on? One read each; false on anything unreadable. */
async function swapIsOn(companyId: string, countryId: string | null | undefined): Promise<boolean> {
  if ((await moneyModeOf(db, countryId)) === 'OFF') return false;
  return erpLinkSwitch(db, companyId);
}

/**
 * Called by every door that changes what a statement says, after its own transaction committed. Tells `statement.matched` the first time nothing is left undecided, and
 * `statement.order_corrected` for each of `orderIds` whose figures are no longer what the ERP was told. No ids (or an empty list) = ALL the statement's orders: the sweep that also tells
 * what an earlier crash lost. Never throws.
 */
export async function announceStatementMoney(p: { companyId: string; countryId: string | null | undefined; statementId: string; orderIds?: string[] }): Promise<void> {
  try {
    if (!(await swapIsOn(p.companyId, p.countryId))) return;
    const ctx = await contextOf(db, p.companyId, p.statementId);
    if (!ctx) return;
    if ((await recordErpEvent(db, { companyId: ctx.companyId, type: MATCHED, key: matchedKey(ctx.companyId, ctx.statementId), build: (tx) => buildMatched(tx, ctx) })) !== null) {
      // told just now, with the figures as they stand: no order can differ from it yet
      await pokeErp(ctx.companyId);
      return;
    }
    // a statement the ERP was never told about has nothing to correct (one read, not a locked transaction)
    if (!(await eventByKey(db, ctx.companyId, matchedKey(ctx.companyId, ctx.statementId)))) return;
    let orderIds = p.orderIds;
    if (!orderIds?.length) {
      const rows = await db.settlementMatch.findMany({ where: { statementId: ctx.statementId, companyId: ctx.companyId, orderId: { not: null } }, select: { orderId: true } });
      orderIds = [...new Set(rows.map((r) => r.orderId as string))];
    }
    // ONE transaction under the company's outbox lock for all the corrections of this door: what was told before is read once, and what is staged is staged together
    const ids = orderIds;
    const staged = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`erp-outbox-build:${ctx.companyId}`}, 0))`;
      let n = 0;
      for (const c of await planCorrections(tx, ctx, ids)) {
        if ((await recordErpEvent(tx, { companyId: ctx.companyId, type: CORRECTED, data: c.data, key: c.key })) !== null) n += 1;
      }
      return n;
    });
    if (staged > 0) await pokeErp(ctx.companyId);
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
  | { ok: true; told: 'APPROVED' | 'MATCHED_AND_APPROVED' | 'SKIPPED'; reason?: 'LINK_OFF' | 'RECEIPT_WITHOUT_ERP_WALLET' | 'NOT_MATCHED' | 'NO_CONTEXT' | 'ERP_WALLET_NOT_USABLE' }
  | { ok: false; code: 'ERP_LINK_OFF' | 'ERP_RECEIPT_WITHOUT_WALLET' | 'ERP_STATEMENT_NOT_MATCHED' | 'ERP_STATEMENT_UNREADABLE' | 'ERP_RECEIPT_WALLET_NOT_USABLE' };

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
  // A statement approved with NO receipt (the owner's order of 2/1/2027, `erp/approval-without-receipt.ts`) writes no local wallet movement in ANY mode — the ERP's fact is then the money's only record,
  // so here SHADOW is as strict as ON: a fact that cannot be told refuses the approval whole, never «skipped» (that would leave the money in neither book).
  const on = p.mode === 'ON' || p.receipts.length === 0;
  if (!(await erpLinkSwitch(tx, p.companyId))) return on ? { ok: false, code: 'ERP_LINK_OFF' } : { ok: true, told: 'SKIPPED', reason: 'LINK_OFF' };
  if (p.receipts.some((r) => !r.erpWalletId)) return on ? { ok: false, code: 'ERP_RECEIPT_WITHOUT_WALLET' } : { ok: true, told: 'SKIPPED', reason: 'RECEIPT_WITHOUT_ERP_WALLET' };
  // the approval's own transaction, never a second connection
  const ctx = await contextOf(tx, p.companyId, p.statementId);
  if (!ctx) return on ? { ok: false, code: 'ERP_STATEMENT_UNREADABLE' } : { ok: true, told: 'SKIPPED', reason: 'NO_CONTEXT' };
  // each ERP wallet a receipt names must still be usable NOW — active, linked to this store, in the statement's currency (the receipts door checked it when the receipt was typed; the mirror may have moved since)
  for (const id of new Set(p.receipts.map((r) => r.erpWalletId as string))) {
    const usable = await resolveErpWallet(tx, { companyId: p.companyId, storeId: ctx.storeId, currency: ctx.currency, walletId: id });
    if (!usable.ok) return on ? { ok: false, code: 'ERP_RECEIPT_WALLET_NOT_USABLE' } : { ok: true, told: 'SKIPPED', reason: 'ERP_WALLET_NOT_USABLE' };
  }
  let told: 'APPROVED' | 'MATCHED_AND_APPROVED' = 'APPROVED';
  if (!(await eventByKey(tx, p.companyId, matchedKey(p.companyId, p.statementId)))) {
    const matched = await buildMatched(tx, ctx);
    if (!matched) return on ? { ok: false, code: 'ERP_STATEMENT_NOT_MATCHED' } : { ok: true, told: 'SKIPPED', reason: 'NOT_MATCHED' };
    // a concurrent announcer may tell the same fact in its own transaction: a key already staged is theirs (never a unique violation that would fail the approval)
    const mine = await recordErpEvent(tx, { companyId: p.companyId, type: MATCHED, data: matched, key: matchedKey(p.companyId, p.statementId), tolerateDuplicate: true });
    if (mine !== null) told = 'MATCHED_AND_APPROVED';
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
    data: approvedData({
      statementId: p.statementId, receipts, gap: toMinor(p.gap, p.minorUnit), gapMinorUnit: p.minorUnit, explained: p.explained,
      // the statement's own facts, so the ERP can show it and take the receipt on its own screen (the owner's order of 2/1/2027)
      header: {
        statementNumber: ctx.reference, storeId: ctx.storeId, courierCode: ctx.courierCode, courierName: ctx.courierName, currency: ctx.currency,
        amountDue: toMinor(ctx.claimedTotal, ctx.minorUnit), minorUnit: ctx.minorUnit,
      },
    }),
  });
  if (staged === null) return on ? { ok: false, code: 'ERP_LINK_OFF' } : { ok: true, told: 'SKIPPED', reason: 'LINK_OFF' };
  return { ok: true, told };
}
