'use client';

import React, { useEffect, useRef, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { useSignedInUser } from '@/context/signed-in-user';
import { Button } from '@/components/ui/Button';
import { userCan } from '@/lib/can';
import { onAndroid } from '@/lib/call-helper/android';
import { markOnCall } from '@/lib/exposure';
import {
  lineRefusal, lineWaiting, resumeContactLines, sendContactLine, subscribeLines,
} from '@/lib/contact-line';
import {
  fillTemplate, orderDetailsContext, usesOrderDetails, whatsappAppLink, whatsappLink, whatsappReady, type FillContext, type MessageTemplate,
} from '@/lib/message-templates';
import { loadWhatsappHere, servedHere, type WhatsappHereView } from '@/lib/whatsapp/here-client';
import { RiChat3Line, RiMessage3Line, RiPhoneLine } from '@remixicon/react';

/** A press whose line did not land and is being sent again (`contact-line.ts`, the owner's ruling 4/11). */
export const LINE_RETRYING = 'ما انسجّلت المحاولة — عم نعيد';

/** The third button's words when the caller does not shorten them. */
const MESSAGE_LABEL = 'الرسائل النصية من الموبايل';

/** Why WhatsApp is shut on a local number — said beside the button, not guessed at. */
const NO_COUNTRY = 'رمز الدولة ناقص';

/**
 * CALL, SMS, WHATSAPP — from the row the parcel is on.
 *
 * Nothing goes through a gateway. The buttons open the phone's own apps
 * with the text already written, so the message leaves from the company's
 * number — the one the customer recognises and can reply to — and there is
 * no account, no key, no per-message cost and no delivery report nobody
 * reads.
 *
 * The templates are the company's own, edited in settings. Picking one is
 * two clicks because the alternative is typing the same sentence forty
 * times a day, which is where the wrong order number comes from.
 */

export function ContactButtons({
  phone,
  context,
  countryCode,
  compact,
  plain,
  orderId,
  onContacted,
  only,
  preferApp,
  callHref,
  omsChat,
  leadCall,
  messageLabel = MESSAGE_LABEL,
}: {
  /**
   * The words of the third button. Default: the long label every screen has always shown; «شغلي» passes «رسالة»
   * (the reference preview, spec §2.11) — the order panel and the classic desk keep the long one (§2.9).
   */
  messageLabel?: string;
  /** «شغلي»: «اتصال» is the large, filled one of the row; the others keep their look. */
  leadCall?: boolean;
  /**
   * A customer's own number with no order behind it (the customers screen): WhatsApp asks «واتساب OMS» or «واتساب الخارجي»
   * like an order's strip does (the owner, 27/11). Off for a courier's office or a rep — they are not the inbox's.
   */
  omsChat?: boolean;
  phone: string | null | undefined;
  context: FillContext;
  /**
   * The order this number belongs to — and the whole reason a press leaves
   * a trace.
   *
   * ── WHY THE LOGGING LIVES HERE AND NOT IN THE SCREENS ──
   *
   * It used to live in the screens, and exactly one of the four that show
   * a customer's number passed anything: «طلباتي». So a call placed from
   * the orders list, from the order window, from the tracking screen or
   * from the customers screen happened and the contact log never heard of
   * it — and the log is what the next agent reads before ringing the same
   * person again.
   *
   * Given an `orderId`, this component records the press itself. Nothing
   * to remember at the call site, and a screen added next year gets it by
   * passing the id it already has.
   *
   * Absent — a courier's office, a rep, a customer with no order in hand —
   * nothing is recorded, because there is nothing to record it against.
   */
  orderId?: string | null;
  /**
   * Called the moment something actually leaves — a message sent, a number
   * dialled. The queue screen counts contact attempts and closes an order
   * after three unanswered calls, so a contact it never hears about is a
   * contact that did not happen as far as every counter is concerned.
   *
   * Optional: the couriers screen contacts a rep, and there is no order to
   * count it against.
   */
  onContacted?: (method: 'PHONE' | 'SMS' | 'WHATSAPP') => void;
  /** Digits, e.g. "963" — wa.me needs the number in full international form. */
  countryCode?: string | null;
  compact?: boolean;
  /**
   * A number that is not a customer's — a courier's office, a rep.
   *
   * The ready-made messages are written about an order ("طلبك {رقم_الطلب}
   * خرج للتوصيل"), so offering them here would be offering nonsense. Call
   * and WhatsApp open empty, and SMS is dropped: there is nothing to pick.
   */
  plain?: boolean;
  /**
   * «ابعت واتساب» on the call sheet of «طلباتي»: the WhatsApp button alone — the same button, the same templates, the same
   * line in the log — because the call it follows has just been made.
   */
  only?: 'WHATSAPP';
  /**
   * On a phone, hand the chosen message to the WhatsApp app itself (`whatsappAppLink`) instead of going through the
   * browser. When the page has not moved a moment later (no app on this phone), the browser's link is offered beside it.
   */
  preferApp?: boolean;
  /**
   * «مساعد الاتصال»: the signed `intent://` link «طلباتي» hands over when she has a paired phone (`/api/confirmation/mine`
   * → `callHelperLink`). «اتصال» opens it in place of `tel:` — the app places the call and reads the call log; without the
   * app Chrome falls back to the same number in the dialler. Everything else about the press is unchanged: it is the same
   * anchor, and `noteContact('PHONE', 'OPENED')` writes the same line on the same click.
   *
   * ONLY ON AN ANDROID PHONE (`onAndroid`): on a laptop or an iPhone an `intent://` link does nothing, so there it is
   * today's `tel:` whatever the desk sent.
   */
  callHref?: string | null;
}) {
  const [templates, setTemplates] = useState<MessageTemplate[] | null>(null);
  /** `CHOOSE`: the two ways to WhatsApp (27/11) — the OMS inbox, or her own app with the ready messages (`WHATSAPP`). */
  const [open, setOpen] = useState<'SMS' | 'WHATSAPP' | 'CHOOSE' | null>(null);
  // Optional: the strip is drawn in places with no signed-in shell around it (a courier's office, tests) — there it offers no OMS.
  const currentUser = useSignedInUser();
  /**
   * «واتساب OMS» is offered to whoever may open the inbox on a strip that has an order to find the customer by — and, on a
   * customer's own number with no order (`omsChat`, the customers screen), to whoever may send from the company number.
   */
  const omsAllowed = !!orderId ? userCan(currentUser, 'whatsapp.view') : !!omsChat && userCan(currentUser, 'whatsapp.send');
  /**
   * «الواتساب للأردن بس» (the owner, 09/12): not offered in a store the company's number does not serve, nor for a customer of
   * a country it does not serve (`here-client.ts`). Until that is known it is offered as before; the server refuses anyway.
   */
  const [waHere, setWaHere] = useState<WhatsappHereView | null | undefined>(undefined);
  useEffect(() => {
    if (!omsAllowed) return;
    let live = true;
    void loadWhatsappHere().then((v) => live && setWaHere(v));
    return () => {
      live = false;
    };
  }, [omsAllowed]);
  const omsWhatsapp = omsAllowed && servedHere(waHere, phone, countryCode);
  const [omsBusy, setOmsBusy] = useState(false);
  const [omsError, setOmsError] = useState<string | null>(null);

  /**
   * «واتساب OMS» (the owner, 27/11): «يحولها للواتساب اللي داخل النظام». The order's conversation is found or opened on the
   * company's number (`/api/whatsapp/conversations/for-order`) and the inbox opens on it; she writes there, under the inbox's
   * own rules (a template when the 24-hour window is shut). Nothing is sent by this press and no contact line is written —
   * the message she sends in the inbox is the contact.
   */
  const openOmsWhatsapp = async () => {
    if (!orderId && !phone) return;
    setOmsBusy(true);
    setOmsError(null);
    try {
      // An order finds its customer by itself; a bare number is read the way the inbox's «محادثة جديدة» reads it.
      const r = await apiJson<{ id: string }>(orderId ? '/api/whatsapp/conversations/for-order' : '/api/whatsapp/conversations/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderId ? { orderId } : { phone }),
      });
      setOpen(null);
      window.location.assign(`/growth/whatsapp/inbox?c=${encodeURIComponent(r.id)}`);
    } catch (e) {
      setOmsError(e instanceof Error ? e.message : 'ما انفتح واتساب الـOMS');
    } finally {
      setOmsBusy(false);
    }
  };
  /** The log refused this press — said beside the strip, see `noteContact`. */
  const [notLogged, setNotLogged] = useState<string | null>(null);
  /** The browser's WhatsApp link, offered when the app's own address opened nothing (`preferApp`). */
  const [webFallback, setWebFallback] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** Read after mount, never during a render: the server has no navigator (see `onAndroid`). */
  const [android, setAndroid] = useState(false);
  useEffect(() => setAndroid(onAndroid()), []);
  /**
   * THE DIALLER, WHEN THE HELPER DID NOT OPEN.
   *
   * Chrome ignores a fallback that is not http(s), so with the app uninstalled the helper's link does not reach the
   * dialler. The same rule as WhatsApp's `preferApp`: still here and visible a moment after the press, the plain
   * `tel:` is offered beside the strip — a tap of hers. It writes no second line: the press above already did.
   */
  const [telFallback, setTelFallback] = useState<string | null>(null);

  /**
   * A LINE KEPT FOR ANOTHER TRY IS SAID WHILE IT WAITS (`contact-line.ts`), and a refusal a resend met is said as the
   * first refusal is. What this tab kept before a reload is picked up and sent from here.
   */
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!orderId) return;
    const look = () => {
      setRetrying(lineWaiting(orderId));
      const refused = lineRefusal(orderId);
      if (refused !== undefined) setNotLogged(notLoggedWords(refused));
    };
    look();
    resumeContactLines();
    return subscribeLines(look);
  }, [orderId]);

  useEffect(() => {
    if (!open || templates) return;
    apiJson<{ templates: MessageTemplate[] }>('/api/settings/messages')
      .then((d) => setTemplates(d.templates ?? []))
      .catch(() => setTemplates([]));
  }, [open, templates]);

  /**
   * THE LINES AND THE ADDRESS, READ WHEN A TEMPLATE ASKS FOR THEM.
   *
   * `context` is what the screen already had; no list row carries the order's lines. When the open picker holds a
   * wording that uses «المنتجات» / «الكمية» / «العنوان» / «تاريخ_الطلب» and there is an order behind the strip, the
   * order is read once and the four words filled from it. Until it answers (or fails) such a wording cannot be sent:
   * a message with the words blank is worse than a message a second late.
   */
  const [details, setDetails] = useState<Pick<FillContext, 'products' | 'quantity' | 'address' | 'orderDate'> | 'failed' | null>(null);
  // The strip may be re-used for another order (a list row re-keyed): what was read belongs to the first.
  useEffect(() => setDetails(null), [orderId]);
  const needsDetails = !!orderId && (templates ?? []).some((t) => t.active !== false && usesOrderDetails(t.body));
  useEffect(() => {
    if (!open || !needsDetails || details) return;
    let live = true;
    apiJson<{ order: Parameters<typeof orderDetailsContext>[0] }>(`/api/orders/${orderId}`)
      .then((d) => live && setDetails(orderDetailsContext(d.order)))
      .catch(() => live && setDetails('failed'));
    return () => {
      live = false;
    };
  }, [open, needsDetails, details, orderId]);
  const fillContext: FillContext = details && details !== 'failed' ? { ...context, ...details } : context;
  /** A wording that needs the order's lines while they are still being read. */
  const waiting = (t: MessageTemplate) => details === null && !!orderId && usesOrderDetails(t.body);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!phone) return null;

  /**
   * ONE LINE IN THE CONTACT LOG PER PRESS — AND NOT AN OUTCOME.
   *
   * `OPENED` says the dialler or WhatsApp was opened on this number, by
   * this employee, now. It is deliberately the weakest thing in
   * `CONTACT_RESULTS`: it is not counted toward the answer rate (that
   * reads `ANSWERED`) and not toward the 1/2/3 no-answer close (that reads
   * `NO_ANSWER` and `BUSY`). Whoever made the call still records what
   * happened with «لا يرد» or «تأكيد» afterwards.
   *
   * `MESSAGE_SENT` stays for a template actually chosen and handed to the
   * app with its text — more is known in that case, and it is already not
   * an outcome either.
   *
   * It never blocks the press — and it is SENT FIRST (the owner's ruling
   * 4/11). The request starts here, in the click, before the link's own
   * navigation opens the dialler, with `keepalive` so it outlives the page
   * being left; nothing is awaited first, so the call is not delayed. A
   * dropped connection or a failing server keeps the line and sends it
   * again until it lands (`contact-line.ts`) — with no line, the order she
   * is ringing is taken back ninety working minutes after she pulled it.
   * A refusal (a role the owner has not given `orders.contact_log`) must
   * not stop somebody ringing a customer.
   *
   * BUT A REFUSED LINE IS SAID, NOT SWALLOWED. On «طلباتي» this line is what
   * unlocks «تأكيد» and «تأجيل», and a refusal (403, 404) used to vanish: she
   * rang, saw nothing wrong, and the buttons stayed shut. The server's own
   * Arabic goes beside the strip; an English one is not shown to her.
   */
  const noteContact = (method: 'PHONE' | 'SMS' | 'WHATSAPP', result: 'OPENED' | 'MESSAGE_SENT') => {
    onContacted?.(method);
    if (!orderId) return;
    void sendContactLine({ orderId, method, result }).then((answer) => {
      // The call matters more than its line in the log — but she is told the line is missing, or on its way again.
      if (answer.state === 'refused') setNotLogged(notLoggedWords(answer.said));
      else setNotLogged(null);
    });
  };

  /**
   * Can this machine actually send an SMS?
   *
   * `sms:` is a phone thing. On a desktop browser the link resolves to
   * nothing at all: the button is pressed, the page does not move, and
   * there is no error — which reads as a broken screen rather than as "use
   * your phone for this". WhatsApp is different, because wa.me opens
   * WhatsApp Web perfectly well from a desk.
   */
  const onPhone =
    typeof navigator !== 'undefined' &&
    (navigator.maxTouchPoints > 1 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

  const waReady = whatsappReady(phone, countryCode);
  const tel = `tel:${phone.replace(/[^\d+]/g, '')}`;
  /** The helper's signed link — on an Android phone only; anywhere else «اتصال» is `tel:` exactly as before. */
  const helperHref = callHref && android ? callHref : null;

  /** WhatsApp with no message behind it — for a number that has no order. */
  const openPlainWhatsapp = () => {
    window.open(whatsappLink(phone!, countryCode), '_blank', 'noopener');
    noteContact('WHATSAPP', 'OPENED');
  };

  const send = (t: MessageTemplate) => {
    if (waiting(t)) return;
    const text = fillTemplate(t.body, fillContext);
    if (open === 'WHATSAPP' && preferApp && onPhone) {
      const web = whatsappLink(phone!, countryCode, text);
      window.location.href = whatsappAppLink(phone!, countryCode, text);
      // Still here a moment later: no app answered the address. The browser's link is a tap away — a tap of hers,
      // because a window opened by a timer is one every phone blocks.
      window.setTimeout(() => {
        if (document.visibilityState === 'visible') setWebFallback(web);
      }, 1500);
    } else if (open === 'WHATSAPP') {
      window.open(whatsappLink(phone!, countryCode, text), '_blank', 'noopener');
    } else {
      // `?body=` is what both iOS and Android accept today; older Nokia-era
      // handsets wanted `?` vs `&` differently and are not a concern here.
      window.location.href = `sms:${phone}?body=${encodeURIComponent(text)}`;
    }
    noteContact(open === 'WHATSAPP' ? 'WHATSAPP' : 'SMS', 'MESSAGE_SENT');
    setOpen(null);
  };

  /**
   * A THUMB IS 44 PIXELS; A MOUSE IS HAPPY WITH 28.
   *
   * Call, SMS and WhatsApp sat 4px apart as 28px squares (32px tall in the
   * full strip) beside 44px buttons — and a press on the wrong neighbour
   * dials a customer by mistake and writes a line in the contact log for
   * it. So a phone gets the 44px height and the desk keeps the compact size
   * a table cell has room for. The compact width is the old 28 under a 44
   * minimum that the desk takes away again, which keeps this inside the
   * utilities the stylesheet already carries. In the full strip the three
   * share the row on a phone instead of bunching at one end of it.
   */
  const size = compact ? 'h-11 w-7 min-w-11 md:h-7 md:min-w-0' : 'h-11 md:h-8 px-2 gap-1 text-xs flex-1 md:flex-none';
  const look = 'inline-flex items-center justify-center rounded-lg border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]';
  const btn = `${look} hover:text-[var(--sys-primary)] hover:border-[var(--sys-primary)]/50 transition-colors ${size}`;
  /** A shut button must not light up under the pointer — it would look alive. */
  const shutBtn = `${look} disabled:opacity-50 ${size}`;

  // Turned off means written but not offered — a template kept for next
  // season must not appear in the picker during this one.
  const shown = (templates ?? []).filter(
    (t) => t.active !== false && (t.channel === 'BOTH' || t.channel === open)
  );

  return (
    <div
      className={compact ? 'relative inline-flex items-center gap-1' : 'relative flex md:inline-flex items-center gap-2'}
      ref={box}
    >
      {/* A dialler is handed digits, not a formatted number: "+962 6 000
          0000" is how a person reads it, and some phones refuse it as a
          tel: target. The leading + is kept; everything decorative goes. */}
      {!only && (
        <a
          href={helperHref ?? tel}
          title="اتصال"
          className={
            leadCall
              ? 'inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--sys-primary)] px-4 text-sm font-bold text-[var(--sys-primary-foreground)] md:flex-none'
              : btn
          }
          onClick={() => {
            noteContact('PHONE', 'OPENED');
            // The time on this call is not idle time (IdleGuard, the owner's ruling 4/11).
            markOnCall();
            if (!helperHref) return;
            setTelFallback(null);
            window.setTimeout(() => {
              if (document.visibilityState === 'visible') setTelFallback(tel);
            }, 1500);
          }}
        >
          <RiPhoneLine className="w-4 h-4" />
          {!compact && 'اتصال'}
        </a>
      )}
      {/*
        SMS, AND WHY IT IS NOT A GREY BUTTON ON A DESK.
        `sms:` is a phone thing: on a desktop browser the link resolves to
        nothing at all — pressed, the page does not move, no error. A
        permanently disabled button there reads as a broken system rather
        than as «use your phone for this», which is the same fault the
        order window's arrows had.
        So it is not drawn, and the REASON is drawn in its place — in
        words, where the button would have been. In a table row (`compact`)
        there is no room for a sentence and no room for a lie either, so
        the strip is simply shorter there.
      */}
      {!plain && !only && onPhone && (
        <button
          type="button"
          title="رسالة نصية"
          onClick={() => setOpen(open === 'SMS' ? null : 'SMS')}
          className={btn}
        >
          <RiMessage3Line className="w-4 h-4" />
          {!compact && (messageLabel === MESSAGE_LABEL ? 'SMS' : messageLabel)}
        </button>
      )}
      {!plain && !only && !onPhone && !compact && (
        <span className="text-xs text-[var(--sys-muted)]">{messageLabel}</span>
      )}
      {/*
        A LOCAL NUMBER WITH NO COUNTRY IS NOT SENT TO WHATSAPP.
        wa.me drops the leading zero and reads the first digits as a country, so «0952554562» opened a chat
        with +95 (Myanmar) and the message about this order went to a stranger. Without a country code the
        button stays, shut, and says why — it works the moment the code arrives.
      */}
      <button
        type="button"
        title={waReady ? 'واتساب' : NO_COUNTRY}
        aria-label={waReady ? undefined : NO_COUNTRY}
        disabled={!waReady}
        onClick={
          plain && !omsWhatsapp
            ? openPlainWhatsapp
            : () => {
                setOmsError(null);
                // With the OMS inbox on offer the press asks which WhatsApp first; without it, her own app as always.
                setOpen(open ? null : omsWhatsapp ? 'CHOOSE' : 'WHATSAPP');
              }
        }
        className={waReady ? btn : shutBtn}
      >
        <RiChat3Line className="w-4 h-4" />
        {!compact && 'واتساب'}
      </button>
      {/* On a phone there is no hover: the reason is written, in the compact strip too. */}
      {!waReady && <span className="text-xs text-[var(--sys-muted)]">{NO_COUNTRY}</span>}

      {telFallback && (
        <a href={telFallback} className={btn} onClick={() => setTelFallback(null)}>
          ما فتح المساعد؟ اتصل من التلفون
        </a>
      )}

      {webFallback && (
        <a href={webFallback} target="_blank" rel="noopener" className={btn} onClick={() => setWebFallback(null)}>
          افتح واتساب من المتصفح
        </a>
      )}

      {notLogged && (
        <span role="alert" className="text-xs text-[var(--sys-destructive)]">
          {notLogged}
        </span>
      )}
      {retrying && !notLogged && (
        <span role="status" className="text-xs text-[var(--sys-destructive)]">
          {LINE_RETRYING}
        </span>
      )}

      {open && (
        <>
          {/* On a phone the list is a sheet, so it needs something to sit on
              — and a tap anywhere outside it has to close it, the same as
              the click-away does on a desk. */}
          <div className="fixed inset-0 z-30 bg-[var(--sys-sidebar)]/20 sm:hidden" onClick={() => setOpen(null)} />
          <div
            dir="rtl"
            /**
             * RiPhoneLine: a sheet pinned to the bottom of the SCREEN. The row this
             * button sits in belongs to a table that scrolls sideways, so a
             * menu anchored to the cell lands half off the display — which is
             * exactly where an agent would be reading it from.
             * Desk: the ordinary dropdown under the button.
             */
            className="fixed inset-x-2 bottom-2 z-40 max-h-[60vh] overflow-y-auto rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] shadow-overlay p-1.5 sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-full sm:end-0 sm:z-30 sm:mt-1 sm:w-72 sm:max-h-none sm:shadow-overlay"
          >
            {open === 'CHOOSE' ? (
              <div className="flex flex-col gap-1">
                <Button size="sm" variant="quiet" loading={omsBusy} onClick={() => void openOmsWhatsapp()} title="من رقم الشركة، بصندوق الواتس جوّا النظام">
                  واتساب OMS
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    // A plain number has no ready messages to pick: her WhatsApp opens on it at once.
                    if (plain) {
                      setOpen(null);
                      openPlainWhatsapp();
                    } else setOpen('WHATSAPP');
                  }}
                  title="من واتسابك على تلفونك، مع الرسائل الجاهزة">
                  واتساب الخارجي
                </Button>
                {omsError && (
                  <p role="alert" className="p-2 text-note text-[var(--sys-destructive)]">
                    {omsError}
                  </p>
                )}
              </div>
            ) : templates === null ? (
              <p className="p-2 text-xs text-[var(--sys-muted)]">جارٍ التحميل…</p>
            ) : shown.length === 0 ? (
              <p className="p-2 text-xs text-[var(--sys-muted)]">
                لا رسائل جاهزة لهذه القناة — أضِفها من إعدادات النظام.
              </p>
            ) : (
              shown.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => send(t)}
                  disabled={waiting(t)}
                  className="min-h-11 min-w-11 md:min-h-0 md:min-w-0 w-full text-start p-2.5 sm:p-2 rounded-lg hover:bg-[var(--sys-primary-soft)] active:bg-[var(--sys-primary-soft)] transition-colors"
                >
                  <span className="block text-xs font-semibold text-[var(--sys-heading)]">{t.name}</span>
                  {/* The filled text, not the template: what the customer will
                      actually read is the only useful preview. */}
                  <span className="block text-xs text-[var(--sys-muted-foreground)] line-clamp-2 mt-0.5">
                    {waiting(t) ? 'جارٍ التحميل…' : fillTemplate(t.body, fillContext)}
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** The refusal beside the strip: the server's Arabic when it spoke Arabic, our own words when it did not. */
function notLoggedWords(why: string | null): string {
  return why ? `ما انسجّلت المحاولة على الطلب — ${why}` : 'ما انسجّلت المحاولة على الطلب.';
}
