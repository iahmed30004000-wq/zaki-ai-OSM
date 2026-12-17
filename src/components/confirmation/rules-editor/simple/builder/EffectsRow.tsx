'use client';

import React from 'react';
import { RiArrowDownLine, RiArrowUpLine, RiCloseLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { Action, CycleSlot } from '@/lib/confirmation-center/rules-engine/model';
import { BUCKETS, bucketByKey, type ActionDef, type BlendMode, type ParamDef } from '@/lib/confirmation-center/rules-engine/registry';
import { Chip } from './Chip';
import { EFFECT_BLEND_AR } from './words';
import { blankEffect, effectFits, effectOf, effectOffers, moveValue, offeredValues, setParam, setSlot, toggleValue } from './model';
import { blurOnWheel } from '@/components/ui/Input';

const num = (v: string): number => (v === '' ? NaN : Number(v));
const BUCKET_KEYS = BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key as string);
const bucketName = (k: string): string => bucketByKey(k)?.labelAr ?? k;
const valueName = (p: ParamDef, v: string): string => p.valueLabelsAr?.[v] ?? v;

/** The lanes of a cycle: a name, a basket, how many in its turn — as the owner's own rows. A lane's condition (if the rule has one) rides along untouched. */
function SlotsField({ def, value, onChange }: { def: ParamDef; value: unknown; onChange: (v: CycleSlot[]) => void }) {
  const slots = Array.isArray(value) ? (value as CycleSlot[]) : [];
  return (
    <div className="zre-bld-lanes" data-lanes>
      {slots.map((s, i) => (
        <div key={i} className="zre-bld-lane" data-lane={i}>
          <input className="zre-bld-input" maxLength={60} aria-label={`اسم المسار ${i + 1}`} placeholder="اسم المسار" value={s.nameAr} onChange={(e) => onChange(setSlot(slots, i, { ...s, nameAr: e.target.value }))} />
          <select className="zre-bld-input" aria-label={`سلة المسار ${i + 1}`} value={s.bucket} onChange={(e) => onChange(setSlot(slots, i, { ...s, bucket: e.target.value as CycleSlot['bucket'] }))}>
            {BUCKET_KEYS.map((k) => (
              <option key={k} value={k}>
                {bucketName(k)}
              </option>
            ))}
          </select>
          <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" inputMode="numeric" min={1} aria-label={`عدد طلبات المسار ${i + 1}`} value={Number.isFinite(s.take) ? s.take : ''} onChange={(e) => onChange(setSlot(slots, i, { ...s, take: num(e.target.value) }))} />
          {slots.length > 1 && (
            <IconButton label={`شيل المسار ${i + 1}`} size="sm" onClick={() => onChange(setSlot(slots, i, null))}>
              <RiCloseLine aria-hidden />
            </IconButton>
          )}
        </div>
      ))}
      {slots.length < (def.max ?? 8) && (
        <Button size="sm" variant="secondary" onClick={() => onChange([...slots, { nameAr: '', bucket: (slots[slots.length - 1]?.bucket ?? BUCKET_KEYS[0]) as CycleSlot['bucket'], take: 1 }])}>
          مسار كمان
        </Button>
      )}
    </div>
  );
}

