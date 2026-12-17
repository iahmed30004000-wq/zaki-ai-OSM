'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';
import { Switch } from '@/components/ui/Switch';

/**
 * «قيد عكسي ما بيقبل حركة إلها صاحب» — THE COMPANY'S SWITCH FOR F-27 (A-074, the owner's open decision D-20 «أ»), `reversal-owner-switch.ts`.
 *
 * Off — the default — the wallet screen's «قيد عكسي» works as it always did, and its dialog says what a movement with an owner leaves
 * behind (a hand collection's orders stay settled, a statement stays approved, a payslip stays paid, a commission stays paid out).
 * On, such a reversal is refused with the sentence that names the right way back. No figure moves either way.
 *
 * Seen by whoever opens «قواعد المال»; turned only by whoever holds «إعدادات النظام الحسّاسة» (`settings.manage`) — the key of its
 * neighbour «تسوية السطور النظيفة»; the door asks it again. Drawn only once the door answered with a real switch.
 */
interface SwitchView {
  enabled: boolean;
  enabledAt: string | null;
}
interface SwitchAnswer {
  reversalRefusesOwned: SwitchView;
}

const DOOR = '/api/settings/reversal-refuses-owned';

function isAnswer(d: unknown): d is SwitchAnswer {
  const v = (d as { reversalRefusesOwned?: unknown } | null)?.reversalRefusesOwned as Partial<SwitchView> | undefined;
  return !!v && typeof v === 'object' && typeof v.enabled === 'boolean';
}

export function ReversalRefusesOwnedCard() {
  const [state, setState] = useState<SwitchAnswer | null>(null);

  useEffect(() => {
    let live = true;
    apiJson<unknown>(DOOR)
      .then((d) => {
        if (live) setState(isAnswer(d) ? d : null);
      })
      .catch(() => {
        if (live) setState(null);
      });
    return () => {
      live = false;
    };
  }, []);

  if (!state) return null;
  return <SwitchBody state={state} onState={setState} />;
}

function SwitchBody({ state, onState }: { state: SwitchAnswer; onState: (s: SwitchAnswer) => void }) {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [busy, setBusy] = useState(false);

  const flip = async (enabled: boolean) => {
    setBusy(true);
    try {
      const d = await apiJson<unknown>(DOOR, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (isAnswer(d)) onState(d);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="قيد عكسي ما بيقبل حركة إلها صاحب"
        subtitle={
          <>
            «قيد عكسي» على مصاري تحصيل يدوي أو إيصال كشف أو راتب أو صرف عمولة بيرجّع المبلغ بس، وصاحبها بيضل متل ما هو: الطلبات «مسوّاة»، الكشف «معتمد»، القسيمة «مدفوعة»، العمولة «مصروفة».
            <br />
            مشغّل = هالحركات ما بتنعكس من شاشة المحافظ، والرسالة بتقول وين التراجع الصح. مطفي = زي ما هو اليوم: العكس مسموح، ونافذته بتنبّه شو اللي ما رح يرجع.
            <br />
            ما في ولا رقم بيتغيّر بالحالتين.
          </>
        }
      />
      <CardContent className="space-y-4">
        <Switch
          checked={state.reversalRefusesOwned.enabled}
          disabled={!canManage || busy}
          onChange={(next) => flip(next)}
          label="مفعّل"
          failureText="تعذر الحفظ، حاول مرة ثانية"
        />
        {!canManage && <p className="text-note text-[var(--sys-muted)]">بيشغّله بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>}
      </CardContent>
    </Card>
  );
}
