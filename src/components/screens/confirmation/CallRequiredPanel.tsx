'use client';

import React from 'react';
import { RiPhoneLine, RiWhatsappLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { ANSWERED_LOGGED_LABEL, CALL_REQUIRED_MESSAGE, WHATSAPP_LOGGED_LABEL } from '@/lib/call-gate-words';

/**
 * «سجّلي المكالمة أول» — what a shut yes/no says, WITH the buttons that open it, drawn right there (the owner's call-logging decision, 2026-12-08).
 *
 * The door refuses a confirm or a reject with no contact of hers on the order since her claim (`CALL_REQUIRED`); this panel is the same sentence and the two
 * log buttons that satisfy it — «العميل أجاب» (a call that was answered) and «تواصلت عالواتساب» — so the refusal is never a dead end. «لا يرد» stays where it
 * already is (it is a log line too, and it is the card's own button). One component for the desk card, «شغلي», the order window and the win-back card.
 */
export function CallRequiredPanel({
  canLogContact,
  busy,
  answeredLock,
  onAnswered,
  onWhatsapp,
  message = CALL_REQUIRED_MESSAGE,
}: {
  canLogContact: boolean;
  busy?: boolean;
  /** The sentence that keeps «العميل أجاب» shut (nobody has rung yet), or null. WhatsApp is never held by it. */
  answeredLock?: string | null;
  onAnswered: () => void;
  onWhatsapp: () => void;
  message?: string;
}) {
  return (
    <div data-call-required className="w-full space-y-2 rounded-md border border-[var(--sys-warning)]/40 bg-[var(--sys-warning-soft)] p-2" role="status">
      <p className="text-note leading-relaxed text-[var(--sys-warning)]">{message}</p>
      {canLogContact ? (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onAnswered}
            disabled={busy || !!answeredLock}
            title={answeredLock ?? undefined}
            aria-disabled={busy || !!answeredLock || undefined}
            className="w-full min-w-0"
          >
            <RiPhoneLine className="h-4 w-4" />
            {ANSWERED_LOGGED_LABEL}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={onWhatsapp} disabled={busy} aria-disabled={busy || undefined} className="w-full min-w-0">
            <RiWhatsappLine className="h-4 w-4" />
            {WHATSAPP_LOGGED_LABEL}
          </Button>
        </div>
      ) : (
        <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">تسجيل الاتصال يحتاج صلاحية ما عندك — اطلبها من المسؤول.</p>
      )}
    </div>
  );
}
