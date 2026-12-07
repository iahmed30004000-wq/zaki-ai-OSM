/**
 * «تصحيح الألوان والمرتجع بالقطعة» — THE PURE PART (7/12, the owner).
 *
 * No database, no clock, no randomness. A line's pieces are a list; a return says which REAL combination each returned
 * piece turned out to be and in what state; this file answers three questions and nothing else:
 *
 *   1. which recorded piece does each returned piece stand for           (`matchReturned`)
 *   2. what does the line look like once the real combinations are known (`reorderAfterReturn`, `assignAll`)
 *   3. what moves in the combination counts when the parcel had already left the shelf (`recolourDeltas`)
 *
 * Money is not here: a piece keeps its own `priceDelta` whatever colour it turns out to be.
 */

export type PieceState = 'SOUND' | 'DAMAGED' | 'MISSING';

/** One piece of a line as the order recorded it. `variantId` null = the order never said which combination. */
export interface RecordedPiece {
  variantId: string | null;
  label: string;
  free: boolean;
  priceDelta: number;
}

/** One piece the desk counted back: the REAL combination it is, and its state. */
export interface ReturnedPiece {
  variantId: string;
  state: PieceState;
}

/** The recorded pieces of a line, paid first then gifts (`unitsOfGroups`' order), padded with «unknown» up to `units`. Pure. */
export function recordedPieces(
  groups: ReadonlyArray<{ variantId: string | null; label: string; quantity: number; freeQuantity: number; priceDelta: number }>,
  units: { paid: number; gift: number }
): RecordedPiece[] {
  const out: RecordedPiece[] = [];
  for (const g of groups) for (let i = 0; i < g.quantity; i++) out.push({ variantId: g.variantId, label: g.label, free: false, priceDelta: g.priceDelta });
  for (const g of groups) for (let i = 0; i < g.freeQuantity; i++) out.push({ variantId: g.variantId, label: g.label, free: true, priceDelta: g.priceDelta });
  const total = Math.max(0, units.paid) + Math.max(0, units.gift);
  while (out.length < total) {
    const paidSoFar = out.filter((p) => !p.free).length;
    out.push({ variantId: null, label: '', free: paidSoFar >= units.paid, priceDelta: 0 });
  }
  return out.slice(0, total);
}

export interface Pair {
  returnedIndex: number;
  recordedIndex: number;
}

/**
 * WHICH RECORDED PIECE EACH RETURNED PIECE STANDS FOR (the coordinator's decision 5, 7/12):
 * a returned piece whose real combination equals a recorded piece's is matched with it FIRST (so a partial return that
 * already agrees with the order corrects nothing); only the returned pieces left over are matched positionally with the
 * first recorded pieces still unmatched. Returns at most `min(returned, recorded)` pairs, in returned order.
 */
export function matchReturned(recorded: readonly RecordedPiece[], returned: readonly ReturnedPiece[]): Pair[] {
  const taken = new Set<number>();
  const matched = new Map<number, number>();
  returned.forEach((r, ri) => {
    const at = recorded.findIndex((p, i) => !taken.has(i) && p.variantId === r.variantId);
    if (at >= 0) {
      taken.add(at);
      matched.set(ri, at);
    }
  });
  returned.forEach((_r, ri) => {
    if (matched.has(ri)) return;
    const at = recorded.findIndex((_p, i) => !taken.has(i));
    if (at < 0) return;
    taken.add(at);
    matched.set(ri, at);
  });
  return [...matched].map(([returnedIndex, recordedIndex]) => ({ returnedIndex, recordedIndex })).sort((a, b) => a.returnedIndex - b.returnedIndex);
}

export interface PieceChange {
  /** 1-based position within the line's recorded pieces (paid first) — what the audit says. */
  pieceNo: number;
  fromVariantId: string | null;
  fromLabel: string | null;
  toVariantId: string;
  toLabel: string;
}

const STATE_ORDER: Record<PieceState, number> = { SOUND: 0, DAMAGED: 1, MISSING: 2 };

/**
 * THE LINE AFTER THE DESK HAS SPOKEN. The returned pieces come FIRST — sound, then broken, then missing — each carrying
 * the paid/gift flag and the price difference of the recorded piece it stands for, but the REAL combination; the recorded
 * pieces nobody returned follow in their own order. That order is what the existing return code reads («the first pieces of
 * the line come back»), so it needs no change to land each piece where it really is.
 *
 * Also returns the corrections: every pair whose real combination differs from the recorded one (a piece the order never
 * gave a combination counts as a correction from nothing).
 */
