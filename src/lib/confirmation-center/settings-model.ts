import { CONFIRMATION_RULE_RANGES, validateConfirmationRule, type ConfirmationRuleNumbers } from '../confirmation-rule-settings';
import { WINBACK_BOUNDS } from '../winback';
import { PRICE_MAX } from '../winback-prices';
import { hhmmToMinutes } from '../work-hours';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CONFIRMATION CENTRE'S SETTINGS OF ONE STORE — the shape only (stage 1 of the centre's rebuild; INERT: no pull, job or screen reads it yet).
 *
 * The owner's decision 6: «الإعدادات لكل متجر». Everything here is per store, and EVERY FIELD'S EMPTY VALUE MEANS «AS TODAY»:
 *   · `mode: 'RULES'`           → she presses «اسحبي الطلب التالي», as now;
 *   · `pullOrder: null`         → the pull's order as the engine has it today (promise, fresh new, late retries and their share…). A list replaces it, «الجديد» first;
 *   · `noAnswerPlan: null`      → the schedule of «أرقام القاعدة» (its steps);
 *   · `forced.*: null`          → no forced hours;
 *   · `winback: null`           → the company's winback rule and prices, untouched;
 *   · `numbers: null`           → the company's «أرقام القاعدة»; a value is this store's own, whole.
 * The company's documents (`confirmationRule`, `winback`, `winbackPrices`) stay where they are and stay the only company-wide values: this holds what is NEW, and a
 * store's own copy of the numbers when it has one.
 *
 * This file refuses a value that is not the shape (one Arabic sentence and the field). Whether the rules CONTRADICT each other is `conflicts.ts`.
 * Per-agent rules (who takes winback, a special hour) are not stored here: they belong to the special-rules engine (`ConfirmationRule`) and come with it.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const CENTER_MODES = ['RULES', 'MANUAL', 'AI'] as const;
export type CenterMode = (typeof CENTER_MODES)[number];

export const MANUAL_SUB_MODES = ['SUPERVISOR_ASSIGNS', 'AGENTS_PICK'] as const;
export type ManualSubMode = (typeof MANUAL_SUB_MODES)[number];

export const PULL_BUCKETS = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'] as const;
/**
 * «لا رد قبل موعده» — an OPTIONAL item of the pull order: a «لا رد» whose next due has not come yet, the nearest due first. It is NOT in the default order (`PULL_BUCKETS` is exactly today's four), and a saved
 * order holds it only if the owner put it there — anywhere after «الجديد» — so a store that never touches it pulls byte for byte as before.
 */
export const EARLY_BUCKET = 'NO_ANSWER_EARLY' as const;
export const PULL_ORDER_BUCKETS = [...PULL_BUCKETS, EARLY_BUCKET] as const;
export type PullBucket = (typeof PULL_ORDER_BUCKETS)[number];

/**
 * Who takes an attempt, counted in turns from the one who pulled. `ANY` is the owner's fourth choice (decision 4): whoever pulls it, as today.
 * His third choice is a TURN, never a person chosen by name (his answer, 28/11): somebody who leaves takes no rule with her. Whom a turn is counted among on a
 * given day — the desk that is on that shift — is the pull's to resolve (stage 2); nothing stored here names or lists anybody.
 */
export const ATTEMPT_WHO = ['SAME', 'NEXT', 'SECOND_NEXT', 'ANY'] as const;
export type AttemptWho = (typeof ATTEMPT_WHO)[number];

export const ATTEMPT_WHO_AR: Record<AttemptWho, string> = {
  SAME: 'نفس الموظفة اللي سحبت',
  NEXT: 'اللي بعدها بالدور',
  SECOND_NEXT: 'اللي بعدها بتنتين',
  ANY: 'أي موظفة',
};

export type AttemptWhen = { kind: 'HANDLER_HOUR' } | { kind: 'AFTER'; minutes: number } | { kind: 'AT'; time: string };

/** One attempt after the first (the first is always «وقت السحب، عند اللي سحبته»). `day` 1 = the day of the pull. */
export interface PlanAttempt {
  day: number;
  when: AttemptWhen;
  who: AttemptWho;
}

