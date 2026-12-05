'use client';

import React from 'react';
import Link from 'next/link';
import { Checkbox } from '@/components/ui/Checkbox';
import { Select } from '@/components/ui/Input';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';
import { AS_TODAY, LEAD_AR } from './words';

export const NO_ANSWER_IS_NOT_A_POSTPONE = 'ثابت: ممنوع تأجيل الطلب لأنه الزبون ما رد — هاي محاولة «لا رد» وبتنعدّ.';
export const POSTPONE_MAX_IS_IN_NUMBERS = 'أكتر عدد تأجيلات للزبون من «أرقام القاعدة» (تحت بـ«الأرقام الأساسية»).';
export const ISSUE_LEAVES_ITSELF = 'ثابت: الطلب بيطلع من «الإشكالات» لحاله أول ما تتصلّح بياناته أو تتغيّر حالته.';
export const PROPOSAL_LABEL = '(اقتراح — غير مفعّل بعد) الإشكال اللي سببه «الزبون ما بيرد» يروح على «لا رد» بدل الإشكالات';
export const PROPOSAL_NOT_WIRED = 'غير مفعّل: الاختيار بينحفظ بس السيرفر لسا ما بيقراه، فما بيغيّر شي.';

export function DeferredEditor({ settings, onChange, canEdit }: { settings: CenterSettings; onChange: (deferred: CenterSettings['deferred']) => void; canEdit: boolean }) {
  return (
    <div className="space-y-2" data-deferred>
      <Select
        label="إيمتى بيرجع المؤجل للطابور"
        disabled={!canEdit}
        value={settings.deferred ? String(settings.deferred.returnLeadDays) : ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : { returnLeadDays: Number(e.target.value) as 0 | 1 | 2 })}
        options={[{ value: '', label: AS_TODAY }, ...([0, 1, 2] as const).map((d) => ({ value: String(d), label: LEAD_AR[d] }))]}
      />
      <p className="text-note text-[var(--sys-muted-foreground)]">{POSTPONE_MAX_IS_IN_NUMBERS}</p>
      <p className="text-note text-[var(--sys-muted-foreground)]">{NO_ANSWER_IS_NOT_A_POSTPONE}</p>
    </div>
  );
}

export function IssuesEditor({ settings, onChange, canEdit }: { settings: CenterSettings; onChange: (issues: CenterSettings['issues']) => void; canEdit: boolean }) {
  return (
    <div className="space-y-2" data-issues-rules>
      <p className="text-sm text-[var(--sys-foreground)]">{ISSUE_LEAVES_ITSELF}</p>
      <Checkbox label={PROPOSAL_LABEL} disabled={!canEdit} checked={!!settings.issues?.noAnswerToCadence} onChange={(on) => onChange(on ? { noAnswerToCadence: true } : undefined)} />
      <p className="text-note text-[var(--sys-muted-foreground)]">{PROPOSAL_NOT_WIRED}</p>
      <Link href="/confirmation/issues" className="inline-flex min-h-11 items-center text-sm text-[var(--sys-primary)] hover:underline">
        افتح «الإشكالات»
      </Link>
    </div>
  );
}
