/**
 * WHAT A CARD ON «طلباتي» SAYS ABOUT ITS OWN CASE (Part 4 of the card v2, `docs/design/confirmation-card-v2.md` — «CASE INFO BOX — EXACT LINES»).
 *
 * The girl never opens another screen to learn what this call is. Each case has a few facts the system already knows — who rang last and what came of it, who put it off and
 * why, why the old order was lost, what the courier said about the parcel that came back, that the customer rang us, that another order of his is alive — and this file turns
 * them into the lines the card prints. PURE: rows in, lines out; no database, no clock of its own (the instant and the store's zone are parameters) and no customer name or phone
 * (an agent's name, an order number and codes are all it ever holds). The reader that fetches the rows is `confirmation-card-facts-read.ts`.
 *
 * A fact that is missing is not printed: never «undefined», «null», «—» or an empty label (`line`).
 */

export interface FactLine {
  /** The medium-weight label before the colon; absent for a sentence that stands alone. */
  label?: string;
  value: string;
  /** A red line (the duplicate warning). */
  danger?: boolean;
  /** Where the line leads, when it leads somewhere (the other order). */
  href?: string;
}

export interface CardFacts {
  lines: FactLine[];
  /** Under the buttons, on the last attempt only. */
  lastAttempt?: string;
  /** The other live order of the same customer (an extra red «مكرر؟» badge, and a red line). */
  duplicate?: { orderId: string; number: string };
  /** The customer rang us and the order was taken through «الزبون على الخط»: the card carries no call buttons. */
  callback?: boolean;
}

/** One logged contact, the columns the lines need. */
export interface AttemptFact {
  agent: string | null;
  at: Date;
  result: string;
  method: string;
}

export interface PostponeFact {
  agent: string | null;
  at: Date;
  note: string | null;
}

const NO_ANSWER_WORD: Record<string, string> = {
  NO_ANSWER: 'لا يرد',
  BUSY: 'مشغول',
  UNREACHABLE: 'مغلق أو خارج التغطية',
};

/** The result codes that mean «nobody was reached» (`NO_ANSWER_RESULTS`), kept in step by a test. */
export const NOBODY_REACHED = Object.keys(NO_ANSWER_WORD);

export const LAST_ATTEMPT_WORDS = 'آخر محاولة: إذا ما رد بيتسكّر تلقائي حسب القواعد';
export const CALLBACK_WORDS = 'بينسجّل اتصال من الزبون، فبيفتح التأكيد بلا ما ترن';

const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** Western digits, 24-hour, on the store's clock; a broken zone reads as UTC. */
function partsOf(at: Date, timeZone: string): { y: number; m: number; d: number; hh: string; mm: string; weekday: number } {
  const read = (tz: string) => {
    const f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', weekday: 'short',
    });
    const o: Record<string, string> = {};
    for (const p of f.formatToParts(at)) o[p.type] = p.value;
    return {
      y: Number(o.year), m: Number(o.month), d: Number(o.day), hh: o.hour.padStart(2, '0'), mm: o.minute.padStart(2, '0'),
      weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday),
    };
  };
  try {
    return read(timeZone);
  } catch {
    return read('UTC');
  }
}

const dayNumber = (p: { y: number; m: number; d: number }) => Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86_400_000);

/**
 * «اليوم / أمس / <weekday>» for under seven days, otherwise d/m — then the 24-hour time. A date ahead of now reads «اليوم / بكرا / <weekday>» the same way.
 * `withTime: false` leaves the hour off (a date nobody gave an hour to).
 */
export function whenWords(at: Date, now: Date, timeZone: string, withTime = true): string {
  const a = partsOf(at, timeZone);
  const n = partsOf(now, timeZone);
  const diff = dayNumber(n) - dayNumber(a);
  let day: string;
  if (diff === 0) day = 'اليوم';
  else if (diff === 1) day = 'أمس';
  else if (diff === -1) day = 'بكرا';
  else if (Math.abs(diff) < 7) day = WEEKDAY_AR[a.weekday] ?? `${a.d}/${a.m}`;
  else day = `${a.d}/${a.m}`;
  return withTime ? `${day} ${a.hh}:${a.mm}` : day;
}

/** Whole days between two instants on the store's calendar (never below zero). */
export function daysAgo(at: Date, now: Date, timeZone: string): number {
  return Math.max(0, dayNumber(partsOf(now, timeZone)) - dayNumber(partsOf(at, timeZone)));
}

/** «قبل N أيام» in the words a person says it. */
export function daysAgoWords(n: number): string {
  if (n <= 0) return 'اليوم';
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  if (n <= 10) return `${n} أيام`;
  return `${n} يوم`;
}

/** A line, or nothing when a part is missing: the one place a blank is refused. */
const line = (label: string | undefined, value: string | null | undefined): FactLine | null => {
  const v = (value ?? '').trim();
  if (!v) return null;
  return label ? { label, value: v } : { value: v };
};

const some = (ls: Array<FactLine | null>): FactLine[] => ls.filter((l): l is FactLine => l !== null);

const who = (agent: string | null | undefined, at: Date, now: Date, tz: string, tail: string | null) =>
  [agent?.trim() || null, whenWords(at, now, tz)].filter(Boolean).join(' — ') + (tail ? ` · ${tail}` : '');

