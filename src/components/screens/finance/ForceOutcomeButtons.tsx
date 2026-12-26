'use client';

import React, { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Money } from '@/components/ui/Money';
import { useToast } from '@/components/ui/Toast';
import { explanationOf, EXPLANATION_SENTENCE } from '@/lib/decision-words';

/**
 * THE TWO BUTTONS THAT ARE ALWAYS THERE (the owner, 15/12) — on every order of a statement, whatever the order's state and whatever the
 * matching's: «رفض عند الاستلام» and «تسليم جزئي» (the forced one). They open their own small dialog and speak to ONE door
 * (`/api/finance/matching/force-outcome`), which never answers «this order is delivered» or «another statement's matching is closed».
 * Nothing here decides or counts money: the fee starts from what the server says (the company's own line, else the courier's fee table) and
 * is the person's to edit; every press is written on the server, who and when.
 */

interface Preview {
  order: { id: string; orderNumber: string; merchantRef: string | null; shippingStatus: string };
  lines: { id: string; productName: string; shipped: number; delivered: number | null }[];
  defaultFee: number;
  feeFrom: 'STATEMENT_LINE' | 'STATEMENT_FEE' | 'FEE_TABLE' | 'NONE';
  maxFee: number;
  moneyRecorded: boolean;
  matchingClosed: boolean;
  /** The sentence of the missing undo key when the delivery is recorded and she does not hold it — the door would refuse the press. */
  undoKeyMissing?: string | null;
}

const FEE_FROM_AR: Record<Preview['feeFrom'], string> = {
  STATEMENT_LINE: 'من سطر الشركة بالكشف',
  STATEMENT_FEE: 'الأجرة المكتوبة على سطر الشركة',
  FEE_TABLE: 'من جدول أجور الشركة (إعدادات شركات الشحن)',
  NONE: 'ما في رقم جاهز — اكتبه',
};

type Kind = 'REFUSE' | 'PARTIAL';

export function ForceOutcomeButtons({
  statementId,
  order,
  currency,
  onDone,
}: {
  statementId: string;
  order: { id: string; orderNumber: string; merchantRef: string | null };
  currency: string;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => setKind('REFUSE')}>
          رفض عند الاستلام
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setKind('PARTIAL')}>
          تسليم جزئي (بالقوة)
        </Button>
      </div>
      {kind && (
        <ForceDialog
          kind={kind}
          statementId={statementId}
          order={order}
          currency={currency}
          onClose={() => setKind(null)}
          onDone={() => {
            setKind(null);
            onDone();
          }}
        />
      )}
    </>
  );
}

/**
 * «تسليم جزئي» ALONE, for the column of that name (the owner, 26/12): a line whose order is already «تسليم جزئي» or «مرتجع» (no receipt counted yet)
 * has no ordinary partial door — the card's recorder works on a parcel on the road or one recorded «مسلَّم» — and its cell used to be a dash.
 * It opens the SAME dialog and the SAME door as «تسليم جزئي (بالقوة)» beside it (`/api/finance/matching/force-outcome`, kind PARTIAL): the delivered part
 * is recorded, the rest stays a return the returns desk counts. Nothing is decided or counted here.
 */
export function ForcePartialButton({
  statementId,
  order,
  currency,
  onDone,
}: {
  statementId: string;
  order: { id: string; orderNumber: string; merchantRef: string | null };
  currency: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        تسليم جزئي
      </Button>
      {open && (
        <ForceDialog
          kind="PARTIAL"
          statementId={statementId}
          order={order}
          currency={currency}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onDone();
          }}
        />
      )}
    </>
  );
}

