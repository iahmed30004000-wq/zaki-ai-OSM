import { findEngineConflicts, type CheckState, type EngineConflict, type EngineFacts, type PendingChange } from './conflicts';
import { validateRule, type Assignment, type EngineDocument, type Experiment, type Plan, type Rule, type Schedule, type Window } from './model';
import { momentOf } from './resolve';
import type { BucketKey } from './registry';
import type { ConflictBase, ConflictDesk } from './segments';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PREVENTION API OF THE EDITOR (RE1c; lib only). `applyChange` is the ONLY way a state is produced for save, schedule, «عابرة», undo, «رجّع», a plan switch or a
 * version restore: it applies the change to a copy, runs `findEngineConflicts` on the result, and an ERROR refuses it — the state that comes back has none. A
 * change is refused for the ERRORs it INTRODUCES, so a state that already has an old one can still be repaired (a restore must be clean altogether).
 * `wouldConflict` (a drop or an edit: snap back, red targets) and `choiceBlocked` (a greyed option, the reason as its tooltip) are the same judgement asked early:
 * they never disagree with `applyChange`, because they run it.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface GuardContext {
  desk: ConflictDesk;
  base: ConflictBase;
  facts?: EngineFacts;
  instant: Date;
  /** The judge to ask; the real `findEngineConflicts` when absent (the conflict gate swaps in broken ones to prove it goes red). */
  check?: typeof findEngineConflicts;
}
export interface GuardState extends CheckState {
  context: GuardContext;
}

/** Carried by any change that touches a PROTECTION: the owner confirmed it after the dialog said what it unlocks. */
export interface Confirmable {
  confirmProtected?: boolean;
}

export type EngineChange = Confirmable &
  (
  /** Save, schedule (`scheduled`: pending until its time) or «عابرة» (a rule with `oneOff`). The assignment replaces the rule's earlier ones. */
  | { kind: 'SAVE_RULE'; rule: Rule; assignment?: { userIds: string[]; roleIds: string[] }; scheduled?: boolean }
  | { kind: 'EDIT_RULE'; ruleId: string; patch: Partial<Omit<Rule, 'id'>> }
  | { kind: 'REMOVE_RULE'; ruleId: string }
  | { kind: 'ASSIGN'; ruleId: string; userIds: string[]; roleIds: string[] }
  | { kind: 'SWITCH_RULE'; ruleId: string; enabled: boolean }
  /** Switch TO a plan: it is on and the other plans are off. */
  | { kind: 'SWITCH_PLAN'; planId: string }
  | { kind: 'SET_PLAN'; plan: Plan }
  /**
   * Delete a plan (M6). It never deletes or frees a rule: a rule outside any plan is ALWAYS on, so taking the plan away from its rules would switch them on silently. So it is refused (in Arabic)
   * while the plan is the enabled one, while it still lists a rule, or while a rule's «بدّل الخطة» action points at it; otherwise it goes. Through `applyChange` like every write: judged, versioned, revertible.
   */
  | { kind: 'REMOVE_PLAN'; planId: string }
  /** Undo, «رجّع», restoring a version: the whole document comes back, and it must be clean. */
  | { kind: 'RESTORE'; document: EngineDocument; pending?: PendingChange }
  );

/**
 * THE TWO CHANGES OF AN EXPERIMENT («تجربة», RE5c) — kept apart from `EngineChange` (the editor's own edits and its undo history know only those), judged by the SAME `judge`.
 * START: the record and ALL its generated dated rules in one judgement — all of them in, or none. STOP: CANCELLED switches the generated rules OFF (never deletes them); ENDED only writes
 * the record (the dated rules have expired by themselves).
 */
export type ExperimentChange =
  | { kind: 'START_EXPERIMENT'; experiment: Experiment; rules: { rule: Rule; assignment?: { userIds: string[]; roleIds: string[] } }[] }
  | { kind: 'STOP_EXPERIMENT'; experimentId: string; status: 'ENDED' | 'CANCELLED'; at: string };

export type ApplyResult = { ok: true; state: GuardState; warnings: EngineConflict[] } | { ok: false; conflicts: EngineConflict[] };

const without = <T extends { id: string }>(list: readonly T[], id: string): T[] => list.filter((x) => x.id !== id);
const assignmentOf = (ruleId: string, userIds: string[], roleIds: string[]): Assignment => ({ id: `as-${ruleId}`, ruleId, userIds, roleIds });

