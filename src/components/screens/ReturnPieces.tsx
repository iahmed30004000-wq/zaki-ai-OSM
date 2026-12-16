'use client';

import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Select } from '@/components/ui/Input';
import { layCounts } from '@/lib/piece-correction/pieces';

/**
 * THE RETURNS DESK, PIECE BY PIECE (7/12) — for an order with a line whose product has «تصحيح الألوان والمرتجع بالقطعة» ON, and
 * (the owner, 16/12) for any product with more than one active colour, the switch or not — THAT ONE FOR THE FIGURES ONLY: its
 * colours are never sent, the receipt is by count exactly as before («عرض بس بلا تغيير بحساب المخزون»).
 *
 * The clerk has the box open: each piece that is coming back is a row with the colour it was recorded under (already chosen,
 * so a right answer is no work) and its state — سليم / تالف / ناقص. The two totals the receipt needs come FROM these rows, so
 * the count and the pieces can never disagree. Nothing here touches money, quantity or price.
 *
 * An order with no such line draws nothing and the dialog is exactly the one it always was.
 */
export interface DeskPieceLine {
  orderItemId: string;
  productName: string;
  units: number;
  recorded: { variantId: string | null; label: string }[];
  combinations: { id: string; label: string }[];
  successorName: string | null;
  /**
   * 16/12: the switch is ON — the pieces are sent (the receipt refuses a count without them; an unnamed piece starts on the first
   * colour). False — a product with colours and the switch OFF: the colour is for the figures only, NEVER sent; an unnamed piece
   * starts with NO colour, and the clerk picks it. Absent from an older server: read as ON, which is all that server ever sent.
   */
  required?: boolean;
}

/** «المتاح هلق · المحجوز · الإجمالي» of one product or one colour in the receiving place (`lib/returns-desk-stock.ts`). */
export interface DeskFigures {
  free: number;
  /** Held by confirmed orders not delivered nor cancelled — what the courier has included. */
  reserved: number;
  /** المتاح + المحجوز. */
  all: number;
}

export interface DeskStock {
  /** The warehouse the figures are of; null — a store not placed in warehouses (its one shelf). */
  warehouseId: string | null;
  products: Record<string, DeskFigures>;
  variants: Record<string, DeskFigures>;
}

/** The dialog's first read of its own door (`GET /api/ops/returns/pieces?stock=0`): the lines, read once when it opens. */
export interface DeskRead {
  lines: DeskPieceLine[];
  /** Which product each line of the parcel is — items and add-ons, by the returns list's line ids. */
  lineProducts: Record<string, string>;
}

/** The figures of one place (`…?stockOnly=1`). */
export interface DeskStockRead {
  /** Null when there is no place yet, the figures could not be read, or the person may not see stock. */
  stock: DeskStock | null;
  /** The person does not hold «عرض المخزون» (`inventory.view`): the dialog says so instead of the figures. */
  hidden: boolean;
}

const EMPTY: DeskRead = { lines: [], lineProducts: {} };
const lineProductsOf = (r: { lineProducts?: unknown } | null | undefined): Record<string, string> =>
  r?.lineProducts && typeof r.lineProducts === 'object' ? (r.lineProducts as Record<string, string>) : {};

export type PieceStateKey = 'SOUND' | 'DAMAGED' | 'MISSING';
export interface PiecePick {
  variantId: string;
  state: PieceStateKey;
}
/** Per line, per piece — the desk's own draft of the inspection. */
export type PiecePicks = Record<string, PiecePick[]>;

const STATES: { value: PieceStateKey; label: string }[] = [
  { value: 'SOUND', label: 'سليم' },
  { value: 'DAMAGED', label: 'تالف' },
  { value: 'MISSING', label: 'ناقص' },
];

