import type { AttemptWhen, AttemptWho, CenterSettings, ForcedRotation, PullBucket } from '@/lib/confirmation-center/settings-model';
import type { TodayState } from '@/lib/confirmation-center/rules-view';

/**
 * The rules centre's words, and the one-line summary each folded section shows. Pure: every summary is the DRAFT said back, so
 * it moves while the owner types. Nothing here decides — whether the draft may be saved is the server's answer.
 */

export const BUCKET_AR: Record<PullBucket, string> = {
  NEW: 'الجديد',
  DEFERRED_DUE: 'المؤجل المستحق',
  NO_ANSWER_DUE: '«لا رد» المستحق',
  WINBACK: 'الاسترجاع',
  NO_ANSWER_EARLY: '«لا رد» قبل موعده (الأقرب موعداً)',
};

export const WHO_AR: Record<AttemptWho, string> = {
  SAME: 'نفس الموظفة اللي سحبت',
  NEXT: 'اللي بعدها بالدور',
  SECOND_NEXT: 'اللي بعدها بتنتين',
  ANY: 'أي موظفة',
};

export const WHEN_AR: Record<AttemptWhen['kind'], string> = {
  HANDLER_HOUR: 'بساعة «لا رد» عند اللي إلها',
  AFTER: 'بعد دقايق من اللي قبلها',
  AT: 'بساعة محددة',
};

export const STATE_AR: Record<TodayState, string> = { NEW: 'الجديد', NO_ANSWER: '«لا رد» (إجباري)', WINBACK: 'استرجاع (إجباري)', OFF: 'برّا الدوام' };

export const MODE_AR = { RULES: 'بالقواعد', MANUAL: 'يدوي', AI: 'ذكي' } as const;
export const SUB_MODE_AR = { SUPERVISOR_ASSIGNS: 'المشرف بيوزّع', AGENTS_PICK: 'البنات بيختاروا' } as const;

export const AS_TODAY = 'متل اليوم';

export const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const whenWords = (when: AttemptWhen) =>
  when.kind === 'HANDLER_HOUR' ? 'بساعة «لا رد»' : when.kind === 'AFTER' ? `بعد ${when.minutes} دقيقة` : `الساعة ${when.time}`;

export function pullOrderSummary(s: CenterSettings): string {
  return s.pullOrder ? s.pullOrder.map((b) => BUCKET_AR[b]).join(' ← ') : `${AS_TODAY}: ترتيب الطابور الحالي`;
}

export function planSummary(s: CenterSettings): string {
  const plan = s.noAnswerPlan;
  if (!plan) return `${AS_TODAY}: خطوات «أرقام القاعدة»`;
  const days = Math.max(1, ...plan.attempts.map((a) => a.day));
  return `${plan.attempts.length + 1} محاولات على ${days} يوم · أقل فاصل ${plan.minGapMinutes} دقيقة`;
}

const rotationWords = (name: string, r: ForcedRotation | null) =>
  r ? `${name} من ${r.start}، كل دور ${r.slotMinutes} دقيقة، ${r.agentsAtOnce} مع بعض${r.newInterrupts ? '، والجديد بيقطعها' : ''}` : `${name} مطفية`;

export function forcedSummary(s: CenterSettings): string {
  return `${rotationWords('«لا رد»', s.forced.noAnswer)} · ${rotationWords('الاسترجاع', s.forced.winback)}`;
}

export const LEAD_AR: Record<0 | 1 | 2, string> = { 0: 'بيومه', 1: 'قبله بيوم', 2: 'قبله بيومين' };

export function deferredSummary(s: CenterSettings): string {
  return s.deferred ? `بيرجع للطابور ${LEAD_AR[s.deferred.returnLeadDays]}` : `${AS_TODAY}`;
}

export function issuesSummary(s: CenterSettings): string {
  return s.issues?.noAnswerToCadence ? 'بيطلع لحاله لما ينتصلّح · «ما بيرد» بيروح على «لا رد» (اقتراح محفوظ — غير مفعّل بعد)' : 'بيطلع لحاله لما ينتصلّح';
}

export function winbackSummary(s: CenterSettings): string {
  const w = s.winback;
  return w ? `بينزل بعد ${w.afterDays} يوم${w.returnsAfterDays === undefined ? '' : ` · المرتجع بعد ${w.returnsAfterDays} يوم`} · ${w.reasons.length} أسباب · ${w.discounts.length} خصومات عروض` : `${AS_TODAY}: قاعدة الاسترجاع الحالية`;
}
