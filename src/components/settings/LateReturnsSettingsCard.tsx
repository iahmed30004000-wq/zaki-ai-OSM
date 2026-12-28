'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RiAddLine, RiDeleteBinLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Input, Textarea } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * «المرتجعات المتأخرة عند الشركة» FOR ONE COURIER IN THIS STORE (board task 2, `lib/late-returns/`), in the courier's window under
 * its account, beside «الكشف يحل السطور الواضحة لحاله». مطفي is exactly today. Seen by whoever opens the settings; saved by
 * `settings.manage` — the server asks it again, refuses a Syrian number with its reason, and refuses «شغّال» without a person and
 * an approved template. A courier with no link the system can ask shows nothing here.
 */
type Mode = 'OFF' | 'TRIAL' | 'ON';
interface Recipient {
  name: string;
  phone: string;
}
interface Rule {
  mode: Mode;
  days: number;
  hour: number;
  everyDays: number;
  alertAfter: number;
  message: string;
  templateName: string | null;
  templateLang: string;
  recipients: Recipient[];
}
type Boxes = Omit<Rule, 'days' | 'hour' | 'everyDays' | 'alertAfter' | 'templateName'> & {
  days: string;
  hour: string;
  everyDays: string;
  alertAfter: string;
  templateName: string;
};

const MAX_PEOPLE = 5;
const toBoxes = (r: Rule): Boxes => ({
  ...r,
  days: String(r.days),
  hour: String(r.hour),
  everyDays: String(r.everyDays),
  alertAfter: String(r.alertAfter),
  templateName: r.templateName ?? '',
  recipients: r.recipients.map((x) => ({ ...x })),
});
const whole = (s: string): number => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN);
/** The same first reading the server makes: a number starting 963 (with or without + or 00) is Syrian. */
const syrian = (phone: string) => phone.replace(/[\s\-+().]/g, '').replace(/^00/, '').startsWith('963');

