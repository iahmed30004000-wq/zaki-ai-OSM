import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { moveCounts } from './piece-correction/stock';
import { parseVariantOptions } from './product-variants';
import {
  VARIANT_LINE_AR,
  VARIANT_LINE_STATUS,
  checkLineShapes,
  checkMembership,
  combosOf,
  type Fail,
  type VariantLineRefusalCode,
  type VariantQty,
} from './variant-lines';
import { VARIANT_MOVE } from './variant-stock';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * A RECEIPT SAYS HOW MANY OF EACH COLOUR CAME IN (the owner, 20/12: «جدول يظهرلي كل لون وجنبه عدد اللي استلمته منهم»).
 *
 * «استلام» raised the product's batches and nothing else: the count of each combination (`ProductVariant.onHand`) stayed where
 * it was, so every delivery of a product with colours pushed the colours' sum away from the product's total until somebody
 * counted the colours by hand. Now the receipt of such a product names its combinations, by the stock documents' own rule
 * (`variant-lines.ts`): each one once, every one of this product, and their sum IS the quantity received.
 *
 *   the batch, its cost, the product's ledger line   `receiving.receiveStock`, exactly as before
 *   the combinations                                 `moveCounts` — a placed store through the one writer of its places
 *                                                    (`RECEIPT` lines, the batch's warehouse, the batch's id), any other store
 *                                                    by adding to the combination's own count
 *
 * One transaction: a refusal of any part writes nothing. A PRODUCT WITHOUT OPTIONS IS UNTOUCHED: nothing is read or written here.
 * NO MONEY: the cost stays the batch's.
 */

export class ReceiveVariantsRefused extends Error {
  readonly status: number;
  constructor(readonly code: VariantLineRefusalCode, readonly errorAr: string) {
    super(errorAr);
    this.name = 'ReceiveVariantsRefused';
    this.status = VARIANT_LINE_STATUS[code];
  }
}

/** The JSON the door answers with: an Arabic sentence and a stable code. */
export const receiveVariantsRefusalBody = (e: ReceiveVariantsRefused) => ({ error: e.errorAr, errorAr: e.errorAr, code: e.code });

// A page opened before the table existed sends a quantity and no colours: the refusal also tells her how to get the table.
const fail: Fail = (code, errorAr) => {
  const ar = errorAr ?? VARIANT_LINE_AR[code];
  throw new ReceiveVariantsRefused(code, code === 'VARIANTS_REQUIRED' ? `${ar} إذا ما بيّن الجدول، حدّث الصفحة.` : ar);
};

export interface ReceivedVariant extends VariantQty {
  label: string;
}

/** What this receipt says of the product's combinations, checked — an empty list for a product that has none. Writes nothing. */
export async function receivedVariants(
  client: Tx,
  p: {
    companyId: string;
    product: { id: string; name: string; variantOptions?: string | null };
    quantity: number;
    variants?: readonly VariantQty[] | null;
  }
): Promise<ReceivedVariant[]> {
  const named = p.variants ?? [];
  if (named.length === 0 && parseVariantOptions(p.product.variantOptions).length === 0) return [];
  const lines = [{ productId: p.product.id, quantity: p.quantity, variants: named }];
  checkLineShapes(lines, fail);
  const combos = await combosOf(client, p.companyId, [p.product.id]);
  checkMembership(lines, combos, new Map([[p.product.id, p.product.name]]), fail, { required: true });
  const byId = combos.get(p.product.id)?.byId;
  return named.map((v) => {
    const combo = byId!.get(v.variantId)!;
    // New goods never land on a colour the seller has switched off: nobody would see them there.
    if (combo.status !== 'ACTIVE') fail('VARIANT_NOT_FOUND', `«${combo.label}» موقوف بهالمنتج. شغّله من شاشة الخيارات، أو حدّث الصفحة.`);
    return { ...v, label: combo.label };
  });
}

/** How many combinations the ledger's sentence names before it only counts the rest. */
const NAMED_IN_LEDGER = 20;

/** The product's ledger line: the note as always, and how many of each colour. `null` when there is nothing to add. */
export function receiptReason(note: string | null, lines: readonly ReceivedVariant[]): string | null {
  if (lines.length === 0) return null;
  const said = lines.slice(0, NAMED_IN_LEDGER).map((l) => `${l.label} ${l.quantity}`);
  const rest = lines.length - said.length;
  return `${note || 'استلام بضاعة'} — ${said.join(' · ')}${rest > 0 ? ` · و${rest} خيار تاني` : ''}`;
}

/** Puts the received pieces on their combinations — after `receiveStock`, in its transaction (the combination rows are locked last). */
export async function landReceivedVariants(
  tx: Tx,
  p: {
    companyId: string;
    storeId: string | null;
    userId: string;
    lines: readonly ReceivedVariant[];
    batch: { id: string; warehouseId: string | null };
    reason: string | null;
  }
): Promise<void> {
  if (p.lines.length === 0) return;
  await moveCounts(
    tx,
    { companyId: p.companyId, storeId: p.storeId, userId: p.userId, orderId: null, referenceId: p.batch.id },
    p.lines.map((l) => ({ variantId: l.variantId, delta: l.quantity })),
    VARIANT_MOVE.RECEIPT,
    p.reason ?? 'استلام بضاعة',
    { arriveAt: p.batch.warehouseId }
  );
}
