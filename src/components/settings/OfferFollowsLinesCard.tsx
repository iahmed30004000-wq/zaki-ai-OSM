'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';
import { Switch } from '@/components/ui/Switch';

/**
 * «تعديل السطور بيربط الطلب بالعرض الجديد» — THE COMPANY'S SWITCH FOR F-10 (A-007), `offer-follows-lines-switch.ts`.
 *
 * Off — the default — an edit of an order's lines changes its counts and prices only: the order keeps the offer it was taken on,
 * its «شامل التوصيل», its gift total and its cost estimate, exactly as it always did. On, the order follows the offer its new lines
 * are sold on: «شامل التوصيل» follows that offer (else the store's policy), and the gift total and the cost follow the lines. The
 * owner has not ruled (D-03), so this stays a switch and the order card says which promise the order keeps either way.
 *
 * Seen by whoever opens «إعدادات النظام»; turned only by whoever holds «إعدادات النظام الحسّاسة» (`settings.manage`): it changes
 * what a customer is charged, so it asks the key of its twin «تسوية السطور النظيفة» — the door asks it again. Drawn only once the door answered with a real switch: a missing or strange answer draws nothing.
 */
interface SwitchView {
  enabled: boolean;
  enabledAt: string | null;
}
interface SwitchAnswer {
  offerFollowsLines: SwitchView;
}

const DOOR = '/api/settings/offer-follows-lines';

function isAnswer(d: unknown): d is SwitchAnswer {
  const v = (d as { offerFollowsLines?: unknown } | null)?.offerFollowsLines as Partial<SwitchView> | undefined;
  return !!v && typeof v === 'object' && typeof v.enabled === 'boolean';
}

export function OfferFollowsLinesCard() {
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
        title="تعديل السطور بيربط الطلب بالعرض الجديد (شامل التوصيل والهدية)"
        subtitle={
          <>
            لما حدا يغيّر كميات الطلب أو أسعاره، الطلب بيمشي على العرض اللي صارت عليه السطور الجديدة: «شامل التوصيل» بيتبع هالعرض (وإذا ما في عرض، سياسة المتجر)، وعدد الهدايا والتكلفة بيمشوا مع السطور.
            <br />
            مطفي = زي ما هو اليوم: التعديل بيغيّر الكميات والأسعار بس، والطلب بيضل على عرضه ووعد التوصيل تبعه، وبطاقة الطلب بتقول هالشي وبتنبّه لما العرض الجديد وعده غير.
          </>
        }
      />
      <CardContent className="space-y-4">
        <Switch
          checked={state.offerFollowsLines.enabled}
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
