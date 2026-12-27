'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RiCheckboxCircleLine, RiLoader4Line } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Money } from '@/components/ui/Money';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/Confirm';
import { arDateShort } from '@/lib/format';
import { OrderRef } from '@/components/orders/OrderRef';

/**
 * «الفروقات» — THE BOX (item د of «تصليح المطابقة والحالات»), a tab of «المطابقة» and not a new screen: «قبل ما تبني شاشة جديدة شوف إذا
 * متابعة الشحن أو المطابقة بتتوسّع».
 *
 * One list, largest first, and ONE button per kind:
 *   · a statement line's kind opens that line in its statement, where its own buttons are (the same card, the same doors, the same keys);
 *     «أقرّ» is pressed right here for whoever holds «اعتماد الكشف» — the statement's own «أقرّ» door, for this one line;
 *   · an order's kind presses its small door (`/api/finance/differences/act`), which asks the box again before it writes.
 * A row whose button handed the work to somebody else waits under «بانتظار غيرك» and is not counted. Order numbers only — no customer.
 */

export type DiffKind =
  | 'FIX_RETURNED_DELIVERED'
  | 'FIX_RETURNED_PARTIAL'
  | 'UNDO_DELIVERY'
  | 'ACK'
  | 'EXPLAIN'
  | 'RETURN_NOT_RECEIVED'
  | 'NOT_PICKED_UP'
  | 'MISSING_STATEMENT';

export interface DiffRow {
  kind: DiffKind;
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  amount: number;
  statement: { id: string; reference: string } | null;
  matchId: string | null;
  since: string | null;
  waitingSince: string | null;
}

interface Answer {
  enabled: boolean;
  rows: DiffRow[];
  count: number;
  truncated: boolean;
  words?: Record<DiffKind, { label: string; button: string }>;
  may?: { ack: boolean; ship: boolean };
}

const LINE_KINDS = new Set<DiffKind>(['FIX_RETURNED_DELIVERED', 'FIX_RETURNED_PARTIAL', 'UNDO_DELIVERY', 'ACK', 'EXPLAIN']);

const day = (iso: string | null) => (iso ? arDateShort(iso) : '');

export function DifferencesBox({ onOpenLine }: { onOpenLine: (to: { statementId: string; word: string }) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [showWaiting, setShowWaiting] = useState(false);

  const load = useCallback(async () => {
    try {
      setAnswer(await apiJson<Answer>('/api/finance/differences'));
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر التحميل');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!answer) {
    return (
      <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
        <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
      </div>
    );
  }
  if (!answer.enabled) {
    return <EmptyState icon={RiCheckboxCircleLine} title="صندوق «الفروقات» مطفي" why="بيتشغّل من «المال» ← «قواعد المال» ← «صندوق الفروقات»." />;
  }
  const words = answer.words!;
  const open = answer.rows.filter((r) => !r.waitingSince);
  const waiting = answer.rows.filter((r) => r.waitingSince);

  const act = async (r: DiffRow) => {
    if (LINE_KINDS.has(r.kind) && r.statement) {
      // «أقرّ» here, for who may; otherwise the line's own card, where its doors are.
      if (r.kind === 'ACK' && answer.may?.ack && r.matchId) {
        try {
          await apiJson(`/api/finance/statements/${r.statement.id}/acknowledge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ matchIds: [r.matchId] }),
          });
          toast.done(`انقرّ الطلب ${r.orderNumber ?? ''}`);
          await load();
        } catch (e) {
          toast.failed(e instanceof Error ? e.message : 'تعذر الإقرار');
          throw e;
        }
        return;
      }
      onOpenLine({ statementId: r.statement.id, word: r.orderNumber ?? '' });
      return;
    }
    if (!r.orderId) return;
    if (r.kind === 'NOT_PICKED_UP') {
      const yes = await confirm({
        title: `الطلب ${r.orderNumber ?? ''} ما طلع مع الشركة؟`,
        body: 'تأكّد إنو الطرد عندك بالمخزن. أول شي منطلب من الشركة تلغي البوليصة: إذا رفضت، يعني الطرد عندها وما بيتغيّر شي. إذا وافقت، بيرجع للتجهيز (جاهز لدفعة جديدة ببوليصة جديدة)، بلا رفض ولا مرتجع، والمخزون ما بيتحرّك.',
        confirmLabel: 'إيه، رجّعه للتجهيز',
      });
      if (!yes) return;
    }
    try {
      await apiJson('/api/finance/differences/act', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: r.kind, orderId: r.orderId }),
      });
      toast.done(r.kind === 'NOT_PICKED_UP' ? `الطلب ${r.orderNumber ?? ''} رجع للتجهيز` : r.kind === 'RETURN_NOT_RECEIVED' ? 'انبعتت المهمة للمخزن' : 'انسجّل إنك طالبت الشركة');
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر التنفيذ');
      throw e;
    }
  };

  const mayPress = (r: DiffRow) => r.kind !== 'NOT_PICKED_UP' || !!answer.may?.ship;

  const row = (r: DiffRow, waits: boolean) => (
    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 border-b border-[var(--sys-border)] last:border-b-0">
      <span className="text-note px-2 py-0.5 rounded-full bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]">{words[r.kind].label}</span>
      {r.orderId && r.orderNumber ? <OrderRef id={r.orderId} number={r.orderNumber} className="font-medium" /> : <span>—</span>}
      {r.statement && <span className="text-note text-[var(--sys-muted-foreground)]">كشف {r.statement.reference}</span>}
      {r.since && <span className="text-note text-[var(--sys-muted-foreground)]">من {day(r.since)}</span>}
      <span className="ms-auto tabular-nums"><Money value={r.amount} /></span>
      {waits ? (
        <span className="text-note text-[var(--sys-muted-foreground)]">انضغط {day(r.waitingSince)} — بانتظار غيرك</span>
      ) : (
        <Button size="sm" variant="secondary" disabled={!mayPress(r)} title={mayPress(r) ? undefined : 'بدّه صلاحية الشحن'} onClick={() => act(r)}>
          {words[r.kind].button}
        </Button>
      )}
    </li>
  );

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title={`الفروقات — ${answer.count} بتستنى`}
          subtitle="كل شي بدّه شخص بعد المطابقة، الأكبر مبلغاً أول. زر سطر الكشف بيفتحه بكشفه مع أزراره؛ زر الطلب بينفّذ هون. ما في شي هون بيحرّك المحفظة."
        />
        <CardContent>
          {open.length === 0 ? (
            <p className="text-sm text-[var(--sys-muted-foreground)] py-6 text-center">ما في شي بيستنى.</p>
          ) : (
            <ul>{open.map((r) => row(r, false))}</ul>
          )}
          {answer.truncated && (
            <p className="text-note text-[var(--sys-muted-foreground)] mt-2">في أكتر من اللي ظاهر — خلّص هدول وبيطلع الباقي.</p>
          )}
        </CardContent>
      </Card>
      {waiting.length > 0 && (
        <Card>
          <CardHeader title={`بانتظار غيرك (${waiting.length})`} subtitle="انضغط زرّها والشغل عند المخزن أو الشركة — ما بتنعدّ، وبترجع إذا ضلت لآخر مدّتها." />
          <CardContent>
            <Button size="sm" variant="quiet" onClick={() => setShowWaiting((v) => !v)}>{showWaiting ? 'خبّي' : 'اعرض'}</Button>
            {showWaiting && <ul className="mt-2">{waiting.map((r) => row(r, true))}</ul>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
