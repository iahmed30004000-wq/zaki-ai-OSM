import type { EngineChange, GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import { presentOf } from '../../pro/history';
import { runOp, type LibraryOp } from '../model';
import type { EngineEditor } from '../state';

/**
 * THE LIBRARY'S ONE WAY TO CHANGE THE DRAFT (RE3d). The pure model judges the whole result (`runOp`: the engine's own sentence on a refusal, copied as it is); the editor's `apply` then puts
 * that result in the draft's history — so every drop, move, × and switch is conflict-free and undoable like any other edit. A change that changes nothing (dropping where she already is) adds no history step.
 */
export type Done = { ok: true } | { ok: false; sentence: string };

/** A fresh id for a rule the library makes (a copy, a template): letters, digits and dashes, within the engine's id pattern. */
export const freshRuleId = (): string => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const listsOf = (state: GuardState, ruleId: string): { userIds: string[]; roleIds: string[] } | null => {
  const a = state.document.assignments.find((x) => x.ruleId === ruleId);
  return a && a.userIds.length + a.roleIds.length > 0 ? { userIds: [...a.userIds], roleIds: [...a.roleIds] } : null;
};

/** The engine change that makes `next` out of the draft: the narrow one where there is one, the whole document where a move spans two rules. */
function changeOf(op: LibraryOp, next: GuardState): EngineChange {
  const restore: EngineChange = { kind: 'RESTORE', document: next.document, pending: next.pending };
  switch (op.kind) {
    case 'DROP':
    case 'REMOVE': {
      const lists = listsOf(next, op.ruleId);
      return lists ? { kind: 'ASSIGN', ruleId: op.ruleId, ...lists } : restore;
    }
    case 'SWITCH':
      return { kind: 'SWITCH_RULE', ruleId: op.ruleId, enabled: op.enabled };
    case 'RENAME':
      // In place: a renamed card keeps its place in the library.
      return { kind: 'EDIT_RULE', ruleId: op.ruleId, patch: { nameAr: op.nameAr.trim() } };
    case 'DUPLICATE':
    case 'SAVE': {
      const id = op.kind === 'DUPLICATE' ? op.newId : op.rule.id;
      const rule = next.document.rules.find((r) => r.id === id);
      return rule ? { kind: 'SAVE_RULE', rule, ...(op.kind === 'SAVE' && op.assignment && { assignment: op.assignment }) } : restore;
    }
    default:
      return restore;
  }
}

export function commit(editor: EngineEditor, op: LibraryOp): Done {
  if (!editor.history) return { ok: false, sentence: 'القواعد لسا ما انحمّلت' };
  const state = presentOf(editor.history);
  const out = runOp(state, op);
  if (!out.ok) return { ok: false, sentence: out.sentence };
  if (out.state.document === state.document && out.state.pending === state.pending) return { ok: true };
  return editor.apply(changeOf(op, out.state));
}
