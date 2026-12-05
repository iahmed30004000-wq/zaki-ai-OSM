import type { Condition, Pattern, PatternLength, PatternNode, Selection } from './model';
import { eventByKey, fieldByKey, operatorByKey, type BucketKey } from './registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE WORDS OF THE ENGINE IN THE PAGE'S VOICE (RE6; pure) — the ONE place a condition, a duration and a PATTERN become Arabic. The rule card, «افحص موظفة», the dry run
 * and the conflict checker all say a pattern with `patternSentence`; nothing keeps a second copy. Names of people are never here (a rule holds none).
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The short noun of each bucket inside a sentence. */
export const NOUN: Record<BucketKey, string> = { NEW: 'جديد', DEFERRED_DUE: 'مؤجّل', NO_ANSWER_DUE: 'لا رد', WINBACK_NEW: 'استرجاع جديد', WINBACK_OLD: 'استرجاع قديم', RETURNS: 'مرتجع', ISSUES: 'مشاكل' };

/** «16:00» → «4», «14:30» → «2:30». */
export function clockOf(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m === 0 ? '' : `:${String(m).padStart(2, '0')}`}`;
}
export const join = (xs: readonly string[]): string => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join('، ')} و${xs[xs.length - 1]}`);

/** A length of time: «يوم» · «يومين» · «3 أيام» · «ساعة» · «ساعتين» · «5 ساعات» · «45 دقيقة». */
export function minutesOf(m: number): string {
  if (m > 0 && m % 1440 === 0) return m === 1440 ? 'يوم' : m === 2880 ? 'يومين' : `${m / 1440} أيام`;
  if (m > 0 && m % 60 === 0) return m === 60 ? 'ساعة' : m === 120 ? 'ساعتين' : `${m / 60} ساعات`;
  return `${m} دقيقة`;
}

export function conditionPhrase(c: Condition): string {
  const field = fieldByKey(c.field);
  const op = operatorByKey(c.operator);
  const list = Array.isArray(c.value) ? c.value : [c.value];
  const shown = list.map((v) => String(field?.values?.find((o) => o.value === v)?.labelAr ?? v));
  if (c.field === 'order.age' && typeof c.value === 'number') {
    if (c.operator === 'gte' || c.operator === 'gt' || c.operator === 'olderThan') return `أقدم من ${minutesOf(c.value)}`;
    if (c.operator === 'lte' || c.operator === 'lt' || c.operator === 'newerThan') return `أحدث من ${minutesOf(c.value)}`;
  }
  return `${field?.labelAr ?? c.field} ${op?.labelAr ?? c.operator} ${c.operator === 'between' ? shown.join(' و') : join(shown)}`;
}

export const filterPhrases = (s: Selection): string[] => s.items.map((i) => ('op' in i ? `(${i.items.map((x) => ('op' in x ? '…' : conditionPhrase(x))).join(i.op === 'AND' ? ' و' : ' أو ')})` : conditionPhrase(i)));

// ───────────────────────── the pattern ─────────────────────────

const isGroup = (n: PatternNode): n is Extract<PatternNode, { steps: PatternNode[] }> => 'steps' in n;
const filterText = (s: Selection | undefined): string => (s ? ` (${filterPhrases(s).join(' و')})` : '');
const countOf = (n: number): string => (n === 1 ? 'واحد' : String(n));

function lengthText(l: PatternLength, noun: string): string {
  switch (l.kind) {
    case 'ORDERS':
      return `${countOf(l.n)} ${noun}`;
    case 'MINUTES':
      return `${minutesOf(l.n)} على ${noun}`;
    case 'CYCLE':
      return `${noun} لحد علامة ${minutesOf(l.n)} الجاية`;
    case 'UNTIL':
      return `${noun} لحد ما ${filterPhrases(l.until).join(' و')}`;
    case 'EVENT':
      return `${noun} ${eventByKey(l.event)?.labelAr ?? l.event}${l.threshold === undefined ? '' : ` ${l.threshold}`}`;
  }
}

function nodeText(n: PatternNode): string {
  if (isGroup(n)) return `${n.times === 2 ? 'مرتين' : `${n.times} مرات`} (${n.steps.map(nodeText).join(' وبعدها ')})${filterText(n.filter)}`;
  return `${lengthText(n.length, n.bucket ? NOUN[n.bucket] : 'باقي السلال بترتيبها')}${filterText(n.filter)}`;
}

/**
 * A pattern as ONE Arabic sentence: «4 جديد وبعدها واحد لا رد (أقدم من 3 أيام) — وبيعيد». The card, «افحص موظفة», the dry run and the conflict checker all read this.
 */
export function patternSentence(p: Pattern): string {
  const rounds = p.times === undefined ? 'وبيعيد' : p.times === 1 ? 'مرة وحدة' : p.times === 2 ? 'مرتين' : `${p.times} مرات`;
  return `${p.steps.map(nodeText).join(' وبعدها ')} — ${rounds}`;
}
