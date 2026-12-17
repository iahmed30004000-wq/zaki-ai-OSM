'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { OrderRef } from '@/components/orders/OrderRef';
import { CONFIRMATION_STATUS_AR } from '@/lib/confirmation-workflow';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import type { Board, BoardCard } from '@/app/api/confirmation/distribution/move/board';

/**
 * THE BOARD OF «التوزيع» — one column per agent on duty now, plus the queue (stage 4, section 2.5 A4 · mobile 2.11).
 *
 * Self-contained: it reads `/api/confirmation/distribution/move` and the page mounts it beside the list (the list/board toggle is the page's).
 *
 * PHONE FIRST. The columns swipe sideways (scroll-snap); a touch screen has no drag, so TAPPING a card's number opens it and the «حوّل لـ» chips
 * move it — to an agent, or «للطابور». Desktop keeps drag-and-drop: drop a card on a column. Both go through the SAME call.
 *
 * THE MOVE IS NOT WRITTEN HERE. It is `POST /api/confirmation/distribution/move`, which hands the order to the existing guarded doors
 * (transfer / release); their refusal («ما بيشتغل على الطلبات», «فات وقت التأكيد»…) is shown as it came. In the RULES and AI modes a
 * hand move overrides the system's decision and is logged — the board says so before and after, so nobody is surprised.
 */

/** How often the board asks again by itself — the strip's cadence (A-030). */
export const BOARD_REFRESH_MS = 60_000;

/** What a board shows, as one string: its mode, who is held off duty, and per column the agent, the total and each card's id and status. */
function boardShape(b: Board): string {
  return JSON.stringify([
    b.mode,
    b.heldOffDuty,
    b.columns.map((c) => [c.agentId, c.name, c.total, c.cards.map((k) => [k.id, k.status])]),
  ]);
}

export interface DistributionBoardProps {
  /** Called after a move went through, so the list beside it can refresh. */
  onMoved?: () => void;
}

