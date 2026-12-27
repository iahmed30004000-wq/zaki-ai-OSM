'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * «الكشف يحل السطور الواضحة لحاله» FOR ONE COURIER IN THIS STORE (item ج, `lib/statement-rules.ts`), in the courier's window under
 * its account. Every box empty is exactly today. Seen by whoever opens the settings; saved by `settings.manage` — the server asks it
 * again, and refuses a courier with no link.
 */
interface Rule {
  allowUpTo: number | null;
  ackUpTo: number | null;
  returnFeeUpTo: number | null;
  oldNumber: string | null;
}
type Boxes = { allowUpTo: string; ackUpTo: string; returnFeeUpTo: string; oldNumber: string };

const toBoxes = (r: Rule): Boxes => ({
  allowUpTo: r.allowUpTo === null ? '' : String(r.allowUpTo),
  ackUpTo: r.ackUpTo === null ? '' : String(r.ackUpTo),
  returnFeeUpTo: r.returnFeeUpTo === null ? '' : String(r.returnFeeUpTo),
  oldNumber: r.oldNumber ?? '',
});
const figure = (s: string): number | null => (s.trim() === '' ? null : Number(s));

export function StatementRulesCard({ providerId }: { providerId: string }) {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [boxes, setBoxes] = useState<Boxes | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ rule: Rule; linked: boolean }>(`/api/settings/statement-rules?providerId=${encodeURIComponent(providerId)}`);
      setBoxes(r.linked ? toBoxes(r.rule) : null);
    } catch {
      setBoxes(null);
    }
  }, [providerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!boxes) return null;

  const numbers = [boxes.allowUpTo, boxes.ackUpTo, boxes.returnFeeUpTo].map(figure);
  const bad = numbers.some((n) => n !== null && (!Number.isFinite(n) || n < 0));
  const misordered = numbers[0] !== null && numbers[1] !== null && numbers[1] <= numbers[0];

  const save = async () => {
    setBusy(true);
    try {
      const r = await apiJson<{ rule: Rule }>('/api/settings/statement-rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId,
          allowUpTo: numbers[0],
          ackUpTo: numbers[1],
          returnFeeUpTo: numbers[2],
          oldNumber: boxes.oldNumber.trim() === '' ? null : boxes.oldNumber.trim(),
        }),
      });
      setBoxes(toBoxes(r.rule));
      toast.done('انحفظ');
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  const off = !canManage || busy;
  return (
    <section className="mt-4 space-y-3 rounded-lg border border-[var(--sys-border)] p-3" aria-label="الكشف يحل السطور الواضحة لحاله">
      <div>
        <h3 className="text-sm font-semibold">الكشف يحل السطور الواضحة لحاله</h3>
        <p className="text-note text-[var(--sys-muted-foreground)]">
          كل خانة فاضية = متل اليوم. الأرقام بعملة الكشف، وبتنطبق على هالشركة بهالمتجر بس.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          label="نقص بيمشي لحاله لحد (ضمن السماح)"
          type="number"
          dir="ltr"
          min={0}
          step="0.01"
          value={boxes.allowUpTo}
          disabled={off}
          onChange={(e) => setBoxes({ ...boxes, allowUpTo: e.target.value })}
        />
        <Input
          label="نقص بيستنى «أقرّ» لحد"
          type="number"
          dir="ltr"
          min={0}
          step="0.01"
          value={boxes.ackUpTo}
          disabled={off}
          onChange={(e) => setBoxes({ ...boxes, ackUpTo: e.target.value })}
        />
        <Input
          label="رسم رجوع بيتسجّل لحاله لحد"
          type="number"
          dir="ltr"
          min={0}
          step="0.01"
          value={boxes.returnFeeUpTo}
          disabled={off}
          onChange={(e) => setBoxes({ ...boxes, returnFeeUpTo: e.target.value })}
        />
        <Input
          label="صيغة الرقم القديم اللي بيتركّن لحاله"
          dir="ltr"
          placeholder="#####"
          value={boxes.oldNumber}
          disabled={off}
          onChange={(e) => setBoxes({ ...boxes, oldNumber: e.target.value })}
        />
      </div>
      <p className="text-note text-[var(--sys-muted)]">
        النقص فوق حد «أقرّ» بيضل بدّه تفسير مكتوب سطر سطر. بصيغة الرقم: # يعني أي رقم، و? أي حرف (مثلاً ##### = رقم من 5 خانات).
      </p>
      {misordered && <p className="text-note text-[var(--sys-destructive)]">حد «أقرّ» لازم يكون أكبر من حد السماح.</p>}
      {canManage ? (
        <Button type="button" size="sm" variant="secondary" onClick={() => void save()} disabled={busy || bad || misordered}>
          احفظ
        </Button>
      ) : (
        <p className="text-note text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>
      )}
    </section>
  );
}
