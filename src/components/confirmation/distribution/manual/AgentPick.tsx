'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { OrderRef } from '@/components/orders/OrderRef';

/**
 * «البنات بيختاروا» — the agent's queue list with «اسحبيه» (stage 4, 2.5 A5 / 2.5 D).
 *
 * It replaces the pull box for an agent only while the store's mode is manual with the agents picking; otherwise the server answers `open: false` and
 * this says so. «اسحبيه» is the PULL, told which order: the hand limit, the no-attempt cap, «اسحبي أول», «الشغل أول» and the pace are the pull's, and
 * their sentence is printed as it came. She sees orders nobody holds — never a colleague's order or numbers.
 */

interface QueueRow { id: string; orderNumber: string; createdAt: string; product: string | null; city: string | null }

export interface AgentPickProps {
  /** Called with the order id she got, so the screen can open it in her hand. */
  onPicked?: (orderId: string) => void;
}

export function AgentPick({ onPicked }: AgentPickProps) {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiJson<{ open: boolean; queue: QueueRow[] }>('/api/confirmation/distribution/manual/queue');
      setOpen(r.open);
      setRows(r.queue);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ما قدرت أقرا الطابور');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const take = async (orderId: string) => {
    setBusy(orderId);
    setSaid(null);
    try {
      const r = await apiJson<{ orderId: string; gotInstead: boolean }>('/api/confirmation/distribution/manual/pick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      setSaid({ text: r.gotInstead ? 'عندك طلب محجوز إلك — إجاك هو أول.' : 'صار بإيدك', bad: false });
      onPicked?.(r.orderId);
    } catch (e) {
      setSaid({ text: e instanceof Error ? e.message : 'ما انسحب الطلب', bad: true });
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(null);
      await load();
    }
  };

  if (error) return <LoadFailed message={error} onRetry={load} />;
  if (!rows) return <p className="text-note text-[var(--sys-muted-foreground)]">عم يحمّل الطابور…</p>;
  if (!open) return <p className="text-note text-[var(--sys-muted-foreground)]">اختيار الطلب من الطابور مش مفتوح هلّق.</p>;

  return (
    <div className="space-y-3" dir="rtl">
      <h3 className="font-semibold">الطابور ({rows.length})</h3>
      {rows.length === 0 && <p className="text-note text-[var(--sys-muted-foreground)]">ما في طلبات بالطابور.</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3">
            <span>
              <OrderRef id={r.id} number={r.orderNumber} />
              <span className="text-note text-[var(--sys-muted-foreground)]">{r.product ? ` · ${r.product}` : ''}{r.city ? ` · ${r.city}` : ''}</span>
            </span>
            <Button size="sm" disabled={busy !== null} onClick={() => take(r.id)}>اسحبيه</Button>
          </li>
        ))}
      </ul>
      {said && <p className={said.bad ? 'text-note text-[var(--sys-destructive)]' : 'text-note'} role={said.bad ? 'alert' : 'status'}>{said.text}</p>}
    </div>
  );
}
