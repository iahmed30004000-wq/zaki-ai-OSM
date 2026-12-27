'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Checkbox } from '@/components/ui/Checkbox';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * «التسليم التلقائي» FOR ONE COURIER IN THIS STORE (`lib/auto-delivery.ts`), in the courier's window under its account.
 *
 * مطفي: as today. تجربة: the sweep counts what it would deliver and says it on the tracking screen, writing nothing. شغّال: when the
 * company says «تم التوصيل», the order becomes «مسلَّم» by itself (no amount — the statement proves the money). The three numbers are the
 * company's, shared by every courier. «مرتجع تلقائي» (item أ) rides the same switch: the company's «راجع» makes the order «مرتجع», and the
 * stock waits for the returns desk.
 * Seen by whoever opens the settings; changed by `settings.manage` — the server asks it again.
 */
type Mode = 'OFF' | 'TRIAL' | 'ON';
interface AutoView {
  mode: Mode;
  delayMinutes: number;
  watchDays: number;
  announceWithinHours: number;
  keepAsking?: boolean;
  keepAskingDays?: number;
}

const MODE_AR: Record<Mode, string> = { OFF: 'مطفي', TRIAL: 'تجربة', ON: 'شغّال' };
const MODE_SAYS: Record<Mode, string> = {
  OFF: 'كل شي متل اليوم: «تم التوصيل» و«راجع» من الشركة بتنكتب جنب الطرد، وشخص بيضغط «استلم» أو «رفض».',
  TRIAL: 'النظام بيعدّ شو كان رح يتسلّم وشو كان رح يصير مرتجع، وما بيكتب شي. التسليم بيبيّن بمتابعة الشحن.',
  ON: 'لما الشركة تقول «تم التوصيل» الطلب بيصير «مسلَّم» لحاله، بلا مبلغ. ولما تقول «راجع» بيصير «مرتجع»، والمخزون ما بيتحرّك إلا لما المخزن يستلم.',
};

export function AutoDeliveryCard({ providerId }: { providerId: string }) {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [state, setState] = useState<AutoView | null>(null);
  const [numbers, setNumbers] = useState({ delayMinutes: '', watchDays: '', announceWithinHours: '', keepAskingDays: '' });
  const [busy, setBusy] = useState(false);
  /** The numbers are the company's: the server says whether this person (who sees every store) may change them. */
  const [numbersEditable, setNumbersEditable] = useState(false);

  const show = (v: AutoView) => {
    setState(v);
    setNumbers({
      delayMinutes: String(v.delayMinutes),
      watchDays: String(v.watchDays),
      announceWithinHours: String(v.announceWithinHours),
      keepAskingDays: String(v.keepAskingDays ?? 30),
    });
  };

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ auto: AutoView; numbersEditable?: boolean }>(`/api/settings/auto-delivery?providerId=${encodeURIComponent(providerId)}`);
      show(r.auto);
      setNumbersEditable(!!r.numbersEditable);
    } catch {
      setState(null);
    }
  }, [providerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!state) return null;

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const saved = (
        await apiJson<{ auto: AutoView }>('/api/settings/auto-delivery', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).auto;
      // The numbers alone are saved without the courier, so the answer cannot speak for its switches: those on screen stay.
      show(body.providerId ? saved : { ...saved, mode: state.mode, keepAsking: state.keepAsking });
      toast.done('انحفظ');
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  const saveNumbers = () =>
    save({
      delayMinutes: Number(numbers.delayMinutes),
      watchDays: Number(numbers.watchDays),
      announceWithinHours: Number(numbers.announceWithinHours),
      keepAskingDays: Number(numbers.keepAskingDays),
    });

  return (
    <section className="mt-4 space-y-3 rounded-lg border border-[var(--sys-border)] p-3" aria-label="التسليم التلقائي">
      <div>
        <h3 className="text-sm font-semibold">التسليم والمرتجع التلقائي</h3>
        <p className="text-note text-[var(--sys-muted-foreground)]">{MODE_SAYS[state.mode]}</p>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="وضع التسليم التلقائي">
        {(['OFF', 'TRIAL', 'ON'] as Mode[]).map((m) => (
          <Button
            key={m}
            type="button"
            size="sm"
            variant={state.mode === m ? 'primary' : 'secondary'}
            role="radio"
            aria-checked={state.mode === m}
            disabled={!canManage || busy || state.mode === m}
            onClick={() => void save({ providerId, mode: m })}
          >
            {MODE_AR[m]}
          </Button>
        ))}
      </div>
      {/* Item ب — «النظام ما بيبطّل يسأل»: its own switch, OFF by default. It writes lines and alerts only, never a status. */}
      <Checkbox
        checked={!!state.keepAsking}
        disabled={!canManage || busy}
        onChange={(v) => void save({ providerId, keepAsking: v })}
        label="يضل يسأل الشركة عن المسلَّم اللي ما تسوّى والمرتجع اللي ما استلمه المخزن"
      />
      <p className="text-note text-[var(--sys-muted-foreground)]">
        إذا الشركة صارت تقول عكس حالتنا، الحالة ما بتتغيّر: بيطلع تنبيه أحمر، وشخص بيضغط «تراجع عن التسليم» أو «تراجع عن المرتجع».
      </p>
      <div className="grid gap-2 sm:grid-cols-4">
        <Input
          label="مهلة قبل التسليم (دقايق)"
          type="number"
          dir="ltr"
          min={0}
          value={numbers.delayMinutes}
          disabled={!canManage || !numbersEditable || busy}
          onChange={(e) => setNumbers({ ...numbers, delayMinutes: e.target.value })}
        />
        <Input
          label="يضل يسأل بعد التسليم (أيام)"
          type="number"
          dir="ltr"
          min={1}
          value={numbers.watchDays}
          disabled={!canManage || !numbersEditable || busy}
          onChange={(e) => setNumbers({ ...numbers, watchDays: e.target.value })}
        />
        <Input
          label="يبلّغ الأنظمة التانية إذا الكلمة أحدث من (ساعات)"
          type="number"
          dir="ltr"
          min={0}
          value={numbers.announceWithinHours}
          disabled={!canManage || !numbersEditable || busy}
          onChange={(e) => setNumbers({ ...numbers, announceWithinHours: e.target.value })}
        />
        <Input
          label="يضل يسأل عن المسلَّم والمرتجع (أيام)"
          type="number"
          dir="ltr"
          min={1}
          value={numbers.keepAskingDays}
          disabled={!canManage || !numbersEditable || busy}
          onChange={(e) => setNumbers({ ...numbers, keepAskingDays: e.target.value })}
        />
      </div>
      <p className="text-note text-[var(--sys-muted)]">الأرقام لكل شركات الشحن وكل المتاجر سوا. «جزئي» و«ملغي» و«مؤجل» ما بتتحوّل لحالها أبداً.</p>
      {canManage && numbersEditable && (
        <Button type="button" size="sm" variant="secondary" onClick={() => void saveNumbers()} disabled={busy || Object.values(numbers).some((v) => v.trim() === '')}>
          احفظ الأرقام
        </Button>
      )}
      {canManage && !numbersEditable && <p className="text-note text-[var(--sys-muted)]">الأرقام بيغيّرها بس اللي بيشوف كل المتاجر.</p>}
      {!canManage ? (
        <p className="text-note text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «إعدادات النظام الحسّاسة»، والتشغيل بدّه كمان «تسجيل نتيجة التسليم».</p>
      ) : (
        <p className="text-note text-[var(--sys-muted)]">التشغيل والتجربة بدّهن كمان صلاحية «تسجيل نتيجة التسليم».</p>
      )}
    </section>
  );
}
