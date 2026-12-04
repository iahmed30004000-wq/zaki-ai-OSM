'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RiAlertLine } from '@remixicon/react';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { DAY_MINUTES, LANE_HEIGHT, rectToScreen, visibleWorld, zoomAt, type Rect, type Viewport as GeoViewport } from '../geometry';
import type { ViewAction, ViewState } from '../model';
import type { RailToolId } from '../rail/tools';
import { keyResult, readingOrder } from './keyboard';
import { Pressable } from './Pressable';
import { IDLE, blockAt, clickActions, pinchFactor, reduceGesture, wheelViewport, type Gesture, type PointerEv } from './pointer';
import { BUCKET_AR, CANVAS_LABEL_AR, EMPTY_AR, NO_SEATS_AR, OFF_AR, OFF_RULES_AR, ONE_OFF_AR, blockLabel, clockText, dayText, seatLabel, selectionText, weekdayOfDate } from './text';
import { geoOf, modelOf } from './viewport-bridge';
import { bucketOf, cullWeek, marksOf, worstOf, type Block, type WeekLayout } from './world';

/** The plot's margins: the lane names on one side, the hour ruler on top. */
export const GUTTER = 96;
export const RULER = 40;
const MIN_PLOT_HEIGHT = 160;
const MAX_PLOT_HEIGHT = 520;
const FALLBACK_WIDTH = 960;

export interface CanvasProps {
  week: WeekLayout;
  rules: ReadonlyMap<string, Rule>;
  view: ViewState;
  dispatch: (action: ViewAction) => void;
  tool: RailToolId;
  conflicts: readonly EngineConflict[];
  canEdit: boolean;
  /** `seat id → name`, passed ONLY when the viewer holds `users.view`; otherwise the lane says «الموظفة رقم N». */
  names?: Readonly<Record<string, string>>;
}

/** The weekly timeline's drawn size: the measured width, and a height that fits the lanes (within limits). */
const plotHeightOf = (week: WeekLayout): number => Math.min(MAX_PLOT_HEIGHT, Math.max(MIN_PLOT_HEIGHT, week.world.h + 8));

function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(FALLBACK_WIDTH);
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

/** Hour ticks that fit: every hour when an hour is wide enough to label, else every 3 or 6. */
const tickStep = (pxPerMinute: number): number => (pxPerMinute * 60 >= 44 ? 60 : pxPerMinute * 180 >= 44 ? 180 : 360);

