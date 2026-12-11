'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { useToast } from '@/components/ui/Toast';
import { apiJson } from '@/lib/api-client';

/**
 * «بداية الدوام تلقائياً» — THE STORE'S SWITCH. On (the default), the first page a confirmation girl opens each day records her «بداية الدوام» (the very record the button writes),
 * inside her own hours; the button stays. Off, nothing is recorded for her. One press, saved at once; the server decides who may press it (`canSwitch`).
 */
export const AUTO_CHECK_IN_DOOR = '/api/settings/confirmation-center/auto-check-in';

interface View {
  autoCheckIn: { storeId: string; enabled: boolean; canSwitch: boolean; unreadable: boolean; switchKeyLabel: string };
}

export function AutoCheckInCard() {
  const toast = useToast();
  const [state, setState] = useState<View['autoCheckIn'] | null>(null);

  const load = useCallback(async () => {
    try {
      setState((await apiJson<View>(AUTO_CHECK_IN_DOOR)).autoCheckIn ?? null);
    } catch {
      setState(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!state) return null;

  const put = async (enabled: boolean) => {
    try {
      setState((await apiJson<View>(AUTO_CHECK_IN_DOOR, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) })).autoCheckIn);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      await load();
    }
  };

  return (
    <Card data-auto-check-in={state.enabled ? 'on' : 'off'}>
      <CardHeader title="بداية الدوام تلقائياً (بهالمتجر)" subtitle="أول ما تفتح البنت النظام باليوم بيتسجّل إلها «بداية الدوام» لحاله، ضمن ساعات دوامها. الزر بيضل شغّال." />
      <CardContent className="space-y-2">
        {state.unreadable && <p className="text-note text-[var(--sys-destructive)]">إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة، فالميزة موقّفة.</p>}
        <Checkbox
          label={`بداية الدوام تلقائياً: ${state.enabled ? 'شغّالة' : 'موقّفة'}`}
          checked={state.enabled}
          disabled={!state.canSwitch || state.unreadable}
          onChange={(enabled) => void put(enabled)}
        />
        {!state.canSwitch && <p className="text-note text-[var(--sys-muted-foreground)]">بيغيّرها صاحب صلاحية «{state.switchKeyLabel}».</p>}
      </CardContent>
    </Card>
  );
}
