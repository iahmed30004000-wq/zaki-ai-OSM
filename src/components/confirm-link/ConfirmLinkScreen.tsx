import React from 'react';
import type { ConfirmLinkView, LinkRefusal } from '@/lib/confirm-link';
import { CHANGE_NOTE_MAX_CHARS } from '@/lib/confirm-link-message';

/**
 * «رابط التأكيد» — WHAT THE CUSTOMER SEES (`/c/<token>`), in plain Syrian, light, one column.
 *
 * Drawn on the server from `ConfirmLinkView` and nothing else — the store's name, his FIRST name, the goods, the total and
 * the region. That type carries no phone, no address, no full name and no order number, so this screen cannot print them
 * (`the-confirm-link-page-shows-no-phone-or-address.test.tsx` holds it). Every button is a plain HTML form posting to the
 * public door, which answers with a 303 back here: no script is needed on an old phone, and the page after the tap is
 * whatever the database recorded — a second tap shows the same answer.
 */

type Read = LinkRefusal | { ok: false; reason: 'BUSY' } | { ok: true; view: ConfirmLinkView };

/** The door's short reasons (`?e=` on the way back), in his words. */
const SAID: Record<string, string> = {
  busy: 'كبست كتير ورا بعض. استنّى شوي وجرّب كمان مرة.',
  note: 'اكتب شو بدك تعدّل (مثلاً العنوان أو الكمية) وبعدين اكبس «ابعت».',
  long: 'الرسالة طويلة كتير — اختصرها شوي.',
  pick: 'اختار واحد من الأزرار.',
  error: 'صار خطأ عنا. جرّب كمان شوي، أو استنّى اتصالنا.',
};

const DONE: Record<NonNullable<ConfirmLinkView['answer']>['kind'], React.ReactNode> = {
  CONFIRMED: (
    <>
      <span className="cl-ok">تمام، تأكّد طلبك ✓</span> شكراً إلك 🌷 رح نجهّزه ونبعتلك ياه بأقرب وقت.
    </>
  ),
  CONFIRM_HELD: <>وصلنا تأكيدك 🌷 في تفصيل صغير ناقص، رح نتواصل معك لنكمّله.</>,
  CHANGE: <>وصلنا شو بدك تعدّل 👍 رح نتصل فيك لنظبّطه سوا.</>,
  NOT_MINE: <>تمام، سجّلنا إنو الطلب مش إلك. ما رح نزعجك، وسامحنا عالإزعاج 🙏</>,
};

function Shell({ storeName, children }: { storeName?: string; children: React.ReactNode }) {
  return (
    <main className="cl" dir="rtl" lang="ar">
      <section className="cl-card">
        {storeName && <p className="cl-store">{storeName}</p>}
        {children}
      </section>
      <p className="cl-foot">رابط خاص بطلبك — لا تبعته لحدا.</p>
    </main>
  );
}

export function ConfirmLinkScreen({ token, read, error }: { token: string; read: Read; error?: string | null }) {
  if (!read.ok && read.reason === 'BUSY') {
    return (
      <Shell>
        <p role="alert" className="cl-done">
          {SAID.busy}
        </p>
      </Shell>
    );
  }
  if (!read.ok) {
    return (
      <Shell>
        <h1 className="cl-h">{read.reason === 'EXPIRED' ? 'هالرابط خلصت مدّته' : 'هالرابط مش صحيح'}</h1>
        <p className="cl-done">
          {read.reason === 'EXPIRED'
            ? 'ولا يهمك، رح نتواصل معك لنأكّد الطلب.'
            : 'تأكد إنك فتحت الرابط كامل متل ما وصلك. وإذا ما زبط، استنّى اتصالنا.'}
        </p>
      </Shell>
    );
  }

  const v = read.view;
  const action = `/api/public/confirm-link/${encodeURIComponent(token)}`;
  const greeting = v.firstName ? `أهلين ${v.firstName} 🌷` : 'أهلين 🌷';

  return (
    <Shell storeName={v.storeName}>
      <h1 className="cl-h">{greeting}</h1>
      {error && SAID[error] && (
        <p role="alert" className="cl-warn">
          {SAID[error]}
        </p>
      )}
      <ul className="cl-goods">
        {v.items.map((i, n) => (
          <li key={n}>
            {i.name} × {i.quantity}
            {i.freeQuantity > 0 && ` (+${i.freeQuantity} هدية)`}
          </li>
        ))}
      </ul>
      <div className="cl-row">
        <span>المجموع</span>
        <b dir="ltr">{v.totalText}</b>
      </div>
      {v.region && (
        <div className="cl-row">
          <span>التوصيل لـ</span>
          <b>{v.region}</b>
        </div>
      )}

      {v.answer ? (
        <p role="status" className="cl-done">
          {DONE[v.answer.kind]}
        </p>
      ) : v.stage === 'CLOSED' ? (
        <p role="status" className="cl-done">
          هالطلب ما عاد ينعدّل من هون. إذا عندك سؤال، تواصل معنا.
        </p>
      ) : (
        <>
          {v.stage === 'CONFIRMED' && (
            <p role="status" className="cl-done">
              <span className="cl-ok">طلبك مأكَّد ✓</span> إذا بدك تعدّل شي، خبّرنا من هون.
            </p>
          )}
          <div className="cl-btns">
            {v.stage === 'OPEN' && (
              <form method="post" action={action}>
                <input type="hidden" name="answer" value="CONFIRM" />
                <button type="submit" className="cl-btn cl-yes">
                  أكّد الطلب
                </button>
              </form>
            )}
            <details className="cl-edit">
              <summary className="cl-btn">بدي عدّل</summary>
              <form method="post" action={action}>
                <input type="hidden" name="answer" value="CHANGE" />
                <textarea name="note" required maxLength={CHANGE_NOTE_MAX_CHARS} placeholder="شو بدك تعدّل؟ مثلاً العنوان أو الكمية" />
                <button type="submit" className="cl-btn">
                  ابعت
                </button>
              </form>
            </details>
            <form method="post" action={action}>
              <input type="hidden" name="answer" value="NOT_MINE" />
              <button type="submit" className="cl-btn cl-quiet">
                مش أنا / ما طلبت
              </button>
            </form>
          </div>
        </>
      )}
    </Shell>
  );
}
