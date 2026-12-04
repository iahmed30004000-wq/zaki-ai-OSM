import type { Condition, Limits, Quota, Selection } from '@/lib/confirmation-center/rules-engine/model';
import type { BucketKey, Registry } from '@/lib/confirmation-center/rules-engine/registry';
import type { FieldOptions, OptionValue, OptionsAnswer } from '../../data/types';
import { reduceForm, type FormAction, type RuleForm } from '../model';
import { WIRED } from '../model/stack';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE BUILDER'S OWN PURE PIECES (RE3c2): what the form model (`simple/model`) does not edit — the filters row and the quotas row — plus the one reducer the card runs.
 * The form keeps the rule's filters and limits in `keep`, so editing them is a change of `keep`, and everything the form does not touch comes back untouched.
 * Only what the registry marks WIRED is offered (`wiredOnly` through `WIRED`); a registry can be passed in, which is how the tests flip an entry. Nothing here holds a customer field:
 * a filter is a field key, an operator and ids / enums / numbers.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The ONE thing a library (RE3d) hands the builder to edit a saved rule: its id. `null` = a new rule. */
export interface BuilderSelection {
  ruleId: string | null;
}

export type BuilderAction = FormAction | { type: 'LOAD'; form: RuleForm } | { type: 'FILTERS'; filters: Selection | null } | { type: 'LIMITS'; limits: Limits };

export function reduceBuilder(form: RuleForm, action: BuilderAction): RuleForm {
  switch (action.type) {
    case 'LOAD':
      return action.form;
    case 'FILTERS':
      return { ...form, keep: { ...form.keep, filters: action.filters } };
    case 'LIMITS':
      return { ...form, keep: { ...form.keep, limits: action.limits } };
    default:
      return reduceForm(form, action);
  }
}

// ───────────────────────── filters ─────────────────────────

export type FilterKind = 'IN' | 'AGE_DAYS' | 'RANGE';
export interface FilterOffer {
  field: string;
  labelAr: string;
  kind: FilterKind;
  /** The live values of an `IN` filter. */
  options: OptionValue[];
}

const DAY_MINUTES = 1440;
/** «بالمحرر ما في ديكور»: the bucket is chosen by the chips, so it is not a filter here. */
const SKIPPED = new Set(['order.bucket']);

/** The filters the row offers: WIRED order fields with a list (live from the door), the age in days and the value range. */
export function filterOffers(options: OptionsAnswer | null, wired: Pick<Registry, 'fields'> = WIRED): FilterOffer[] {
  const listOf = (key: string): FieldOptions | undefined => options?.fields.find((f) => f.key === key);
  return wired.fields.flatMap((f): FilterOffer[] => {
    if (f.noun !== 'ORDER' || SKIPPED.has(f.key)) return [];
    if (f.key === 'order.age') return [{ field: f.key, labelAr: 'عمر الطلب', kind: 'AGE_DAYS', options: [] }];
    if (f.key === 'order.value') return [{ field: f.key, labelAr: 'قيمة الطلب', kind: 'RANGE', options: [] }];
    const list = listOf(f.key);
    return list && list.options.length > 0 && f.operators.includes('in') ? [{ field: f.key, labelAr: f.labelAr, kind: 'IN', options: list.options }] : [];
  });
}

const isCondition = (x: Condition | Selection): x is Condition => 'field' in x;

export const conditionOf = (filters: Selection | null, field: string): Condition | undefined => filters?.items.filter(isCondition).find((c) => c.field === field);

/** Puts (or, with `null`, takes out) the one condition of a field; the other conditions stay. No condition left = no filter. */
export function setCondition(filters: Selection | null, field: string, condition: Condition | null): Selection | null {
  const rest = (filters?.items ?? []).filter((x) => !(isCondition(x) && x.field === field));
  const items = condition ? [...rest, condition] : rest;
  return items.length === 0 ? null : { op: filters?.op ?? 'AND', items };
}

