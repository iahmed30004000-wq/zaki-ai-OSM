'use client';

import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { Canvas } from './canvas/Canvas';
import type { EditApi } from './canvas/edit';
import { PhoneList } from './canvas/PhoneList';
import { createWeekCache, weekLayoutOf, type CanvasWorld, type WeekLayout, type ZoomLevel } from './canvas/world';
import { INITIAL_VIEW, reduceView, type ViewAction, type ViewState } from './model';
import { ToolRail } from './rail/ToolRail';
import { RAIL_TOOLS, drawnTools, toolOfKey, type RailToolId } from './rail/tools';
import { ZoomField } from './zoom';

/** Under this width the canvas becomes stacked cards. */
export const PHONE_QUERY = '(max-width: 639px)';

function useIsPhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const q = window.matchMedia(PHONE_QUERY);
    const read = () => setPhone(q.matches);
    read();
    q.addEventListener?.('change', read);
    return () => q.removeEventListener?.('change', read);
  }, []);
  return phone;
}

/** What the stage is taken to measure before it has been (and where a browser cannot measure): the width the canvas itself falls back to. */
const FALLBACK_STAGE = 960;

/** The measured width of an element (a ResizeObserver; the last non-zero one is kept). */
function useWidthOf(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(FALLBACK_STAGE);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setWidth(w);
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** What a region's function is handed: the week the canvas draws (memoised: the same object until the draft, the world or the level changes). */
export interface ProSlotContext {
  week: WeekLayout;
  level: ZoomLevel;
  /** The canvas stage's measured width in pixels (a fallback until measured): the minimap draws the very box the canvas fills. */
  stage: number;
  /** The canvas's own plot, measured (null until it is): the view the minimap's rectangle stands for. */
  plot: { width: number; height: number } | null;
}
export type ProSlot = React.ReactNode | ((context: ProSlotContext) => React.ReactNode);

export interface ProEditorProps {
  /** The draft (`useEngineEditor().draft`) and the desk/clock the canvas lays it out on. */
  draft: EngineDocument;
  world: CanvasWorld;
  /** The checker's conflicts: the blocks they name light up red (ERROR) or amber (WARN). */
  conflicts?: readonly EngineConflict[];
  canEdit: boolean;
  /** The editor's two doors (`useEngineEditor().applyMany` / `.preview`). Without them — or without `canEdit` — the canvas draws no grip, no editing tool, no menu and no task bar. */
  edit?: EditApi;
  /** `seat id → name`: pass it ONLY when the viewer holds `users.view`. Absent, every seat is «الموظفة رقم N». */
  names?: Readonly<Record<string, string>>;
  /** The view state. Absent, the editor keeps its own (`pro/model`'s `reduceView`); present, the parent owns it so the panels of RE4d read the SAME selection. */
  view?: ViewState;
  dispatch?: (action: ViewAction) => void;
  /** The typed regions the other pieces mount into. `null` = not drawn: an empty region leaves no trace. A region may be a function of what the editor lays out (RE4f): the week it draws and the zoom level, so the dock, the minimap and the heatmap read the SAME layout the canvas draws. */
  panels?: ProSlot;
  minimap?: ProSlot;
  /** The menus of the bar (the workspaces menu): drawn on the zoom control's row, so the editor spends one row on them, not two. */
  toolbar?: React.ReactNode;
  saveBar?: React.ReactNode;
}

/**
 * THE PRO EDITOR (RE4c) — the container: tool rail · canvas · the typed regions that RE4d's docked panels, RE4e's minimap and zoom field, and the save bar mount into. Unreachable until the shell's
 * `proEditorWired` flips (RE4f). On a phone the canvas becomes stacked cards (a seat per card, her rules as rows) and the rail is not drawn — its tools are pointer tools. The selection and the
 * viewport live in `pro/model`'s view state and nowhere else; the tool in hand is the only thing this component keeps.
 */
export function ProEditor({ draft, world, conflicts = [], canEdit, edit, names, view: controlled, dispatch: controlledDispatch, panels = null, minimap = null, toolbar = null, saveBar = null }: ProEditorProps) {
  const [own, ownDispatch] = useReducer(reduceView, INITIAL_VIEW);
  const view = controlled ?? own;
  const dispatch = controlledDispatch ?? ownDispatch;
  const [picked, setTool] = useState<RailToolId>('select');
  const editing = canEdit && !!edit;
  // A tool that edits is not in hand for a viewer who may not edit, whatever was picked before.
  const tool: RailToolId = !editing && drawnTools(RAIL_TOOLS, false).every((t) => t.id !== picked) ? 'select' : picked;
  const [level, setLevel] = useState<ZoomLevel>('WEEK');
  const phone = useIsPhone();
  const [cache] = useState(createWeekCache);
  const week = useMemo(() => weekLayoutOf(draft, world, level, cache), [draft, world, level, cache]);
  const rules = useMemo(() => new Map(draft.rules.map((r) => [r.id, r])), [draft.rules]);
  const stageRef = useRef<HTMLDivElement>(null);
  const stage = useWidthOf(stageRef);
  const [plot, setPlot] = useState<{ width: number; height: number } | null>(null);
  const slot = useMemo<ProSlotContext>(() => ({ week, level, stage, plot }), [week, level, stage, plot]);
  const panelsNode = typeof panels === 'function' ? panels(slot) : panels;
  const minimapNode = typeof minimap === 'function' ? minimap(slot) : minimap;

  const chooseLevel = (next: ZoomLevel) => {
    setLevel(next);
    dispatch({ type: 'RESET_VIEWPORT' });
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (phone || e.altKey || e.ctrlKey || e.metaKey || typing(e.target)) return;
    const t = toolOfKey(e.key, RAIL_TOOLS, editing);
    if (t) {
      e.preventDefault();
      setTool(t.id);
    }
  };

  return (
    <section className="zre-pro" aria-label="المحرر المحترف" data-pro-editor data-phone={phone ? '' : undefined} data-read-only={canEdit ? undefined : ''} onKeyDown={onKeyDown}>
      {!phone && (
        <div className="zre-pro-bar">
          {toolbar}
          <ZoomField zoom={view.viewport.zoom} level={level} onLevel={chooseLevel} dispatch={dispatch} anchor={{ x: stage / 2, y: 0 }} />
        </div>
      )}
      <div className="zre-pro-main">
        {!phone && <ToolRail active={tool} onChange={setTool} canEdit={editing} />}
        <div ref={stageRef} className="zre-pro-stage">
          {phone ? (
            <PhoneList document={draft} seats={world.seats} view={view} dispatch={dispatch} conflicts={conflicts} names={names} edit={editing ? edit : undefined} />
          ) : (
            <Canvas week={week} rules={rules} view={view} dispatch={dispatch} tool={tool} conflicts={conflicts} canEdit={canEdit} names={names} draft={draft} edit={edit} onPlot={setPlot} />
          )}
          {minimapNode && <div className="zre-pro-minimap" data-slot="proMinimap">{minimapNode}</div>}
        </div>
        {panelsNode && (
          <aside className="zre-pro-panels" data-slot="proPanels" aria-label="اللوحات">
            {panelsNode}
          </aside>
        )}
      </div>
      {saveBar && <div className="zre-pro-save" data-slot="proSaveBar">{saveBar}</div>}
    </section>
  );
}
