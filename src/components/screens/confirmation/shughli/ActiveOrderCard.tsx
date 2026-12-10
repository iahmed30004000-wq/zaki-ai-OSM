'use client';

import { returnPercent } from '@/lib/shughli/my-day-words';
import React from 'react';
import { RiPencilLine, RiShieldFlashLine, RiSparkling2Line } from '@remixicon/react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Money } from '@/components/ui/Money';
import { CopyValue } from '@/components/orders/CopyValue';
import { ContactButtons } from '@/components/orders/ContactButtons';
import { CustomerHistoryButton } from '@/components/orders/CustomerHistory';
import { OrderStateBadge } from '@/components/orders/OrderStateBadge';
import { IntakeNotice } from '@/components/orders/IntakeNotice';
import { DuplicateSuspectNotice } from '@/components/orders/DuplicateSuspectNotice';
import { OrderNotes as CustomerNote } from '@/components/orders/OrderGoods';
import { orderNumberToCopy } from '@/lib/copy-values';
import { cardTone, noAnswerWords, roundWords } from '@/lib/no-answer-tone';
import { POST_ORDER_ADDITION_AR } from '@/lib/post-order-offer-copy';
import { arDate } from '@/lib/format';
import { RISK_LABEL, ResponseClock, CardMeta, type CardDesk, type CardOrder } from '../OrderCard';
import { CardFactsBox } from '../CardFactsBox';
import type { PostponeValue } from '../ActionDialogs';
import { CallTracker } from './CallTracker';
import { CardDetails } from './CardDetails';
import { OutcomeButtons } from './OutcomeButtons';
import { UpsellLine } from './UpsellLine';
import { TypeBadge } from '../TypeBadge';
import { outcomeLocks } from './outcome-locks';
import { RequiredBlock, type FieldEditors } from '../fields/RequiredBlock';
import { requiredStateOf } from '@/lib/missing-chips';
import { confirmButtonWords } from '@/lib/required-before-confirm';

/**
 * THE ONE ORDER ON HER SCREEN. Its first look holds what the call needs — the status and number, how long it has waited, the customer, the goods and the
 * price, the warnings, «اتصال» and the outcomes — and the rest is under «تفاصيل وتعديل». It decides nothing: the locks are `outcome-locks.ts` (the desk's own
 * gates), and every press is one of the screen's senders.
 */

export interface ActivePresses<O> {
  onOpenOrder: (order: O) => void;
  onConfirm: (order: O) => void;
  onNoAnswer: (order: O) => void;
  onBusy: (order: O) => void;
  onUnreachable: (order: O) => void;
  /** `true` once the door took it — the panel that asked closes then, not before. */
  onSchedule: (order: O, value: PostponeValue) => Promise<boolean> | void;
  onReject: (order: O, value: { rejectionReason: string; note: string }) => Promise<boolean> | void;
  onWrongNumber: (order: O) => Promise<boolean>;
  onAnswered: (order: O) => void;
  onDialog: (kind: 'assist', order: O) => void;
  onContacted: (order: O, method: 'PHONE' | 'SMS' | 'WHATSAPP') => void;
  /** The log buttons of the call-before-decision panel: «العميل أجاب» (PHONE) or «تواصلت عالواتساب» (WHATSAPP). */
  onLogCall?: (order: O, method: 'PHONE' | 'WHATSAPP') => void;
}

