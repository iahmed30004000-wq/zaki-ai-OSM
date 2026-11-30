'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { arDateTime } from '@/lib/format';
import type { CenterView } from './types';
import { MODE_AR, forcedSummary, planSummary, pullOrderSummary } from './words';

export const LAST_SAVE_WINS = 'آخر حفظ بيغلب: إذا حدا حفظ قبلك بعد ما فتحت الصفحة، منقلّك.';
export const TODAY_IN_THE_FORM = 'بيعبّي النموذج بـ«متل اليوم» بكل خانة — ما بينحفظ إشي لحد ما تكبس «احفظ».';
export const NO_VERSIONS = 'ما في نسخ قبل هاي.';
export const ORIGINAL = 'قبل أول حفظ';

const versionWords = (s: CenterView['settings']) => [MODE_AR[s.mode], pullOrderSummary(s), planSummary(s), forcedSummary(s)].join(' · ');

export function StoreVersions({
  view,
  editors,
  canEdit,
  busy,
  onCancelPending,
  onRevert,
  onFillToday,
}: {
  view: CenterView;
  /** Who may edit the rules — names, or null without «عرض الموظفين». */
  editors: { id: string; name: string }[] | null;
  canEdit: boolean;
  busy: boolean;
  onCancelPending: () => unknown;
  onRevert: (version: number) => unknown;
  onFillToday: () => void;
}) {
  const who = (id: string | null) => (id ? view.names[id] ?? '—' : ORIGINAL);
  return (
    <div className="space-y-3" data-store-versions>
      {editors && <p className="text-sm text-[var(--sys-foreground)]">{`مين بيقدر يعدّل: ${editors.length ? editors.map((e) => e.name).join('، ') : 'ما حدا'}`}</p>}
      {view.savedAt && <p className="text-note text-[var(--sys-muted-foreground)]">{`آخر حفظ: ${who(view.byUserId)} · ${arDateTime(view.savedAt)}`}</p>}
      <p className="text-note text-[var(--sys-muted-foreground)]">{LAST_SAVE_WINS}</p>
      {canEdit && (
        <>
          <Button variant="secondary" size="sm" onClick={onFillToday}>
            رجّع الافتراضي
          </Button>
          <p className="text-note text-[var(--sys-muted-foreground)]">{TODAY_IN_THE_FORM}</p>
        </>
      )}
      {view.previous.length === 0 ? (
        <p className="text-sm text-[var(--sys-muted-foreground)]">{NO_VERSIONS}</p>
      ) : (
        <ol className="divide-y divide-[var(--sys-border)]">
          {view.previous.map((p) => (
            <li key={p.version} className="space-y-1 py-2" data-version={p.version}>
              <p className="text-note text-[var(--sys-foreground)]">{`${who(p.byUserId)} · تبدّلت ${arDateTime(p.replacedAt)}`}</p>
              <p className="break-words text-note text-[var(--sys-muted-foreground)]">{versionWords(p.settings)}</p>
              {canEdit && (
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => onRevert(p.version)}>
                  رجّع هالنسخة
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      {view.pending && canEdit && (
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => onCancelPending()}>
          إلغاء التعديل المعلّق
        </Button>
      )}
    </div>
  );
}
