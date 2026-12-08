'use client';

import React, { useCallback, useState } from 'react';
import { PageShell } from '@/components/ui/PageShell';
import { Card, CardContent } from '@/components/ui/Card';
import { Rows } from '@/components/ui/Rows';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { OrderRef } from '@/components/orders/OrderRef';
import { useToast } from '@/components/ui/Toast';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { apiJson } from '@/lib/api-client';
import { routeLabel } from '@/lib/route-registry';
import { Button } from '@/components/ui/Button';
import { RejectDialog } from '@/components/screens/confirmation/ActionDialogs';
import { WinbackOrderCard } from '@/components/confirmation/winback/WinbackOrderCard';
import { sendContactLine } from '@/lib/contact-line';
import { CallRequiredPanel } from '@/components/screens/confirmation/CallRequiredPanel';
import { ANSWERED_LOGGED_DONE, CALL_REQUIRED_CODE, WHATSAPP_LOGGED_DONE } from '@/lib/call-gate-words';
import { markOnCall } from '@/lib/exposure';
import { RiPhoneLine, RiWhatsappLine } from '@remixicon/react';
import {
  WINBACK_CUSTOMER_CLOSED_AR, WINBACK_FOR_GOOD_LEAD_AR, WINBACK_WHATSAPP_SENT_AR, WinbackPieces, winbackCloseCustomer, winbackEndOrder, winbackSendWhatsApp, winbackSetPieces,
} from '@/components/confirmation/winback/winback-parts';

/**
 * «قايمة الاسترجاع» — HER private win-back list (F12, the owner's ruling 25/11).
 *
 * The win-back orders a manager handed to her: never pulled, outside her hand limit, worked in idle time — NEW orders come first, from
 * «طلباتي». Each row opens its order (she holds it, so every door she works an order through opens). The option is 1 or 3 pieces at the
 * owner's two prices — switched here, never typed; the cancelled order's quantity is shown for information only. A row nobody touches
 * leaves her list on the day it says. Every word and number comes from the server's answer.
 */
interface Row {
  id: string;
  orderNumber: string;
  product: string | null;
  pieces: number;
  total: number;
  currency: string;
  touched: boolean;
  oldOrderNumber: string | null;
  oldPieces: number | null;
  options: { one: number; three: number } | null;
  leavesAt: string | null;
  /** The order's version as loaded: the confirmation door refuses a decision without it (`expectedVersion`). */
  version?: number;
  /** The customer's number, for «اتصال» (absent from an older answer). */
  phone?: string | null;
  /** Contact attempts on the order: without one, the reasons that need a word with him are shut in «إلغاء نهائي». */
  attempts?: number;
  /** Sent only for a row under the store's new win-back rules while they act: it is worked on its card, never with the presses below. */
  offersCard?: boolean;
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '—');

/**
 * The four presses of a card (the owner, 26/11): «اتصال» (the dialler, and the contact line every call leaves), «تأكيد» (the
 * confirmation door), «إلغاء نهائي» (the customer is closed for good — `winback/list/[id]/never` — then the order is ended
 * through the confirmation door), «واتساب» (the company's Business API number, as a template — the customer's reply lands in the
 * WhatsApp inbox, where the order is confirmed).
 */
