'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { apiJson } from '@/lib/api-client';
import { useOrderDraft } from '@/components/orders/order-drafts';

/**
 * «تصحيح الألوان بالقطعة» in the order window (the owner, 7/12) — drawn ONLY for an order with a line whose product has the switch ON;
 * for every other order it draws nothing (and asks two cheap reads that answer «nothing»).
 *
 *   · AFTER THE YES a colour is changed by a REQUEST: which piece, which new colour, why. It waits for the owner; he approves (the
 *     hold moves, refused when the new colour has none free) or rejects (nothing changes) — right here, beside the request.
 *   · «الألوان الحقيقية» — the owner's button for orders confirmed before the store's cut-off date; it exists only when the door says
 *     `open` (cut-off empty = never). One colour per piece, saved without a return; nothing else about the order moves.
 *
 * No price, no quantity and no customer detail is shown or written here.
 */

interface Combination { id: string; label: string }
interface CorrectionLine {
  id: string;
  productName: string;
  units: number;
  recorded: { variantId: string | null; label: string }[];
  combinations: Combination[];
}
interface PieceRequest {
  id: string;
  itemId: string;
  pieceNo: number;
  from: string | null;
  to: string | null;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  decisionNote: string | null;
}

const STATUS_AR: Record<PieceRequest['status'], string> = {
  PENDING: 'بانتظار الموافقة',
  APPROVED: 'تمت الموافقة',
  REJECTED: 'مرفوض',
  CANCELLED: 'ملغى',
};