export function reorderAfterReturn(
  recorded: readonly RecordedPiece[],
  returned: readonly ReturnedPiece[],
  labelOf: (variantId: string) => string
): { pieces: RecordedPiece[]; changes: PieceChange[] } {
  const pairs = matchReturned(recorded, returned);
  const usedRecorded = new Set(pairs.map((p) => p.recordedIndex));
  const head = [...pairs]
    .sort((a, b) => STATE_ORDER[returned[a.returnedIndex].state] - STATE_ORDER[returned[b.returnedIndex].state] || a.returnedIndex - b.returnedIndex)
    .map((p) => {
      const was = recorded[p.recordedIndex];
      const to = returned[p.returnedIndex].variantId;
      return { variantId: to, label: labelOf(to), free: was.free, priceDelta: was.priceDelta } satisfies RecordedPiece;
    });
  const tail = recorded.filter((_p, i) => !usedRecorded.has(i));
  const changes: PieceChange[] = pairs
    .filter((p) => recorded[p.recordedIndex].variantId !== returned[p.returnedIndex].variantId)
    .map((p) => ({
      pieceNo: p.recordedIndex + 1,
      fromVariantId: recorded[p.recordedIndex].variantId,
      fromLabel: recorded[p.recordedIndex].variantId ? recorded[p.recordedIndex].label : null,
      toVariantId: returned[p.returnedIndex].variantId,
      toLabel: labelOf(returned[p.returnedIndex].variantId),
    }))
    .sort((a, b) => a.pieceNo - b.pieceNo);
  return { pieces: [...head, ...tail], changes };
}

/** «الألوان الحقيقية» / a direct change: piece `i` becomes `assigned[i]`, order kept. `null` leaves a piece as recorded. */
export function assignAll(
  recorded: readonly RecordedPiece[],
  assigned: ReadonlyArray<string | null>,
  labelOf: (variantId: string) => string
): { pieces: RecordedPiece[]; changes: PieceChange[] } {
  const changes: PieceChange[] = [];
  const pieces = recorded.map((p, i) => {
    const to = assigned[i] ?? null;
    if (!to || to === p.variantId) return { ...p };
    changes.push({ pieceNo: i + 1, fromVariantId: p.variantId, fromLabel: p.variantId ? p.label : null, toVariantId: to, toLabel: labelOf(to) });
    return { ...p, variantId: to, label: labelOf(to) };
  });
  return { pieces, changes };
}

/**
 * WHAT MOVES IN THE COMBINATION COUNTS WHEN A PARCEL ALREADY LEFT THE SHELF (it was delivered: the delivery took each
 * RECORDED combination's piece out). The recorded combination gets its piece back, the real one gives it up. A piece
 * the order never gave a combination took nothing out of any combination, so only the real one gives. A parcel still on the
 * shelf's books (refused, never consumed) moves nothing here — its hold is derived from the rows and follows them.
 */
export function recolourDeltas(changes: readonly PieceChange[]): Map<string, number> {
  const delta = new Map<string, number>();
  for (const c of changes) {
    if (c.fromVariantId) delta.set(c.fromVariantId, (delta.get(c.fromVariantId) ?? 0) + 1);
    delta.set(c.toVariantId, (delta.get(c.toVariantId) ?? 0) - 1);
  }
  for (const [k, v] of [...delta]) if (v === 0) delta.delete(k);
  return delta;
}

/** Pieces → the rows of `order_item_variants`, merged by combination in first-appearance order (paid and gift counted apart). */
export function groupsOfPieces(pieces: readonly RecordedPiece[]) {
  const groups: { variantId: string; label: string; quantity: number; freeQuantity: number; priceDelta: number }[] = [];
  for (const p of pieces) {
    if (!p.variantId) continue;
    let g = groups.find((x) => x.variantId === p.variantId && x.priceDelta === p.priceDelta);
    if (!g) {
      g = { variantId: p.variantId, label: p.label, quantity: 0, freeQuantity: 0, priceDelta: p.priceDelta };
      groups.push(g);
    }
    if (p.free) g.freeQuantity++;
    else g.quantity++;
  }
  return groups;
}

/**
 * The rows to write for an ORDERED list of pieces: a new row whenever the combination or the price difference changes
 * from the piece before, so the row order IS the piece order (the return code reads rows in order). Pieces with no
 * combination write nothing.
 */
export function rowsInOrder(pieces: readonly RecordedPiece[]) {
  const rows: { variantId: string; label: string; quantity: number; freeQuantity: number; priceDelta: number }[] = [];
  for (const p of pieces) {
    if (!p.variantId) continue;
    const last = rows[rows.length - 1];
    if (last && last.variantId === p.variantId && last.priceDelta === p.priceDelta) {
      if (p.free) last.freeQuantity++;
      else last.quantity++;
    } else {
      rows.push({ variantId: p.variantId, label: p.label, quantity: p.free ? 0 : 1, freeQuantity: p.free ? 1 : 0, priceDelta: p.priceDelta });
    }
  }
  return rows;
}

/**
 * HOW THE EXISTING RETURN CODE LAYS THE DESK'S COUNTS OVER THE LINES — copied in form, pure, so a request that describes
 * pieces line by line can be checked against it: sound, then broken, then missing, each taking what room a line has, in
 * line order (`stock-consumption.takeOffUnreturned`). Two lines of one parcel whose own counts differ from this are refused.
 */
export function layCounts(
  lines: ReadonlyArray<{ units: number }>,
  counts: { sound: number; damaged: number; missing: number }
): { sound: number; damaged: number; missing: number }[] {
  let sound = counts.sound;
  let damaged = counts.damaged;
  let missing = counts.missing;
  return lines.map((l) => {
    let room = Math.max(0, l.units);
    const s = Math.min(sound, room);
    room -= s;
    sound -= s;
    const d = Math.min(damaged, room);
    room -= d;
    damaged -= d;
    const m = Math.min(missing, room);
    missing -= m;
    return { sound: s, damaged: d, missing: m };
  });
}
