'use client';

import React, { useState } from 'react';
import { RiArrowDownSLine, RiCheckboxCircleLine, RiCloseCircleLine, RiPhoneLine, RiPhoneLockLine, RiRefreshLine, RiTimerLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { REGION_REQUIRED_MESSAGE } from '@/lib/confirmation-queue-messages';
import { CALL_PROOF_WORDS } from '@/lib/call-proof-words';
import { PICKABLE_REJECTION_REASONS } from '@/lib/confirmation-workflow';
import type { PostponeValue } from '../ActionDialogs';
import { CallRequiredPanel } from '../CallRequiredPanel';
import { InlineReject, InlineSchedule } from './InlineChoices';
import type { OutcomeLocks } from './outcome-locks';

/**
 * THE OUTCOMES OF «شغلي», GROUPED THE WAY THE CALL GOES: «ردّ» · «ما ردّ» · «غير هيك». The desk's own flow, drawn another way: every press calls the sender the
 * screen already has, every lock comes from `outcome-locks.ts`, and a button that is shut says why in words (a phone has no tooltip).
 */

export interface OutcomePresses {
  onConfirm: () => void;
  onNoAnswer: () => void;
  onBusy: () => void;
  onUnreachable: () => void;
  /** Resolves `true` once the door took it: the panel closes then. A refusal leaves it open with what she chose. */
  onSchedule: (value: PostponeValue) => Promise<boolean> | void;
  onReject: (value: { rejectionReason: string; note: string }) => Promise<boolean> | void;
  /** Resolves true once the «رقم خاطئ» line is on the order — the reasons then open with it chosen. */
  onWrongNumber: () => Promise<boolean>;
  onAnswered: () => void;
  /** The call-before-decision panel's two buttons: a call that was answered (PHONE), a WhatsApp contact (WHATSAPP). Absent = only the words. */
  onLogCall?: (method: 'PHONE' | 'WHATSAPP') => void;
}

type Panel = { kind: 'postpone' | 'followUp' } | { kind: 'reject'; reason?: string } | null;

function Shut({ children }: { children: React.ReactNode }) {
  return <p className="text-note leading-relaxed tabular-nums text-[var(--sys-warning)]">{children}</p>;
}

function Choice({ label, onClick, disabled, title, danger, open, icon }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string | null;
  danger?: boolean;
  /** This button opens its sub-choice under the row. */
  open?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={danger ? 'danger' : 'secondary'}
      onClick={() => {
        onClick();
      }}
      disabled={disabled}
      title={title ?? undefined}
      aria-disabled={disabled || undefined}
      aria-expanded={open}
      className="w-full min-w-0"
    >
      {icon}
      {label}
    </Button>
  );
}