/** The next document and pending set after a change — pure; it does not judge. */
function produce(state: GuardState, change: EngineChange | ExperimentChange): { document: EngineDocument; pending?: PendingChange } {
  const { document, pending } = state;
  const hold = (list: Assignment[], ruleId: string, a?: Assignment): Assignment[] => [...list.filter((x) => x.ruleId !== ruleId), ...(a ? [a] : [])];
  switch (change.kind) {
    case 'SAVE_RULE': {
      const { rule, assignment } = change;
      const a = assignment ? assignmentOf(rule.id, assignment.userIds, assignment.roleIds) : undefined;
      const rest = pending && { ...pending, rules: without(pending.rules, rule.id), assignments: a ? hold(pending.assignments, rule.id) : pending.assignments };
      if (change.scheduled) {
        const p = rest ?? { rules: [], assignments: [] };
        return { document, pending: { ...p, rules: [...p.rules, rule], assignments: a ? [...p.assignments, a] : p.assignments } };
      }
      return { document: { ...document, rules: [...without(document.rules, rule.id), rule], assignments: a ? hold(document.assignments, rule.id, a) : document.assignments }, pending: rest };
    }
    case 'EDIT_RULE': {
      const edit = (r: Rule): Rule => (r.id === change.ruleId ? { ...r, ...change.patch } : r);
      return { document: { ...document, rules: document.rules.map(edit) }, pending: pending && { ...pending, rules: pending.rules.map(edit) } };
    }
    case 'REMOVE_RULE':
      return {
        document: { ...document, rules: without(document.rules, change.ruleId), assignments: document.assignments.filter((a) => a.ruleId !== change.ruleId), plans: document.plans.map((p) => ({ ...p, ruleIds: p.ruleIds.filter((x) => x !== change.ruleId) })) },
        pending: pending && { ...pending, rules: without(pending.rules, change.ruleId), assignments: pending.assignments.filter((a) => a.ruleId !== change.ruleId) },
      };
    case 'ASSIGN':
      return { document: { ...document, assignments: hold(document.assignments, change.ruleId, assignmentOf(change.ruleId, change.userIds, change.roleIds)) }, pending: pending && { ...pending, assignments: hold(pending.assignments, change.ruleId) } };
    case 'SWITCH_RULE':
      return produce(state, { kind: 'EDIT_RULE', ruleId: change.ruleId, patch: { enabled: change.enabled } });
    case 'SWITCH_PLAN':
      return { document: { ...document, plans: document.plans.map((p) => ({ ...p, enabled: p.id === change.planId })) }, pending };
    case 'SET_PLAN':
      return { document: { ...document, plans: [...without(document.plans, change.plan.id), change.plan] }, pending };
    case 'REMOVE_PLAN':
      return { document: { ...document, plans: without(document.plans, change.planId) }, pending };
    case 'RESTORE':
      return { document: change.document, pending: change.pending };
    case 'START_EXPERIMENT': {
      const ids = new Set(change.rules.map((r) => r.rule.id));
      const assignments = change.rules.flatMap((r) => (r.assignment ? [assignmentOf(r.rule.id, r.assignment.userIds, r.assignment.roleIds)] : []));
      return {
        document: {
          ...document,
          rules: [...document.rules.filter((r) => !ids.has(r.id)), ...change.rules.map((r) => r.rule)],
          assignments: [...document.assignments.filter((a) => !ids.has(a.ruleId)), ...assignments],
          experiments: [...(document.experiments ?? []).filter((e) => e.id !== change.experiment.id), change.experiment],
        },
        pending,
      };
    }
    case 'STOP_EXPERIMENT': {
      const found = (document.experiments ?? []).find((e) => e.id === change.experimentId);
      const off = new Set(change.status === 'CANCELLED' && found ? [...found.armRuleIds.a, ...found.armRuleIds.b] : []);
      return {
        document: {
          ...document,
          rules: document.rules.map((r) => (off.has(r.id) ? { ...r, enabled: false } : r)),
          experiments: (document.experiments ?? []).map((e) => (e.id === change.experimentId ? { ...e, status: change.status, endedAt: change.at } : e)),
        },
        pending,
      };
    }
  }
}

const judged = new WeakMap<GuardState, EngineConflict[]>();
const errorsOf = (state: GuardState): EngineConflict[] => {
  const known = judged.get(state);
  if (known) return known;
  const { desk, base, facts, instant, check = findEngineConflicts } = state.context;
  const found = check(state, desk, base, facts, instant);
  judged.set(state, found);
  return found;
};

interface Judgement {
  next: GuardState;
  fresh: EngineConflict[];
  warnings: EngineConflict[];
}

