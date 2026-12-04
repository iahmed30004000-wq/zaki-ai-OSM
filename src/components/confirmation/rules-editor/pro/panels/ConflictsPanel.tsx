'use client';

import { Button } from '@/components/ui/Button';
import React from 'react';
import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import { CHECKING_AR, CHECK_FAILED_AR, NO_CONFLICT_AR } from '../../simple/versions/conflictsText';
import type { SelectionItem } from '../model';
import { conflictTarget } from './model';

/** «ما في تعارض» · «تعارض واحد» · «تعارضين» · «3 تعارضات» · «11 تعارض». */
export const countAr = (n: number): string => (n <= 0 ? NO_CONFLICT_AR : n === 1 ? 'تعارض واحد' : n === 2 ? 'تعارضين' : `${n} ${n <= 10 ? 'تعارضات' : 'تعارض'}`);

/**
 * «التعارضات» (RE4d): the live check's list, ONE Arabic sentence each, as the engine wrote it. A click selects the culprit — the rule the sentence names, else the girl — so the other panels show it.
 * While the draft is being checked it says so, and when the check could not be asked it says that nothing can be saved until it is; a clean draft says «ما في تعارض».
 */
export function ConflictsPanel({ conflicts, checking, checkFailed, onSelect }: { conflicts: readonly EngineConflict[]; checking: boolean; checkFailed: boolean; onSelect: (item: SelectionItem) => void }) {
  return (
    <div className="zre-conflicts" data-conflicts aria-live="polite">
      <p className="zre-panel-note" data-no-conflict={conflicts.length === 0 || undefined}>
        {countAr(conflicts.length)}
      </p>
      {checking && <p className="zre-panel-note">{CHECKING_AR}</p>}
      {checkFailed && <p className="zre-panel-note zre-panel-warn">{CHECK_FAILED_AR}</p>}
      <ul className="zre-conflict-list">
        {conflicts.map((c) => {
          const target = conflictTarget(c);
          return (
            <li key={c.key} className="zre-conflict" data-conflict={c.code}>
              {target ? (
                <Button variant="quiet" size="sm" className="zre-conflict-text" onClick={() => onSelect(target)}>
                  {c.messageAr}
                </Button>
              ) : (
                <span className="zre-conflict-text">{c.messageAr}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
