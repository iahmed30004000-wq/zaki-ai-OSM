'use client';

import React from 'react';
import { RiCloseLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Switch } from '@/components/ui/Switch';
import { sortPieceByKey, type ParamDef, type SortPieceKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { StackPiece } from '@/lib/confirmation-center/rules-engine/model';
import { ReorderList, type ReorderItem } from '../order/ReorderList';
import { pieceOffers } from '../model';
import { pieceLabelOf } from '../model/stack';
import type { RuleForm } from '../model';
import type { BuilderAction } from './model';
import { blurOnWheel } from '@/components/ui/Input';

/** «بلا»: the picker's explicit choice of no ordering. */
export const NONE_AR = 'بلا (بدون ترتيب)';
const NONE_VALUE = '__none';
const ADD_AR = 'أضف قطعة ترتيب';

type Range = { from: number; to: number };
const num = (v: string): number => (v === '' ? NaN : Number(v));

function ParamField({ piece, def, value, onChange }: { piece: SortPieceKey; def: ParamDef; value: unknown; onChange: (v: unknown) => void }) {
  const name = `${pieceLabelOf(piece)} — ${def.labelAr}`;
  if (def.kind === 'time') return <input className="zre-bld-input" type="time" aria-label={name} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />;
  if (def.kind === 'int') return <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" inputMode="numeric" min={def.min} max={def.max} aria-label={name} value={typeof value === 'number' ? value : ''} onChange={(e) => onChange(num(e.target.value))} />;
  if (def.kind === 'ranges') {
    const ranges = Array.isArray(value) ? (value as Range[]) : [];
    const set = (i: number, patch: Partial<Range>) => onChange(ranges.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    return (
      <span className="zre-bld-ranges">
        {ranges.map((r, i) => (
          <span key={i} className="zre-bld-range">
            <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" aria-label={`${name} ${i + 1} — من`} value={r.from} onChange={(e) => set(i, { from: num(e.target.value) })} />
            <span aria-hidden>–</span>
            <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" aria-label={`${name} ${i + 1} — لـ`} value={r.to} onChange={(e) => set(i, { to: num(e.target.value) })} />
            {ranges.length > 1 && (
              <IconButton label={`شيل النطاق ${i + 1}`} size="sm" onClick={() => onChange(ranges.filter((_, j) => j !== i))}>
                <RiCloseLine aria-hidden />
              </IconButton>
            )}
          </span>
        ))}
        {ranges.length < (def.max ?? 20) && (
          <Button size="sm" variant="secondary" onClick={() => onChange([...ranges, { from: 0, to: 0 }])}>
            نطاق كمان
          </Button>
        )}
      </span>
    );
  }
  return null; // the sources have their own place: «ترتيب المصدر»
}

function PieceRow({ piece, index, dispatch }: { piece: StackPiece; index: number; dispatch: (a: BuilderAction) => void }) {
  const def = sortPieceByKey(piece.piece);
  const label = pieceLabelOf(piece.piece);
  return (
    <div className="zre-bld-piece" data-on={piece.on ? '' : undefined}>
      <span className="zre-bld-num-badge" aria-hidden>
        {index + 1}
      </span>
      <span className="zre-bld-piece-name">{label}</span>
      <span className="zre-bld-piece-params">
        {def?.params.map((p) => (
          <ParamField key={p.key} piece={piece.piece} def={p} value={piece.params[p.key]} onChange={(v) => dispatch({ type: 'PIECE_PARAMS', piece: piece.piece, params: { ...piece.params, [p.key]: v } })} />
        ))}
      </span>
      <Switch checked={piece.on} aria-label={`${label}: شغّال`} onChange={(on) => dispatch({ type: 'PIECE_ON', piece: piece.piece, on })} />
      <IconButton label={`شيل ${label} من الترتيب`} size="sm" onClick={() => dispatch({ type: 'REMOVE_PIECE', piece: piece.piece })}>
        <RiCloseLine aria-hidden />
      </IconButton>
    </div>
  );
}

/** THE ORDERING STACK: drag rows (grip, number, settings, an on/off switch that keeps the settings), the picker that always holds «بلا», Alt+↑/↓ on a focused grip. */
export function StackRows({ form, dispatch }: { form: RuleForm; dispatch: (a: BuilderAction) => void }) {
  const { stack } = form;
  const offers = pieceOffers(form.buckets, stack).filter((o) => !o.present);
  const items = stack.pieces.map<ReorderItem>((p, i) => ({ id: p.piece, label: pieceLabelOf(p.piece), mark: { 'data-piece': p.piece }, children: <PieceRow piece={p} index={i} dispatch={dispatch} /> }));
  return (
    <div className="zre-bld-stack" data-stack>
      {stack.none ? (
        <p className="zre-bld-hint" data-stack-none>
          الترتيب: بلا — ما في ترتيب إضافي.{' '}
          <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'NONE', none: false })}>
            رجّع الترتيب
          </Button>
        </p>
      ) : (
        <>
          {items.length === 0 && <p className="zre-bld-hint">من غير ترتيب بنمشي متل اليوم: الأقدم أول.</p>}
          <ReorderList canEdit items={items} onMove={(from, to) => dispatch({ type: 'REORDER_STACK', from, to })} />
        </>
      )}
      <select
        className="zre-bld-input zre-bld-picker"
        aria-label={ADD_AR}
        value=""
        onChange={(e) => {
          const v = e.target.value;
          if (v === NONE_VALUE) dispatch({ type: 'NONE', none: true });
          else if (v !== '') dispatch({ type: 'ADD_PIECE', piece: v as SortPieceKey });
        }}
      >
        <option value="">{ADD_AR}…</option>
        {offers.map((o) => (
          <option key={o.piece} value={o.piece}>
            {o.labelAr}
          </option>
        ))}
        <option value={NONE_VALUE}>{NONE_AR}</option>
      </select>
    </div>
  );
}