function judge(state: GuardState, change: EngineChange | ExperimentChange): Judgement {
  const touched = 'rule' in change ? [change.rule.id] : 'ruleId' in change ? [change.ruleId] : change.kind === 'START_EXPERIMENT' ? change.rules.map((r) => r.rule.id) : [];
  const next: GuardState = { ...state, ...produce(state, change), touched };
  const after = errorsOf(next);
  const before = new Set(errorsOf(state).filter((c) => c.severity === 'ERROR').map((c) => c.key));
  const errors = after.filter((c) => c.severity === 'ERROR');
  return { next, fresh: change.kind === 'RESTORE' ? errors : errors.filter((c) => !before.has(c.key)), warnings: after.filter((c) => c.severity === 'WARN') };
}

// ───────────────────────── the date a relative rule counts from (RE5a) ─────────────────────────

const isRelative = (r: Rule): boolean => r.when.kind === 'SCHEDULE' && r.when.schedule.kind === 'RELATIVE';
const sameWhen = (a: Rule, b: Rule | undefined): boolean => b !== undefined && JSON.stringify(a.when) === JSON.stringify(b.when);

/** The store's today at the instant the change is judged, or null when the desk names no usable timezone. */
function todayOf(state: GuardState): string | null {
  try {
    return momentOf(state.context.instant, state.context.desk.timezone).date;
  } catch {
    return null;
  }
}

/**
 * A relative schedule («الأسبوع الجاي», «بعد N أيام») counts from the day the rule was saved, so the door stamps that day on it (`savedOn`). A rule that is saved again
 * with the same schedule keeps the day it already had (a rename does not move «الأسبوع الجاي»); a new or changed relative schedule starts counting today.
 */
function anchored(state: GuardState, rule: Rule, was: Rule | undefined): Rule {
  if (!isRelative(rule)) return rule.savedOn === undefined ? rule : { ...rule, savedOn: undefined };
  const kept = was ? (sameWhen(rule, was) ? (was.savedOn ?? rule.savedOn) : undefined) : rule.savedOn;
  const savedOn = kept ?? todayOf(state) ?? undefined;
  return { ...rule, savedOn };
}

const known = (state: GuardState, id: string): Rule | undefined => [...state.document.rules, ...(state.pending?.rules ?? [])].find((r) => r.id === id);

function stamped(state: GuardState, change: EngineChange): EngineChange {
  switch (change.kind) {
    case 'SAVE_RULE':
      return { ...change, rule: anchored(state, change.rule, known(state, change.rule.id)) };
    case 'EDIT_RULE': {
      const was = known(state, change.ruleId);
      if (!was || !change.patch.when) return change;
      return { ...change, patch: { ...change.patch, savedOn: anchored(state, { ...was, ...change.patch }, was).savedOn } };
    }
    case 'RESTORE':
      return { ...change, document: { ...change.document, rules: change.document.rules.map((r) => (isRelative(r) ? anchored(state, r, known(state, r.id)) : r)) } };
    default:
      return change;
  }
}

/** The door refuses a relative rule that has nothing to count from, and says why. */
const unanchored = (rules: readonly Rule[]): Rule | undefined => rules.find((r) => isRelative(r) && r.savedOn === undefined);
const NO_ANCHOR_AR = 'القاعدة النسبية (الأسبوع الجاي / بعد كذا يوم) لازم تتحفظ بتاريخ تنحسب منه، وما قدرنا نحدد تاريخ اليوم — احفظها من جديد';

const planSwitchedBy = (rules: readonly Rule[], planId: string): Rule | undefined => rules.find((r) => r.then.some((a) => a.action === 'SWITCH_PLAN' && String(a.planId) === planId));

/** The Arabic sentence that refuses the removal of a plan, or null when the plan may go (see `REMOVE_PLAN`). A plan that does not exist is nothing to refuse. */
export function planRemovalRefusal(state: GuardState, planId: string): string | null {
  const plan = state.document.plans.find((p) => p.id === planId);
  if (!plan) return null;
  if (plan.enabled) return `الخطة «${plan.nameAr}» هي الشغّالة هلق — بدّلي لخطة تانية أول وبعدين احذفيها`;
  if (plan.ruleIds.length > 0) return `الخطة «${plan.nameAr}» فيها ${plan.ruleIds.length} قاعدة — احذفي القواعد منها أول، لأن القاعدة اللي بلا خطة بتشتغل دايماً وما بنشغّلها بالسر`;
  const by = planSwitchedBy([...state.document.rules, ...(state.pending?.rules ?? [])], planId);
  if (by) return `القاعدة «${by.nameAr}» بتبدّل لخطة «${plan.nameAr}» — عدّلي القاعدة أو احذفيها أول`;
  return null;
}

