import type { PlanConflictView, PlanValue, PlanWhen, PlanWho } from './types';

export const FIRST_ATTEMPT = 'وقت السحب، عند اللي سحبته';

export const WHEN_AR: Record<PlanWhen['kind'], string> = {
  HANDLER_HOUR: 'بساعة «لا رد» تبعت اللي معها',
  AFTER: 'بعد مدة من اللي قبلها',
  AT: 'ساعة محددة',
};

export const WHO_AR: Record<PlanWho, string> = {
  SAME: 'نفس الموظفة اللي سحبت',
  NEXT: 'اللي بعدها بالدور',
  SECOND_NEXT: 'اللي بعدها بتنتين',
  ANY: 'أي موظفة',
};

export const WHO_ORDER: PlanWho[] = ['SAME', 'NEXT', 'SECOND_NEXT', 'ANY'];
export const WHEN_ORDER: PlanWhen['kind'][] = ['HANDLER_HOUR', 'AFTER', 'AT'];

const attemptsWord = (n: number) => (n === 2 ? 'محاولتين' : `${n} محاولات`);
const daysWord = (n: number) => (n === 1 ? 'يوم' : n === 2 ? 'يومين' : `${n} أيام`);

/** A whole attempt in one line: «يوم 2 · ساعة محددة 18:00 · اللي بعدها بالدور». */
export function attemptLine(a: PlanValue['attempts'][number]): string {
  const when = a.when.kind === 'AFTER' ? `بعد ${a.when.minutes} دقيقة` : a.when.kind === 'AT' ? `الساعة ${a.when.time}` : 'بساعة «لا رد»';
  return `${a.day === 1 ? 'نفس يوم السحب' : `اليوم ${a.day}`} · ${when} · ${WHO_AR[a.who]}`;
}

/** The plan in ONE line, live: «3 محاولات على يومين · الفاصل الأدنى 30 دقيقة». */
export function planSummary(plan: PlanValue): string {
  const n = plan.attempts.length + 1;
  const days = Math.max(1, ...plan.attempts.map((a) => (Number.isFinite(a.day) ? a.day : 1)));
  const gap = plan.minGapMinutes > 0 ? `الفاصل الأدنى ${plan.minGapMinutes} دقيقة` : 'بلا فاصل أدنى';
  return `${attemptsWord(n)} على ${daysWord(days)} · ${gap}`;
}

/** Which attempt numbers (2…) a conflict concerns: its own `attempt`, else every «المحاولة n» its text names. None → it concerns the whole plan. */
export function attemptsOf(c: PlanConflictView): number[] {
  if (c.attempt !== undefined) return [c.attempt];
  const found = [...c.messageAr.matchAll(/المحاولة\s*(\d+)/g)].map((m) => Number(m[1])).filter((n) => n >= 2);
  return [...new Set(found)];
}
