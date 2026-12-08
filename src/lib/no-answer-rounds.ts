import { zonedTimeToInstant, type BusinessCalendar } from './business-calendar';
import { CUSTOMER_CALLBACK_RESULT, NO_ANSWER_LIMIT, NO_ANSWER_RESULTS } from './confirmation-workflow';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «لا رد» IN ROUNDS — THE RULES, WITH NOTHING READ (the owner, 4/11: «بنمشي ع اخر خطة»).
 *
 * Behind a switch that is OFF unless the owner turns it on (`no-answer-rounds-switch.ts`). With it OFF none of R1, R1b, R2, R3
 * and R5 is asked and the rotation works exactly as before: an order with one logged attempt stays with its agent, and the
 * third no-answer of all time closes it at once. R4, the pull's order, and the cap on what one agent holds
 * (`CLAIM_CAPS`) are NOT behind the switch since 7/11 — they are the same with it on or off.
 *
 * With it ON:
 *
 *   R1 · LET GO — an order whose trailing run of no-answers (after the last call that reached somebody and after she took
 *        it) started TWELVE WORKING hours ago (the owner, 8/11: «12 ساعة عمل» — it was six on 7/11) — counted from the
 *        switch when the run is older than it (6/11) — goes back to the shared queue, and the customer's other orders held
 *        for her go with it. So does a re-pulled order nobody has touched since it was taken, after the same ninety
 *        working minutes as an untouched one.
 *   R1b · A DATE WITH NOTHING LOGGED AFTER IT (7/11) — an order held with a date (a postponement, a callback the customer asked
 *        for) stays with her until three working hours after the LATER of its dates; if she held it through that date and
 *        nothing at all was logged on it from that instant on (`OPENED` included, anybody's), it goes back too, with its own reason
 *        (`DUE_RELEASE_REASON`). Its status and dates are not touched: a postponed order stays postponed and, being due, the
 *        pull offers it. The same three hours are a grace for R1: no run releases a dated order before them.
 *   R2 · A ROUND — presses of «لا يرد» within three working hours of the round's first count once. ONE function
 *        (`countedRounds`) answers it for the close, the desk's counter and the desk's two tabs.
 *   R3 · THE CLOSE — the third counted round closes the order only when the rounds fall on at least two different days.
 *   R4 · THE PULL — after what is held for her, an order nobody has rung yet comes first: before a due postponed one and
 *        before one that was rung already (the owner, 7/11: «الأولوية دائما للطلبات الجديدة»). R4 is the one rule here that
 *        is NOT behind the switch any more — the pull is the same with it on or off (`pickNextCandidate`).
 *   R5 · A DIAL FIRST — a no-answer counts as a round only if the same agent pressed «اتصل» (an `OPENED` line) on the
 *        order since the previous counted round. Otherwise it is kept and shown, and still starts the twelve hours of R1.
 *
 * ── «REACHED» ──
 *
 * Every result that is not a no-answer (`NO_ANSWER_RESULTS`) and not a button press (`OPENED`) or a message
 * (`MESSAGE_SENT`), which claim no outcome. The supervisor board (`no-answer-watch.ts`) reads the same three classes.
 *
 * ── THE CALENDAR, ONCE ──
 *
 * `businessMinutesBetween` used to build date formatters for every day it walks (it keeps them now, `business-calendar.ts`),
 * and calling it per order once stalled the one server process (`no-answer-watch.ts`, `workingMinutesBack`). `workClock`
 * places each working day ONCE per request and answers every pair from that, so a desk of 250 orders is a handful of days
 * placed and arithmetic on instants. `no-answer-rounds.test.ts` holds it to `businessMinutesBetween` on hundreds of instants.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Presses within this many working minutes of a round's first are the same round. */
export const ROUND_GAP_BUSINESS_MINUTES = 180;
/**
 * A trailing run of no-answers this many working minutes old lets the order go back to the queue: TWELVE working hours (the
 * owner, 8/11 — it was six since 7/11, and three before). A «لا يرد» order stays with the agent who rang it for that long
 * before it returns to the queue by itself; the «اتصلي هلّق» rule (`work-first.ts`) is what makes her ring it in the meantime.
 */
export const ROUND_RELEASE_BUSINESS_MINUTES = 720;
/** A re-pulled order nobody touched goes back after the same time as an untouched one (`AUTO_RELEASE_BUSINESS_MINUTES`). */
export const REPULL_RELEASE_BUSINESS_MINUTES = 90;
/**
 * A held order with a date stays with her until this many working minutes after the LATER of its dates (R1b). After that it
 * goes back if nothing was logged on it since the date; before it, no run releases it.
 */
export const DUE_RELEASE_BUSINESS_MINUTES = 180;
/**
 * She is on it: an attempt of any kind (a «اتصل» included) by the agent who holds the order, this many working minutes ago or
 * less, keeps it with her for this pass — a release never takes an order out of her hands in the middle of a call.
 */
export const HOLDER_ACTIVE_BUSINESS_MINUTES = 15;
/** The counted rounds must fall on at least this many different days before they close an order. */
export const ROUND_CLOSE_MIN_DAYS = 2;

/** The claim-history reasons of the three releases — named in Arabic in the order timeline (`order-timeline.ts`). */
export const ROUND_RELEASE_REASON = 'AUTO_RELEASE_NO_ANSWER_ROUND';
export const REPULL_RELEASE_REASON = 'AUTO_RELEASE_REPULLED_UNTOUCHED';
/** R1b: a dated order with no attempt logged on it after its date. */
export const DUE_RELEASE_REASON = 'AUTO_RELEASE_DATE_PASSED';

/**
 * What the switch says: off, or on since a moment. No clock of R1 runs before that moment — a run older than the switch
 * starts its working hours when it went on (6/11) — and the close (R3) counts what the desk shows.
 */
export interface RoundsSwitch {
  enabled: boolean;
  enabledAt: Date | null;
}
export const ROUNDS_OFF: RoundsSwitch = Object.freeze({ enabled: false, enabledAt: null }) as RoundsSwitch;

/** On, with a moment it went on — the only state in which any rule here applies. */
export function roundsOn(sw: RoundsSwitch | null | undefined): sw is RoundsSwitch & { enabledAt: Date } {
  return !!sw && sw.enabled === true && sw.enabledAt instanceof Date && !Number.isNaN(sw.enabledAt.getTime());
}

export const NOT_A_CALL: string[] = ['OPENED', 'MESSAGE_SENT', CUSTOMER_CALLBACK_RESULT];

export function isNoAnswer(result: string): boolean {
  return (NO_ANSWER_RESULTS as readonly string[]).includes(result);
}

/** Somebody was reached: neither a no-answer nor a press that claims no outcome. */
export function isReaching(result: string): boolean {
  return !isNoAnswer(result) && !NOT_A_CALL.includes(result);
}

// ───────────────────────── the working clock ─────────────────────────

export interface WorkClock {
  /** Working minutes between two instants, floored — `businessMinutesBetween`'s answer. */
  minutesBetween(a: Date, b: Date): number;
  /** The latest instant with at least `minutes` working minutes between it and `from`. */
  back(from: Date, minutes: number): Date;
  /**
   * The earliest instant with at least `minutes` working minutes between `from` and it — the mirror of `back`. A `from` outside
   * working hours starts counting when the next day opens. Answers the end of time (8.64e15 ms) when the calendar has no
   * working day at all, so nothing is ever ready.
   */
  forward(from: Date, minutes: number): Date;
  /** The local calendar date of an instant, `yyyy-mm-dd`. */
  dayKey(at: Date): string;
}

function hhmm(value: string, fallbackHour: number): { hour: number; minute: number } {
  // Exactly as the business calendar reads it (`parseHhMm` there).
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? '');
  if (!m) return { hour: fallbackHour, minute: 0 };
  return { hour: Math.min(23, Number(m[1])), minute: Math.min(59, Number(m[2])) };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** One clock per request: each local day is placed once, whatever the number of orders asked about. */
export function workClock(cal: BusinessCalendar): WorkClock {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: cal.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const from = hhmm(cal.workHoursStart, 9);
  const to = hhmm(cal.workHoursEnd, 17);
  const windows = new Map<number, { start: number; end: number } | null>();

  /** Days since the epoch of the local calendar date of an instant. */
  const localDay = (at: Date): number => {
    const p = Object.fromEntries(fmt.formatToParts(at).map((x) => [x.type, x.value]));
    return Math.round(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / DAY_MS);
  };
  const windowOf = (day: number) => {
    if (windows.has(day)) return windows.get(day)!;
    const date = new Date(day * DAY_MS);
    let win: { start: number; end: number } | null = null;
    if (!cal.weekendDays.includes(date.getUTCDay())) {
      const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
      const start = zonedTimeToInstant(cal.timezone, y, m, d, from.hour, from.minute).getTime();
      const end = zonedTimeToInstant(cal.timezone, y, m, d, to.hour, to.minute).getTime();
      if (end > start) win = { start, end };
    }
    windows.set(day, win);
    return win;
  };

  return {
    minutesBetween(a, b) {
      if (b <= a) return 0;
      let total = 0;
      const last = localDay(b);
      for (let day = localDay(a); day <= last; day++) {
        const win = windowOf(day);
        if (!win) continue;
        const lo = Math.max(win.start, a.getTime());
        const hi = Math.min(win.end, b.getTime());
        if (hi > lo) total += hi - lo;
      }
      return Math.floor(total / 60_000);
    },
    back(at, minutes) {
      let remaining = minutes * 60_000;
      const first = localDay(at);
      for (let day = first; day > first - 400; day--) {
        const win = windowOf(day);
        if (!win) continue;
        const end = Math.min(win.end, at.getTime());
        if (end <= win.start) continue;
        if (end - win.start >= remaining) return new Date(end - remaining);
        remaining -= end - win.start;
      }
      return new Date(-8.64e15); // no working time at all: nothing is ever old enough
    },
    forward(at, minutes) {
      let remaining = minutes * 60_000;
      const first = localDay(at);
      for (let day = first; day < first + 400; day++) {
        const win = windowOf(day);
        if (!win) continue;
        const start = Math.max(win.start, at.getTime());
        if (win.end <= start) continue;
        if (win.end - start >= remaining) return new Date(start + remaining);
        remaining -= win.end - start;
      }
      return new Date(8.64e15); // no working time at all: nothing is ever ready
    },
    dayKey(at) {
      return new Date(localDay(at) * DAY_MS).toISOString().slice(0, 10);
    },
  };
}

// ───────────────────────── R2 · R3 · R5: the rounds ─────────────────────────

export interface AttemptFact {
  createdAt: Date | string;
  result: string;
  employeeId?: string | null;
  attemptNumber?: number | null;
}

export interface Rounds {
  /** The no-answers that started a counted round, in order. */
  counted: Date[];
  /** Different local days those rounds fall on. */
  days: number;
}

const at = (a: AttemptFact) => new Date(a.createdAt);

/** Oldest first; the attempt number breaks a tie of the same instant. */
export function chronological(attempts: readonly AttemptFact[]): AttemptFact[] {
  return [...attempts].sort((x, y) => at(x).getTime() - at(y).getTime() || (x.attemptNumber ?? 0) - (y.attemptNumber ?? 0));
}

/**
 * THE ONE ANSWER TO «WHICH ROUND IS THIS ORDER ON» — for the close (R3), the desk's «جولة n من 3» and its two tabs.
 *
 * A no-answer starts a counted round when it is at least `ROUND_GAP_BUSINESS_MINUTES` working minutes after the previous
 * counted round started (R2), and the same agent pressed «اتصل» on the order since that round (R5). Otherwise it is part of
 * the round already running, or a press nobody proved was a call: kept, shown in the history, never counted.
 *
 * Never more than the counts the switch-off rule makes: every counted round is a no-answer, so with the switch on an order
 * can only close LATER than it would have with it off, never sooner.
 */
export function countedRounds(attempts: readonly AttemptFact[], clock: WorkClock): Rounds {
  const counted: Date[] = [];
  let dialled = new Set<string>();
  for (const a of chronological(attempts)) {
    const who = a.employeeId ?? '';
    if (a.result === 'OPENED') {
      dialled.add(who);
      continue;
    }
    if (!isNoAnswer(a.result)) continue;
    const prev = counted[counted.length - 1];
    const spaced = !prev || clock.minutesBetween(prev, at(a)) >= ROUND_GAP_BUSINESS_MINUTES;
    if (!spaced || !dialled.has(who)) continue;
    counted.push(at(a));
    dialled = new Set();
  }
  return { counted, days: new Set(counted.map((d) => clock.dayKey(d))).size };
}

/** R3: the rounds that close an order — three counted, on at least two different days. */
export function roundsClose(rounds: Rounds): boolean {
  return rounds.counted.length >= NO_ANSWER_LIMIT && rounds.days >= ROUND_CLOSE_MIN_DAYS;
}

/**
 * THE CYCLE: the attempts since the last call that reached somebody, oldest first — nothing in it but no-answers and presses
 * (a «اتصل», a sent message). Empty when the last attempt reached the customer (a decision to take, not a call to make) or when
 * the order has no attempt at all. `work-first.ts` asks it to tell an order that is still in the no-answer cycle from one that
 * is not.
 */
export function sinceLastReached(attempts: readonly AttemptFact[]): AttemptFact[] {
  const sorted = chronological(attempts);
  let from = 0;
  sorted.forEach((a, i) => {
    if (isReaching(a.result)) from = i + 1;
  });
  return sorted.slice(from);
}

// ───────────────────────── R1: letting go ─────────────────────────

export interface HeldFacts {
  claimedAt: Date | string;
  /** Who holds it — an attempt of hers in the last `HOLDER_ACTIVE_BUSINESS_MINUTES` keeps it. */
  claimedById?: string | null;
  postponedUntil?: Date | string | null;
  nextFollowUpAt?: Date | string | null;
}

/** The cut-offs of one release pass — computed once per call, never per order. */
export interface ReleaseCutoffs {
  /** A trailing run that started at or before this is twelve working hours old. */
  round: Date;
  /** A re-pulled claim taken at or before this is ninety working minutes old. */
  repull: Date;
  /** A date at or before this is three working hours old: the grace of a dated order is over (R1b). */
  promise: Date;
  /** An attempt by the holder AFTER this is «she is on it right now». */
  recent: Date;
}

export function releaseCutoffs(now: Date, clock: WorkClock): ReleaseCutoffs {
  return {
    round: clock.back(now, ROUND_RELEASE_BUSINESS_MINUTES),
    repull: clock.back(now, REPULL_RELEASE_BUSINESS_MINUTES),
    promise: clock.back(now, DUE_RELEASE_BUSINESS_MINUTES),
    recent: clock.back(now, HOLDER_ACTIVE_BUSINESS_MINUTES),
  };
}

/** The LATER of the order's two dates (a postponement, a callback), or null when it has none. */
function laterDate(order: HeldFacts): number | null {
  const times = [order.postponedUntil, order.nextFollowUpAt]
    .filter((v): v is Date | string => !!v)
    .map((v) => new Date(v).getTime())
    .filter((n) => !Number.isNaN(n));
  return times.length ? Math.max(...times) : null;
}

/**
 * WHY THIS HELD ORDER GOES BACK TO THE QUEUE — or null when it stays with her. Pure: one comparison per attempt against the
 * pass's cut-offs.
 *
 *   · no attempt at all is the ninety-minute rule's (`releaseStaleClaims`), not this one's;
 *   · a date (a postponement or a callback the customer asked for) keeps it until `DUE_RELEASE_BUSINESS_MINUTES` working
 *     minutes after the LATER of its dates — ahead of now, or just passed — whatever else (R1b's grace, and the switch's
 *     own notice, as for a run below);
 *   · after that, held through the date (taken before it) and nothing logged on it from that instant on — by anybody,
 *     `OPENED` included, an attempt AT the date's own instant counts — is `DUE_RELEASE_REASON`. An order taken AFTER its date
 *     is not this one's: it has no date she held it through, and it gets the ninety minutes of a re-pull below, as before;
 *   · an attempt by the agent who holds it in the last `HOLDER_ACTIVE_BUSINESS_MINUTES` working minutes keeps it;
 *   · worked before, and nothing logged since she took it: `REPULL_RELEASE_REASON`, ninety working minutes after she took
 *     it or after the switch went on, whichever is later;
 *   · otherwise the no-answers after the last call that reached somebody and after she took it: twelve working hours after
 *     the first of them, or after the switch went on when that is later, is `ROUND_RELEASE_REASON`.
 */
export function roundsReleaseReason(
  order: HeldFacts,
  attempts: readonly AttemptFact[],
  sw: { enabledAt: Date },
  cut: ReleaseCutoffs
): typeof ROUND_RELEASE_REASON | typeof REPULL_RELEASE_REASON | typeof DUE_RELEASE_REASON | null {
  if (attempts.length === 0) return null;

  const claimedAt = new Date(order.claimedAt).getTime();
  const enabledAt = sw.enabledAt.getTime();

  const dated = laterDate(order);
  if (dated !== null) {
    // The grace: three working hours after the date (after the switch, if that is later) it is still hers.
    if (Math.max(dated, enabledAt) > cut.promise.getTime()) return null;
    // Held through the date and nothing was logged on it from that instant on. It goes back; status and dates stay. An attempt
    // logged at the very millisecond of the date counts as started (`>=`, as the re-pull branch below reads `claimedAt`).
    if (claimedAt <= dated && !attempts.some((a) => at(a).getTime() >= dated)) return DUE_RELEASE_REASON;
  }

  // She is on the call (or just was): not this pass.
  if (order.claimedById && attempts.some((a) => a.employeeId === order.claimedById && at(a).getTime() > cut.recent.getTime())) {
    return null;
  }

  const sorted = chronological(attempts);

  if (!sorted.some((a) => at(a).getTime() >= claimedAt)) {
    return Math.max(claimedAt, enabledAt) <= cut.repull.getTime() ? REPULL_RELEASE_REASON : null;
  }

  /*
   * THE PILE FROM BEFORE THE SWITCH GOES BACK TOO (the owner, 6/11: «ع الفاضي ما انسحب منها الطلبات»). A run of no-answers
   * that started before the switch went on is still a run — 237 orders on one desk said so — but its twelve working hours
   * are counted FROM THE SWITCH, never from the old press: turning it on gives every desk twelve working hours' notice, and
   * nothing leaves the moment it is pressed. A call that reached somebody before the switch still ends the run before it.
   */
  let anchor = claimedAt;
  for (const a of sorted) if (isReaching(a.result)) anchor = Math.max(anchor, at(a).getTime() + 1);
  const run = sorted.find((a) => isNoAnswer(a.result) && at(a).getTime() >= anchor);
  if (!run) return null;
  return Math.max(at(run).getTime(), enabledAt) <= cut.round.getTime() ? ROUND_RELEASE_REASON : null;
}
