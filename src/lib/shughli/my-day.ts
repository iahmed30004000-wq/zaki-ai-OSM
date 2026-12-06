import type { Prisma } from '@prisma/client';
import { zonedParts, zonedTimeToInstant, type BusinessCalendar } from '../business-calendar';
import { centerAt, readStoreCenter } from '../confirmation-center/store-settings';
import { readSeats } from '../confirmation-center/turn-seats';
import { PULL_PACE } from '../confirmation-rules';
import { NO_ANSWER_RESULTS } from '../confirmation-workflow';
import { confirmationRuleOnce } from '../confirmation-rule-settings';
import type { db } from '../db';
import { notDuplicateCancelLog } from '../duplicate-cancel';
import { shiftCalendar } from '../employee-shift';
import { pullPaceOf } from '../employee-numbers';
import { PULL_REASON } from '../held-flow';
import { cadenceWorkWindow } from '../no-answer-cadence';
import { listRowsWhere, notOnAPrivateList } from '../winback-private-list';
import { CLAIM_CAPS, type PullStep } from '../confirmation-queue';
import { CUSTOMER_CALLED_BACK_REASON } from '../customer-on-the-line';
import { hhmmToMinutes } from '../work-hours';
import type { HerHour, MyDay } from './my-day-words';

type Client = Prisma.TransactionClient | typeof db;

/**
 * «شغلي» — HER HEADER, HER THIRD CAP AND HER NUMBERS OF TODAY. Read only: not one row is written, and every query is bound to ONE person — the one asking.
 * Nothing of another agent and nothing of a customer is in the answer.
 *
 * «Today» is the STORE's day (its country's timezone), as the end-of-day report counts it.
 */
export interface MyDayAsk {
  companyId: string;
  storeId: string;
  userId: string;
  mayPull: boolean;
  country: { timezone: string; workHoursStart?: string | null; workHoursEnd?: string | null; weekendDays?: number[] | null };
  now: Date;
}

export function storeDayOf(now: Date, timezone: string): { from: Date; to: Date; weekday: number } {
  const p = zonedParts(now, timezone);
  const from = zonedTimeToInstant(timezone, p.year, p.month, p.day, 0, 0);
  // The next local midnight, found from a moment safely inside the next day (a day is 23–25 hours long across a clock change).
  const n = zonedParts(new Date(from.getTime() + 36 * 3_600_000), timezone);
  const to = zonedTimeToInstant(timezone, n.year, n.month, n.day, 0, 0);
  return { from, to, weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() };
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** One forced rotation as it reads for her seat: only a special hour of her own can be said as a time — the rotation's depends on who is on duty. */
export function herHourOf(rotation: { slotMinutes: number } | null, ownHour: string | null): HerHour {
  if (!rotation) return { kind: 'NONE' };
  const from = ownHour === null ? null : hhmmToMinutes(ownHour);
  return from === null ? { kind: 'BY_TURN' } : { kind: 'OWN', from: clock(from), to: clock(from + rotation.slotMinutes) };
}

async function centreOf(client: Client, ask: MyDayAsk): Promise<Pick<MyDay, 'mode' | 'manualSubMode' | 'noAnswerHour' | 'winbackHour'>> {
  const unknown = { mode: 'RULES' as const, manualSubMode: 'SUPERVISOR_ASSIGNS' as const, noAnswerHour: null, winbackHour: null };
  try {
    const stored = await readStoreCenter(client, ask.companyId, ask.storeId);
    if (stored.unreadable) return unknown;
    const settings = centerAt(stored.doc, ask.now.getTime()).rule;
    const seat = (await readSeats(client, ask.companyId, ask.storeId)).find((s) => s.userId === ask.userId);
    return {
      mode: settings.mode,
      manualSubMode: settings.manualSubMode,
      noAnswerHour: herHourOf(settings.forced.noAnswer, seat?.noAnswerHour ?? null),
      winbackHour: seat && !seat.takesWinback ? { kind: 'NOT_TAKING' } : herHourOf(settings.forced.winback, seat?.winbackHour ?? null),
    };
  } catch {
    return unknown;
  }
}

async function attendanceOf(client: Client, ask: MyDayAsk, day: { from: Date; to: Date }): Promise<MyDay['attendance']> {
  const marks = await client.attendanceMark.findMany({
    where: { companyId: ask.companyId, userId: ask.userId, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: day.from, lt: day.to } },
    orderBy: { at: 'asc' },
    select: { kind: true, at: true },
  });
  const last = marks[marks.length - 1];
  if (!last) return { state: 'NONE', since: null };
  return last.kind === 'CHECK_IN' ? { state: 'IN', since: last.at.toISOString() } : { state: 'OUT', since: last.at.toISOString() };
}

