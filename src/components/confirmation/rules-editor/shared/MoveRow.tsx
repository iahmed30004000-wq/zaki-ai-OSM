'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { MOVE_NOUN } from '@/lib/confirmation-center/rules-engine/move-chains';
import { SHARED, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';

export type MoveHop = { from: BucketKey | ''; to: BucketKey | '' };

/**
 * «نقل بين السلال» (RE5b-3) — the hops of a rule: «من [لا رد] لـ[المؤجّل]». Several hops (in one rule or in several) make a chain; the whole chain is said under the row in plain Arabic
 * (`chainsAr`, read from the ONE chain function — this row only draws what it is given). Only the shared buckets are offered. A loop is refused by the door with its own sentence.
 */
export function MoveRow({ moves, onAdd, onSet, onRemove, chainsAr, disabled = false }: { moves: readonly MoveHop[]; onAdd: () => void; onSet: (index: number, from: BucketKey | '', to: BucketKey | '') => void; onRemove: (index: number) => void; chainsAr: readonly string[]; disabled?: boolean }) {
  const options = SHARED.map((b) => (
    <option key={b} value={b}>
      {MOVE_NOUN[b]}
    </option>
  ));
  return (
    <div className="zre-bld-moves" data-moves>
      {moves.map((m, i) => (
        <div className="zre-bld-row" key={i} data-move={i}>
          <label className="zre-bld-edit">
            من
            <select className="zre-bld-input" aria-label="ينقل من سلة" disabled={disabled} value={m.from} onChange={(e) => onSet(i, e.target.value as BucketKey | '', m.to)}>
              <option value="">اختاري…</option>
              {options}
            </select>
          </label>
          <label className="zre-bld-edit">
            لـ
            <select className="zre-bld-input" aria-label="ينقل لسلة" disabled={disabled} value={m.to} onChange={(e) => onSet(i, m.from, e.target.value as BucketKey | '')}>
              <option value="">اختاري…</option>
              {options}
            </select>
          </label>
          <Button size="sm" variant="secondary" disabled={disabled} aria-label="شيلي النقل" onClick={() => onRemove(i)}>
            شيلي
          </Button>
        </div>
      ))}
      {chainsAr.map((c) => (
        <p key={c} className="zre-bld-hint" data-move-chain>
          {c}
        </p>
      ))}
      <Button size="sm" variant="secondary" disabled={disabled} onClick={onAdd}>
        زيدي نقل
      </Button>
    </div>
  );
}
