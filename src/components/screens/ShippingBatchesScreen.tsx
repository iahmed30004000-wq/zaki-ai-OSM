'use client';

import { DispatchResult } from '@/components/ops/DispatchResult';
import { DispatchInterrupted, dispatchInChunks, type DispatchProgress } from '@/components/ops/dispatchInChunks';
import { OrderRef } from '@/components/orders/OrderRef';
import { withPieces } from '@/components/orders/OrderGoods';
import { PrepEditSheet, type PrepParcel } from '@/components/ops/PrepEditSheet';
import { BatchBarcodePaste } from '@/components/ops/BatchBarcodePaste';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, apiJson } from '@/lib/api-client';
import type { DispatchSummary } from '@/lib/couriers/dispatch';
import { courierCityGapLine, type CourierCityGap } from '@/lib/couriers/city-gap-line';
import { amount, arDateShort, type Currency } from '@/lib/format';
import { LabelSizePicker, useLabelSize } from '@/components/labels/LabelSize';
import { BLOCKED_WAYBILLS, describeRefused, openWaybills, WaybillError } from '@/components/labels/openWaybills';
import { useAsk, useConfirm, useTell } from '@/components/ui/Confirm';
import { ScanSheet } from '@/components/scan/ScanButton';
import { RiBarcodeLine, RiClipboardLine, RiDownload2Line, RiEBike2Line, RiFileExcel2Line, RiLoader4Line, RiPencilLine, RiPrinterLine, RiQrScan2Line, RiRouteLine, RiSendPlaneLine, RiTruckLine } from '@remixicon/react';
import { EmptyState } from '@/components/ui/EmptyState';
import { AdvancedGroup } from '@/components/ui/AdvancedGroup';
import { BatchButtonsHelp, LEAVE_PRESSES } from '@/components/screens/BatchButtonsHelp';
import { useIsPhone } from '@/hooks/useIsPhone';
import { PageShell } from '@/components/ui/PageShell';
import { Card } from '@/components/ui/Card';
import { routeLabel } from '@/lib/route-registry';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useCan } from '@/hooks/useCan';
import { useMayOpen } from '@/hooks/useMayOpen';
import { MissionDone, NextStepButton } from '@/components/ui/NextStep';
import { useApp } from '@/context/AppContext';
import { WarehousePicker, useOpsWarehouse, type OpsWarehouse } from '@/components/ops/WarehousePicker';

/**
 * /ops/batches — the handovers to the couriers.
 *
 * A batch is what actually changes hands: a courier arrives, takes these
 * twenty parcels, and signs for them. The API has always been here and no
 * screen showed it, so the handover existed in the database and nowhere a
 * person could see it.
 *
 * Nothing on this screen invents a state. A batch is READY while it is being
 * filled, SHIPPED the moment the courier takes it, and CLOSED when it is
 * settled — the same three the server knows.
 */

interface Batch {
  id: string;
  batchNumber: string;
  status: string;
  createdAt: string;
  shippedAt: string | null;
  notes: string | null;
  provider: {
    id: string; name: string; code: string; kind?: string;
    /** Whether they have a server to send to at all. */
    apiEnabled?: boolean;
  } | null;
  creator: { id: string; name: string } | null;
  _count: { orders: number };
  /** Parcels the courier has no city id for — said before the press, not after it. */
  courierCityGap?: CourierCityGap | null;
  /** Parcels of the batch still at «مشحون» — what «خرج للتوصيل لكل الدفعة» would move. The server counts them; 0 or absent = no button. */
  shippedCount?: number;
  /** The warehouse the batch leaves from (W4c) — sent for a store placed in warehouses only; absent = nothing drawn. */
  warehouse?: { id: string; name: string } | null;
}

/** What the server answers to «خرج للتوصيل لكل الدفعة»: the counts, and the parcels that did not move with the reason of each. */
interface OutSummary {
  total: number;
  moved: number;
  skipped: number;
  failed: number;
  failedOrders: string[];
  failures: { orderId: string; orderNumber: string; code: string; errorAr: string }[];
}

/** A number of orders, said the way Arabic counts them: one · two · three to ten in the plural · eleven and over in the singular. */
function ordersWord(n: number): string {
  if (n === 1) return 'طلب واحد';
  if (n === 2) return 'طلبين';
  return n >= 3 && n <= 10 ? `${n} طلبات` : `${n} طلب`;
}

/** The one line that opens the answer: what moved, what was left alone, what could not. */
function outLine(s: OutSummary): string {
  const parts = [s.moved > 0 ? `خرج للتوصيل ${ordersWord(s.moved)}` : 'ما تحرّك أي طلب'];
  if (s.skipped > 0) parts.push(`تخطّينا ${s.skipped} (مو بحالة «مشحون»)`);
  if (s.failed > 0) parts.push(`تعذّر ${s.failed}`);
  return parts.join(' · ');
}

/**
 * One parcel on an open trolley — what a decision about it needs, and what the person at the trolley reads beside it:
 * who it goes to, where, what is in it and what is collected (30/10). The optional fields are the server's to send: a
 * trolley read without the address-book key carries no phone, and says nothing of one.
 */
interface Parcel extends Partial<Omit<PrepParcel, 'customer'>> {
  id: string;
  orderNumber: string;
  trackingNumber: string | null;
  customer: { fullName?: string | null; phone?: string | null; altPhone?: string | null; address?: string | null; city?: string | null } | null;
  totalAmount?: number | string | null;
  region?: { id?: string; name: string } | null;
}

/** How a parcel leaves the open trolley. */
type Leave = 'CANCEL' | 'FOLLOW_UP' | 'HOLD';

/** A date a number of days ahead, as the doors read it. Outside the component: the clock is not part of how it draws. */
function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

const STATUS: Record<string, { ar: string; cls: string }> = {
  READY: { ar: 'قيد التجميع', cls: 'bg-[var(--sys-surface)] text-[var(--sys-muted-foreground)] border-[var(--sys-border)]' },
  SHIPPED: { ar: 'سُلّمت للشركة', cls: 'bg-[var(--sys-warning-soft)] text-[var(--sys-warning)] border-[var(--sys-warning)]' },
  CLOSED: { ar: 'مُنتهية', cls: 'bg-[var(--sys-surface)] text-[var(--sys-muted-foreground)] border-[var(--sys-border)]' },
};