async function workHoursOf(client: Client, ask: MyDayAsk, weekday: number): Promise<MyDay['workHours']> {
  const own = await client.user.findFirst({ where: { id: ask.userId }, select: { shiftStart: true, shiftEnd: true, restDays: true } });
  const window = cadenceWorkWindow(ask.country.workHoursStart, ask.country.workHoursEnd);
  const country: BusinessCalendar = { workHoursStart: window.start, workHoursEnd: window.end, weekendDays: ask.country.weekendDays ?? [], timezone: ask.country.timezone };
  const hers = shiftCalendar(own, country);
  return { from: hers.workHoursStart, to: hers.workHoursEnd, restToday: hers.weekendDays.includes(weekday) };
}

/** Her pulls inside the rolling window — the very lines the pull's pace counts (`CLAIMED` / `PULL_NEXT`), in any store, released since or not. */
async function paceOf(client: Client, ask: MyDayAsk): Promise<MyDay['pace']> {
  if (!ask.mayPull) return null;
  const since = new Date(ask.now.getTime() - PULL_PACE.windowMinutes * 60_000);
  const used = await client.orderClaimHistory.count({ where: { userId: ask.userId, action: 'CLAIMED', reason: PULL_REASON, createdAt: { gt: since } } });
  const pace = await pullPaceOf(client, ask.companyId, ask.now.getTime(), { userId: ask.userId, storeId: ask.storeId, timezone: ask.country.timezone }, confirmationRuleOnce(client, ask.companyId, ask.now.getTime()));
  return { used, perHour: pace.value, windowMinutes: PULL_PACE.windowMinutes };
}

const distinct = <T>(rows: readonly T[], key: (r: T) => string) => [...new Set(rows.map(key))];

async function todayOf(client: Client, ask: MyDayAsk, day: { from: Date; to: Date }): Promise<MyDay['today']> {
  const { companyId, storeId, userId } = ask;
  const inDay = { gte: day.from, lt: day.to };
  const [pulls, confirmed, calls, moves] = await Promise.all([
    client.orderClaimHistory.findMany({
      where: { companyId, userId, action: 'CLAIMED', reason: PULL_REASON, createdAt: inDay, order: { storeId } },
      select: { orderId: true },
    }),
    client.order.findMany({ where: { companyId, storeId, confirmedById: userId, confirmedAt: inDay }, select: { id: true } }),
    client.orderContactAttempt.findMany({
      where: { companyId, employeeId: userId, result: { in: [...NO_ANSWER_RESULTS] }, createdAt: inDay, order: { storeId } },
      select: { orderId: true },
    }),
    client.orderStatusLog.findMany({
      where: { companyId, changedById: userId, statusType: 'CONFIRMATION', newValue: { in: ['POSTPONED', 'FOLLOW_UP_REQUIRED', 'REJECTED', 'CANCELLED'] }, createdAt: inDay, order: { storeId }, AND: [notDuplicateCancelLog] },
      select: { orderId: true, newValue: true },
    }),
  ]);
  const pulled = distinct(pulls, (r) => r.orderId);
  const yes = new Set(confirmed.map((o) => o.id));
  const confirmedOfPulled = pulled.filter((id) => yes.has(id)).length;
  const moved = (values: string[]) => distinct(moves.filter((m) => values.includes(m.newValue ?? '')), (m) => m.orderId).length;
  return {
    pulled: pulled.length,
    confirmed: yes.size,
    confirmedOfPulled,
    noAnswer: distinct(calls, (r) => r.orderId).length,
    postponed: moved(['POSTPONED', 'FOLLOW_UP_REQUIRED']),
    cancelled: moved(['REJECTED', 'CANCELLED']),
    rate: pulled.length === 0 ? null : Math.round((confirmedOfPulled / pulled.length) * 100),
  };
}

