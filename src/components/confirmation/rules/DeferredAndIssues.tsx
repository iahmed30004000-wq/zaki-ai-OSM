'use client';

import React from 'react';
import { Select } from '@/components/ui/Input';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';
import { AS_TODAY, LEAD_AR } from './words';

export const NO_ANSWER_IS_NOT_A_POSTPONE = 'ثابت: ممنوع تأجيل الطلب لأنه الزبون ما رد — هاي محاولة «لا رد» وبتنعدّ.';
export const POSTPONE_MAX_IS_IN_NUMBERS = 'أكتر عدد تأجيلات للزبون من «أرقام القاعدة» (تحت بـ«الأرقام الأساسية»).';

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
