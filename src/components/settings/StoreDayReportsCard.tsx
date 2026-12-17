'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';
import { Switch } from '@/components/ui/Switch';

/**
 * «يوم التقارير بتوقيت المتجر» — THE COMPANY'S SWITCH FOR F-33 (A-114, A-115), `store-day-switch.ts`.
 *
 * Off — the default — every report's «اليوم», «أمس» and picked day is cut at the server's midnight, which is 03:00 in Amman and
 * Damascus, exactly as it always was. On, the day is the store's own: an order at 00:30 store time counts on that day on the tiles,
 * the chart, the orders list and «أكّدتها اليوم», and the screens' «بكرة» is tomorrow between 00:00 and 03:00. Nothing stored
 * changes — only which day a figure is counted on. The owner has not ruled when (D-27), so this stays a switch.
 *
 * Seen by whoever opens «إعدادات النظام»; turned only by whoever holds «إعدادات النظام الحسّاسة» (`settings.manage`) — the door asks
 * it again. Drawn only once the door answered with a real switch: a missing or strange answer draws nothing.
 */
interface SwitchView {
  enabled: boolean;
  enabledAt: string | null;
}
interface SwitchAnswer {
  storeDayReports: SwitchView;
}

const DOOR = '/api/settings/store-day-reports';

function isAnswer(d: unknown): d is SwitchAnswer {
  const v = (d as { storeDayReports?: unknown } | null)?.storeDayReports as Partial<SwitchView> | undefined;
  return !!v && typeof v === 'object' && typeof v.enabled === 'boolean';
}

export function StoreDayReportsCard() {
  const [state, setState] = useState<SwitchAnswer | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiJson<unknown>(DOOR);
      setState(isAnswer(d) ? d : null);
    } catch {
      setState(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
        title="يوم التقارير بتوقيت المتجر"
        subtitle={
          <>
            مشغّل = «اليوم» و«أمس» وأي يوم بتختاره بيبلّشوا من نص الليل بتوقيت بلد المتجر: طلب الساعة 12:30 بالليل بينحسب على نفس اليوم بالمربعات والرسمة وقائمة الطلبات و«أكّدتها اليوم»، و«بكرة» بالشاشات بيصير بكرة فعلاً بعد نص الليل.
            <br />
            مطفي = زي ما هو اليوم: اليوم بيبلّش الساعة 3 الصبح بتوقيت المتجر. ما في شي محفوظ بيتغيّر، بس على أي يوم بينحسب الرقم — فلما تشغّله كل رقم يومي بيتحرك بشريحة الساعات الأولى مرة وحدة.
          </>
        }
      />
      <CardContent className="space-y-4">
        <Switch
          checked={state.storeDayReports.enabled}
          disabled={!canManage || busy}
          onChange={(next) => flip(next)}
          label="مفعّل"
          failureText="تعذر الحفظ، حاول مرة ثانية"
        />
        {state.storeDayReports.enabled && (
          <p className="text-note text-[var(--sys-muted)]">الشاشات المفتوحة بتاخد التوقيت الجديد لما تنفتح من جديد.</p>
        )}
        {!canManage && <p className="text-note text-[var(--sys-muted)]">بيشغّله بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>}
      </CardContent>
    </Card>
  );
}
