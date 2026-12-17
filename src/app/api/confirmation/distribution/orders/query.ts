import { Prisma } from '@prisma/client';
import { zonedParts } from '@/lib/business-calendar';
import { forcedSlots, type CenterAgent } from '@/lib/confirmation-center/conflicts';
import { readDeskAgents, type DeskCountry } from '@/lib/confirmation-center/desk-context';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { planAttemptCount } from '@/lib/confirmation-center/no-answer-plan/next-attempt';
import { confirmationRuleOnce } from '@/lib/confirmation-rule-settings';
import { db } from '@/lib/db';
import { OPEN_CONFIRMATION } from '@/lib/confirmation-queue';
import { notFromReturnedParcelWhere, returnedFromCourierWhere } from '@/lib/returns-from-courier';
import type { Bucket, NextStep, SmartFilter, Stage } from '@/components/confirmation/distribution/list/model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * قراءة قائمة «التوزيع» — الـ«where» لكل شريحة ولكل فلتر ذكي، مكتوب مرة وحدة.
 *
 * هاي مو قائمة طلبات تانية: الفلاتر العادية (بحث، منتج، مصدر، محافظة، شركة شحن، تاريخ، ماسكه) بتجي من
 * `ordersWhere` نفسها يلي بتقرأ منها `/api/orders`. الموجود هون بس الشرائح والفلاتر الذكية — طبقة فوقها بتضيّق، ما بتوسّع.
 *
 * الشرائح مفصولة (طلب بشريحة وحدة):
 *   إشكال   = إشكال مفتوح على طلب مفتوح     استرجاع = على قائمة استرجاع خاصة وما زال جديد
 *   جديد    = NEW / IN_PROGRESS بلا إشكال وبلا استرجاع
 *   لا رد   = NO_ANSWER / FOLLOW_UP_REQUIRED       مؤجل = POSTPONED
 *   مؤكد    = CONFIRMED                            ملغي نهائي = REJECTED / CANCELLED
 * ═══════════════════════════════════════════════════════════════════════
 */

export type Where = Prisma.OrderWhereInput;

const OPEN = OPEN_CONFIRMATION as string[];
const NO_ANSWER_STATUSES = ['NO_ANSWER', 'FOLLOW_UP_REQUIRED'];
const OPEN_ISSUE: Where = { issues: { some: { status: 'OPEN' } } };
const NO_OPEN_ISSUE: Where = { issues: { none: { status: 'OPEN' } } };
const IS_WINBACK: Where = { winbackListAt: { not: null }, confirmationStatus: 'NEW' };
const NOT_WINBACK: Where = { OR: [{ winbackListAt: null }, { confirmationStatus: { not: 'NEW' } }] };
/** ما بتطابق أي طلب — شريحة ما فيها شي ترجّع صفر، مش كل شي. */
export const NOTHING: Where = { id: '__nothing__' };

/** النطاق: المفتوح كله + اللي انحسم/تحرّك خلال آخر `days` يوم. */
export function scopeWhere(now: Date, days: number): Where {
  const since = new Date(now.getTime() - days * 86_400_000);
  return {
    OR: [
      { confirmationStatus: { in: OPEN } },
      { confirmationStatus: { in: ['CONFIRMED', 'REJECTED', 'CANCELLED'] }, updatedAt: { gte: since } },
    ],
  };
}

export function bucketWhere(bucket: Exclude<Bucket, 'ALL'>): Where {
  switch (bucket) {
    case 'ISSUE':
      return { confirmationStatus: { in: OPEN }, ...OPEN_ISSUE };
    case 'RETURN':
      return { ...IS_WINBACK, ...NO_OPEN_ISSUE };
    case 'NEW':
      return { AND: [{ confirmationStatus: { in: ['NEW', 'IN_PROGRESS'] } }, NOT_WINBACK, NO_OPEN_ISSUE] };
    case 'NO_ANSWER':
      return { confirmationStatus: { in: NO_ANSWER_STATUSES }, ...NO_OPEN_ISSUE };
    case 'POSTPONED':
      return { confirmationStatus: 'POSTPONED', ...NO_OPEN_ISSUE };
    case 'CONFIRMED':
      return { confirmationStatus: 'CONFIRMED' };
    case 'CANCELLED':
      return { confirmationStatus: { in: ['REJECTED', 'CANCELLED'] } };
  }
}

export interface SmartContext {
  /** معرّفات طلبات «لا رد» اللي صارت عند آخر محاولة. */
  lastAttemptIds: readonly string[];
  /** أي ساعة إجبارية شغّالة هلّق عند حدا من المناوبات. */
  forced: { noAnswer: boolean; winback: boolean };
}

