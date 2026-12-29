'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { useToast } from '@/components/ui/Toast';
import { estimateShipping } from '@/lib/shipping-estimate';

/**
 * «كلفة شحن مقدّرة» — A SEPARATE, LABELLED FIGURE BESIDE THE PROFIT, NEVER INSIDE IT (26/12; `shipping-estimate.ts`).
 *
 * The profit on this board has a shipping cost of zero: nothing fills it for a real parcel. The owner types what a delivered parcel and a returned
 * parcel cost the shipping company (his courier statements' averages) and the card shows `delivered × that + returned × that` for the period the
 * board is on — and says, in words, that it is an estimate and is NOT taken from the profit shown. Nothing is a default: with no numbers saved it
 * draws the invitation to enter them. The counts are the board's own (the parcels the door decided); this adds nothing up but those two products.
 */

interface Saved {
  estimate: { perDelivered: number; perReturned: number; updatedAt: string } | null;
  max: number;
}

export function ShippingEstimateCard({ delivered, returned, mayEdit }: { delivered: number; returned: number; mayEdit: boolean }) {
  const toast = useToast();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [editing, setEditing] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => {
    try {
      const d = await apiJson<Saved>('/api/settings/shipping-estimate');
      setSaved(d && typeof d === 'object' && 'estimate' in d && typeof d.max === 'number' ? d : null);
    } catch {
      setSaved(null); // the card is a help: no answer, no card
    }
  }, []);
  useEffect(() => { void read(); }, [read]);

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const d = await apiJson<Saved>('/api/settings/shipping-estimate', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setSaved(d);
      setEditing(false);
      toast.done(body.clear ? 'انمسح التقدير.' : 'انحفظ التقدير.');
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر الحفظ');
    } finally {
      setBusy(false);
    }
  }

  if (!saved) return null;
  const est = saved.estimate;
  const showForm = mayEdit && (editing || !est);

  return (
    <section aria-label="كلفة شحن مقدّرة" className="space-y-2 rounded-lg border border-dashed border-[var(--sys-border)] bg-[var(--sys-card)] p-3 text-sm">
      <h3 className="font-semibold text-[var(--sys-heading)]">كلفة شحن مقدّرة <span className="text-xs font-normal text-[var(--sys-muted)]">(تقدير — مش مطروحة من الربح المعروض)</span></h3>
      <p className="text-xs text-[var(--sys-muted)]">للطلبات اللي انعملت بمدة اللوحة؛ والمرتجع بيشمل طلبات الإرجاع اللي لسا ما وصلت.</p>
      {est ? (
        <p className="text-[var(--sys-foreground)]">
          <span className="font-bold tabular-nums"><Money value={estimateShipping({ delivered, returned }, est)} /></span>
          <span className="text-xs text-[var(--sys-muted-foreground)] tabular-nums" dir="ltr">
            {' '}= {delivered} مسلَّم × {est.perDelivered} + {returned} مرتجع × {est.perReturned}
          </span>
        </p>
      ) : (
        <p className="text-xs text-[var(--sys-muted-foreground)]">
          كلفة الشحن بالربح المعروض صفر لأنو ما في باب بيعبّيها للطرد الحقيقي. {mayEdit ? 'اكتب كلفة الطرد المسلَّم والمرتجع (من كشوف الشركة) لتشوف تقدير للمدة.' : 'مين عنده مفتاح أجور التوصيل بيقدر يكتب كلفة تقديرية.'}
        </p>
      )}

      {showForm && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block text-xs text-[var(--sys-muted-foreground)]">
            كلفة الطرد المسلَّم
            <Input type="number" min={0} max={saved.max} step="any" value={a} onChange={(e) => setA(e.target.value)} aria-label="كلفة الطرد المسلَّم" className="mt-1 h-8 w-28 px-2 text-center text-xs tabular-nums" dir="ltr" />
          </label>
          <label className="block text-xs text-[var(--sys-muted-foreground)]">
            كلفة الطرد المرتجع
            <Input type="number" min={0} max={saved.max} step="any" value={b} onChange={(e) => setB(e.target.value)} aria-label="كلفة الطرد المرتجع" className="mt-1 h-8 w-28 px-2 text-center text-xs tabular-nums" dir="ltr" />
          </label>
          <Button type="button" size="sm" variant="primary" disabled={busy || a.trim() === '' || b.trim() === ''} onClick={() => void save({ perDelivered: Number(a), perReturned: Number(b) })}>
            احفظ التقدير
          </Button>
          {est && <Button type="button" size="sm" variant="quiet" onClick={() => setEditing(false)}>إلغاء</Button>}
        </div>
      )}
      {mayEdit && est && !editing && (
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => { setA(String(est.perDelivered)); setB(String(est.perReturned)); setEditing(true); }}>عدّل الرقمين</Button>
          <Button type="button" size="sm" variant="quiet" disabled={busy} onClick={() => void save({ clear: true })}>امسح التقدير</Button>
        </div>
      )}
    </section>
  );
}