export interface NoAnswerPlan {
  /** The least between two attempts, in minutes; 0 = none. */
  minGapMinutes: number;
  /** Attempts 2…n. */
  attempts: PlanAttempt[];
}

/** One rotation of forced hours: slot i belongs to the on-duty people `[i*k, i*k+k)` in turn order. */
export interface ForcedRotation {
  start: string;
  slotMinutes: number;
  agentsAtOnce: number;
  /** «الجديد بيقطعها». */
  newInterrupts: boolean;
}

export const WINBACK_PRICING = ['DISCOUNT', 'NORMAL'] as const;
export type WinbackPricing = (typeof WINBACK_PRICING)[number];

/** A cancel reason that drops into winback, and whether it is offered with the discount or at the normal price. A reason not listed does not drop. */
export interface CenterWinbackReason {
  code: string;
  pricing: WinbackPricing;
}

export const DISCOUNT_KINDS = ['PERCENT', 'AMOUNT'] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

/** The discount of one offer of a product (decision 7: a percentage or a fixed amount). No price is stored: the server computes it from the offer. */
export interface OfferDiscount {
  offerId: string;
  kind: DiscountKind;
  value: number;
}

export interface CenterWinback {
  /** A cancelled order drops into winback after this many days. */
  afterDays: number;
  reasons: CenterWinbackReason[];
  discounts: OfferDiscount[];
  /**
   * «المرتجع» (RET): a parcel the courier brought back drops into its own bucket after this many days from the desk's receipt of the return.
   * Missing = the returns are not separated: they ride on `afterDays` and the win-back buckets, exactly as before. Stored only when set.
   */
  returnsAfterDays?: number;
}

/**
 * THE GIRLS' FLOW, PER STORE: `OLD` = today's screens and pulls, `NEW` = the rebuilt centre's. A property of the STORE, not of
 * a rules version: it is moved only by its own door (`…/confirmation-center/agent-flow`), at once, and every kept version
 * carries the same value (`store-settings.ts`), so neither a pending change nor «رجّع» can turn it on or off. A missing key is
 * `OLD`, and `OLD` is stored as no key at all — a store that is off reads byte for byte as before it existed. Who asks «is it
 * on?» asks `agentFlowOn` (`agent-flow.ts`), never this field.
 */
export const AGENT_FLOWS = ['OLD', 'NEW'] as const;
export type AgentFlow = (typeof AGENT_FLOWS)[number];

/** When a deferred order comes back to the queue: on its day, one day before, or two. */
export const RETURN_LEAD_DAYS = [0, 1, 2] as const;
export interface CenterDeferred {
  /** READ BY THE CENTRE'S PULL (`center-pull.ts`, handed to `duePostponedWhere`); unset ⇒ the constant `POSTPONE_LEAD_DAYS` (2). The screens' waiting counters still read the constant. */
  returnLeadDays: (typeof RETURN_LEAD_DAYS)[number];
}

/** The one switch of the issues the owner may move; OFF by default and labelled a proposal (the prompt's 2.5-B). */
export interface CenterIssues {
  /**
   * An issue whose reason is «the customer does not answer» goes to «لا رد» instead.
   * NOT WIRED — «غير مفعّل»: it is stored and shown, but NOTHING on the server reads it (the ISSUES bucket is hidden/unwired). The screen says so; do not read it as live.
   */
  noAnswerToCadence: boolean;
}

export interface CenterSettings {
  /** Missing = 'OLD'. */
  agentFlow?: AgentFlow;
  mode: CenterMode;
  manualSubMode: ManualSubMode;
  pullOrder: PullBucket[] | null;
  noAnswerPlan: NoAnswerPlan | null;
  forced: { noAnswer: ForcedRotation | null; winback: ForcedRotation | null };
  winback: CenterWinback | null;
  numbers: ConfirmationRuleNumbers | null;
  /** Missing = as today. Stored only when set, so a store without it reads as before it existed. */
  deferred?: CenterDeferred;
  /** Missing = the switch off. Stored only when on. */
  issues?: CenterIssues;
}

