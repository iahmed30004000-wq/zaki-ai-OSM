'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { describeChange } from '@/lib/confirmation-center/rules-engine/storage';
import { arDateTime } from '@/lib/format';
import type { EngineEditor } from '../state';

export const NO_RULE_CHANGE_AR = 'ما تغيّرت القواعد (تغيّر إعداد ثاني بالمحرك)';

/**
 * «النسخ السابقة» (RE3c1). Each kept version, newest first, with what changed between it and the one AFTER it (the engine's own `describeChange` sentences), when it was replaced, and
 * «رجّع هالنسخة» — a NEW version made of it, the engine's switch never moved. While a change waits for its moment its row says so and offers «إلغاء التعديل المعلّق». No person is named:
 * the door gives a version only the id of who saved it, and an id is not shown. Drawn only when there is a version or a waiting change; the buttons only for someone who may edit.
 */
export function VersionsPanel({ editor }: { editor: EngineEditor }) {
  const { snapshot, canEdit, busy } = editor;
  if (!snapshot || (snapshot.previous.length === 0 && !snapshot.pending)) return null;
  const { previous, pending } = snapshot;
  const after = (v: number) => (v === 0 ? (pending?.document ?? snapshot.document) : previous[v - 1].document);
  return (
    <div id="zre-versions" className="zre-versions" role="region" aria-label="النسخ السابقة" data-versions-panel>
      <h3 className="zre-versions-title">النسخ السابقة</h3>
      {pending && (
        <div className="zre-version" data-version-pending>
          <p className="zre-version-line">{`تعديل معلّق — بيسري ${arDateTime(pending.effectiveAt)}`}</p>
          {canEdit && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void editor.cancelPending()}>
              إلغاء التعديل المعلّق
            </Button>
          )}
        </div>
      )}
      <ol className="zre-version-list">
        {previous.map((p) => {
          const said = describeChange(p.document, after(p.version));
          return (
            <li key={p.version} className="zre-version" data-version={p.version}>
              <div className="zre-version-text">
                <p className="zre-version-when">{`اتبدّلت ${arDateTime(p.replacedAt)}`}</p>
                <p className="zre-version-line">{said.length > 0 ? said.join('، ') : NO_RULE_CHANGE_AR}</p>
              </div>
              {canEdit && (
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void editor.revertTo(p.version)}>
                  رجّع هالنسخة
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
