import type { OrderingStack, StackPiece } from './model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ONE COMPARATOR OF AN ORDERING STACK (RE1b; INERT: nothing pulls through it yet — the pull adapter of Phase 2 will).
 *
 * The top piece that is ON decides; the next one breaks its ties; a piece that is OFF is skipped and keeps its settings; «بلا» (`none`) has no effect. When every
 * piece is off, or none, or all of them tie, the order is today's: `createdAt` ascending, then `id` — a TOTAL order, so the same orders always come out the same way.
 *
 * Pure: no clock, no database. The facts hold no customer field — only what the pieces order by.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** What an ordering piece may look at in one order. No name, phone or address exists here. */
export interface SortFacts {
  id: string;
  createdAtMs: number;
  /** Minute of the (local) day the order was created, 0–1439 — for the night-orders window. */
  createdMinute: number;
  ageMinutes: number;
  source: string | null;
  attempts: number;
  /** Minutes until the promised time; negative = it passed; null = nothing was promised. */
  promisedInMinutes: number | null;
  /** The order's total in the ORDER'S OWN currency — never converted. */
  value: number;
  /** The one fresh definition (`fresh-order.ts`) on this order — what the «الطازج أول» piece orders by. Absent = false. */
  fresh?: boolean;
  /** «لا رد قبل موعده» only: the instant the order's next attempt comes. The nearest due breaks the ties the pieces leave, before the age — absent everywhere else, so no other order changes. */
  dueAtMs?: number;
}

/** What is true about THIS pull rather than about one order. */
export interface SortContext {
  /** `true` when it is the turn of the late retries (see `lateRetryTurn`). */
  lateRetryTurn?: boolean;
}

/**
 * «حصة الإعادات المتأخرة»: of every 100 pulls, `percent` go first to the late retries. Pull number `pulled` (0-based) is a retry's turn exactly when the running
 * share crosses a whole number — so 20% is every fifth pull, evenly, and the same `pulled` always answers the same.
 */
export function lateRetryTurn(percent: number, pulled: number): boolean {
  return Math.floor(((pulled + 1) * percent) / 100) > Math.floor((pulled * percent) / 100);
}

const num = (x: number, y: number): number => (x < y ? -1 : x > y ? 1 : 0);
/** `true` first. */
const first = (x: boolean, y: boolean): number => (x === y ? 0 : x ? -1 : 1);

function inWindow(minute: number, from: string, to: string): boolean {
  const f = Number(from.slice(0, 2)) * 60 + Number(from.slice(3, 5));
  const t = Number(to.slice(0, 2)) * 60 + Number(to.slice(3, 5));
  return f <= t ? minute >= f && minute < t : minute >= f || minute < t;
}

/** Index of the first range holding the value; no range = after all of them. */
function rangeRank(value: number, ranges: unknown): number {
  const list = Array.isArray(ranges) ? (ranges as { from: number; to: number }[]) : [];
  const at = list.findIndex((r) => value >= r.from && value <= r.to);
  return at === -1 ? list.length : at;
}

function sourceRank(source: string | null, params: Record<string, unknown>): number {
  const ranking = Array.isArray(params.ranking) ? (params.ranking as string[]) : [];
  const excluded = Array.isArray(params.excluded) ? (params.excluded as string[]) : [];
  if (source === null || excluded.includes(source)) return ranking.length;
  const at = ranking.indexOf(source);
  return at === -1 ? ranking.length : at;
}

function comparePiece(piece: StackPiece, a: SortFacts, b: SortFacts, ctx: SortContext): number {
  const p = piece.params;
  switch (piece.piece) {
    case 'OLDEST':
      return num(a.createdAtMs, b.createdAtMs);
    case 'NEWEST':
      return num(b.createdAtMs, a.createdAtMs);
    case 'SOURCE_RANK':
      return num(sourceRank(a.source, p), sourceRank(b.source, p));
    case 'TIME_WINDOW':
      return first(inWindow(a.createdMinute, String(p.from), String(p.to)), inWindow(b.createdMinute, String(p.from), String(p.to)));
    case 'FRESH_UNDER':
      return first(a.fresh === true, b.fresh === true);
    case 'LATE_RETRY_SHARE':
      return ctx.lateRetryTurn ? first(a.attempts > 0, b.attempts > 0) : first(a.attempts === 0, b.attempts === 0);
    case 'PROMISED_TIME': {
      const x = a.promisedInMinutes;
      const y = b.promisedInMinutes;
      return x === null || y === null ? first(x !== null, y !== null) : num(x, y);
    }
    case 'VALUE_RANGE_FIRST':
      return num(rangeRank(a.value, p.ranges), rangeRank(b.value, p.ranges));
  }
}

/** The pieces that count: ON ones, in the stack's order. `none` counts none. */
export function activePieces(stack: OrderingStack | null | undefined): StackPiece[] {
  return !stack || stack.none ? [] : stack.pieces.filter((p) => p.on);
}

/** `<0` when `a` is pulled before `b`. Never returns 0 for two different orders. */
export function compareOrders(stack: OrderingStack | null | undefined, a: SortFacts, b: SortFacts, ctx: SortContext = {}): number {
  for (const piece of activePieces(stack)) {
    const r = comparePiece(piece, a, b, ctx);
    if (r !== 0) return r;
  }
  return (a.dueAtMs !== undefined && b.dueAtMs !== undefined ? num(a.dueAtMs, b.dueAtMs) : 0) || num(a.createdAtMs, b.createdAtMs) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