/** A store nobody saved anything for: today, in every field. */
export const CENTER_SETTINGS_TODAY: CenterSettings = Object.freeze({
  mode: 'RULES',
  manualSubMode: 'SUPERVISOR_ASSIGNS',
  pullOrder: null,
  noAnswerPlan: null,
  forced: Object.freeze({ noAnswer: null, winback: null }),
  winback: null,
  numbers: null,
}) as CenterSettings;

export const CENTER_RANGES = Object.freeze({
  /** Attempts after the first: 1…6, so 2…7 in all. */
  planAttempts: { min: 1, max: 6 },
  planDay: { min: 1, max: 7 },
  minGapMinutes: { min: 0, max: 720 },
  afterMinutes: CONFIRMATION_RULE_RANGES.afterMinutes,
  slotMinutes: { min: 15, max: 480 },
  agentsAtOnce: { min: 1, max: 10 },
  winbackAfterDays: WINBACK_BOUNDS.coolingDays,
  winbackDiscounts: { min: 0, max: 500 },
});

/**
 * THE NO-ANSWER PLAN'S CONTRACT (R5 → R5-plan builds the screen, E1 runs it): `NoAnswerPlan`, `PlanAttempt`, `AttemptWhen`, `AttemptWho` above, the ranges in
 * `CENTER_RANGES` (2…7 attempts with the first, days 1…7, gap 0…720) and the two functions below. The shape is checked here; what contradicts what (days, hours,
 * gap, «who» landing on the same agent) is `findPlanConflicts` in `conflicts.ts`. Both run on every save, whatever sent the plan.
 */
export const PLAN_CLOSES_INTO_AR = 'ملغاة سابقاً';

export type PlanCheck = { ok: true; plan: NoAnswerPlan } | { ok: false; field: string; errorAr: string };

/** The shape of ONE plan, as a plan builder sends it: `field` names the place, relative to the plan (`attempts.1.when.minutes`). */
export function validateNoAnswerPlan(input: unknown): PlanCheck {
  if (input === null || input === undefined) return { ok: false, field: 'noAnswerPlan', errorAr: 'الخطة ناقصة.' };
  try {
    const plan = planOf(input);
    return plan ? { ok: true, plan } : { ok: false, field: 'noAnswerPlan', errorAr: 'الخطة ناقصة.' };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, field: error.field.replace(/^noAnswerPlan\.?/, '') || 'noAnswerPlan', errorAr: error.errorAr };
    throw error;
  }
}

export type CenterCheck = { ok: true; settings: CenterSettings } | { ok: false; field: string; errorAr: string };

type Range = { min: number; max: number };
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const within = (n: unknown, r: Range): n is number => typeof n === 'number' && Number.isInteger(n) && n >= r.min && n <= r.max;
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));

/** Thrown inside the readers and turned into the answer by `validateCenterSettings`: the first failure ends the reading. */
class Refused extends Error {
  constructor(readonly field: string, readonly errorAr: string) {
    super(errorAr);
  }
}
const refuse = (field: string, errorAr: string): never => {
  throw new Refused(field, errorAr);
};

function shapeOf(raw: unknown, field: string, keys: readonly string[], errorAr: string): Record<string, unknown> {
  return isObject(raw) && onlyKeys(raw, keys) ? raw : refuse(field, errorAr);
}

function whole(raw: unknown, field: string, range: Range, nameAr: string): number {
  return within(raw, range) ? raw : refuse(field, `${nameAr} لازم يكون رقم صحيح من ${range.min} لـ${range.max}.`);
}

function clock(raw: unknown, field: string): string {
  // `hhmmToMinutes` is the reader every other hour in the rules goes through.
  return typeof raw === 'string' && hhmmToMinutes(raw) !== null ? raw : refuse(field, 'الساعة بتنكتب ساعة ودقيقة متل 18:00.');
}

