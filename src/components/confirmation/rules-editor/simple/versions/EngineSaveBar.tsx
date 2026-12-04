'use client';

import React, { useState } from 'react';
import { RiAlertLine, RiCheckLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { arDateTime } from '@/lib/format';
import type { EngineEditor } from '../state';
import { CHECKING_AR, CHECK_FAILED_AR, conflictCountAr } from './conflictsText';

/**
 * THE SAVE BAR OF THE NEW EDITOR (RE3c1) — region «حفظ المحرك». It is drawn ONLY while the draft is dirty or a refusal is on screen (A0c: nothing decorative — no empty bar), and only for
 * someone who may edit. Live count «ما في تعارض» / «N تعارضات — اكبس لتشوفهم» (the click lists them, each ONE sentence of the engine naming both sides); «إيمتى بتسري»; «احفظ», shut while any
 * error stands, while the server's check is on its way or did not come, and while busy; «تراجع عن التعديل» throws the draft away. Undo / redo are keyboard shortcuts (`useUndoShortcuts`), not buttons.
 */
export function EngineSaveBar({ editor }: { editor: EngineEditor }) {
  const [open, setOpen] = useState(false);
  const { snapshot, canEdit, dirty, error, conflicts, checking, checkFailed, busy, when } = editor;
  if (!snapshot || !canEdit || (!dirty && !error)) return null;
  const blocked = conflicts.length > 0 || checking || checkFailed || !dirty || busy;
  return (
    <div className="zre-save" role="region" aria-label="حفظ المحرك" data-engine-save-bar>
      {error && (
        <p className="zre-save-error" role="alert" data-save-error>
          <RiAlertLine aria-hidden className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      {dirty && (
        <>
          {checking ? (
            <p className="zre-save-quiet">{CHECKING_AR}</p>
          ) : checkFailed ? (
            <p className="zre-save-error">{CHECK_FAILED_AR}</p>
          ) : conflicts.length === 0 ? (
            <p className="zre-save-ok" data-no-conflicts>
              <RiCheckLine aria-hidden className="h-4 w-4 shrink-0" />
              {conflictCountAr(0)}
            </p>
          ) : (
            <Button variant="quiet" className="zre-save-count" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-conflict-count>
              {conflictCountAr(conflicts.length)}
            </Button>
          )}
          {open && conflicts.length > 0 && (
            <ul className="zre-conflicts" data-conflicts>
              {conflicts.map((c) => (
                <li key={c.key} data-conflict={c.code}>
                  {c.messageAr}
                </li>
              ))}
            </ul>
          )}
          <div className="zre-save-row">
            <Segmented
              aria-label="إيمتى بتسري"
              value={when}
              onChange={(v) => editor.setWhen(v === 'NOW' ? 'NOW' : 'NEXT_WORK_START')}
              options={[
                { value: 'NEXT_WORK_START', label: 'من بداية الدوام الجاي' },
                { value: 'NOW', label: 'هلق' },
              ]}
            />
            <Button disabled={blocked} onClick={() => void editor.save(when)}>
              احفظ
            </Button>
            <Button variant="secondary" disabled={busy} onClick={editor.discard}>
              تراجع عن التعديل
            </Button>
          </div>
          {when === 'NEXT_WORK_START' && <p className="zre-save-quiet">{`بتسري ${arDateTime(snapshot.nextWorkStart)}`}</p>}
        </>
      )}
    </div>
  );
}
