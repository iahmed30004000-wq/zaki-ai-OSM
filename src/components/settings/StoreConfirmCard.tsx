'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';

/**
 * «لازم قبل التأكيد» AND «قايمة المناطق», PER STORE (card v2, Part 5). The owner ticks what a girl must fill before «أكّدت» opens (the call, the governorate, the area, the address, the pieces),
 * and may paste his own list of areas — one «المحافظة | المنطقة» per line. With a list, only listed areas are accepted for that store. Saved by whoever holds `settings.manage`; the door asks again.
 */
interface StoreRow {
  id: string;
  name: string;
  countryCode: string | null;
  required: string[];
  areaText: string;
}
interface View {
  canManage: boolean;
  fields: { key: string; label: string }[];
  stores: StoreRow[];
}

export function StoreConfirmCard() {
  const [view, setView] = useState<View | null>(null);
  const [storeId, setStoreId] = useState('');
  const [required, setRequired] = useState<string[]>([]);
  const [areaText, setAreaText] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  const pick = useCallback((v: View, id: string) => {
    const s = v.stores.find((x) => x.id === id) ?? v.stores[0];
    if (!s) return;
    setStoreId(s.id);
    setRequired(s.required);
    setAreaText(s.areaText);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await apiJson<View>('/api/settings/store-confirm');
      setView(d);
      pick(d, storeId);
    } catch {
      setView(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!view || view.stores.length === 0) return null;
  const canManage = view.canManage;

  const save = async () => {
    setBusy(true);
    setSaid(null);
    try {
      await apiJson('/api/settings/store-confirm', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, required, areaText }),
      });
      setSaid({ ok: true, text: 'انحفظ' });
      await load();
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Error ? e.message : 'تعذر الحفظ' });
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="لازم قبل التأكيد" subtitle="شو لازم يكون على الطلب قبل ما تضغط الموظفة «أكّدت» — لكل متجر لحاله" />
      <CardContent className="space-y-4">
        {view.stores.length > 1 && (
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-[var(--sys-heading)]">المتجر</span>
            <select
              className="block w-full min-h-11 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 text-base"
              value={storeId}
              disabled={busy}
              onChange={(e) => pick(view, e.target.value)}
            >
              {view.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-[var(--sys-heading)]">الحقول المطلوبة</legend>
          {view.fields.map((f) => (
            <Checkbox
              key={f.key}
              label={f.label}
              checked={required.includes(f.key)}
              disabled={!canManage || busy}
              onChange={(on) => setRequired(on ? [...required, f.key] : required.filter((x) => x !== f.key))}
            />
          ))}
        </fieldset>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-[var(--sys-heading)]">قايمة المناطق</span>
          <textarea
            className="block w-full min-h-28 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 py-2 text-base"
            dir="auto"
            value={areaText}
            disabled={!canManage || busy}
            placeholder={'عمّان | تلاع العلي\nعمّان | الجبيهة'}
            onChange={(e) => setAreaText(e.target.value)}
          />
          <span className="text-note text-[var(--sys-muted-foreground)]">
            سطر لكل منطقة: «المحافظة | المنطقة». لما يكون عند المتجر قايمة، بتنقبل بس المناطق اللي فيها. فاضية = أي اسم بينكتب بحرية.
          </span>
        </label>
        {said && <p role="status" className={`text-note ${said.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{said.text}</p>}
        {canManage ? (
          <Button onClick={save} disabled={busy}>
            احفظ
          </Button>
        ) : (
          <p className="text-note text-[var(--sys-muted-foreground)]">الحفظ للمالك فقط.</p>
        )}
      </CardContent>
    </Card>
  );
}
