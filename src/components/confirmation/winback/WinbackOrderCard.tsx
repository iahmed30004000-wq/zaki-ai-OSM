'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { useConfirm } from '@/components/ui/Confirm';
import { useToast } from '@/components/ui/Toast';
import { OrderRef } from '@/components/orders/OrderRef';
import { ContactButtons } from '@/components/orders/ContactButtons';
import { useCallProofClock } from '@/components/confirmation/useCallProofClock';
import { apiJson } from '@/lib/api-client';
import { arDateTime } from '@/lib/format';
import { CONFIRMATION_STATUS_AR, type ConfirmationStatus } from '@/lib/confirmation-workflow';
import type { WinbackCard } from '@/lib/winback-card';
import { TypeBadge } from '@/components/screens/confirmation/TypeBadge';
import { CallRequiredPanel } from '@/components/screens/confirmation/CallRequiredPanel';
import { ANSWERED_LOGGED_DONE, CALL_REQUIRED_CODE, WHATSAPP_LOGGED_DONE } from '@/lib/call-gate-words';

/**
 * «كرت طلب الاسترجاع» (the confirmation centre, 2.5-D) — the seam «شغلي» mounts for a win-back order under the store's new rules.
 *
 * The offers and every price come from `/api/confirmation/winback/card/[id]`; this card sends back an offer's id and nothing else — it
 * has no box a price could be typed into. Three ways out, each through the door every order goes through:
 *   · «تأكيد الطلب» — her pick is written (the card's door), then the confirmation door confirms; the server refuses any price that is
 *     not its own;
 *   · «طلب موعد» — the confirmation door's date: the order waits («مؤجل») and stays on her list;
 *   · «ما ردّ» — the contact door's attempt, counted, returned and closed as on every order; she is told so before it is sent.
 * Every gate is the server's (the call first, the proof's seconds, the governorate); what is greyed here only mirrors it.
 *
 * `fallback` is what is drawn instead when the order is not a win-back under acting new rules (the ordinary card).
 */
export interface WinbackOrderCardProps {
  orderId: string;
  /** Called after a decision is saved (confirmed, appointment, or ended). */
  onDone: () => void;
  fallback?: React.ReactNode;
  /** The lost order, the new offer and the win-back presses, as «طلباتي» draws them on every win-back card. */
  context?: React.ReactNode;
}

type Read = { state: 'loading' } | { state: 'error'; message: string } | { state: 'inactive' } | { state: 'ready'; card: WinbackCard; offsetMs: number };

const NO_ANSWERS = [
  { result: 'NO_ANSWER', label: 'لا يرد' },
  { result: 'BUSY', label: 'مشغول' },
  { result: 'UNREACHABLE', label: 'مغلق' },
] as const;

const post = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const said = (e: unknown, otherwise: string) => (e instanceof Error && e.message ? e.message : otherwise);

