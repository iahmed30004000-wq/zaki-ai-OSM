'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { apiJson } from '@/lib/api-client';
import { useOpenDrafts, useOrderDraft } from '@/components/orders/order-drafts';

/**
 * المقاس واللون لكل قطعة — on the order card, for the lines of products with variants (the owner, 2026-11-18).
 *
 * Shows what each piece is, and lets the team set it when the order came without a choice (an older page, an abandoned
 * cart, a lines edit that changed the units) or when the customer changes a size on the call. Writes the pieces only
 * (`PUT /api/orders/[id]/pieces`): the price is never changed here — a different price difference is said, and the
 * line's price is changed in the lines edit, where prices are changed. Draws nothing for an order with no such line.
 */

interface Combination {
  id: string;
  label: string;
  priceDelta: number;
  available: boolean;
  /** Only for a product with the piece-correction switch ON: the free pieces of this combination, always sent. */
  free?: number;
}
interface PiecesLine {
  id: string;
  productName: string;
  quantity: number;
  freeQuantity: number;
  variantSummary: string | null;
  units: { variantId: string | null; label: string; free: boolean }[];
  variants: { combinations: Combination[] } | null;
}

/** The boxes a line starts from: what the server holds, one per piece (the free ones last). */
const storedBoxes = (l: PiecesLine) => Array.from({ length: l.quantity + l.freeQuantity }, (_, i) => l.units[i]?.variantId ?? '');

/**
 * A RE-READ KEEPS WHAT SHE PICKED (F-06 · A-005). A box she changed and has not saved — it differs from what the card last read for
 * that box — stays as she set it; every box she did not touch takes the stored value (a colleague may have changed it). A line whose
 * piece count changed, or that is gone, starts from the server; a line that was just saved (`savedLineId`) takes its stored boxes.
 */
export function mergePicks(
  fresh: PiecesLine[],
  previous: PiecesLine[],
  draft: Record<string, string[]>,
  savedLineId?: string
): Record<string, string[]> {
  return Object.fromEntries(
    fresh.map((l) => {
      const stored = storedBoxes(l);
      const was = previous.find((p) => p.id === l.id);
      const mine = draft[l.id];
      if (l.id === savedLineId || !was || !mine) return [l.id, stored];
      const wasBoxes = storedBoxes(was);
      if (wasBoxes.length !== stored.length || mine.length !== stored.length) return [l.id, stored];
      return [l.id, stored.map((box, i) => (mine[i] !== wasBoxes[i] ? mine[i] : box))];
    })
  );
}

