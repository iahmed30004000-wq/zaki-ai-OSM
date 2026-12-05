import type { Condition, End, Rule, Selection } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import { WIRED } from './stack';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ONE-OFF («قاعدة عابرة») AS A PERSON AUTHORS IT (FIX-E4; pure). The rule's `end` is one of four kinds the engine already knows — a date · a duration · a count · a condition — and the editor
 * writes exactly ONE of them at a time (an `End` the owner saved with more than one is shown, and kept until the kind is changed). Nothing here judges: `validateRule` does, in its own sentences.
 * The condition is only ever «لحد ما يفضى طابور …» over a queue fact the registry WIRES (`queue.count.<bucket>` + `lte 0`). Dates are plain `YYYY-MM-DD` strings; the instant is a parameter.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const END_KINDS = ['AT', 'DURATION', 'COUNT', 'UNTIL'] as const;
export type EndKind = (typeof END_KINDS)[number];
export const END_KIND_AR: Record<EndKind, string> = { AT: 'بتاريخ', DURATION: 'بعد مدة', COUNT: 'بعد عدد طلبات', UNTIL: 'لحد ما…' };

export const DURATION_UNITS = ['MINUTES', 'HOURS', 'DAYS'] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];
export const UNIT_MINUTES: Record<DurationUnit, number> = { MINUTES: 1, HOURS: 60, DAYS: 1440 };
export const UNIT_AR: Record<DurationUnit, string> = { MINUTES: 'دقيقة', HOURS: 'ساعة', DAYS: 'يوم' };

const isCondition = (x: Condition | Selection): x is Condition => 'field' in x;
const QUEUE = 'queue.count.';

export function endKindOf(end: End | null): EndKind | null {
  if (!end) return null;
  if (end.at !== undefined) return 'AT';
  if (end.durationMinutes !== undefined) return 'DURATION';
  if (end.count !== undefined) return 'COUNT';
  return end.until !== undefined ? 'UNTIL' : null;
}

/** The biggest unit that holds the minutes exactly (120 → 2 hours, 1440 → 1 day); anything that is not a whole number of minutes stays as typed, in minutes. */
export function durationParts(minutes: number): { amount: number; unit: DurationUnit } {
  if (!Number.isInteger(minutes) || minutes <= 0) return { amount: minutes, unit: 'MINUTES' };
  const unit = [...DURATION_UNITS].reverse().find((u) => minutes % UNIT_MINUTES[u] === 0) ?? 'MINUTES';
  return { amount: minutes / UNIT_MINUTES[unit], unit };
}

export interface UntilOffer {
  bucket: BucketKey;
  labelAr: string;
  until: Selection;
}
const untilOf = (bucket: string): Selection => ({ op: 'AND', items: [{ field: `${QUEUE}${bucket}`, operator: 'lte', value: 0 }] });

/** The queues the ends job can see store-wide: the shared three. The win-back and returns counters are read per seat by the pull (RE5a), so a one-off does not wait on them. */
const ENDS_SEE: readonly string[] = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'];

/** «لحد ما يفضى طابور …»: one offer per shared bucket whose queue count the registry wires. */
export function untilOffers(wired: Pick<typeof WIRED, 'fields' | 'buckets'> = WIRED): UntilOffer[] {
  return wired.buckets.filter((b) => ENDS_SEE.includes(b.key)).flatMap((b) => (wired.fields.some((f) => f.key === `${QUEUE}${b.key}`) ? [{ bucket: b.key, labelAr: b.labelAr, until: untilOf(b.key) }] : []));
}

/** The bucket the saved `until` waits on, when it is the shape the editor writes. */
export function untilBucketOf(end: End | null): string | null {
  const only = end?.until?.items.length === 1 ? end.until.items[0] : undefined;
  return only && isCondition(only) && only.field.startsWith(QUEUE) && only.operator === 'lte' && only.value === 0 ? only.field.slice(QUEUE.length) : null;
}