export function DistributionBoard({ onMoved }: DistributionBoardProps) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ card: BoardCard; from: string | null } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);

  // Answers whether the read worked, so «جرّب مرة تانية» can shake on a failed retry; every other caller ignores it (AU-F05-1).
  const load = useCallback(async (): Promise<boolean> => {
    setError(null);
    try {
      setBoard(await apiJson<Board>('/api/confirmation/distribution/move'));
      return true;
    } catch (e) {
      setBoard(null);
      setError(e instanceof Error ? e.message : 'ما قدرت أقرا اللوحة');
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /*
   * THE BOARD REFRESHES BY ITSELF, LIKE THE STRIP ABOVE IT (A-030, audit F-49). It was read on open and after her own move,
   * so a card an agent had confirmed a minute ago still sat in her column. Every minute (and when she comes back to the
   * window) it is read again QUIETLY — never while a card is being dragged or a move of hers is out, and a failed read
   * keeps the board that is drawn (the first read's failure is still the one that says so).
   */
  const dragging = useRef(false);
  const moving = useRef(false);
  const drawn = useRef({ board, error });
  useEffect(() => {
    drawn.current = { board, error };
  });
  const refresh = useCallback(async () => {
    if (dragging.current || moving.current) return;
    try {
      const fresh = await apiJson<Board>('/api/confirmation/distribution/move');
      if (dragging.current || moving.current) return;
      // The same columns holding the same cards: no redraw.
      if (!drawn.current.error && drawn.current.board && boardShape(drawn.current.board) === boardShape(fresh)) return;
      setError(null);
      setBoard(fresh);
    } catch {
      // A quiet read: what is drawn stays, and the next minute asks again.
    }
  }, []);
  useLiveRefresh(refresh, { everyMs: BOARD_REFRESH_MS, initial: false });

  const move = async (orderId: string, to: string | null) => {
    if (busy) return;
    setBusy(true);
    moving.current = true;
    setSaid(null);
    try {
      const res = await apiJson<{ override?: boolean; audited?: boolean }>('/api/confirmation/distribution/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, toUserId: to }),
      });
      setSaid(res.override ? (res.audited === false ? 'انحوّل الطلب — بس ما انسجّل التعديل، بلّغي المسؤول' : 'انحوّل الطلب — تعديل يدوي انسجّل') : 'انحوّل الطلب');
      setOpen(null);
      await load();
      onMoved?.();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : 'ما انحوّل الطلب');
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      moving.current = false;
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="space-y-2" role="alert" dir="rtl">
        <p className="text-note text-[var(--sys-destructive)]">{error}</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            if (!(await load())) throw new Error('refused');
          }}
        >
          جرّب مرة تانية
        </Button>
      </div>
    );
  }
  if (!board) return <p className="text-note text-[var(--sys-muted-foreground)]">عم يحمّل اللوحة…</p>;

  const manual = board.mode === 'MANUAL';

  return (
    <div className="space-y-3" dir="rtl">
      {!manual && <p className="text-note text-[var(--sys-muted-foreground)]">النقل باليد هون «تعديل» على قرار النظام — بيتسجّل: مين، ومتى، ومن مين لمين.</p>}
      {board.heldOffDuty > 0 && <p className="text-note text-[var(--sys-muted-foreground)]">{board.heldOffDuty} طلب عند موظفات مش مداومات هلّق — ما إلهم عمود.</p>}

      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2" role="group" aria-label="أعمدة التوزيع">
        {board.columns.map((col) => {
          const key = col.agentId ?? 'queue';
          return (
            <section
              key={key}
              aria-label={col.name}
              onDragOver={(e) => { e.preventDefault(); setOver(key); }}
              onDragLeave={() => setOver((o) => (o === key ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                dragging.current = false;
                setOver(null);
                const id = e.dataTransfer.getData('text/plain');
                const from = board.columns.find((c) => c.cards.some((k) => k.id === id));
                // A drop has no button to shake: the sentence above the board already says the refusal, so it stops here (AU-F05-1).
                if (id && from && from.agentId !== col.agentId) move(id, col.agentId).catch(() => undefined);
              }}
              className={`w-[85vw] max-w-72 shrink-0 snap-center space-y-2 rounded-lg border p-2 sm:w-64 ${over === key ? 'border-[var(--sys-primary)]' : 'border-[var(--sys-border)]'}`}
            >
              <h3 className="font-semibold">
                {col.name} <span className="text-note text-[var(--sys-muted-foreground)]">({col.total})</span>
              </h3>
              <ul className="space-y-2">
                {col.cards.map((card) => (
                  <li
                    key={card.id}
                    draggable
                    onDragStart={(e) => {
                      dragging.current = true;
                      e.dataTransfer.setData('text/plain', card.id);
                    }}
                    onDragEnd={() => {
                      dragging.current = false;
                    }}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-md border border-[var(--sys-border)] px-3"
                  >
                    <OrderRef id={card.id} number={card.orderNumber} onOpen={() => setOpen({ card, from: col.agentId })} />
                    <span className="text-note text-[var(--sys-muted-foreground)]">{(CONFIRMATION_STATUS_AR as Record<string, string>)[card.status] ?? card.status}</span>
                  </li>
                ))}
              </ul>
              {col.cards.length === 0 && <p className="text-note text-[var(--sys-muted-foreground)]">فاضي</p>}
              {col.total > col.cards.length && <p className="text-note text-[var(--sys-muted-foreground)]">وفي {col.total - col.cards.length} كمان — فلتري من القائمة</p>}
            </section>
          );
        })}
      </div>

      {open && (
        <section aria-label={`حوّل الطلب ${open.card.orderNumber}`} className="space-y-2 rounded-lg border border-[var(--sys-border)] p-3">
          <h3 className="font-semibold">حوّل الطلب لـ</h3>
          <div className="flex flex-wrap gap-2">
            {board.columns
              .filter((c) => c.agentId !== open.from)
              .map((c) => (
                <Button key={c.agentId ?? 'queue'} variant="secondary" disabled={busy} onClick={() => move(open.card.id, c.agentId)}>
                  {c.agentId === null ? 'للطابور' : c.name}
                </Button>
              ))}
            <Button variant="quiet" onClick={() => setOpen(null)}>سكّر</Button>
          </div>
        </section>
      )}
      {said && <p className="text-note" role="status">{said}</p>}
    </div>
  );
}