export function LateReturnsSettingsCard({ providerId }: { providerId: string }) {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [boxes, setBoxes] = useState<Boxes | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ rule?: Rule; linked: boolean }>(`/api/settings/late-returns?providerId=${encodeURIComponent(providerId)}`);
      setBoxes(r.linked && r.rule ? toBoxes(r.rule) : null);
    } catch {
      setBoxes(null);
    }
  }, [providerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!boxes) return null;

  const set = (patch: Partial<Boxes>) => setBoxes({ ...boxes, ...patch });
  const setPerson = (i: number, patch: Partial<Recipient>) => set({ recipients: boxes.recipients.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const numbers = [boxes.days, boxes.hour, boxes.everyDays, boxes.alertAfter].map(whole);
  const bad = numbers.some((n) => !Number.isFinite(n));
  const anySyrian = boxes.recipients.some((r) => syrian(r.phone));
  const onIncomplete = boxes.mode === 'ON' && (boxes.recipients.length === 0 || !boxes.templateName.trim());

  const save = async () => {
    setBusy(true);
    try {
      const r = await apiJson<{ rule: Rule }>('/api/settings/late-returns', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId,
          mode: boxes.mode,
          days: numbers[0],
          hour: numbers[1],
          everyDays: numbers[2],
          alertAfter: numbers[3],
          message: boxes.message,
          templateName: boxes.templateName.trim() || null,
          templateLang: boxes.templateLang.trim(),
          recipients: boxes.recipients.map((x) => ({ name: x.name.trim(), phone: x.phone.trim() })),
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
    <section className="mt-4 space-y-3 rounded-lg border border-[var(--sys-border)] p-3" aria-label="المرتجعات المتأخرة عند الشركة">
      <div>
        <h3 className="text-sm font-semibold">المرتجعات المتأخرة عند الشركة</h3>
        <p className="text-note text-[var(--sys-muted-foreground)]">
          النظام بيسأل الشركة عن كل طرد راجع ومتأخر، وبيبعتلها كشف إكسل بالواتساب باللي لسا عندها بس. مطفي = متل اليوم. تجربة = بيحضّر الكشف
          وبيعرضه بشاشة المرتجعات بلا إرسال. شغّال = بيبعت لحاله.
        </p>
      </div>
      <Segmented
        aria-label="وضع المرتجعات المتأخرة"
        options={[
          { value: 'OFF', label: 'مطفي' },
          { value: 'TRIAL', label: 'تجربة' },
          { value: 'ON', label: 'شغّال' },
        ]}
        value={boxes.mode}
        onChange={(v) => set({ mode: v as Mode })}
        disabled={off}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input label="بيدخل الفحص بعد كم يوم من الرجوع" type="number" dir="ltr" min={1} max={90} value={boxes.days} disabled={off} onChange={(e) => set({ days: e.target.value })} />
        <Input label="الساعة (بتوقيت بلد المتجر)" type="number" dir="ltr" min={6} max={22} value={boxes.hour} disabled={off} onChange={(e) => set({ hour: e.target.value })} />
        <Input label="كل كم يوم" type="number" dir="ltr" min={1} max={30} value={boxes.everyDays} disabled={off} onChange={(e) => set({ everyDays: e.target.value })} />
        <Input
          label="تنبيه إذا نفس الطرد انبعت كذا مرة"
          type="number"
          dir="ltr"
          min={2}
          max={20}
          value={boxes.alertAfter}
          disabled={off}
          onChange={(e) => set({ alertAfter: e.target.value })}
        />
      </div>
      <Textarea
        label="نص الرسالة (جوّا الـ24 ساعة، مع الملف)"
        rows={3}
        value={boxes.message}
        disabled={off}
        onChange={(e) => set({ message: e.target.value })}
        helperText="{name} اسم المستلم · {count} عدد الطرود · {days} عدد الأيام"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          label="اسم القالب المعتمد من ميتا (برّا الـ24 ساعة)"
          dir="ltr"
          placeholder="late_returns_sheet"
          value={boxes.templateName}
          disabled={off}
          onChange={(e) => set({ templateName: e.target.value })}
        />
        <Input label="لغة القالب" dir="ltr" placeholder="ar" value={boxes.templateLang} disabled={off} onChange={(e) => set({ templateLang: e.target.value })} />
      </div>
      <p className="text-note text-[var(--sys-muted)]">
        القالب لازم يكون راسه «مستند»، وفيه بالنص: {'{{1}}'} الاسم، {'{{2}}'} عدد الطرود، {'{{3}}'} عدد الأيام.
      </p>

      <div className="space-y-2">
        <p className="text-sm font-medium">المستلمين</p>
        {boxes.recipients.map((r, i) => (
          <div key={i} className="flex items-end gap-2">
            <Input label="الاسم" value={r.name} disabled={off} onChange={(e) => setPerson(i, { name: e.target.value })} className="flex-1" />
            <Input
              label="الرقم الدولي"
              dir="ltr"
              placeholder="962790000000"
              value={r.phone}
              disabled={off}
              onChange={(e) => setPerson(i, { phone: e.target.value })}
              error={syrian(r.phone) ? 'رقم سوري: ميتا ما بتوصّل رسائل الشركات لسوريا' : undefined}
              className="flex-1"
            />
            {canManage && (
              <IconButton
                type="button"
                label="شيل المستلم"
                disabled={busy}
                onClick={() => set({ recipients: boxes.recipients.filter((_, j) => j !== i) })}
              >
                <RiDeleteBinLine size={16} aria-hidden />
              </IconButton>
            )}
          </div>
        ))}
        {canManage && boxes.recipients.length < MAX_PEOPLE && (
          <Button type="button" size="sm" variant="quiet" disabled={busy} onClick={() => set({ recipients: [...boxes.recipients, { name: '', phone: '' }] })}>
            <RiAddLine size={16} aria-hidden /> ضيف مستلم
          </Button>
        )}
      </div>

      {onIncomplete && <p className="text-note text-[var(--sys-destructive)]">«شغّال» بدّه مستلم واحد على الأقل واسم قالب معتمد.</p>}
      {canManage ? (
        <Button type="button" size="sm" variant="secondary" onClick={() => void save()} disabled={busy || bad || anySyrian || onIncomplete}>
          احفظ
        </Button>
      ) : (
        <p className="text-note text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>
      )}
    </section>
  );
}