export function Canvas({ week, rules, view, dispatch, tool, conflicts, canEdit, names }: CanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const width = useWidth(rootRef);
  const plot = useMemo(() => ({ width: Math.max(120, width - GUTTER), height: plotHeightOf(week) }), [width, week]);
  const geo = useMemo(() => geoOf(view.viewport, week.world, plot), [view.viewport, week.world, plot]);
  const marks = useMemo(() => marksOf(conflicts, week), [conflicts, week]);
  const visible = useMemo(() => cullWeek(week, visibleWorld(geo)).sort((a, b) => a.z - b.z || a.lane - b.lane || a.x - b.x), [week, geo]);
  const selectedRules = useMemo(() => new Set(view.selection.flatMap((i) => (i.kind === 'RULE' ? [i.id] : []))), [view.selection]);

  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [focusOn, setFocusOn] = useState(false);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const gesture = useRef<Gesture>(IDLE);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const latest = useRef({ week, geo, plot, tool, selection: view.selection, canEdit });
  useLayoutEffect(() => {
    latest.current = { week, geo, plot, tool, selection: view.selection, canEdit };
  });
  const blockEls = useRef(new Map<string, HTMLDivElement>());

  const commit = useCallback(
    (vp: GeoViewport) => dispatch({ type: 'SET_VIEWPORT', viewport: modelOf(vp, latest.current.week.world, latest.current.plot) }),
    [dispatch],
  );

  const local = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const r = plotRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };

  const run = (type: PointerEv['type'], e: React.PointerEvent) => {
    const cur = latest.current;
    const res = reduceGesture(cur.tool, gesture.current, { type, p: local(e), shift: e.shiftKey, alt: e.altKey }, { week: cur.week, geo: cur.geo, selection: cur.selection, canEdit: cur.canEdit });
    gesture.current = res.gesture;
    for (const a of res.actions) dispatch(a);
    if (res.viewport) commit(res.viewport);
    setMarquee(res.marquee ?? null);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size > 1) {
      gesture.current = IDLE;
      setMarquee(null);
      return;
    }
    plotRef.current?.setPointerCapture?.(e.pointerId);
    run('down', e);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const here = local(e);
    if (pointers.current.has(e.pointerId)) {
      const before = [...pointers.current.values()];
      pointers.current.set(e.pointerId, here);
      if (pointers.current.size === 2 && before.length === 2) {
        const now = [...pointers.current.values()];
        const f = pinchFactor(Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y));
        const mid = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
        commit(zoomAt(latest.current.geo, f, 1, mid, latest.current.week.world));
        return;
      }
    }
    if (gesture.current.kind !== 'IDLE') return run('move', e);
    const hit = blockAt(latest.current.week, latest.current.geo, here);
    setHoverKey((k) => (k === (hit?.key ?? null) ? k : (hit?.key ?? null)));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const wasPinch = pointers.current.size > 1;
    pointers.current.delete(e.pointerId);
    if (wasPinch) return;
    run('up', e);
  };

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cur = latest.current;
      commit(wheelViewport(cur.geo, cur.week, { dx: e.deltaX, dy: e.deltaY, zoom: e.ctrlKey || e.metaKey, at: { x: e.clientX - r.left, y: e.clientY - r.top } }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [commit]);

  const reveal = (b: Block) => {
    const vis = visibleWorld(geo);
    const x = b.x < vis.x || b.x + b.w > vis.x + vis.w ? Math.max(0, b.x - vis.w * 0.1) : vis.x;
    const y = b.y < vis.y || b.y + b.h > vis.y + vis.h ? Math.max(0, b.y - LANE_HEIGHT) : vis.y;
    if (x !== vis.x || y !== vis.y) commit({ ...geo, x, y });
  };

  const focused = useMemo(() => week.blocks.find((b) => b.key === focusKey) ?? null, [week, focusKey]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const under = (e.target as HTMLElement).closest?.('[data-block]')?.getAttribute('data-block');
    const res = keyResult(week, (under ? week.blocks.find((b) => b.key === under) : null) ?? focused, e.key);
    if (res.kind === 'NONE') return;
    e.preventDefault();
    if (res.kind === 'ACTION') dispatch(res.action);
    else if (res.kind === 'ZOOM') commit(zoomAt(geo, res.factor, 1, { x: plot.width / 2, y: plot.height / 2 }, week.world));
    else {
      setFocusKey(res.to.key);
      dispatch({ type: 'SELECT', item: { kind: 'RULE', id: res.to.ruleId }, mode: 'REPLACE' });
      reveal(res.to);
      blockEls.current.get(res.to.key)?.focus();
    }
  };

  const tabStop = focusKey && visible.some((b) => b.key === focusKey) ? focusKey : (readingOrder(visible)[0]?.key ?? null);
  const hovered = visible.find((b) => b.key === (focusOn ? focusKey : hoverKey)) ?? null;
  const tipRule = hovered ? rules.get(hovered.ruleId) : undefined;
  const tipAt = hovered ? rectToScreen(geo, hovered) : null;

  const hours = tickStep(geo.zoomX);
  const shownDays = week.days.filter((d) => d.offset + DAY_MINUTES > geo.x && d.offset < geo.x + plot.width / geo.zoomX);
  const toX = (minute: number) => (minute - geo.x) * geo.zoomX;
  const offRules = [...rules.values()].filter((r) => !r.enabled || week.unplaced.includes(r.id));
  const chosen = [...selectedRules].flatMap((id) => rules.get(id) ?? []);

  if (week.lanes.length === 0) return <p className="zre-cv-empty" role="status" data-canvas-empty>{NO_SEATS_AR}</p>;

  return (
    <div ref={rootRef} className="zre-cv" dir="ltr" role="group" aria-label={CANVAS_LABEL_AR} data-canvas data-tool={tool} data-read-only={canEdit ? undefined : ''} onKeyDown={onKeyDown}>
      <div className="zre-cv-ruler" style={{ height: RULER, paddingInlineStart: GUTTER }} aria-hidden>
        <div className="zre-cv-ruler-in">
          {shownDays.map((d) => (
            <div key={d.date} className="zre-cv-day" style={{ left: toX(d.offset), width: DAY_MINUTES * geo.zoomX }} data-day={d.date}>
              <span className="zre-cv-day-name">{dayText(d.date, weekdayOfDate(d.date))}</span>
              {Array.from({ length: DAY_MINUTES / hours }, (_, i) => i * hours)
                .filter((m) => m > 0)
                .map((m) => (
                  <span key={m} className="zre-cv-tick" style={{ left: m * geo.zoomX }}>
                    {clockText(m)}
                  </span>
                ))}
            </div>
          ))}
        </div>
      </div>
      <div className="zre-cv-body" style={{ height: plot.height }}>
        <div className="zre-cv-lanes" style={{ width: GUTTER }} aria-hidden>
          {week.lanes.map((l) => {
            const top = (l.y - geo.y) * geo.zoomY;
            if (top + l.h * geo.zoomY < 0 || top > plot.height) return null;
            const mark = worstOf(marks.lanes.get(l.seatId));
            return (
              <div key={l.seatId} className="zre-cv-lane-name" style={{ top, height: l.h * geo.zoomY }} data-lane={l.seatId} data-mark={mark ?? undefined} data-disabled={l.disabled ? '' : undefined}>
                {mark && <RiAlertLine className="h-4 w-4 shrink-0" aria-hidden />}
                <span>{seatLabel(l.seatId, l.seatNo, names)}</span>
              </div>
            );
          })}
        </div>
        <div
          ref={plotRef}
          className="zre-cv-plot"
          style={{ width: plot.width, height: plot.height, marginInlineStart: GUTTER }}
          data-plot
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setHoverKey(null)}
        >
          {week.lanes.map((l) => {
            const top = (l.y - geo.y) * geo.zoomY;
            if (top + l.h * geo.zoomY < 0 || top > plot.height) return null;
            return (
              <div key={l.seatId} className="zre-cv-lane" style={{ top, height: l.h * geo.zoomY }} data-lane-row={l.seatId}>
                {shownDays.flatMap((d) => (d.layout.lanes[l.index]?.working ?? []).map(([f, t]) => <i key={`${d.index}-${f}`} className="zre-cv-work" style={{ left: toX(d.offset + f), width: (t - f) * geo.zoomX }} />))}
              </div>
            );
          })}
          {shownDays.map((d) => (
            <i key={d.date} className="zre-cv-rule" style={{ left: toX(d.offset) }} aria-hidden />
          ))}
          {visible.map((b) => {
            const rule = rules.get(b.ruleId);
            if (!rule) return null;
            const r = rectToScreen(geo, b);
            const cs = marks.blocks.get(b.key);
            const mark = worstOf(cs);
            const seat = week.lanes[b.lane];
            const d = week.days[b.day];
            const label = blockLabel(rule, seatLabel(seat.seatId, seat.seatNo, names), b.from, b.to, cs ?? [], dayText(d.date, weekdayOfDate(d.date)));
            return (
              <Pressable
                key={b.key}
                ref={(el) => {
                  if (el) blockEls.current.set(b.key, el);
                  else blockEls.current.delete(b.key);
                }}
                className="zre-cv-block"
                style={{ left: r.x, top: r.y, width: Math.max(2, r.w), height: Math.max(6, r.h), zIndex: b.z + 1 }}
                tabIndex={b.key === tabStop ? 0 : -1}
                aria-label={label}
                pressed={selectedRules.has(b.ruleId)}
                data-block={b.key}
                data-rule={b.ruleId}
                data-lane={seat.seatId}
                data-z={b.z}
                data-bucket={bucketOf(rule)}
                data-selected={selectedRules.has(b.ruleId) ? '' : undefined}
                data-mark={mark ?? undefined}
                data-gap={marks.gaps.has(b.ruleId) ? '' : undefined}
                data-one-off={rule.oneOff ? '' : undefined}
                data-off={rule.enabled ? undefined : ''}
                data-rejected={b.rejected ? '' : undefined}
                onFocus={() => {
                  setFocusKey(b.key);
                  setFocusOn(true);
                }}
                onBlur={() => setFocusOn(false)}
                onPress={(additive) => clickActions({ ruleId: rule.id }, additive).forEach(dispatch)}
              >
                {r.w >= 56 && <span className="zre-cv-block-name">{rule.nameAr}</span>}
                {rule.oneOff && r.w >= 56 && <span className="zre-cv-badge">{ONE_OFF_AR}</span>}
              </Pressable>
            );
          })}
          {marquee && <div className="zre-cv-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} data-marquee aria-hidden />}
        </div>
      </div>
      {hovered && tipRule && tipAt && (
        <div className="zre-cv-tip" role="tooltip" style={{ left: GUTTER + Math.max(0, Math.min(tipAt.x, plot.width - 240)), top: RULER + tipAt.y + tipAt.h + 4 }} data-tip>
          <b>{tipRule.nameAr}</b>
          <span>{BUCKET_AR[bucketOf(tipRule)]}</span>
          {(marks.blocks.get(hovered.key) ?? []).map((c) => (
            <p key={c.key} data-tip-conflict={c.code}>
              {c.messageAr}
            </p>
          ))}
        </div>
      )}
      {visible.length === 0 && (
        <p className="zre-cv-empty" role="status" data-canvas-empty>
          {EMPTY_AR}
        </p>
      )}
      {offRules.length > 0 && (
        <ul className="zre-cv-off" aria-label={OFF_RULES_AR} data-off-rules>
          {offRules.map((r) => (
            <li key={r.id}>
              <Pressable className="zre-cv-chip" pressed={selectedRules.has(r.id)} data-rule={r.id} data-off={r.enabled ? undefined : ''} onPress={(additive) => clickActions({ ruleId: r.id }, additive).forEach(dispatch)}>
                {r.nameAr}
                {!r.enabled && <span> · {OFF_AR}</span>}
              </Pressable>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status" aria-live="polite" data-selection-live>
        {selectionText(chosen)}
      </p>
    </div>
  );
}

