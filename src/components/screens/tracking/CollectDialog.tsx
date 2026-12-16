'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { RiHandCoinLine } from '@remixicon/react';
import { Money } from '@/components/ui/Money';
import { userCan } from '@/lib/can';
import { handoverReference } from '@/lib/handover';
import { HandoverPanel, NO_UPLOAD_SENTENCE, useCurrentUserIfAny } from './HandoverPanel';

/**
 * "استلمت منه" — settling a مندوب, or a company that sends no file, by hand.
 *
 * There is no statement to import and no barcode to match on for these, so
 * settlement is a person naming the orders and the wallet. It is still the
 * same gate: the wallet movement is written on confirm and nowhere earlier,
 * and the amount defaults to the NET — what the courier hands over after
 * keeping their fee — rather than the COD the customer paid.
 */

interface Row {
  id: string;
  orderNumber: string;
  totalAmount: number;
  currency: string;
  deliveryFee?: number | null;
  /** What this order owes, by the settlement rule, computed on the server. */
  expectedCollection?: number | null;
  customer: { fullName: string };
  deliveryProvider: { id: string; name: string; kind?: string } | null;
  /** May the handover (the manual statement) take this order? The follow-up list's answer (F9); absent = judged by courier. */
  handover?: boolean;
}

/**
 * «استلمت منه» — WHICH OF THE TWO IT IS (F9, 23/11).
 *
 * «تسوية يدوية للمندوب مش تمام … بدنا نصحح الموضوع زي الكشوفات للمناديب والشركات اللي بدون API». Orders WITH a courier are
 * handed over as a statement (`HandoverDialog`: the manual statement's two presses, then its receipts and its approval).
 * Orders with NO courier keep the old hand door (`HandCollectDialog`), the one case the statement refuses (`NO_COURIER`);
 * its door now answers USE_HANDOVER for any other. One dialog for both screens, as before.
 */
export function CollectDialog(props: { orders: Row[]; onClose: () => void; onDone: (message: string) => void }) {
  /*
   * WHICH DOOR, AS THE SERVER JUDGED IT (F9 review, 23/11). The follow-up list says on each row whether the handover can take
   * the order (`handover` — the statement's own rule, `handoverTakes`): a courier's order with no reference, or in another
   * currency, can never enter a statement, so it keeps the hand form, exactly as the door answers. A row from an answer that
   * does not say is read by its courier, as before.
   */
  const takes = (o: Row) => o.handover ?? !!o.deliveryProvider;
  const handover = props.orders.filter(takes);
  if (handover.length === props.orders.length) return <HandoverDialog {...props} />;
  if (handover.length === 0) return <HandCollectDialog {...props} />;
  return <MixedChoice orders={props.orders.filter((o) => !takes(o))} onClose={props.onClose} />;
}