function pullOrderOf(raw: unknown): PullBucket[] | null {
  if (raw === null) return null;
  // The four baskets, each once; «لا رد قبل موعده» may stand among them (once) when the owner put it there.
  const all =
    Array.isArray(raw) &&
    (raw.length === PULL_BUCKETS.length || raw.length === PULL_BUCKETS.length + 1) &&
    new Set(raw).size === raw.length &&
    raw.every((b) => oneOf(b, PULL_ORDER_BUCKETS)) &&
    PULL_BUCKETS.every((b) => raw.includes(b));
  if (!all) return refuse('pullOrder', 'ترتيب السحب لازم يكون السلال الأربعة، كل وحدة مرة (و«لا رد قبل موعده» اختياري).');
  const order = raw as PullBucket[];
  if (order[0] !== 'NEW') return refuse('pullOrder', '«الجديد» مقفول بأول ترتيب السحب.');
  return [...order];
}

function whenOf(raw: unknown, field: string): AttemptWhen {
  const bad = 'وقت المحاولة لازم يكون «بساعة لا رد» أو «بعد كذا دقيقة» أو «ساعة محددة».';
  if (!isObject(raw)) return refuse(field, bad);
  if (raw.kind === 'HANDLER_HOUR' && onlyKeys(raw, ['kind'])) return { kind: 'HANDLER_HOUR' };
  if (raw.kind === 'AFTER' && onlyKeys(raw, ['kind', 'minutes'])) {
    return { kind: 'AFTER', minutes: whole(raw.minutes, `${field}.minutes`, CENTER_RANGES.afterMinutes, '«بعد كم دقيقة»') };
  }
  if (raw.kind === 'AT' && onlyKeys(raw, ['kind', 'time'])) return { kind: 'AT', time: clock(raw.time, `${field}.time`) };
  return refuse(field, bad);
}

function planOf(raw: unknown): NoAnswerPlan | null {
  if (raw === null) return null;
  const plan = shapeOf(raw, 'noAnswerPlan', ['minGapMinutes', 'attempts'], 'خطة «لا رد» لازم تنبعت كاملة: الفاصل الأدنى والمحاولات.');
  const R = CENTER_RANGES.planAttempts;
  if (!Array.isArray(plan.attempts) || plan.attempts.length < R.min || plan.attempts.length > R.max) {
    return refuse('noAnswerPlan.attempts', `الخطة من ${R.min + 1} لـ${R.max + 1} محاولات مع الأولى.`);
  }
  return {
    minGapMinutes: whole(plan.minGapMinutes, 'noAnswerPlan.minGapMinutes', CENTER_RANGES.minGapMinutes, 'الفاصل الأدنى بالدقايق'),
    attempts: plan.attempts.map((a, i) => {
      const field = `noAnswerPlan.attempts.${i}`;
      const one = shapeOf(a, field, ['day', 'when', 'who'], `المحاولة ${i + 2} لازم يكون إلها يوم ووقت ومين بيتصل.`);
      return {
        day: whole(one.day, `${field}.day`, CENTER_RANGES.planDay, 'يوم المحاولة'),
        when: whenOf(one.when, `${field}.when`),
        who: oneOf(one.who, ATTEMPT_WHO) ? one.who : refuse(`${field}.who`, '«مين بيتصل» مش من الخيارات.'),
      };
    }),
  };
}

function rotationOf(raw: unknown, field: string): ForcedRotation | null {
  if (raw === null) return null;
  const r = shapeOf(raw, field, ['start', 'slotMinutes', 'agentsAtOnce', 'newInterrupts'], 'الساعة الإجبارية بدها: من أي ساعة، ومدة الدور، وكم موظفة مع بعض، و«الجديد بيقطعها».');
  return {
    start: clock(r.start, `${field}.start`),
    slotMinutes: whole(r.slotMinutes, `${field}.slotMinutes`, CENTER_RANGES.slotMinutes, 'مدة الدور بالدقايق'),
    agentsAtOnce: whole(r.agentsAtOnce, `${field}.agentsAtOnce`, CENTER_RANGES.agentsAtOnce, 'عدد الموظفات مع بعض'),
    newInterrupts: typeof r.newInterrupts === 'boolean' ? r.newInterrupts : refuse(`${field}.newInterrupts`, '«الجديد بيقطعها»: نعم أو لا.'),
  };
}

