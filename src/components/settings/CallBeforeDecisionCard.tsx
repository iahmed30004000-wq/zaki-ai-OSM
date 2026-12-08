'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { Switch } from '@/components/ui/Switch';
import { useCan } from '@/hooks/useCan';

/**
 * «لازم مكالمة مسجّلة قبل التأكيد أو الرفض» — THE STORE'S SWITCH (`call-before-decision-switch.ts`, owner's «call logging» decision, 2026-12-08).
 *
 * ON by default. On, an agent cannot confirm or reject an order until she logged, on it and since she took it, a call (answered or not), a WhatsApp attempt or «الزبون رجع رن»;
 * the server says no and the screen shows the log buttons beside the sentence. The bots are never held to it, and neither is whoever holds «التأكيد أو الرفض بدون مكالمة مسجّلة»
 * (the company's administrators). Off turns it off for THIS store only. Seen by whoever opens the rules; turned by whoever holds `confirmation.rules_edit` — the server asks it again.
 */
interface Answer {
  callBeforeDecision: { enabled: boolean };
}

export function CallBeforeDecisionCard() {
  const toast = useToast();
  const canManage = useCan('confirmation.rules_edit');
  const [state, setState] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await apiJson<Answer>('/api/settings/call-before-decision'));
    } catch {
      setState(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!state) return null;

  const flip = async (enabled: boolean) => {
    setBusy(true);
    try {
      setState(
        await apiJson<Answer>('/api/settings/call-before-decision', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled }),
        })
      );
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="لازم مكالمة مسجّلة قبل التأكيد أو الرفض"
        subtitle={
          <>
            الموظفة ما بتقدر تأكّد أو ترفض طلب إلا إذا سجّلت عليه مكالمة (ردّ أو ما ردّ) أو رسالة واتساب أو «الزبون رجع رن» من وقت ما سحبته. السيرفر بيرفض غير هيك، والشاشة بتعرض أزرار التسجيل جنب الرسالة.
            <br />
            البوتات ما بتنمنع، وكمان مدير الشركة (صاحب صلاحية «التأكيد أو الرفض بدون مكالمة مسجّلة»). الرفض لسبب ما بحتاج كلام مع الزبون (مكرر، رقم خاطئ، برّا منطقة التوصيل) ما بتنطلب منو مكالمة.
            <br />
            مفعّل افتراضياً. إطفاؤه بيسري على هالمتجر بس.
          </>
        }
      />
      <CardContent className="space-y-4">
        <Switch
          checked={state.callBeforeDecision.enabled}
          disabled={!canManage || busy}
          onChange={(next) => flip(next)}
          label="مفعّل"
          failureText="تعذر الحفظ، حاول مرة ثانية"
        />
        {!canManage && <p className="text-note text-[var(--sys-muted)]">بيشغّله بس صاحب صلاحية «تعديل قواعد مركز التأكيد وإرجاع نسخها».</p>}
      </CardContent>
    </Card>
  );
}