/** An ordered list whose values the registry names («قايمتها · اللي رجع · البنك»): the chosen ones in their order with up / down, the rest as chips to add. */
function OrderedField({ def, label, value, onChange }: { def: ParamDef; label: string; value: unknown; onChange: (v: string[]) => void }) {
  const chosen = Array.isArray(value) ? (value as string[]) : [];
  const all = offeredValues(def, BUCKET_KEYS);
  return (
    <div className="zre-bld-ordered" role="group" aria-label={label} data-ordered={def.key}>
      {chosen.map((v, i) => (
        <span key={v} className="zre-bld-lane" data-value={v}>
          <span className="zre-bld-lane-name">
            {i + 1}. {valueName(def, v)}
          </span>
          <IconButton label={`قدّم ${valueName(def, v)}`} size="sm" disabled={i === 0} onClick={() => onChange(moveValue(chosen, i, -1))}>
            <RiArrowUpLine aria-hidden />
          </IconButton>
          <IconButton label={`أخّر ${valueName(def, v)}`} size="sm" disabled={i === chosen.length - 1} onClick={() => onChange(moveValue(chosen, i, 1))}>
            <RiArrowDownLine aria-hidden />
          </IconButton>
          <IconButton label={`شيل ${valueName(def, v)}`} size="sm" onClick={() => onChange(toggleValue(chosen, v))}>
            <RiCloseLine aria-hidden />
          </IconButton>
        </span>
      ))}
      {all.filter((v) => !chosen.includes(v)).map((v) => (
        <Chip key={v} on={false} label={`زيد ${valueName(def, v)}`} onClick={() => onChange(toggleValue(chosen, v))}>
          + {valueName(def, v)}
        </Chip>
      ))}
    </div>
  );
}

function ParamField({ action, def, onChange }: { action: Action; def: ParamDef; onChange: (v: unknown) => void }) {
  const value = action[def.key];
  const name = def.labelAr;
  switch (def.kind) {
    case 'int':
      return <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" inputMode="numeric" min={def.min} max={def.max} aria-label={name} value={typeof value === 'number' && Number.isFinite(value) ? value : ''} onChange={(e) => onChange(num(e.target.value))} />;
    case 'bool':
      return <Chip on={value === true} label={name} onClick={() => onChange(value !== true)} />;
    case 'text':
      return <input className="zre-bld-input" maxLength={def.max} aria-label={name} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />;
    case 'enum':
      return (
        <select className="zre-bld-input" aria-label={name} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}>
          {(def.values ?? []).map((v) => (
            <option key={v} value={v}>
              {valueName(def, v)}
            </option>
          ))}
        </select>
      );
    case 'bucket':
      return (
        <select className="zre-bld-input" aria-label={name} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}>
          {offeredValues(def, BUCKET_KEYS).map((k) => (
            <option key={k} value={k}>
              {bucketName(k)}
            </option>
          ))}
        </select>
      );
    case 'textList':
      return <OrderedField def={def} label={name} value={value} onChange={onChange} />;
    case 'slots':
      return <SlotsField def={def} value={value} onChange={onChange} />;
    default:
      return null;
  }
}

/**
 * THE EFFECTS ROW (P6b-3): what a pull rule can also DO beyond pulling — the cycle's lanes, where a win-back basket is fed from, the twins following the pull, a postpone. Which effects exist, their
 * parameters, words and limits are the registry's (`effectOffers`); the row only draws them by kind. An effect that does not go with the rule's blend is greyed with the reason. Switching one on
 * adds it to the rule with a first value for every parameter; the engine's own sentence then says what is still missing, and the Save stays shut until it is whole.
 */
export function EffectsRow({ then, blend, onChange }: { then: readonly Action[]; blend: BlendMode; onChange: (key: string, action: Action | null) => void }) {
  const offers: ActionDef[] = effectOffers();
  return (
    <div className="zre-bld-effects" data-effects>
      {offers.map((def) => {
        const action = effectOf(then, def.key);
        const fits = effectFits(def, blend);
        return (
          <div key={def.key} className="zre-bld-effect" data-effect={def.key}>
            <Chip on={action !== undefined} label={def.labelAr} blockedAr={fits || action ? null : EFFECT_BLEND_AR} onClick={() => onChange(def.key, action ? null : blankEffect(def, BUCKET_KEYS))} />
            {action && (
              <div className="zre-bld-effect-params">
                {def.params.map((p) => (
                  <div key={p.key} className="zre-bld-effect-param" data-param={p.key}>
                    {p.kind !== 'bool' && p.kind !== 'slots' && <span className="zre-bld-effect-label">{p.labelAr}</span>}
                    <ParamField action={action} def={p} onChange={(v) => onChange(def.key, setParam(action, p.key, v))} />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
