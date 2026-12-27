'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { blurOnWheel } from '@/lib/blur-on-wheel';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * «صندوق الفروقات» — THE OWNER'S SWITCH AND ITS THREE NUMBERS (item د, `differences-box-settings.ts`).
 *
 * Off and empty by default. Off: no tab in «المطابقة», no counter at home, no daily alert — the screens as today. Each number switches on
 * the one kind it measures; empty leaves that kind off. The board's numbers are hints in the empty boxes, never values. Seen by whoever
 * opens the money rules; saved by whoever holds `settings.manage` — the server asks it again and refuses a number outside its limits.
 */
interface Settings {
  enabled: boolean;
  returnHandoverDays: number | null;
  pickupHours: number | null;
  missingStatementDays: number | null;
}
type NumberKey = Exclude<keyof Settings, 'enabled'>;
interface Answer {
  settings: Settings;
  limits: Record<NumberKey, { min: number; max: number }>;
}

const FIELDS: Array<{ key: NumberKey; label: string; unit: string; hint: number }> = [
  { key: 'returnHandoverDays', label: 'الشركة سلّمت المرتجع والمخزن ما استلمه بعد', unit: 'يوم', hint: 2 },
  { key: 'pickupHours', label: 'طرد بدفعة انسلّمت والشركة ما استلمته بعد', unit: 'ساعة', hint: 48 },
  { key: 'missingStatementDays', label: 'طلب مسلَّم وما إجا بأي كشف بعد', unit: 'يوم', hint: 7 },
];

export function DifferencesBoxCard() {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [form, setForm] = useState<{ enabled: boolean } & Record<NumberKey, string>>({ enabled: false, returnHandoverDays: '', pickupHours: '', missingStatementDays: '' });

  const take = (a: Answer) => {
    setAnswer(a);
    setForm({
      enabled: a.settings.enabled,
      returnHandoverDays: a.settings.returnHandoverDays?.toString() ?? '',
      pickupHours: a.settings.pickupHours?.toString() ?? '',
      missingStatementDays: a.settings.missingStatementDays?.toString() ?? '',
    });
  };

  const load = useCallback(async () => {
    try {
      take(await apiJson<Answer>('/api/settings/differences-box'));
    } catch {
      setAnswer(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!answer) return null;

  const save = async () => {
    try {
      take(
        await apiJson<Answer>('/api/settings/differences-box', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: form.enabled,
            ...Object.fromEntries(FIELDS.map((f) => [f.key, form[f.key].trim() === '' ? null : Number(form[f.key])])),
          }),
        })
      );
      toast.done('انحفظ');
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      throw e;
    }
  };

  return (
    <Card>
      <CardHeader
        title="صندوق «الفروقات»"
        subtitle={
          <>
            صندوق واحد بـ«المطابقة» فيه كل شي بدّه شخص بعد المطابقة، مرتّب بالمبلغ، ولكل نوع زر واحد. وعدّاده بيطلع بالصفحة الرئيسية لصاحب صلاحية المطابقة، وتنبيه كل يوم لحد ما يصير صفر.
            <br />
            كل رقم تحت بيشغّل نوعه بس. فاضي = النوع مطفي. مطفي كله = الشغل زي ما هو.
          </>
        }
      />
      <CardContent className="space-y-4">
        <Checkbox checked={form.enabled} disabled={!canManage} onChange={(v) => setForm((f) => ({ ...f, enabled: v }))} label="مفعّل" />
        {FIELDS.map((f) => (
          <label key={f.key} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="flex-1 min-w-[200px]">{f.label}</span>
            <input
              type="number"
              onWheel={blurOnWheel}
              inputMode="numeric"
              dir="ltr"
              min={answer.limits[f.key].min}
              max={answer.limits[f.key].max}
              step={1}
              value={form[f.key]}
              placeholder={String(f.hint)}
              disabled={!canManage}
              onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
              className="w-24 h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)]"
            />
            <span className="text-note text-[var(--sys-muted-foreground)]">{f.unit}</span>
          </label>
        ))}
        {canManage ? (
          <Button onClick={save}>احفظ</Button>
        ) : (
          <p className="text-note text-[var(--sys-muted)]">بيعدّله بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>
        )}
      </CardContent>
    </Card>
  );
}
