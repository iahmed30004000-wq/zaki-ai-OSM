import type { CompareRow } from '@/lib/confirmation-center/rules-engine/analysis/compare';
import { valueAr } from '../performance/figures';

/** How the analysis says its figures — one place. Pure. (The figures' own words are the performance card's: `valueAr`.) */
export const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'] as const;

/** The shade step (0–4) of a confirmed % on the grid; null when nothing was pulled. */
export function levelOf(pct: number | null): 0 | 1 | 2 | 3 | 4 | null {
  if (pct === null) return null;
  return pct >= 80 ? 4 : pct >= 60 ? 3 : pct >= 40 ? 2 : pct >= 20 ? 1 : 0;
}

/** The letter of each rule that dealt orders on the grid, in the order of their first appearance by hour then weekday — so the legend and the cells agree. */
export function letterIndex(cells: readonly { rules: readonly { ruleId: string }[] }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of cells) for (const r of c.rules) if (!out.has(r.ruleId)) out.set(r.ruleId, LETTERS[out.size] ?? String(out.size + 1));
  return out;
}

/** The difference of a compare row, in words: «↑ 20 نقطة» — the figure's own unit. Null when there is none. */
export function rowDiffAr(row: CompareRow): string | null {
  if (row.diff === null || row.direction === null) return null;
  if (row.direction === 'SAME') return 'متساويتين';
  const unit = row.unit === 'PERCENT' ? 'نقطة' : row.unit === 'COUNT' ? 'طلب' : row.unit === 'MINUTES' ? 'دقيقة' : 'طلب/ساعة';
  return `${row.direction === 'UP' ? '↑' : '↓'} ${Math.abs(row.diff)} ${unit}`;
}
export const armValueAr = (row: CompareRow, side: 'a' | 'b'): string => valueAr({ value: row[side].value, unit: row.unit });
