'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { RiPhoneLine, RiShoppingBagLine, RiWhatsappLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Input';
import { Money } from '@/components/ui/Money';
import { useToast } from '@/components/ui/Toast';
import { RejectDialog } from '@/components/screens/confirmation/ActionDialogs';
import { apiJson } from '@/lib/api-client';
import { sendContactLine } from '@/lib/contact-line';
import { markOnCall } from '@/lib/exposure';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ORDERS BESIDE THE CHAT, AND HER FOUR PRESSES (the owner, 02/12: «أكّد/عدّل/ألغي/رنّة»).
 *
 * The customer's latest orders (`inbox-orders.ts` — his, in her envelope, of this number's country): product, pieces, total,
 * region, status. Each order's presses go through the doors every other screen uses — nothing here decides on its own:
 *
 *   «أكّد»  — the confirmation door, `{ action: 'confirm', expectedVersion }`. Its rules stand (she must hold it where holding
 *            is the rule, the offer, the twin check…); its Arabic refusal is said as it came.
 *   «عدّل»  — opens the order's page, where its own doors edit it.
 *   «ألغي»  — the confirmation door with `expectedVersion`: before confirmation it is the desk's «إلغاء الطلب» (a reason, a
 *            note for «سبب آخر», the reasons that need a word with him shut without a contact attempt — `RejectDialog`);
 *            a confirmed order is `cancel`, which needs a reason of five letters and the cancel key — the door asks both.
 *   «رنّة»  — opens HER phone's dialler (`tel:`) or WhatsApp (`wa.me`) on the customer's number, and leaves the contact line
 *            every call leaves. THERE IS NO AUTOMATIC CALL: the system rings nobody — the screen says so in words.
 * ═══════════════════════════════════════════════════════════════════════
 */
export interface InboxOrderView {
  id: string;
  orderNumber: string;
  version: number;
  confirmationStatus: string;
  confirmationStatusAr?: string;
  status?: string;
  product: string | null;
  pieces: number;
  totalAmount: number;
  currency: string;
  region: string | null;
  phone: string | null;
  attempts: number;
}

const ENDED = new Set(['REJECTED', 'CANCELLED']);

/** The confirmation door's body for «ألغي» — what the press sends, kept apart so it is tested without a screen. */
export function cancelBody(
  o: Pick<InboxOrderView, 'confirmationStatus' | 'version'>,
  value: { rejectionReason?: string; note: string }
): Record<string, unknown> {
  if (o.confirmationStatus === 'CONFIRMED') return { action: 'cancel', expectedVersion: o.version, note: value.note.trim() };
  return { action: 'reject', expectedVersion: o.version, rejectionReason: value.rejectionReason, note: value.note, rejectionNote: value.note };
}

/** The international digits, for `tel:+…` and `wa.me/…`. */
const digitsOf = (p: string | null | undefined) => String(p ?? '').replace(/[^\d]/g, '');

