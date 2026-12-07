import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { parseVariantOptions } from './product-variants';

/**
 * NO YES, AND NO EDIT OF A YES, UNLESS EVERY PIECE HAS EVERY VARIANT DIMENSION CHOSEN (the owner, 2026-12-07).
 *
 * Eleven confirmed hoodie orders went out with no colour: nothing asked for the pieces at the moment of the yes. A product
 * with variants (`Product.variantOptions`: colour today, size or anything added later) is sold piece by piece — one
 * `OrderItemVariant` row per combination, each combination carrying EVERY dimension of the product (`ProductVariant.optionValues`).
 * So «every dimension of every piece is chosen» is exactly «the pieces named on the line add up to the pieces of the line»,
 * gift pieces of an old row included (`quantity + freeQuantity`).
 *
 * The rule reads the PRODUCT'S OWN definition. No product, colour or size is written here: a product without variants is
 * not asked anything, and a new dimension the owner adds tomorrow is covered the day it exists.
 *
 * ONE function answers it for every door — the confirmation door, the order's own PATCH (the override, the lines edit, an
 * approved change request), the pieces door, the chat and the bot, the replacement. The answer is a 409 with the code below
 * and a sentence that names the pieces still missing; the screens read the same sentence from the server and disable the
 * button that would be refused.
 */

export const VARIANT_REQUIRED_CODE = 'VARIANT_REQUIRED';

type Tx = Prisma.TransactionClient | typeof db;

/** What the rule needs of one order line — plain numbers and the product's own option definition. */
export interface VariantLineFacts {
  productName: string;
  /** `Product.variantOptions`, as stored. */
  variantOptions: string | null | undefined;
  quantity: number;
  freeQuantity: number;
  /** The pieces named on the line: Σ `quantity + freeQuantity` of its `OrderItemVariant` rows that name a combination. */
  chosen: number;
}

export interface MissingPieces {
  productName: string;
  /** The dimensions the product asks for, in its own words («اللون»، «المقاس»…). */
  dimensions: string[];
  /** 1-based numbers of the pieces with no choice: the pieces after the ones already named. */
  pieces: number[];
}

/** The lines that still owe a choice. A line of a product without variants owes nothing. Pure. */
export function missingPiecesOf(lines: readonly VariantLineFacts[]): MissingPieces[] {
  const out: MissingPieces[] = [];
  for (const line of lines) {
    const options = parseVariantOptions(line.variantOptions);
    if (options.length === 0) continue;
    const total = Math.max(0, line.quantity) + Math.max(0, line.freeQuantity);
    const chosen = Math.max(0, Math.min(line.chosen, total));
    if (chosen >= total) continue;
    const pieces: number[] = [];
    for (let n = chosen + 1; n <= total; n++) pieces.push(n);
    out.push({ productName: line.productName, dimensions: options.map((o) => o.name), pieces });
  }
  return out;
}

/** «حددي اللون للقطعة 3» — one sentence for all the pieces that are missing, in the product's own words. */
export function variantRequiredSentence(missing: readonly MissingPieces[]): string {
  const first = missing[0];
  if (!first) return '';
  const many = missing.length > 1;
  const part = (m: MissingPieces) => {
    const what = m.dimensions.join(' و');
    const which = m.pieces.length === 1 ? `للقطعة ${m.pieces[0]}` : `للقطع ${m.pieces.join('، ')}`;
    return `حددي ${what} ${which}${many ? ` (${m.productName})` : ''}`;
  };
  return missing.map(part).join(' · ');
}

/**
 * The lines of many orders, read for the rule — flat reads, and the heavy one only when it is needed: the lines, then the
 * products they name (for their option definition); the pieces already chosen are read ONLY when some product has variants.
 * An order of products without variants costs two small reads and nothing else.
 */
async function factsOfOrders(tx: Tx, companyId: string, orderIds: readonly string[]): Promise<Map<string, VariantLineFacts[]>> {
  const out = new Map<string, VariantLineFacts[]>();
  if (orderIds.length === 0) return out;
  const lines = await tx.orderItem.findMany({
    where: { companyId, orderId: { in: [...orderIds] } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, orderId: true, productId: true, productName: true, quantity: true, freeQuantity: true },
  });
  if (lines.length === 0) return out;
  const products = await tx.product.findMany({
    where: { id: { in: [...new Set(lines.map((l) => l.productId))] } },
    select: { id: true, variantOptions: true },
  });
  const optionsOf = new Map(products.map((p) => [p.id, p.variantOptions ?? null]));
  const withVariants = lines.filter((l) => parseVariantOptions(optionsOf.get(l.productId)).length > 0);
  const chosen = new Map<string, number>();
  if (withVariants.length > 0) {
    const pieces = await tx.orderItemVariant.findMany({
      where: { orderItemId: { in: withVariants.map((l) => l.id) }, variantId: { not: null } },
      select: { orderItemId: true, quantity: true, freeQuantity: true },
    });
    for (const v of pieces) chosen.set(v.orderItemId, (chosen.get(v.orderItemId) ?? 0) + v.quantity + v.freeQuantity);
  }
  for (const l of lines) {
    const list = out.get(l.orderId) ?? [];
    list.push({
      productName: l.productName,
      variantOptions: optionsOf.get(l.productId) ?? null,
      quantity: l.quantity,
      freeQuantity: l.freeQuantity,
      chosen: chosen.get(l.id) ?? 0,
    });
    out.set(l.orderId, list);
  }
  return out;
}

/** The refusal an order owes right now, or null. One read of the order's lines; none of them reaches a product without variants. */
export async function variantRefusalOf(tx: Tx, companyId: string, orderId: string): Promise<string | null> {
  const missing = missingPiecesOf((await factsOfOrders(tx, companyId, [orderId])).get(orderId) ?? []);
  return missing.length ? variantRequiredSentence(missing) : null;
}

/** Thrown inside a transaction and answered, never a 500, by the door that threw it. */
export class VariantRequiredRefusal extends Error {
  readonly code = VARIANT_REQUIRED_CODE;
  constructor(readonly sentence: string) {
    super(sentence);
    // By name too, so `apiError` can answer it for any door without importing this file.
    this.name = 'VariantRequiredRefusal';
  }
}

/** Throws `VariantRequiredRefusal` when a piece of the order has no choice. */
export async function assertVariantsChosen(tx: Tx, companyId: string, orderId: string): Promise<void> {
  const sentence = await variantRefusalOf(tx, companyId, orderId);
  if (sentence) throw new VariantRequiredRefusal(sentence);
}

/** The body every door answers with — status 409, the code, and the sentence in both keys the screens read. */
export function variantRequiredBody(sentence: string) {
  return { error: sentence, errorAr: sentence, code: VARIANT_REQUIRED_CODE };
}

/**
 * The same question for MANY orders at once — the confirmation desk draws every card with its yes already shut or open.
 * One read for all of them; an order with nothing owed is not in the map. The sentence is `variantRefusalOf`'s, letter for letter.
 */
export async function variantRefusalsOf(tx: Tx, companyId: string, orderIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [orderId, lines] of await factsOfOrders(tx, companyId, orderIds)) {
    const missing = missingPiecesOf(lines);
    if (missing.length) out.set(orderId, variantRequiredSentence(missing));
  }
  return out;
}