/**
 * The PROTECTIONS a change touches (P1b): edited, switched, re-assigned, removed, overwritten by a save with the same id, or changed/dropped by a restore. Creating a new protection touches
 * none; neither does anything that leaves every protected rule exactly as it is.
 */
export function protectedTouched(state: GuardState, change: EngineChange): Rule[] {
  const all = [...state.document.rules, ...(state.pending?.rules ?? [])].filter((r) => r.protected);
  if (all.length === 0) return [];
  const byId = (id: string) => all.filter((r) => r.id === id);
  switch (change.kind) {
    case 'EDIT_RULE':
    case 'REMOVE_RULE':
    case 'ASSIGN':
    case 'SWITCH_RULE':
      return byId(change.ruleId);
    case 'SAVE_RULE':
      return byId(change.rule.id);
    case 'RESTORE': {
      const next = new Map(change.document.rules.map((r) => [r.id, JSON.stringify(r)]));
      const same = (a: Assignment[], b: Assignment[], id: string) => JSON.stringify(a.filter((x) => x.ruleId === id)) === JSON.stringify(b.filter((x) => x.ruleId === id));
      return all.filter((r) => next.get(r.id) !== JSON.stringify(r) || !same(state.document.assignments, change.document.assignments, r.id));
    }
    default:
      return [];
  }
}

/** The one conflict a change on a protection is refused with when the owner has not confirmed it. */
function needsConfirm(rules: readonly Rule[]): EngineConflict {
  const names = rules.map((r) => `«${r.nameAr}»`).join('، ');
  const messageAr = `${names} حماية مقفولة — التعديل عليها بدّه تأكيد منك`;
  const ids = rules.map((r) => r.id).sort();
  return { code: 'INVALID_DOCUMENT', severity: 'ERROR', section: 'rules', scope: { kind: 'GENERAL' }, scopeAr: 'عامة', messageAr, ruleIds: ids, agentIds: [], key: `PROTECTED_NEEDS_CONFIRM|${ids.join(',')}|`, confirm: { ruleIds: ids } };
}

/** The only door to a new state. */
export function applyChange(state: GuardState, asked: EngineChange): ApplyResult {
  const change = stamped(state, asked);
  if (!change.confirmProtected) {
    const touched = protectedTouched(state, change);
    if (touched.length > 0) return { ok: false, conflicts: [needsConfirm(touched)] };
  }
  if (change.kind === 'SAVE_RULE') {
    const checked = validateRule(change.rule);
    if (!checked.ok) return { ok: false, conflicts: [invalid(checked.errorAr)] };
    if (unanchored([change.rule])) return { ok: false, conflicts: [invalid(NO_ANCHOR_AR)] };
  }
  const edited = change.kind === 'EDIT_RULE' && change.patch.when ? known(state, change.ruleId) : undefined;
  if (edited && unanchored([{ ...edited, ...(change as Extract<EngineChange, { kind: 'EDIT_RULE' }>).patch }])) return { ok: false, conflicts: [invalid(NO_ANCHOR_AR)] };
  if (change.kind === 'RESTORE' && unanchored(change.document.rules)) return { ok: false, conflicts: [invalid(NO_ANCHOR_AR)] };
  if (change.kind === 'REMOVE_PLAN') {
    const refused = planRemovalRefusal(state, change.planId);
    if (refused) return { ok: false, conflicts: [invalid(refused)] };
  }
  const { next, fresh, warnings } = judge(state, change);
  return fresh.length > 0 ? { ok: false, conflicts: fresh } : { ok: true, state: { ...next, touched: undefined }, warnings };
}

/** The same judgement for an experiment's start or stop: refused for the ERRORs it introduces, nothing applied then. */
export function applyExperimentChange(state: GuardState, change: ExperimentChange): ApplyResult {
  if (change.kind === 'START_EXPERIMENT') {
    for (const { rule } of change.rules) {
      const checked = validateRule(rule);
      if (!checked.ok) return { ok: false, conflicts: [invalid(checked.errorAr)] };
    }
  }
  const { next, fresh, warnings } = judge(state, change);
  return fresh.length > 0 ? { ok: false, conflicts: fresh } : { ok: true, state: { ...next, touched: undefined }, warnings };
}

function invalid(errorAr: string): EngineConflict {
  return { code: 'INVALID_DOCUMENT', severity: 'ERROR', section: 'rules', scope: { kind: 'GENERAL' }, scopeAr: 'عامة', messageAr: `ما انحفظ: ${errorAr}`, ruleIds: [], agentIds: [], key: `INVALID_DOCUMENT||` };
}