function discountOf(raw: unknown, i: number): OfferDiscount {
  const field = `winback.discounts.${i}`;
  const d = shapeOf(raw, field, ['offerId', 'kind', 'value'], 'خصم العرض بدو: العرض، ونوع الخصم، وقيمته. السعر ما بينبعت — بيحسبه الخادم.');
  const offerId = typeof d.offerId === 'string' && d.offerId.length > 0 && d.offerId.length <= 64 ? d.offerId : refuse(`${field}.offerId`, 'حدّد العرض.');
  const kind = oneOf(d.kind, DISCOUNT_KINDS) ? d.kind : refuse(`${field}.kind`, 'الخصم نسبة أو مبلغ ثابت.');
  const max = kind === 'PERCENT' ? 100 : PRICE_MAX;
  const value = typeof d.value === 'number' && Number.isFinite(d.value) && d.value > 0 && d.value <= max ? d.value : refuse(`${field}.value`, `قيمة الخصم رقم أكبر من 0 لحد ${max}.`);
  return { offerId, kind, value };
}

function winbackOf(raw: unknown): CenterWinback | null {
  if (raw === null) return null;
  const w = shapeOf(raw, 'winback', ['afterDays', 'reasons', 'discounts', 'returnsAfterDays'], 'الاسترجاع بدو: بعد كم يوم، والأسباب، وخصومات العروض.');
  if (!Array.isArray(w.reasons)) return refuse('winback.reasons', 'أسباب الإلغاء لازم تكون قايمة.');
  const reasons = w.reasons.map((r, i) => {
    const field = `winback.reasons.${i}`;
    const one = shapeOf(r, field, ['code', 'pricing'], 'كل سبب بدو: رمزه، وبخصم أو بالسعر العادي.');
    return {
      code: typeof one.code === 'string' && one.code.length > 0 && one.code.length <= 64 ? one.code : refuse(`${field}.code`, 'سبب الإلغاء مش مفهوم.'),
      pricing: oneOf(one.pricing, WINBACK_PRICING) ? one.pricing : refuse(`${field}.pricing`, 'بخصم أو بالسعر العادي.'),
    };
  });
  if (new Set(reasons.map((r) => r.code)).size !== reasons.length) return refuse('winback.reasons', 'سبب مكرّر.');
  const R = CENTER_RANGES.winbackDiscounts;
  if (!Array.isArray(w.discounts) || w.discounts.length > R.max) return refuse('winback.discounts', `خصومات العروض قايمة، أكتر شي ${R.max}.`);
  const discounts = w.discounts.map(discountOf);
  if (new Set(discounts.map((d) => d.offerId)).size !== discounts.length) return refuse('winback.discounts', 'العرض الواحد إلو خصم واحد.');
  const returnsAfterDays = w.returnsAfterDays === undefined || w.returnsAfterDays === null ? undefined : whole(w.returnsAfterDays, 'winback.returnsAfterDays', CENTER_RANGES.winbackAfterDays, '«المرتجع بينزل بعد كم يوم»');
  return { afterDays: whole(w.afterDays, 'winback.afterDays', CENTER_RANGES.winbackAfterDays, '«بينزل بعد كم يوم»'), reasons, discounts, ...(returnsAfterDays === undefined ? {} : { returnsAfterDays }) };
}

/** `null` or left out = as today, and nothing is stored for it. */
function deferredOf(raw: unknown): CenterDeferred | null {
  if (raw === undefined || raw === null) return null;
  const d = shapeOf(raw, 'deferred', ['returnLeadDays'], 'المؤجلة بدها: إيمتى بترجع للطابور.');
  return (RETURN_LEAD_DAYS as readonly unknown[]).includes(d.returnLeadDays)
    ? { returnLeadDays: d.returnLeadDays as CenterDeferred['returnLeadDays'] }
    : refuse('deferred.returnLeadDays', 'المؤجل بيرجع بيومه، أو قبله بيوم، أو قبله بيومين.');
}

