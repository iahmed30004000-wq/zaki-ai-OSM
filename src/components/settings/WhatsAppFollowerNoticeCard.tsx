'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Switch } from '@/components/ui/Switch';
import { apiJson } from '@/lib/api-client';
import { useCan } from '@/hooks/useCan';

/**
 * «إشعار رسائل واتساب للمتابِعة» (the owner, 17/12; `whatsapp/following.ts`).
 *
 * ON with no choice saved: a customer writing to a conversation whose messages were all read tells its follower («أنا بتابعها»),
 * or the inbox's people when nobody follows it — once per run of unread messages, never the message itself. OFF: no such notice.
 * Switched by whoever holds `whatsapp.manage`; the server asks it again. Not shown when the setting cannot be read.
 */
export function WhatsAppFollowerNoticeCard() {
  const canManage = useCan('whatsapp.manage');
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    apiJson<{ on: boolean }>('/api/settings/whatsapp-follower-notice')
      .then((d) => setOn(typeof d?.on === 'boolean' ? d.on : null))
      .catch(() => setOn(null));
  }, []);

  if (on === null) return null;

  const save = async (next: boolean) => {
    const d = await apiJson<{ on: boolean }>('/api/settings/whatsapp-follower-notice', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on: next }),
    });
    setOn(d.on);
  };

  return (
    <Card>
      <CardHeader
        title="إشعار رسائل واتساب للمتابِعة"
        subtitle="لما يكتب الزبون بمحادثة: بيوصل إشعار للموظفة اللي ضاغطة «أنا بتابعها» عليها، وإذا ما حدا بيتابعها بيوصل لكل اللي بيشوفوا صندوق الواتساب."
      />
      <CardContent className="space-y-2">
        <Switch
          checked={on}
          disabled={!canManage}
          onChange={save}
          label={on ? 'الإشعار شغّال' : 'الإشعار مطفي'}
          hint="مرة وحدة لكل دفعة رسائل ما انقرت، وبلا نص الرسالة ولا رقم الزبون."
        />
        {!canManage && <p className="text-note text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «إدارة إعدادات واتساب».</p>}
      </CardContent>
    </Card>
  );
}