function ForceDialog({
  kind,
  statementId,
  order,
  currency,
  onClose,
  onDone,
}: {
  kind: Kind;
  statementId: string;
  order: { id: string; orderNumber: string; merchantRef: string | null };
  currency: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fee, setFee] = useState('');
  const [taken, setTaken] = useState<Record<string, number>>({});
  const [received, setReceived] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    apiJson<Preview>(`/api/finance/matching/force-outcome?statementId=${encodeURIComponent(statementId)}&orderId=${encodeURIComponent(order.id)}`)
      .then((d) => {
        if (!current) return;
        setPreview(d);
        setFee(String(d.defaultFee));
        setTaken(Object.fromEntries(d.lines.map((l) => [l.id, 0])));
      })
      .catch((e) => current && setLoadError(e instanceof Error ? e.message : 'تعذّر تحميل الطلب'));
    return () => {
      current = false;
    };
  }, [statementId, order.id]);

  const refuse = kind === 'REFUSE';
  const shippedTotal = (preview?.lines ?? []).reduce((s, l) => s + l.shipped, 0);
  const takenTotal = (preview?.lines ?? []).reduce((s, l) => s + (taken[l.id] ?? 0), 0);
  const feeNum = Number(fee);
  const receivedNum = Number(received);
  const ready =
    !!preview &&
    !preview.undoKeyMissing &&
    explanationOf(reason) !== null &&
    (refuse
      ? fee.trim() !== '' && Number.isFinite(feeNum) && feeNum >= 0
      : received.trim() !== '' && Number.isFinite(receivedNum) && receivedNum >= 0 && takenTotal > 0 && takenTotal < shippedTotal);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiJson<{ message: string; moneyKept: boolean }>('/api/finance/matching/force-outcome', {
        method: 'POST',
        body: JSON.stringify({
          statementId,
          orderId: order.id,
          kind,
          reason: reason.trim(),
          ...(refuse
            ? { fee: feeNum }
            : { receivedAmount: receivedNum, lines: preview.lines.map((l) => ({ itemId: l.id, deliveredQty: taken[l.id] ?? 0 })) }),
        }),
      });
      toast.done(res.moneyKept ? `${res.message} المبلغ المسجَّل عليه من قبل ما انلمس.` : res.message);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر التسجيل');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={refuse ? 'رفض عند الاستلام' : 'تسليم جزئي'}
      subtitle={`${order.merchantRef ?? order.orderNumber} — ${refuse ? 'الطلب بيصير مرتجع' : 'بتحدد القطع المستلمة والمبلغ'}`}
    >
      <form onSubmit={submit} className="space-y-3">
        {loadError && <p className="text-sm text-[var(--sys-destructive)]">{loadError}</p>}
        {!preview && !loadError && <p className="text-note text-[var(--sys-muted)]">جارٍ التحميل…</p>}
        {preview?.undoKeyMissing && <p className="text-sm text-[var(--sys-destructive)]">{preview.undoKeyMissing}</p>}
        {preview && !preview.undoKeyMissing && (
          <>
            {refuse ? (
              <>
                <Card plain padding="sm" className="text-note space-y-1">
                  <p className="text-[var(--sys-foreground)]">
                    الطلب بيصير «مرتجع» وبينزل لشاشة المرتجعات لتنستلم قطعه. مجموع الكشف بيضل ثابت، وخسارة هالطلب (أجرة الشحن) بتنحسب بالربح.
                  </p>
                </Card>
                <label className="block">
                  <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">أجرة الشحن المخصومة ({currency})</span>
                  <Input type="number" min={0} step="any" value={fee} onChange={(e) => setFee(e.target.value)} dir="ltr" className="tabular-nums" />
                  <span className="block text-note text-[var(--sys-muted)] mt-1">
                    {FEE_FROM_AR[preview.feeFrom]} — بتقدر تعدّلها. الحد الأقصى <Money value={preview.maxFee} currency={currency} /> (قيمة الطلب).
                  </span>
                </label>
              </>
            ) : (
              <>
                <div className="divide-y divide-[var(--sys-border)] border border-[var(--sys-border)] rounded-lg">
                  {preview.lines.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm text-[var(--sys-heading)]">{l.productName}</p>
                        <p className="text-note text-[var(--sys-muted)] tabular-nums">شُحن {l.shipped}</p>
                      </div>
                      <div className="w-20 shrink-0">
                        <Input
                          type="number"
                          min={0}
                          max={l.shipped}
                          value={taken[l.id] ?? 0}
                          onChange={(e) => setTaken((t) => ({ ...t, [l.id]: Math.max(0, Math.min(l.shipped, Math.trunc(Number(e.target.value) || 0))) }))}
                          className="px-2 text-center tabular-nums"
                          dir="ltr"
                          aria-label={`القطع المسلَّمة من ${l.productName}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-note text-[var(--sys-muted)] tabular-nums">
                  مسلَّم {takenTotal} من {shippedTotal} — الباقي ({shippedTotal - takenTotal}) بيصير مرتجع لازم ينستلم بشاشة المرتجعات.
                </p>
                <label className="block">
                  <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">المبلغ المستلم ({currency})</span>
                  <Input type="number" min={0} step="any" value={received} onChange={(e) => setReceived(e.target.value)} dir="ltr" className="tabular-nums" />
                </label>
              </>
            )}
            {(preview.moneyRecorded || preview.matchingClosed) && (
              <p className="text-note text-[var(--sys-warning)]">
                {preview.matchingClosed && 'مطابقة هالكشف مغلقة — بيتسجّل التغيير وبتضل أرقام الكشف متل ما هي. '}
                {preview.moneyRecorded && 'الطلب عليه مبلغ مسجَّل من قبل: ما رح ينلمس، وتصحيح المحفظة بكشف تسوية.'}
              </p>
            )}
            <label className="block">
              <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">السبب (مطلوب)</span>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={refuse ? 'مثال: العميل رفض الاستلام عند الباب' : 'مثال: العميل استلم قطعتين ورجّع وحدة'} />
              <span className="block text-note text-[var(--sys-muted)] mt-1">{EXPLANATION_SENTENCE} ما تكتب اسم الزبون ولا رقمه — بيتسجّل اسمك ووقت الضغطة.</span>
            </label>
          </>
        )}
        {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" variant="primary" disabled={saving || !ready}>
            {saving ? 'جارٍ التسجيل…' : refuse ? 'سجّل الرفض' : 'سجّل التسليم الجزئي'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