const reasonOf = (r: ApplyResult): string | null => (r.ok ? null : (r.conflicts[0]?.messageAr ?? null));

// ───────────────────────── a drop or an edit, before it is made ─────────────────────────

export type DropOrEdit =
  | { kind: 'MOVE_WINDOW'; ruleId: string; window: Window }
  | { kind: 'MOVE_DAYS'; ruleId: string; weekdays: number[] }
  | { kind: 'REASSIGN'; ruleId: string; userIds: string[]; roleIds: string[] }
  | { kind: 'REORDER_PLAN'; planId: string; ruleIds: string[] }
  | { kind: 'SET_QUOTA'; ruleId: string; limit: number };

function withWindow(s: Schedule, w: Window): Schedule {
  switch (s.kind) {
    case 'ONCE':
      return { ...s, at: w.from };
    case 'RELATIVE':
    case 'RECURRING':
    case 'RANGE':
      return { ...s, window: w };
  }
}

/** Turns a drop or an edit into the change it means; null when it names nothing that exists. */
export function changeOf(state: GuardState, drop: DropOrEdit): EngineChange | null {
  const rule = 'ruleId' in drop ? [...state.document.rules, ...(state.pending?.rules ?? [])].find((r) => r.id === drop.ruleId) : undefined;
  switch (drop.kind) {
    case 'MOVE_WINDOW':
      return rule?.when.kind === 'SCHEDULE' ? { kind: 'EDIT_RULE', ruleId: rule.id, patch: { when: { kind: 'SCHEDULE', schedule: withWindow(rule.when.schedule, drop.window) } } } : null;
    case 'MOVE_DAYS':
      return rule?.when.kind === 'SCHEDULE' && (rule.when.schedule.kind === 'RECURRING' || rule.when.schedule.kind === 'RANGE')
        ? { kind: 'EDIT_RULE', ruleId: rule.id, patch: { when: { kind: 'SCHEDULE', schedule: { ...rule.when.schedule, weekdays: drop.weekdays } } } }
        : null;
    case 'REASSIGN':
      return rule ? { kind: 'ASSIGN', ruleId: rule.id, userIds: drop.userIds, roleIds: drop.roleIds } : null;
    case 'REORDER_PLAN': {
      const plan = state.document.plans.find((p) => p.id === drop.planId);
      return plan ? { kind: 'SET_PLAN', plan: { ...plan, ruleIds: drop.ruleIds } } : null;
    }
    case 'SET_QUOTA':
      return rule ? { kind: 'EDIT_RULE', ruleId: rule.id, patch: { limits: { ...rule.limits, perDay: drop.limit } } } : null;
  }
}

/** Why this drop would not be allowed — the reason to show next to the snapped-back card or the red target — or null when it is fine. */
export function wouldConflict(state: GuardState, drop: DropOrEdit): string | null {
  const change = changeOf(state, drop);
  if (!change) return null;
  const { fresh } = judge(state, change);
  return fresh[0]?.messageAr ?? null;
}

// ───────────────────────── a choice, before it is picked ─────────────────────────

export interface RuleDraft {
  rule: Rule;
  assignment?: { userIds: string[]; roleIds: string[] };
  scheduled?: boolean;
}
export type ChoiceField = 'blend' | 'enabled' | 'locked' | 'oneOff' | 'pullBuckets' | `limits.${'perRun' | 'perHour' | 'perDay' | 'perAgent' | 'handAtOnce'}`;

function setField(rule: Rule, field: ChoiceField, value: unknown): Rule {
  switch (field) {
    case 'blend':
    case 'enabled':
    case 'locked':
    case 'oneOff':
      return { ...rule, [field]: value } as Rule;
    case 'pullBuckets':
      return { ...rule, then: rule.then.map((a) => (a.action === 'PULL' ? { ...a, buckets: value as BucketKey[] } : a)) };
    default:
      return { ...rule, limits: { ...rule.limits, [field.slice(7)]: value } };
  }
}

/** The reason an option of the picker is greyed (its tooltip), or null when picking it is fine. Never disagrees with `applyChange`: it asks the same judge. */
export function choiceBlocked(state: GuardState, pending: RuleDraft, field: ChoiceField, value: unknown): string | null {
  const rule = setField(pending.rule, field, value);
  const checked = validateRule(rule);
  if (!checked.ok) return checked.errorAr;
  return reasonOf(applyChange(state, { kind: 'SAVE_RULE', rule, assignment: pending.assignment, scheduled: pending.scheduled }));
}
