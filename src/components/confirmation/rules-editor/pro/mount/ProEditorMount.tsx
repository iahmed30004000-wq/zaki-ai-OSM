'use client';

import React, { useCallback, useMemo, useReducer, useState } from 'react';
import { RiLoader4Line } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { optionsOf, useEditorOptions } from '../../data';
import type { OptionsAnswer } from '../../data/types';
import { RuleLibrary } from '../../simple/library';
import type { EngineEditor } from '../../simple/state';
import type { DayTable } from '../../simple/views/day-table';
import { useDayTable } from '../../simple/views/hooks';
import { GUTTER, plotHeightOf } from '../canvas/Canvas';
import type { ProSlotContext } from '../ProEditor';
import type { EditApi } from '../canvas/edit';
import type { WeekLayout } from '../canvas/world';
import type { Layout } from '../geometry';
import { geoOf, modelOf } from '../canvas/viewport-bridge';
import type { Viewport as GeoViewport } from '../geometry';
import { DropBridgeProvider } from '../drop';
import { CoverageHeatmap } from '../heatmap';
import { INITIAL_VIEW, reduceView, type ViewAction, type ViewState } from '../model';
import { Minimap } from '../minimap';
import { ProPanelsDock, type People } from '../panels';
import { ProEditor } from '../ProEditor';
import { WorkspaceMenu, captureLayout, useWorkspaceBook } from '../workspaces';
import { activeWorkspace } from '../workspaces/model';
import { useProWorld } from './hooks';
import type { WorldAnswer } from './types';
import { canvasWorldOf, namesOf, peopleOf } from './world';

const MINI_HEIGHT = 64;
const HEAT_SLICE = 60;

/** Where the browser keeps the workspaces; a browser that refuses (a private window, blocked data) gets a store that forgets — the layout is then simply not remembered. */
function browserStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // fall through
  }
  const data = new Map<string, string>();
  return { getItem: (k: string): string | null => data.get(k) ?? null, setItem: (k: string, v: string): void => void data.set(k, v) };
}

const layoutOfWeek = (week: WeekLayout): Layout => ({ date: week.days[0]?.date ?? '', world: week.world, lanes: week.lanes, rects: week.blocks, maxZ: week.maxZ, unplaced: week.unplaced });

interface DockProps {
  editor: EngineEditor;
  week: WeekLayout;
  selection: ViewState['selection'];
  panels: ViewState['panels'];
  dispatch: (action: ViewAction) => void;
  people: People;
  day: DayTable | null;
  nowMinute: number;
  slice: number;
  onSlice: (minutes: number) => void;
  seesNames: boolean;
  seatNames: readonly (string | null)[];
  options: OptionsAnswer | null;
  today: string;
}

/** The dock with the heatmap and the library in it. MEMOISED by its inputs: a pan or a zoom changes the viewport only — none of these — so the panels are not drawn again for a frame of the canvas. */
const Dock = React.memo(function Dock({ editor, week, selection, panels, dispatch, people, day, nowMinute, slice, onSlice, seesNames, seatNames, options, today }: DockProps) {
  const layout = useMemo(() => ({ panels: [...panels], dispatch }), [panels, dispatch]);
  return (
    <ProPanelsDock
      editor={editor}
      selection={selection}
      onSelect={(item) => dispatch({ type: 'SELECT', item, mode: 'REPLACE' })}
      people={people}
      day={day}
      nowMinute={nowMinute}
      options={options}
      today={today}
      layout={layout}
      storage={null}
      extras={{
        HEATMAP: <CoverageHeatmap grid={week.days[0].grid} bucketMinutes={slice} onBucketMinutes={onSlice} canSeeNames={seesNames} seatNames={seatNames} />,
        LIBRARY: <RuleLibrary editor={editor} />,
      }}
    />
  );
});

