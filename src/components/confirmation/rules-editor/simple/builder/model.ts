import type { Action, Condition, CycleSlot, Limits, Quota, Selection } from '@/lib/confirmation-center/rules-engine/model';
import type { ActionDef, BlendMode, BucketKey, ParamDef, Registry } from '@/lib/confirmation-center/rules-engine/registry';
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

export type BuilderAction = FormAction | { type: 'LOAD'; form: RuleForm } | { type: 'FILTERS'; filters: Selection | null } | { type: 'LIMITS'; limits: Limits } | { type: 'EFFECT'; key: string; action: Action | null };

export function reduceBuilder(form: RuleForm, action: BuilderAction): RuleForm {
  switch (action.type) {
    case 'LOAD':
      return action.form;
    case 'FILTERS':
      return { ...form, keep: { ...form.keep, filters: action.filters } };
    case 'LIMITS':
      return { ...form, keep: { ...form.keep, limits: action.limits } };
    case 'EFFECT':
      return { ...form, keep: { ...form.keep, then: setEffect(form.keep.then, action.key, action.action) } };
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

// ───────────────────────── effects (P6b-3) ─────────────────────────

/**
 * THE EFFECTS ROW'S PURE PIECES. An effect is a registry action that is not the pull itself and not a quota (those have their own rows): it rides in the rule's `then`, beside the PULL, and the form
 * keeps it in `keep.then` like everything the form does not edit. What the row offers is READ from the registry, never listed here: a WIRED action with no trigger of its own (a pull rule's), whose
 * parameters are all of a kind the row can draw. The widget of a parameter is chosen by its kind; its words, limits and values are the registry's. The engine's own validator stays the judge of the
 * whole rule — a choice it refuses shows its sentence and shuts the Save, nothing is judged here. Not one lane name, number or basket is in this file: a lane is the owner's data.
 */
export const EFFECT_PARAM_KINDS: readonly ParamDef['kind'][] = ['int', 'bool', 'enum', 'text', 'bucket', 'textList', 'slots'];

/** The actions this row may offer: effects of a pull rule, drawable from their parameters alone. */
export function effectOffers(wired: Pick<Registry, 'actions'> = WIRED): ActionDef[] {
  return wired.actions.filter((a) => a.reason === 'EFFECT' && !a.triggers && a.params.every((p) => EFFECT_PARAM_KINDS.includes(p.kind)));
}

/** «This effect works with this blend» — the engine refuses it otherwise (`readAction`), so the row says so before the press. */
export const effectFits = (def: ActionDef, blend: BlendMode): boolean => def.blend.includes(blend);

export const effectOf = (then: readonly Action[], key: string): Action | undefined => then.find((a) => a.action === key);

/** Puts the action of this key into `then` (a second one never appears), or — with `null` — takes it out. Everything else keeps its place. */
export function setEffect(then: readonly Action[], key: string, action: Action | null): Action[] {
  const at = then.findIndex((a) => a.action === key);
  if (action === null) return then.filter((a) => a.action !== key);
  return at < 0 ? [...then, action] : then.map((a, i) => (i === at ? action : a));
}

/** The values a `bucket` / `textList` parameter offers: the registry's own list when it names one. */
export const offeredValues = (p: ParamDef, bucketKeys: readonly string[]): readonly string[] => p.values ?? (p.kind === 'bucket' ? bucketKeys : []);

/** A first value for every parameter, so switching an effect on gives a rule the engine can read; the owner changes what he wants. A name has no default — the engine's sentence asks for it. */
export function blankEffect(def: ActionDef, bucketKeys: readonly string[]): Action {
  const first = (p: ParamDef): unknown => {
    switch (p.kind) {
      case 'int':
        return p.min ?? 1;
      case 'bool':
        return true;
      case 'enum':
        return p.values?.[0] ?? '';
      case 'text':
        return '';
      case 'bucket':
        return offeredValues(p, bucketKeys)[0] ?? '';
      case 'textList':
        return [...(p.values ?? [])];
      case 'slots':
        return [{ nameAr: '', bucket: bucketKeys[0] ?? '', take: 1 }];
      default:
        return undefined;
    }
  };
  return { action: def.key, ...Object.fromEntries(def.params.filter((p) => p.required || p.kind === 'bool').map((p) => [p.key, first(p)])) };
}

/** One parameter changed: the action comes back with the new value (`undefined` takes an optional one out). */
export function setParam(action: Action, key: string, value: unknown): Action {
  const rest = Object.fromEntries(Object.entries(action).filter(([k]) => k !== key));
  return (value === undefined ? rest : { ...rest, [key]: value }) as Action;
}

/** A list parameter with one value moved up or down; a move off either end changes nothing. */
export function moveValue(list: readonly string[], index: number, by: -1 | 1): string[] {
  const to = index + by;
  if (to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** A value of an ordered list switched on (added at the end) or off. */
export const toggleValue = (list: readonly string[], value: string): string[] => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

/** The lanes of a cycle with this one replaced, removed (`null`) or a blank one added at the end; a lane's own condition rides along untouched. */
export function setSlot(slots: readonly CycleSlot[], index: number, slot: CycleSlot | null): CycleSlot[] {
  return slot === null ? slots.filter((_, i) => i !== index) : slots.map((s, i) => (i === index ? slot : s));
}