export function OutcomeButtons({
  locks,
  attempts,
  busy,
  canLogContact,
  moderatorEntered,
  proofOn,
  planOn,
  postponeCount,
  contactFirstText,
  attemptLine,
  noAnswerHint,
  closesNow,
  regionGate,
  confirmWords,
  confirmMissing,
  presses,
}: {
  locks: OutcomeLocks;
  attempts: number;
  busy: boolean;
  canLogContact: boolean;
  /** «إدخال إشكال» goes to the moderator who typed the order; a store order has nobody to send it to. */
  moderatorEntered: boolean;
  proofOn: boolean;
  planOn: boolean;
  postponeCount: number;
  contactFirstText: string;
  /** The attempt the next «ما ردّ» press will be, in the server's words (or the desk's count). */
  attemptLine?: React.ReactNode;
  noAnswerHint?: string;
  /** A «ما ردّ» now would close the order — the server's fact. */
  closesNow: boolean;
  regionGate?: React.ReactNode;
  /** Part 5: the yes in the words of the store's list («أكّدت — ناقص العنوان»); `confirmMissing` shuts it with a dashed frame. Absent = «تأكيد الطلب», as it always was. */
  confirmWords?: string;
  confirmMissing?: boolean;
  presses: OutcomePresses;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [other, setOther] = useState(false);
  const toggle = (kind: 'postpone' | 'followUp' | 'reject') => setPanel((p) => (p?.kind === kind ? null : { kind }));
  const untried = attempts === 0;
  const anyReasonShut = PICKABLE_REJECTION_REASONS.some((r) => locks.rejectReason(r));
  const noAnswer = (label: string, press: () => void, full?: string) => (
    <Choice label={label} title={locks.noAnswer ?? full} onClick={press} disabled={busy || !!locks.noAnswer} danger={closesNow} icon={<RiPhoneLockLine className="h-4 w-4" />} />
  );

  return (
    <div className="space-y-3">
      <div role="group" aria-label="ردّ" className="space-y-2">
        <p className="text-note font-semibold text-[var(--sys-muted-foreground)]">ردّ</p>
        <Button
          type="button"
          variant={confirmMissing ? 'secondary' : 'primary'}
          className={confirmMissing ? 'w-full border-dashed' : 'w-full'}
          onClick={() => {
            presses.onConfirm();
          }}
          disabled={busy || !!locks.confirm || !!confirmMissing}
          aria-disabled={!!locks.confirm || !!confirmMissing || undefined}
          title={confirmMissing ? confirmWords : (locks.confirm ?? undefined)}
        >
          <RiCheckboxCircleLine className="h-4 w-4" />
          {confirmWords ?? 'تأكيد الطلب'}
        </Button>
        {confirmWords === undefined && locks.confirm === REGION_REQUIRED_MESSAGE && <Shut>اختر المحافظة لتفتح التأكيد</Shut>}
        {confirmWords === undefined && locks.variantRequired && locks.confirm === locks.variantRequired && <Shut>{locks.variantRequired}</Shut>}
        {locks.callRequired && (
          <CallRequiredPanel
            canLogContact={canLogContact}
            busy={busy}
            answeredLock={locks.answered}
            onAnswered={() => presses.onLogCall?.('PHONE')}
            onWhatsapp={() => presses.onLogCall?.('WHATSAPP')}
          />
        )}
        {regionGate}
        <div className="grid grid-cols-3 gap-2">
          <Choice label="تأجيل" title={locks.schedule} disabled={busy || !!locks.schedule} open={panel?.kind === 'postpone'} onClick={() => toggle('postpone')} icon={<RiTimerLine className="h-4 w-4" />} />
          <Choice label="متابعة" title={locks.schedule} disabled={busy || !!locks.schedule} open={panel?.kind === 'followUp'} onClick={() => toggle('followUp')} icon={<RiRefreshLine className="h-4 w-4" />} />
          <Choice label="العميل رفض" danger disabled={busy} open={panel?.kind === 'reject'} onClick={() => toggle('reject')} />
        </div>
        {panel && panel.kind !== 'reject' && !locks.schedule && (
          <InlineSchedule
            key={panel.kind}
            kind={panel.kind}
            postponeCount={postponeCount}
            planOn={planOn}
            noAnswerLock={proofOn ? locks.noAnswer : null}
            busy={busy}
            onSubmit={(value) => {
              void Promise.resolve(presses.onSchedule(value)).then((taken) => {
                if (taken !== false) setPanel(null);
              });
            }}
          />
        )}
        {panel?.kind === 'reject' && (
          <InlineReject
            key={panel.reason ?? 'pick'}
            initialReason={panel.reason}
            shut={locks.rejectReason}
            anyShut={anyReasonShut}
            canLogContact={canLogContact}
            busy={busy}
            onSubmit={(value) => {
              void Promise.resolve(presses.onReject(value)).then((taken) => {
                if (taken !== false) setPanel(null);
              });
            }}
          />
        )}
        {untried && (
          <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
            {proofOn && canLogContact
              ? CALL_PROOF_WORDS.contactFirstV2
              : canLogContact
                ? `${contactFirstText} — سجّل المحاولة بـ«لا يرد» أو «مغلق» وبعدها بتفتح الأزرار.`
                : 'اتصل بالزبون أول — تسجيل نتيجة الاتصال يحتاج صلاحية ما عندك، اطلبها من المسؤول.'}
          </p>
        )}
      </div>

      {canLogContact && (
        <div role="group" aria-label="ما ردّ" className="space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 text-note font-semibold text-[var(--sys-muted-foreground)]">
            <span>ما ردّ</span>
            {attemptLine && <span className="font-normal tabular-nums">{attemptLine}</span>}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {noAnswer('لا يرد', presses.onNoAnswer)}
            {noAnswer('مشغول', presses.onBusy)}
            {noAnswer('مغلق', presses.onUnreachable, 'مغلق أو خارج التغطية')}
          </div>
          {locks.noAnswer && <Shut>{locks.noAnswer}</Shut>}
          {noAnswerHint && <p className="text-note text-[var(--sys-muted)]">{noAnswerHint}</p>}
        </div>
      )}

      <div className="space-y-2">
        <Button variant="quiet"
          type="button"
          aria-expanded={other}
          onClick={() => setOther((v) => !v)}
          className="flex min-h-11 items-center gap-1 text-note font-semibold text-[var(--sys-muted-foreground)]"
        >
          غير هيك
          <RiArrowDownSLine className={`h-4 w-4${other ? ' rotate-180' : ''}`} aria-hidden />
        </Button>
        {other && (
          <div role="group" aria-label="غير هيك" className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {canLogContact && (
                <Choice
                  label="رقم خاطئ"
                  title={locks.wrongNumber}
                  disabled={busy || !!locks.wrongNumber}
                  onClick={() => {
                    void presses.onWrongNumber().then((logged) => {
                      if (logged) setPanel({ kind: 'reject', reason: 'WRONG_NUMBER' });
                    });
                  }}
                  icon={<RiCloseCircleLine className="h-4 w-4" />}
                />
              )}
              {canLogContact && (
                <Choice label="العميل أجاب" title={locks.answered} disabled={busy || !!locks.answered} onClick={presses.onAnswered} icon={<RiPhoneLine className="h-4 w-4" />} />
              )}
            </div>
            {canLogContact && locks.wrongNumber && !locks.noAnswer && <Shut>{locks.wrongNumber}</Shut>}
            {!moderatorEntered && (
              <p className="text-note leading-relaxed text-[var(--sys-warning)]">
                طلب من المتجر — ما في مودريتور يصلّحه.
                <span className="text-[var(--sys-muted-foreground)]"> إذا البيانات غلط: سجّل «رقم خاطئ» أو ألغِ واكتب السبب.</span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