export function OrderPieceCorrection({ orderId, onChanged }: { orderId: string; onChanged?: () => void }) {
  const [lines, setLines] = useState<CorrectionLine[]>([]);
  const [requests, setRequests] = useState<PieceRequest[]>([]);
  const [mayDecide, setMayDecide] = useState(false);
  const [real, setReal] = useState<CorrectionLine[]>([]);
  const [form, setForm] = useState<Record<string, { piece: string; to: string; reason: string }>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [realOpen, setRealOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  // A DRAFT, FOR THE WINDOW'S DECISIONS (F-01): a correction request with typed input, or the owner's real colours changed and not saved.
  const correctionDirty =
    Object.values(form).some((f) => !!f && (f.reason.trim() !== '' || f.piece !== '' || f.to !== '')) ||
    real.some((l) => (draft[l.id] ?? []).some((v, i) => v !== (l.recorded[i]?.variantId ?? '')));
  useOrderDraft('piece-correction', { dirty: correctionDirty, label: 'تعديل ألوان القطع' });

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ lines?: CorrectionLine[]; requests?: PieceRequest[]; mayDecide?: boolean }>(`/api/orders/${orderId}/piece-requests`);
      setLines(Array.isArray(r?.lines) ? r.lines : []);
      setRequests(Array.isArray(r?.requests) ? r.requests : []);
      setMayDecide(!!r?.mayDecide);
    } catch {
      setLines([]);
      setRequests([]);
    }
    try {
      const r = await apiJson<{ open?: boolean; lines?: CorrectionLine[] }>(`/api/orders/${orderId}/real-colours`);
      const got = r?.open && Array.isArray(r.lines) ? r.lines : [];
      setReal(got);
      setDraft(Object.fromEntries(got.map((l) => [l.id, Array.from({ length: l.units }, (_, i) => l.recorded[i]?.variantId ?? '')])));
    } catch {
      setReal([]);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (lines.length === 0 && requests.length === 0 && real.length === 0) return null;

  async function send(line: CorrectionLine) {
    const f = form[line.id];
    if (!f?.piece || !f.to || f.reason.trim().length < 3) {
      setMsg({ ok: false, text: 'اختر القطعة واللون الجديد واكتب السبب.' });
      throw new Error('incomplete');
    }
    try {
      await apiJson(`/api/orders/${orderId}/piece-requests`, {
        method: 'POST',
        body: JSON.stringify({ itemId: line.id, pieceNo: Number(f.piece), toVariantId: f.to, reason: f.reason.trim() }),
      });
      setMsg({ ok: true, text: 'انرسل الطلب — بانتظار موافقة المالك.' });
      setForm((x) => ({ ...x, [line.id]: { piece: '', to: '', reason: '' } }));
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر إرسال الطلب' });
      throw e;
    }
  }

  async function decide(id: string, decision: 'APPROVE' | 'REJECT') {
    try {
      await apiJson(`/api/piece-requests/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) });
      setMsg({ ok: true, text: decision === 'APPROVE' ? 'تمت الموافقة — انتقلت القطعة للون الجديد.' : 'انرفض الطلب — ما تغيّر شي.' });
      await load();
      onChanged?.();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر تنفيذ القرار' });
      throw e;
    }
  }

  async function saveReal() {
    try {
      let warned = '';
      for (const line of real) {
        const units = draft[line.id] ?? [];
        if (units.some((u) => !u)) {
          setMsg({ ok: false, text: 'اختر اللون لكل قطعة.' });
          throw new Error('incomplete');
        }
        const r = await apiJson<{ changed: number; freeNegative?: { label: string }[] }>(`/api/orders/${orderId}/real-colours`, {
          method: 'POST',
          body: JSON.stringify({ itemId: line.id, units }),
        });
        if (r?.freeNegative?.length) warned = ` تنبيه: المتاح من ${r.freeNegative.map((x) => `«${x.label}»`).join('، ')} صار بالسالب.`;
      }
      setMsg({ ok: true, text: `تم تصحيح الألوان.${warned}` });
      setRealOpen(false);
      await load();
      onChanged?.();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' });
      throw e;
    }
  }

  return (
    <div className="rounded-lg border border-[var(--sys-border)] p-3 space-y-3" data-testid="piece-correction">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[var(--sys-heading)]">تعديل ألوان القطع</h4>
        {real.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => setRealOpen(true)}>
            الألوان الحقيقية
          </Button>
        )}
      </div>

      {lines.map((line) => {
        const f = form[line.id] ?? { piece: '', to: '', reason: '' };
        const set = (patch: Partial<typeof f>) => setForm((x) => ({ ...x, [line.id]: { ...f, ...patch } }));
        return (
          <div key={line.id} className="space-y-2">
            <p className="text-sm text-[var(--sys-heading)]">{line.productName} — الطلب مؤكّد، تغيير اللون بطلب يوافق عليه المالك</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Select label="القطعة" value={f.piece} onChange={(e) => set({ piece: e.target.value })}>
                <option value="">—</option>
                {Array.from({ length: line.units }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {`القطعة ${i + 1}${line.recorded[i]?.variantId ? ` — ${line.recorded[i].label}` : ''}`}
                  </option>
                ))}
              </Select>
              <Select label="اللون الجديد" value={f.to} onChange={(e) => set({ to: e.target.value })}>
                <option value="">—</option>
                {line.combinations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
              <Input label="السبب" value={f.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} />
            </div>
            <Button size="sm" variant="secondary" onClick={() => send(line)}>
              إرسال الطلب
            </Button>
          </div>
        );
      })}

      {requests.length > 0 && (
        <ul className="space-y-1.5">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-[var(--sys-heading)]">
                {`القطعة ${r.pieceNo}: ${r.from ?? 'بلا لون'} ← ${r.to ?? ''}`}
              </span>
              <span className="text-[var(--sys-muted)]">{`— ${r.reason}`}</span>
              <span className="font-bold">{STATUS_AR[r.status]}</span>
              {mayDecide && r.status === 'PENDING' && (
                <>
                  <Button size="sm" variant="primary" onClick={() => decide(r.id, 'APPROVE')}>
                    موافقة
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => decide(r.id, 'REJECT')}>
                    رفض
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {msg && <p className={`text-sm ${msg.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg.text}</p>}

      <Modal
        isOpen={realOpen}
        onClose={() => setRealOpen(false)}
        title="الألوان الحقيقية"
        subtitle="سجّل اللون الفعلي لكل قطعة. الكمية والسعر ما بيتغيروا."
        footer={
          <Button variant="primary" onClick={saveReal}>
            حفظ الألوان
          </Button>
        }
      >
        <div className="space-y-4">
          {real.map((line) => (
            <div key={line.id} className="space-y-2">
              <p className="text-sm font-bold text-[var(--sys-heading)]">{line.productName}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(draft[line.id] ?? []).map((value, i) => (
                  <Select
                    key={i}
                    label={`القطعة ${i + 1}`}
                    value={value}
                    onChange={(e) => setDraft((d) => ({ ...d, [line.id]: (d[line.id] ?? []).map((p, j) => (j === i ? e.target.value : p)) }))}
                  >
                    <option value="">—</option>
                    {line.combinations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