const asNumbers = (v: Condition['value']): number[] => (Array.isArray(v) ? v : [v]).filter((x): x is number => typeof x === 'number');

export const inCondition = (field: string, values: readonly string[]): Condition | null => (values.length === 0 ? null : { field, operator: 'in', value: [...values] });
export const ageCondition = (days: number): Condition | null => (Number.isFinite(days) && days > 0 ? { field: 'order.age', operator: 'gte', value: Math.round(days * DAY_MINUTES) } : null);
export const rangeCondition = (from: number, to: number): Condition | null => (Number.isFinite(from) && Number.isFinite(to) && from <= to ? { field: 'order.value', operator: 'between', value: [from, to] } : null);

/** What a filter chip says about itself («المصدر: فيسبوك · تيك توك»); `null` while the field has no condition. */
export function filterSaid(offer: FilterOffer, filters: Selection | null): string | null {
  const c = conditionOf(filters, offer.field);
  if (!c) return null;
  if (offer.kind === 'AGE_DAYS') return `${offer.labelAr}: ${Math.round(asNumbers(c.value)[0] / DAY_MINUTES)} يوم وأكتر`;
  if (offer.kind === 'RANGE') return `${offer.labelAr}: ${asNumbers(c.value).join(' – ')}`;
  const names = (Array.isArray(c.value) ? c.value : [c.value]).map((v) => offer.options.find((o) => o.value === v)?.labelAr ?? String(v));
  return `${offer.labelAr}: ${names.join(' · ')}`;
}

export const daysOf = (filters: Selection | null): number => {
  const c = conditionOf(filters, 'order.age');
  return c ? Math.round(asNumbers(c.value)[0] / DAY_MINUTES) : 0;
};
export const rangeOf = (filters: Selection | null): [number, number] | null => {
  const c = conditionOf(filters, 'order.value');
  const [from, to] = c ? asNumbers(c.value) : [];
  return from === undefined || to === undefined ? null : [from, to];
};
export const valuesOf = (filters: Selection | null, field: string): string[] => {
  const c = conditionOf(filters, field);
  return c ? (Array.isArray(c.value) ? c.value : [c.value]).map(String) : [];
};

// ───────────────────────── quotas ─────────────────────────

export type QuotaKey = 'perHour' | 'perDay' | 'handAtOnce' | `bucket:${BucketKey}`;
export const QUOTA_PERIODS_AR: readonly { key: 'perHour' | 'perDay' | 'handAtOnce'; labelAr: string }[] = [
  { key: 'perHour', labelAr: 'بالساعة' },
  { key: 'perDay', labelAr: 'باليوم' },
  { key: 'handAtOnce', labelAr: 'بإيدها مرة وحدة' },
];

export function quotaOf(limits: Limits, key: QuotaKey): Quota | undefined {
  return key.startsWith('bucket:') ? limits.perBucket?.[key.slice(7) as BucketKey] : limits[key as 'perHour'];
}

/** A number, «بلا حد» (`'UNLIMITED'`), or `undefined` = no quota of its own (the key leaves the rule). */
export function setQuota(limits: Limits, key: QuotaKey, value: Quota | undefined): Limits {
  if (key.startsWith('bucket:')) {
    const bucket = key.slice(7) as BucketKey;
    const kept = Object.entries(limits.perBucket ?? {}).filter(([k]) => k !== bucket);
    const perBucket = Object.fromEntries(value === undefined ? kept : [...kept, [bucket, value]]);
    const rest = Object.fromEntries(Object.entries(limits).filter(([k]) => k !== 'perBucket'));
    return Object.keys(perBucket).length > 0 ? { ...rest, perBucket } : rest;
  }
  const rest = Object.fromEntries(Object.entries(limits).filter(([k]) => k !== key));
  return value === undefined ? rest : { ...rest, [key]: value };
}
