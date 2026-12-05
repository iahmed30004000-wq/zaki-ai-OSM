import type { EngineDocument, Rule } from './model';
import { actionByKey, actionTriggers, triggerOf, type Facts, type TriggerKey } from './registry';
import { matches, scheduleFits, type Moment } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE OTHER TRIGGERS (P1). WHEN → IF → DO, read for «لما يدخل طلب» and «كل فترة» — the same document, the same conditions, the same registry as the pull.
 *
 *   evaluateTrigger(document, trigger, input) → { outcomes, why }
 *
 * PURE: no clock, no database, no randomness; the instant is the `moment`. A rule is read when it is on · not locked · of this trigger · inside its time window
 * (`when` is a schedule) · and its conditions hold for the facts handed in (the order that has just come in, the way it came). Its DO is handed back as an outcome
 * — one per action, with the audience the rule was assigned to — and whoever owns the effect carries it out (`carryAlerts` here for ALERT; the sections that add their own
 * actions add their own carriers). The order of the outcomes is the rule's own: stronger first (the one-off, then more conditions, then the smaller id), never random.
 * Nothing here knows a case: what the owner wrote is the only thing that happens.
 * ═══════════════════════════════════════════════════════════════════════
 */

export type OtherTrigger = Exclude<TriggerKey, 'PULL'>;

export interface TriggerInput {
  /** The order that came in and the door it came by; for «كل فترة» the facts the caller reads each time (none = rules that read nothing about an order). */
  facts: Facts;
  moment: Moment;
  /** Minutes since this rule last ran, for «كل فترة»: a rule is read only when its interval has passed (absent = never ran). */
  sinceLastRunMinutes?: (ruleId: string) => number | null;
}

export interface Outcome {
  ruleId: string;
  action: { action: string } & Record<string, unknown>;
  audience: { userIds: string[]; roleIds: string[] };
}

export interface TriggerWhy {
  ruleId: string;
  code: 'FIRED' | 'NOT_YET' | 'OUTSIDE_WINDOW' | 'CONDITIONS_FALSE';
}

const leaves = (s: Rule['filters']): number => (s === null ? 0 : s.items.reduce((n, i) => n + ('items' in i ? leaves(i) : 1), 0));

export function evaluateTrigger(document: EngineDocument, trigger: OtherTrigger, input: TriggerInput): { outcomes: Outcome[]; why: TriggerWhy[] } {
  const outcomes: Outcome[] = [];
  const why: TriggerWhy[] = [];
  if (!document.enabled) return { outcomes, why };
  const rules = document.rules
    .filter((r) => r.enabled && !r.locked && triggerOf(r) === trigger)
    .sort((a, b) => Number(b.oneOff) - Number(a.oneOff) || leaves(b.filters) - leaves(a.filters) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const rule of rules) {
    if (trigger === 'PERIODIC') {
      const since = input.sinceLastRunMinutes?.(rule.id) ?? null;
      if (since !== null && since < (rule.everyMinutes ?? Infinity)) {
        why.push({ ruleId: rule.id, code: 'NOT_YET' });
        continue;
      }
    }
    if (rule.when.kind !== 'SCHEDULE' || !scheduleFits(rule.when.schedule, input.moment, rule.savedOn)) {
      why.push({ ruleId: rule.id, code: 'OUTSIDE_WINDOW' });
      continue;
    }
    if (rule.filters !== null && !matches(rule.filters, input.facts)) {
      why.push({ ruleId: rule.id, code: 'CONDITIONS_FALSE' });
      continue;
    }
    why.push({ ruleId: rule.id, code: 'FIRED' });
    const audience = { userIds: new Set<string>(), roleIds: new Set<string>() };
    for (const a of document.assignments.filter((x) => x.ruleId === rule.id)) {
      a.userIds.forEach((u) => audience.userIds.add(u));
      a.roleIds.forEach((r) => audience.roleIds.add(r));
    }
    for (const action of rule.then) {
      const def = actionByKey(action.action);
      if (!def || !actionTriggers(def).includes(trigger)) continue;
      outcomes.push({ ruleId: rule.id, action, audience: { userIds: [...audience.userIds].sort(), roleIds: [...audience.roleIds].sort() } });
    }
  }
  return { outcomes, why };
}

/** The ALERT texts that fired, once each, with who is told: the audience of the rule, resolved by the caller (role ids → people), merged per text. */
export function alertsOf(outcomes: readonly Outcome[], peopleOfRoles: (roleIds: readonly string[]) => readonly string[]): { text: string; userIds: string[] }[] {
  const byText = new Map<string, Set<string>>();
  for (const o of outcomes) {
    if (o.action.action !== 'ALERT') continue;
    const text = String(o.action.textAr);
    const into = byText.get(text) ?? new Set<string>();
    [...o.audience.userIds, ...peopleOfRoles(o.audience.roleIds)].forEach((u) => into.add(u));
    byText.set(text, into);
  }
  return [...byText].map(([text, users]) => ({ text, userIds: [...users].sort() }));
}
