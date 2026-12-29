'use client';

import React, { useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { useToast } from '@/components/ui/Toast';

/**
 * «ربط منتج بالحملات» — THE PROPOSALS, THE PERSON'S TICK, AND ONLY THEN THE WRITE (26/12).
 *
 * A store whose campaigns came from the platform has hundreds with no product. This panel asks the server for proposals read from
 * the NAMES (`GET …/product-suggestions?minChars=N`, `campaign-product-suggest.ts`), shows each beside a product list the person can
 * change, and writes only the ticked ones through the bulk door (`POST …/bulk`, action `setProducts`), which never overwrites a
 * product a campaign already has. «أقل عدد حروف للمطابقة» is the person's number (the server clamps it). Nothing is decided here.
 * The same panel also links the cards ticked on the board to ONE product the person picks.
 */

interface Proposals {
  minChars: number;
  limits: { min: number; max: number; default: number };
  withoutProduct: number;
  products: { id: string; name: string }[];
  suggestions: { campaignId: string; productId: string; productName: string }[];
}

export function ProductLinkPanel({
  withoutProduct,
  names,
  selectedIds,
  onDone,
}: {
  /** How many campaigns on the screen advertise no product. */
  withoutProduct: number;
  /** Campaign id → name, for the rows. */
  names: ReadonlyMap<string, string>;
  /** The cards ticked on the board. */
  selectedIds: readonly string[];
  /** Called after a write, so the list is read again. */
  onDone: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [minChars, setMinChars] = useState('4');
  const [data, setData] = useState<Proposals | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({}); // campaignId → productId (ticked)
  const [one, setOne] = useState('');
  const [busy, setBusy] = useState(false);

  async function propose() {
    setBusy(true);
    try {
      const d = await apiJson<Proposals>(`/api/growth/campaigns/product-suggestions?minChars=${encodeURIComponent(minChars.trim() || '4')}`);
      setData(d);
      setMinChars(String(d.minChars));
      setPicked(Object.fromEntries(d.suggestions.map((s) => [s.campaignId, s.productId])));
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر جلب الاقتراحات');
    } finally {
      setBusy(false);
    }
  }

  async function write(items: { id: string; productId: string }[]) {
    if (items.length === 0) return;
    setBusy(true);
    try {
      const r = await apiJson<{ set: number; skipped: { id: string; code: string }[] }>('/api/growth/campaigns/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setProducts', items }),
      });
      toast.done(`انربط منتج بـ${r.set} حملة${r.skipped.length ? ` — وتخطّينا ${r.skipped.length} (إلها منتج أصلاً أو مش بهالمتجر)` : ''}.`);
      setData(null);
      setPicked({});
      onDone();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر الربط');
    } finally {
      setBusy(false);
    }
  }

  if (withoutProduct <= 0) return null;
  if (!open) {
    return (
      <div>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
          ربط منتج بالحملات ({withoutProduct} بلا منتج)
        </Button>
      </div>
    );
  }

  const ticked = Object.entries(picked).filter(([, p]) => p !== '');
  return (
    <section aria-label="ربط منتج بالحملات" className="space-y-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--sys-heading)]">ربط منتج بالحملات ({withoutProduct} بلا منتج)</h3>
        <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>إغلاق</Button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-xs text-[var(--sys-muted-foreground)]">
          أقل عدد حروف للمطابقة
          <input
            type="number"
            inputMode="numeric"
            min={data?.limits.min ?? 2}
            max={data?.limits.max ?? 20}
            value={minChars}
            onChange={(e) => setMinChars(e.target.value)}
            aria-label="أقل عدد حروف للمطابقة"
            className="mt-1 block h-8 w-20 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-center text-xs tabular-nums"
            dir="ltr"
          />
        </label>
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void propose()}>
          اقترح منتجات من الأسماء
        </Button>
        <span className="text-xs text-[var(--sys-muted)]">اسم المنتج لازم يكون كلمات كاملة داخل اسم الحملة، والاقتراح ما بينكتب إلا بعد ما تأكّده.</span>
      </div>

      {data && (
        <div className="space-y-2">
          {data.suggestions.length === 0 ? (
            <p className="text-xs text-[var(--sys-muted-foreground)]">ما لقيت اسم منتج داخل أسماء الحملات بهالرقم — جرّب رقم أصغر، أو اربط يدوياً تحت.</p>
          ) : (
            <>
              <ul className="divide-y divide-[var(--sys-border)] rounded-lg border border-[var(--sys-border)]">
                {data.suggestions.map((s) => (
                  <li key={s.campaignId} className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
                    <Checkbox
                      id={`suggest-${s.campaignId}`}
                      aria-label={`اربط ${names.get(s.campaignId) ?? s.campaignId}`}
                      checked={picked[s.campaignId] !== undefined && picked[s.campaignId] !== ''}
                      onChange={() => setPicked((p) => ({ ...p, [s.campaignId]: p[s.campaignId] ? '' : s.productId }))}
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold text-[var(--sys-heading)]" title={names.get(s.campaignId)}>{names.get(s.campaignId) ?? s.campaignId}</span>
                    <select
                      aria-label={`منتج ${names.get(s.campaignId) ?? s.campaignId}`}
                      value={picked[s.campaignId] || s.productId}
                      onChange={(e) => setPicked((p) => ({ ...p, [s.campaignId]: e.target.value }))}
                      className="h-8 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-xs"
                    >
                      {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
              <Button type="button" size="sm" variant="primary" disabled={busy || ticked.length === 0} onClick={() => void write(ticked.map(([id, productId]) => ({ id, productId })))}>
                اربط المؤشَّر ({ticked.length})
              </Button>
            </>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--sys-border)] pt-2">
            <span className="text-xs text-[var(--sys-muted-foreground)]">أو اربط الحملات اللي حدّدتها بالقائمة ({selectedIds.length}) بمنتج واحد:</span>
            <select aria-label="منتج للمحدد" value={one} onChange={(e) => setOne(e.target.value)} className="h-8 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-xs">
              <option value="">اختر منتجاً</option>
              {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <Button type="button" size="sm" variant="secondary" disabled={busy || !one || selectedIds.length === 0} onClick={() => void write(selectedIds.map((id) => ({ id, productId: one })))}>
              اربط المحدد
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
