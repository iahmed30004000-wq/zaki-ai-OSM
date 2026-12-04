import type { Figure } from '@/lib/confirmation-center/rules-engine/performance/types';

/** How a figure and its difference are SAID — one place, so the card and the library's badge never disagree. Pure. */
const UNIT_AR: Record<Figure['unit'], string> = { COUNT: 'طلب', PERCENT: '%', MINUTES: 'دقيقة', PER_HOUR: 'طلب/ساعة' };
export const EMPTY_FIGURE = '—';

export function valueAr(f: Pick<Figure, 'value' | 'unit'>): string {
  if (f.value === null) return EMPTY_FIGURE;
  return f.unit === 'PERCENT' ? `${f.value}%` : f.unit === 'COUNT' ? String(f.value) : `${f.value} ${UNIT_AR[f.unit]}`;
}

/** «↑ 4.5 % عن الأساس (58%)» — the difference against the base rules over the same hours, in words. Null when no verdict stands. */
export function diffAr(f: Figure): string | null {
  if (f.direction === null || f.diff === null) return null;
  const base = f.baseline === null ? '' : ` (الأساس ${valueAr({ value: f.baseline, unit: f.unit })})`;
  if (f.direction === 'SAME') return `نفس الأساس${base}`;
  const arrow = f.direction === 'UP' ? '↑' : '↓';
  const unit = f.unit === 'PERCENT' ? 'نقطة' : UNIT_AR[f.unit];
  return `${arrow} ${Math.abs(f.diff)} ${unit} ${f.direction === 'UP' ? 'فوق' : 'تحت'} الأساس${base}`;
}

/** The one-line summary the library's badge shows: the confirmation rate and its verdict, or why there is none. */
export function badgeAr(figures: readonly Figure[] | null, everActive: boolean): string {
  if (!everActive) return 'ما اشتغلت بعد';
  const f = figures?.find((x) => x.key === 'confirmed');
  if (!f) return 'جارٍ الحساب…';
  if (f.value === null) return 'ما في طلبات بعد';
  if (f.verdictAr) return `${valueAr(f)} · ${f.verdictAr}`;
  const d = diffAr(f);
  return d ? `${valueAr(f)} · ${d}` : valueAr(f);
}
