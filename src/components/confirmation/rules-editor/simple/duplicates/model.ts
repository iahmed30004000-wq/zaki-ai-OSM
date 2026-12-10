import { validateRule, type Action, type Check, type Condition, type Rule, type Selection } from '@/lib/confirmation-center/rules-engine/model';
import { DUPLICATE_VERDICTS, DUPLICATE_VERDICT_AR, DUPLICATE_WINDOW_HOURS, LIST_POLICY_LIMITS, type FieldDef } from '@/lib/confirmation-center/rules-engine/registry';
import { WIRED } from '../model/stack';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «المكرر» — THE DUPLICATES RULES' OWN FORM (P4-8; pure, holds no customer). A duplicates rule is an INTAKE rule: «لما يدخل طلب: لو {how the new order stands against the twins} ← {the verdict} · {tell the supervisors}».
 * The form is that rule in editable pieces, and what the form does not edit rides in `keep` and comes back untouched (open a rule and save it again changes nothing the owner did not touch).
 *
 * What is offered is READ from the registry: the twin facts are the WIRED `intake.twin.*` fields that have a list of values, the verdicts are `DUPLICATE_VERDICTS`, the window's limits are the action's. Which situation
 * gets which verdict is the owner's rule — not one situation, verdict or number is written here (the default set is data: `defaults.ts`). The alert always goes to the store's confirmation supervisors
 * (`toSupervisors`, resolved by the permission when it is carried), so the rule needs nobody assigned. The cancel itself is the writer's, never the form's.
 * ═══════════════════════════════════════════════════════════════════════
 */

const TWIN_PREFIX = 'intake.twin.';

export interface TwinOffer {
  field: string;
  labelAr: string;
  values: { value: string; labelAr: string }[];
}

/** The twin facts the form offers: WIRED, with a fixed list of values (the number of earlier orders is a number, not a list — a rule that reads it keeps it as it is). */
export function twinOffers(fields: readonly FieldDef[] = WIRED.fields): TwinOffer[] {
  return fields
    .filter((f) => f.key.startsWith(TWIN_PREFIX) && (f.values?.length ?? 0) > 0)
    .map((f) => ({ field: f.key, labelAr: f.labelAr, values: (f.values ?? []).map((v) => ({ value: String(v.value), labelAr: v.labelAr })) }));
}

export interface DuplicatesForm {
  id: string;
  nameAr: string;
  enabled: boolean;
  /** The values picked per twin fact; a fact with none picked says nothing. */
  picked: Record<string, string[]>;
  /** '' = no verdict (the rule only tells). */
  verdict: string;
  /** '' = tells nobody. */
  alertAr: string;
  keep: Rule;
}

const ALWAYS: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
export const newDuplicatesRule = (id: string): Rule => ({
  id, nameAr: '', enabled: true, locked: false, blend: 'ADD', when: ALWAYS, filters: null, then: [], limits: {}, end: null, oneOff: false, trigger: 'INTAKE', section: 'DUPLICATES',
});
export const emptyDuplicatesForm = (id: string): DuplicatesForm => formOfDuplicates(newDuplicatesRule(id));

const isCondition = (x: Condition | Selection): x is Condition => 'field' in x;
const isTwinFact = (x: Condition | Selection, offers: readonly TwinOffer[]): x is Condition => isCondition(x) && offers.some((o) => o.field === x.field) && (x.operator === 'is' || x.operator === 'in');

/** Is it one of the rules this screen writes: an INTAKE rule of the duplicates section that decides or tells (the window has its own row)? */
export const isDuplicatesRule = (rule: Rule): boolean => rule.trigger === 'INTAKE' && rule.section === 'DUPLICATES' && rule.then.some((a) => a.action === 'DUPLICATE' || a.action === 'ALERT');
export const isWindowRule = (rule: Rule): boolean => rule.trigger === 'INTAKE' && rule.then.some((a) => a.action === 'DUPLICATE_WINDOW');