/**
 * The lines to inspect for one order — null while the read is on its way, then the answer ([] for an ordinary order, or when the
 * read failed). Read ONCE when the dialog opens, as before 16/12 — it waits for nothing (the warehouses, the figures), so the
 * receipt can never be confirmed before the pieces are on screen. A read that is no longer wanted is aborted.
 */
export function useDeskPieces(orderId: string): DeskRead | null {
  const [read, setRead] = useState<DeskRead | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    apiJson<Partial<DeskRead>>(`/api/ops/returns/pieces?orderId=${encodeURIComponent(orderId)}&stock=0`, { signal: stop.signal })
      .then((r) => !stop.signal.aborted && setRead({ lines: Array.isArray(r?.lines) ? r.lines : [], lineProducts: lineProductsOf(r) }))
      .catch(() => !stop.signal.aborted && setRead(EMPTY));
    return () => stop.abort();
  }, [orderId]);
  return read;
}

/**
 * 16/12: the figures of the place the receipt will write to — `place`: `undefined` = not known yet (nothing is read), `null` = a
 * store not placed in warehouses (its one shelf), `''` = a placed store with no warehouse chosen (nothing is read), an id = that
 * warehouse. Read once the place is known and again on each change, figures only (`stockOnly=1`: no line is read again); the read a
 * change made stale is aborted. A failed read is no figures — never the lines, which live in `useDeskPieces`.
 */
export function useDeskStock(orderId: string, place: string | null | undefined): (DeskStockRead & { place: string | null; lineProducts: Record<string, string> }) | null {
  const [read, setRead] = useState<(DeskStockRead & { place: string | null; lineProducts: Record<string, string> }) | null>(null);
  useEffect(() => {
    if (place === undefined || place === '') return;
    const stop = new AbortController();
    const where = place === null ? '' : `&warehouseId=${encodeURIComponent(place)}`;
    apiJson<{ stock?: DeskStock | null; stockHidden?: boolean; lineProducts?: Record<string, string> }>(
      `/api/ops/returns/pieces?orderId=${encodeURIComponent(orderId)}&stockOnly=1${where}`,
      { signal: stop.signal }
    )
      .then((r) => {
        if (stop.signal.aborted) return;
        const stock = r?.stock && typeof r.stock === 'object' && r.stock.products ? r.stock : null;
        setRead({ stock, hidden: r?.stockHidden === true, place, lineProducts: lineProductsOf(r) });
      })
      .catch(() => !stop.signal.aborted && setRead({ stock: null, hidden: false, place, lineProducts: {} }));
    return () => stop.abort();
  }, [orderId, place]);
  return read;
}

/**
 * The first picks: every piece SOUND under the colour it was recorded as. A piece the order never named takes the first active
 * colour on a line of the switch (as since 7/12), and NO colour on a line of the widened desk (16/12) — the clerk picks it.
 */
export function firstPicks(lines: readonly DeskPieceLine[]): PiecePicks {
  const out: PiecePicks = {};
  for (const l of lines) {
    const fallback = l.required === false ? '' : l.combinations[0]?.id ?? '';
    out[l.orderItemId] = Array.from({ length: l.units }, (_, k) => {
      const rec = l.recorded[k]?.variantId ?? null;
      const known = rec && l.combinations.some((c) => c.id === rec) ? rec : fallback;
      return { variantId: known, state: 'SOUND' as const };
    });
  }
  return out;
}

/** A piece that came back (not «ناقص») with no colour chosen yet — the receipt waits for it. */
export const unchosen = (picks: PiecePicks): boolean =>
  Object.values(picks).some((rows) => rows.some((p) => p.state !== 'MISSING' && !p.variantId));

/** The two totals the receipt writes, read off the rows. */
export function totalsOf(picks: PiecePicks): { sound: number; damaged: number } {
  let sound = 0;
  let damaged = 0;
  for (const rows of Object.values(picks)) {
    for (const p of rows) {
      if (p.state === 'SOUND') sound++;
      else if (p.state === 'DAMAGED') damaged++;
    }
  }
  return { sound, damaged };
}

