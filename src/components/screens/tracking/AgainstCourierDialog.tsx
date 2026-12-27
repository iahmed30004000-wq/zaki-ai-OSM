'use client';
import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { RiAlertLine } from '@remixicon/react';
import { EXPLANATION_SENTENCE, explanationOf } from '@/lib/decision-words';

/**
 * «الشركة لسا ما قالت» (item أ) — A PRESS AGAINST A LINKED COMPANY'S OWN WORD.
 *
 * Syria, 26/12: of 43 orders we marked «مرتجع» and the statement then paid for, 41 had a person press «رفض» BEFORE the company
 * said «راجع» — the driver's note said «مؤجل» and the parcel was delivered the next day. The company's code is the fact; a press
 * that runs ahead of it is a guess.
 *
 * So for a company linked by API, «رفض / ملغى» while the company has not said «راجع» — and «استلم» while it has not said «تم التوصيل»
 * — opens this window instead of writing. The first button is the safe one: write a note and wait for the company. The other records
 * the press anyway, and only with a written reason (the one explanation rule `explanationOf`), which rides the press to the order's
 * note and the audit trail. A company that is not linked is untouched: it has no word to wait for.
 */
export function AgainstCourierDialog({
  orderLabel,
  outcome,
  lastWord,
  ourState,
  lastStatus,
  onNote,
  onConfirm,
  onClose,
}: {
  orderLabel: string;
  /** NONE: «رفض / ملغى». ALL: «استلم». */
  outcome: 'ALL' | 'NONE';
  /** The company's newest word in its own name when it differs from our state (`courierSaid`), else null. */
  lastWord: string | null;
  /** Our state's own word — what the company's newest word matches when `lastWord` is null. */
  ourState: string;
  /** The status `lastWord` stands for (`courierSaid.status`), to tell «it may still arrive» from «the company says the opposite». */
  lastStatus: string | null;
  onNote: () => void;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const explained = explanationOf(reason);
  const refusing = outcome === 'NONE';
  const wanted = refusing ? 'راجع' : 'تم التوصيل';
  return (
    <Modal isOpen onClose={onClose} title={`الشركة لسا ما قالت «${wanted}»`} subtitle={orderLabel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (explained) onConfirm(explained);
        }}
        className="space-y-3"
      >
        <div className="flex items-start gap-2 rounded-md border border-[var(--sys-warning)] p-3 text-sm">
          <RiAlertLine className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            {lastWord ? <>آخر شي قالته الشركة: «{lastWord}». </> : <>حالته عندنا «{ourState}»، والشركة ما قالت غير هيك. </>}
            {refusing
              ? lastStatus === 'DELIVERED' || lastStatus === 'PARTIALLY_DELIVERED'
                ? 'يعني الشركة بتقول إنه انسلّم، مش راجع.'
                : 'وممكن تسلّمه بكرا.'
              : lastStatus === 'RETURNED' || lastStatus === 'CANCELLED'
                ? 'يعني الشركة بتقول إنه ما انسلّم.'
                : 'وممكن يرجع.'}{' '}
            الأحسن تكتب ملاحظة وتستنى كلمة الشركة — النظام بيسألها كل دقيقتين.
          </span>
        </div>

        <Textarea
          label={refusing ? 'سبب الرفض المؤكد' : 'سبب الاستلام المؤكد'}
          rows={2}
          maxLength={300}
          placeholder={refusing ? 'مثال: الزبون اتصل وقال ما بدّه ياه، والمندوب أكّد' : 'مثال: الزبون أكّد بالهاتف إنو استلم ودفع'}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          helperText={`بيتسجّل على الطلب وبسجل التدقيق باسمك. ${EXPLANATION_SENTENCE}`}
        />

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" variant={refusing ? 'danger' : 'secondary'} disabled={!explained}>
            {refusing ? 'رفض مؤكد' : 'استلام مؤكد'}
          </Button>
          <Button type="button" variant="primary" onClick={onNote} autoFocus>
            اكتب ملاحظة واستنى الشركة
          </Button>
        </div>
      </form>
    </Modal>
  );
}
