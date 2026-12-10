'use client';

import React, { useCallback, useState } from 'react';
import { RiCloseLine } from '@remixicon/react';
import { IconButton } from '@/components/ui/IconButton';
import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import type { OneOffEdit } from '@/lib/confirmation-center/rules-engine/oneoff';
import type { OptionsAnswer } from '../../data/types';
import { pressOneOff, type EngineEditor } from '../../simple/state';
import { messageOf } from '../../simple/state/door';
import type { DayTable } from '../../simple/views/day-table';
import { presentOf } from '../history';
import type { PanelId, PanelLayout, SelectionItem, ViewAction } from '../model';
import type { WorkspaceStorage } from '../workspaces/model';
import { ConflictsPanel } from './ConflictsPanel';
import { HistoryPanel } from './HistoryPanel';
import { LayersPanel } from './LayersPanel';
import { PanelDock, type DockPanel } from './PanelDock';
import { PropertiesPanel } from './PropertiesPanel';
import type { People } from './model';
import { usePanelLayout, useNarrow } from './usePanelLayout';

/** Typing in a field keeps the browser's own undo: the dock's keys answer only outside a text field. */
const inTextField = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export interface ProPanelsDockProps {
  /** The ONE editor state (`useEngineEditor()`): every panel reads it and changes the draft only through its `apply`. */
  editor: EngineEditor;
  /** The pro `Editor`'s selection (`editor.view.selection`), and the way a panel changes it (replace the selection with one item). */
  selection: readonly SelectionItem[];
  onSelect: (item: SelectionItem) => void;
  /** Who the people are, as far as the viewer may know. Absent = nobody is named. */
  people?: People;
  /** Today's table (the resolver's answers per seat) — what the seat view reads her shift and quotas left from — and the minute of «now». */
  day?: DayTable | null;
  nowMinute?: number | null;
  /** The order sources, for the templates that rank them. */
  sources?: readonly string[];
  /** The editor's lists (the filter row's live values) and the store's own today (`YYYY-MM-DD`, the world's `startDate`): «بكرا» is tomorrow in the store's timezone. */
  options?: OptionsAnswer | null;
  today?: string;
  /** The minimap and the heatmap (RE4e) are drawn in the dock's own chrome when they are given, and absent otherwise. */
  extras?: Partial<Record<Extract<PanelId, 'MINIMAP' | 'HEATMAP' | 'LIBRARY'>, React.ReactNode>>;
  /** An owner that keeps the panels in its own pro `Editor` view hands them in (and saves them); otherwise the dock keeps them in the workspaces storage. */
  layout?: { panels: PanelLayout[]; dispatch: (action: ViewAction) => void };
  /** The storage of the workspaces; the browser's when absent, `null` for none. */
  storage?: WorkspaceStorage | null;
}

/**
 * THE DOCKED PANELS OF THE PRO EDITOR (RE4d) — «الخصائص · الطبقات · التعارضات · السجل», docked, folded to an icon rail, reordered and resized. Not mounted anywhere yet (the integration puts it in the pro
 * slot while `proEditorWired` is false). Every edit goes through `editor.apply`; a refusal is the engine's one sentence, said at the head of the dock until the next edit that goes through.
 * Ctrl+Z / Ctrl+Shift+Z answer while the focus is inside the dock (and are not passed on, so a page that also listens does not undo twice).
 */
export function ProPanelsDock({ editor, selection, onSelect, people, day, nowMinute, sources, options, today, extras, layout, storage }: ProPanelsDockProps) {
  const own = usePanelLayout(storage, !layout);
  const { panels, dispatch } = layout ?? own;
  const narrow = useNarrow();
  const [refusal, setRefusal] = useState<string | null>(null);
  const { canEdit, draft, history } = editor;

  const act = useCallback(
    (change: EngineChange) => {
      const out = editor.apply(change);
      setRefusal(out.ok ? null : out.sentence);
    },
    [editor],
  );
  const jump = useCallback(
    (index: number) => {
      const out = editor.jumpTo(index);
      setRefusal(out.ok ? null : out.sentence);
    },
    [editor],
  );
  // The one-off's buttons act on what is stored (the door's verbs), then the state is read again; a refusal is the door's sentence, shown under the buttons.
  const pressOne = useCallback(
    async (edit: OneOffEdit): Promise<string | null> => {
      try {
        await pressOneOff(edit, editor.snapshot?.storeId);
        editor.reload();
        return null;
      } catch (error) {
        return messageOf(error, 'ما انعملت — جرّبي مرة ثانية.');
      }
    },
    [editor],
  );
  const select = useCallback((item: SelectionItem) => onSelect(item), [onSelect]);

  if (!draft || !history) return null;
  const selectedRules = new Set(
    selection.flatMap((i) => (i.kind === 'RULE' ? [i.id] : i.kind === 'ASSIGNMENT' ? draft.assignments.filter((a) => a.id === i.id).map((a) => a.ruleId) : [])),
  );
  const state = presentOf(history);
  const items: DockPanel[] = [
    { id: 'INSPECTOR', body: <PropertiesPanel doc={draft} state={state} pending={state.pending} selection={selection} canEdit={canEdit} act={act} onSelect={select} people={people} day={day} nowMinute={nowMinute} sources={sources} options={options} oneOff={{ dirty: editor.dirty, press: pressOne, today }} /> },
    { id: 'LAYERS', body: <LayersPanel doc={draft} selectedRuleIds={selectedRules} canEdit={canEdit} act={act} onSelect={(id) => select({ kind: 'RULE', id })} /> },
    { id: 'CONFLICTS', badge: editor.conflicts.length > 0 ? String(editor.conflicts.length) : undefined, body: <ConflictsPanel conflicts={editor.conflicts} checking={editor.checking} checkFailed={editor.checkFailed} onSelect={select} /> },
    { id: 'HISTORY', body: <HistoryPanel history={history} canEdit={canEdit} onJump={jump} /> },
    ...(['MINIMAP', 'HEATMAP', 'LIBRARY'] as const).flatMap((id): DockPanel[] => (extras?.[id] ? [{ id, body: extras[id] }] : [])),
  ];

  return (
    <div
      className="zre-dock-wrap"
      data-pro-dock
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || inTextField(e.target) || !canEdit) return;
        const k = e.key.toLowerCase();
        const redo = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
        if (!redo && !(k === 'z' && !e.shiftKey)) return;
        e.preventDefault();
        e.stopPropagation();
        const out = redo ? editor.redo() : editor.undo();
        setRefusal(out.ok ? null : out.sentence);
      }}
    >
      {refusal && (
        <div className="zre-dock-refusal" role="alert" data-dock-refusal>
          <p className="zre-dock-refusal-text">{refusal}</p>
          <IconButton variant="quiet" size="sm" label="أغلقي الرسالة" onClick={() => setRefusal(null)}>
            <RiCloseLine aria-hidden />
          </IconButton>
        </div>
      )}
      <PanelDock layout={panels} items={items} dispatch={dispatch} narrow={narrow} />
    </div>
  );
}