/** A selection of both kinds: nothing is sent; the person takes each kind on its own. */
function MixedChoice({ orders, onClose }: { orders: Row[]; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="استلام المبلغ">
      <div className="space-y-3">
        <p role="alert" className="text-note text-[var(--sys-destructive)]">
          {`هالطلبات ما بتنضاف لتسليم مندوب (بلا مرجع أو بعملة تانية)، وبتنسجّل بـ«استلمت منه» لحالها: ${orders
            .map((o) => o.orderNumber)
            .join('، ')}. اختار طلبات التسليم لحالها، وهدول لحالهم.`}
        </p>
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            إغلاق
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** What the manual statement's first press answers. */
interface Added {
  statementId: string;
}

function HandoverDialog({
  orders,
  onClose,
  onDone,
}: {
  orders: Row[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const user = useCurrentUserIfAny();
  // UX only: both presses ask `settlement.upload` again at the door.
  const mayUpload = userCan(user, 'settlement.upload');
  const party = orders[0]?.deliveryProvider?.name ?? '—';
  const currency = orders[0]?.currency ?? '';
  const [reference, setReference] = useState(() => handoverReference(party, new Date()));
  /** The draft the first press filled — kept, so a retry after a refused reference does not press it again. */
  const [draftId, setDraftId] = useState<string | null>(null);
  const [statementId, setStatementId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The server's figure per order, added up for the eye only — the statement's own total comes back from «تجميع».
  const expected = Number(orders.reduce((sum, o) => sum + Number(o.expectedCollection ?? 0), 0).toFixed(3));

  return (
    <Modal isOpen onClose={onClose} title="تسليم المندوب" subtitle={`${party} · ${orders.length} طلب`}>
      {statementId ? (
        <HandoverPanel statementId={statementId} onApproved={onDone} />
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving) return;
            setSaving(true);
            setError(null);
            try {
              const draft =
                draftId ??
                (
                  await apiJson<Added>('/api/finance/statements/manual', {
                    method: 'POST',
                    body: JSON.stringify({ orders: orders.map((o) => ({ orderId: o.id })) }),
                  })
                ).statementId;
              setDraftId(draft);
              await apiJson(`/api/finance/statements/${draft}/assemble`, {
                method: 'POST',
                body: JSON.stringify({ reference: reference.trim() }),
              });
              setStatementId(draft);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'تعذّر بدء التسليم');
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-3"
        >
          <Card plain padding="sm" className="text-note space-y-1">
            <p className="text-[var(--sys-foreground)]">
              المتوقَّع منه: <b className="tabular-nums"><Money value={expected} currency={currency} /></b>
            </p>
            <p className="text-[var(--sys-muted)]">
              التسليم صار متل الكشف: الطلبات بتنضاف لكشف باسمه، بتسجّل كل دفعة بعملتها ومحفظتها (ولو على كم يوم)، ولما تعتمد
              بينكتب المبلغ بالمحافظ مرة وحدة.
            </p>
          </Card>

          <div className="max-h-32 overflow-y-auto border border-[var(--sys-border)] rounded-lg divide-y divide-[var(--sys-border)]">
            {orders.map((o) => (
              <div key={o.id} className="flex items-center justify-between px-3 py-1.5 text-note">
                <span className="text-[var(--sys-foreground)]">{o.orderNumber} · {o.customer.fullName}</span>
                <span className="tabular-nums text-[var(--sys-muted-foreground)]">{Number(o.expectedCollection ?? 0)}</span>
              </div>
            ))}
          </div>

          <Input
            label="مرجع التسليم"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            required
            minLength={2}
            maxLength={80}
          />

          {!mayUpload && (
            <p role="alert" className="text-note text-[var(--sys-destructive)]">{NO_UPLOAD_SENTENCE}</p>
          )}
          {error && <p role="alert" className="text-sm text-[var(--sys-destructive)]">{error}</p>}

          <div className="flex gap-2 justify-end">
            <Button type="button" variant="secondary" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" variant="primary" disabled={saving || !mayUpload || reference.trim().length < 2}>
              <RiHandCoinLine className="w-4 h-4" />
              {saving ? 'جارٍ الفتح…' : 'افتح التسليم'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** The old hand door, for the orders no courier carried. */
function HandCollectDialog({
  orders,
  onClose,
  onDone,
}: {
  orders: Row[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [wallets, setWallets] = useState<{ id: string; name: string; currencyCode: string }[]>([]);
  const [walletId, setWalletId] = useState('');
  // S30 — the money swap: with the country's mode SHADOW or ON the ERP's wallets of this store are offered (ON: instead of the local ones). OFF: nothing below changes.
  const [swap, setSwap] = useState<{ mode: string; wallets: { id: string; name: string; currency: string }[] }>({ mode: 'OFF', wallets: [] });
  const [erpWalletId, setErpWalletId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const currency = orders[0]?.currency ?? '';
  /**
   * What the courier owes, as the SERVER worked it out per order.
   *
   * This used to be `totalAmount − deliveryFee`, computed here. That is
   * right for a whole delivery and wrong for a partial one, where the
   * courier owes only what the customer actually took — so every partial
   * read as a shortfall, and the person collecting saw a number accusing a
   * rep of keeping money he never received. Worse, the server applied the
   * correct rule, so the two disagreed and the difference was recorded as
   * an overpayment.
   *
   * Adding up figures the server sent is not the same as re-deriving its
   * rule: the rule stays in settlement.ts, where the matcher reads it too.
   */
  const expected = useMemo(
    () => Number(orders.reduce((sum, o) => sum + Number(o.expectedCollection ?? 0), 0).toFixed(3)),
    [orders]
  );

  useEffect(() => {
    // This country's active wallets only (F9): the door refuses another country's, so the list does not offer one.
    apiJson<{ erpMode?: string; wallets: { id: string; name: string; currencyCode: string }[] }>('/api/finance/wallets?scope=collect')
      .then((d) => {
        const usable = d.wallets.filter((w) => w.currencyCode === currency);
        setWallets(usable);
        if (usable.length === 1) setWalletId(usable[0].id);
        // S30: only a country in SHADOW or ON says so — OFF asks for nothing more (the same two requests as before).
        if (d.erpMode !== 'SHADOW' && d.erpMode !== 'ON') return;
        return apiJson<{ mode?: string; wallets?: { id: string; name: string; currency: string }[] }>('/api/ops/tracking/collect').then((e) => {
          if (e.mode === 'SHADOW' || e.mode === 'ON') {
            const erp = (e.wallets ?? []).filter((w) => w.currency === currency);
            setSwap({ mode: e.mode, wallets: erp });
            if (e.mode === 'ON' && erp.length === 1) setErpWalletId(erp[0].id);
          }
        });
      })
      .catch(() => undefined);
  }, [currency]);
  const on = swap.mode === 'ON';

  const party = orders[0]?.deliveryProvider?.name ?? '—';
  const entered = amount === '' ? expected : Number(amount);
  const difference = Number((entered - expected).toFixed(3));

  return (
    <Modal isOpen onClose={onClose} title="استلام المبلغ" subtitle={`${party} · ${orders.length} طلب`}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError(null);
          try {
            const res = await apiJson<{ message: string }>('/api/ops/tracking/collect', {
              method: 'POST',
              body: JSON.stringify({
                orderIds: orders.map((o) => o.id),
                ...(on ? {} : { walletId }),
                ...(erpWalletId ? { erpWalletId } : {}),
                ...(amount !== '' ? { amount: Number(amount) } : {}),
                note: note.trim(),
              }),
            });
            onDone(res.message);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'تعذّر التسجيل');
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-3"
      >
        <Card plain padding="sm" className="text-note space-y-1">
          <p className="text-[var(--sys-foreground)]">
            المتوقَّع منه: <b className="tabular-nums"><Money value={expected} currency={currency} /></b>
          </p>
          <p className="text-[var(--sys-muted)]">
            وهو صافي ما يسلّمه بعد خصم أجرة التوصيل، لا المبلغ الذي دفعه العميل.
          </p>
          <p className="text-[var(--sys-muted)]">
            هالطلبات بلا مندوب: بتنسجّل نقداً بعملة الطلب لمحفظة فعّالة من بلد هالمتجر. طلبات المندوب بتنسجّل «تسليم مندوب» متل الكشف.
          </p>
        </Card>

        <div className="max-h-32 overflow-y-auto border border-[var(--sys-border)] rounded-lg divide-y divide-[var(--sys-border)]">
          {orders.map((o) => (
            <div key={o.id} className="flex items-center justify-between px-3 py-1.5 text-note">
              <span className="text-[var(--sys-foreground)]">{o.orderNumber} · {o.customer.fullName}</span>
              <span className="tabular-nums text-[var(--sys-muted-foreground)]">
                {/* The server's figure, not the browser's arithmetic — a
                    partial delivery owes what the customer took, not the
                    order's full value. */}
                {Number(o.expectedCollection ?? 0)}
              </span>
            </div>
          ))}
        </div>

        {/*
          THE SHARED FIELD, FOR THE REASON THE RETURNS DESK NEEDED IT.

          This dialog is where the drift was easiest to see: the wallet
          `<select>` had been given `bg-[var(--sys-card)]` by hand and the two
          `<input>`s beside it had not, so one control in the column was
          themed and two were the class string somebody retyped. None of the
          three carried the focus ring, which system.css deliberately does not
          supply — it paints `:focus-visible` only, so a field a person TAPS
          showed nothing at all.
        */}
        {!on && (
          <div>
            <Select
              label="المحفظة التي دخل إليها المبلغ"
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              required
            >
              <option value="">اختر…</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name} — {w.currencyCode}</option>
              ))}
            </Select>
            {wallets.length === 0 && (
              <span className="block text-note text-[var(--sys-destructive)] mt-1">
                لا توجد محفظة بعملة {currency} — أنشئ واحدة أولاً.
              </span>
            )}
          </div>
        )}
        {swap.mode !== 'OFF' && (
          <div>
            <Select
              label={on ? 'محفظة الإدارة العامة التي دخل إليها المبلغ' : 'محفظة الإدارة العامة (اختياري — بيتسجّل فيها كمان)'}
              value={erpWalletId}
              onChange={(e) => setErpWalletId(e.target.value)}
              required={on}
            >
              <option value="">{on ? 'اختر…' : 'بدون'}</option>
              {swap.wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name} — {w.currency}</option>
              ))}
            </Select>
            {swap.wallets.length === 0 && (
              <span className="block text-note text-[var(--sys-destructive)] mt-1">
                لا توجد محفظة للإدارة العامة مربوطة بهالمتجر بعملة {currency}.
              </span>
            )}
          </div>
        )}

        <div>
          <Input
            label="المبلغ المستلم فعلياً (اتركه فارغاً إن كان مطابقاً)"
            type="number"
            step="0.001"
            min="0.001"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={String(expected)}
            dir="ltr"
          />
          {difference !== 0 && (
            <span className="block text-note text-[var(--sys-destructive)] mt-1 tabular-nums">
              فارق {difference} عن المتوقَّع — سيُسجَّل كما هو.
            </span>
          )}
        </div>

        <Input
          label="الملاحظة (إلزامية)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          required
          minLength={3}
          placeholder="مثال: استلمت نقداً من المندوب"
        />

        {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}

        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          {/* `primary` since R19a (19/11): the old green alias is out; «استلمت منه» on the screen behind is primary too. */}
          <Button
            type="submit"
            variant="primary"
            disabled={saving || (on ? !erpWalletId : !walletId)}
          >
            <RiHandCoinLine className="w-4 h-4" />
            {saving ? 'جارٍ التسجيل…' : 'استلمت منه'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
