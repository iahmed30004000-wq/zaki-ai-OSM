import type { ViewAction } from '../model';
import type { Block, WeekLayout } from './world';

/**
 * THE CANVAS'S KEYBOARD (RE4c; pure). Arrows move the focus between blocks (the canvas runs left-to-right in time, so → is later and ← is earlier; ↑ and ↓ change the lane); Esc clears the
 * selection; + and − zoom. `Home`/`End` jump to the first and last block of the lane. Every result is a block to focus or a `pro/model` action.
 */

export type NavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';
export const NAV_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
export const isNavKey = (k: string): k is NavKey => NAV_KEYS.includes(k);

/** The blocks in reading order: by lane, then time, then the engine's precedence (strongest first). */
export const readingOrder = (blocks: readonly Block[]): Block[] => [...blocks].sort((a, b) => a.lane - b.lane || a.x - b.x || b.z - a.z || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0));

export function neighbour(week: WeekLayout, from: Block | null, key: NavKey): Block | null {
  const order = readingOrder(week.blocks);
  if (order.length === 0) return null;
  if (!from) return key === 'ArrowLeft' || key === 'End' ? order[order.length - 1] : order[0];
  const here = order.findIndex((b) => b.key === from.key);
  const row = (lane: number) => order.filter((b) => b.lane === lane);
  switch (key) {
    case 'ArrowRight':
      return order[here + 1]?.lane === from.lane ? order[here + 1] : from;
    case 'ArrowLeft':
      return here > 0 && order[here - 1].lane === from.lane ? order[here - 1] : from;
    case 'Home':
      return row(from.lane)[0] ?? from;
    case 'End':
      return row(from.lane).slice(-1)[0] ?? from;
    case 'ArrowUp':
    case 'ArrowDown': {
      const step = key === 'ArrowUp' ? -1 : 1;
      for (let lane = from.lane + step; lane >= 0 && lane < week.lanes.length; lane += step) {
        const r = row(lane);
        if (r.length > 0) return r.reduce((best, b) => (Math.abs(b.x - from.x) < Math.abs(best.x - from.x) ? b : best));
      }
      return from;
    }
  }
}

export type KeyResult = { kind: 'FOCUS'; to: Block } | { kind: 'ACTION'; action: ViewAction } | { kind: 'ZOOM'; factor: number } | { kind: 'NONE' };

export function keyResult(week: WeekLayout, focused: Block | null, key: string): KeyResult {
  if (isNavKey(key)) {
    const to = neighbour(week, focused, key);
    return to ? { kind: 'FOCUS', to } : { kind: 'NONE' };
  }
  if (key === 'Escape') return { kind: 'ACTION', action: { type: 'CLEAR_SELECTION' } };
  if (key === '+' || key === '=') return { kind: 'ZOOM', factor: 1.5 };
  if (key === '-' || key === '_') return { kind: 'ZOOM', factor: 1 / 1.5 };
  return { kind: 'NONE' };
}

/**
 * THE EDITING SHORTCUTS (RE4c2): Alt+← / Alt+→ move the block by one step in time (Shift: the fine step), Alt+↑ / Alt+↓ hand it to the lane above or below, Delete takes the seat off the rule, Ctrl/⌘+D duplicates it.
 * They are keys, not buttons — nothing is drawn for them.
 */
export type EditIntent = { kind: 'TIME'; dir: 1 | -1; fine: boolean } | { kind: 'LANE'; dir: 1 | -1 } | { kind: 'UNASSIGN' } | { kind: 'DUPLICATE' };
export function editIntent(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): EditIntent | null {
  const mod = e.ctrlKey || e.metaKey;
  if (e.altKey && !mod) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return { kind: 'TIME', dir: e.key === 'ArrowRight' ? 1 : -1, fine: e.shiftKey };
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return { kind: 'LANE', dir: e.key === 'ArrowDown' ? 1 : -1 };
  }
  if (!e.altKey && !mod && (e.key === 'Delete' || e.key === 'Backspace')) return { kind: 'UNASSIGN' };
  if (mod && !e.altKey && e.key.toLowerCase() === 'd') return { kind: 'DUPLICATE' };
  return null;
}