export function WinbackOrderCard({ orderId, onDone, fallback, context }: WinbackOrderCardProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [pick, setPick] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [when, setWhen] = useState('');
  const [slot, setSlot] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The door said «سجّلي المكالمة أول» (`CALL_REQUIRED`): the panel with the log buttons is drawn under the yes until a line is written. */
  const [needsCall, setNeedsCall] = useState(false);
  const live = useRef(true);

  // Answers whether the door answered, so «جرّبي كمان مرة» can shake on a failed retry; every other caller ignores it (AU-F05-1).
  const load = useCallback(async (): Promise<boolean> => {
    try {
      const a = await apiJson<{ card: WinbackCard | { active: false } }>(`/api/confirmation/winback/card/${orderId}`);
      if (!live.current) return true;
      if (!a?.card || a.card.active !== true) {
        setRead({ state: 'inactive' });
        return true;
      }
      const card = a.card;
      setRead({ state: 'ready', card, offsetMs: card.callProof ? card.callProof.serverNow - Date.now() : 0 });
      // Her own standing pick comes back chosen; a pick that no longer stands is dropped.
      setPick((was) => card.selectedOfferId ?? (was && card.offers.some((o) => o.offerId === was) ? was : null));
      return true;
    } catch (e) {
      if (live.current) setRead({ state: 'error', message: said(e, 'تعذّر فتح كرت الاسترجاع') });
      return false;
    }
  }, [orderId]);

  useEffect(() => {
    live.current = true;
    setRead({ state: 'loading' });
    setPick(null);
    setAsking(false);
    setProblem(null);
    void load();
    // Back from the dialler or WhatsApp: the call is on the log now, and the proof has moved.
    const back = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      live.current = false;
      document.removeEventListener('visibilitychange', back);
    };
  }, [load]);

  const card = read.state === 'ready' ? read.card : null;
  const unlocksAt = card?.callProof?.state === 'WAIT' && card.callProof.unlocksAtMs !== null && read.state === 'ready' ? card.callProof.unlocksAtMs - read.offsetMs : null;
  const now = useCallProofClock(unlocksAt);

  if (read.state === 'loading') {
    return (
      <Card>
        <CardContent>
          <div aria-busy>
            <SkeletonRows rows={4} />
          </div>
        </CardContent>
      </Card>
    );
  }
  if (read.state === 'inactive') return <>{fallback ?? <p className="text-sm text-[var(--sys-muted-foreground)]">هالطلب مو على قواعد الاسترجاع الجديدة.</p>}</>;
  if (read.state === 'error' || !card) {
    return (
      <Card>
        <CardContent>
          <div className="space-y-3">
            <p role="alert" className="text-sm text-[var(--sys-destructive)]">
              {read.state === 'error' ? read.message : ''}
            </p>
            <Button type="button" variant="secondary" className="min-h-11" onClick={async () => { if (!(await load())) throw new Error('refused'); }}>
              جرّبي كمان مرة
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const { order, customer } = card;
  const called = card.attempts > 0;
  const waitSeconds = unlocksAt !== null ? Math.max(0, Math.ceil((unlocksAt - now) / 1000)) : 0;
  // The server's own word on «ما ردّ»: shut before a call press, and until the proof's seconds have passed. Off: open, as everywhere.
  const proof = card.callProof;
  const noAnswerShut = !!proof && (proof.state === 'NO_OPENED' || (proof.state === 'WAIT' && waitSeconds > 0));
  const confirmShut = !pick || !called || !!order.regionRequiredAr;

  /** One decision through its door; the server's Arabic refusal is said as it came, and the card is read again. */
  const decide = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      toast.done(done);
      onDone();
      // The parent may have taken the card away: nothing is read for a card that is gone.
      if (live.current) await load();
    } catch (e) {
      if ((e as { data?: { code?: unknown } } | null)?.data?.code === CALL_REQUIRED_CODE) setNeedsCall(true);
      setProblem(said(e, 'ما زبط'));
      await load();
    } finally {
      if (live.current) setBusy(false);
    }
  };

  const confirmOrder = () =>
    decide(async () => {
      // Her pick first: the server writes the order as that offer at its own price, and answers the version the yes is given on.
      const picked = await apiJson<{ version: number }>(`/api/confirmation/winback/card/${order.id}`, post({ offerId: pick, expectedVersion: order.version }));
      await apiJson(`/api/orders/${order.id}/confirmation`, post({ action: 'confirm', expectedVersion: picked.version }));
    }, `انأكّد ${order.orderNumber}`);

  const appoint = () => {
    const at = when ? new Date(when) : null;
    if (!at || Number.isNaN(at.getTime())) {
      setProblem('اختاري تاريخ وساعة الموعد.');
      return;
    }
    return decide(
      () =>
        apiJson(
          `/api/orders/${order.id}/confirmation`,
          post({
            action: 'schedule_follow_up',
            nextFollowUpAt: at.toISOString(),
            followUpReason: 'CUSTOMER_REQUESTED_CALLBACK',
            ...(slot.trim() ? { preferredTime: slot.trim() } : {}),
            expectedVersion: order.version,
          })
        ),
      `تأجّل ${order.orderNumber} لموعده`
    ).then(() => setAsking(false));
  };

  /** The panel's two buttons: one counting line through the contact-attempts door, then the card is read again and the yes is tried by her. */
  const logTheCall = (method: 'PHONE' | 'WHATSAPP') =>
    decide(
      () => apiJson(`/api/orders/${order.id}/contact-attempts`, post({ contactMethod: method, result: method === 'PHONE' ? 'ANSWERED' : 'MESSAGE_SENT' })).then(() => setNeedsCall(false)),
      method === 'PHONE' ? ANSWERED_LOGGED_DONE : WHATSAPP_LOGGED_DONE
    );

  const noAnswer = async (result: (typeof NO_ANSWERS)[number]['result']) => {
    const yes = await confirm({
      title: 'تسجيل «ما ردّ»؟',
      body: 'بتنسجّل محاولة متل أي طلب، والطلب ما بيتسكّر إلا بعد آخر محاولة. إذا طلب موعد، اختاري «طلب موعد».',
      confirmLabel: 'سجّلي المحاولة',
    });
    if (!yes) return;
    await decide(() => apiJson(`/api/orders/${order.id}/contact-attempts`, post({ contactMethod: 'PHONE', result })), `انسجّل «ما ردّ» على ${order.orderNumber}`);
  };

  return (
    <Card>
      <CardContent>
        <div className="space-y-4" data-testid="winback-order-card">
          <header className="flex flex-wrap items-center gap-2">
            <TypeBadge badge={{ key: 'WINBACK', label: 'استرجاع' }} />
            <OrderRef id={order.id} number={order.orderNumber} className="font-semibold text-[var(--sys-heading)]" />
            <span className="ms-auto text-note text-[var(--sys-muted-foreground)]">{CONFIRMATION_STATUS_AR[order.status as ConfirmationStatus] ?? order.status}</span>
          </header>

          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--sys-heading)]">
              {customer.name}
              {customer.city ? <span className="font-normal text-[var(--sys-muted-foreground)]"> · {customer.city}</span> : null}
            </p>
            <p className="text-sm">{order.product ?? '—'}</p>
            <p className="text-note text-[var(--sys-muted-foreground)]">
              {order.lostReasonAr ? `ضاع قبل: ${order.lostReasonAr}` : null}
              {order.oldOrderNumber ? ` · الطلب القديم ${order.oldOrderNumber}` : null}
            </p>
            {order.status === 'POSTPONED' && order.appointmentAt && (
              <p className="text-note text-[var(--sys-warning)]">
                موعده: <span dir="ltr">{arDateTime(order.appointmentAt)}</span>
                {order.preferredTime ? ` — ${order.preferredTime}` : ''}
              </p>
            )}
          </div>

          {context}

          {order.ended ? (
            <p className="text-sm text-[var(--sys-muted-foreground)]">هالطلب خلص — ما إلو أزرار.</p>
          ) : (
            <>
              {customer.phone && (
                <ContactButtons
                  phone={customer.phone}
                  orderId={order.id}
                  context={{ orderNumber: order.orderNumber, customerName: customer.name, currency: order.currency, amount: order.total, address: customer.address, products: order.product }}
                  callHref={card.callHelperLink}
                  countryCode={card.dialCode}
                  // The line this press writes is what opens «تأكيد» and starts the proof: read the card again.
                  onContacted={() => {
                    window.setTimeout(() => void load(), 800);
                  }}
                />
              )}

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-[var(--sys-heading)]">العروض المسموحة</legend>
                {card.pricing === 'NORMAL' && <p className="text-note text-[var(--sys-muted-foreground)]">بالسعر العادي — سبب الإلغاء ما عليه خصم.</p>}
                {card.offers.length === 0 ? (
                  <p role="alert" className="text-sm text-[var(--sys-destructive)]">
                    {card.productActive ? 'ما في عرض متاح لهالمنتج هلّق. بلّغي المشرفة.' : 'المنتج موقوف، فما بينعرض.'}
                  </p>
                ) : (
                  card.offers.map((o) => (
                    <label
                      key={o.offerId}
                      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${pick === o.offerId ? 'border-[var(--sys-primary)] bg-[var(--sys-primary-soft)]' : 'border-[var(--sys-border)]'}`}
                    >
                      <input type="radio" name={`winback-offer-${order.id}`} className="h-5 w-5" checked={pick === o.offerId} disabled={busy} onChange={() => setPick(o.offerId)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{o.name}</span>
                        <span className="block text-note text-[var(--sys-muted-foreground)]">
                          {o.units} قطع{o.freeQuantity > 0 ? ` (منها ${o.freeQuantity} هدية)` : ''}
                          {o.deliveryIncluded ? ' · شامل التوصيل' : ' · التوصيل فوق السعر'}
                        </span>
                      </span>
                      <span className="text-end">
                        <Money value={o.price} currency={order.currency} minorUnit={order.minorUnit} className="block font-semibold" />
                        {o.discounted && <Money value={o.listPrice} currency={order.currency} minorUnit={order.minorUnit} className="block text-note text-[var(--sys-muted-foreground)] line-through" />}
                      </span>
                    </label>
                  ))
                )}
              </fieldset>

              <div className="space-y-2">
                <Button type="button" className="min-h-11 w-full" disabled={busy || confirmShut} onClick={() => confirmOrder()}>
                  تأكيد الطلب
                </Button>
                {needsCall && <CallRequiredPanel canLogContact busy={busy} onAnswered={() => void logTheCall('PHONE')} onWhatsapp={() => void logTheCall('WHATSAPP')} />}
                {(order.regionRequiredAr || !called || !pick) && (
                  <p className="text-note text-[var(--sys-muted-foreground)]">
                    {!called ? 'اتصلي بالزبون أول.' : !pick ? 'اختاري عرض قبل التأكيد.' : order.regionRequiredAr}
                  </p>
                )}
                <Button type="button" variant="secondary" className="min-h-11 w-full" disabled={busy || !called} aria-expanded={asking} onClick={() => setAsking((v) => !v)}>
                  طلب موعد
                </Button>
                {asking && (
                  <div className="space-y-2 rounded-lg border border-[var(--sys-border)] p-3">
                    <Input label="تاريخ وساعة الموعد" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                    <Input label="وقت بيفضّله (اختياري)" value={slot} maxLength={40} onChange={(e) => setSlot(e.target.value)} />
                    <Button type="button" className="min-h-11 w-full" disabled={busy || !when} onClick={() => appoint()}>
                      احفظ الموعد
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-[var(--sys-heading)]">ما ردّ</p>
                <div className="grid grid-cols-3 gap-2">
                  {NO_ANSWERS.map((n) => (
                    <Button key={n.result} type="button" variant="secondary" className="min-h-11" disabled={busy || noAnswerShut} onClick={() => noAnswer(n.result)}>
                      {n.label}
                    </Button>
                  ))}
                </div>
                {noAnswerShut && (
                  <p className="text-note text-[var(--sys-muted-foreground)]" aria-live="polite">
                    {proof?.state === 'NO_OPENED' ? 'بتنفتح بعد ما تكبسي «اتصال».' : `بتنفتح بعد ${waitSeconds} ثانية.`}
                  </p>
                )}
              </div>
            </>
          )}

          {problem && (
            <p role="alert" className="text-sm text-[var(--sys-destructive)]">
              {problem}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