export function formOfDuplicates(rule: Rule, offers: readonly TwinOffer[] = twinOffers()): DuplicatesForm {
  const picked: Record<string, string[]> = {};
  for (const item of rule.filters?.items ?? []) if (isTwinFact(item, offers)) picked[item.field] = (Array.isArray(item.value) ? item.value : [item.value]).map(String);
  const verdict = rule.then.find((a) => a.action === 'DUPLICATE');
  const alert = rule.then.find((a) => a.action === 'ALERT');
  return { id: rule.id, nameAr: rule.nameAr, enabled: rule.enabled, picked, verdict: typeof verdict?.verdict === 'string' ? verdict.verdict : '', alertAr: typeof alert?.textAr === 'string' ? alert.textAr : '', keep: rule };
}

export function ruleOfDuplicates(form: DuplicatesForm, offers: readonly TwinOffer[] = twinOffers()): Rule {
  const { keep } = form;
  // The conditions keep their places: a twin fact the rule already had stays where it was (or leaves, when nothing is picked now), the ones the owner just picked come after, and what the form does not edit never moves.
  const condition = (field: string): Condition | null => {
    const values = form.picked[field] ?? [];
    return values.length === 0 ? null : { field, operator: values.length === 1 ? 'is' : 'in', value: values.length === 1 ? values[0] : [...values] };
  };
  const seen = new Set<string>();
  const kept = (keep.filters?.items ?? []).flatMap((x): (Condition | Selection)[] => {
    if (!isTwinFact(x, offers)) return [x];
    seen.add(x.field);
    const c = condition(x.field);
    return c ? [c] : [];
  });
  const items = [...kept, ...offers.filter((o) => !seen.has(o.field)).flatMap((o) => condition(o.field) ?? [])];
  const filters: Selection | null = items.length === 0 ? null : { op: keep.filters?.op ?? 'AND', items };
  const keepOthers = keep.then.filter((a) => a.action !== 'DUPLICATE' && a.action !== 'ALERT');
  const alertKept = keep.then.find((a) => a.action === 'ALERT');
  const then: Action[] = [
    ...(form.verdict !== '' ? [{ action: 'DUPLICATE', verdict: form.verdict }] : []),
    ...(form.alertAr.trim() !== '' ? [{ ...(alertKept ?? {}), action: 'ALERT', textAr: form.alertAr, toSupervisors: true }] : []),
    ...keepOthers,
  ];
  return { ...keep, nameAr: form.nameAr, enabled: form.enabled, filters, then };
}

/** The sentence a save would be refused with, or the checked rule. The engine's validator speaks; only «a rule that does nothing» is said here. */
export function validateDuplicates(form: DuplicatesForm, offers: readonly TwinOffer[] = twinOffers()): Check<Rule> {
  const rule = ruleOfDuplicates(form, offers);
  if (form.nameAr.trim() === '') return { ok: false, errorAr: 'سمّي القاعدة.', field: 'nameAr' };
  if (form.verdict === '' && form.alertAr.trim() === '') return { ok: false, errorAr: 'اختاري قرار أو اكتبي تنبيه — القاعدة لازم تعمل شي.', field: 'then' };
  return validateRule(rule);
}

export const verdictOffers = (): { value: string; labelAr: string }[] => DUPLICATE_VERDICTS.map((v) => ({ value: v, labelAr: DUPLICATE_VERDICT_AR[v] }));

export function togglePicked(form: DuplicatesForm, field: string, value: string): DuplicatesForm {
  const now = form.picked[field] ?? [];
  const next = now.includes(value) ? now.filter((v) => v !== value) : [...now, value];
  const { [field]: _gone, ...rest } = form.picked;
  return { ...form, picked: next.length === 0 ? rest : { ...rest, [field]: next } };
}

// ───────────────────────── the window ─────────────────────────

export const WINDOW_LIMITS = DUPLICATE_WINDOW_HOURS;
export const WINDOW_RULE_ID = 'dup-window';

export const windowRuleOf = (rules: readonly Rule[]): Rule | undefined => rules.find(isWindowRule);

