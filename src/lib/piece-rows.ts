/**
 * THE PIECE ROWS OF A CARD — one row per piece, the options picked one after the other, the counts left shown (card v2, Part 5). PURE: the card draws what these answer and the
 * pieces door (`/api/orders/[id]/pieces`) is the one that writes — a row is only a way to say «this piece is combination X».
 *
 * A row is the value ids picked so far, in the product's option order (`null` = not picked yet). A combination is `{ id, values }` (the ids in the same order).
 *
 * COUNT LEFT of a value for a row = the free pieces of the combinations that go with the row's earlier picks and that value, each minus what the OTHER rows of this order already took
 * of it. Nothing is reserved before «أكّدت» (as today), so the count is what is on the shelf minus this order's own other picks. A value at 0 is shut unless the row already holds it.
 */

export interface PieceCombo {
  id: string;
  values: string[];
}
export type PieceRow = (string | null)[];

export function emptyRow(optionCount: number): PieceRow {
  return Array.from({ length: optionCount }, () => null);
}

/** The combination a COMPLETE row names, or null (an unfinished row, or values that match no active combination). */
export function comboOfRow(combos: readonly PieceCombo[], row: PieceRow): PieceCombo | null {
  if (row.some((v) => v === null)) return null;
  return combos.find((c) => c.values.length === row.length && c.values.every((v, i) => v === row[i])) ?? null;
}

/** What each OTHER row of the order has taken of every combination. */
function takenByOthers(combos: readonly PieceCombo[], rows: readonly PieceRow[], except: number): Map<string, number> {
  const taken = new Map<string, number>();
  rows.forEach((row, i) => {
    if (i === except) return;
    const c = comboOfRow(combos, row);
    if (c) taken.set(c.id, (taken.get(c.id) ?? 0) + 1);
  });
  return taken;
}

/** The pieces still free of one combination for THIS row: the shelf minus the other rows' picks. */
function leftOfCombo(combo: PieceCombo, free: Readonly<Record<string, number>>, taken: Map<string, number>): number {
  return Math.max(0, (free[combo.id] ?? 0) - (taken.get(combo.id) ?? 0));
}

/** How many pieces are left of `valueId` as option `optionIndex` of row `rowIndex`, given the row's earlier picks. */
export function countLeft(
  combos: readonly PieceCombo[],
  free: Readonly<Record<string, number>>,
  rows: readonly PieceRow[],
  rowIndex: number,
  optionIndex: number,
  valueId: string
): number {
  const row = rows[rowIndex] ?? [];
  const taken = takenByOthers(combos, rows, rowIndex);
  let left = 0;
  for (const c of combos) {
    if (c.values[optionIndex] !== valueId) continue;
    let fits = true;
    for (let k = 0; k < optionIndex; k++) if (row[k] !== c.values[k]) fits = false;
    if (fits) left += leftOfCombo(c, free, taken);
  }
  return left;
}

/** Is this value shut for the row? At 0 left — unless the row already holds it (a held value stays clickable, so she can see and keep it). */
export function valueIsShut(
  combos: readonly PieceCombo[],
  free: Readonly<Record<string, number>>,
  rows: readonly PieceRow[],
  rowIndex: number,
  optionIndex: number,
  valueId: string
): boolean {
  if ((rows[rowIndex] ?? [])[optionIndex] === valueId) return false;
  return countLeft(combos, free, rows, rowIndex, optionIndex, valueId) <= 0;
}

/** Pick `valueId` as option `optionIndex`: the later options of that row are cleared. */
export function pick(row: PieceRow, optionIndex: number, valueId: string): PieceRow {
  return row.map((v, i) => (i < optionIndex ? v : i === optionIndex ? valueId : null));
}

/**
 * «مثل اللي قبلها»: copy the row above. When that exact combination has none left for this row it copies only the first option and leaves the rest to be picked.
 * Row 0 has no row above (nothing changes).
 */
export function copyPrevious(combos: readonly PieceCombo[], free: Readonly<Record<string, number>>, rows: readonly PieceRow[], rowIndex: number): PieceRow {
  const above = rows[rowIndex - 1];
  const own = rows[rowIndex] ?? [];
  if (!above) return own;
  const combo = comboOfRow(combos, above);
  if (combo) {
    const taken = takenByOthers(combos, rows, rowIndex);
    if (leftOfCombo(combo, free, taken) > 0) return [...above];
  }
  return above.map((v, i) => (i === 0 ? v : null));
}

/** The combination id of every piece, in order — or null while any row is unfinished. This is what the pieces door takes (`units`). */
export function rowsToUnits(combos: readonly PieceCombo[], rows: readonly PieceRow[]): string[] | null {
  const out: string[] = [];
  for (const row of rows) {
    const c = comboOfRow(combos, row);
    if (!c) return null;
    out.push(c.id);
  }
  return out;
}

/** The rows an order already has: one per piece, from the combination ids the door reports (`null` = nothing chosen). */
export function unitsToRows(combos: readonly PieceCombo[], optionCount: number, units: readonly (string | null)[]): PieceRow[] {
  return units.map((u) => {
    const c = u ? combos.find((x) => x.id === u) : undefined;
    return c ? [...c.values] : emptyRow(optionCount);
  });
}

/** Every value of the FIRST option is at 0: nothing of this product can be picked at all. */
export function soldOutEntirely(combos: readonly PieceCombo[], free: Readonly<Record<string, number>>, firstOptionValues: readonly string[]): boolean {
  return firstOptionValues.length > 0 && firstOptionValues.every((v) => combos.every((c) => c.values[0] !== v || (free[c.id] ?? 0) <= 0));
}

/** The rows of a line after its piece count changed (the offer changed): the picks of the rows that remain are kept, the extra picks are dropped, new rows are empty. */
export function resizeRows(rows: readonly PieceRow[], optionCount: number, pieces: number): PieceRow[] {
  return Array.from({ length: pieces }, (_, i) => rows[i] ?? emptyRow(optionCount));
}

export const SOLD_OUT_WORD = 'نفد';
export const PRODUCT_SOLD_OUT_AR = 'نفد كل شي من هالمنتج — غيّري العرض أو كلّمي المشرفة';
export const SAME_AS_PREVIOUS_AR = 'مثل اللي قبلها';