export function smartWhere(smart: SmartFilter, ctx: SmartContext): Where {
  switch (smart) {
    case 'NEEDS_ME':
      return {
        OR: [
          { AND: [bucketWhere('NEW'), { claimedById: null }] },
          bucketWhere('ISSUE'),
          ctx.lastAttemptIds.length ? { id: { in: [...ctx.lastAttemptIds] } } : NOTHING,
        ],
      };
    case 'FORCED_NOW': {
      const parts: Where[] = [];
      if (ctx.forced.noAnswer) parts.push(bucketWhere('NO_ANSWER'));
      if (ctx.forced.winback) parts.push(bucketWhere('RETURN'));
      return parts.length ? { OR: parts } : NOTHING;
    }
    case 'LAST_ATTEMPT':
      return ctx.lastAttemptIds.length ? { id: { in: [...ctx.lastAttemptIds] } } : NOTHING;
    case 'WITH_AGENTS':
      return { confirmationStatus: { in: OPEN }, claimedById: { not: null } };
    case 'IN_QUEUE':
      return { AND: [{ confirmationStatus: { in: OPEN } }, { claimedById: null }, NOT_WINBACK] };
    case 'MANUAL':
      return { confirmationStatus: { in: OPEN }, claimHistory: { some: { action: { in: ['TRANSFERRED', 'OVERRIDDEN'] } } } };
  }
}

/**
 * العدّادات السبعة فوق القائمة (الجزء 6). نفس تعريفات الشرائح، مقسومة بالطريقة اللي بتخلّي كل طلب بعدّاد وحد:
 *   مؤجل حان = موعده وصل (postponedUntil، وإلا nextFollowUpAt) أو ما إلو موعد · مؤجل لاحقاً = موعده لسا — بالضبط عكس بعض.
 *   مرتجع = بديل طلب رجع من شركة الشحن (نفس تعريف سلة المرتجع بالسحب) وما زال مفتوح؛ جديد ولا رد والمؤجلين والاسترجاع بيستثنوه فما بيتعدّ مرتين.
 *   بإيد البنات = الفلتر الذكي نفسه (عبر المراحل).
 */
export function stageWhere(stage: Stage, now: Date, scope: { companyId: string; storeId: string }, ctx: SmartContext): Where {
  const due: Where = {
    OR: [{ postponedUntil: { lte: now } }, { postponedUntil: null, OR: [{ nextFollowUpAt: null }, { nextFollowUpAt: { lte: now } }] }],
  };
  const later: Where = { OR: [{ postponedUntil: { gt: now } }, { postponedUntil: null, nextFollowUpAt: { gt: now } }] };
  switch (stage) {
    case 'NEW':
      return and(bucketWhere('NEW'), notFromReturnedParcelWhere(scope));
    // A-029 (audit F-49): a returned parcel's replacement stays in «مرتجع» after her first «لا يرد» or a postponement — so
    // these three leave it out too, as «جديد» and «استرجاع» always did, and the six stay one order, one counter.
    case 'NO_ANSWER':
      return and(bucketWhere('NO_ANSWER'), notFromReturnedParcelWhere(scope));
    case 'DEFERRED_DUE':
      return and(bucketWhere('POSTPONED'), due, notFromReturnedParcelWhere(scope));
    case 'DEFERRED_LATER':
      return and(bucketWhere('POSTPONED'), later, notFromReturnedParcelWhere(scope));
    case 'WINBACK':
      return and(bucketWhere('RETURN'), notFromReturnedParcelWhere(scope));
    case 'RETURNED':
      return and({ confirmationStatus: { in: OPEN } }, returnedFromCourierWhere(scope));
    case 'WITH_AGENTS':
      return smartWhere('WITH_AGENTS', ctx);
  }
}

/** بدون `status` اللي بيجي من /orders: الشريحة هي الحالة هون. */
export const and = (...parts: (Where | null | undefined)[]): Where => ({ AND: parts.filter((p): p is Where => !!p) });

// ── ما يحتاج قاعدة بيانات ─────────────────────────────────────────────────

export interface CenterRead {
  settings: CenterSettings;
  /** أقصى عدد محاولات: الخطة المحفوظة، أو قاعدة اليوم. */
  attemptsMax: number;
  forced: { noAnswer: boolean; winback: boolean };
}

/** مين ضغطت «بداية الدوام» اليوم ولسا ما أنهت. (نفس منطق السحب — ملف السحب مقفول فما بنستورده.) */
async function onDuty(desk: readonly CenterAgent[], companyId: string, timezone: string, now: Date): Promise<CenterAgent[]> {
  if (desk.length === 0) return [];
  const marks = await db.attendanceMark.findMany({
    where: { companyId, userId: { in: desk.map((a) => a.id) }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(now.getTime() - 26 * 3_600_000), lte: now } },
    orderBy: { at: 'asc' },
    select: { userId: true, kind: true, at: true },
  });
  const day = (at: Date) => {
    const p = zonedParts(at, timezone);
    return `${p.year}-${p.month}-${p.day}`;
  };
  const today = day(now);
  const last = new Map<string, string>();
  for (const m of marks) if (day(m.at) === today) last.set(m.userId, m.kind);
  return desk.filter((a) => last.get(a.id) === 'CHECK_IN');
}

