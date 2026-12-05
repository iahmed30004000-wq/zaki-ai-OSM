import type { Quota, Rule, Selection } from '@/lib/confirmation-center/rules-engine/model';
import { everyWord } from '@/lib/confirmation-center/rules-engine/materials-words';
import { everyMinutesOf, type BucketKey, type QuotaPeriod } from '@/lib/confirmation-center/rules-engine/registry';
import { documentMoves } from '@/lib/confirmation-center/rules-engine/move-chains';
import { describeRule } from '../model';
import { filterPhrases } from '../model/describe';
import type { DayCell, DayRow, DaySeat } from './types';

/**
 * THE WORDS OF THE THREE VIEWS (RE3f; pure). Everything here only says what a door's answer holds — the resolver's buckets, quotas and winning rules — in the page's Jordanian voice.
 * No logic of the engine, no person's name beyond what the door sent.
 */
export const BUCKET_SHORT_AR: Record<BucketKey, string> = {
  NEW: 'الجديد',
  DEFERRED_DUE: 'مؤجّل',
  NO_ANSWER_DUE: 'لا رد',
  NO_ANSWER_EARLY: 'لا رد قبل موعده',
  WINBACK_NEW: 'استرجاع جديد',
  WINBACK_OLD: 'استرجاع قديم',
  RETURNS: 'مرتجع',
  ISSUES: 'مشاكل',
};

export const UNLIMITED_AR = 'بلا حد';
export const NO_RULES_AR = 'ما في قواعد محرك — الأساس هو اللي ماشي';

const pad = (n: number) => String(n).padStart(2, '0');
/** Minutes of the day → «09:30». */
export const clock = (minute: number): string => `${pad(Math.floor(minute / 60) % 24)}:${pad(minute % 60)}`;
export const rangeLabel = (row: DayRow): string => `${clock(row.from)}–${clock(row.to === 1440 ? 1439 : row.to)}`;

export const quotaWord = (left: number | null | undefined): string => (left === null || left === undefined ? UNLIMITED_AR : `باقي ${left}`);
export const capWord = (q: Quota): string => (q === 'UNLIMITED' ? UNLIMITED_AR : String(q));

const PERIOD_AR: Record<QuotaPeriod, string> = { RUN: 'بالتشغيلة', HOUR: 'بالساعة', DAY: 'باليوم', AGENT: 'للموظفة', IN_HAND: 'بإيدها' };
/** «20 باليوم · 5 بالساعة» — the caps of one bucket in numbers. */
export function capsWords(caps: Partial<Record<QuotaPeriod, Quota>> | undefined): string {
  return Object.entries(caps ?? {}).map(([p, q]) => `${capWord(q as Quota)} ${PERIOD_AR[p as QuotaPeriod] ?? (everyMinutesOf(p) !== null ? everyWord(everyMinutesOf(p) as number) : p)}`).join(' · ');
}

export const filterWords = (filter: Selection | null): string => (filter ? filterPhrases(filter).join(' · ') : '');

/** A seat's label: her name only when the door sent one, otherwise «الموظفة رقم N». */
export const seatLabel = (seat: Pick<DaySeat, 'turn' | 'nameAr'>): string => seat.nameAr ?? `الموظفة رقم ${seat.turn}`;

export interface CellView {
  /** `off` she cannot pull there · `base` no rule decided · `rules` a rule did · `oneoff` a one-off did. */
  kind: 'off' | 'base' | 'rules' | 'oneoff';
  text: string;
  /** The small second line: the quota left, or the one-off's badge. */
  note: string;
  title: string;
}

/** One table cell in words: the first bucket she pulls from, how many more follow, and the quota left (a one-off wears «عابرة · باقي …»). */
export function cellView(cell: DayCell): CellView {
  if (!cell.working) return { kind: 'off', text: 'برّا الدوام', note: '', title: 'ما بتسحب بهالوقت (برّا دوامها أو يوم راحة أو حسابها موقوف).' };
  const first = cell.pullFrom ?? cell.buckets[0] ?? null;
  const oneOff = cell.wonBy.some((w) => w.oneOff);
  const text = first ? `${BUCKET_SHORT_AR[first]}${cell.buckets.length > 1 ? ` +${cell.buckets.length - 1}` : ''}` : 'ما في سلة';
  const left = first ? quotaWord(cell.quotaLeft[first]) : '';
  const title = [cell.buckets.map((b) => BUCKET_SHORT_AR[b]).join(' ثم '), ...cell.whyAr].filter((x) => x !== '').join(' · ');
  return { kind: oneOff ? 'oneoff' : cell.wonBy.length > 0 ? 'rules' : 'base', text, note: oneOff ? `عابرة · ${left}` : left, title };
}

/** The row of the table that holds this minute (today's «now» line); `-1` when none. */
export const rowAt = (rows: readonly DayRow[], minute: number | null): number => (minute === null ? -1 : rows.findIndex((r) => r.from <= minute && minute < r.to));

/**
 * «القاعدة بالمختصر» — ONE sentence for a girl: what governs her now (the buckets the resolver gave her, in order) and which saved rule wins (its own sentence, `describeRule`). No rule
 * deciding = the base. The cell is the resolver's own answer for the row of «now».
 */
export function briefSentence(seat: Pick<DaySeat, 'turn' | 'nameAr'>, cell: DayCell | undefined, rules: ReadonlyMap<string, Rule>): string {
  const who = seatLabel(seat);
  if (!cell || !cell.working) return `${who}: برّا دوامها هلق — ما بتسحب.`;
  const pulls = cell.buckets.map((b) => BUCKET_SHORT_AR[b]).join(' ثم ') || 'ما في سلة';
  const won = cell.wonBy.map((w) => rules.get(w.ruleId)).filter((r): r is Rule => r !== undefined);
  if (won.length === 0) return `${who}: بتسحب ${pulls} — بالأساس، ما في قاعدة محرك عليها هلق.`;
  const top = won[won.length - 1];
  return `${who}: بتسحب ${pulls} — القاعدة اللي ماشية «${top.nameAr}»: ${describeRule(top, { moves: documentMoves([...rules.values()]) })}.`;
}
