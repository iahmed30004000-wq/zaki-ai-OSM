import { applyChange, wouldConflict, type EngineChange, type GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import { ENGINE_LIMITS, type Assignment, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { documentMoves } from '@/lib/confirmation-center/rules-engine/move-chains';
import { describeRule, type Names } from './describe';
import { oneOffBadgeAr } from './one-off';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE LIBRARY AND THE ASSIGNMENTS OF «بسيط» (RE3b; pure, nothing reads it yet).
 *
 * The library is the saved rules: save, rename, duplicate, switch off — and NEVER delete (a feature is switched off, not removed). A rule holds no person; the people are
 * chips dropped ON a rule, dragged between rules, removed with ×. A girl who leaves takes nothing with her: the rule stays, with fewer people (or none).
 *
 * Every operation goes through the engine's `applyChange` — the answer is `{ok:true, state}` or `{ok:false, sentence}`, and the sentence is the engine's own conflict sentence,
 * copied as it is (it names both sides and says how to fix it). `previewDrop` (the red target, the snap-back) asks the engine the same question with `wouldConflict`, so
 * it can never disagree with the drop. There is no second copy of conflict logic here.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The success line under a drop. */
export const NO_CONFLICT_AR = 'ما في تعارض';

export type Who = { userId: string; roleId?: undefined } | { roleId: string; userId?: undefined };
export type Drag = { kind: 'DROP'; who: Who } | { kind: 'MOVE'; who: Who; fromRuleId: string };

export type LibraryOp =
  | { kind: 'DROP'; who: Who; ruleId: string }
  | { kind: 'MOVE'; who: Who; fromRuleId: string; toRuleId: string }
  | { kind: 'REMOVE'; who: Who; ruleId: string }
  | { kind: 'LEFT'; userId: string }
  | { kind: 'SAVE'; rule: Rule; assignment?: { userIds: string[]; roleIds: string[] } }
  | { kind: 'RENAME'; ruleId: string; nameAr: string }
  | { kind: 'DUPLICATE'; ruleId: string; newId: string }
  | { kind: 'SWITCH'; ruleId: string; enabled: boolean };

export type Outcome = { ok: true; state: GuardState; line: string; warnings: string[] } | { ok: false; sentence: string };

const refusal = (sentence: string): Outcome => ({ ok: false, sentence });
const success = (state: GuardState, warnings: string[] = []): Outcome => ({ ok: true, state, line: NO_CONFLICT_AR, warnings });

/** An assignment with nobody in it is the same as none, and the document format refuses it: it is dropped (a no-op for everything the engine accepts). */
const tidy = (state: GuardState): GuardState => {
  const keep = (list: Assignment[]) => (list.some((a) => a.userIds.length + a.roleIds.length === 0) ? list.filter((a) => a.userIds.length + a.roleIds.length > 0) : list);
  const document = keep(state.document.assignments) === state.document.assignments ? state.document : { ...state.document, assignments: keep(state.document.assignments) };
  const pending = state.pending && keep(state.pending.assignments) !== state.pending.assignments ? { ...state.pending, assignments: keep(state.pending.assignments) } : state.pending;
  return document === state.document && pending === state.pending ? state : { ...state, document, pending };
};

function run(state: GuardState, change: EngineChange): Outcome {
  const res = applyChange(state, change);
  return res.ok ? success(tidy(res.state), res.warnings.map((w) => w.messageAr)) : refusal(res.conflicts[0]?.messageAr ?? 'ما انحفظ التغيير');
}

const ruleOf = (state: GuardState, id: string): Rule | undefined => state.document.rules.find((r) => r.id === id);
const assignmentOf = (doc: EngineDocument, ruleId: string): { userIds: string[]; roleIds: string[] } => {
  const a = doc.assignments.find((x) => x.ruleId === ruleId);
  return { userIds: [...(a?.userIds ?? [])], roleIds: [...(a?.roleIds ?? [])] };
};
const has = (who: Whoish, lists: { userIds: string[]; roleIds: string[] }): boolean => (who.userId !== undefined ? lists.userIds.includes(who.userId) : lists.roleIds.includes(who.roleId as string));
type Whoish = { userId?: string; roleId?: string };
const withWho = (who: Who, lists: { userIds: string[]; roleIds: string[] }): { userIds: string[]; roleIds: string[] } =>
  has(who, lists) ? lists : who.userId !== undefined ? { ...lists, userIds: [...lists.userIds, who.userId] } : { ...lists, roleIds: [...lists.roleIds, who.roleId as string] };
const withoutWho = (who: Who, lists: { userIds: string[]; roleIds: string[] }): { userIds: string[]; roleIds: string[] } => ({
  userIds: who.userId !== undefined ? lists.userIds.filter((u) => u !== who.userId) : lists.userIds,
  roleIds: who.roleId !== undefined ? lists.roleIds.filter((r) => r !== who.roleId) : lists.roleIds,
});
const MISSING = 'القاعدة هاي مش موجودة بالمكتبة';

/** Replace the assignments of some rules at once (a move, a leaver) and ask the engine whether the WHOLE result is fine. */
function reassign(state: GuardState, next: Map<string, { userIds: string[]; roleIds: string[] }>): Outcome {
  const others = state.document.assignments.filter((a) => !next.has(a.ruleId));
  const mine = [...next].map(([ruleId, l]): Assignment => ({ id: `as-${ruleId}`, ruleId, userIds: l.userIds, roleIds: l.roleIds }));
  return run(state, { kind: 'RESTORE', document: { ...state.document, assignments: [...others, ...mine].filter((a) => a.userIds.length + a.roleIds.length > 0) }, pending: state.pending });
}

/** A chip dropped ON a rule. Dropping where she already is changes nothing. */
export function dropEmployee(state: GuardState, who: Who, ruleId: string): Outcome {
  if (!ruleOf(state, ruleId)) return refusal(MISSING);
  const now = assignmentOf(state.document, ruleId);
  return has(who, now) ? success(state) : run(state, { kind: 'ASSIGN', ruleId, ...withWho(who, now) });
}

/** The × on a chip. */
export function removeAssignment(state: GuardState, who: Who, ruleId: string): Outcome {
  if (!ruleOf(state, ruleId)) return refusal(MISSING);
  const now = assignmentOf(state.document, ruleId);
  if (!has(who, now)) return success(state);
  const left = withoutWho(who, now);
  // The engine refuses an assignment with nobody in it, so the last one leaving removes the assignment itself (the rule stays).
  return left.userIds.length + left.roleIds.length > 0 ? run(state, { kind: 'ASSIGN', ruleId, ...left }) : reassign(state, new Map([[ruleId, left]]));
}

/** A chip dragged from one rule to another: one step, judged as the whole result — taking her off the first and putting her on the second are not two questions. */
export function moveAssignment(state: GuardState, who: Who, fromRuleId: string, toRuleId: string): Outcome {
  if (!ruleOf(state, fromRuleId) || !ruleOf(state, toRuleId)) return refusal(MISSING);
  if (fromRuleId === toRuleId) return success(state);
  const from = assignmentOf(state.document, fromRuleId);
  if (!has(who, from)) return dropEmployee(state, who, toRuleId);
  return reassign(state, new Map([[fromRuleId, withoutWho(who, from)], [toRuleId, withWho(who, assignmentOf(state.document, toRuleId))]]));
}

/** She left: she comes off every rule, and every rule stays. */
export function employeeLeft(state: GuardState, userId: string): Outcome {
  const next = new Map(state.document.assignments.filter((a) => a.userIds.includes(userId)).map((a) => [a.ruleId, { userIds: a.userIds.filter((u) => u !== userId), roleIds: [...a.roleIds] }]));
  return next.size === 0 ? success(state) : reassign(state, next);
}

/** The red target / the snap-back, before the drop is made: the engine's reason, or «ما في تعارض». */
export function previewDrop(state: GuardState, drag: Drag, targetRuleId: string): { ok: boolean; sentence: string } {
  if (drag.kind === 'DROP') {
    if (!ruleOf(state, targetRuleId)) return { ok: false, sentence: MISSING };
    const now = assignmentOf(state.document, targetRuleId);
    const reason = has(drag.who, now) ? null : wouldConflict(state, { kind: 'REASSIGN', ruleId: targetRuleId, ...withWho(drag.who, now) });
    return reason ? { ok: false, sentence: reason } : { ok: true, sentence: NO_CONFLICT_AR };
  }
  const out = moveAssignment(state, drag.who, drag.fromRuleId, targetRuleId);
  return out.ok ? { ok: true, sentence: NO_CONFLICT_AR } : { ok: false, sentence: out.sentence };
}

// ───────────────────────── the library itself ─────────────────────────

/** The rule as a fresh one: no start, no end, no reason. */
function withoutLife(rule: Rule): Rule {
  const fresh = { ...rule };
  for (const life of ['startedAt', 'endedAt', 'endReason'] as const) delete fresh[life];
  return fresh;
}

const copyName = (nameAr: string): string => `${nameAr.slice(0, ENGINE_LIMITS.nameMax - ' (نسخة)'.length)} (نسخة)`;

export function runOp(state: GuardState, op: LibraryOp): Outcome {
  switch (op.kind) {
    case 'DROP':
      return dropEmployee(state, op.who, op.ruleId);
    case 'MOVE':
      return moveAssignment(state, op.who, op.fromRuleId, op.toRuleId);
    case 'REMOVE':
      return removeAssignment(state, op.who, op.ruleId);
    case 'LEFT':
      return employeeLeft(state, op.userId);
    case 'SAVE':
      return run(state, { kind: 'SAVE_RULE', rule: op.rule, assignment: op.assignment });
    case 'RENAME': {
      const rule = ruleOf(state, op.ruleId);
      return rule ? run(state, { kind: 'SAVE_RULE', rule: { ...rule, nameAr: op.nameAr.trim() } }) : refusal(MISSING);
    }
    case 'DUPLICATE': {
      const rule = ruleOf(state, op.ruleId);
      // A copy is a fresh rule: a one-off that ended starts again (its life — start, end, reason — is not copied).
      return rule ? run(state, { kind: 'SAVE_RULE', rule: { ...withoutLife(rule), id: op.newId, nameAr: copyName(rule.nameAr) } }) : refusal(MISSING);
    }
    case 'SWITCH':
      return ruleOf(state, op.ruleId) ? run(state, { kind: 'SWITCH_RULE', ruleId: op.ruleId, enabled: op.enabled }) : refusal(MISSING);
  }
}

export interface LibraryCard {
  ruleId: string;
  nameAr: string;
  enabled: boolean;
  sentenceAr: string;
  /** «عابرة · ينتهي …» / «انتهت» for a one-off, null otherwise. */
  oneOff: { text: string; ended: boolean } | null;
  userIds: string[];
  roleIds: string[];
}

/** The cards of the library: every saved rule, with its sentence and its people (names come from the caller). */
export function libraryCards(state: GuardState, names?: { user: (id: string) => string; role: (id: string) => string }, clock: { today: string; nowMs: number } = { today: '', nowMs: 0 }): LibraryCard[] {
  const { today, nowMs } = clock;
  const moves = documentMoves(state.document.rules);
  return state.document.rules.map((rule) => {
    const who = assignmentOf(state.document, rule.id);
    const given: Names = { ...(names && { users: who.userIds.map(names.user), roles: who.roleIds.map(names.role) }), moves };
    return { ruleId: rule.id, nameAr: rule.nameAr, enabled: rule.enabled, sentenceAr: describeRule(rule, given), oneOff: oneOffBadgeAr(rule, today, nowMs), ...who };
  });
}
