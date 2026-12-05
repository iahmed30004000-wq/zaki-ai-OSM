import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketColour } from './world';
import type { MoveChains } from '@/lib/confirmation-center/rules-engine/move-chains';
import { describeRule } from '../../simple/model/describe';

/** The canvas's words (RE4c). A person is «الموظفة رقم N» unless the viewer may read names and the caller passed one. */

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
export const SEAT_AR = (seatNo: number): string => `الموظفة رقم ${seatNo}`;
export const seatLabel = (seatId: string, seatNo: number, names?: Readonly<Record<string, string>>): string => names?.[seatId] ?? SEAT_AR(seatNo);

export const clockText = (minute: number): string => `${Math.floor(minute / 60) % 24}:${String(minute % 60).padStart(2, '0')}`;
export const spanText = (from: number, to: number): string => `من ${clockText(from)} لـ${clockText(to === 1440 ? 1439 : to)}`;
export const dayText = (date: string, weekday: number): string => `${DAYS[weekday]} ${date.slice(5)}`;
export const weekdayOfDate = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

export const ONE_OFF_AR = 'عابرة';
export const OFF_AR = 'مطفية';
export const BUCKET_AR: Record<BucketColour, string> = { NEW: 'الجديد', DEFERRED_DUE: 'المؤجّل', NO_ANSWER_DUE: 'لا رد', NO_ANSWER_EARLY: 'لا رد قبل موعده', WINBACK_NEW: 'استرجاع جديد', WINBACK_OLD: 'استرجاع قديم', RETURNS: 'المرتجع', ISSUES: 'المشاكل', ORDER: 'ترتيب', NONE: 'بلا سحب' };

export const CANVAS_LABEL_AR = 'لوحة القواعد على الأسبوع';
/** One line when the desk has seats and the library has rules, but none is on the canvas: it points at the library panel (the drop onto a row arrives with the editing tools). */
export const LIBRARY_HINT_AR = 'افتحي «المكتبة» وعيّني قاعدة';
export const NO_SEATS_AR = 'ما في موظفات على المكتب.';
export const OFF_RULES_AR = 'قواعد ما إلها مكان على اللوحة';
export const LEVELS_LABEL_AR = 'مدى العرض';
export const FIT_AR = 'ملاءمة';

export const selectionText = (rules: readonly Rule[]): string => (rules.length === 0 ? 'ما في شي مختار' : rules.length === 1 ? `اخترت: ${rules[0].nameAr}` : `اخترت ${rules.length} قواعد`);

/** The aria-label of a block: the rule as one sentence, who, when, and the conflicts that light it (the engine's own sentences). */
export function blockLabel(rule: Rule, who: string, from: number, to: number, conflicts: readonly EngineConflict[], dayLabel: string, moves?: MoveChains): string {
  const flags = [rule.oneOff ? ONE_OFF_AR : '', rule.enabled ? '' : OFF_AR].filter((x) => x !== '');
  const head = `${rule.nameAr}${flags.length > 0 ? ` (${flags.join('، ')})` : ''} — ${who} — ${dayLabel} ${spanText(from, to)} — ${describeRule(rule, { moves })}`;
  return conflicts.length > 0 ? `${head} — ${conflicts.map((c) => c.messageAr).join(' — ')}` : head;
}