export function ActiveOrderCard<O extends CardOrder & { customer: { phone?: string }; dueAt?: string | null }>({
  order,
  closed,
  domId,
  flash,
  data,
  busy,
  phone,
  canLogContact,
  canAskAssistant,
  mayWriteNote,
  mayReadInsights,
  proofOn,
  lock,
  contactFirstText,
  holderId,
  regionGate,
  winbackBlock,
  editor,
  fieldEditors,
  why,
  pressedAt,
  offsetMs,
  paired,
  presses,
}: {
  order: O;
  /** Closed today by the last «ما ردّ»: read only, no press at all. */
  closed?: boolean;
  domId: string;
  flash: boolean;
  data: CardDesk;
  busy: boolean;
  phone: boolean;
  canLogContact: boolean;
  canAskAssistant: boolean;
  mayWriteNote: boolean;
  mayReadInsights: boolean;
  proofOn: boolean;
  lock: { text: string | null; wait: boolean };
  contactFirstText: string;
  holderId: string | null;
  regionGate?: React.ReactNode;
  /** A win-back card's lost order, offer and presses. */
  winbackBlock?: React.ReactNode;
  /** «تعديل الطلب»: the inline fields, drawn by the screen. Absent = the button opens the order window. */
  editor?: React.ReactNode;
  /** Part 5: the inline editors of the fields the store asks for, drawn by the screen. */
  fieldEditors?: FieldEditors;
  why?: string;
  pressedAt: number | null;
  offsetMs: number;
  paired: boolean;
  presses: ActivePresses<O>;
}) {
  const planned = !!data.cadenceOn;
  const closesNow = planned ? !!order.closesOnNext : !data.rounds && Math.max(0, data.noAnswerLimit - order.noAnswerCount) <= 1;
  const attemptWords = order.attemptWords ?? (order.noAnswerCount > 0 ? (data.rounds ? roundWords(order.noAnswerCount, data.noAnswerLimit) : noAnswerWords(order.noAnswerCount)) : null);
  const [heard, setHeard] = React.useState(false);
  const locks = outcomeLocks({ attempts: order._count.contactAttempts, regionId: order.regionId, proof: lock, contactFirstText, helperReading: paired && heard, variantRequired: order.variantRequired, callLogged: order.callLogged });
  const risk = order.risk;
  // «الزبون رجع رن»: he rang us — no «اتصال», «واتساب» or «لا يرد» on this hold (card v2).
  const callbackHold = order.facts?.callback === true;
  const [editing, setEditing] = React.useState(false);
  const asked = requiredStateOf(order);

  return (
    <article id={domId} data-active-order className={`scroll-mt-24 rounded-lg${flash ? ' ring-2 ring-[var(--sys-primary)]' : ''}`}>
      <Card padding="sm" className={`space-y-1.5 ${cardTone(order.noAnswerCount, data.noAnswerLimit, closed)}`}>
        <header className="flex flex-wrap items-center gap-2">
          {!closed && <TypeBadge badge={order.typeBadge} duplicate={!!order.facts?.duplicate} />}
          <OrderStateBadge state={order.state} testStore={order.testStore} />
          <span className="inline-flex items-center gap-1">
            <strong className="font-semibold text-[var(--sys-heading)]" dir="ltr">{order.orderNumber}</strong>
            <CopyValue text={orderNumberToCopy(order.orderNumber)} noun="رقم الطلب" shown={order.orderNumber} />
          </span>
          {attemptWords && !closed && attemptWords !== order.typeBadge?.detail && <span className="text-note font-medium text-[var(--sys-warning)]">{attemptWords}</span>}
          {!closed && order.dueWords && <span className="rounded-md border border-[var(--sys-border)] bg-[var(--sys-surface)] px-2 py-0.5 text-note tabular-nums text-[var(--sys-muted-foreground)]">{order.dueWords}</span>}
          <ResponseClock claimedAt={order.claimedAt} firstActionAt={order.firstActionAt} serverNow={data.serverNow} />
        </header>

        {!closed && <CardMeta order={order} serverNow={data.serverNow} />}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-base font-bold text-[var(--sys-heading)]">
            <span dir="auto">{order.customer.fullName}</span>
            <span className="font-normal text-[var(--sys-muted-foreground)]"> · </span>
            <span dir="auto" className="text-sm font-normal text-[var(--sys-foreground)]">{order.customer.city}</span>
          </p>
          {order.previousOrders > 0 && (
            <CustomerHistoryButton customerId={order.customer.id} orderId={order.id} previousOrders={order.previousOrders} label="طلبات سابقة" holderId={holderId} />
          )}
        </div>

        <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
          <ul className="min-w-0 flex-1 text-sm text-[var(--sys-foreground)]">
            {order.items.map((it) => (
              <li key={it.id}>
                {it.productName} × {it.quantity}
                {it.freeQuantity > 0 && ` (+${it.freeQuantity} هدية)`}
                {it.variantSummary && <span className="font-semibold text-[var(--sys-heading)]"> — {it.variantSummary}</span>}
              </li>
            ))}
            {order.addOns?.map((a) => (
              <li key={a.id}>
                {POST_ORDER_ADDITION_AR}: {a.productName} ×{a.quantity} ({a.total})
              </li>
            ))}
          </ul>
          <span className="text-base font-bold tabular-nums text-[var(--sys-heading)]" dir="ltr">
            <Money value={order.totalAmount} currency={order.currency} />
          </span>
        </div>
        {winbackBlock}
        {!closed && <CardFactsBox facts={order.facts} />}
        {asked && !closed && <RequiredBlock chips={asked.chips} editors={fieldEditors} cardId={domId} />}
        {risk && (
          <p>
            <span className={`rounded-md border px-2 py-0.5 text-note ${RISK_LABEL[risk.tier].cls}`}>
              {RISK_LABEL[risk.tier].text} · {returnPercent(risk.returnRate)}% مرتجع من {risk.orders} طلب
            </span>
          </p>
        )}
        {risk?.requiresPrepaymentOrApproval && (
          <p className="flex items-center gap-2 rounded-lg border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] p-2 text-note text-[var(--sys-destructive)]">
            <RiShieldFlashLine className="h-4 w-4 shrink-0" /> عميل عالي الخطورة: يتطلب دفعاً مسبقاً أو موافقة المشرف.
          </p>
        )}
        <CustomerNote customer={order.customerNotes} />
        {order.postponedUntil && (
          <p className="text-note text-[var(--sys-warning)]">
            مؤجل حتى <span dir="ltr">{arDate(order.postponedUntil)}</span>
            {order.postponePreferredTime && ` · ${order.postponePreferredTime}`} · تأجيل رقم {order.postponeCount}
          </p>
        )}

        {closed ? (
          <p className="border-t border-[var(--sys-destructive-border)] pt-1 text-note leading-relaxed text-[var(--sys-destructive)]">
            أُغلق اليوم تلقائيّاً — {order.closedWords ?? noAnswerWords(order.noAnswerCount)}. للقراءة فقط، وإعادةُ فتحِه من مركز التأكيد بيد مَن يملك ذلك.
          </p>
        ) : (
          <>
            <IntakeNotice orderId={order.id} />
            {!order.facts?.duplicate && <DuplicateSuspectNotice orderId={order.id} />}
            {mayReadInsights && <UpsellLine orderId={order.id} />}
            {canLogContact && !callbackHold && (
              <div data-contact-row>
                <ContactButtons
                  leadCall={phone}
                  messageLabel="رسالة"
                  phone={order.customer.rawPhone}
                  countryCode={data.dialCode}
                  context={{ orderNumber: order.orderNumber, customerName: order.customer.fullName, amount: order.totalAmount, region: order.customer.city }}
                  orderId={order.id}
                  callHref={order.callHelperLink}
                  onContacted={(method) => presses.onContacted(order, method)}
                />
              </div>
            )}
            <CallTracker
              key={order.id}
              orderId={order.id}
              claimedAt={order.claimedAt}
              pressedAt={pressedAt}
              offsetMs={offsetMs}
              paired={paired}
              proof={proofOn ? { text: locks.noAnswer } : null}
              onReading={setHeard}
            />
            <OutcomeButtons
              key={`outcomes-${order.id}`}
              locks={locks}
              attempts={order._count.contactAttempts}
              busy={busy}
              canLogContact={canLogContact && !callbackHold}
              moderatorEntered={!!order.moderatorId}
              proofOn={proofOn}
              planOn={planned}
              postponeCount={order.postponeCount}
              contactFirstText={contactFirstText}
              attemptLine={order.attemptWords ?? (!data.rounds && !planned ? <span dir="ltr">{order.noAnswerCount}/{data.noAnswerLimit}</span> : null)}
              noAnswerHint={order.noAnswerHint}
              closesNow={closesNow}
              regionGate={regionGate}
              confirmWords={asked ? confirmButtonWords(asked.missing) : undefined}
              confirmMissing={asked ? asked.missing.length > 0 : undefined}
              presses={{
                onConfirm: () => presses.onConfirm(order),
                onNoAnswer: () => presses.onNoAnswer(order),
                onBusy: () => presses.onBusy(order),
                onUnreachable: () => presses.onUnreachable(order),
                onSchedule: (value) => presses.onSchedule(order, value),
                onReject: (value) => presses.onReject(order, value),
                onWrongNumber: () => presses.onWrongNumber(order),
                onAnswered: () => presses.onAnswered(order),
                onLogCall: presses.onLogCall ? (method) => presses.onLogCall?.(order, method) : undefined,
              }}
            />
            {order.facts?.lastAttempt && <p data-last-attempt className="text-note leading-relaxed text-[var(--sys-warning)]">{order.facts.lastAttempt}</p>}
            {/* «تعديل الطلب» on every card, outlined blue; with the inline fields it opens them here, without it the order window. */}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full border-[var(--sys-primary)] text-[var(--sys-primary)]"
              disabled={order._count.contactAttempts === 0}
              aria-disabled={order._count.contactAttempts === 0 || undefined}
              title={order._count.contactAttempts === 0 ? contactFirstText : undefined}
              onClick={() => (editor ? setEditing((v) => !v) : presses.onOpenOrder(order))}
            >
              <RiPencilLine className="h-4 w-4" />
              تعديل الطلب
            </Button>
            {/* The card is keyed by its order, and the panel is drawn only while its button is enabled: it never stands open on an order whose edit is shut. */}
            {editing && editor && order._count.contactAttempts > 0 && editor}
            {canAskAssistant && (
              <Button type="button" variant="quiet" size="sm" onClick={() => presses.onDialog('assist', order)}>
                <RiSparkling2Line className="h-4 w-4" />
                مساعد التأكيد
              </Button>
            )}
          </>
        )}
        <CardDetails
          key={`details-${order.id}`}
          order={order}
          why={why}
          openLocked={order._count.contactAttempts === 0}
          openLockedText={contactFirstText}
          mayWriteNote={mayWriteNote}
          mayReadInsights={mayReadInsights}
          readOnly={!!closed}
          onOpenOrder={() => presses.onOpenOrder(order)}
        />
      </Card>
    </article>
  );
}
