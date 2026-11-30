'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import type { CenterConflict } from '@/lib/confirmation-center/conflicts';
import { arDateTime } from '@/lib/format';

export const NO_CONFLICTS = 'ما في تعارض.';
export const NOTHING_CHANGED = 'ما في تعديل.';
export const CHECKING = 'عم نفحص التعارضات…';
export const CHECK_FAILED = 'ما قدرنا نفحص التعارضات — ما بتنحفظ لحد ما ينفحص.';
export const SHOW_ME = 'ورجيني';

export type When = 'NOW' | 'NEXT_WORK_START';

/**
 * THE BAR AT THE BOTTOM OF THE RULES CENTRE: «ما في تعارض» or the server's list, each with its scope and «ورجيني». «احفظ» stays
 * shut while there is a conflict, while the answer is on its way or did not arrive, and while nothing changed. The server judges
 * again at the save; this only says what it said.
 */
export function SaveBar({
  dirty,
  conflicts,
  checking,
  checkFailed,
  busy,
  when,
  nextWorkStart,
  error,
  onWhen,
  onShow,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  conflicts: CenterConflict[];
  checking: boolean;
  checkFailed: boolean;
  busy: boolean;
  when: When;
  nextWorkStart: string;
  error: string | null;
  onWhen: (when: When) => void;
  onShow: (conflict: CenterConflict) => void;
  onSave: () => unknown;
  onDiscard: () => void;
}) {
  const blocked = conflicts.length > 0 || checking || checkFailed || !dirty || busy;
  return (
    <div className="sticky bottom-0 z-10" data-save-bar role="region" aria-label="حفظ القواعد">
<Card plain padding="sm" className="space-y-2 shadow-overlay">
      {error && (
        <p className="text-sm text-[var(--sys-destructive)]" role="alert" data-save-error>
          {error}
        </p>
      )}
      {checking ? (
        <p className="text-sm text-[var(--sys-muted-foreground)]">{CHECKING}</p>
      ) : checkFailed ? (
        <p className="text-sm text-[var(--sys-destructive)]">{CHECK_FAILED}</p>
      ) : conflicts.length === 0 ? (
        <p className="text-sm text-[var(--sys-success)]" data-no-conflicts>
          {NO_CONFLICTS}
        </p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto" data-conflicts>
          {conflicts.map((c, i) => (
            <li key={`${c.code}-${i}`} className="flex flex-wrap items-center gap-2" data-conflict={c.code}>
              <span className="text-note font-bold text-[var(--sys-destructive)]">{c.scopeAr}</span>
              <span className="min-w-0 flex-1 break-words text-note text-[var(--sys-foreground)]">{c.messageAr}</span>
              <Button variant="secondary" size="sm" onClick={() => onShow(c)}>
                {SHOW_ME}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {dirty ? (
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            aria-label="إيمتى بتسري"
            value={when}
            onChange={(v) => onWhen(v as When)}
            options={[
              { value: 'NEXT_WORK_START', label: 'من بداية الدوام الجاي' },
              { value: 'NOW', label: 'هلق' },
            ]}
          />
          <Button disabled={blocked} onClick={() => onSave()}>
            احفظ
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onDiscard}>
            تراجع عن التعديل
          </Button>
          {when === 'NEXT_WORK_START' && <p className="text-note text-[var(--sys-muted-foreground)]">{`بتسري ${arDateTime(nextWorkStart)}`}</p>}
        </div>
      ) : (
        <p className="text-note text-[var(--sys-muted-foreground)]">{NOTHING_CHANGED}</p>
      )}
</Card>
    </div>
  );
}