function issuesOf(raw: unknown): CenterIssues | null {
  if (raw === undefined || raw === null) return null;
  const i = shapeOf(raw, 'issues', ['noAnswerToCadence'], 'الإشكالات إلها مفتاح واحد.');
  if (typeof i.noAnswerToCadence !== 'boolean') return refuse('issues.noAnswerToCadence', 'المفتاح: نعم أو لا.');
  return i.noAnswerToCadence ? { noAnswerToCadence: true } : null;
}

const FIELDS = ['mode', 'manualSubMode', 'pullOrder', 'noAnswerPlan', 'forced', 'winback', 'numbers'] as const;
/** Fields whose missing value has a meaning of its own, so leaving them out resets nothing that was not asked. */
const OPTIONAL_FIELDS = ['agentFlow', 'deferred', 'issues'] as const;

export const agentFlowOf = (settings: Pick<CenterSettings, 'agentFlow'>): AgentFlow => (settings.agentFlow === 'NEW' ? 'NEW' : 'OLD');

/** The same settings with the store's flow set — `OLD` as no key. */
export function withAgentFlow(settings: CenterSettings, flow: AgentFlow): CenterSettings {
  const { agentFlow: _was, ...rest } = settings; // eslint-disable-line @typescript-eslint/no-unused-vars
  return flow === 'NEW' ? { agentFlow: 'NEW', ...rest } : rest;
}

/**
 * THE WHOLE DOCUMENT OF A STORE, OR NOTHING. Every field is sent (`null` = as today): a missing one is refused, so a half-built form can never reset a field by
 * leaving it out — except `agentFlow`, whose missing value is `OLD` and which a save never moves (`AgentFlow` above). A reason code is only checked to be one
 * the system knows or one nobody may ring — which of them are refused is `conflicts.ts`.
 */
export function validateCenterSettings(input: unknown): CenterCheck {
  try {
    const o = shapeOf(input, 'settings', [...FIELDS, ...OPTIONAL_FIELDS], 'الإعدادات لازم تنبعت بخاناتها المعروفة بس.');
    const flow = o.agentFlow === undefined ? 'OLD' : oneOf(o.agentFlow, AGENT_FLOWS) ? o.agentFlow : refuse('agentFlow', 'شاشة البنات: «القديمة» أو «الجديدة».');
    const missing = FIELDS.find((k) => o[k] === undefined);
    if (missing) refuse(missing, 'الإعدادات لازم تنبعت كاملة. الخانة اللي بدها تضل متل اليوم بتنبعت فاضية (null).');
    const forced = shapeOf(o.forced, 'forced', ['noAnswer', 'winback'], 'الساعات الإجبارية دورتين: «لا رد» والاسترجاع.');
    if (forced.noAnswer === undefined || forced.winback === undefined) refuse('forced', 'ابعت دورة «لا رد» ودورة الاسترجاع (الفاضية null).');
    let numbers: ConfirmationRuleNumbers | null = null;
    if (o.numbers !== null) {
      const checked = validateConfirmationRule(o.numbers);
      if (!checked.ok) refuse(`numbers.${checked.field}`, checked.error);
      else numbers = checked.rule;
    }
    const settings: CenterSettings = {
      mode: oneOf(o.mode, CENTER_MODES) ? o.mode : refuse('mode', 'وضع التوزيع: بالقواعد، أو يدوي، أو ذكي.'),
      manualSubMode: oneOf(o.manualSubMode, MANUAL_SUB_MODES) ? o.manualSubMode : refuse('manualSubMode', 'اليدوي: «المشرف بيوزّع» أو «البنات بيختاروا».'),
      pullOrder: pullOrderOf(o.pullOrder),
      noAnswerPlan: planOf(o.noAnswerPlan),
      forced: { noAnswer: rotationOf(forced.noAnswer, 'forced.noAnswer'), winback: rotationOf(forced.winback, 'forced.winback') },
      winback: winbackOf(o.winback),
      numbers,
    };
    const deferred = deferredOf(o.deferred);
    if (deferred) settings.deferred = deferred;
    const issues = issuesOf(o.issues);
    if (issues) settings.issues = issues;
    return { ok: true, settings: withAgentFlow(settings, flow) };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, field: error.field, errorAr: error.errorAr };
    throw error;
  }
}