/**
 * «لا رد»: who rang last and what came of it, then the one before — at most two lines. A WhatsApp sent after the last no-answer is said on the first line.
 * `attempts` come in any order; only the «nobody was reached» ones are lines, and the newest is first.
 */
export function noAnswerFacts(attempts: readonly AttemptFact[], ctx: { now: Date; timeZone: string; lastAttempt: boolean }): CardFacts {
  const reached = [...attempts].filter((a) => a.result in NO_ANSWER_WORD).sort((a, b) => b.at.getTime() - a.at.getTime());
  const newest = reached[0];
  const lines: FactLine[] = [];
  if (newest) {
    const wa = attempts.some((a) => a.method === 'WHATSAPP' && a.result === 'MESSAGE_SENT' && a.at.getTime() >= newest.at.getTime());
    const first = who(newest.agent, newest.at, ctx.now, ctx.timeZone, NO_ANSWER_WORD[newest.result]) + (wa ? ' · انبعتله واتساب' : '');
    lines.push({ label: 'آخر مين سحبه', value: first });
    const before = reached[1];
    if (before) lines.push({ label: 'قبلها', value: who(before.agent, before.at, ctx.now, ctx.timeZone, NO_ANSWER_WORD[before.result]) });
  }
  return { lines, ...(ctx.lastAttempt ? { lastAttempt: LAST_ATTEMPT_WORDS } : {}) };
}

/** «مؤجل»: the appointment, who put it off and why, how many times. */
export function deferredFacts(
  o: { postponedUntil: Date | null; preferredTime: string | null; postponeCount: number },
  by: PostponeFact | null,
  ctx: { now: Date; timeZone: string },
): CardFacts {
  const when = o.postponedUntil ? whenWords(o.postponedUntil, ctx.now, ctx.timeZone) : null;
  const preferred = (o.preferredTime ?? '').trim();
  const appointment = when ? `${when}${preferred ? ` — الوقت المفضّل ${preferred}` : ''}` : preferred ? `الوقت المفضّل ${preferred}` : null;
  const note = (by?.note ?? '').trim();
  const whoPut = by ? who(by.agent, by.at, ctx.now, ctx.timeZone, note ? `«${note}»` : null) : null;
  return {
    lines: some([
      line('الموعد', appointment),
      line('مين أجّله', whoPut),
      line('مرات التأجيل', o.postponeCount > 0 ? String(o.postponeCount) : null),
    ]),
  };
}

export interface LostOrderFact {
  number: string;
  lostAt: Date | null;
  reasonAr: string | null;
  lostBy: string | null;
  /** After shipping: the parcel came back. */
  returned: boolean;
  courier: string | null;
  courierSaid: string | null;
  backOnShelf: boolean;
}

/** «استرجاع» (a lost order) and «مرتجع» (a parcel that came back): why the old order is gone. */
export function lostOrderFacts(old: LostOrderFact | null, ctx: { now: Date; timeZone: string }): CardFacts {
  if (!old) return { lines: [] };
  const ago = old.lostAt ? daysAgoWords(daysAgo(old.lostAt, ctx.now, ctx.timeZone)) : null;
  if (old.returned) {
    const from = [old.courier ? `رجع من ${old.courier.trim()}` : 'رجع', ago ? `قبل ${ago}` : null].filter(Boolean).join(' ');
    const said = (old.courierSaid ?? '').trim();
    return {
      lines: some([
        line('الطرد القديم', `${old.number} — ${from}`),
        line('الشركة بتقول', said ? `${said}${old.backOnShelf ? ' · القطع رجعت عالرف' : ''}` : old.backOnShelf ? 'القطع رجعت عالرف' : null),
      ]),
    };
  }
  const cancelled = ago ? `انلغى من ${ago}` : 'انلغى';
  const reason = [old.reasonAr?.trim() || null, old.lostBy?.trim() ? `ألغاه: ${old.lostBy.trim()}` : null].filter(Boolean).join(' · ');
  return { lines: some([line('الطلب القديم', `${old.number} — ${cancelled}`), line('السبب', reason)]) };
}

/** «الزبون رجع رن»: what the order was before he rang, and why there are no call buttons. */
export function callbackFacts(was: { caseWord: string; agent: string | null }): CardFacts {
  const before = `كان «${was.caseWord}»${was.agent?.trim() ? ` عند ${was.agent.trim()}` : ''}`;
  return { lines: [{ value: `${before} · ${CALLBACK_WORDS}` }], callback: true };
}

/** The red line: another order of the same number is alive. */
export function duplicateLine(twin: { id: string; orderNumber: string; statusAr: string }): FactLine {
  return {
    value: `في طلب تاني شغّال لنفس الرقم: ${twin.orderNumber} — ${twin.statusAr}`,
    danger: true,
    href: `/orders?highlight=${encodeURIComponent(twin.id)}`,
  };
}

/** Joins what a case says and what the duplicate adds — the duplicate line first, it is a warning. */
export function withDuplicate(facts: CardFacts, twin: { id: string; orderNumber: string; statusAr: string } | null): CardFacts {
  if (!twin) return facts;
  return { ...facts, duplicate: { orderId: twin.id, number: twin.orderNumber }, lines: [duplicateLine(twin), ...facts.lines] };
}
