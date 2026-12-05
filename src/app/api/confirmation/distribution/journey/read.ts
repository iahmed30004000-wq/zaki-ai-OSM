import { db } from '@/lib/db';
import { orderTimeline } from '@/lib/order-timeline';
import { attemptWords, nextAttempt } from '@/lib/attempt-words';
import { NO_ANSWER_RESULTS, NO_ANSWER_LIMIT } from '@/lib/confirmation-workflow';
import { readingLine } from '@/lib/call-outcome';

import { fallbackSourceByKey } from '@/lib/confirmation-center/rules-engine/registry';

/**
 * THE ORDER JOURNEY (stage 4, «التوزيع») — one order's history, what comes next, and why it is where it is.
 *
 * NOTHING NEW IS WRITTEN OR KEPT HERE. The history is the order's own timeline (`orderTimeline` — the one merged log, helper readings
 * included); «ليش» is read from the claim history line the pull engine already wrote (`pullNextOrder`: `why` / `forced`) or from the
 * hand that moved the order; the next step is derived from the order's own fields and the same attempt counter the desk prints
 * (`attempt-words.ts`, `no-answer-cadence.ts`). Reading only.
 */

export type WhyKind = 'RULE' | 'MANUAL' | 'OVERRIDE' | 'WAITING' | 'NONE';

export interface JourneyWhy {
  kind: WhyKind;
  words: string;
  /** Who moved it by hand — null for a rule, a wait and an automatic return. */
  by: string | null;
  at: string | null;
}

export interface JourneyUpcoming {
  words: string;
  dueAt: string | null;
  /** The attempt the next no-answer will be, when the order is in the no-answer plan. */
  attempt: { n: number; of: number } | null;
}

export interface JourneyReading {
  startedAt: string;
  answered: boolean;
  ringSeconds: number;
  talkSeconds: number;
  words: string;
  by: string | null;
}

export interface Journey {
  orderId: string;
  orderNumber: string;
  confirmationStatus: string;
  holder: { id: string; name: string } | null;
  /** An issue is open on it — the screen offers «صحّح البيانات». */
  issueOpen: boolean;
  upcoming: JourneyUpcoming | null;
  why: JourneyWhy;
  events: { id: string; kind: string; at: string; title: string; detail: string | null; actorName: string | null }[];
  readings: JourneyReading[];
}

/** The steps the pull engine can name (`PullStep`), in the words the owner reads. */
export const STEP_WORDS_AR: Record<string, string> = {
  HELD_FOR_HER: 'محجوز إلها (زبون راجع)',
  PRIORITY: 'أولوية الطابور',
  NEW: 'سحبته من الجديد حسب الترتيب',
  PROMISE: 'موعد وعدت فيه الزبون',
  POSTPONED_DUE: 'حان موعد تأجيله',
  RETRY_DUE: 'حان موعد إعادة «لا رد»',
  OLDEST: 'الأقدم بالطابور',
  WINBACK_NEW: 'طلب استرجاع جديد (نزل لأن الجديد فضي)',
  WINBACK_OLD: 'طلب استرجاع قديم (نزل لأن الجديد فضي)',
  WINBACK_RETURN: 'طلب إعادة إرسال لمرتجع (نزل لأن الجديد فضي)',
};

const MANUAL_REASONS = new Set(['MANUAL_CLAIM', 'ADMIN_OVERRIDE', 'REASSIGNED', 'CUSTOMER_CALLED_BACK']);