export function InboxOrderPanel({
  orders,
  customerPhone,
  onChanged,
}: {
  orders: InboxOrderView[];
  /** The conversation's WhatsApp number (full international digits) — what «رنّة» opens. */
  customerPhone: string;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [ending, setEnding] = useState<InboxOrderView | null>(null);
  const [note, setNote] = useState('');

  const press = async (o: InboxOrderView, body: Record<string, unknown>, said: string) => {
    setBusy(o.id);
    try {
      await apiJson(`/api/orders/${o.id}/confirmation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      toast.done(said);
      onChanged();
      return true;
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'ما زبط');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const ring = (o: InboxOrderView, how: 'tel' | 'wa') => {
    const d = digitsOf(customerPhone) || digitsOf(o.phone);
    if (!d) return;
    // The line first (it outlives the page), then her phone — as `ContactButtons` does on every other call.
    void sendContactLine({ orderId: o.id, method: how === 'tel' ? 'PHONE' : 'WHATSAPP', result: 'OPENED' });
    if (how === 'tel') {
      markOnCall();
      window.location.href = `tel:+${d}`;
    } else {
      window.open(`https://wa.me/${d}`, '_blank', 'noopener,noreferrer');
    }
  };

  if (orders.length === 0) {
    return (
      <p className="text-note text-[var(--sys-muted)] flex items-center gap-1">
        <RiShoppingBagLine className="w-4 h-4" /> لا طلبَ لهذا الرقم بعد بهالبلد.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {orders.map((o) => {
        const ended = ENDED.has(o.confirmationStatus);
        const confirmed = o.confirmationStatus === 'CONFIRMED';
        return (
          <div key={o.id} className="p-2.5 rounded-lg bg-[var(--sys-surface)] space-y-1.5 text-note">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/orders/${o.id}`} className="font-semibold text-[var(--sys-primary)] hover:underline" dir="ltr">
                #{o.orderNumber}
              </Link>
              <span className="text-[var(--sys-muted-foreground)]">{o.confirmationStatusAr || o.confirmationStatus}</span>
            </div>
            <p className="text-[var(--sys-heading)]">
              {o.product || '—'} · {o.pieces} قطعة
            </p>
            <p className="flex items-center justify-between gap-2 text-[var(--sys-muted-foreground)]">
              <span>{o.region || 'بلا منطقة'}</span>
              <span className="font-semibold text-[var(--sys-heading)]" dir="ltr">
                <Money value={o.totalAmount} currency={o.currency} />
              </span>
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {!ended && !confirmed && (
                <Button size="sm" disabled={busy !== null} loading={busy === o.id} onClick={() => void press(o, { action: 'confirm', expectedVersion: o.version }, `انأكّد ${o.orderNumber}`)}>
                  أكّد
                </Button>
              )}
              <Link href={`/orders/${o.id}`} className="inline-flex items-center px-2.5 py-1 rounded-lg border border-[var(--sys-border)] font-semibold text-[var(--sys-heading)] hover:bg-[var(--sys-primary-soft)]">
                عدّل
              </Link>
              {!ended && (
                <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => { setNote(''); setEnding(o); }}>
                  ألغي
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => ring(o, 'tel')} title="بيفتح الاتصال من جهازك — ما في اتصال تلقائي">
                <RiPhoneLine className="w-4 h-4 ml-1" /> رنّة
              </Button>
              <Button size="sm" variant="quiet" onClick={() => ring(o, 'wa')} title="بيفتح واتساب جهازك على رقم الزبون">
                <RiWhatsappLine className="w-4 h-4" />
              </Button>
            </div>
          </div>
        );
      })}
      <p className="text-note text-[var(--sys-muted)]">«رنّة» بتفتح الاتصال من جهازك — النظام ما بيتصل لحاله بحدا.</p>

      {ending && ending.confirmationStatus !== 'CONFIRMED' && (
        <RejectDialog
          open
          orderNumber={ending.orderNumber}
          busy={busy === ending.id}
          hasAttempt={ending.attempts > 0}
          onClose={() => setEnding(null)}
          onSubmit={(v) => {
            void press(ending, cancelBody(ending, v), `انلغى ${ending.orderNumber}`).then((ok) => ok && setEnding(null));
          }}
        />
      )}
      {ending && ending.confirmationStatus === 'CONFIRMED' && (
        <Modal
          isOpen
          onClose={() => setEnding(null)}
          title="إلغاء طلب مؤكَّد"
          subtitle={ending.orderNumber}
          maxWidth="sm"
          footer={
            <div className="flex gap-2">
              <Button variant="danger" loading={busy === ending.id} disabled={note.trim().length < 5} onClick={() => void press(ending, cancelBody(ending, { note }), `انلغى ${ending.orderNumber}`).then((ok) => ok && setEnding(null))}>
                ألغِ الطلب
              </Button>
              <Button variant="secondary" onClick={() => setEnding(null)}>
                تراجع
              </Button>
            </div>
          }
        >
          <Textarea label="سبب الإلغاء" value={note} rows={3} helperText="خمس أحرف على الأقل — بينسجّل باسمك." onChange={(e) => setNote(e.target.value)} />
        </Modal>
      )}
    </div>
  );
}
