import type { OrderingStack, StackPiece } from '@/lib/confirmation-center/rules-engine/model';
import { ACTIONS, BUCKETS, EVENTS, FIELDS, OPERATORS, SORT_PIECES, bucketByKey, sortPieceByKey, wiredOnly, type BucketKey, type Option, type SortPieceKey } from '@/lib/confirmation-center/rules-engine/registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ORDERING STACK AND THE SOURCE RANKING OF THE SIMPLE EDITOR (RE3b; pure, nothing reads it yet).
 *
 * Only what the registry marks WIRED is offered (`wiredOnly`: «ولا شي بالمحرر ديكور»). A piece that is switched off keeps its settings; «بلا» is explicit and carries no pieces
 * (the engine's own shape). Reordering is the drop's RESULT and the Alt+↑/↓ result — the two are the same function, so they can never disagree. Nothing here judges a
 * conflict: the engine's guard does, when the rule is saved.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const WIRED = wiredOnly({ fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS });

const DEFAULT_PARAMS: Record<SortPieceKey, Record<string, unknown>> = {
  SOURCE_RANK: { ranking: [] },
  OLDEST: {},
  NEWEST: {},
  TIME_WINDOW: { from: '22:00', to: '06:00' },
  FRESH_UNDER: {},
  LATE_RETRY_SHARE: { percent: 20 },
  PROMISED_TIME: {},
  VALUE_RANGE_FIRST: { ranges: [{ from: 21, to: 35 }] },
};

export const EMPTY_STACK: OrderingStack = { none: false, pieces: [] };

export interface PieceOffer {
  piece: SortPieceKey;
  labelAr: string;
  present: boolean;
}

/** The pieces the editor lists for these buckets: WIRED, and supported by every bucket chosen. */
export function pieceOffers(buckets: readonly BucketKey[], stack: OrderingStack): PieceOffer[] {
  return WIRED.sortPieces
    .filter((p) => buckets.every((b) => bucketByKey(b)?.sortKeys.includes(p.key)))
    .map((p) => ({ piece: p.key, labelAr: p.labelAr, present: stack.pieces.some((x) => x.piece === p.key) }));
}

const moveItem = <T,>(xs: readonly T[], from: number, to: number): T[] => {
  const out = [...xs];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
};
const inRange = (n: number, length: number): boolean => Number.isInteger(n) && n >= 0 && n < length;

/** The drop's result: the piece at `from` ends at index `to`. An impossible drop is the same stack, untouched. */
export function reorderStack(stack: OrderingStack, from: number, to: number): OrderingStack {
  const n = stack.pieces.length;
  return stack.none || from === to || !inRange(from, n) || !inRange(to, n) ? stack : { ...stack, pieces: moveItem(stack.pieces, from, to) };
}

/** Alt+↑ / Alt+↓ on a focused row: exactly the drag to the neighbouring place. At either end nothing moves. */
export const moveByKeyboard = (stack: OrderingStack, index: number, direction: 'up' | 'down'): OrderingStack => reorderStack(stack, index, direction === 'up' ? index - 1 : index + 1);

/** A piece the registry does not offer (or one that is already there) leaves the stack as it is. Adding to «بلا» ends «بلا». */
export function addPiece(stack: OrderingStack, key: SortPieceKey): OrderingStack {
  const def = WIRED.sortPieces.find((p) => p.key === key);
  if (!def || stack.pieces.some((p) => p.piece === key)) return stack;
  const piece: StackPiece = { piece: key, on: def.defaultOn !== false, params: structuredClone(DEFAULT_PARAMS[key]) };
  return { none: false, pieces: [...stack.pieces, piece] };
}

const mapPiece = (stack: OrderingStack, key: SortPieceKey, change: (p: StackPiece) => StackPiece): OrderingStack => {
  const pieces = stack.pieces.map((p) => (p.piece === key ? change(p) : p));
  return pieces.every((p, i) => p === stack.pieces[i]) ? stack : { ...stack, pieces };
};

/** On/off: the settings stay. */
export const setPieceOn = (stack: OrderingStack, key: SortPieceKey, on: boolean): OrderingStack => mapPiece(stack, key, (p) => (p.on === on ? p : { ...p, on }));
export const setPieceParams = (stack: OrderingStack, key: SortPieceKey, params: Record<string, unknown>): OrderingStack => mapPiece(stack, key, (p) => ({ ...p, params }));
export const removePiece = (stack: OrderingStack, key: SortPieceKey): OrderingStack => (stack.pieces.some((p) => p.piece === key) ? { ...stack, pieces: stack.pieces.filter((p) => p.piece !== key) } : stack);

export const pieceLabelOf = (key: SortPieceKey): string => sortPieceByKey(key)?.labelAr ?? key;

// ───────────────────────── source ranking ─────────────────────────

/** The two lists of a SOURCE_RANK piece. A source is never in both, and never twice in one — by construction. */
export interface SourceParams {
  ranking: string[];
  excluded: string[];
}
export interface SourcePill {
  value: string;
  labelAr: string;
  /** RANKED: in the owner's order · UNRANKED: nobody ranked it, so it goes last · EXCLUDED: out of the ranking, not deleted. */
  state: 'RANKED' | 'UNRANKED' | 'EXCLUDED';
  /** False for a source the live list no longer has (its own key is shown). */
  live: boolean;
}

const unique = (xs: readonly string[]): string[] => [...new Set(xs)];

export function sourceParamsOf(params: Record<string, unknown>): SourceParams {
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const excluded = unique(list(params.excluded));
  return { ranking: unique(list(params.ranking)).filter((s) => !excluded.includes(s)), excluded };
}

/** The pills, in the order they are shown: ranked, then unranked (the live list's order), then excluded. The live list is passed in — never written in code. */
export function sourcePills(params: SourceParams, live: readonly Option[]): SourcePill[] {
  const label = new Map(live.map((o) => [o.value, o.labelAr]));
  const pill = (value: string, state: SourcePill['state']): SourcePill => ({ value, labelAr: label.get(value) ?? value, state, live: label.has(value) });
  const taken = new Set([...params.ranking, ...params.excluded]);
  return [...params.ranking.map((v) => pill(v, 'RANKED')), ...unique(live.map((o) => o.value)).filter((v) => !taken.has(v)).map((v) => pill(v, 'UNRANKED')), ...params.excluded.map((v) => pill(v, 'EXCLUDED'))];
}

/** A click: out of the ranking without deleting it, or back in (last). */
export function toggleSource(params: SourceParams, value: string): SourceParams {
  return params.excluded.includes(value)
    ? { ranking: [...params.ranking, value], excluded: params.excluded.filter((s) => s !== value) }
    : { ranking: params.ranking.filter((s) => s !== value), excluded: [...params.excluded, value] };
}

/** A drop among the pills that are in play (excluded ones do not move; include them first). Whatever sits before the last ranked pill becomes ranked. */
export function reorderSources(params: SourceParams, live: readonly Option[], from: number, to: number): SourceParams {
  const playing = sourcePills(params, live).filter((p) => p.state !== 'EXCLUDED');
  if (from === to || !inRange(from, playing.length) || !inRange(to, playing.length)) return params;
  const moved = playing[from];
  const order = moveItem(playing, from, to);
  const last = order.reduce((at, p, i) => (p.state === 'RANKED' || p === moved ? i : at), -1);
  return { ranking: order.slice(0, last + 1).map((p) => p.value), excluded: params.excluded };
}

/** Back into a piece's params: `excluded` is written only when there is something in it. */
export const sourceParamsToPiece = (s: SourceParams): Record<string, unknown> => ({ ranking: s.ranking, ...(s.excluded.length > 0 && { excluded: s.excluded }) });
