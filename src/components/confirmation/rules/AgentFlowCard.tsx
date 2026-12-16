'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/Confirm';
import { useToast } from '@/components/ui/Toast';
import { apiJson } from '@/lib/api-client';

/**
 * «شاشة البنات الجديدة» — THE SWITCH OF THE GIRLS' FLOW FOR THIS STORE, AND ITS ONE-PRESS «إطفاء».
 *
 * Turning it ON asks first; turning it OFF is one press with no question — it is the way back when something goes wrong.
 * The server decides who may press it (`canSwitch`, then the same keys at the door); without the key the card only says
 * which flow the store is on.
 */
export const AGENT_FLOW_DOOR = '/api/settings/confirmation-center/agent-flow';

interface View {
  agentFlow: { storeId: string; flow: 'OLD' | 'NEW'; canSwitch: boolean; unreadable: boolean; switchKeyLabel: string };
}

export function AgentFlowCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const [state, setState] = useState<View['agentFlow'] | null>(null);

  const load = useCallback(async () => {
    try {
      const view = await apiJson<View>(AGENT_FLOW_DOOR);
      setState(view.agentFlow ?? null);
    } catch {
      setState(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!state) return null;
  const on = state.flow === 'NEW';

  const put = async (flow: 'OLD' | 'NEW') => {
    try {
      const view = await apiJson<View>(AGENT_FLOW_DOOR, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flow }) });
      setState(view.agentFlow);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      await load();
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    }
  };

  const turnOn = async () => {
    const yes = await confirm({
      title: 'تشغيل شاشة البنات الجديدة بهالمتجر؟',
      body: 'بتوصل البنات فوراً. «إطفاء» من نفس المكان بيرجّعهن للشاشة القديمة بكبسة وحدة.',
      confirmLabel: 'شغّلها',
    });
    if (yes) await put('NEW');
  };

  return (
    <Card data-agent-flow={state.flow}>
      <CardHeader
        title="شاشة البنات الجديدة (بهالمتجر)"
        subtitle={on ? 'شغّالة: البنات على الشاشة والسحب الجديد.' : 'مطفية: البنات على الشاشة القديمة، وما تغيّر عليهن إشي.'}
      />
      <CardContent className="space-y-2">
        {state.unreadable && <p className="text-note text-[var(--sys-destructive)]">إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة، فالجديدة مطفية.</p>}
        {state.canSwitch ? (
          on ? (
            <Button type="button" variant="danger" className="min-h-11 w-full sm:w-auto" onClick={() => put('OLD')}>
              إطفاء — رجّع الشاشة القديمة
            </Button>
          ) : (
            <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={state.unreadable} onClick={() => turnOn()}>
              شغّل الشاشة الجديدة
            </Button>
          )
        ) : (
          <p className="text-note text-[var(--sys-muted-foreground)]">بيشغّلها ويطفّيها صاحب صلاحية «{state.switchKeyLabel}».</p>
        )}
      </CardContent>
    </Card>
  );
}
