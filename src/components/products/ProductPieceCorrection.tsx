'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Select } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { screenApi } from '@/lib/screen-api';

/**
 * «تصحيح الألوان والمرتجع بالقطعة» — the owner's per-product switch (7/12), its successor product, and the store's
 * «الألوان الحقيقية» cut-off day. OFF for every product until it is turned on; nothing here moves stock — the switch changes
 * how a FUTURE return and a future colour change are handled. Read-only for anyone without `products.piece_correction`;
 * a product with no colours/sizes has nothing to correct, so the card does not draw.
 */
interface Read {
  enabled: boolean;
  successorProductId: string | null;
  hasOptions: boolean;
  candidates: { id: string; name: string }[];
  mayEdit: boolean;
}

export function ProductPieceCorrection({ productId }: { productId: string }) {
  const toast = useToast();
  const [read, setRead] = useState<Read | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [successor, setSuccessor] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [dayDraft, setDayDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = (await screenApi(`/api/products/${productId}/piece-correction`)) as Read;
      setRead(r);
      setEnabled(r.enabled);
      setSuccessor(r.successorProductId ?? '');
      const s = (await screenApi('/api/piece-correction/settings').catch(() => null)) as { day: string | null } | null;
      setDay(s?.day ?? null);
      setDayDraft(s?.day ?? '');
    } catch {
      setRead(null);
    }
  }, [productId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!read || !read.hasOptions) return null;

  const saveProduct = async () => {
    setBusy(true);
    try {
      await screenApi(`/api/products/${productId}/piece-correction`, {
        method: 'PUT',
        body: JSON.stringify({ enabled, successorProductId: enabled && successor ? successor : null }),
      });
      toast.done('انحفظ إعداد التصحيح بالقطعة');
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      throw e; // the button says what the door said (AU-F05-1)
    } finally {
      setBusy(false);
    }
  };

  const saveDay = async () => {
    setBusy(true);
    try {
      await screenApi('/api/piece-correction/settings', { method: 'PUT', body: JSON.stringify({ day: dayDraft || null }) });
      toast.done(dayDraft ? 'انحفظ تاريخ «الألوان الحقيقية»' : 'انخفى زر «الألوان الحقيقية»');
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      throw e; // the button says what the door said (AU-F05-1)
    } finally {
      setBusy(false);
    }
  };

  const dirty = enabled !== read.enabled || (enabled ? successor : '') !== (read.successorProductId ?? '');

  return (
    <Card>
      <CardHeader title="تصحيح الألوان والمرتجع بالقطعة" />
      <CardContent>
        <div className="space-y-3" data-testid="piece-correction">
          <Checkbox
            id={`piece-correction-${productId}`}
            checked={enabled}
            disabled={!read.mayEdit}
            onChange={setEnabled}
            label="فحص المرتجع قطعة قطعة وتصحيح الألوان المسجّلة"
            hint="مطفي لكل منتج حتى تشغّله. لا يغيّر المبالغ ولا الكميات ولا الأسعار."
          />
          {enabled && (
            <Select
              label="المنتج الجديد (يستلم القطع السليمة الراجعة)"
              value={successor}
              disabled={!read.mayEdit}
              onChange={(e) => setSuccessor(e.target.value)}
              options={[{ value: '', label: 'بدون — ترجع على نفس المنتج' }, ...read.candidates.map((c) => ({ value: c.id, label: c.name }))]}
            />
          )}
          {read.mayEdit && (
            <Button type="button" onClick={saveProduct} disabled={busy || !dirty}>
              {busy ? 'جارٍ الحفظ…' : 'حفظ'}
            </Button>
          )}
          {read.mayEdit && (
            <div className="space-y-2 pt-2 border-t border-[var(--sys-border)]">
              <Input
                label="«الألوان الحقيقية» للطلبات المؤكَّدة قبل يوم"
                type="date"
                value={dayDraft}
                onChange={(e) => setDayDraft(e.target.value)}
                dir="ltr"
              />
              <p className="text-note text-[var(--sys-muted-foreground)]">
                فاضي = الزر مخفي. الطلبات المؤكَّدة قبل هذا اليوم (بتوقيت المتجر) بيتصحّح لون قطعها بدون مرتجع.
              </p>
              <Button type="button" variant="secondary" onClick={saveDay} disabled={busy || dayDraft === (day ?? '')}>
                حفظ التاريخ
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