/** Civil-date arithmetic on `YYYY-MM-DD` strings (days since 1970-01-01), so nothing here builds a clock object. */
const daysOf = (date: string): number => {
  const [y0, m, d] = date.split('-').map(Number);
  const y = m <= 2 ? y0 - 1 : y0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146_097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719_468;
};
const dateOf = (days: number): string => {
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  const pad = (n: number, w: number) => String(n).padStart(w, '0');
  return `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
};
export const addDays = (date: string, days: number): string => dateOf(daysOf(date) + days);
/** 0 = Sunday … 6 = Saturday (1970-01-01 was a Thursday). */
const weekdayOf = (date: string): number => (((daysOf(date) + 4) % 7) + 7) % 7;

/** What a kind starts from when it is picked: a value that is valid, so picking never makes an error by itself. */
export function defaultEnd(kind: EndKind, today: string, offers: readonly UntilOffer[] = untilOffers()): End | null {
  switch (kind) {
    case 'AT':
      return { at: addDays(today, 1) };
    case 'DURATION':
      return { durationMinutes: 120 };
    case 'COUNT':
      return { count: 20 };
    case 'UNTIL':
      return offers[0] ? { until: offers[0].until } : null;
  }
}

/** «بكرا». */
export const tomorrowOf = (today: string): string => addDays(today, 1);
/** «الأسبوع الجاي»: the next Sunday to Saturday (the week the engine's own relative schedule means). */
export function nextWeekOf(today: string): { from: string; to: string } {
  const from = addDays(today, 7 - weekdayOf(today));
  return { from, to: addDays(from, 6) };
}

const daysBetween = (from: string, to: string): number => daysOf(to) - daysOf(from);
const unitWord = (minutes: number): string => {
  const { amount, unit } = durationParts(minutes);
  return `${amount} ${UNIT_AR[unit]}`;
};
/** What is left, in the nearest whole unit (a countdown, not a promise): minutes under two hours, hours under two days, days after. */
const roughWord = (minutes: number): string => {
  if (minutes < 120) return `${minutes} ${UNIT_AR.MINUTES}`;
  const days = Math.round(minutes / UNIT_MINUTES.DAYS);
  return days >= 2 ? `${days} ${UNIT_AR.DAYS}` : `${Math.round(minutes / UNIT_MINUTES.HOURS)} ${UNIT_AR.HOURS}`;
};

/** The end in words («بتخلص بعد ساعتين…»), for the sentence under the form. */
export function endPhraseAr(end: End | null): string {
  switch (endKindOf(end)) {
    case 'AT':
      return `بتخلص بتاريخ ${end?.at}`;
    case 'DURATION':
      return `بتخلص بعد ${unitWord(end?.durationMinutes ?? 0)}`;
    case 'COUNT':
      return `بتخلص بعد ${end?.count} طلب`;
    case 'UNTIL': {
      const bucket = untilBucketOf(end);
      const label = WIRED.buckets.find((b) => b.key === bucket)?.labelAr;
      return label ? `بتخلص لما يفضى طابور «${label}»` : 'بتخلص لما يتحقق شرط النهاية';
    }
    default:
      return '';
  }
}

/** The small «ينتهي …» line (a countdown where the end is a date or a running duration). `today` and `nowMs` are parameters. */
export function endHintAr(rule: Pick<Rule, 'end' | 'startedAt' | 'endedAt'>, today: string, nowMs: number): string {
  if (rule.endedAt !== undefined) return 'انتهت';
  const end = rule.end;
  switch (endKindOf(end)) {
    case 'AT': {
      if (today === '') return `ينتهي آخر يوم ${end?.at}`;
      const left = daysBetween(today, end?.at ?? today);
      return left < 0 ? `انتهت بتاريخ ${end?.at}` : left === 0 ? 'ينتهي اليوم (آخر يوم)' : `ينتهي بعد ${left === 1 ? 'يوم' : `${left} يوم`} — آخر يوم ${end?.at}`;
    }
    case 'DURATION': {
      const total = end?.durationMinutes ?? 0;
      if (rule.startedAt === undefined) return `ينتهي بعد ${unitWord(total)} من ما تنحفظ`;
      const left = Math.ceil((Date.parse(rule.startedAt) + total * 60_000 - nowMs) / 60_000);
      return left <= 0 ? 'خلصت مدتها' : `ينتهي بعد ${roughWord(left)}`;
    }
    case 'COUNT':
      return `ينتهي بعد ${end?.count} طلب`;
    case 'UNTIL':
      return endPhraseAr(end).replace('بتخلص', 'ينتهي');
    default:
      return '';
  }
}

/** The library card's badge: «عابرة · ينتهي …» while it runs, «انتهت» when it ended; null for a rule that is not a one-off. */
export function oneOffBadgeAr(rule: Rule, today: string, nowMs: number): { text: string; ended: boolean } | null {
  if (!rule.oneOff) return null;
  if (rule.endedAt !== undefined) return { text: 'انتهت', ended: true };
  const hint = endHintAr(rule, today, nowMs);
  return { text: hint === '' ? 'عابرة' : `عابرة · ${hint}`, ended: false };
}