/** The hours the window says, or null (= the same store-day). A switched-off window rule says nothing. */
export function windowHours(rules: readonly Rule[]): number | null {
  const rule = windowRuleOf(rules);
  const a = rule?.enabled ? rule.then.find((x) => x.action === 'DUPLICATE_WINDOW') : undefined;
  return typeof a?.hours === 'number' ? a.hours : null;
}

/**
 * The window rule for «آخر N ساعة»: the one rule that already holds it, with its hours changed, or a new one. An empty answer never deletes the rule (a feature is switched off, not removed): the rule goes OFF
 * and the store is back to «نفس يوم المتجر». `null` = nothing to write.
 */
export function windowRuleFor(rules: readonly Rule[], hours: number | null): Rule | null {
  const had = windowRuleOf(rules);
  if (hours === null) return had && had.enabled ? { ...had, enabled: false } : null;
  const base: Rule = had ?? { ...newDuplicatesRule(WINDOW_RULE_ID), nameAr: 'مدة البحث عن المكرر' };
  return { ...base, enabled: true, then: [...base.then.filter((a) => a.action !== 'DUPLICATE_WINDOW'), { action: 'DUPLICATE_WINDOW', hours }] };
}

/** «آخر كم ساعة» as typed: '' = none; a number inside the registry's limits; anything else is refused in one sentence (the engine says it again on save). */
export function readHours(text: string): { ok: true; hours: number | null } | { ok: false; errorAr: string } {
  if (text.trim() === '') return { ok: true, hours: null };
  const n = Number(text);
  return Number.isInteger(n) && n >= WINDOW_LIMITS.min && n <= WINDOW_LIMITS.max ? { ok: true, hours: n } : { ok: false, errorAr: `المدة رقم صحيح من ${WINDOW_LIMITS.min} لـ${WINDOW_LIMITS.max} ساعة.` };
}

// ───────────────────────── the list policy ─────────────────────────

export const LIST_POLICY_BOUNDS = LIST_POLICY_LIMITS;

/** The ONE rule of the store that holds the list policy (PERIODIC, action LIST_POLICY), or none. */
export const listPolicyRuleOf = (rules: readonly Rule[]): Rule | undefined =>
  [...rules].filter((r) => r.trigger === 'PERIODIC' && r.enabled && !r.locked && r.then.some((a) => a.action === 'LIST_POLICY')).sort((a, b) => (a.id < b.id ? -1 : 1))[0];

/** The two numbers that rule says, as the form shows them. */
export function listPolicyNumbers(rule: Rule | undefined): { expireDays: string; idleShifts: string } | null {
  const a = rule?.then.find((x) => x.action === 'LIST_POLICY');
  return a ? { expireDays: String(a.expireDays ?? ''), idleShifts: String(a.idleShifts ?? '') } : null;
}

const whole = (text: string, { min, max }: { min: number; max: number }): number | null => {
  const n = Number(text);
  return text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** The two numbers as typed: each a whole number inside the registry's limits, or one sentence saying which is not. */
export function readListPolicy(expireText: string, idleText: string): { ok: true; expireDays: number; idleShifts: number } | { ok: false; errorAr: string } {
  const expireDays = whole(expireText, LIST_POLICY_LIMITS.expireDays);
  if (expireDays === null) return { ok: false, errorAr: `الأيام رقم صحيح من ${LIST_POLICY_LIMITS.expireDays.min} لـ${LIST_POLICY_LIMITS.expireDays.max}.` };
  const idleShifts = whole(idleText, LIST_POLICY_LIMITS.idleShifts);
  if (idleShifts === null) return { ok: false, errorAr: `الشفتات رقم صحيح من ${LIST_POLICY_LIMITS.idleShifts.min} لـ${LIST_POLICY_LIMITS.idleShifts.max}.` };
  return { ok: true, expireDays, idleShifts };
}

/** The rule with its two numbers changed and nothing else touched (its name, hours and cadence ride along as they are). */
export const listPolicyRuleFor = (rule: Rule, expireDays: number, idleShifts: number): Rule => ({
  ...rule,
  then: rule.then.map((a) => (a.action === 'LIST_POLICY' ? { ...a, expireDays, idleShifts } : a)),
});
