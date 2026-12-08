import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { activeVariants, freeOfVariants, parseVariantOptions, variantsView, type VariantsView } from '@/lib/product-variants';

type Tx = Prisma.TransactionClient | typeof db;

/** A combination as the confirmation girl's picker reads it: the landing view's fields plus its free count. */
export type StaffCombination = VariantsView['combinations'][number] & { free: number };
export interface StaffVariantsView extends Omit<VariantsView, 'combinations'> {
  combinations: StaffCombination[];
}

/**
 * THE GIRL'S COLOUR PICKER, FOR A PRODUCT WITH «تصحيح الألوان والمرتجع بالقطعة» ON (8/12, the owner).
 *
 * A combination with no free piece is not offered — it used to show «— نفدت» disabled, a row nobody can choose — and every
 * combination that is offered carries its free count, always (not only when low: `showCount` is the customer's rule and
 * does not apply to staff). The one exception is a combination the line's pieces ALREADY carry: it stays, so an existing
 * order still reads as it was recorded. Nothing here decides what may be saved — the door still refuses a combination
 * with no free piece, exactly as before — and the customer's view (`variantsView`, the landing contract) is not touched.
 *
 * Only the pieces door calls this, and only when the product's switch is ON; every other product gets `readVariantsView` as ever.
 */
export async function readStaffVariantsView(
  client: Tx,
  companyId: string,
  product: { id: string; variantOptions?: string | null; storeId?: string | null },
  recordedVariantIds: readonly string[]
): Promise<StaffVariantsView | null> {
  const options = parseVariantOptions(product.variantOptions);
  if (options.length === 0) return null;
  const rows = await activeVariants(client, companyId, product.id);
  const free = await freeOfVariants(client, { companyId, productId: product.id, rows, storeId: product.storeId });
  const view = variantsView(options, rows, free, false);
  if (!view) return null;
  const kept = new Set(recordedVariantIds);
  return {
    ...view,
    combinations: view.combinations
      .map((c) => ({ ...c, free: Math.max(0, free.get(c.id) ?? 0) }))
      .filter((c) => c.free > 0 || kept.has(c.id)),
  };
}
