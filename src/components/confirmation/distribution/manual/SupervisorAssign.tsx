'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Select } from '@/components/ui/Input';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { OrderRef } from '@/components/orders/OrderRef';

/**
 * «المشرف بيوزّع» — the supervisor's half of the manual mode (stage 4, 2.5 A5). Queue rows with a tick box, «أعطي المحدّد لـ …», «وزّع الطابور بالتساوي».
 *
 * It asks `/api/confirmation/distribution/manual` (who is on duty, what each holds, the queue) and posts to `/manual/assign`. Every limit — the hand
 * limit, the no-attempt cap, who may be given what — is the SERVER's; this file prints what the server refused, order by order, in its words.
 * No customer name, phone or street is on this list: order number, product, city.
 */

interface QueueRow { id: string; orderNumber: string; confirmationStatus: string; createdAt: string; product: string | null; city: string | null }
interface DutyAgent { id: string; name: string; inHand: number; handLimit: number; room: number }
interface State { doors: { assign: boolean; pick: boolean }; queue: QueueRow[]; agents: DutyAgent[] }
interface Outcome { given: { orderId: string; agentId: string }[]; refused: { orderId: string; code: string; said: string }[]; left?: string[] }

export interface SupervisorAssignProps {
  /** Called after orders moved, so the list around it can refresh. */
  onChanged?: () => void;
}

const post = (body: unknown) =>
  apiJson<Outcome>('/api/confirmation/distribution/manual/assign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function SupervisorAssign({ onChanged }: SupervisorAssignProps) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [agent, setAgent] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await apiJson<State>('/api/confirmation/distribution/manual');
      setState(next);
      const here = new Set(next.queue.map((r) => r.id));
      setPicked((prev) => new Set([...prev].filter((id) => here.has(id))));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ما قدرت أقرا الطابور');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (body: unknown) => {
    setBusy(true);
    setOutcome(null);
    setFailed(null);
    try {
      setOutcome(await post(body));
      setPicked(new Set());
      onChanged?.();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'ما انوزّع');
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(false);
      await load();
    }
  };

  if (error) return <LoadFailed message={error} onRetry={load} />;
  if (!state) return <p className="text-note text-[var(--sys-muted-foreground)]">عم يحمّل الطابور…</p>;
  if (!state.doors.assign) return <p className="text-note text-[var(--sys-muted-foreground)]">التوزيع اليدوي مش شغّال بهالمتجر.</p>;

  const nameOf = (id: string) => state.agents.find((a) => a.id === id)?.name ?? '';
  const numberOf = (id: string) => state.queue.find((r) => r.id === id)?.orderNumber ?? id;
  const chosen = state.agents.find((a) => a.id === agent);
  const allOn = state.queue.length > 0 && picked.size === state.queue.length;

  return (
    <div className="space-y-4" dir="rtl">
      <section aria-label="الموظفات بالدوام" className="space-y-2">
        <h3 className="font-semibold">بالدوام هلّق</h3>
        {state.agents.length === 0 ? (
          <p className="text-note text-[var(--sys-muted-foreground)]">ما في موظفة سجّلت بداية الدوام.</p>
        ) : (
          <ul className="space-y-1">
            {state.agents.map((a) => (
              <li key={a.id}>
                {a.name} <span className="text-note text-[var(--sys-muted-foreground)]">· بإيدها {a.inHand} من {a.handLimit}{a.room === 0 ? ' · ممتلئة' : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="الطابور" className="space-y-2">
        <h3 className="font-semibold">الطابور ({state.queue.length})</h3>
        {state.queue.length === 0 ? (
          <p className="text-note text-[var(--sys-muted-foreground)]">الطابور فاضي.</p>
        ) : (
          <>
            <Checkbox
              label="حدّد الكل"
              checked={allOn}
              indeterminate={picked.size > 0 && !allOn}
              onChange={(on) => setPicked(on ? new Set(state.queue.map((r) => r.id)) : new Set())}
            />
            <ul className="space-y-1">
              {state.queue.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <Checkbox
                    aria-label={`حدّد ${r.orderNumber}`}
                    checked={picked.has(r.id)}
                    onChange={(on) =>
                      setPicked((prev) => {
                        const next = new Set(prev);
                        if (on) next.add(r.id);
                        else next.delete(r.id);
                        return next;
                      })
                    }
                  />
                  <span>
                    <OrderRef id={r.id} number={r.orderNumber} />
                    <span className="text-note text-[var(--sys-muted-foreground)]">{r.product ? ` · ${r.product}` : ''}{r.city ? ` · ${r.city}` : ''}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-label="التوزيع" className="space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <Select
            label="أعطي المحدّد لـ"
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            options={[{ value: '', label: 'اختاري موظفة' }, ...state.agents.map((a) => ({ value: a.id, label: a.name }))]}
          />
          <Button disabled={busy || picked.size === 0 || !agent} onClick={() => run({ orderIds: [...picked], agentId: agent })}>
            {chosen ? `أعطي ${picked.size} لـ ${chosen.name}` : 'أعطي المحدّد'}
          </Button>
        </div>
        <Button variant="secondary" disabled={busy || state.queue.length === 0 || state.agents.length === 0} onClick={() => run(picked.size > 0 ? { spread: true, orderIds: [...picked] } : { spread: true })}>
          {picked.size > 0 ? 'وزّع المحدّد بالتساوي' : 'وزّع الطابور بالتساوي'}
        </Button>
        {failed && <p className="text-note text-[var(--sys-destructive)]" role="alert">{failed}</p>}
        {outcome && (
          <div role="status" className="space-y-1">
            <p>انعطى {outcome.given.length} طلب{outcome.refused.length + (outcome.left?.length ?? 0) > 0 ? ` · ما انعطى ${outcome.refused.length + (outcome.left?.length ?? 0)}` : ''}</p>
            {outcome.given.length > 0 && (
              <p className="text-note text-[var(--sys-muted-foreground)]">
                {[...new Set(outcome.given.map((g) => g.agentId))].map((id) => `${nameOf(id)}: ${outcome.given.filter((g) => g.agentId === id).length}`).join(' · ')}
              </p>
            )}
            {(outcome.left?.length ?? 0) > 0 && <p className="text-note text-[var(--sys-muted-foreground)]">{outcome.left!.length} ضلّوا بالطابور — ما في موظفة إلها مكان.</p>}
            <ul className="space-y-1">
              {outcome.refused.map((r) => (
                <li key={r.orderId} className="text-note text-[var(--sys-destructive)]">{numberOf(r.orderId)}: {r.said}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