function parse(metadata: string | null): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(metadata ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

interface ClaimLine {
  action: string;
  reason: string | null;
  metadata: string | null;
  createdAt: Date;
  userId: string;
}

/** «ليش هون»: the newest line that put the order in its place. Pure — `names` maps user ids to names. */
export function whyOf(
  order: { claimedById: string | null; confirmationStatus: string },
  claims: readonly ClaimLine[],
  names: ReadonlyMap<string, string>
): JourneyWhy {
  // The newest line that GAVE the order to somebody (a release or an unlock gives it to nobody).
  const gave = [...claims].reverse().find((c) => c.action === 'CLAIMED' || c.action === 'TRANSFERRED' || c.action === 'OVERRIDDEN');
  const last = claims[claims.length - 1];
  if (!order.claimedById) {
    if (last && last.action === 'RELEASED') {
      return { kind: 'WAITING', words: 'رجع للطابور وبينتظر سحبه', by: null, at: last.createdAt.toISOString() };
    }
    return { kind: 'WAITING', words: 'بالطابور — لسا ما حدا لمسه', by: null, at: null };
  }
  if (!gave) return { kind: 'NONE', words: 'ما في سجل لسبب وصوله', by: null, at: null };
  const meta = parse(gave.metadata);
  const at = gave.createdAt.toISOString();
  if (gave.action === 'OVERRIDDEN' || gave.reason === 'ADMIN_OVERRIDE') {
    return { kind: 'OVERRIDE', words: 'تعديل يدوي فوق القواعد', by: names.get(gave.userId) ?? null, at };
  }
  if (gave.action === 'TRANSFERRED') {
    const by = typeof meta.performedBy === 'string' ? (names.get(meta.performedBy) ?? null) : (names.get(gave.userId) ?? null);
    return { kind: 'MANUAL', words: 'تحويل يدوي', by, at };
  }
  if (gave.reason && MANUAL_REASONS.has(gave.reason)) {
    return { kind: 'MANUAL', words: gave.reason === 'CUSTOMER_CALLED_BACK' ? 'الزبون اتصل وأخدته على الخط' : 'استلام يدوي', by: names.get(gave.userId) ?? null, at };
  }
  // «لما يخلص الجاهز»: the pull came by the owner's list — said plainly with the item it came from and, for a «لا رد», the minutes since its last one (numbers the pull wrote, nothing of the customer).
  const engine = meta.engine && typeof meta.engine === 'object' ? (meta.engine as { fallback?: { source?: unknown; sinceMinutes?: unknown } }) : null;
  const via = engine?.fallback;
  if (via && typeof via.source === 'string') {
    const label = fallbackSourceByKey(via.source)?.labelAr ?? 'بند من قائمتك';
    const since = typeof via.sinceMinutes === 'number' && Number.isFinite(via.sinceMinutes) ? ` — مرّ ${Math.max(0, Math.round(via.sinceMinutes))} دقيقة على آخر «لا رد»` : '';
    return { kind: 'RULE', words: `جاء بقاعدة «لما يخلص الجاهز» — ما كان في طلب جاهز، فانسحب من بند «${label}»${since}`, by: null, at };
  }
  const step = typeof meta.why === 'string' && Object.hasOwn(STEP_WORDS_AR, meta.why) ? STEP_WORDS_AR[meta.why] : null;
  if (step) return { kind: 'RULE', words: meta.forced === true ? `${step} · ساعة إجبارية` : step, by: null, at };
  return { kind: 'NONE', words: 'ما في سبب مسجّل لهالسحبة', by: null, at };
}

/** «بكرة 11:00» / «اليوم 18:00» / «30/11 11:00» in the country's own zone. */
export function whenWords(due: Date, now: Date, timeZone: string): string {
  const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(due);
  const today = day(now);
  const tomorrow = day(new Date(now.getTime() + 24 * 3_600_000));
  const dueDay = day(due);
  const label = dueDay === today ? 'اليوم' : dueDay === tomorrow ? 'بكرة' : `${dueDay.slice(8, 10)}/${dueDay.slice(5, 7)}`;
  return `${label} ${clock}`;
}

/** What comes next. Pure. `counted` / `limit` are the plan's own count of attempts behind the order. */
export function upcomingOf(
  order: { confirmationStatus: string; claimedById: string | null; nextFollowUpAt: Date | null; postponedUntil: Date | null },
  ctx: { holderName: string | null; counted: number; limit: number; timeZone: string; now: Date; openIssue: string | null }
): JourneyUpcoming | null {
  const who = ctx.holderName ? `عند ${ctx.holderName}` : 'بالطابور';
  const due = order.nextFollowUpAt ?? order.postponedUntil;
  const dueAt = due ? due.toISOString() : null;
  const s = order.confirmationStatus;
  if (ctx.openIssue) return { words: `بانتظار تصحيح البيانات · ${ctx.openIssue}`, dueAt: null, attempt: null };
  if (s === 'CONFIRMED' || s === 'REJECTED' || s === 'CANCELLED') return null;
  if (s === 'NO_ANSWER') {
    if (ctx.counted >= ctx.limit) return { words: 'آخر محاولة انتهت · بينسكّر على «ملغاة سابقاً»', dueAt, attempt: null };
    const n = nextAttempt(ctx.counted, ctx.limit);
    const parts = [attemptWords(n, ctx.limit)];
    if (due) parts.push(whenWords(due, ctx.now, ctx.timeZone));
    parts.push(who);
    return { words: parts.join(' · '), dueAt, attempt: { n, of: ctx.limit } };
  }
  if (s === 'POSTPONED' || s === 'FOLLOW_UP_REQUIRED') {
    const parts = [s === 'POSTPONED' ? 'مؤجل' : 'بحاجة متابعة'];
    if (due) parts.push(`موعده ${whenWords(due, ctx.now, ctx.timeZone)}`);
    parts.push(who);
    return { words: parts.join(' · '), dueAt, attempt: null };
  }
  return { words: order.claimedById ? `بانتظار اتصالها · ${who}` : 'بالطابور · بانتظار حدا يسحبه', dueAt: null, attempt: null };
}

const ISSUE_AR: Record<string, string> = {
  WRONG_PHONE: 'رقم خاطئ', WRONG_ADDRESS: 'عنوان خاطئ', WRONG_PRODUCT: 'منتج خاطئ', MISSING_DATA: 'بيانات ناقصة', DUPLICATE: 'طلب مكرر', OTHER: 'أخرى',
};

/**
 * The attempts behind the order, AS THE ORDER'S OWN TIMELINE NUMBERED THEM — never a second count. With the attempt plan on, the timeline
 * prints every counted no-answer press as «محاولة N من L» (`contactLineWords`, from the rule in force for THIS order); the highest N and
 * its L are read back from those lines. The rule itself is not read here (only the door and the engine may). With the plan off the lines
 * carry no such words, and the plain count under the base limit is what the desk has always said.
 */
export function attemptsOf(events: readonly { kind: string; title: string }[], plainCount: number): { counted: number; limit: number } {
  let counted = 0;
  let limit = 0;
  for (const e of events) {
    if (e.kind !== 'CONTACT') continue;
    const m = /^محاولة (\d+) من (\d+)/.exec(e.title);
    if (!m) continue;
    counted = Math.max(counted, Number(m[1]));
    limit = Number(m[2]);
  }
  return limit > 0 ? { counted, limit } : { counted: plainCount, limit: NO_ANSWER_LIMIT };
}

/**
 * The journey of an order the caller has ALREADY been allowed to read (the route asks the door before this is called).
 */
export async function readJourney(order: {
  id: string;
  companyId: string;
  orderNumber: string;
  confirmationStatus: string;
  claimedById: string | null;
  nextFollowUpAt: Date | null;
  postponedUntil: Date | null;
}): Promise<Journey> {
  const full = await db.order.findUnique({
    where: { id: order.id },
    select: { country: { select: { timezone: true } } },
  });
  const country = full?.country ?? null;
  const [events, claims, readings, openIssue, contacts] = await Promise.all([
    orderTimeline(db, order.id),
    db.orderClaimHistory.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } }),
    db.callHelperReading.findMany({ where: { orderId: order.id }, orderBy: { startedAt: 'asc' } }),
    db.orderIssue.findFirst({ where: { orderId: order.id, status: 'OPEN' }, select: { reason: true } }),
    db.orderContactAttempt.findMany({ where: { orderId: order.id }, select: { result: true } }),
  ]);

  const attempts = attemptsOf(events, contacts.filter((c) => (NO_ANSWER_RESULTS as readonly string[]).includes(c.result)).length);
  const ids = new Set<string>();
  if (order.claimedById) ids.add(order.claimedById);
  for (const c of claims) {
    ids.add(c.userId);
    const by = parse(c.metadata).performedBy;
    if (typeof by === 'string') ids.add(by);
  }
  for (const r of readings) ids.add(r.userId);
  const users = ids.size ? await db.user.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } }) : [];
  const names = new Map(users.map((u) => [u.id, u.name] as const));

  const holderName = order.claimedById ? (names.get(order.claimedById) ?? null) : null;
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    confirmationStatus: order.confirmationStatus,
    holder: order.claimedById ? { id: order.claimedById, name: holderName ?? '—' } : null,
    issueOpen: !!openIssue,
    upcoming: upcomingOf(order, {
      holderName,
      counted: attempts.counted,
      limit: attempts.limit,
      timeZone: country?.timezone ?? 'Asia/Damascus',
      now: new Date(),
      openIssue: openIssue ? (ISSUE_AR[openIssue.reason] ?? 'أخرى') : null,
    }),
    why: whyOf(order, claims, names),
    events: events.map((e) => ({ id: e.id, kind: e.kind, at: e.at.toISOString(), title: e.title, detail: e.detail ?? null, actorName: e.actorName ?? null })),
    readings: readings.map((r) => ({
      startedAt: r.startedAt.toISOString(),
      answered: r.answered,
      ringSeconds: r.ringSeconds,
      talkSeconds: r.talkSeconds,
      words: readingLine(r),
      by: names.get(r.userId) ?? null,
    })),
  };
}
