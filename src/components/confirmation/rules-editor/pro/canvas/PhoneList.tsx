'use client';

import React from 'react';
import { RiAlertLine } from '@remixicon/react';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { ViewAction, ViewState } from '../model';
import { clickActions } from './pointer';
import { Pressable } from './Pressable';
import { BUCKET_AR, NO_SEATS_AR, OFF_AR, ONE_OFF_AR, seatLabel } from './text';
import { bucketOf, rulesOfSeat, worstOf } from './world';
import { describeRule } from '../../simple/model/describe';

/**
 * THE PHONE'S CANVAS (RE4c): lanes become stacked cards — one card per seat, her rules as rows. Selecting a row selects the rule, through the same `pro/model` selection the canvas feeds. Nothing is
 * desktop-only: every rule a seat holds is here, with the bucket it pulls, «عابرة» and «مطفية» in words, and the engine's sentence under a row a conflict names.
 */
export function PhoneList({ document, seats, view, dispatch, conflicts, names }: { document: EngineDocument; seats: readonly EngineDeskAgent[]; view: ViewState; dispatch: (a: ViewAction) => void; conflicts: readonly EngineConflict[]; names?: Readonly<Record<string, string>> }) {
  if (seats.length === 0) return <p className="zre-cv-empty" role="status" data-canvas-empty>{NO_SEATS_AR}</p>;
  const selected = new Set(view.selection.flatMap((i) => (i.kind === 'RULE' ? [i.id] : [])));
  return (
    <ul className="zre-cards" aria-label="الموظفات وقواعدهن" data-phone-list>
      {seats.map((seat, i) => {
        const rules = rulesOfSeat(document, seat);
        return (
          <li key={seat.id} className="zre-card" data-seat={seat.id}>
            <h3 className="zre-card-title">{seatLabel(seat.id, i + 1, names)}</h3>
            {rules.length === 0 ? (
              <p className="zre-card-none">ما إلها قواعد</p>
            ) : (
              <ul className="zre-card-rows">
                {rules.map((r) => {
                  const mine = conflicts.filter((c) => c.ruleIds.includes(r.id) && (c.agentIds.length === 0 || c.agentIds.includes(seat.id)));
                  const mark = worstOf(mine);
                  return (
                    <li key={r.id}>
                      <Pressable className="zre-row" pressed={selected.has(r.id)} data-rule={r.id} data-bucket={bucketOf(r)} data-mark={mark ?? undefined} data-off={r.enabled ? undefined : ''} aria-label={`${r.nameAr} — ${describeRule(r)}${mine.length > 0 ? ` — ${mine.map((c) => c.messageAr).join(' — ')}` : ''}`} onPress={(additive) => clickActions({ ruleId: r.id }, additive).forEach(dispatch)}>
                        <span className="zre-row-name">{r.nameAr}</span>
                        <span className="zre-row-meta">
                          {BUCKET_AR[bucketOf(r)]}
                          {r.oneOff ? ` · ${ONE_OFF_AR}` : ''}
                          {r.enabled ? '' : ` · ${OFF_AR}`}
                        </span>
                        {mine.map((c) => (
                          <span key={c.key} className="zre-row-conflict">
                            <RiAlertLine aria-hidden className="h-4 w-4 shrink-0" />
                            {c.messageAr}
                          </span>
                        ))}
                      </Pressable>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