/** The lines whose pieces go with the receipt: the switch's only (16/12: a line asked for the figures is never sent). */
export const sentLines = (lines: readonly DeskPieceLine[]): DeskPieceLine[] => lines.filter((l) => l.required !== false);

/**
 * The body the door reads: only the pieces that came back, of the lines of the switch; a piece marked ناقص is simply not sent.
 * Undefined when no line is the switch's — the receipt is then by count, exactly as it was.
 */
export function piecesBody(lines: readonly DeskPieceLine[], picks: PiecePicks) {
  const sent = sentLines(lines);
  if (sent.length === 0) return undefined;
  return sent.map((l) => ({
    orderItemId: l.orderItemId,
    pieces: (picks[l.orderItemId] ?? []).filter((p) => p.state !== 'MISSING').map((p) => ({ variantId: p.variantId, state: p.state })),
  }));
}

export function ReturnPieces({
  lines,
  picks,
  onChange,
}: {
  lines: readonly DeskPieceLine[];
  picks: PiecePicks;
  onChange: (next: PiecePicks) => void;
}) {
  const set = (itemId: string, k: number, patch: Partial<PiecePick>) =>
    onChange({ ...picks, [itemId]: (picks[itemId] ?? []).map((p, i) => (i === k ? { ...p, ...patch } : p)) });

  return (
    <div className="space-y-3" data-testid="return-pieces">
      {lines.map((l) => (
        <div key={l.orderItemId} className="border border-[var(--sys-border)] rounded-lg overflow-hidden">
          <div className="px-2 py-1.5 bg-[var(--sys-surface)] text-note font-medium text-[var(--sys-heading)]">
            {l.productName} — فحص الراجع قطعة قطعة ({l.units})
          </div>
          {(picks[l.orderItemId] ?? []).map((p, k) => (
            <div key={k} className="grid grid-cols-[auto_1fr_auto] gap-2 px-2 py-1.5 border-t border-[var(--sys-border)] items-center">
              <span className="text-note text-[var(--sys-muted-foreground)] tabular-nums">{k + 1}</span>
              <Select
                aria-label={`اللون الحقيقي للقطعة ${k + 1}`}
                value={p.variantId}
                disabled={p.state === 'MISSING'}
                onChange={(e) => set(l.orderItemId, k, { variantId: e.target.value })}
                options={[
                  // 16/12: a line of the widened desk may start with no colour — the clerk picks it (never a silent first colour).
                  ...(l.required === false ? [{ value: '', label: 'اختار اللون' }] : []),
                  ...l.combinations.map((c) => ({ value: c.id, label: c.label })),
                ]}
              />
              <Select
                aria-label={`حالة القطعة ${k + 1}`}
                value={p.state}
                onChange={(e) => set(l.orderItemId, k, { state: e.target.value as PieceStateKey })}
                options={STATES}
              />
            </div>
          ))}
          {l.recorded.some((r) => r.variantId === null) && (
            <p className="px-2 py-1.5 border-t border-[var(--sys-border)] text-note text-[var(--sys-muted-foreground)]">
              بعض القطع ما انسجّل لها لون بالطلب — اختار اللون الحقيقي لها.
            </p>
          )}
          {l.required === false && (
            <p className="px-2 py-1.5 border-t border-[var(--sys-border)] text-note text-[var(--sys-muted-foreground)]">
              اللون هون للأرقام بس — ليرجع المرتجع على لونه الحقيقي شغّل «تصحيح الألوان والمرتجع بالقطعة» للمنتج.
            </p>
          )}
          {l.successorName && (
            <p className="px-2 py-1.5 border-t border-[var(--sys-border)] text-note text-[var(--sys-muted-foreground)]">
              القطع السليمة بتدخل مخزون «{l.successorName}» بنفس اللون.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/* ───────────── 16/12: the stock of the receiving place, beside the parcel ───────────── */

/** One line of the parcel as the returns list gives it (`settledLines`: the items, then the add-ons). */
export interface ParcelLine {
  itemId: string;
  productName: string;
  expectedBack: number;
}

export interface DeskStockRow {
  key: string;
  name: string;
  /** Null: a product with colours whose piece has no colour chosen yet — its figures wait for the colour. */
  figures: DeskFigures | null;
  /** متاح هلق + the pieces of it marked «سليم» in this receipt («تالف» never adds). */
  after: number | null;
}

/**
 * WHAT THE STOCK BLOCK PRINTS — pure. The figures are the door's (`stock`); the only sum here is the owner's own
 * «بعد الاستلام = متاح هلق + السليم», per product or per colour:
 *   · a product the desk inspects piece by piece: one row per colour CHOSEN for a piece that came back, with the «سليم» pieces of
 *     that colour; a piece with no colour yet gives the product a row with no figures (they are that colour's, once chosen);
 *   · any other product: one row, with the «سليم» units the receipt lays on its lines — in line order, sound first, exactly as the
 *     receipt lays the counts (`layCounts`, the receipt's own rule), so two lines of one product add up.
 * `counts` is what the clerk counted of the lines that are NOT inspected piece by piece (all of them for an ordinary parcel).
 */
export function deskStockRows(p: {
  parcel: readonly ParcelLine[];
  pieceLines: readonly DeskPieceLine[];
  picks: PiecePicks;
  counts: { sound: number; damaged: number };
  stock: DeskStock | null;
  lineProducts: Record<string, string>;
}): DeskStockRow[] {
  const stock = p.stock;
  if (!stock) return [];
  const inspected = new Set(p.pieceLines.map((l) => l.orderItemId));
  const rest = p.parcel.filter((l) => !inspected.has(l.itemId));
  const restUnits = rest.reduce((s, l) => s + l.expectedBack, 0);
  const lay = layCounts(
    rest.map((l) => ({ units: l.expectedBack })),
    { sound: p.counts.sound, damaged: p.counts.damaged, missing: Math.max(0, restUnits - p.counts.sound - p.counts.damaged) }
  );
  const rows: DeskStockRow[] = [];
  const byProduct = new Map<string, DeskStockRow>();
  rest.forEach((l, i) => {
    const productId = p.lineProducts[l.itemId];
    if (!productId || l.expectedBack <= 0) return;
    const figures = stock.products[productId] ?? null;
    let row = byProduct.get(productId);
    if (!row) {
      row = { key: `p:${productId}`, name: l.productName, figures, after: figures ? figures.free : null };
      byProduct.set(productId, row);
      rows.push(row);
    }
    if (row.after !== null) row.after += lay[i]?.sound ?? 0;
  });
  const byColour = new Map<string, DeskStockRow>();
  for (const l of p.pieceLines) {
    const picks = (p.picks[l.orderItemId] ?? []).filter((x) => x.state !== 'MISSING');
    if (picks.some((x) => !x.variantId) && !rows.some((r) => r.key === `w:${l.orderItemId}`)) {
      rows.push({ key: `w:${l.orderItemId}`, name: `${l.productName} — اختار اللون لتبيّن الأرقام`, figures: null, after: null });
    }
    for (const x of picks) {
      if (!x.variantId) continue;
      let row = byColour.get(x.variantId);
      if (!row) {
        const figures = stock.variants[x.variantId] ?? null;
        const label = l.combinations.find((c) => c.id === x.variantId)?.label ?? '';
        row = { key: `v:${x.variantId}`, name: `${l.productName} — ${label}`, figures, after: figures ? figures.free : null };
        byColour.set(x.variantId, row);
        rows.push(row);
      }
      if (row.after !== null && x.state === 'SOUND') row.after += 1;
    }
  }
  return rows;
}

/**
 * 16/12: CAN THE RECEIPT LAY THESE COUNTS THE WAY THE PIECES SAY? — pure, the receipt's own rule (`layCounts`: sound, then broken,
 * then missing, over the parcel's lines in order — the items, then the add-ons, as the returns list gives them). When a broken
 * piece of a line of the switch comes before a sound unit of a later line it cannot, and the door refuses the receipt
 * (`PIECES_MISMATCH`). Only the lines that are SENT are judged (a line asked for the figures is not). Said before the press; the
 * receipt is unchanged.
 */
export function piecesFit(p: {
  parcel: readonly ParcelLine[];
  pieceLines: readonly DeskPieceLine[];
  picks: PiecePicks;
  totals: { sound: number; damaged: number };
}): 'ok' | 'refused' {
  const sent = sentLines(p.pieceLines);
  if (sent.length === 0) return 'ok';
  const expected = p.parcel.reduce((s, l) => s + l.expectedBack, 0);
  const lay = layCounts(
    p.parcel.map((l) => ({ units: l.expectedBack })),
    { sound: p.totals.sound, damaged: p.totals.damaged, missing: Math.max(0, expected - p.totals.sound - p.totals.damaged) }
  );
  const fits = sent.every((l) => {
    const rows = p.picks[l.orderItemId] ?? [];
    const sound = rows.filter((x) => x.state === 'SOUND').length;
    const damaged = rows.filter((x) => x.state === 'DAMAGED').length;
    const at = lay[p.parcel.findIndex((x) => x.itemId === l.orderItemId)];
    return !!at && at.sound === sound && at.damaged === damaged && at.missing === l.units - sound - damaged;
  });
  return fits ? 'ok' : 'refused';
}

const FIGURE_HEADS = ['المتاح هلق', 'المحجوز', 'الإجمالي', 'المتاح بعد الاستلام'] as const;

/**
 * The block itself: «المتاح هلق · المحجوز · الإجمالي · المتاح بعد الاستلام» of the receiving place (the owner's order, 16/12 12:20). A desk: one row per product or colour; a
 * phone: the name on a line of its own, the four figures under it. A figure the door could not give is «—», never a zero.
 */
export function DeskStockTable({ rows, placeName, phone }: { rows: readonly DeskStockRow[]; placeName: string | null; phone: boolean }) {
  if (rows.length === 0) return null;
  const grid = phone ? 'grid grid-cols-4' : 'grid grid-cols-5';
  const dash = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n);
  return (
    <div className="border border-[var(--sys-border)] rounded-lg overflow-hidden" data-testid="return-stock">
      <div className="px-2 py-1.5 bg-[var(--sys-surface)] text-note font-medium text-[var(--sys-heading)]">
        {placeName ? `المخزون بمخزن ${placeName}` : 'المخزون'}
      </div>
      <div className={`${grid} gap-2 px-2 py-1.5 border-t border-[var(--sys-border)] text-note font-medium text-[var(--sys-muted-foreground)]`}>
        {!phone && <span>المنتج</span>}
        {FIGURE_HEADS.map((h) => (
          <span key={h} className="text-center">{h}</span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.key} className={`${grid} gap-2 px-2 py-1.5 border-t border-[var(--sys-border)] text-note items-center`} data-testid="return-stock-row">
          <span className={phone ? 'col-span-full text-[var(--sys-heading)]' : 'text-[var(--sys-heading)] truncate'}>{r.name}</span>
          <span className="text-center tabular-nums text-[var(--sys-foreground)]">{dash(r.figures?.free)}</span>
          <span className="text-center tabular-nums text-[var(--sys-muted-foreground)]">{dash(r.figures?.reserved)}</span>
          <span className="text-center tabular-nums text-[var(--sys-muted-foreground)]">{dash(r.figures?.all)}</span>
          <span className="text-center tabular-nums font-semibold text-[var(--sys-heading)]">{dash(r.after)}</span>
        </div>
      ))}
    </div>
  );
}