/** إعدادات المتجر + الساعات الإجبارية الشغّالة هلّق. أي فشل = قاعدة اليوم، ولا ساعة إجبارية. */
export async function readCenter(args: { companyId: string; storeId: string; country: DeskCountry; now: Date }): Promise<CenterRead> {
  const { companyId, storeId, country, now } = args;
  let settings: CenterSettings = CENTER_SETTINGS_TODAY;
  try {
    const { doc } = await readStoreCenter(db, companyId, storeId);
    settings = centerAt(doc, now.getTime()).rule;
  } catch {
    settings = CENTER_SETTINGS_TODAY;
  }
  // الخطة المحفوظة، وإلا خطوات قاعدة اليوم (عدد المحاولات = الخطوات + 1).
  let attemptsMax = 5;
  try {
    attemptsMax = settings.noAnswerPlan ? planAttemptCount(settings.noAnswerPlan) : (await confirmationRuleOnce(db, companyId, now.getTime())()).steps.length + 1;
  } catch {
    attemptsMax = 5;
  }
  let forced = { noAnswer: false, winback: false };
  try {
    // الساعات الإجبارية بتشتغل بوضع «بالقواعد» بس — زي ما السحب بيعمل.
    if (settings.mode === 'RULES' && (settings.forced.noAnswer || settings.forced.winback)) {
      const desk = await readDeskAgents(companyId, storeId, country);
      const duty = await onDuty(desk, companyId, country.timezone, now);
      const local = zonedParts(now, country.timezone);
      const minute = local.hour * 60 + local.minute;
      const active = (rot: CenterSettings['forced']['noAnswer'], key: 'noAnswer' | 'winback') => forcedSlots(rot, duty, key).some((s) => s.from <= minute && minute < s.to);
      forced = { noAnswer: active(settings.forced.noAnswer, 'noAnswer'), winback: active(settings.forced.winback, 'winback') };
    }
  } catch {
    forced = { noAnswer: false, winback: false };
  }
  return { settings, attemptsMax, forced };
}

/** طلبات «لا رد» اللي مرّ عليها `max - 1` محاولة أو أكتر: المحاولة الجاية هي الأخيرة. */
export async function readLastAttemptIds(companyId: string, storeId: string, attemptsMax: number): Promise<string[]> {
  if (attemptsMax < 2) return [];
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT o."id" FROM "orders" o
    WHERE o."companyId" = ${companyId} AND o."storeId" = ${storeId}
      AND o."confirmationStatus" IN ('NO_ANSWER', 'FOLLOW_UP_REQUIRED')
      AND (SELECT COUNT(*) FROM "order_contact_attempts" a WHERE a."orderId" = o."id") >= ${attemptsMax - 1}
    LIMIT 1000`);
  return rows.map((r) => r.id);
}

export interface RowSource {
  id: string;
  orderNumber: string;
  confirmationStatus: string;
  claimedById: string | null;
  claimer?: { id: string; name: string } | null;
  nextFollowUpAt: Date | null;
  postponedUntil: Date | null;
  winbackListAt: Date | null;
  product: { id: string; name: string } | null;
  offer: { name: string } | null;
  issues: { id: string }[];
  claimHistory: { id: string }[];
  createdAt: Date;
}

/** شريحة صف واحد، بنفس تعريفات `bucketWhere` (للعرض بس؛ الاستعلام هو الحكم). */
export function bucketOfRow(o: Pick<RowSource, 'confirmationStatus' | 'winbackListAt'> & { issues: unknown[] }): Exclude<Bucket, 'ALL'> {
  const s = o.confirmationStatus;
  if (OPEN.includes(s) && o.issues.length > 0) return 'ISSUE';
  if (s === 'NEW' && o.winbackListAt) return 'RETURN';
  if (s === 'NEW' || s === 'IN_PROGRESS') return 'NEW';
  if (NO_ANSWER_STATUSES.includes(s)) return 'NO_ANSWER';
  if (s === 'POSTPONED') return 'POSTPONED';
  if (s === 'CONFIRMED') return 'CONFIRMED';
  return 'CANCELLED';
}

export function nextStepOf(bucket: Exclude<Bucket, 'ALL'>, o: RowSource, attempts: number, attemptsMax: number): NextStep {
  switch (bucket) {
    case 'ISSUE':
      return { kind: 'ISSUE' };
    case 'RETURN':
      return { kind: 'RETURN' };
    case 'NO_ANSWER':
      return { kind: 'NO_ANSWER', attempt: Math.min(attempts + 1, attemptsMax), of: attemptsMax, at: o.nextFollowUpAt?.toISOString() ?? null };
    case 'POSTPONED':
      return { kind: 'POSTPONED', at: (o.postponedUntil ?? o.nextFollowUpAt)?.toISOString() ?? null };
    case 'NEW':
      return o.claimedById ? { kind: 'WITH_AGENT' } : { kind: 'QUEUE' };
    default:
      return { kind: 'DONE' };
  }
}