/** Where a cancel or a postponement that stops the handover is decided. */
const CHANGE_REQUESTS_HREF = '/control/change-requests';

export function ShippingBatchesScreen() {
  const toast = useToast();
  const phone = useIsPhone();
  // The Excel file is names, phones and addresses: the door asks the batches key AND the address-book key, so the button
  // is drawn only for whoever it will answer.
  // Both asked on every render (a hook is never called behind `&&`).
  const mayBatches = useCan('ops.batches');
  const mayContacts = useCan('customers.view');
  const mayExport = mayBatches && mayContacts;
  // «خرج للتوصيل لكل الدفعة» moves the status of orders, so the door asks the batches key AND the shipping-status key (and the
  // scope of that key over each parcel): the button is drawn only for whoever holds both.
  const mayMove = useCan('orders.change_status');
  const mayDepart = mayBatches && mayMove;
  // «لصق الباركودات» writes the courier's barcode — the dispatch's job done by hand — so it asks the dispatch's key (RV165).
  const mayShip = useCan('ops.ship');
  const mayOpen = useMayOpen();
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<'all' | 'READY' | 'SHIPPED' | 'CLOSED'>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const tell = useTell();
  const ask = useAsk();
  const confirm = useConfirm();
  const [result, setResult] = useState<{ batchId: string; summary: DispatchSummary } | null>(null);
  // How far a send has got: a big batch goes a few orders at a time, and the button says so instead of spinning.
  const [progress, setProgress] = useState<({ batchId: string } & DispatchProgress) | null>(null);
  // The answer to the last «خرج للتوصيل لكل الدفعة»: it stays on the card of its batch until the next press or a reload, because
  // a parcel that did not move has to be read and acted on, which a toast gone in three seconds does not allow.
  const [departed, setDeparted] = useState<{ batchId: string; summary: OutSummary } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const labelSize = useLabelSize();
  // Somebody phoned and ordered. There is nothing to confirm — the call WAS
  // the confirmation — so the order goes straight to the packing line.
  // Checking parcels against a batch. Only the REFERENCES are held — the
  // endpoint also returns names and phones, and a verification screen has no
  // business keeping those anywhere, in memory or otherwise.
  const [verify, setVerify] = useState<{ batch: Batch; refs: Set<string>; seen: Set<string> } | null>(null);
  // The open trolley's parcels, shown only while somebody is deciding about them. `q` is the search they answer and
  // `total` the batch's whole count, both from the server (`total` only when something was searched).
  const [parcels, setParcels] = useState<
    { batchId: string; rows: Parcel[]; canEdit: boolean; currency: Currency | null; q: string; total: number | null } | null
  >(null);
  // What is typed in the box inside the batch; the list follows it a quarter-second later.
  const [parcelQuery, setParcelQuery] = useState('');
  // The latest search wins: a slow answer to an older question never overwrites a newer one.
  const parcelSeq = useRef(0);
  // The parcel whose «عدّل» form is open (only ever offered to the holder of `ops.edit_in_batch`, on an open trolley).
  const [editing, setEditing] = useState<{ batchId: string; parcel: Parcel } | null>(null);
  // The batch whose «لصق الباركودات» box is open.
  const [pasting, setPasting] = useState<Batch | null>(null);

  /*
   * A STORE PLACED IN WAREHOUSES (W4c): the list names the warehouses she may pick, and `?warehouse=` narrows it to one
   * («كل المخازن» = every batch). A store that is not placed sends no list: no picker, and the request it always made.
   */
  const userId = useApp().currentUser?.id;
  const { warehouses, place, heard, choose } = useOpsWarehouse(userId);

  const load = useCallback(async () => {
    try {
      const res = await apiJson<{ batches: Batch[]; pagination: { total: number }; warehouses?: OpsWarehouse[] }>(
        place ? `/api/shipping-batches?limit=100&warehouse=${encodeURIComponent(place)}` : '/api/shipping-batches?limit=100'
      );
      setBatches(res.batches);
      setTotal(res.pagination?.total ?? res.batches.length);
      heard(res.warehouses);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    }
  }, [place, heard]);

  useLiveRefresh(load, { key: place });

  /**
   * THE HANDOVER ASKS FIRST, WITH THE COUNT — on a phone and on a desk.
   * «سُلّمت للشركة» cannot be taken back (from here a parcel can no longer be cancelled or held). On a phone it is a full-width
   * press one thumb-width from print, so it always asked; F-19 · A-048: a desk asks too, because the question now carries the
   * number of parcels on the card — the number she counts on the table — and the press sends that number, so a trolley that
   * holds another (someone else's «إنشاء شحنة» joined it since) is refused by the server with both numbers, not handed over.
   */
  async function confirmShip(batch: Batch) {
    const ok = await confirm({
      title: `تسليم ${batch.batchNumber} للشركة؟`,
      body: `على الدفعة ${ordersWord(batch._count.orders)} — عدّهم قبل ما تسلّم. بعد هالضغطة ما بيصير تلغي ولا تؤجّل طرداً من الدفعة — يصير طلب تغيير يُبلَّغ للشركة.`,
      confirmLabel: 'سُلّمت للشركة',
      tone: 'danger',
    });
    if (ok) await setStatus(batch, 'SHIPPED');
  }

  /**
   * «خرج للتوصيل لكل الدفعة» — THE DRIVER TOOK THE BATCH.
   *
   * A courier worked by hand has no feed to say so, and the status was a press per parcel on the order's own card: a batch of a
   * hundred and sixty was a hundred and sixty presses (2/11). This is the one press. It asks first, in the words of the
   * question, because «خرج للتوصيل» has no step back (from there a parcel is delivered, failed or returned); and it answers with
   * the counts and the parcels that did not move, which stay on the card.
   */
  async function confirmOut(batch: Batch) {
    const ok = await confirm({
      title: 'السائق أخذ الدفعة فعلاً؟',
      body: `بتتحدّث ${ordersWord(batch.shippedCount ?? 0)} لـ«خرج للتوصيل».`,
      confirmLabel: 'إي، أخذها',
    });
    if (ok) await sendOut(batch);
  }

  async function sendOut(batch: Batch) {
    setBusy(batch.id);
    setDeparted(null);
    try {
      // A parcel is a few statements: a long batch is seconds, not the fifteen the default allows.
      const summary = await apiJson<OutSummary>(`/api/shipping-batches/${batch.id}/out-for-delivery`, { method: 'POST', timeoutMs: 60_000 });
      setDeparted({ batchId: batch.id, summary });
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر تحريك الدفعة');
    } finally {
      setBusy(null);
    }
  }

  /**
   * `acknowledgeUnsent` is the second press of a handover the server stopped: a courier connected by API was never sent
   * these parcels, and after «سُلّمت للشركة» they can never be sent from here (BATCH-2026-0004: 147 orders). The server
   * answers BATCH_UNSENT with the count and the sentence; this asks once, in those words, and only a yes sends it again.
   */
  async function setStatus(batch: Batch, status: 'SHIPPED' | 'CLOSED', acknowledgeUnsent = false) {
    setBusy(batch.id);
    try {
      await apiJson(`/api/shipping-batches/${batch.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        // F-19 · A-048: the handover carries the number on the card she counted; the server compares it inside its transaction.
        body: JSON.stringify({
          status,
          ...(status === 'SHIPPED' ? { expectedCount: batch._count.orders } : {}),
          ...(acknowledgeUnsent ? { acknowledgeUnsent: true } : {}),
        }),
      });
      await load();
    } catch (e) {
      const said = (e as { data?: { code?: string; unsent?: number; errorAr?: string } }).data;
      // F-19 · A-048: the trolley holds another number than the card — the sentence says both, and the card is read again.
      if (said?.code === 'BATCH_COUNT_CHANGED') {
        toast.failed(said.errorAr ?? 'تغيّر عدد الطرود على الدفعة — حدّث الصفحة');
        await load();
        return;
      }
      if (said?.code === 'BATCH_UNSENT') {
        const go = await confirm({
          title: `${said.unsent ?? ''} طلب ما انرحّل للشركة`.trim(),
          body: said.errorAr ?? '',
          confirmLabel: 'سلّم رغم ذلك',
          tone: 'danger',
        });
        if (go) await setStatus(batch, status, true);
        return;
      }
      // A cancel or a postponement still unanswered: the sentence names the orders, and the way out is the requests screen —
      // offered only to whoever may open it; anyone else is told who decides there.
      if (said?.code === 'PENDING_CHANGES') {
        const mayDecide = mayOpen(CHANGE_REQUESTS_HREF);
        toast.failed(
          said.errorAr ?? 'تعذر التحديث',
          mayDecide ? undefined : 'اطلب من المشرفة أو المدير يحسموهم من «طلبات التعديل».',
          mayDecide ? { label: 'افتح طلبات التعديل', href: CHANGE_REQUESTS_HREF } : undefined
        );
        return;
      }
      toast.failed(e instanceof Error ? e.message : 'تعذر التحديث');
    } finally {
      setBusy(null);
    }
  }

  /**
   * An open batch that holds no order is taken away on the person's word (the owner, 17/11: BATCH-2026-0020). A trolley empties when
   * its last parcel leaves it, and nothing removed the shell. The server removes it only if it is still «قيد التجميع» and still holds
   * no order — a parcel that arrived meanwhile keeps it, and the answer says so.
   */
  async function removeEmpty(batch: Batch) {
    const go = await confirm({
      title: `نحذف ${batch.batchNumber}؟`,
      body: 'الدفعة فاضية — ما فيها ولا طلب. بتنحذف، وأول شحنة جاية لنفس الشركة بتفتح دفعة جديدة.',
      confirmLabel: 'احذف الدفعة',
      tone: 'danger',
    });
    if (!go) return;
    setBusy(batch.id);
    try {
      await apiJson(`/api/shipping-batches/${batch.id}`, { method: 'DELETE' });
      toast.done(`انحذفت ${batch.batchNumber}`);
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر حذف الدفعة');
    } finally {
      setBusy(null);
    }
  }

  /**
   * Hand this batch's orders to the courier and take back their barcodes.
   *
   * Reported per order, because twenty orders where three fail is seventeen
   * parcels that must still ship — and the three need the courier's own
   * words about why, not a single red line.
   */
  async function dispatch(batch: Batch) {
    setBusy(batch.id);
    setResult(null);
    setProgress({ batchId: batch.id, done: 0, total: 0 });
    try {
      // A few orders per request, with the count on the button: a hundred and sixty orders are minutes, and one request is not.
      const summary = await dispatchInChunks(batch.id, (p) => setProgress({ batchId: batch.id, ...p }));
      setResult({ batchId: batch.id, summary });
      await load();
    } catch (e) {
      if (e instanceof DispatchInterrupted) {
        // What was done is shown, the rest is listed as not sent, and the sentence says to refresh and press again.
        setResult({ batchId: batch.id, summary: e.summary });
        toast.failed(e.message);
        await load().catch(() => undefined);
      } else {
        toast.failed(e instanceof Error ? e.message : 'تعذر الترحيل');
      }
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  /**
   * «تحقّقتُ مع الشركة — لا طرد عندهم».
   *
   * A send that timed out keeps its claim on purpose — the parcel may exist —
   * and only a person who rang the company can say it does not. She writes
   * what they said (it is recorded with her name); if the order carries a
   * barcode she types it back, so a real parcel's number is never erased by
   * a click. The server refuses anything that could be a real parcel.
   */
  async function clearSend(o: { orderId: string; orderNumber: string }) {
    const said = await ask({
      title: `${o.orderNumber}: تحقّقتُ مع الشركة — لا طرد عندهم`,
      body: 'بعد هالخطوة بيصير يرجع يترحّل للشركة من جديد. إذا الشركة عندها طرد فعلاً بيطلع طرد مكرر.',
      confirmLabel: 'فكّ الإرسال',
      tone: 'danger',
      input: { label: 'شو قالت الشركة؟', required: true, multiline: true, maxLength: 300 },
    });
    if (!said) return;
    setBusy(o.orderId);
    try {
      let confirmBarcode: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await apiFetch('/api/ops/shipments/clear-send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: o.orderId, note: said, ...(confirmBarcode ? { confirmBarcode } : {}) }),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok) {
          toast.done(`انفكّ إرسال ${o.orderNumber} — بيصير ترحّله من جديد`);
          setResult(null);
          await load();
          return;
        }
        if (body?.code === 'BARCODE_CONFIRM_REQUIRED' && body?.barcode && attempt === 0) {
          const typed = await ask({
            title: 'على الطلب باركود مسجّل',
            body: `الباركود: ${body.barcode}. اكتبه بنفسك لتأكيد إنو الشركة ما عندها طرد بهالرقم.`,
            confirmLabel: 'أكّد',
            input: { label: 'الباركود', required: true },
          });
          if (!typed) return;
          confirmBarcode = typed;
          continue;
        }
        throw new Error(body?.errorAr || body?.error || 'تعذّر فكّ الإرسال');
      }
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر فكّ الإرسال');
    } finally {
      setBusy(null);
    }
  }

  /**
   * THE PARCELS OF AN OPEN TROLLEY — AND THREE WAYS TO TAKE ONE OFF IT.
   *
   * Until «إغلاق الشحنة — سُلّمت للشركة» a parcel is still ours (M6): the
   * customer can still say «ألغِ» or «مش هالأسبوع», and the person standing
   * at the trolley is the one who can act. These are the doors that already
   * exist — the stand-down for cancelling and for sending back to the
   * confirmation desk, the hold for «not this week» — pressed from where the
   * parcel is, instead of a screen the packing table never opens.
   */
  async function loadParcels(batchId: string, q = '') {
    const mine = ++parcelSeq.current;
    // A search keeps the button as it is; only opening the list waits on it.
    if (!q) setBusy(batchId);
    try {
      const data = await apiJson<{
        batch: { orders: Parcel[] };
        canEditInBatch?: boolean;
        currency?: Currency | null;
        search?: { q: string; total: number };
      }>(`/api/shipping-batches/${batchId}${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      if (mine !== parcelSeq.current) return;
      setParcels({
        batchId,
        rows: data.batch.orders,
        canEdit: data.canEditInBatch === true,
        currency: data.currency ?? null,
        q,
        total: data.search?.total ?? null,
      });
    } catch (e) {
      if (mine !== parcelSeq.current) return;
      setError(e instanceof Error ? e.message : 'تعذر قراءة طرود الدفعة');
    } finally {
      if (!q) setBusy(null);
    }
  }

  async function toggleParcels(batch: Batch) {
    setParcelQuery('');
    if (parcels?.batchId === batch.id) {
      parcelSeq.current++;
      setParcels(null);
      return;
    }
    await loadParcels(batch.id);
  }

  /*
   * THE BOX INSIDE THE BATCH (the owner, 3/11: «صندوق بحث داخل الباتش عن طلب»).
   * The server asks the orders list's own search of this batch alone — a number, a barcode, a name, a phone where the
   * row shows one — a quarter-second after the last key, as the other search boxes do. An empty box is the whole batch.
   */
  const openBatch = parcels?.batchId ?? null;
  const answered = parcels?.q ?? '';
  useEffect(() => {
    const q = parcelQuery.trim();
    if (!openBatch || q === answered) return;
    const timer = setTimeout(() => void loadParcels(openBatch, q), 250);
    return () => clearTimeout(timer);
    // `loadParcels` is a plain function of this render; the three values are what decide a new question.
  }, [parcelQuery, openBatch, answered]);

  async function leave(batchId: string, o: Parcel, how: Leave, parcelInHand = false, typedBefore?: string) {
    const typed =
      typedBefore ??
      (await ask({
        title:
          how === 'CANCEL'
            ? `ألغِ ${o.orderNumber}؟`
            : how === 'FOLLOW_UP'
              ? `أعِد ${o.orderNumber} للمتابعة؟`
              : `أجّل شحن ${o.orderNumber}؟`,
        body:
          how === 'CANCEL'
            ? 'يخرج الطرد من الدفعة ويُلغى الطلب. وإن كانت بوليصته مطبوعة سنسألك إن كان الطرد بين يديك.'
            : how === 'FOLLOW_UP'
              ? 'يخرج الطرد من الدفعة ويعود الطلب لفريق التأكيد ليكلّموا الزبون من جديد.'
              : 'يخرج الطرد من الدفعة ويبقى الطلب مؤكَّداً، وتبقى بضاعته وبوليصته محفوظتين.',
        confirmLabel: 'نفِّذ',
        tone: how === 'CANCEL' ? 'danger' : undefined,
        input:
          how === 'CANCEL'
            ? { label: 'سبب الإلغاء', required: true, multiline: true, maxLength: 300 }
            : { label: 'بعد كم يوم؟ (من 1 إلى 30)', required: true, initial: '3', maxLength: 2 },
      }));
    if (typed === null) return;

    const days = Number(typed);
    if (how !== 'CANCEL' && !(Number.isInteger(days) && days >= 1 && days <= 30)) {
      toast.failed('اكتب عدد أيام من 1 إلى 30');
      return;
    }
    const until = how === 'CANCEL' ? '' : daysFromNow(days);

    setBusy(o.id);
    try {
      const res =
        how === 'HOLD'
          ? await apiFetch('/api/ops/shipments/hold', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: o.id, until }),
            })
          : await apiFetch('/api/ops/shipments/stand-down', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                how === 'CANCEL'
                  ? { orderId: o.id, outcome: 'CANCEL', reason: 'OTHER', note: typed, ...(parcelInHand ? { parcelInHand: true } : {}) }
                  : { orderId: o.id, outcome: 'POSTPONE', until, ...(parcelInHand ? { parcelInHand: true } : {}) }
              ),
            });
      const body = await res.json().catch(() => ({}));
      // A packed parcel: the units come back on this person's word, by name.
      if (!res.ok && body?.code === 'ATTESTATION_REQUIRED') {
        setBusy(null);
        const said = await ask({
          title: `الطرد ${o.orderNumber} مطبوعة بوليصته`,
          body: `${body.attestation ?? ''}`,
          confirmLabel: 'أؤكد',
          tone: 'danger',
          input: { label: 'اكتب «أؤكد» بنفسك', required: true, maxLength: 20 },
        });
        if (said?.trim() === 'أؤكد') await leave(batchId, o, how, true, typed);
        return;
      }
      if (!res.ok) throw new Error(body?.errorAr || body?.error || 'تعذّر التنفيذ');
      toast.done(
        how === 'CANCEL'
          ? `أُلغي ${o.orderNumber} وخرج من الدفعة`
          : how === 'FOLLOW_UP'
            ? `${o.orderNumber} عاد للمتابعة وخرج من الدفعة`
            : `${o.orderNumber} مؤجَّل وخرج من الدفعة`
      );
      await load();
      await loadParcels(batchId, parcelQuery.trim());
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر التنفيذ');
    } finally {
      setBusy(null);
    }
  }

  /**
   * THE PARCEL IN YOUR HAND, AND THE BATCH ON THE FLOOR.
   *
   * A courier takes twenty parcels and signs for twenty. The one that was
   * never in the batch — picked off the next pallet, or printed for a batch
   * that shipped yesterday — leaves with them, and is discovered a week
   * later as a delivery nobody can account for.
   *
   * The check is a lookup inside a batch the SERVER has already decided this
   * account may read. The camera adds no reach: somebody who cannot open the
   * batch cannot scan against it either, because there is nothing loaded to
   * scan against.
   */
  async function openVerify(batch: Batch) {
    setBusy(batch.id);
    setError(null);
    try {
      const data = await apiJson<{
        batch: { orders: { orderNumber: string; merchantRef: string | null; trackingNumber: string | null }[] };
      }>(`/api/shipping-batches/${batch.id}`);
      const refs = new Set<string>();
      for (const o of data.batch.orders) {
        // Our QR carries the merchant reference; the courier's barcode is
        // printed beside it. Either one identifies the same parcel.
        for (const value of [o.orderNumber, o.merchantRef, o.trackingNumber]) {
          if (value) refs.add(value.trim().toUpperCase());
        }
      }
      setVerify({ batch, refs, seen: new Set() });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر قراءة محتوى الدفعة');
    } finally {
      setBusy(null);
    }
  }

  /**
   * Every waybill in the batch, on one print run, on this device's paper —
   * or the same batch as the CSV some couriers take as a bulk upload
   * instead of paper. The CSV used to live on a separate labels screen; it
   * moved here with the printing rather than being lost with it.
   */
  async function printBatch(batch: Batch, mode: 'print' | 'pdf' | 'csv' = 'print') {
    setBusy(batch.id);
    setError(null);
    try {
      // The batch by id: its token no longer carries a list of order ids,
      // so a batch past two hundred orders prints like any other.
      const out = await openWaybills({ batchId: batch.id, ...labelSize.dims }, mode);
      if (!out.opened && mode !== 'csv') setError(BLOCKED_WAYBILLS);
      if (out.refused.length) {
        void tell({
          title: `جُهِّزت ${out.count} بوليصة، ولم تُجهَّز ${out.refused.length}`,
          body: describeRefused(out.refused),
        });
      }
    } catch (e) {
      if (e instanceof WaybillError && e.refused.length) {
        void tell({ title: e.message, body: describeRefused(e.refused), tone: 'danger' });
      } else {
        setError(e instanceof Error ? e.message : 'تعذر الطباعة');
      }
    } finally {
      setBusy(null);
    }
  }

  /**
   * THE BATCH'S ORDERS AS AN EXCEL FILE — for the parcels that have to be made at the courier by hand.
   *
   * The waybill CSV beside it refuses an order with no courier barcode, which is every order of a batch that was handed
   * over before it was sent. This one lists them all. It is fetched, not linked: a refusal (a missing key, a batch of
   * another store) must be said on this screen, not saved as a file named after the address.
   */
  async function exportBatch(batch: Batch) {
    setBusy(batch.id);
    setError(null);
    try {
      const res = await apiFetch(`/api/shipping-batches/${batch.id}/export`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { errorAr?: string; error?: string };
        throw new Error(data.errorAr || data.error || 'تعذر تجهيز ملف الإكسل');
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${batch.batchNumber}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تجهيز ملف الإكسل');
    } finally {
      setBusy(null);
    }
  }

  if (!batches) {
    return (
      <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
        <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
      </div>
    );
  }

  const shown = filter === 'all' ? batches : batches.filter((b) => b.status === filter);
  const counts = {
    READY: batches.filter((b) => b.status === 'READY').length,
    SHIPPED: batches.filter((b) => b.status === 'SHIPPED').length,
    CLOSED: batches.filter((b) => b.status === 'CLOSED').length,
  };

  return (
    <PageShell
      title={routeLabel('/ops/batches')}
      description="ما يتسلّمه المندوب دفعةً واحدة — تُجمَّع، ثم تُسلَّم للشركة. التسوية بالكشف، طلباً طلباً، لا بالدفعة."
      width="medium"
      filters={
        <div className="space-y-2">
          {/* A phone: the four states are one strip that slides sideways, as every other tab strip does, and the paper
              has a row of its own with its name on it — it was a fifth chip that read like a filter. */}
          <div className={phone ? 'flex items-center gap-1.5 overflow-x-auto' : 'flex flex-wrap items-center gap-1.5'}>
            {([
              ['all', `الكل (${total})`],
              ['READY', `قيد التجميع (${counts.READY})`],
              ['SHIPPED', `سُلّمت (${counts.SHIPPED})`],
              // Only a batch closed before the press was removed (5/11) is «مُنتهية»; with none, the chip is not drawn.
              ...(counts.CLOSED > 0 ? ([['CLOSED', `مُنتهية (${counts.CLOSED})`]] as const) : []),
            ] as const).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={filter === key ? 'primary' : 'secondary'}
                onClick={() => setFilter(key as typeof filter)}
                className={phone ? 'shrink-0 whitespace-nowrap' : undefined}
              >
                {label}
              </Button>
            ))}
            {/* The paper every «طباعة بوالص الدفعة» below will use. */}
            {!phone && <LabelSizePicker compact className="ms-auto flex items-center" />}
          </div>
          {/* A store placed in warehouses only (W4c): the batches of one warehouse. */}
          {warehouses && (
            <WarehousePicker warehouses={warehouses} value={place} onChange={choose} label="المخزن" noneLabel="كل المخازن" />
          )}
          {phone && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-note text-[var(--sys-muted-foreground)]">مقاس البوليصة</span>
              <LabelSizePicker compact className="flex flex-wrap items-center gap-2" />
            </div>
          )}
        </div>
      }
    >

      {error && (
        <p className="text-sm text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg p-3">{error}</p>
      )}

      {shown.length === 0 ? (
        /* «تمّت المهمة!» says the whole screen is clear. A tab that is empty
           while other tabs hold batches is not that — it only says this tab
           is empty, and a tick over «قيد التجميع» with thirty handed-over
           batches beside it would be a false «you are done». */
        filter === 'all' ? (
          <MissionDone why="لا دفعات هنا. تُنشأ الدفعة من شاشة «إنشاء شحنة» عند تسليم الطلبات لشركة." />
        ) : (
          <EmptyState
            icon={RiTruckLine}
            title="لا دفعات بهذه الحالة"
            why="جرّب تبويباً ثانياً، أو «الكل» لترى كل الدفعات."
            action={{ label: 'عرض الكل', onClick: () => setFilter('all') }}
          />
        )
      ) : (
        <Card>
        <ul className="divide-y divide-[var(--sys-border)]">
          {shown.map((b) => {
            const tone = STATUS[b.status] ?? STATUS.CLOSED;
            /*
              THE EIGHT PRESSES OF ONE BATCH, drawn once. A desk lays them in one wrapping row, in this order; a phone
              lays them out by weight (see below). The words, the doors, the titles and the disabled rules are the same.
            */
            const wide = phone ? 'w-full' : undefined;
            const printBtn = (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => { void printBatch(b); }}
                disabled={busy === b.id || b._count.orders === 0}
                className={wide}
              >
                {busy === b.id ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiPrinterLine className="w-4 h-4" />}
                طباعة بوالص الدفعة
              </Button>
            );
            const verifyBtn = (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => { void openVerify(b); }}
                disabled={busy === b.id || b._count.orders === 0}
                title="امسح كل طرد قبل تسليمه — يقول لك إن كان من هذه الدفعة"
                className={wide}
              >
                <RiQrScan2Line className="w-4 h-4" />
                تحقّق من الطرود
              </Button>
            );
            const pdfBtn = (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => { void printBatch(b, 'pdf'); }}
                disabled={busy === b.id || b._count.orders === 0}
                title="نفس البوالص كملف PDF — الحفظ لا يعلّم الطلبات مطبوعة"
                className={wide}
              >
                <RiDownload2Line className="w-4 h-4" />
                PDF
              </Button>
            );
            const csvBtn = (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => { void printBatch(b, 'csv'); }}
                disabled={busy === b.id || b._count.orders === 0}
                title="ملف للرفع الجماعي عند شركات الشحن التي تقبله بدل الورق"
                className={wide}
              >
                <RiDownload2Line className="w-4 h-4" />
                CSV
              </Button>
            );
            /* Every order of the batch, barcode or not: the sheet for making the parcels at the courier's portal. */
            const xlsxBtn = mayExport ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => { void exportBatch(b); }}
                disabled={busy === b.id || b._count.orders === 0}
                title="كل طلبات الدفعة في ملف إكسل، بباركود الشركة أو بدونه — لإنشاء الطرود عند الشركة يدوياً"
                className={wide}
              >
                {busy === b.id ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiFileExcel2Line className="w-4 h-4" />}
                إكسل
              </Button>
            ) : null;
            /* RiSendPlaneLine the orders to the courier and take their barcodes.
               Separate from marking the batch handed over: one is a
               call to their server, the other is our own record, and
               a courier's API being down must not stop a warehouse
               from closing a batch. */
            /* Only for a courier that HAS a server. A manual one was
               offered this button too: it called out, every order came
               back "skipped — not automated", and nothing happened.
               The parcels are real, the waybills are ours to print,
               and the barcode is typed in when they hand one over. */
            const dispatchBtn =
              b.status === 'READY' && b.provider?.apiEnabled ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => { void dispatch(b); }}
                  disabled={busy === b.id || b._count.orders === 0}
                  className={wide}
                >
                  {busy === b.id ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiBarcodeLine className="w-4 h-4" />}
                  {progress?.batchId === b.id && progress.total > 0
                    ? `جارٍ الترحيل… ${progress.done} من ${progress.total}`
                    : 'رحّل إلى الشركة واجلب الباركود'}
                </Button>
              ) : null;
            /* «لصق الباركودات» (RV165): a batch handed over before the dispatch, or a manual courier's, gets its barcodes as a
               pasted list «رقم الطلب, الباركود» — checked first, then written. Any state, once the batch has parcels. */
            const pasteBtn =
              mayShip && b._count.orders > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPasting(b)}
                  disabled={busy === b.id}
                  title="الصق «رقم الطلب, الباركود» سطر لكل طلب — بتتحقّق أول وبعدين بتكتب"
                  className={wide}
                >
                  <RiClipboardLine className="w-4 h-4" />
                  لصق الباركودات
                </Button>
              ) : null;
            const manualTitle = 'هذه الشركة غير مربوطة بنظامها — البوليصة تُطبع من عندنا والباركود يُدخَل يدوياً عند استلامه.';
            const manualNote =
              b.status === 'READY' && b.provider && !b.provider.apiEnabled ? (
                phone ? (
                  <p title={manualTitle} className="flex items-center gap-1 text-note text-[var(--sys-muted-foreground)]">
                    <RiBarcodeLine className="h-4 w-4" />
                    يدوية — اطبع البوالص
                  </p>
                ) : (
                  <span
                    title={manualTitle}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-2.5 py-1.5 text-note text-[var(--sys-muted-foreground)]"
                  >
                    <RiBarcodeLine className="h-4 w-4" />
                    يدوية — اطبع البوالص
                  </span>
                )
              ) : null;
            /* AN OPEN BATCH THAT HOLDS NO ORDER (a trolley empties when its last parcel leaves it): every press on it is greyed, so the
               card says so in words and offers to take it away; the handover press, which can never answer an empty trolley, is not drawn. */
            const emptyOpen = b.status === 'READY' && b._count.orders === 0;
            const emptyNote = emptyOpen ? (
              <div role="status">
                <Card plain padding="sm" className="flex flex-wrap items-center gap-2 text-sm text-[var(--sys-muted-foreground)]">
                <p className="min-w-0 flex-1">
                  الدفعة فاضية — بتتعبّى بأول شحنة{b.provider ? ` لـ${b.provider.name}` : ''}. وإذا ما بدك إياها، احذفها.
                </p>
                {mayMove && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => { void removeEmpty(b); }}
                    disabled={busy === b.id}
                  >
                    احذف الدفعة
                  </Button>
                )}
                </Card>
              </div>
            ) : null;
            const shipBtn =
              b.status === 'READY' && !emptyOpen ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => { void confirmShip(b); }}
                  disabled={busy === b.id}
                  title="بعد هالضغطة ما بيصير تلغي ولا تؤجّل طرداً من الدفعة — يصير طلب تغيير يُبلَّغ للشركة"
                  className={wide}
                >
                  <RiSendPlaneLine className="icon-mirror w-4 h-4" />
                  إغلاق الشحنة — سُلّمت للشركة
                </Button>
              ) : null;
            /* The stage after the handover: the driver took the batch. Drawn for whoever holds both keys, on any batch that has
               parcels still at «مشحون», with how many on its face; the press asks once and answers with the counts (below). */
            const outBtn =
              mayDepart && (b.shippedCount ?? 0) > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => { void confirmOut(b); }}
                  disabled={busy === b.id}
                  title="بعد ما ياخد السائق الدفعة: كل طرودها اللي حالتها «مشحون» بتصير «خرج للتوصيل» بضغطة وحدة"
                  className={wide}
                >
                  {busy === b.id ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiRouteLine className="w-4 h-4" />}
                  خرج للتوصيل لكل الدفعة ({b.shippedCount})
                </Button>
              ) : null;
            /* The list of the batch's parcels opens on every batch that has any; only an OPEN trolley (still ready) offers the ways off
               it. The help under the card reads these two same facts, not a copy of them. */
            const hasParcels = b._count.orders > 0;
            const openTrolley = b.status === 'READY';
            /* «أنهِ الدفعة بعد التسوية» was here. The owner, 5/11: the courier never settles a batch — a statement pays
               orders from many batches at once — so a batch has nothing to «end» on. The press is gone from the card; the
               server's SHIPPED → CLOSED step stays, and a batch closed before is still listed under «مُنتهية». */
            return (
              <li key={b.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[var(--sys-heading)] text-sm" dir="ltr">{b.batchNumber}</span>
                  <span className={`text-note px-2 py-0.5 rounded-md border ${tone.cls}`}>{tone.ar}</span>

                  {b.provider && (
                    <span className="inline-flex items-center gap-1 text-sm text-[var(--sys-muted-foreground)]">
                      {b.provider.kind === 'AGENT' ? (
                        <RiEBike2Line className="w-4 h-4 text-[var(--sys-primary)]" />
                      ) : (
                        <RiTruckLine className="w-4 h-4 text-[var(--sys-muted)]" />
                      )}
                      {b.provider.name}
                    </span>
                  )}

                  {/* Where the trolley leaves from (W4c): one batch, one warehouse. Only a placed store's batches carry it. */}
                  {b.warehouse && <span className="text-note text-[var(--sys-muted-foreground)]">من مخزن {b.warehouse.name}</span>}

                  <span className="text-note text-[var(--sys-muted)] tabular-nums">
                    {b._count.orders} طلب
                  </span>

                  <span className="ms-auto text-note text-[var(--sys-muted)]">
                    {b.shippedAt ? `سُلّمت ${arDateShort(b.shippedAt)}` : `أُنشئت ${arDateShort(b.createdAt)}`}
                    {b.creator?.name && ` · ${b.creator.name}`}
                  </span>
                </div>

                {b.notes && <p className="text-sm text-[var(--sys-muted-foreground)]">{b.notes}</p>}

                {/* Every batch with parcels opens its list — to search it (3/11). Only an OPEN trolley offers the ways off it. */}
                {hasParcels && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => { void toggleParcels(b); }}
                    disabled={busy === b.id}
                  >
                    {parcels?.batchId === b.id
                      ? 'أخفِ الطرود'
                      : openTrolley
                        ? 'طرود الدفعة وتفاصيلها — ألغِ أو أجّل قبل التسليم'
                        : 'طرود الدفعة — ابحث عن طلب'}
                  </Button>
                )}

                {parcels?.batchId === b.id && (
                  <label className="block">
                    <span className="block text-sm font-medium text-[var(--sys-foreground)] mb-1">ابحث داخل الدفعة</span>
                    <input
                      type="search"
                      value={parcelQuery}
                      onChange={(e) => setParcelQuery(e.target.value)}
                      // The phone is in the list of what it finds exactly when the server matches it: for whoever is shown it.
                      placeholder={
                        mayContacts || parcels.canEdit
                          ? 'رقم الطلب · باركود الشركة · اسم الزبون · رقم التلفون'
                          : 'رقم الطلب · باركود الشركة · اسم الزبون'
                      }
                      className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] text-sm"
                    />
                  </label>
                )}

                {parcels?.batchId === b.id && parcels.q && (
                  <p role="status" className="text-note text-[var(--sys-muted-foreground)]">
                    {parcels.rows.length === 0
                      ? `ما في طلب بهالدفعة بيطابق «${parcels.q}»`
                      : `${parcels.rows.length} من ${parcels.total ?? b._count.orders} بيطابقوا «${parcels.q}»`}
                  </p>
                )}

                {parcels?.batchId === b.id && parcels.rows.length > 0 && (
                  <ul className="divide-y divide-[var(--sys-border)] rounded-lg border border-[var(--sys-border)]">
                    {parcels.rows.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-2 p-2">
                        <OrderRef id={o.id} number={o.orderNumber} className="font-bold text-[var(--sys-heading)] text-sm" />
                        {o.customer?.fullName && (
                          <span className="text-sm text-[var(--sys-muted-foreground)]">{o.customer.fullName}</span>
                        )}
                        {o.trackingNumber && (
                          <span className="text-note text-[var(--sys-muted)]" dir="ltr">{o.trackingNumber}</span>
                        )}
                        {/*
                          WHO IT GOES TO, WHERE, WHAT IS IN IT, WHAT IS COLLECTED — beside the parcel, so the person at
                          the trolley does not open the order to know which box is in her hand (30/10). The phone is
                          there only when the server sent one (the address-book key, or the packing table's pen).
                        */}
                        {(o.customer?.phone || o.region?.name || o.customer?.city) && (
                          <p className="w-full text-sm text-[var(--sys-muted-foreground)]">
                            {o.customer?.phone && <span dir="ltr">{o.customer.phone}</span>}
                            {o.customer?.phone && (o.region?.name || o.customer?.city) && ' · '}
                            {o.region?.name ?? o.customer?.city}
                          </p>
                        )}
                        {((o.items?.length ?? 0) > 0 || o.totalAmount != null) && (
                          <p className="w-full text-sm text-[var(--sys-muted-foreground)]">
                            {(o.items ?? [])
                              .map((l) =>
                                withPieces(`${l.productName} × ${l.quantity}${l.freeQuantity ? ` + ${l.freeQuantity} هدية` : ''}`, l.variantSummary)
                              )
                              .join('، ')}
                            {(o.items?.length ?? 0) > 0 && o.totalAmount != null && ' · '}
                            {o.totalAmount != null && <span dir="ltr">{amount(o.totalAmount, parcels.currency)}</span>}
                          </p>
                        )}
                        {parcels.canEdit && o.version != null && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditing({ batchId: b.id, parcel: o })}
                            disabled={busy === o.id}
                            className={wide}
                          >
                            <RiPencilLine className="w-4 h-4" />
                            عدّل
                          </Button>
                        )}
                        {openTrolley && (
                        <span className={phone ? 'grid w-full grid-cols-3 gap-2' : 'ms-auto flex flex-wrap gap-1.5'}>
                          {LEAVE_PRESSES.map(([how, label]) => (
                            <Button
                              key={how}
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => { void leave(b.id, o, how); }}
                              disabled={busy === o.id}
                            >
                              {label}
                            </Button>
                          ))}
                        </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {result?.batchId === b.id && (
                  <DispatchResult
                    onClearSend={(o) => void clearSend(o)}
                    summary={result.summary}
                    savedNote="الباركودات محفوظة على الطلبات — تظهر على البوليصة وتُتابَع بها الحالة."
                  />
                )}

                {departed?.batchId === b.id && (
                  <div
                    role="status"
                    className={`rounded-lg border p-3 text-sm space-y-1 ${
                      departed.summary.failed > 0
                        ? 'border-[var(--sys-warning)]/60 bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]'
                        : departed.summary.moved > 0
                          ? 'border-[var(--sys-success)]/60 bg-[var(--sys-success-soft)] text-[var(--sys-success)]'
                          : 'border-[var(--sys-border)] bg-[var(--sys-surface)] text-[var(--sys-muted-foreground)]'
                    }`}
                  >
                    <p className="font-bold">{outLine(departed.summary)}</p>
                    {departed.summary.failures.length > 0 && (
                      <ul className="space-y-0.5 font-normal text-[var(--sys-foreground)]">
                        {departed.summary.failures.map((f) => (
                          <li key={f.orderId}>
                            {/* Through `OrderRef`, like every order number on a screen: the one that did not move opens and copies. */}
                            <OrderRef id={f.orderId} number={f.orderNumber} className="font-bold" /> — {f.errorAr}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {b.status === 'READY' && b.courierCityGap && (
                  <p className="text-xs font-bold text-[var(--sys-warning)]">{courierCityGapLine(b.courierCityGap)}</p>
                )}

                {emptyNote}

                {phone ? (
                  /*
                    A PHONE: THE STAGE'S OWN PRESS FIRST AND AS WIDE AS THE CARD.
                    Eight buttons of one weight in one wrapping row were three rows of 44px pills six pixels apart,
                    with the press that hands the batch over LAST. Here the presses that move the batch on come first,
                    one per line; print and verify side by side; the two files folded behind a row that names them;
                    and the line that says the courier is manual is a sentence, not a pill that looks pressable.
                  */
                  <div className="space-y-2 pt-1">
                    {(dispatchBtn || shipBtn || outBtn) && (
                      <div className="flex flex-col gap-2">
                        {dispatchBtn}
                        {shipBtn}
                        {outBtn}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {printBtn}
                      {verifyBtn}
                    </div>
                    {pasteBtn}
                    <AdvancedGroup holds={xlsxBtn ? 'PDF · CSV · إكسل' : 'PDF · CSV'}>
                      {pdfBtn}
                      {csvBtn}
                      {xlsxBtn}
                    </AdvancedGroup>
                    {manualNote}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {printBtn}
                    {verifyBtn}
                    {pdfBtn}
                    {csvBtn}
                    {xlsxBtn}
                    {pasteBtn}
                    {dispatchBtn}
                    {manualNote}
                    {shipBtn}
                    {outBtn}
                  </div>
                )}
                {/* «وظيفة كل زر ومتى بضغطو؟» — the same facts that decide which buttons are drawn above decide which are described. */}
                <BatchButtonsHelp
                  facts={{
                    dispatch: !!dispatchBtn,
                    paste: !!pasteBtn,
                    ship: !!shipBtn,
                    out: outBtn ? b.shippedCount ?? 0 : null,
                    courierSendsStatus: b.provider?.apiEnabled === true,
                    xlsx: !!xlsxBtn,
                    parcels: hasParcels,
                    leave: openTrolley,
                  }}
                />
              </li>
            );
          })}
        </ul>
        </Card>
      )}

      <NextStepButton />

      {editing && editing.parcel.version != null && (
        <PrepEditSheet
          order={{
            id: editing.parcel.id,
            orderNumber: editing.parcel.orderNumber,
            version: editing.parcel.version,
            regionId: editing.parcel.regionId ?? null,
            customer: editing.parcel.customer,
            items: editing.parcel.items ?? [],
          }}
          onClose={() => setEditing(null)}
          onSaved={() => {
            const at = editing;
            setEditing(null);
            toast.done(`عُدِّل ${at.parcel.orderNumber} وانكتب على الطلب`);
            void load();
            void loadParcels(at.batchId, parcelQuery.trim());
          }}
          onStale={() => {
            void load();
            void loadParcels(editing.batchId, parcelQuery.trim());
          }}
        />
      )}

      {pasting && (
        <BatchBarcodePaste
          batch={pasting}
          onClose={() => setPasting(null)}
          onWritten={(n) => {
            toast.done(`انكتب الباركود على ${ordersWord(n)} من ${pasting.batchNumber}`);
            void load();
            if (parcels?.batchId === pasting.id) void loadParcels(pasting.id, parcelQuery.trim());
          }}
        />
      )}

      {verify && (
        <ScanSheet
          title={`تحقّق من طرود ${verify.batch.batchNumber}`}
          continuous
          onClose={() => setVerify(null)}
          onScan={(code) => {
            if (!verify.refs.has(code)) {
              return { text: `${code} ليس من هذه الدفعة — لا تسلّمه معها.`, ok: false };
            }
            // Counting is what turns twenty checks into a handover: the
            // twentieth scan should say twenty, not just "yes" again.
            verify.seen.add(code);
            return { text: `${code} — ${verify.seen.size} من ${verify.batch._count.orders}`, ok: true };
          }}
        />
      )}
    </PageShell>
  );
}
