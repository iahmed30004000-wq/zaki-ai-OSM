'use client';

import React from 'react';
import { RiDeleteBinLine, RiEyeLine, RiEyeOffLine, RiLockLine, RiLockUnlockLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { useConfirm } from '@/components/ui/Confirm';
import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { BLEND_MODE_AR, type BlendMode } from '@/lib/confirmation-center/rules-engine/registry';
import { formChange, BLEND_OPTIONS, blendChange, layerGroups, lockChange, planOrderChange, switchChange, type LayerGroup, type LayerRow } from './model';
import { ReorderList, type ReorderItem } from '../../simple/order/ReorderList';
import { BUCKET_SHORT_AR } from '../../simple/views/words';

export const NO_RULES_LAYERS_AR = 'ما في قواعد بعد — أول قاعدة بتظهر هون كطبقة.';
const ORDER_HINT_AR = 'الأعلى هو الأقوى';
export const REMOVE_PLAN_CONFIRM_AR = (nameAr: string) => ({ title: `حذف الخطة «${nameAr}»؟`, body: 'بتنحذف الخطة نفسها بس — ما بنحذف ولا بنشغّل أي قاعدة. وإذا لسا فيها قواعد أو هي الشغّالة بنقلك ليش ما بتنحذف.' });

function Row({ row, doc, selected, canEdit, act, onSelect }: { row: LayerRow; doc: EngineDocument; selected: boolean; canEdit: boolean; act: (c: EngineChange) => void; onSelect: (ruleId: string) => void }) {
  const frozen = row.locked;
  const rule = doc.rules.find((r) => r.id === row.ruleId);
  const none = () => {
    if (!rule) return;
    const change = formChange(rule, { type: 'NONE', none: !row.none });
    if (change) act(change);
  };
  return (
    <div className="zre-layer" data-layer-row={row.ruleId} data-selected={selected || undefined} data-locked={row.locked || undefined} data-off={!row.enabled || undefined}>
      {canEdit ? (
        <IconButton variant="quiet" size="sm" label={`${row.enabled ? 'طفّي' : 'شغّلي'} «${row.nameAr}»`} aria-pressed={row.enabled} disabled={frozen} data-layer-eye onClick={() => act(switchChange(row.ruleId, !row.enabled))}>
          {row.enabled ? <RiEyeLine aria-hidden /> : <RiEyeOffLine aria-hidden />}
        </IconButton>
      ) : (
        <span className="zre-layer-state" role="img" aria-label={row.enabled ? 'شغّالة' : 'مطفية'}>
          {row.enabled ? <RiEyeLine aria-hidden /> : <RiEyeOffLine aria-hidden />}
        </span>
      )}
      <div className="zre-layer-name">
        <Button variant="quiet" size="sm" className="zre-layer-text" aria-pressed={selected} onClick={() => onSelect(row.ruleId)}>
          {row.nameAr}
        </Button>
        {row.buckets.length > 0 && (
          <span className="zre-layer-chips">
            {row.buckets.map((b) => (
              <span key={b} className="zre-chip">
                {BUCKET_SHORT_AR[b]}
              </span>
            ))}
          </span>
        )}
      </div>
      {canEdit ? (
        <>
          <select className="zre-layer-blend" aria-label={`طريقة دمج «${row.nameAr}»`} value={row.blend} disabled={frozen} data-layer-blend onChange={(e) => act(blendChange(row.ruleId, e.target.value as BlendMode))}>
            {BLEND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.labelAr}
              </option>
            ))}
          </select>
          {row.hasPull && (
            <Button variant="quiet" size="sm" className="zre-layer-none" aria-pressed={row.none} disabled={frozen} data-layer-none onClick={none}>
              بلا
            </Button>
          )}
          <IconButton variant="quiet" size="sm" label={`${row.locked ? 'فكّي قفل' : 'اقفلي'} «${row.nameAr}»`} aria-pressed={row.locked} data-layer-lock onClick={() => act(lockChange(row.ruleId, !row.locked))}>
            {row.locked ? <RiLockLine aria-hidden /> : <RiLockUnlockLine aria-hidden />}
          </IconButton>
        </>
      ) : (
        <>
          <span className="zre-layer-blend-text">{BLEND_MODE_AR[row.blend]}</span>
          {row.none && <span className="zre-chip">بلا</span>}
          {row.locked && (
            <span className="zre-layer-state" role="img" aria-label="مقفولة">
              <RiLockLine aria-hidden />
            </span>
          )}
        </>
      )}
    </div>
  );
}

/**
 * «الطبقات» (RE4d): every rule of the draft as a layer, grouped by plan, the strongest on top. The eye is the rule's on / off, the lock stops its own settings (the lock itself stays free, to open it
 * again), the picker is its blend mode, «بلا» puts its ordering aside; dragging a row inside a plan is the plan's order. All of it is the engine's `apply`; a refusal is said by the dock. Someone who may
 * only read sees the same rows with the state in words and no control.
 */
export function LayersPanel({ doc, selectedRuleIds, canEdit, act, onSelect }: { doc: EngineDocument; selectedRuleIds: ReadonlySet<string>; canEdit: boolean; act: (c: EngineChange) => void; onSelect: (ruleId: string) => void }) {
  const confirm = useConfirm();
  const groups: LayerGroup[] = layerGroups(doc);
  const removePlan = async (planId: string, nameAr: string) => {
    if (await confirm({ ...REMOVE_PLAN_CONFIRM_AR(nameAr), confirmLabel: 'احذفي الخطة', tone: 'danger' })) act({ kind: 'REMOVE_PLAN', planId });
  };
  if (groups.length === 0) return <p className="zre-panel-note">{NO_RULES_LAYERS_AR}</p>;
  const showTitles = doc.plans.length > 0;
  return (
    <div className="zre-layers" data-layers>
      {groups.map((g) => {
        const items: ReorderItem[] = g.rows.map((row) => ({
          id: row.ruleId,
          label: row.nameAr,
          mark: { 'data-rule-row': row.ruleId },
          children: <Row row={row} doc={doc} selected={selectedRuleIds.has(row.ruleId)} canEdit={canEdit} act={act} onSelect={onSelect} />,
        }));
        return (
          <section key={g.key} className="zre-layer-group" data-layer-group={g.planId ?? '-'}>
            {showTitles && (
              <h4 className="zre-layer-group-title">
                {g.titleAr}
                {g.planId && g.rows.length > 1 && <span className="zre-layer-hint">{ORDER_HINT_AR}</span>}
                {canEdit && g.planId && (
                  <IconButton variant="quiet" size="sm" label={`احذفي الخطة «${g.titleAr}»`} data-plan-remove={g.planId} onClick={() => void removePlan(g.planId as string, g.titleAr)}>
                    <RiDeleteBinLine aria-hidden />
                  </IconButton>
                )}
              </h4>
            )}
            <ReorderList
              items={items}
              canEdit={canEdit && g.planId !== null}
              onMove={(from, to) => {
                const change = g.planId ? planOrderChange(doc, g.planId, from, to) : null;
                if (change) act(change);
              }}
            />
          </section>
        );
      })}
    </div>
  );
}