export function WinbackListScreen() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ending, setEnding] = useState<Row | null>(null);
  /** The row whose «كرت الاسترجاع» is open under the list — one at a time. */
  const [opened, setOpened] = useState<string | null>(null);
  /** The row whose «تأكيد» the door held back for want of a logged contact (`CALL_REQUIRED`): the panel with the log buttons is drawn on it. */
  const [needsCall, setNeedsCall] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const a = await apiJson<{ rows: Row[] }>('/api/confirmation/winback/list');
      setRows(Array.isArray(a?.rows) ? a.rows : []);
    } catch (e) {
      setRows([]);
      toast.failed(e instanceof Error ? e.message : 'تعذّر جلب القايمة');
    }
  }, [toast]);
  useLiveRefresh(load);

  /** One press through a door; its Arabic refusal is said as it came. */
  const press = async (r: Row, work: () => Promise<unknown>, said: string) => {
    setBusy(r.id);
    try {
      await work();
      toast.done(said);
      await load();
      return true;
    } catch (e) {
      if ((e as { data?: { code?: unknown } } | null)?.data?.code === CALL_REQUIRED_CODE) setNeedsCall(r.id);
      toast.failed(e instanceof Error ? e.message : 'ما زبط');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const confirm = (r: Row) =>
    void press(r, () => apiJson(`/api/orders/${r.id}/confirmation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'confirm', expectedVersion: r.version }) }), `انأكّد ${r.orderNumber}`);
  /** The panel's two buttons: one counting line through the contact-attempts door; the yes is hers to press again. */
  const logTheCall = (r: Row, method: 'PHONE' | 'WHATSAPP') =>
    void press(
      r,
      () =>
        apiJson(`/api/orders/${r.id}/contact-attempts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contactMethod: method, result: method === 'PHONE' ? 'ANSWERED' : 'MESSAGE_SENT' }) }).then(() => setNeedsCall(null)),
      method === 'PHONE' ? ANSWERED_LOGGED_DONE : WHATSAPP_LOGGED_DONE
    );
  const whatsapp = (r: Row) => void press(r, () => winbackSendWhatsApp(r.id), WINBACK_WHATSAPP_SENT_AR);

  const endForGood = async (r: Row, value: { rejectionReason: string; note: string }) => {
    // The customer first: if the end is refused, the one she closed for good stays closed and she ends the order again.
    const marked = await press(r, () => winbackCloseCustomer(r.id), WINBACK_CUSTOMER_CLOSED_AR);
    if (!marked) return;
    if (await press(r, () => winbackEndOrder(r, value), `انلغى ${r.orderNumber} نهائياً`)) setEnding(null);
  };

  // The line first (it outlives the page), then the dialler — as `ContactButtons` does on every other call.
  const call = (r: Row) => {
    if (!r.phone) return;
    void sendContactLine({ orderId: r.id, method: 'PHONE', result: 'OPENED' });
    markOnCall();
    window.location.href = `tel:${r.phone.replace(/[^\d+]/g, '')}`;
  };

  const actions = (r: Row) => (
    <div className="flex flex-wrap items-center gap-2">
      {r.offersCard ? (
        // Her call, her pick, «تأكيد», the appointment and «ما ردّ» are all on the order's card.
        <Button size="sm" onClick={() => setOpened(opened === r.id ? null : r.id)} aria-expanded={opened === r.id}>
          {opened === r.id ? 'سكّري الكرت' : 'افتحي كرت الاسترجاع'}
        </Button>
      ) : (
        <>
          {r.phone ? (
            <Button size="sm" variant="secondary" onClick={() => call(r)}>
              <RiPhoneLine className="w-4 h-4 ml-1" /> اتصال
            </Button>
          ) : (
            <span className="text-note text-[var(--sys-muted)]">ما في رقم</span>
          )}
          <Button size="sm" disabled={busy !== null} onClick={() => confirm(r)}>
            تأكيد
          </Button>
        </>
      )}
      <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => setEnding(r)}>
        إلغاء نهائي
      </Button>
      <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => whatsapp(r)}>
        <RiWhatsappLine className="w-4 h-4 ml-1" /> واتساب
      </Button>
      {needsCall === r.id && <CallRequiredPanel canLogContact busy={busy !== null} onAnswered={() => logTheCall(r, 'PHONE')} onWhatsapp={() => logTheCall(r, 'WHATSAPP')} />}
    </div>
  );

  const switchTo = async (r: Row, pieces: number) => {
    setBusy(r.id);
    try {
      await winbackSetPieces(r.id, pieces);
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر التغيير');
    } finally {
      setBusy(null);
    }
  };

  return (
    <PageShell
      title={routeLabel('/confirmation/winback-list')}
      description="طلبات استرجاع إلك لحالك، بتشتغلي عليها لما يخلص شغل الطلبات الجديدة. ما بتنحسب من حدّك وما حدا غيرك بيسحبها. اللي ما بتنلمس بترجع بعد 3 أيام."
    >
      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="p-4" aria-busy>
              <SkeletonRows rows={4} />
            </div>
          ) : (
            <Rows
              rows={rows}
              keyOf={(r: Row) => r.id}
              empty="قايمتك فاضية."
              columns={[
                { key: 'n', label: 'الطلب', primary: true, render: (r: Row) => <OrderRef id={r.id} number={r.orderNumber} /> },
                { key: 'p', label: 'المنتج', render: (r: Row) => r.product ?? '—' },
                {
                  key: 'pieces',
                  label: 'العرض',
                  render: (r: Row) =>
                    r.offersCard ? (
                      `${r.pieces} قطع — من عروض المنتج`
                    ) : r.options ? (
                      <WinbackPieces orderNumber={r.orderNumber} pieces={r.pieces} options={r.options} disabled={busy !== null} onChange={(n) => void switchTo(r, n)} />
                    ) : (
                      `${r.pieces} — ${r.total}`
                    ),
                },
                { key: 't', label: 'المجموع', render: (r: Row) => `${r.total} ${r.currency}` },
                { key: 'old', label: 'الطلب القديم', render: (r: Row) => (r.oldOrderNumber ? `${r.oldOrderNumber} — كان ${r.oldPieces ?? '—'} قطع` : '—') },
                { key: 'left', label: 'بترجع', render: (r: Row) => (r.touched ? 'اشتغلتي عليه' : day(r.leavesAt)) },
              ]}
              actions={actions}
            />
          )}
        </CardContent>
      </Card>
      {opened && (rows ?? []).some((r) => r.id === opened && r.offersCard) && <WinbackOrderCard key={opened} orderId={opened} onDone={() => void load()} />}
      {ending && (
        <RejectDialog
          open
          orderNumber={ending.orderNumber}
          busy={busy === ending.id}
          hasAttempt={(ending.attempts ?? 0) > 0}
          title="إلغاء نهائي"
          lead={WINBACK_FOR_GOOD_LEAD_AR}
          onClose={() => setEnding(null)}
          onSubmit={(v) => void endForGood(ending, v)}
        />
      )}
    </PageShell>
  );
}