export function OrderPieces({ orderId, version, canEdit, onSaved }: { orderId: string; version?: number | null; canEdit: boolean; onSaved?: () => void }) {
  const [lines, setLines] = useState<PiecesLine[]>([]);
  // What the card last read, and what she has picked since — the merge needs both when the order is read again.
  const linesRef = useRef<PiecesLine[]>([]);
  const draftRef = useRef<Record<string, string[]>>({});
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  // The newest read wins: a slow older answer must not paint over a newer one.
  const loadSeq = useRef(0);
  const load = useCallback(async (savedLineId?: string) => {
    const seq = ++loadSeq.current;
    try {
      const r = await apiJson<{ lines?: PiecesLine[] }>(`/api/orders/${orderId}/pieces`);
      if (seq !== loadSeq.current) return;
      const got = Array.isArray(r?.lines) ? r.lines : [];
      const merged = mergePicks(got, linesRef.current, draftRef.current, savedLineId);
      linesRef.current = got;
      draftRef.current = merged;
      setLines(got);
      setDraft(merged);
    } catch {
      if (seq !== loadSeq.current) return;
      // A re-read that fails leaves the card as it is (her picks included); only a first read that fails draws nothing.
      if (linesRef.current.length > 0) return;
      draftRef.current = {};
      setLines([]);
    }
  }, [orderId]);

  // Read on arrival, and again when the order's version moves (a save in another card): the picks she has not saved stay.
  useEffect(() => {
    void load();
  }, [load, version]);

  // A DRAFT, FOR THE WINDOW'S DECISIONS (F-01 · A-004): a piece whose box differs from the saved one is not decided over.
  const pieceDirty = lines.some((l) => (draft[l.id] ?? []).some((v, i) => v !== (l.units[i]?.variantId ?? '')));
  useOrderDraft('pieces', { dirty: pieceDirty, label: 'المقاس واللون لكل قطعة' });
  // The lines form is open with a changed count: the units here belong to the SAVED count, so this card waits for «حفظ بيانات الطلب».
  const { countChanged } = useOpenDrafts();

  if (lines.length === 0) return null;
  if (countChanged) {
    return (
      <div className="rounded-lg border border-[var(--sys-border)] p-3 space-y-1">
        <h4 className="text-sm font-bold text-[var(--sys-heading)]">المقاس واللون لكل قطعة</h4>
        <p data-testid="pieces-wait-for-lines" className="text-sm text-[var(--sys-warning)]">احفظ بيانات الطلب أولاً — عدد القطع تغيّر</p>
      </div>
    );
  }

  async function save(line: PiecesLine) {
    const units = draft[line.id] ?? [];
    if (units.some((u) => !u)) {
      setMsg((m) => ({ ...m, [line.id]: { ok: false, text: 'اختر المقاس واللون لكل قطعة.' } }));
      throw new Error('incomplete');
    }
    try {
      const r = await apiJson<{ variantDelta: number }>(`/api/orders/${orderId}/pieces`, { method: 'PUT', body: JSON.stringify({ itemId: line.id, units }) });
      const before = line.units.reduce((n, u) => n + (line.variants?.combinations.find((c) => c.id === u.variantId)?.priceDelta ?? 0), 0);
      setMsg((m) => ({
        ...m,
        [line.id]: {
          ok: true,
          text:
            Math.abs((r?.variantDelta ?? 0) - before) > 1e-9
              ? 'تم الحفظ. فرق السعر بين القطع تغيّر — السعر ما تغيّر تلقائيًا، عدّله من «تعديل» إذا لزم.'
              : 'تم الحفظ',
        },
      }));
      await load(line.id);
      onSaved?.();
    } catch (e) {
      setMsg((m) => ({ ...m, [line.id]: { ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' } }));
      throw e;
    }
  }

  return (
    <div className="rounded-lg border border-[var(--sys-border)] p-3 space-y-3">
      <h4 className="text-sm font-bold text-[var(--sys-heading)]">المقاس واللون لكل قطعة</h4>
      {lines.map((line) => {
        const combos = line.variants?.combinations ?? [];
        const pieces = draft[line.id] ?? [];
        return (
          <div key={line.id} className="space-y-2">
            <p className="text-sm text-[var(--sys-heading)]">
              {line.productName}
              {!line.variantSummary && <span className="ms-2 text-sm font-bold text-[var(--sys-warning)]">لم تُحدَّد القطع بعد</span>}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {pieces.map((value, i) => (
                <Select
                  key={i}
                  label={`القطعة ${i + 1}${i >= line.quantity ? ' (مجانًا)' : ''}`}
                  value={value}
                  disabled={!canEdit}
                  onChange={(e) => {
                    const next = { ...draftRef.current, [line.id]: pieces.map((p, j) => (j === i ? e.target.value : p)) };
                    draftRef.current = next;
                    setDraft(next);
                  }}
                >
                  <option value="">—</option>
                  {combos.map((c) => {
                    // Switch ON (the door sends `free`): a combination with nothing free is not offered — except the one this piece
                    // already carries, so the order still reads — and every one offered says how many are free. OFF: as ever.
                    if (c.free !== undefined && c.free <= 0 && c.id !== value) return null;
                    return (
                      <option key={c.id} value={c.id} disabled={!c.available && c.id !== value}>
                        {c.label}
                        {c.priceDelta ? ` (${c.priceDelta > 0 ? '+' : ''}${c.priceDelta})` : ''}
                        {c.free !== undefined ? ` — متاح ${c.free}` : !c.available ? ' — نفدت' : ''}
                      </option>
                    );
                  })}
                </Select>
              ))}
            </div>
            {canEdit && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => save(line)}>
                  حفظ القطع
                </Button>
                {msg[line.id] && (
                  <span className={`text-sm ${msg[line.id].ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg[line.id].text}</span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
