import { moveSeat } from '@/components/confirmation/rules/seats-edit';
import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';

/**
 * THE PURE MOVES BEHIND THE THREE ORDERINGS (RE3e). Nothing here draws and nothing here judges whether an order may be saved — that is the server's check, said on the row.
 * A drag by pointer and a drag by keyboard (the library's sensors) both end in `indexesAfterDrag`; the shortcut ends in `altStep`; both then call the same `onMove`.
 */

/** What the drag library hands over when a drag ends. */
export interface DragEnd {
  active: { id: string | number };
  over: { id: string | number } | null;
}

/** Where a finished drag moved a row, among the rows of ONE list; null when nothing moved (a drop on nothing, on itself, or a row this list does not hold). */
export function indexesAfterDrag(ids: readonly string[], e: DragEnd): { from: number; to: number } | null {
  if (!e.over || e.over.id === e.active.id) return null;
  const from = ids.indexOf(String(e.active.id));
  const to = ids.indexOf(String(e.over.id));
  return from < 0 || to < 0 || from === to ? null : { from, to };
}

/** `Alt`+`↑`/`↓` and nothing else (no second modifier): the place the row would go to, or null at the edge / for any other key. */
export function altStep(e: { key: string; altKey: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }, index: number, total: number): number | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return null;
  const to = index + (e.key === 'ArrowUp' ? -1 : 1);
  return to < 0 || to >= total ? null : to;
}

/**
 * A seat dropped at a place of the cycle: the old «قدّم/أخّر» (`moveSeat`, one step) pressed as many times as it takes, so a drop and the buttons it replaces cannot disagree.
 * `from`/`to` are places among the seats in turn order (0-based); turns come out renumbered 1…n in the order shown.
 */
export function moveSeatTo(seats: readonly TurnSeat[], from: number, to: number): TurnSeat[] {
  const list = [...seats].sort((a, b) => a.turn - b.turn);
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...seats];
  const by = to > from ? 1 : -1;
  let out: readonly TurnSeat[] = list;
  for (let at = from; at !== to; at += by) out = moveSeat(out, out[at].turn, by);
  return [...out];
}
