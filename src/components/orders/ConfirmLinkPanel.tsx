'use client';

import React, { useEffect, useState } from 'react';
import { RiCheckboxCircleLine, RiLink, RiPhoneLine } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { sendContactLine } from '@/lib/contact-line';
import { arDateTime } from '@/lib/format';
import {
  CONFIRM_LINK_SENT_NOTE, LINK_ANSWER_AR, confirmLinkMessage, confirmLinkWhatsapp, ringOnWhatsapp,
  type ConfirmLinkFacts, type LinkAnswer,
} from '@/lib/confirm-link-message';

/**
 * «رابط التأكيد» ON THE ORDER AND THE CALL CARD (2/12).
 *
 * Meta does not deliver a business WhatsApp to +963, and a Syrian customer's reply never reaches the system. So this
 * builds the owner's message with the order's real values and a signed one-tap link, and opens HER OWN WhatsApp on the
 * customer's number with it written (`wa.me`) — she presses send. Nothing leaves the company's number, and nothing is sent by
 * this screen. Her press writes the usual WhatsApp line in the contact log (`MESSAGE_SENT`, «انبعت رابط التأكيد») through
 * the contact door every press uses.
 *
 * «رنّة واتساب»: there is no API for a WhatsApp call, so it opens her WhatsApp on the customer's chat and she presses the
 * call button there — the screen says so.
 *
 * And what the customer tapped is said above both, for whoever opens the order: confirmed through the link, wants a change
 * (with his words), or says it is not his. Silent when there is nothing to say (`GET /api/orders/[id]/confirm-link`).
 */

interface Payload {
  stage: 'OPEN' | 'CONFIRMED' | 'CLOSED';
  answer: { kind: LinkAnswer; at: string | null; note: string | null } | null;
  phoneWorkingAt: string | null;
  link: { path: string; expiresAt: string; facts: ConfirmLinkFacts; phone: string | null; dialCode: string | null } | null;
  unavailableAr?: string;
}

const TONE: Record<LinkAnswer, string> = {
  CONFIRMED: 'border-[var(--sys-success)] bg-[var(--sys-success-soft)] text-[var(--sys-success)]',
  CONFIRM_HELD: 'border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]',
  CHANGE: 'border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]',
  NOT_MINE: 'border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] text-[var(--sys-destructive)]',
};

export const RING_HINT = 'ما في طريقة يرنّ النظام واتساب: «رنّة واتساب» بتفتحلك محادثة الزبون بواتسابك، واكبسي زر الاتصال من هونيك.';

/** Keyed by the order: a window that moves to another order starts this panel afresh (nothing of the last one is shown). */
export function ConfirmLinkPanel({ orderId }: { orderId: string }) {
  return <ConfirmLinkPanelFor key={orderId} orderId={orderId} />;
}

function ConfirmLinkPanelFor({ orderId }: { orderId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [sent, setSent] = useState<'link' | 'ring' | null>(null);
  const [notLogged, setNotLogged] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    apiJson<Payload>(`/api/orders/${orderId}/confirm-link`)
      .then((d) => live && setData(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [orderId]);

  if (!data || (!data.answer && !data.link && !data.unavailableAr)) return null;

  const link = data.link;
  const text = link && typeof window !== 'undefined' ? confirmLinkMessage(link.facts, `${window.location.origin}${link.path}`) : '';
  const waUrl = link?.phone ? confirmLinkWhatsapp(link.phone, link.dialCode, text) : '';
  const ringUrl = link?.phone ? ringOnWhatsapp(link.phone, link.dialCode) : '';

  const log = (result: 'MESSAGE_SENT' | 'OPENED') => {
    void sendContactLine({ orderId, method: 'WHATSAPP', result, ...(result === 'MESSAGE_SENT' ? { note: CONFIRM_LINK_SENT_NOTE } : {}) }).then((a) =>
      setNotLogged(a.state === 'refused' ? `ما انسجّلت المحاولة على الطلب${a.said ? ` — ${a.said}` : '.'}` : null)
    );
  };

  const btn =
    'min-h-11 md:min-h-8 inline-flex flex-1 md:flex-none items-center justify-center gap-1.5 rounded-lg border border-[var(--sys-border)] px-3 text-xs font-medium text-[var(--sys-foreground)] hover:border-[var(--sys-primary)]/50 hover:text-[var(--sys-primary)] disabled:opacity-50';

  return (
    <div data-confirm-link className="basis-full space-y-1.5">
      {data.answer && (
        <div role="status" className={`rounded-lg border p-2 text-note ${TONE[data.answer.kind]}`}>
          <p className="font-bold">{LINK_ANSWER_AR[data.answer.kind]}</p>
          {data.answer.note && (
            <p className="mt-0.5 text-[var(--sys-foreground)]" dir="auto">
              {data.answer.kind === 'CHANGE' ? `كتب: «${data.answer.note}»` : data.answer.note}
            </p>
          )}
          {data.answer.at && <p className="mt-0.5 text-[var(--sys-muted-foreground)]">{arDateTime(data.answer.at)}</p>}
        </div>
      )}
      {data.phoneWorkingAt && (
        <p className="inline-flex items-center gap-1 text-note text-[var(--sys-success)]">
          <RiCheckboxCircleLine className="h-4 w-4" aria-hidden /> الرقم شغّال — الزبون كبس على رابط التأكيد
        </p>
      )}
      {data.unavailableAr && <p className="text-note text-[var(--sys-muted-foreground)]">{data.unavailableAr}</p>}
      {link && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btn}
              disabled={!waUrl}
              title={waUrl ? 'يفتح واتسابك والرسالة مكتوبة مع الرابط — إنتِ بتكبسي إرسال' : 'رمز الدولة ناقص'}
              onClick={() => {
                window.open(waUrl, '_blank', 'noopener');
                log('MESSAGE_SENT');
                setSent('link');
              }}
            >
              <RiLink className="h-4 w-4" aria-hidden />
              رابط التأكيد
            </button>
            <button
              type="button"
              className={btn}
              disabled={!ringUrl}
              title={RING_HINT}
              onClick={() => {
                window.open(ringUrl, '_blank', 'noopener');
                log('OPENED');
                setSent('ring');
              }}
            >
              <RiPhoneLine className="h-4 w-4" aria-hidden />
              رنّة واتساب
            </button>
          </div>
          <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
            {sent === 'link'
              ? 'انفتح واتسابك والرسالة جاهزة — اكبسي إرسال، وبعدين «رنّة واتساب».'
              : sent === 'ring'
                ? 'انفتحت محادثة الزبون بواتسابك — اكبسي زر الاتصال من هونيك.'
                : RING_HINT}
          </p>
        </>
      )}
      {notLogged && (
        <p role="alert" className="text-note text-[var(--sys-destructive)]">
          {notLogged}
        </p>
      )}
    </div>
  );
}
