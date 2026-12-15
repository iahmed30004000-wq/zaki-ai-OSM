'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Input, Select } from '@/components/ui/Input';
import { apiJson } from '@/lib/api-client';
import { onTheWire } from '@/lib/typed-box';

/**
 * THE ERP PART OF THE EXPENSE FORM (S29) — drawn only when the store's country money mode is SHADOW or ON; with it OFF (the default, and anything unreadable) NOTHING here is drawn and
 * the form is exactly today's.
 *
 * What it adds to the form of «الأرباح»: النوع from the ERP's expense types, المحفظة (only the ERP wallets linked to THIS store, in the store's currency), عمولة (optional). The amount, the
 * date and the note stay the form's own boxes. In ON the form's old «من محفظة» box is not drawn (no local wallet is touched); in SHADOW both are asked, because the old books still decide.
 * `GET /api/finance/erp-expense` says the mode and the lists; it is asked the first time the form is opened on a screen (once per mount, not on every opening), and any failure reads as OFF.
 */

export type ErpExpenseMode = 'OFF' | 'SHADOW' | 'ON';
interface Options {
  mode: ErpExpenseMode;
  currency: string | null;
  wallets: { id: string; name: string; currency: string; kind: string }[];
  types: { id: string; name: string; group: string }[];
}
const OFF: Options = { mode: 'OFF', currency: null, wallets: [], types: [] };

export interface StoreExpenseErp extends Options {
  erpWalletId: string;
  setErpWalletId: (v: string) => void;
  erpTypeId: string;
  setErpTypeId: (v: string) => void;
  commission: string;
  setCommission: (v: string) => void;
  /** What to add to the POST body: nothing at all while the mode is OFF (so the request is today's request). */
  body: () => Record<string, unknown>;
  reset: () => void;
}

export function useStoreExpenseErp(open: boolean): StoreExpenseErp {
  const [options, setOptions] = useState<Options>(OFF);
  const [erpWalletId, setErpWalletId] = useState('');
  const [erpTypeId, setErpTypeId] = useState('');
  const [commission, setCommission] = useState('');

  const loaded = useRef(false);
  useEffect(() => {
    if (!open || loaded.current) return;
    let alive = true;
    apiJson<Partial<Options>>('/api/finance/erp-expense')
      .then((d) => {
        if (!alive) return;
        loaded.current = true;
        const mode = d?.mode === 'SHADOW' || d?.mode === 'ON' ? d.mode : 'OFF';
        setOptions(mode === 'OFF' ? OFF : { mode, currency: d?.currency ?? null, wallets: Array.isArray(d?.wallets) ? d.wallets : [], types: Array.isArray(d?.types) ? d.types : [] });
      })
      .catch(() => alive && setOptions(OFF));
    return () => {
      alive = false;
    };
  }, [open]);

  const reset = useCallback(() => {
    setErpWalletId('');
    setErpTypeId('');
    setCommission('');
  }, []);

  const body = useCallback(
    () => (options.mode === 'OFF' ? {} : { erpWalletId, erpTypeId, commission: commission.trim() ? onTheWire(commission) : null }),
    [options.mode, erpWalletId, erpTypeId, commission]
  );

  return { ...options, erpWalletId, setErpWalletId, erpTypeId, setErpTypeId, commission, setCommission, body, reset };
}

export function StoreExpenseErpFields({ erp }: { erp: StoreExpenseErp }) {
  if (erp.mode === 'OFF') return null;
  const groups = [...new Set(erp.types.map((t) => t.group))];
  return (
    <div className="space-y-4" data-testid="store-expense-erp-fields">
      <Select label="نوع المصروف *" value={erp.erpTypeId} onChange={(e) => erp.setErpTypeId(e.target.value)} required>
        <option value="">اختر النوع…</option>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {erp.types.filter((t) => t.group === g).map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </optgroup>
        ))}
      </Select>

      <Select label="المحفظة *" value={erp.erpWalletId} onChange={(e) => erp.setErpWalletId(e.target.value)} required>
        <option value="">اختر المحفظة…</option>
        {erp.wallets.map((w) => (
          <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>
        ))}
      </Select>
      {erp.wallets.length === 0 && (
        <p className="text-note text-[var(--sys-warning)]">ما في محفظة مربوطة بهالمتجر بعملته — اربطها من نظام الإدارة العامة.</p>
      )}

      <Input
        label="العمولة (اختياري)"
        type="number"
        step="0.01"
        min="0"
        value={erp.commission}
        onChange={(e) => erp.setCommission(e.target.value)}
        helperText={erp.currency ? `بعملة المتجر: ${erp.currency} — المبلغ والعمولة بنفس العملة.` : undefined}
      />
    </div>
  );
}

/** Under the note box, only while the ERP part is drawn: the note stays here: it is never sent to the ERP. */
export function StoreExpenseNoteHint({ erp }: { erp: StoreExpenseErp }) {
  if (erp.mode === 'OFF') return null;
  return <p className="text-note text-[var(--sys-muted)]">الملاحظة بتضل عنا بس — ما بتنبعت للإدارة العامة.</p>;
}
