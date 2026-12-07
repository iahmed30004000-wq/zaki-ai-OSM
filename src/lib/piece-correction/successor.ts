import { parseVariantOptions, valuesOf, type VariantOption, type VariantRow } from '@/lib/product-variants';

/**
 * THE SUCCESSOR'S COMBINATION FOR AN OLD ONE — by OPTION ID and VALUE ID, never by label (the coordinator, 7/12: the old and
 * the new hoodie share `colour` → `burgundy / navy / black / grey`; a label that was renamed on one side still matches).
 *
 * A combination is the set of (option id, value id) pairs it holds; two combinations are the same when the pairs are the
 * same, whatever order the options are listed in. Only an ACTIVE combination of the successor can receive a piece. Pure.
 */

export const pairsOf = (options: readonly VariantOption[], row: Pick<VariantRow, 'optionValues'>): string => {
  const values = valuesOf(row);
  return options
    .map((o, i) => `${o.id}:${values[i] ?? ''}`)
    .sort()
    .join('|');
};

export function matchSuccessor(
  oldOptionsRaw: string | null | undefined,
  oldRow: Pick<VariantRow, 'optionValues'>,
  successorOptionsRaw: string | null | undefined,
  successorRows: readonly Pick<VariantRow, 'id' | 'optionValues' | 'status'>[]
): string | null {
  const oldOptions = parseVariantOptions(oldOptionsRaw);
  const newOptions = parseVariantOptions(successorOptionsRaw);
  if (oldOptions.length === 0 || oldOptions.length !== newOptions.length) return null;
  const want = pairsOf(oldOptions, oldRow);
  const hit = successorRows.find((r) => r.status === 'ACTIVE' && pairsOf(newOptions, r) === want);
  return hit?.id ?? null;
}
