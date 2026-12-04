'use client';

import React, { useRef, useState } from 'react';
import { RiAlertLine, RiEqualizerLine, RiBookmarkLine, RiFireLine, RiHistoryLine, RiMapLine, RiStackLine, RiSubtractLine, type RemixiconComponentType } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { ReorderList, type ReorderItem } from '../../simple/order/ReorderList';
import { PANEL_SIZE, type PanelId, type PanelLayout, type ViewAction } from '../model';
import { PANEL_LABEL_AR, movePanelAmongDrawn } from './model';

const ICON: Record<PanelId, RemixiconComponentType> = { INSPECTOR: RiEqualizerLine, LAYERS: RiStackLine, CONFLICTS: RiAlertLine, HISTORY: RiHistoryLine, MINIMAP: RiMapLine, HEATMAP: RiFireLine, LIBRARY: RiBookmarkLine };
const KEY_STEP = 16;
const KEY_STEP_BIG = 64;

export interface DockPanel {
  id: PanelId;
  /** A short text on the panel's rail icon and header (a count) — only when it says something. */
  badge?: string;
  body: React.ReactNode;
}

/** The panel's height grip: a pointer drag or ↑/↓ (Shift = a bigger step). The model clamps the size to its own limits. */
function SizeGrip({ panel, dispatch }: { panel: PanelLayout; dispatch: (a: ViewAction) => void }) {
  const start = useRef<{ y: number; size: number } | null>(null);
  const resize = (size: number) => dispatch({ type: 'RESIZE_PANEL', panel: panel.id, size });
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={`حجم لوحة ${PANEL_LABEL_AR[panel.id]}`}
      aria-valuemin={PANEL_SIZE.min}
      aria-valuemax={PANEL_SIZE.max}
      aria-valuenow={panel.size}
      tabIndex={0}
      className="zre-panel-grip"
      data-panel-size-grip
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        start.current = { y: e.clientY, size: panel.size };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current) resize(start.current.size + (e.clientY - start.current.y));
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? KEY_STEP_BIG : KEY_STEP;
        if (e.key === 'ArrowDown') resize(panel.size + step);
        else if (e.key === 'ArrowUp') resize(panel.size - step);
        else return;
        e.preventDefault();
      }}
    />
  );
}

/**
 * THE DOCK'S CHROME (RE4d): an icon rail (one icon per panel: press to open or fold it), and under it the open panels stacked in the model's order. A panel folds to its icon, is dragged by its
 * grip to a new place (the editor's own drag list, so the keyboard and the touch work the same) and is resized from its bottom edge (160–640, the model's limits). It holds no layout of its own:
 * everything is the model's `ViewAction`s. On a phone the rail is tabs and ONE panel opens as a sheet under them — no drag and no resize there, and what is shown is not saved.
 */
export function PanelDock({ layout, items, dispatch, narrow }: { layout: readonly PanelLayout[]; items: readonly DockPanel[]; dispatch: (a: ViewAction) => void; narrow: boolean }) {
  const [sheet, setSheet] = useState<PanelId | null>(null);
  const given = new Map(items.map((i) => [i.id, i]));
  const ordered = layout.filter((p) => given.has(p.id));
  if (ordered.length === 0) return null;

  if (narrow) {
    const shown = sheet ? given.get(sheet) : undefined;
    return (
      <aside className="zre-dock zre-dock-narrow" aria-label="اللوحات" data-dock data-dock-narrow>
        <div role="tablist" aria-label="اللوحات" className="zre-dock-tabs">
          {ordered.map((p) => {
            const Icon = ICON[p.id];
            const on = sheet === p.id;
            return (
              <Button variant="quiet" size="sm" key={p.id} role="tab" id={`zre-tab-${p.id}`} aria-selected={on} aria-controls="zre-sheet" className="zre-dock-tab" data-panel-tab={p.id} onClick={() => setSheet(on ? null : p.id)}>
                <Icon aria-hidden className="zre-dock-icon" />
                <span>{PANEL_LABEL_AR[p.id]}</span>
                {given.get(p.id)?.badge && <span className="zre-dock-badge">{given.get(p.id)?.badge}</span>}
              </Button>
            );
          })}
        </div>
        {shown && (
          <div id="zre-sheet" role="tabpanel" aria-labelledby={`zre-tab-${shown.id}`} className="zre-dock-sheet" data-panel={shown.id}>
            {shown.body}
          </div>
        )}
      </aside>
    );
  }

  const drawn = ordered.filter((p) => p.open);
  const rows: ReorderItem[] = drawn.map((p) => {
    const item = given.get(p.id) as DockPanel;
    return {
      id: p.id,
      label: `لوحة ${PANEL_LABEL_AR[p.id]}`,
      mark: { 'data-panel': p.id },
      children: (
        <section className="zre-panel" style={{ blockSize: p.size }} aria-label={PANEL_LABEL_AR[p.id]}>
          <header className="zre-panel-head">
            <h3 className="zre-panel-title">{PANEL_LABEL_AR[p.id]}</h3>
            {item.badge && <span className="zre-dock-badge">{item.badge}</span>}
            <IconButton variant="quiet" size="sm" label={`اطوي لوحة ${PANEL_LABEL_AR[p.id]}`} onClick={() => dispatch({ type: 'SET_PANEL_OPEN', panel: p.id, open: false })}>
              <RiSubtractLine aria-hidden />
            </IconButton>
          </header>
          <div className="zre-panel-body">{item.body}</div>
          <SizeGrip panel={p} dispatch={dispatch} />
        </section>
      ),
    };
  });

  return (
    <aside className="zre-dock" aria-label="اللوحات" data-dock>
      <div role="toolbar" aria-label="اللوحات" aria-orientation="vertical" className="zre-dock-rail">
        {ordered.map((p) => {
          const Icon = ICON[p.id];
          return (
            <IconButton
              key={p.id}
              variant={p.open ? 'secondary' : 'quiet'}
              size="md"
              label={`${p.open ? 'اطوي' : 'افتح'} لوحة ${PANEL_LABEL_AR[p.id]}`}
              aria-pressed={p.open}
              data-panel-toggle={p.id}
              onClick={() => dispatch({ type: 'TOGGLE_PANEL', panel: p.id })}
            >
              <Icon aria-hidden />
            </IconButton>
          );
        })}
      </div>
      {rows.length > 0 && (
        <div className="zre-dock-stack">
          <ReorderList
            items={rows}
            canEdit
            onMove={(from, to) => {
              const moved = movePanelAmongDrawn(layout, drawn.map((p) => p.id), from, to);
              if (moved) dispatch({ type: 'MOVE_PANEL', panel: moved.panel, toIndex: moved.toIndex });
            }}
          />
        </div>
      )}
    </aside>
  );
}
