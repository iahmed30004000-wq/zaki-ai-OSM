'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';
import {
  PRODUCT_SOLD_OUT_AR, SAME_AS_PREVIOUS_AR, SOLD_OUT_WORD, copyPrevious, countLeft, pick, resizeRows, rowsToUnits, soldOutEntirely, unitsToRows, valueIsShut,
  type PieceCombo, type PieceRow,
} from '@/lib/piece-rows';
import { SaveLine } from './SaveLine';
import type { SaveResult } from '../InlineOrderEdit';

/**
 * القطع — ONE ROW PER PIECE, free pieces included (card v2, Part 5). It EXTENDS the door and the picker that already exist (`/api/orders/[id]/pieces`, which hides what is gone and writes
 * the pieces only — never a price); it does not write a second one. Inside a row the options come in the product's own order, the next one appearing after the previous is picked; every
 * value says how many are left, a value at 0 is shut, struck through and says «نفد»; rows 2 and on have «مثل اللي قبلها». When every piece of a line is chosen the line is saved at once.
 * A product without variants draws nothing. Nothing is reserved before «أكّدت», as today.
 */
interface Option {
  id: string;
  name: string;
  values: { id: string; label: string; swatch: string | null }[];
}
interface PiecesLine {
  id: string;
  productName: string;
  quantity: number;
  freeQuantity: number;
  units: { variantId: string | null; label: string; free: boolean }[];
  free?: Record<string, number>;
  variants: { options: Option[]; combinations: { id: string; values: string[] }[] } | null;
}

export function PiecesField({ orderId, onSaved }: { orderId: string; onSaved?: () => void }) {
  const [lines, setLines] = useState<PiecesLine[]>([]);
  const [rows, setRows] = useState<Record<string, PieceRow[]>>({});
  const [said, setSaid] = useState<Record<string, SaveResult>>({});
  const loaded = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ lines?: PiecesLine[] }>(`/api/orders/${orderId}/pieces`);
      const got = (Array.isArray(r?.lines) ? r.lines : []).filter((l) => l.variants && l.variants.options.length > 0);
      setLines(got);
      setRows((prev) => {
        const next: Record<string, PieceRow[]> = {};
        for (const l of got) {
          const n = l.variants!.options.length;
          const combos = l.variants!.combinations;
          const have = unitsToRows(combos, n, Array.from({ length: l.quantity + l.freeQuantity }, (_, i) => l.units[i]?.variantId ?? null));
          // The picks she is in the middle of are kept; a changed offer changes only the number of rows.
          next[l.id] = loaded.current && prev[l.id] ? resizeRows(prev[l.id], n, l.quantity + l.freeQuantity) : have;
        }
        return next;
      });
      loaded.current = true;
    } catch {
      setLines([]);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (lines.length === 0) return null;

  const change = async (line: PiecesLine, next: PieceRow[]) => {
    setRows((r) => ({ ...r, [line.id]: next }));
    const units = rowsToUnits(line.variants!.combinations, next);
    if (!units) return;
    try {
      await apiJson(`/api/orders/${orderId}/pieces`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: line.id, units }),
      });
      setSaid((s) => ({ ...s, [line.id]: { ok: true } }));
      onSaved?.();
      void load();
    } catch (e) {
      setSaid((s) => ({ ...s, [line.id]: { ok: false, message: e instanceof Error ? e.message : undefined } }));
    }
  };

  return (
    <div data-field="PIECES" className="space-y-4">
      {lines.map((line) => {
        const options = line.variants!.options;
        const combos: PieceCombo[] = line.variants!.combinations.map((c) => ({ id: c.id, values: c.values }));
        const free = line.free ?? {};
        const lineRows = rows[line.id] ?? [];
        const paid = line.quantity;
        const gone = soldOutEntirely(combos, free, options[0].values.map((v) => v.id));
        return (
          <section key={line.id} className="space-y-2">
            {lines.length > 1 && <h4 className="text-sm font-semibold text-[var(--sys-heading)]">{line.productName}</h4>}
            {gone && <p className="text-note text-[var(--sys-destructive)]">{PRODUCT_SOLD_OUT_AR}</p>}
            {lineRows.map((row, ri) => (
              <fieldset key={ri} data-piece-row className="space-y-2 rounded-lg border border-[var(--sys-border)] p-2">
                <legend className="px-1 text-note font-medium text-[var(--sys-heading)]">
                  القطعة {ri + 1}
                  {ri >= paid ? ' (مجانًا)' : ''}
                </legend>
                {options.map((opt, oi) => {
                  const shown = oi === 0 || row[oi - 1] !== null;
                  if (!shown) return null;
                  return (
                    <div key={opt.id} className="space-y-1">
                      <p className="text-note text-[var(--sys-muted-foreground)]">{opt.name}</p>
                      <div className="flex flex-wrap gap-2">
                        {opt.values.map((v) => {
                          const left = countLeft(combos, free, lineRows, ri, oi, v.id);
                          const shut = valueIsShut(combos, free, lineRows, ri, oi, v.id);
                          const chosen = row[oi] === v.id;
                          return (
                            <Button
                              key={v.id}
                              type="button"
                              variant={chosen ? 'primary' : 'secondary'}
                              disabled={shut}
                              aria-pressed={chosen}
                              onClick={() => void change(line, lineRows.map((r, i) => (i === ri ? pick(r, oi, v.id) : r)))}
                              className={shut ? 'line-through' : undefined}
                            >
                              {v.swatch && <span aria-hidden className="inline-block h-4 w-4 rounded-full border border-[var(--sys-border)]" style={{ background: v.swatch }} />}
                              {v.label}
                              <span className="text-note">{shut ? ` · ${SOLD_OUT_WORD}` : ` · ${left}`}</span>
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {ri > 0 && (
                  <Button type="button" variant="quiet" onClick={() => void change(line, lineRows.map((r, i) => (i === ri ? copyPrevious(combos, free, lineRows, ri) : r)))}>
                    {SAME_AS_PREVIOUS_AR}
                  </Button>
                )}
              </fieldset>
            ))}
            <SaveLine said={said[line.id] ?? null} />
          </section>
        );
      })}
    </div>
  );
}