/**
 * THE PRO EDITOR AS THE PAGE MOUNTS IT (RE4f) — `ProEditor` fed by the REAL state. ONE `useEngineEditor()` (the page's own, handed in) gives the draft, `applyMany` / `preview`, undo / redo, the conflicts and the
 * save; the world (seats, base, queue) comes from the world door; today's table from the day-table door. The view state (selection, viewport, panels) is owned HERE and nowhere else, so the dock, the minimap, the
 * zoom field and the canvas read ONE selection and ONE viewport. Names only with `users.view`. A viewer who may not edit gets the same screen with no edit affordance anywhere.
 */
export function ProEditorMount({ editor }: { editor: EngineEditor }) {
  const world = useProWorld();
  if (world.state === 'failed') return <LoadFailed message={world.failure.messageAr} onRetry={world.reload} />;
  if (world.state === 'loading' || !editor.draft) return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" />;
  return <ProEditorReady editor={editor} draft={editor.draft} answer={world.data} />;
}

function ProEditorReady({ editor, draft, answer }: { editor: EngineEditor; draft: NonNullable<EngineEditor['draft']>; answer: WorldAnswer }) {
  const storage = useMemo(() => browserStorage(), []);
  const { book, setBook, persisted } = useWorkspaceBook(storage, answer.viewerId);
  const [view, dispatch] = useReducer(reduceView, book, (b) => ({ ...INITIAL_VIEW, panels: activeWorkspace(b).layout.panels.map((p) => ({ ...p })) }));
  const [slice, setSlice] = useState(HEAT_SLICE);

  const day = useDayTable();
  const options = useEditorOptions();
  const roles = useMemo(() => (options.state === 'ready' ? (optionsOf(options.data, 'agent.role')?.options ?? []) : []), [options]);
  const dayTable = day.state === 'ready' ? day.data : null;
  const world = useMemo(() => canvasWorldOf(answer), [answer]);
  const names = namesOf(answer);
  const people = useMemo(() => peopleOf(answer, dayTable, roles), [answer, dayTable, roles]);
  const canEdit = editor.canEdit;
  const edit = useMemo<EditApi>(() => ({ apply: editor.applyMany, preview: editor.preview }), [editor.applyMany, editor.preview]);
  const applyAll = useCallback((actions: ViewAction[]) => actions.forEach(dispatch), []);

  const seatNames = useMemo(() => world.seats.map((s) => names?.[s.id] ?? null), [world, names]);
  const panels = ({ week }: { week: WeekLayout }) => (
    <Dock editor={editor} week={week} selection={view.selection} panels={view.panels} dispatch={dispatch} people={people} day={dayTable} nowMinute={dayTable?.nowMinute ?? answer.nowMinute} slice={slice} onSlice={setSlice} seesNames={answer.seesNames} seatNames={seatNames} options={options.state === 'ready' ? options.data : null} today={answer.startDate} />
  );

  const minimap = ({ week, stage, plot: measured }: ProSlotContext) => {
    if (stage <= 0) return null;
    const plot = measured ?? { width: Math.max(120, stage - GUTTER), height: plotHeightOf(week) };
    const geo = geoOf(view.viewport, week.world, plot);
    return (
      <Minimap
        layout={layoutOfWeek(week)}
        viewport={geo}
        width={Math.max(160, Math.round(stage) - 24)}
        height={MINI_HEIGHT}
        onViewportChange={(vp: GeoViewport) => dispatch({ type: 'SET_VIEWPORT', viewport: modelOf(vp, week.world, plot) })}
      />
    );
  };

  return (
    <DropBridgeProvider>
      <div className="zre-pro-mount" data-pro-mount>
        <ProEditor
          draft={draft}
          world={world}
          conflicts={editor.conflicts}
          canEdit={canEdit}
          edit={canEdit ? edit : undefined}
          names={names}
          view={view}
          dispatch={dispatch}
          panels={panels}
          minimap={minimap}
          toolbar={<WorkspaceMenu book={book} current={captureLayout(view)} onBookChange={setBook} onApply={applyAll} persisted={persisted} />}
        />
      </div>
    </DropBridgeProvider>
  );
}
