import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineChange, GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { createHistory, edit, jumpTo, markSaved, presentOf as historyPresent, redo, undo, type History, type TravelOutcome } from '../history/history';
import { INITIAL_VIEW, reduceView, sanitizePanels, sanitizeViewport, type ViewAction, type ViewState } from './view-state';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PRO EDITOR (RE4a): the history of the draft and the view in ONE reducer, so a screen holds one state and dispatches actions (pure TypeScript, nothing reads it yet).
 *
 * An edit goes to the history and through the engine's guard; a view action never touches the history. After every action the selection and the focus are cleaned
 * of what is no longer in the draft (a rule removed, an undo that goes back before it existed) — the screen can never point at nothing. A refusal is kept as plain
 * data (`refusal`: the engine's own conflicts) until the next action that goes through; the warnings of the last accepted edit likewise.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface Editor {
  history: History;
  view: ViewState;
  refusal: EngineConflict[] | null;
  warnings: EngineConflict[];
}

export type EditorAction =
  | ViewAction
  /** `at`: the clock in milliseconds, given by the caller. `coalesce`: a merge key of your own, or `false` for never. */
  | { type: 'EDIT'; change: EngineChange; at: number; coalesce?: string | false }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'JUMP'; index: number }
  | { type: 'MARK_SAVED' };

export function createEditor(baseline: GuardState, options: { depth?: number; view?: Partial<ViewState> } = {}): Editor {
  const v = options.view ?? {};
  const view: ViewState = { ...INITIAL_VIEW, ...v, viewport: sanitizeViewport(v.viewport ?? INITIAL_VIEW.viewport), panels: sanitizePanels(v.panels ?? INITIAL_VIEW.panels) };
  return pruned({ history: createHistory(baseline, { depth: options.depth }), view, refusal: null, warnings: [] });
}

export const presentOf = (e: Editor): GuardState => historyPresent(e.history);
export const draftOf = (e: Editor): EngineDocument => presentOf(e).document;
export const selectedRuleIds = (e: Editor): string[] => e.view.selection.flatMap((i) => (i.kind === 'RULE' ? [i.id] : []));

/** The selection and the focus, kept to what the present draft (saved or scheduled) still has. */
function pruned(e: Editor): Editor {
  const { document, pending } = presentOf(e);
  const rules = new Set([...document.rules, ...(pending?.rules ?? [])].map((r) => r.id));
  const assignments = new Set([...document.assignments, ...(pending?.assignments ?? [])].map((a) => a.id));
  const selection = e.view.selection.filter((i) => (i.kind === 'RULE' ? rules.has(i.id) : i.kind === 'ASSIGNMENT' ? assignments.has(i.id) : true));
  const focus = e.view.focus.kind === 'RULE' && !rules.has(e.view.focus.ruleId) ? ({ kind: 'NONE' } as const) : e.view.focus;
  return selection.length === e.view.selection.length && focus === e.view.focus ? e : { ...e, view: { ...e.view, selection, focus } };
}

const travelled = (e: Editor, r: TravelOutcome): Editor => (r.ok ? pruned({ ...e, history: r.history, refusal: null, warnings: [] }) : { ...e, refusal: r.conflicts.length > 0 ? r.conflicts : null });

export function reduceEditor(e: Editor, action: EditorAction): Editor {
  switch (action.type) {
    case 'EDIT': {
      const r = edit(e.history, action.change, { at: action.at, coalesce: action.coalesce });
      return r.ok ? pruned({ ...e, history: r.history, refusal: null, warnings: r.warnings }) : { ...e, refusal: r.conflicts };
    }
    case 'UNDO':
      return travelled(e, undo(e.history));
    case 'REDO':
      return travelled(e, redo(e.history));
    case 'JUMP':
      return travelled(e, jumpTo(e.history, action.index));
    case 'MARK_SAVED':
      return { ...e, history: markSaved(e.history) };
    default:
      return pruned({ ...e, view: reduceView(e.view, action) });
  }
}
