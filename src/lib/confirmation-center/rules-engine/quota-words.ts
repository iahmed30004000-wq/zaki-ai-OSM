import { everyMinutesOf, type QuotaPeriod } from './registry';

/**
 * WHAT SHE IS TOLD WHEN HER QUOTAS ARE ALL USED (RE2a3) — in the desk's Jordanian voice. Pure.
 *
 * `closedBy` is, per closed bucket, the periods of its quota that are used up. When it reopens is said only where the resolver knows it: a bucket closed by the HOUR
 * only reopens within the hour, one closed by the DAY (or by her whole day's count) at the next day's start; a quota per run or in her hand has no clock, so no time is
 * promised. The earliest bucket to reopen decides; if any bucket's reopening is unknown, none is promised.
 */
export const EXHAUSTED_AR = 'خلّصتي حصتك بهالوقت';

type Reopens = 'HOUR' | 'DAY' | 'UNKNOWN';

const reopensOf = (periods: readonly QuotaPeriod[]): Reopens => {
  // A quota «every N minutes» reopens within N minutes — said only when that is within the hour.
  if (periods.length === 0 || periods.some((p) => p === 'RUN' || p === 'IN_HAND' || (everyMinutesOf(p) ?? 0) > 60)) return 'UNKNOWN';
  return periods.some((p) => p === 'DAY' || p === 'AGENT') ? 'DAY' : 'HOUR';
};

export function exhaustedSentence(closedBy: readonly (readonly QuotaPeriod[])[]): string {
  const when = closedBy.map(reopensOf);
  if (when.length === 0 || when.includes('UNKNOWN')) return EXHAUSTED_AR;
  return when.includes('HOUR') ? `${EXHAUSTED_AR} — بتنفتح من جديد خلال ساعة` : `${EXHAUSTED_AR} — بتنفتح من جديد بكرا`;
}