/** «ليش وصلني», for the step the pull wrote on its own history line (`PullStep`). */
const PULL_STEP_AR: Record<PullStep, string> = {
  HELD_FOR_HER: 'كان محجوز إلك (زبونك من قبل)',
  PRIORITY: 'أولوية الطابور',
  NEW: 'طلب جديد',
  PROMISE: 'وعد للزبون وصل موعده',
  POSTPONED_DUE: 'تأجيل حان موعده',
  RETRY_DUE: 'محاولة «لا رد» حان موعدها',
  OLDEST: 'أقدم طلب بالطابور',
  WINBACK_NEW: 'استرجاع جديد',
  WINBACK_OLD: 'استرجاع قديم',
  WINBACK_RETURN: 'إعادة إرسال مرتجع',
};

/** Why an order is in her hands, from the last line that put it there. No person is named; a line that says nothing known says nothing. */
export function whyWords(line: { action: string; reason: string | null; metadata: string | null }): string | null {
  if (line.action === 'TRANSFERRED') return 'انحوّل إلك';
  if (line.action === 'OVERRIDDEN') return 'انعطالك بتجاوز إداري';
  if (line.action !== 'CLAIMED') return null;
  if (line.reason === CUSTOMER_CALLED_BACK_REASON) return 'الزبون اتصل — أخدتيه على الخط';
  if (line.reason !== PULL_REASON) return 'استلمتيه بإيدك';
  let read: { why?: unknown; forced?: unknown } = {};
  try {
    const parsed: unknown = JSON.parse(line.metadata ?? '{}');
    if (parsed && typeof parsed === 'object') read = parsed as typeof read;
  } catch {
    read = {};
  }
  const step = typeof read.why === 'string' && Object.hasOwn(PULL_STEP_AR, read.why) ? PULL_STEP_AR[read.why as PullStep] : null;
  return step ? `سحبتيه: ${step}${read.forced === true ? ' — بساعتك الإجبارية' : ''}` : 'سحبتيه من الطابور';
}

/**
 * The orders in her hands: which are a win-back — born of the bulk run (`winbackListAt`), or an offer made on a cancelled / refused order
 * (`replacesOrderId` pointing at one; a replacement of a parcel, whose source stays confirmed, is not) — and why each reached her.
 */
async function handOf(client: Client, ask: MyDayAsk): Promise<Pick<MyDay, 'winbackOrderIds' | 'why'>> {
  const held = await client.order.findMany({
    where: {
      companyId: ask.companyId,
      storeId: ask.storeId,
      claimedById: ask.userId,
      ...notOnAPrivateList,
      confirmationStatus: { in: ['NEW', 'IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED'] },
    },
    select: { id: true, winbackListAt: true, replaces: { select: { confirmationStatus: true } } },
    take: CLAIM_CAPS.total,
  });
  const winbackOrderIds = held
    .filter((o) => o.winbackListAt !== null || o.replaces?.confirmationStatus === 'REJECTED' || o.replaces?.confirmationStatus === 'CANCELLED')
    .map((o) => o.id);
  const lines = held.length
    ? await client.orderClaimHistory.findMany({
        where: { companyId: ask.companyId, orderId: { in: held.map((o) => o.id) }, action: { in: ['CLAIMED', 'TRANSFERRED', 'OVERRIDDEN'] } },
        orderBy: { createdAt: 'desc' },
        distinct: ['orderId'],
        select: { orderId: true, action: true, reason: true, metadata: true },
      })
    : [];
  const why: Record<string, string> = {};
  for (const line of lines) {
    const words = whyWords(line);
    if (words) why[line.orderId] = words;
  }
  return { winbackOrderIds, why };
}

/**
 * ONE PART AFTER ANOTHER, ON PURPOSE (the desk's hang of 4/11): every agent's screen asks this, the pool holds ten connections, and a header is never worth
 * making her next press wait for one. At most the four counts of «أرقامي اليوم» are in flight together.
 */
export async function readMyDay(client: Client, ask: MyDayAsk): Promise<MyDay> {
  const day = storeDayOf(ask.now, ask.country.timezone);
  const centre = await centreOf(client, ask);
  const attendance = await attendanceOf(client, ask, day);
  const workHours = await workHoursOf(client, ask, day.weekday);
  const pace = await paceOf(client, ask);
  const today = await todayOf(client, ask, day);
  const hand = await handOf(client, ask);
  // Counted, not listed: the list's own door hands out the customers' numbers and tallies them; this figure hands out nothing.
  const winbackListCount = await client.order.count({ where: listRowsWhere({ companyId: ask.companyId, storeId: ask.storeId }, ask.userId) });
  return { ...centre, attendance, workHours, pace, today, ...hand, winbackListCount };
}
