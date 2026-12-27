'use client';

import { lateLabel } from '@/lib/transit';
import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { SHIPPING_STATUS_AR } from '@/lib/shipping-workflow';
import { ContactButtons } from '@/components/orders/ContactButtons';
import { OrderRef } from '@/components/orders/OrderRef';
import { RowMenu } from '@/components/screens/tracking/RowMenu';
import { TransferDialog } from '@/components/screens/tracking/TransferDialog';
import { CollectDialog } from '@/components/screens/tracking/CollectDialog';
import { OpenHandovers } from '@/components/screens/tracking/OpenHandovers';
import { CourierSaidChip } from '@/components/screens/tracking/CourierSaidChip';
import { ParcelCopy } from '@/components/screens/tracking/ParcelCopy';
import { ParcelPhone } from '@/components/screens/tracking/ParcelPhone';
import { DeliverDialog } from '@/components/screens/tracking/DeliverDialog';
import { BulkDeliverReport, type BulkDeliverLine } from '@/components/screens/tracking/BulkDeliverReport';
import { WriteOffDialog } from '@/components/screens/tracking/WriteOffDialog';
import { UndoDeliveryDialog } from '@/components/screens/tracking/UndoDeliveryDialog';
import { AgainstCourierDialog } from '@/components/screens/tracking/AgainstCourierDialog';
import { AGAINST_AR, wordAgainst } from '@/lib/parcel-tracking/word-against';
import { CloseLegacyDialog } from '@/components/screens/tracking/CloseLegacyDialog';
import { ClosePickedDialog } from '@/components/screens/tracking/ClosePickedDialog';
import { DifferenceMark } from '@/components/screens/tracking/DifferenceMark';
import { DifferenceDialog } from '@/components/screens/tracking/DifferenceDialog';
import { apiJson } from '@/lib/api-client';
import { PageShell } from '@/components/ui/PageShell';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { routeLabel } from '@/lib/route-registry';
import { BulkBar } from '@/components/shell/BulkBar';
import { useIsPhone } from '@/hooks/useIsPhone';
import { Rows, type RowTone } from '@/components/ui/Rows';
import { RiAlertLine, RiChat1Line, RiCheckLine, RiCloseLine, RiEBike2Line, RiEyeLine, RiHandCoinLine, RiLoader4Line, RiTimerLine, RiTruckLine } from '@remixicon/react';
import { ALERT_AR, ALERT_CONFIRM_AR, type TrackingAlertKind } from '@/lib/parcel-tracking/alert';
import { useAsk, useConfirm, useTell } from '@/components/ui/Confirm';
import { EmptyState } from '@/components/ui/EmptyState';
import { HealthChip } from '@/components/ui/HealthChip';
import { DIFFERENCE_CHIP, DIFFERENCE_FACTS, NOT_LATE, NOT_LATE_FACTS, URGENCY, canCollect, trackingUrgency, type ChipKey } from '@/lib/parcel-tracking/priority';
import { Money } from '@/components/ui/Money';
import { Pager } from '@/components/ui/Pager';
import { NextStepButton } from '@/components/ui/NextStep';
import { ListToolbar, withChosen, type ToolbarFilter } from '@/components/ui/ListToolbar';
import { ProductsFilter } from '@/components/ui/ProductsFilter';
import { useProductFilter } from '@/hooks/useProductFilter';
import { ScanButton } from '@/components/scan/ScanButton';
import { Checkbox } from '@/components/ui/Checkbox';
import { usePagedList, type PagedRead, type Paging } from '@/hooks/usePagedList';
import { AGES, AGE_AR } from '@/lib/age-piles';
import { EVERY_STATUS, TASKS } from '@/lib/parcel-tracking/filters';
import type { TrackingListFacts } from '@/lib/parcel-tracking/list';
import { FULL_SIGHT, NO_SIGHT, statesOffered, type TrackingSight } from '@/lib/parcel-tracking/sight';
import { SAID_STATUSES } from '@/lib/couriers/courier-said';
import { NO_SAID_COUNTS, SAID_OPTION_AR, SAID_PREFIX, type SaidOnTheRow } from '@/lib/parcel-tracking/said';
import type { DifferenceOnTheRow } from '@/lib/parcel-tracking/difference-words';
import { BULK_DELIVER_CONFIRM_AR, BULK_DELIVER_MOST, canBulkDeliver, hasDeliverBox, type BulkDeliverReport as BulkReport } from '@/lib/parcel-tracking/bulk-deliver';

/**
 * /ops/tracking — search by order, reference, barcode, customer or phone.
 * Days in transit and the late flag come from the API against each region's
 * own threshold. Collection status is its own column, never merged with the
 * delivery status.
 *
 * «متابعة الشحن — صفحات + فلاتر + بحث». The list is read in pages of 25 through the
 * list kit, worst first. The chips, the «late» badge and the numbers beside the
 * dropdowns are the SERVER'S, counted over every parcel the search and the state
 * match — this screen used to count them over the two hundred rows it happened to
 * hold, sort them itself and draw them all. A chip is a question put to the server
 * (`task`), not a filter over what the browser has.
 */

interface Row {
  id: string;
  orderNumber: string;
  merchantRef: string | null;
  trackingNumber: string | null;
  shippingStatus: string;
  /** The courier's money is taken off the row for whoever may not see it (`access.money`). */
  collectionStatus?: string;
  daysInTransit: number | null;
  /**
   * The region's late threshold in days, or `null` when this courier has no
   * fee row for this region at all — three states, not two. A stored `0` is
   * a decision («never call these late»); `null` is the absence of one.
   */
  lateThresholdDays: number | null;
  late: boolean;
  /** When it arrived / came back — the server stops the clock there, and the row's reason is judged by it. */
  deliveredAt?: string | null;
  returnedAt?: string | null;
  /** Whether this company hands out a barcode at all; a manual one does not, so it cannot be missing one. */
  barcodeExpected?: boolean;
  totalAmount: number;
  currency: string;
  deliveryFailureReason: string | null;
  customer: { fullName: string; phone: string; city: string };
  region: { name: string } | null;
  deliveryProvider: { id: string; name: string; kind?: string } | null;
  deliveryFee?: number | null;
  priceIncludesDelivery?: boolean;
  collectedAmount?: number | null;
  /**
   * What the courier owes for this parcel, from `expectedAmountFor` on the
   * server. The route has always sent it; this type did not declare it, so
   * the selection bar derived its own figure and printed a different one.
   */
  expectedCollection?: number | null;
  settlementStatus?: string;
  _count?: { deliveryAttempts: number; notes: number };
  /** Cancelled while the parcel moves, or changed after it left. */
  alert?: { kind: TrackingAlertKind; at: string; acknowledged: boolean } | null;
  /** What the delivery company itself says about the parcel when it disagrees with our state — the server judged it; this only draws it. */
  courierSaid?: SaidOnTheRow | null;
  /**
   * «فيه فرق»: the matching came back with a difference — the company's line against our figure. The courier's money, so it
   * is on the row only for whoever holds the money sight (`access.money`); an older server sends none, and nothing is drawn.
   */
  difference?: DifferenceOnTheRow | null;
  /** «طلع من مخزن كذا» (W4d): the warehouse it left from — sent only when the order has one, so an unplaced store draws nothing new. */
  sourceWarehouseName?: string;
  /** The returns desk counted this parcel back in (a return receipt exists). Only an explicit «false» draws «تراجع عن المرتجع». */
  returnCounted?: boolean;
  /** «مسوّى» by «إقفال القديمة», its mark still live — sent true only to whoever holds the close's key. Draws «تراجع عن الإقفال». */
  legacyClosed?: boolean;
  /** «تلقائي»: the sweep recorded this delivery because the company said «تم التوصيل» (`auto-delivery.ts`). A mark only. */
  autoDelivered?: boolean;
}

/** «اليوم تسلّم تلقائي: كذا · بدّه شخص: كذا» — sent only while a courier of the store is on or on trial. */
interface AutoLine {
  deliveredToday: number;
  held: number;
  wouldDeliver: number;
  reasons: { reason: string; count: number }[];
}

interface Extra {
  facts: TrackingListFacts;
  lateCount: number;
  dialCode: string | null;
  /** The read hit its bound: this is the first of a bigger list. */
  capped: boolean;
  /** Which level of the screen this person holds. The door decides; this only says what to draw. */
  access: TrackingSight;
  /** The three acts that have a box of their own (PR-8). The door decides; this only says which buttons to draw. */
  acts: TrackingActs;
  autoLine: AutoLine | null;
}

/** `ops.deliver`, `ops.transfer`, `ops.write_off`: what the server says this person may press on a parcel; `ops.close_legacy` on the strip. */
interface TrackingActs {
  deliver: boolean;
  transfer: boolean;
  writeOff: boolean;
  /** «أقفل القديمة بلا باركود»: the owner's own key. Only a server that says yes draws the button. */
  closeLegacy: boolean;
  /** «تراجع عن التسليم» (13/11): the owner's own key, on a delivered parcel's row. Only a server that says yes draws the button. */
  undoDelivery: boolean;
  /** «فيه فرق»: `settlement.review` — the answers in the dialog. Only a server that says yes draws them; absent is «no». */
  decide: boolean;
}

/**
 * An answer that does not say is read as «all»: drawing less would hide work, and the door is what refuses. EXCEPT the owner's
 * one-time press: a button for a door nobody was told they hold is not «work hidden», and an answer that does not name it is read as «no».
 */
const ALL_ACTS: TrackingActs = { deliver: true, transfer: true, writeOff: true, closeLegacy: false, undoDelivery: false, decide: false };

/** Module-level, so the hook's loader keeps one identity — see `usePagedList`. */
const read = (body: unknown): PagedRead<Row, Extra> => {
  const b = body as { orders: Row[]; pagination: Paging; facts: TrackingListFacts; lateCount: number; dialCode?: string | null; capped?: boolean; access?: TrackingSight; acts?: Partial<TrackingActs>; autoLine?: AutoLine | null };
  // The door always says; an answer that does not is read as the whole screen, since drawing less would hide work, and the door is what refuses.
  return { rows: b.orders, pagination: b.pagination, extra: { facts: b.facts && { ...b.facts, said: b.facts.said ?? NO_SAID_COUNTS, difference: b.facts.difference ?? 0 }, lateCount: b.lateCount, dialCode: b.dialCode ?? null, capped: !!b.capped, access: b.access ?? FULL_SIGHT, acts: { ...ALL_ACTS, ...b.acts }, autoLine: b.autoLine ?? null } };
};

/**
 * THE TWO THINGS THAT MAKE CHASING A PARCEL POINTLESS OR WRONG.
 *
 * Red: the order was cancelled and the parcel is still out. Orange: an
 * approved change was written onto it, so the address on this screen is
 * not the one she last read.
 *
 * Both fade once acknowledged — they do not disappear. The row still says
 * what happened; it stops shouting.
 */
const ALERT_TONE: Record<TrackingAlertKind, { live: string; seen: string }> = {
  CANCELLED: {
    live: 'bg-[var(--sys-destructive-soft)] border-[var(--sys-destructive-border)] text-[var(--sys-destructive)]',
    seen: 'border-[var(--sys-border)] text-[var(--sys-muted-foreground)]',
  },
  CHANGED: {
    live: 'bg-[var(--sys-warning-soft)] border-[var(--sys-warning)]/40 text-[var(--sys-warning)]',
    seen: 'border-[var(--sys-border)] text-[var(--sys-muted-foreground)]',
  },
};

/**
 * THE SAME TWO MEANINGS, AS THE ROW'S OWN TINT.
 *
 * Beside `ALERT_TONE` and keyed by the same union, so a third alert kind
 * added to `TrackingAlertKind` fails to compile here rather than quietly
 * tinting its rows nothing.
 */
const ROW_TONE_FOR: Record<TrackingAlertKind, RowTone> = {
  CANCELLED: 'danger',
  CHANGED: 'warn',
};

/**
 * THE ROW'S TINT, AS A FUNCTION RATHER THAN A LAMBDA IN THE JSX.
 *
 * Exported and pure because the lambda it replaced could not be reached by
 * a test: mutating `CHANGED` to red, or swapping the two colours, broke
 * nothing — `Rows` was guarded and its CALLER was not, which is a guard on
 * a door nobody walks through.
 *
 * The fade is part of the rule, not a detail of the markup. An
 * acknowledged alert still SAYS what happened — the chip stays, greyed —
 * it just stops tinting the whole row, because a reader who has already
 * dealt with forty rows should see the ones still waiting.
 */
export function rowToneFor(
  alert: { kind: TrackingAlertKind; acknowledged: boolean } | null | undefined
): RowTone | null {
  if (!alert || alert.acknowledged) return null;
  return ROW_TONE_FOR[alert.kind];
}

/*
 * The words come from `SHIPPING_STATUS_AR`. This screen was the only one
 * saying «خارج للتوصيل» while five others said «خرج للتوصيل».
 */
const STATUS_LABEL: Record<string, string> = SHIPPING_STATUS_AR;

/**
 * The filter is «الكل» or one of the conditions, and the conditions are named
 * in one place so a chip cannot drift from the rank that sorts the list.
 */
type TaskFilter = 'all' | ChipKey;

/** A chip's colour, from the same four tones the whole product judges with. */
const TASK_TONE: Record<string, string> = {
  bad: 'bg-[var(--sys-destructive-soft)] border-[var(--sys-destructive-border)] text-[var(--sys-destructive)]',
  ok: 'bg-[var(--sys-warning-soft)] border-[var(--sys-warning)]/40 text-[var(--sys-warning)]',
  good: 'bg-[var(--sys-success-soft)] border-[var(--sys-success)]/40 text-[var(--sys-success)]',
  unknown: 'border-[var(--sys-border)] text-[var(--sys-muted-foreground)]',
};

const COLLECTION_LABEL: Record<string, string> = {
  NOT_APPLICABLE: 'لا ينطبق',
  PENDING: 'بانتظار',
  PENDING_COLLECTION: 'لم يُحصَّل',
  COLLECTED: 'محصَّل',
  SETTLED: 'مسوّى',
  UNSETTLED: 'غير مسوّى',
};

export function TrackingScreen() {
  /*
   * «شحنة مفقودة عند شركة الشحن» names one parcel and links here. The
   * link is the order's number, which is one of the things this screen's
   * own search matches — so clicking the alert shows that parcel, not
   * every parcel in the store.
   */
  const opened = useSearchParams();
  const [term, setTerm] = useState(opened.get('order') ?? '');
  /**
   * Nothing is the screen's own job description: what is moving, plus what arrived and is still owed. An alert may name the state too
   * (item ب: a returned order is not in that default), and the door still answers only the states this person may see.
   */
  const [status, setStatus] = useState(opened.get('status') ?? '');
  const [courier, setCourier] = useState('all');
  const [region, setRegion] = useState('all');
  const [age, setAge] = useState('all');
  /** What the delivery company itself says: `all`, or one of the five words a poll keeps. */
  const [said, setSaid] = useState('all');
  /** «تلقائي»: only the parcels the sweep delivered by itself. */
  const [autoOnly, setAutoOnly] = useState(false);
  /** «المنتج» (16/12): one product or several — the order's head or any line. Kept in the address (`?products=`). */
  const productFilter = useProductFilter('/api/ops/tracking/products');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [transferFor, setTransferFor] = useState<Row | null>(null);
  const [deliverFor, setDeliverFor] = useState<Row | null>(null);
  /** The parcel somebody is about to stop waiting for. */
  const [writeOffFor, setWriteOffFor] = useState<Row | null>(null);
  /** The delivered parcel whose delivery somebody is about to take back. */
  const [undoFor, setUndoFor] = useState<Row | null>(null);
  // «الشركة لسا ما قالت» (item أ): a press on a linked company's parcel that runs ahead of its word.
  const [againstFor, setAgainstFor] = useState<{ row: Row; outcome: 'ALL' | 'NONE' } | null>(null);
  const [undoReturnFor, setUndoReturnFor] = useState<Row | null>(null);
  /** The parcel whose no-money «إقفال القديمة» the owner is about to take back. */
  const [takeBackFor, setTakeBackFor] = useState<Row | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  /** The order whose door outcome is being written, so its buttons wait. */
  const [settling, setSettling] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  /** «استلم المحدد» is in the air; and the report of the last one, kept until the person says «تمام». */
  const [bulking, setBulking] = useState(false);
  const [bulkReport, setBulkReport] = useState<{ lines: BulkDeliverLine[]; delivered: number; refused: number } | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [closingLegacy, setClosingLegacy] = useState(false);
  /** The owner's press on the orders he ticked (`ops.close_legacy` too): any barcode, any age, nothing moves. */
  const [closingPicked, setClosingPicked] = useState(false);
  /** The parcel whose difference at matching is open in the dialog — by id, so what it shows is always the page's current row. */
  const [decidingId, setDecidingId] = useState<string | null>(null);
  /** The row whose alert is being acknowledged right now. */
  const [acking, setAcking] = useState<string | null>(null);
  const [task, setTask] = useState<TaskFilter>('all');

  const ask = useAsk();
  // A copy the browser refuses is handed to a field to select by hand, not to a warning that goes away.
  const tell = useTell();
  const copyRefused = (value: string) => void tell({ title: 'تعذّر النسخ — انسخه يدوياً', value });
  // A plain yes/no: refusing a parcel needs a confirmation, not a sentence.
  const confirm = useConfirm();

  /**
   * «رأيتُ هذا» — recorded, not dismissed.
   *
   * It asks first and says exactly what it will write, because the one
   * thing this button must never be mistaken for is an action on the
   * order: the parcel is still out there either way.
   */
  const acknowledge = async (o: Row) => {
    if (!o.alert) return;
    const ok = await confirm({
      title: `${ALERT_AR[o.alert.kind]} — ${o.merchantRef ?? o.orderNumber}`,
      body: ALERT_CONFIRM_AR[o.alert.kind],
      confirmLabel: 'أدركتُ',
    });
    if (!ok) return;
    setAcking(o.id);
    try {
      await apiJson('/api/ops/tracking/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: o.id, kind: o.alert.kind }),
      });
      await list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تسجيل الإقرار');
    } finally {
      setAcking(null);
    }
  };

  /**
   * MOST OF WHAT A FOLLOW-UP AGENT LEARNS IS NOT AN OUTCOME.
   *
   * «رنّيت ثلاث مرّات ما ردّ», «المندوب قال بكرة الصبح», «الزبون طلب
   * يأجّلها ليوم الخميس». None of that is a delivery, a refusal or a
   * transfer, and the row offered nothing for it — so it was kept in a
   * notebook, or in the agent's head, and the next person to open the order
   * started from nothing.
   *
   * It writes through the order's own notes door, which already exists and
   * is already the immutable thread every screen reads. No second place for
   * notes to live, and nothing here settles anything.
   */
  const addNote = async (row: Row) => {
    const answer = await ask({
      title: `ملاحظة على ${row.orderNumber}`,
      body: 'تُضاف باسمك إلى ملاحظات الطلب ويقرؤها التأكيد والمرتجعات. لا تُغيّر حالة الطلب ولا تُسجّل تسليماً.',
      confirmLabel: 'أضِفها',
      input: { label: 'ما الذي حدث؟', placeholder: 'مثال: المندوب قال يسلّمها غداً صباحاً', multiline: true },
    });
    const body = (answer ?? '').trim();
    if (!body) return;

    setNoting(row.id);
    try {
      await apiJson(`/api/orders/${row.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, kind: 'follow_up' }),
      });
      setDone(`أُضيفت الملاحظة إلى ${row.orderNumber}`);
      setError(null);
      await list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر حفظ الملاحظة');
    } finally {
      setNoting(null);
    }
  };

  /**
   * «استلم» و«رفض» — نداءٌ واحد، والسيرفر يقرأ بنودَ الطلب بنفسه.
   *
   * Sending `outcome` rather than a line list keeps the screen from having
   * to know the lines to say something the order already knows, and keeps
   * the fee rule in the one place that has it.
   */
  const settle = async (o: Row, outcome: 'ALL' | 'NONE', againstCourier?: string) => {
    /*
     * «الشركة لسا ما قالت» (item أ). A company linked by API has a word of its own, and the CODE decides — never the driver's note.
     * `courierSaid` is on the row only when the company's newest word differs from our state, so «راجع» / «تم التوصيل» is there exactly
     * when the company said it. Otherwise the window opens and nothing is written; the press comes back here with the reason.
     */
    const wanted = outcome === 'NONE' ? 'RETURNED' : 'DELIVERED';
    if (againstCourier === undefined && o.barcodeExpected && o.courierSaid?.status !== wanted) {
      setAgainstFor({ row: o, outcome });
      return;
    }
    if (outcome === 'NONE' && againstCourier === undefined) {
      const ok = await confirm({
        title: `${o.merchantRef ?? o.orderNumber} — لم يستلم شيئاً؟`,
        body: 'يصير الطلبُ مرتجعاً. البضاعةُ لا تعود إلى المخزون الآن — تعود عند استلامها فعلياً في المرتجعات.',
        confirmLabel: 'نعم، رفضه',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setSettling(o.id);
    setError(null);
    try {
      const res = await apiJson<{ message: string }>('/api/ops/tracking/deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: o.id, outcome, ...(againstCourier !== undefined ? { note: againstCourier, againstCourier: true } : {}) }),
      });
      setDone(res.message);
      await list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التسجيل');
    } finally {
      setSettling(null);
    }
  };

  /*
   * ── PAGES, AND WHAT WAS CHOSEN ──
   *
   * A page turn keeps the choices; a new CHOICE (the chip, a dropdown, a word) starts at page one, because page
   * seven of a different question is not where the reader was; coming back to the screen reloads the page the
   * agent is ON. The choices that are «nothing» — an empty state, `all` — are not sent: the door's default is the
   * screen's job description.
   */
  const list = usePagedList<Row, Extra>({
    url: '/api/ops/tracking',
    params: { q: term.trim() || undefined, status, task, courier, region, age, said, products: productFilter.param, auto: autoOnly ? '1' : undefined },
    read,
  });
  const { extra, rows, pagination } = list;
  /** Until the first answer says what this person holds, nothing of the other level is offered. */
  const access = extra?.access ?? NO_SIGHT;
  /** The buttons that have a box of their own: delivered / refused, transfer, close as a loss (PR-8). */
  const acts = extra?.acts ?? ALL_ACTS;
  /** The parcel in the «فيه فرق» dialog, as the page holds it now — a page read again while it is open shows its newest figures. */
  const deciding = decidingId ? rows.find((r) => r.id === decidingId) ?? null : null;
  // A parcel that left the page, or no longer carries a difference, takes its dialog with it — and does not bring it back if it returns.
  if (decidingId && !deciding?.difference) setDecidingId(null);

  /**
   * THE WORK WAITING, FROM ONE DEFINITION OF EACH CONDITION.
   *
   * Every predicate here used to be written inline, and `canCollect` was
   * written a second time for the checkbox. They live in
   * `parcel-tracking/priority.ts` now, which is also what ranks and sorts the rows —
   * so a chip and the order of the list can never disagree about what
   * «متأخرة» means.
   *
   * The two alert conditions are new chips. They were the most important
   * thing on the row and the only way to find them was to scroll: measured,
   * 9 rows of 171 carry one and all 9 were unacknowledged.
   *
   * A chip with nothing in it is not drawn. Seven greyed-out targets above
   * the list is most of a phone screen spent saying "nothing here", and
   * «الكل» already carries the total.
   */
  /**
   * WHO WE ARE RINGING AND ABOUT WHAT — described once.
   *
   * The same buttons are drawn in two places: a column on the desk and a
   * full-width row on the card. Two copies of this object is two message
   * templates that fill differently depending on which screen width somebody
   * happened to open.
   */
  const contactFor = (o: Row) => ({
    phone: o.customer.phone,
    countryCode: extra?.dialCode ?? null,
    // The strip was here and recorded nothing: a call placed from this
    // screen left no line in the contact log, so the next agent read «no
    // attempts» on an order somebody had already rung twice.
    orderId: o.id,
    context: {
      orderNumber: o.merchantRef ?? o.orderNumber,
      customerName: o.customer.fullName,
      amount: o.totalAmount,
      currency: o.currency,
      courier: o.deliveryProvider?.name ?? null,
      barcode: o.trackingNumber,
      region: o.region?.name ?? o.customer.city,
    },
  });

  /*
   * The chips are the SERVER'S counts, over everything the search and the state match; a chip nobody is in is not
   * drawn (seven greyed-out targets is most of a phone screen saying "nothing here").
   */
  const facts = extra?.facts;
  const tasks: { key: ChipKey; count: number }[] = facts
    ? [
        ...TASKS.map((key) => ({ key, count: facts.tasks[key] })),
        // «فيه فرق»: the parcels whose matching came back with a difference — the server's number, and exactly the rows it brings.
        // An older server, or a person without the money sight, sends none: it is a zero, and a chip nobody is in is not drawn.
        { key: DIFFERENCE_CHIP, count: facts.difference ?? 0 },
        // «غير متأخرة» is the only chip that is not a fault: what is on the road and inside its time.
        { key: NOT_LATE, count: facts.notLate },
      ].filter((t) => t.count > 0)
    : [];
  const chipFacts = (key: ChipKey) => (key === NOT_LATE ? NOT_LATE_FACTS : key === DIFFERENCE_CHIP ? DIFFERENCE_FACTS : URGENCY[key]);

  // A filter on a condition that no longer holds for any parcel is a dead end: its chip is gone, so the list reads as
  // empty with nothing highlighted to press back out of. Acknowledging the last alert does exactly that — so the
  // question is asked without the chip, and the chip is put back at «الكل».
  const openTask: TaskFilter = task !== 'all' && facts && !tasks.some((t) => t.key === task) ? 'all' : task;
  if (openTask !== task) setTask(openTask);

  // The rows are the page: already filtered by the chip, and worst first, by the server — see `byUrgency` for why
  // the oldest-shipped-first order is kept as the tiebreak.
  const visible = rows;
  // The boxes are for whoever may act on the money (the collect door's own key); the rows themselves are the door's.
  const phone = useIsPhone();
  const collectable = access.collect ? visible.filter(canCollect) : [];
  /** «اختر الكل»: every collectable parcel on THIS page — the strip offers it before a tick, the bar after. */
  const pickAll = () => setSelected(Object.fromEntries(collectable.map((o) => [o.id, true])));
  /** Every owed parcel the question matches — counted by the server over the whole list, not over this page. */
  const collectOwed = facts?.tasks.COLLECT ?? 0;

  /*
   * ── «استلم المحدد»: THE ROWS WHOSE NEWEST WORD, AS THE SERVER JUDGED IT, IS «تم التوصيل» ──
   *
   * A box on exactly those rows — and only for whoever holds `ops.deliver`, the single «استلم»'s own box. It is manners: the
   * door judges every parcel again at the moment of the press, and says which it took and which it left, and why.
   */
  const deliverable = acts.deliver ? visible.filter(canBulkDeliver) : [];
  const toDeliver = deliverable.filter((o) => selected[o.id]);
  /** «حدّد كل اللي الشركة بتقول عنهم «تم التوصيل» بهالصفحة»: this page's, and no more than one press may carry. */
  const pickDelivered = () => setSelected(Object.fromEntries(deliverable.slice(0, BULK_DELIVER_MOST).map((o) => [o.id, true])));
  /** The two bars never stand together: a tick on one kind of row puts the other kind's ticks away. */
  const tickRow = (o: Row, next: boolean) =>
    setSelected((sel) => {
      const kind = canBulkDeliver(o);
      const kept = Object.fromEntries(visible.filter((r) => sel[r.id] && canBulkDeliver(r) === kind).map((r) => [r.id, true]));
      return { ...kept, [o.id]: next };
    });
  const deliverChosen = async () => {
    const picked = toDeliver.slice(0, BULK_DELIVER_MOST);
    if (picked.length === 0) return;
    const ok = await confirm({
      title: `استلم ${picked.length} طرد دفعة وحدة؟`,
      body: BULK_DELIVER_CONFIRM_AR,
      confirmLabel: 'نعم، سجّلها',
    });
    if (!ok) return;
    setBulking(true);
    setError(null);
    setBulkReport(null);
    try {
      const res = await apiJson<BulkReport>('/api/ops/tracking/deliver-many', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: picked.map((o) => o.id) }),
      });
      const nameOf = new Map(picked.map((o) => [o.id, o.merchantRef ?? o.orderNumber]));
      setBulkReport({
        delivered: res.delivered,
        refused: res.refused,
        lines: res.results.map((r) => ({ id: r.orderId, label: nameOf.get(r.orderId) ?? r.orderNumber ?? '', ok: r.ok, reason: r.reason })),
      });
      setSelected({});
      await list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التسجيل');
    } finally {
      setBulking(false);
    }
  };

  /** What narrows the list beyond the state it opens on: the word, the dropdowns, the chip. */
  const narrowing =
    [courier, region, age, said].filter((v) => v !== 'all').length + (term.trim() ? 1 : 0) + (task !== 'all' ? 1 : 0) + (productFilter.ids.length > 0 ? 1 : 0);
  const activeCount = narrowing + (status !== '' ? 1 : 0);
  /** A new question starts a new selection: the boxes ticked were on a page that is not on screen any more. */
  const choose = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSelected({});
  };
  const reset = () => {
    setTerm('');
    setStatus('');
    setCourier('all');
    setRegion('all');
    setAge('all');
    setSaid('all');
    setTask('all');
    productFilter.setIds([]);
    setSelected({});
  };
  const filters: ToolbarFilter[] = [
    {
      key: 'status',
      label: 'الحالة',
      value: status,
      onChange: choose(setStatus),
      // THE DEFAULT SAYS WHAT IT ACTUALLY FETCHES. It used to say «قيد الشحن» and ask the door for in-flight only, so
      // «بانتظار التحصيل» — the chip below, and the «استلمت منه» button behind it — never had a single row to draw.
      options: [
        { value: '', label: access.money ? 'قيد الشحن وبانتظار التحصيل' : 'قيد الشحن' },
        // Only the states the door would answer: a delivered or returned parcel is another level's rows.
        ...statesOffered(Object.keys(STATUS_LABEL), access).map((k) => ({ value: k, label: STATUS_LABEL[k] })),
        { value: EVERY_STATUS, label: 'الكل' },
      ],
    },
    ...(facts
      ? [
          {
            key: 'courier',
            label: 'جهة الشحن',
            value: courier,
            onChange: choose(setCourier),
            options: withChosen(courier, [
              { value: 'all', label: 'كل الجهات' },
              ...facts.couriers.map((c) => ({ value: c.id, label: `${c.name} (${c.count})` })),
            ]),
          },
          {
            key: 'region',
            label: 'المحافظة',
            value: region,
            onChange: choose(setRegion),
            options: withChosen(region, [
              { value: 'all', label: 'كل المحافظات' },
              ...facts.regions.map((r) => ({ value: r.id, label: `${r.name} (${r.count})` })),
            ]),
          },
          {
            key: 'age',
            label: 'مدّة الشحن',
            value: age,
            onChange: choose(setAge),
            options: [
              { value: 'all', label: 'أيّ مدّة' },
              ...AGES.map((a) => ({ value: a, label: `${AGE_AR[a]} (${facts.ages[a]})` })),
            ],
          },
          {
            // What the company already says about the parcel — its own five words, each with how many parcels hold it.
            key: 'said',
            label: SAID_PREFIX,
            value: said,
            onChange: choose(setSaid),
            options: withChosen(said, [
              { value: 'all', label: 'أيّ كلمة' },
              ...SAID_STATUSES.map((k) => ({ value: k, label: `${SAID_OPTION_AR[k]} (${facts.said[k]})` })),
            ]),
          },
        ]
      : []),
  ];
  const chosen = collectable.filter((o) => selected[o.id]);
  /*
   * THE SERVER'S FIGURE, which was in the row all along and unread.
   *
   * This used to be `totalAmount − deliveryFee`, summed here. That is not
   * the settlement expectation and the two disagree TODAY, not someday:
   * `canCollect` includes PARTIALLY_DELIVERED, and `expectedAmountFor`
   * answers 0 for a returned parcel and, for a partial one, rebuilds the
   * figure from the DELIVERED LINES — net of the courier's fee and of any
   * return fee the returns desk charged him. (This comment used to say it
   * reads `collectedAmount`; it reads that column only once a statement
   * has written it, and the door deliberately leaves it NULL.) For 23
   * collected on a 40 order with a fee of 3 the server says 20 and this
   * bar printed 37 — then `CollectDialog`, which sums
   * `expectedCollection`, said 20 seconds later on the same selection.
   *
   * `?? 0` is the row the rule cannot answer: the route sends `null` for an
   * order with no lines rather than 500-ing the whole screen, and such a
   * row is never collectable anyway — `canCollect` wants DELIVERED.
   *
   * `CollectDialog` already carries the scar of exactly this bug in its own
   * comment; the fix landed on the dialog and missed the screen that opens
   * it. The route sends `expectedCollection` at
   * `api/ops/tracking/route.ts`, and the `Row` type did not even declare
   * it, which is why nobody noticed.
   *
   * The `.toFixed(3)` went with it: three places is a global rule on a
   * screen whose rows each know their own currency, and the server rounds
   * by the minor unit before sending.
   */
  const netOfChosen = chosen.reduce((sum, o) => sum + Number(o.expectedCollection ?? 0), 0);
  /*
   * ONE COURIER PER «استلمت منه» — the same rule as the manual-matching screen (`readChoice`) and the door
   * (`MIXED_COURIER`). «اختر الكل» ticks every courier's parcels, so without this the press went to the server and
   * came back 409 inside the dialog. A parcel with no courier named is its own group, as at the door.
   */
  const mixedCouriers = new Set(chosen.map((o) => o.deliveryProvider?.id ?? 'none')).size > 1;
  /** On a phone a chip never shrinks into its neighbour; the strip slides instead. */
  const chipFit = phone ? ' shrink-0 whitespace-nowrap' : '';
  /**
   * The three quieter presses at the foot of a card (a part delivery, a transfer, a note) were bare words of three
   * colours, one of them 28px wide. On a phone they share the row as three equal bordered targets, like the two
   * answers above them; on a desk they stay the links they were. (R11d, 18/11: the kit's two looks for exactly that —
   * `secondary`, the bordered target, on a phone; `quiet`, the row action, on a desk.)
   */
  const quiet = phone ? 'secondary' : 'quiet';
  const quietFit = phone ? 'flex-1' : undefined;

  return (
    <PageShell
      title={routeLabel('/ops/tracking')}
      width="wide"
      // The frame's row of questions (R11d): the search, the scan and the dropdowns that narrow the list. It was the first
      // block of the content; it is the same place on the screen, now the one every screen keeps its filters in.
      // Drawn from the first moment, with or without the numbers: the box is how a parcel is found.
      filters={
        <ListToolbar
          search={term}
          onSearch={choose(setTerm)}
          placeholder="رقم الطلب، المرجع، الباركود، اسم العميل أو الهاتف"
          searchLabel="بحث"
          // The camera fills the same box a person types into, and the same request goes out: a scan is a search, so it
          // sees exactly the parcels this account may see. One scan finds one parcel, so the sheet closes after a hit.
          // The box has a label above it, so the button sits on the input's line (`self-end`), not between the two.
          searchExtra={
            <ScanButton
              title="امسح بوليصة الشحنة — QR أو باركود"
              onScan={(code) => choose(setTerm)(code)}
              className="self-end shrink-0 h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border)] text-sm text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)] inline-flex items-center gap-1.5"
            />
          }
          filters={filters}
          activeCount={activeCount}
          onReset={reset}
          more={
            <ProductsFilter
              products={productFilter.products}
              value={productFilter.ids}
              onOpen={productFilter.want}
              onChange={(ids) => {
                productFilter.setIds(ids);
                setSelected({});
              }}
            />
          }
        />
      }
    >

      {extra && extra.lateCount > 0 && (
        <p className="flex w-fit items-center gap-1 text-note text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg px-3 h-10">
          <RiTimerLine className="w-4 h-4" /> {extra.lateCount} شحنة متأخرة
        </p>
      )}

      {(extra?.autoLine || autoOnly) && (
        <div className="flex flex-wrap items-center gap-2 text-note rounded-lg border border-[var(--sys-border)] px-3 py-2" aria-label="التسليم التلقائي">
          {extra?.autoLine && (
            <span>
              اليوم تسلّم تلقائي: <b>{extra.autoLine.deliveredToday}</b> · بدّه شخص: <b>{extra.autoLine.held}</b>
              {extra.autoLine.wouldDeliver > 0 && <> · تجربة: كان رح يتسلّم <b>{extra.autoLine.wouldDeliver}</b></>}
            </span>
          )}
          {!!extra?.autoLine?.reasons.length && (
            <span className="text-[var(--sys-muted-foreground)]">
              ({extra.autoLine.reasons.map((r) => `${r.reason}: ${r.count}`).join(' · ')})
            </span>
          )}
          <div className="ms-auto">
            <Checkbox checked={autoOnly} onChange={(v) => setAutoOnly(v)} label="بس اللي تسلّموا تلقائي" />
          </div>
        </div>
      )}

      {(error || list.error) && <p className="text-sm text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg p-3">{error ?? list.error}</p>}
      {extra?.capped && (
        <p className="text-sm text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/30 rounded-lg p-3">
          القائمة أكبر مما تقرؤه الشاشة في طلبٍ واحد — هذه أقدم 20000 شحنة. ضيّق البحث أو اختر حالةً أو جهةً أو محافظةً.
        </p>
      )}
      {done && <p className="text-sm text-[var(--sys-success)] bg-[var(--sys-success-soft)] border border-[var(--sys-success)]/30 rounded-lg p-3">{done}</p>}
      {bulkReport && (
        <BulkDeliverReport lines={bulkReport.lines} delivered={bulkReport.delivered} refused={bulkReport.refused} onClose={() => setBulkReport(null)} />
      )}

      {facts && facts.total > 0 && (
        // A phone: eight 44px chips wrapped into three rows pushed the first parcel below the fold. One strip that
        // slides sideways (the way every other strip of tabs does) keeps the list in sight; the chips keep their
        // counts, their order and their words. A desk wraps, as it always has.
        // The strip is `Card plain`: it slides sideways on a phone, and a theme's corner glyph would slide with the chips.
        // The chips stay hand-drawn buttons: a filter chip with its count and its tone is not one of the kit's four looks.
        <Card plain padding="sm" className={`flex ${phone ? 'overflow-x-auto' : 'flex-wrap'} items-center gap-2`}>
          <button
            onClick={() => { setTask('all'); setSelected({}); }}
            className={`min-h-11 md:min-h-0 inline-flex items-center text-note px-2.5 py-1 rounded-full border${chipFit} ${
              openTask === 'all' ? 'bg-[var(--sys-heading)] text-[var(--sys-primary-foreground)] border-[var(--sys-heading)]' : 'border-[var(--sys-border)] text-[var(--sys-muted-foreground)]'
            }`}
          >
            الكل {facts?.total}
          </button>
          {tasks.map((t) => (
            <button
              key={t.key}
              onClick={() => { setTask(t.key); setSelected({}); }}
              title={chipFacts(t.key).why}
              className={`min-h-11 md:min-h-0 inline-flex items-center text-note px-2.5 py-1 rounded-full border${chipFit} ${
                openTask === t.key
                  ? 'bg-[var(--sys-heading)] text-[var(--sys-primary-foreground)] border-[var(--sys-heading)]'
                  : TASK_TONE[chipFacts(t.key).tone]
              }`}
            >
              {chipFacts(t.key).label} {t.count}
            </button>
          ))}
        </Card>
      )}

      {/* Manual settlement: a مندوب — and any company that sends no file —
          has no statement to import, so collection is done by naming the
          orders here. Only delivered, unsettled ones can be chosen.

          THE NUMBER IS THE SERVER'S, NOT THIS PAGE'S. The bar counted the
          owed parcels on the page it held, and the list is worst-first with
          money waiting LAST — so on a board of late parcels the first page
          held none, and a bar saying «nothing to collect» hid fourteen
          delivered parcels. «اعرضها» asks the server for exactly them. */}
      {/* The open handovers (F9): «{المندوب} — باقي X — سجّل دفعة». Draws itself only for «رفع تقارير الشحن». */}
      <OpenHandovers />
      {access.collect && collectOwed > 0 && (
        <Card padding="sm" className="flex flex-wrap items-center gap-3">
          {/* On a desk this strip is what it always was: the count, the way out and the button, in a row above the
              list. On a phone it keeps only what is asked BEFORE anything is ticked; the rest is in the bar below. */}
          <span className="text-note text-[var(--sys-muted-foreground)]">
            {!phone && chosen.length > 0
              ? `مختار ${chosen.length} طلب · صافي ${netOfChosen}`
              : `${collectOwed} مسلَّم بانتظار التحصيل${openTask !== 'COLLECT' && chosen.length === 0 ? ' —' : ''}`}
          </span>
          {openTask !== 'COLLECT' && chosen.length === 0 && (
            <Button type="button" variant="quiet" size="sm" onClick={() => { setTask('COLLECT'); setSelected({}); }}>
              اعرضها
            </Button>
          )}
          {collectable.length > 0 && (!phone || chosen.length === 0) && (
            <Button type="button" variant="quiet" size="sm" onClick={pickAll}>
              اختر الكل
            </Button>
          )}
          {/* The owner's one-time press for the old orders no statement will ever name (`ops.close_legacy`): the dialog measures first. */}
          {acts.closeLegacy && chosen.length === 0 && (
            <Button type="button" variant="quiet" size="sm" onClick={() => setClosingLegacy(true)}>
              أقفل القديمة بلا باركود…
            </Button>
          )}
          {!phone && chosen.length > 0 && (
            <>
              <Button type="button" variant="quiet" size="sm" onClick={() => setSelected({})}>
                إلغاء الاختيار
              </Button>
              {/* The owner's second press: the ticked orders, closed as collected with no money moved (`ops.close_legacy`). */}
              {acts.closeLegacy && (
                <Button type="button" variant="quiet" size="sm" onClick={() => setClosingPicked(true)}>
                  أقفل المحدّد بلا حركة مال…
                </Button>
              )}
              {mixedCouriers && (
                <span role="alert" className="text-note text-[var(--sys-destructive)]">اختر طرود شركة وحدة</span>
              )}
              {/* `primary` since R19a (19/11): the old green alias is out of the screens (see `Button`). */}
              <Button type="button" variant="primary" size="sm" onClick={() => setCollecting(true)} disabled={mixedCouriers} className="mr-auto">
                <RiHandCoinLine className="w-4 h-4" /> استلمت منه
              </Button>
            </>
          )}
        </Card>
      )}

      {/*
        «استلم المحدد»: the parcels the company itself calls «تم التوصيل», recorded with one press. The strip offers the
        choice before a tick; after it, a desk keeps the press here and a phone gets it in the bar below. The ticks, the
        choosing of them and the press are the same ones «استلمت منه» uses.
      */}
      {deliverable.length > 0 && (
        <Card padding="sm" className="flex flex-wrap items-center gap-3">
          <span className="text-note text-[var(--sys-muted-foreground)]">
            {!phone && toDeliver.length > 0
              ? `مختار ${toDeliver.length} طرد`
              : `الشركة بتقول «تم التوصيل» على ${deliverable.length} طرد بهالصفحة`}
          </span>
          {/* Stays a hand-drawn link: a sentence this long is two lines on a phone, and the kit's button has a fixed height. */}
          {(!phone || toDeliver.length === 0) && toDeliver.length < deliverable.length && (
            <button onClick={pickDelivered} className="min-h-11 md:min-h-0 text-note text-[var(--sys-primary)] hover:underline">
              حدّد كل اللي الشركة بتقول عنهم «تم التوصيل» بهالصفحة
            </button>
          )}
          {!phone && toDeliver.length > 0 && (
            <>
              <Button type="button" variant="quiet" size="sm" onClick={() => setSelected({})}>
                إلغاء الاختيار
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={() => { void deliverChosen(); }} disabled={bulking} className="mr-auto">
                {bulking ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiCheckLine className="w-4 h-4" aria-hidden />}
                {`استلم المحدد (${toDeliver.length})`}
              </Button>
            </>
          )}
        </Card>
      )}

      {/*
        «استلمت منه» WHERE THE THUMB IS.
        The rows are ticked far down a list of cards, and the button that
        records them used to sit in the strip above it, off the screen by then.
        On a phone the bar owns the bottom of the screen while something is
        ticked. On a desk there is no bar: the strip above is where it always was.
        The same bar carries «استلم المحدد» when it is parcels the company calls delivered that are ticked (the two kinds are
        never ticked together), so there is one bar and one place for the thumb.
      */}
      <BulkBar show={phone && ((access.collect && chosen.length > 0) || toDeliver.length > 0)}>
        {toDeliver.length > 0 ? (
          <>
            <span className="me-auto text-note font-semibold text-[var(--sys-primary)]">{`مختار ${toDeliver.length} طرد`}</span>
            {/* Stays a hand-drawn link, as in the strip above: two lines on a phone, and the kit's button has a fixed height. */}
            {deliverable.length > toDeliver.length && (
              <button onClick={pickDelivered} className="min-h-11 md:min-h-0 text-note text-[var(--sys-primary)] hover:underline">
                حدّد كل اللي الشركة بتقول عنهم «تم التوصيل» بهالصفحة
              </button>
            )}
            <Button type="button" variant="quiet" size="sm" onClick={() => setSelected({})}>
              إلغاء الاختيار
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={() => { void deliverChosen(); }} disabled={bulking}>
              {bulking ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiCheckLine className="w-4 h-4" aria-hidden />}
              {`استلم المحدد (${toDeliver.length})`}
            </Button>
          </>
        ) : (
          <>
            <span className="me-auto text-note font-semibold text-[var(--sys-primary)]">
              {`مختار ${chosen.length} طلب · صافي ${netOfChosen}`}
            </span>
            {collectable.length > chosen.length && (
              <Button type="button" variant="quiet" size="sm" onClick={pickAll}>
                اختر الكل
              </Button>
            )}
            <Button type="button" variant="quiet" size="sm" onClick={() => setSelected({})}>
              إلغاء الاختيار
            </Button>
            {acts.closeLegacy && (
              <Button type="button" variant="quiet" size="sm" onClick={() => setClosingPicked(true)}>
                أقفل المحدّد بلا حركة مال…
              </Button>
            )}
            {mixedCouriers && (
              <span role="alert" className="w-full text-note text-[var(--sys-destructive)]">اختر طرود شركة وحدة</span>
            )}
            <Button type="button" variant="primary" size="sm" onClick={() => setCollecting(true)} disabled={mixedCouriers}>
              <RiHandCoinLine className="w-4 h-4" /> استلمت منه
            </Button>
          </>
        )}
      </BulkBar>

      {!extra ? (
        <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
          <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
        </div>
      ) : (
        <Rows
          rows={visible}
          keyOf={(o) => o.id}
          empty={
            <EmptyState
              title="لا شحناتٍ في هذا المرشِّح"
              why={
                openTask === 'all'
                  ? 'لا شحنة تطابق البحث أو الحالة المختارة أعلاه. وسّع البحث أو اختر «الكل» في الحالة.'
                  : `لا شحنة ${chipFacts(openTask).label} الآن. اضغط «الكل» لترى كل ما هو قيد الشحن.`
              }
            />
          }
          /*
            THE RED MEANS THE ALERT NOW, NOT LATENESS.
            Measured: 152 of 171 rows are late, so tinting late rows red
            tinted nine rows in ten — which is not a signal, it is the
            background colour. The 9 rows carrying a live alert were the same
            red as everything else. Lateness is still said, loudly, in its own
            column: destructive colour, the day count, and «متأخرة N يوماً».
          */
          /*
            AND THE TWO ALERTS ARE TWO COLOURS, NOT ONE.
            «أحمر للملغى، برتقاليّ لمن فيه تعديل». They are two different
            sentences to the person scanning forty rows: cancelled means
            STOP CHASING THIS, changed means the address you just read is
            no longer the one that is true. `alert` returned a boolean, so
            both were the same red — and one colour for two meanings is a
            colour a reader learns to ignore.

            The tones come from `ALERT_TONE`'s own keys, not from a second
            list written here: the row and the chip inside it must never
            disagree about which of the two this is.
          */
          alert={(o) => rowToneFor(o.alert)}
          /*
            AND THE ALERT IS THE FIRST THING ON THE CARD, WITH ITS BUTTON.
            On a phone it used to be a small chip beside the reference and the
            button was a text link at the bottom of the card among five
            others. All 9 live alerts in the database are unacknowledged,
            which is what a button nobody can find looks like.
          */
          notice={(o) =>
            o.alert && (
              <div
                className={`rounded-lg border p-2.5 ${
                  o.alert.acknowledged ? ALERT_TONE[o.alert.kind].seen : ALERT_TONE[o.alert.kind].live
                }`}
              >
                <p className="text-sm font-bold leading-relaxed">
                  {ALERT_AR[o.alert.kind]}
                  {o.alert.acknowledged && ' · رآه'}
                </p>
                {!o.alert.acknowledged && (
                  <>
                    {/* What to DO, not what the button writes — the dialog
                        says that when it is pressed. A phone has room for one
                        sentence and it should be the actionable one. */}
                    <p className="mt-0.5 text-note leading-relaxed">{URGENCY[o.alert.kind].why}</p>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => { void acknowledge(o); }}
                      disabled={acking === o.id}
                      className="mt-2 w-full font-bold"
                    >
                      {acking === o.id ? (
                        <RiLoader4Line className="h-4 w-4 animate-spin" />
                      ) : (
                        <RiEyeLine className="h-4 w-4" aria-hidden />
                      )}
                      أدركتُ الإجراء
                    </Button>
                  </>
                )}
              </div>
            )
          }
          selection={
            // The column of boxes exists for whoever may collect (as it always did) and, besides, while a parcel on this page
            // has a box of the other kind: the company's «تم التوصيل» for whoever holds the single «استلم»'s key.
            access.collect || deliverable.length > 0
              ? {
                  canSelect: (o) => (access.collect && canCollect(o)) || (acts.deliver && canBulkDeliver(o)),
                  isSelected: (o) => !!selected[o.id],
                  onToggle: tickRow,
                }
              : undefined
          }
          columns={[
            {
              key: 'ref',
              label: 'المرجع',
              primary: true,
              render: (o) => (
                <>
                  <OrderRef id={o.id} number={o.merchantRef ?? o.orderNumber} className="font-medium text-[var(--sys-heading)]" />
                  {/*
                    WHY THIS ROW IS IN FRONT OF YOU, BESIDE ITS NAME.
                    The list is sorted by this, so the chip is also what
                    explains the order: a run of «أُلغي والطرد يسير», then
                    «تعذّر التوصيل», then «متأخرة». Without it the new order
                    would look arbitrary.
                  */}
                  {trackingUrgency(o) !== 'NONE' && (
                    <HealthChip
                      className="mt-1 flex"
                      health={{
                        tone: URGENCY[trackingUrgency(o)].tone,
                        label: URGENCY[trackingUrgency(o)].label,
                        why: URGENCY[trackingUrgency(o)].why,
                      }}
                    />
                  )}
                  {/*
                    WHAT THE COMPANY ALREADY SAYS, right under the reason the row is here: «الشركة بتقول: تم التوصيل» for a
                    parcel our own state still shows on the road. Only drawn when the word disagrees with the state; it
                    changes no rank, no chip and no state.
                  */}
                  {o.courierSaid && <CourierSaidChip said={o.courierSaid} />}
                  {/*
                    «الشركة صارت تقول عكس حالتنا» (item ب): an order we closed, and the company's newest word is the other way round. Red, and
                    it names the fix that already exists on this row — the state does not move by itself.
                  */}
                  {(() => {
                    const against = wordAgainst(o.shippingStatus, o.courierSaid?.status);
                    return against ? (
                      <span className="inline-flex w-fit items-center rounded-sm border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] px-1.5 text-note text-[var(--sys-destructive)]">
                        {AGAINST_AR[against].line} — {AGAINST_AR[against].fix}
                      </span>
                    ) : null;
                  })()}
                  {/* «تلقائي»: delivered by the sweep. Red when the company has since said something else — «تراجع عن التسليم» is below. */}
                  {o.autoDelivered && (
                    <span
                      className={`inline-flex w-fit items-center rounded-sm px-1.5 text-note border ${
                        o.courierSaid
                          ? 'text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border-[var(--sys-destructive-border)]'
                          : 'text-[var(--sys-muted-foreground)] border-[var(--sys-border)]'
                      }`}
                    >
                      {o.courierSaid ? 'تلقائي — الشركة غيّرت كلمتها' : 'تلقائي'}
                    </span>
                  )}
                  {/*
                    «فيه فرق»: the matching came back with a difference. The mark is a button beside the other chips — on
                    the desk and on the card alike (this column titles the card) — that opens the two figures and the
                    answer. The server sends it only to a person who holds the money sight, so a row without it draws nothing.
                  */}
                  {o.difference && (
                    <DifferenceMark difference={o.difference} currency={o.currency} mayDecide={acts.decide} onOpen={() => setDecidingId(o.id)} />
                  )}
                  {/*
                    On the desk the alert is a cell read at a glance beside
                    everything else. On a phone it is the card's notice, at the
                    top and full width with its own button — so this one is the
                    desk's copy and says so, rather than being drawn twice.
                  */}
                  {o.alert && (
                    <span
                      className={`mt-1 hidden w-fit rounded-md border px-2 py-0.5 text-note font-semibold md:block ${
                        o.alert.acknowledged
                          ? ALERT_TONE[o.alert.kind].seen
                          : ALERT_TONE[o.alert.kind].live
                      }`}
                    >
                      {ALERT_AR[o.alert.kind]}
                      {o.alert.acknowledged && ' · رآه'}
                    </span>
                  )}
                </>
              ),
            },
            { key: 'customer', label: 'العميل', primary: true, render: (o) => o.customer.fullName },
            {
              // THE PHONE IS WRITTEN ON THE ROW (the owner, 10/11: «لازم تظهر رقم التلفون»), with the small button that
              // copies it. On the desk a column; on the card the first line under the heading, where the thumb is.
              key: 'phone',
              label: 'الهاتف',
              render: (o) => <ParcelPhone phone={o.customer.phone} onRefused={copyRefused} />,
            },
            {
              key: 'barcode',
              label: 'الباركود',
              // It was left off the card because it read «—» on most cards (null on 15% overall). The owner wants the
              // small copy button on the card as well (10/11), OFF when there is no barcode — so the line is drawn, and
              // «—» beside a dimmed button says what is missing. The «بلا باركود» chip is still how the missing ones are found.
              render: (o) => (
                // The barcode and, beside it, the small button that copies it — off when there is none.
                <span className="inline-flex items-center gap-1">
                  <span dir="ltr" className="text-[var(--sys-muted-foreground)]">
                    {o.trackingNumber ?? '—'}
                  </span>
                  <ParcelCopy row={o} onRefused={copyRefused} />
                </span>
              ),
            },
            {
              key: 'region',
              label: 'المحافظة',
              render: (o) => o.region?.name ?? o.customer.city,
            },
            {
              key: 'courier',
              label: 'جهة الشحن',
              render: (o) => (
                <>
                  {o.deliveryProvider ? (
                    <span className="inline-flex items-center gap-1 text-[var(--sys-foreground)]">
                      {o.deliveryProvider.kind === 'AGENT' ? (
                        <RiEBike2Line className="h-4 w-4 text-[var(--sys-primary)]" />
                      ) : (
                        <RiTruckLine className="h-4 w-4 text-[var(--sys-muted)]" />
                      )}
                      {o.deliveryProvider.name}
                    </span>
                  ) : (
                    <span className="text-[var(--sys-muted)]">—</span>
                  )}
                  {/* «طلع من مخزن كذا» (W4d): under the courier, only when the server named a warehouse. */}
                  {o.sourceWarehouseName && (
                    <span className="block text-note text-[var(--sys-muted-foreground)]">طلع من مخزن {o.sourceWarehouseName}</span>
                  )}
                </>
              ),
            },
            {
              key: 'status',
              label: 'حالة الشحن',
              render: (o) => (
                <>
                  {STATUS_LABEL[o.shippingStatus] ?? o.shippingStatus}
                  {o.deliveryFailureReason && (
                    <span className="block text-note text-[var(--sys-destructive)]">
                      {o.deliveryFailureReason}
                    </span>
                  )}
                </>
              ),
            },
            {
              key: 'days',
              label: 'أيام الشحن',
              render: (o) => (
                <span
                  className={`tabular-nums ${o.late ? 'font-semibold text-[var(--sys-destructive)]' : 'text-[var(--sys-foreground)]'}`}
                >
                  {o.daysInTransit ?? '—'}
                  {/*
                    THREE STATES, AND THEY USED TO BE TWO.

                    The condition here was `o.lateThresholdDays > 0`, so a
                    stored threshold of ZERO printed nothing at all — exactly
                    what an unpriced region printed. A courier told «never
                    call these late» and a courier nobody has priced looked
                    identical on the screen an operator uses to decide which
                    parcel to chase.

                      · no fee row (null) → «بلا أجرة»: the lane is not
                        priced, so there is no threshold to miss, and the
                        cause is a missing row in the fees table.
                      · a row saying 0    → «بلا حد»: priced, and the
                        decision was «this one is never late».
                      · a row saying 3    → «/ 3», as before.

                    Shown only once the clock is running. An order that has
                    not shipped has no days in transit, and «/ 3» beside a
                    «—» was a threshold against a clock nobody started.
                  */}
                  {o.daysInTransit !== null &&
                    (o.lateThresholdDays === null ? (
                      <span
                        className="text-xs text-[var(--sys-warning)]"
                        title="لا أجرة توصيل لهذه المحافظة عند هذه الشركة، فلا حدَّ تأخيرٍ لها — عرّفها من «الإعدادات ← شركات الشحن وأجورها»."
                      >
                        {' '}
                        / بلا أجرة
                      </span>
                    ) : o.lateThresholdDays === 0 ? (
                      <span
                        className="text-xs text-[var(--sys-muted)]"
                        title="حدّ التأخير لهذه المحافظة مكتوب صفراً: هذا الطلب لا يُعلَّم متأخّراً أبداً."
                      >
                        {' '}
                        / بلا حد
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--sys-muted)]"> / {o.lateThresholdDays}</span>
                    ))}
                  {o.late && o.daysInTransit !== null && (
                    <span className="block text-xs font-medium">{lateLabel(o.daysInTransit)}</span>
                  )}
                </span>
              ),
            },
            {
              key: 'attempts',
              label: 'المحاولات',
              // Measured: 0 on 97% of 171 rows and never above 1. A line that
              // reads «0» on every card is a line nobody reads twice.
              hideOnPhone: true,
              render: (o) => (
                <span className="text-note">
                  <span
                    className={`tabular-nums ${(o._count?.deliveryAttempts ?? 0) > 1 ? 'font-semibold text-[var(--sys-destructive)]' : 'text-[var(--sys-muted-foreground)]'}`}
                  >
                    {o._count?.deliveryAttempts ?? 0}
                  </span>
                  {(o._count?.notes ?? 0) > 0 && (
                    <span className="mr-2 text-[var(--sys-muted)]"> · {o._count?.notes} ملاحظة</span>
                  )}
                </span>
              ),
            },
            // The column is the courier's money — without the level that sees it there is nothing in it to read.
            ...(access.money
              ? [
                  {
                    key: 'collection',
                    label: 'حالة التحصيل',
                    // Measured: the same single value on 91% of rows. What actually
                    // varies is whether money is waiting, and that is now the
                    // «بانتظار التحصيل» chip, the row's own rank, and the collect
                    // bar above the list.
                    hideOnPhone: true,
                    render: (o: Row) => COLLECTION_LABEL[o.collectionStatus ?? ''] ?? o.collectionStatus,
                  },
                ]
              : []),
            {
              key: 'amount',
              label: 'المبلغ',
              render: (o) => (
                <span dir="ltr" className="tabular-nums">
                  <Money value={o.totalAmount} currency={o.currency} />
                </span>
              ),
            },
            {
              key: 'contact',
              label: 'تواصل',
              /*
                ON A DESK IT IS A COLUMN. ON A CARD IT IS A ROW OF ITS OWN.
                That is what the comment here always said, and it was not what
                happened: a card renders every visible column as a
                label/value line, so the one action this screen exists for was
                squeezed into the right half of a «تواصل» row. It is hidden
                here and rendered full width in `actions` below, from the one
                `contactFor` description of it — so the two cannot drift.
              */
              hideOnPhone: true,
              render: (o) => <ContactButtons compact {...contactFor(o)} />,
            },
          ]}
          actions={(o) => {
          /*
            THE ROW'S ACTIONS, REGROUPED — SHAPE ONLY (the same buttons, handlers and conditions as before).
            «استلم» and «رفض / ملغى» stay in the row, side by side on one line; «استلم جزءاً», «تحويل» and «ملاحظة» wait behind one «⋯».
            Desk and phone alike: on a phone the card gets one row of two answers and the «⋯», not five buttons that wrap.
          */
          const showDeliver = acts.deliver && hasDeliverBox(o.shippingStatus, o.courierSaid?.status);
          return (
            <>
              {/*
                THE BUTTONS THIS SCREEN EXISTS FOR, WHERE A THUMB IS.
                Full width and first on the card, hidden on the desk where the
                «تواصل» column already carries them. Chasing a parcel is a
                phone call; it should not be the hardest thing to press.
              */}
              <div className="w-full md:hidden">
                <ContactButtons {...contactFor(o)} />
              </div>
              {/*
                «مجرد ما تشوف، لازم زر» — and pressing it records who saw
                it, on the order, rather than hiding a colour. A warning
                anybody can switch off is a warning people learn to switch
                off; this one asks first and says what it will write.

                On a phone the card's notice carries this button at the TOP,
                full width, so this copy is the desk's.
              */}
              {/*
                The desk's copy is wrapped: the kit's button is `inline-flex` itself, and a `hidden` beside it on the same
                element would be decided by the order of the two rules in the sheet, not by this line.
              */}
              {o.alert && !o.alert.acknowledged && (
                <span className="hidden md:inline-flex">
                  <Button type="button" variant="quiet" size="sm" onClick={() => { void acknowledge(o); }} disabled={acking === o.id} className="font-semibold">
                    {acking === o.id ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiEyeLine className="w-4 h-4" />}
                    أدركتُ الإجراء
                  </Button>
                </span>
              )}
              {/*
                THE TWO ANSWERS THE DOOR ACTUALLY GIVES, AS TWO BUTTONS.

                This was one «تسجيل التسليم» that opened a dialog asking
                which lines were taken. Almost every parcel is all of it or
                none of it, and making somebody open a dialog and read a
                line list to say «استلم» is the reason it was reported as
                heavy. The partial case is real but rare, and it keeps the
                dialog — reached from the same place, one tap further.

                NEITHER SETTLES MONEY. What is written here is what
                HAPPENED at the door; the collected amount is written when
                the courier's statement is matched. Both buttons go to the
                one endpoint that has always known that.
              */}
              {/*
                ONE LINE: the two answers, then «⋯». `whitespace-nowrap` and `flex-nowrap` — «رفض / ملغى» may never break onto
                two lines again. The quiet three live in `RowMenu` below, each exactly as it was (same button, same handler,
                same condition): a part delivery only where the box is, a transfer only for `acts.transfer`, the note always.
              */}
              <div className="flex w-full flex-nowrap items-center gap-2 md:w-auto">
                {showDeliver && (
                  <>
                    {/*
                      AND THEY STOP LOOKING LIKE THE SAME LINK.
                      «استلم» and «رفض / ملغى» sat next to each other as two
                      bare text links about sixteen pixels tall, eight pixels
                      apart. A mis-tap there marks a parcel returned. Each is a
                      bordered target now, 44px on a phone, sharing the row
                      evenly so neither is the small one.
                    */}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => { void settle(o, 'ALL'); }}
                      disabled={settling === o.id}
                      className="flex-1 whitespace-nowrap font-bold md:flex-none"
                      title="استلم الطلب كاملاً — يُسجَّل ما حدث، والمبلغ يُكتب عند مطابقة كشف الشركة"
                    >
                      {settling === o.id ? (
                        <RiLoader4Line className="w-4 h-4 animate-spin" />
                      ) : (
                        <RiCheckLine className="w-4 h-4" aria-hidden />
                      )}
                      استلم
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => { void settle(o, 'NONE'); }}
                      disabled={settling === o.id}
                      className="flex-1 whitespace-nowrap font-bold md:flex-none"
                      title="رفضه أو أُلغي — لم يستلم شيئاً، ويصير مرتجعاً"
                    >
                      <RiCloseLine className="w-4 h-4" aria-hidden />
                      رفض / ملغى
                    </Button>
                  </>
                )}
                <RowMenu>
                  {showDeliver && (
                  <Button
                    type="button"
                    variant={quiet}
                    size="sm"
                    onClick={() => setDeliverFor(o)}
                    className={quietFit}
                    title="استلم بعض البنود فقط — أشّر ما أخذه بالضبط"
                  >
                    استلم جزءاً
                  </Button>
                  )}
              {acts.transfer && (
              <Button
                type="button"
                variant={quiet}
                size="sm"
                onClick={() => setTransferFor(o)}
                className={quietFit}
                title={
                  o.deliveryProvider?.kind === 'AGENT'
                    ? 'استلام من المندوب وتحويلها لجهة أخرى'
                    : 'تحويل الشحنة لجهة أخرى — قبل التسليم نفس الطلب، وبعده طلب بديل'
                }
              >
                تحويل
              </Button>
              )}
              {/* The third one, and the only one that settles nothing. */}
              <Button
                type="button"
                variant={quiet}
                size="sm"
                onClick={() => { void addNote(o); }}
                disabled={noting === o.id}
                className={quietFit}
                title="اكتب ما حدث — تُضاف كملاحظة داخلية على الطلب ولا تُغيّر حالته"
              >
                {noting === o.id ? (
                  <RiLoader4Line className="w-4 h-4 animate-spin" />
                ) : (
                  <RiChat1Line className="w-4 h-4" aria-hidden />
                )}
                ملاحظة
              </Button>
                </RowMenu>
              </div>
              {/*
                THE ONLY WAY OUT OF «مطلوب إرجاعه» WHEN NOTHING COMES BACK.

                `POST /api/ops/tracking/write-off` was built and tested with
                the transfer flow and then reached from nowhere:
                `nothing-unused-ships.test.ts` listed it as a door no button
                opens. So an order whose goods the company lost waited at
                `RETURN_REQUESTED` forever, its units reserved against a
                parcel that no longer exists — a shelf promising stock
                nobody can pick, with no screen able to say so.

                SHOWN ONLY ON THE ONE STATUS THE DOOR ACCEPTS. Anywhere else
                it answers 409, and a button that always refuses is a broken
                one. And it is a bordered destructive target rather than
                another bare link, because it consumes stock and cannot be
                undone — the same reason «رفض / ملغى» stopped being a link.
              */}
              {acts.writeOff && o.shippingStatus === 'RETURN_REQUESTED' && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => setWriteOffFor(o)}
                  className={phone ? 'w-full font-bold' : 'font-bold'}
                  title="البضاعة لن تعود — تخرج من المخزون ويُغلق الطلب كخسارة بسبب مكتوب"
                >
                  <RiAlertLine className="w-4 h-4" aria-hidden />
                  أغلقه كخسارة
                </Button>
              )}
              {/*
                «هاد الطلب بالغلط حطيتو تم والشركة بتقول تم ارجاعها لازم يكون في زر تراجع» (the owner, 13/11).

                ON A DELIVERED PARCEL, AND ONLY FOR WHOEVER HOLDS THE KEY. A delivery recorded by mistake is taken back: the dialog measures
                first, and says what it would reverse and what it would refuse. There is no time limit on the button; the door refuses on facts
                (money recorded, a statement, a counted return, a payable commission). The same quiet target as «تحويل» beside it.
              */}
              {acts.undoDelivery && (o.shippingStatus === 'DELIVERED' || o.shippingStatus === 'PARTIALLY_DELIVERED') && (
                <Button
                  type="button"
                  variant={quiet}
                  size="sm"
                  onClick={() => setUndoFor(o)}
                  className={quietFit}
                  title="رجّع الطلب لحالتو قبل التسليم — لما انسجّل تسليمو بالغلط"
                >
                  تراجع عن التسليم…
                </Button>
              )}
              {/*
                «تراجع عن المرتجع» (25/11): the mirror, on a RETURNED parcel the returns desk has not counted. «رجعت» recorded by mistake is
                taken back so the company's statement («تم توصيلها») can deliver it. The same owner's key, the same quiet target.
              */}
              {acts.undoDelivery && o.shippingStatus === 'RETURNED' && o.returnCounted === false && (
                <Button
                  type="button"
                  variant={quiet}
                  size="sm"
                  onClick={() => setUndoReturnFor(o)}
                  className={quietFit}
                  title="رجّع الطلب لحالتو قبل «رجعت» — لما انسجّل مرتجع بالغلط"
                >
                  تراجع عن المرتجع…
                </Button>
              )}
              {/*
                «تراجع عن إقفال القديمة» (25/11, «اعملها بالكود»): on a parcel «إقفال القديمة» made «مسوّى» with no money, for whoever holds
                that close's own key. The dialog measures first and refuses on any money trace; after it, «تراجع عن التسليم» takes the order.
              */}
              {acts.closeLegacy && o.legacyClosed === true && o.settlementStatus === 'SETTLED' && (
                <Button
                  type="button"
                  variant={quiet}
                  size="sm"
                  onClick={() => setTakeBackFor(o)}
                  className={quietFit}
                  title="رجّع تسوية الطلب لحالتها قبل «إقفال القديمة» — لما الطرد رجع فعلاً"
                >
                  تراجع عن الإقفال…
                </Button>
              )}
            </>
          );
          }}
        />
      )}

      {pagination.totalPages > 1 && (
        <Pager
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          shown={rows.length}
          noun="شحنة"
          loading={list.loading}
          onPage={(page) => {
            setSelected({});
            list.goTo(page);
          }}
        />
      )}

      <NextStepButton />

      {collecting && chosen.length > 0 && (
        <CollectDialog
          orders={chosen}
          onClose={() => setCollecting(false)}
          onDone={async (message) => {
            setCollecting(false);
            setSelected({});
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {closingPicked && chosen.length > 0 && (
        <ClosePickedDialog
          orders={chosen}
          onClose={() => setClosingPicked(false)}
          onDone={async (message) => {
            setClosingPicked(false);
            setSelected({});
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {deciding && deciding.difference && (
        <DifferenceDialog
          order={{ id: deciding.id, orderNumber: deciding.orderNumber, merchantRef: deciding.merchantRef, currency: deciding.currency, difference: deciding.difference }}
          mayDecide={acts.decide}
          onClose={() => setDecidingId(null)}
          onDone={async (message) => {
            setDecidingId(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {closingLegacy && (
        <CloseLegacyDialog
          onClose={() => setClosingLegacy(false)}
          onDone={async (message) => {
            setClosingLegacy(false);
            setSelected({});
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {deliverFor && (
        <DeliverDialog
          order={deliverFor}
          onClose={() => setDeliverFor(null)}
          onDone={async (message) => {
            setDeliverFor(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {againstFor && (
        <AgainstCourierDialog
          orderLabel={againstFor.row.merchantRef ?? againstFor.row.orderNumber}
          outcome={againstFor.outcome}
          lastWord={againstFor.row.courierSaid?.label ?? null}
          lastStatus={againstFor.row.courierSaid?.status ?? null}
          ourState={STATUS_LABEL[againstFor.row.shippingStatus] ?? againstFor.row.shippingStatus}
          onClose={() => setAgainstFor(null)}
          onNote={() => {
            const row = againstFor.row;
            setAgainstFor(null);
            void addNote(row);
          }}
          onConfirm={(reason) => {
            const { row, outcome } = againstFor;
            setAgainstFor(null);
            void settle(row, outcome, reason);
          }}
        />
      )}

      {undoFor && (
        <UndoDeliveryDialog
          order={undoFor}
          onClose={() => setUndoFor(null)}
          onDone={async (message) => {
            setUndoFor(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {undoReturnFor && (
        <UndoDeliveryDialog
          kind="return"
          order={undoReturnFor}
          onClose={() => setUndoReturnFor(null)}
          onDone={async (message) => {
            setUndoReturnFor(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {takeBackFor && (
        <UndoDeliveryDialog
          kind="legacy"
          order={takeBackFor}
          onClose={() => setTakeBackFor(null)}
          onDone={async (message) => {
            setTakeBackFor(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {writeOffFor && (
        <WriteOffDialog
          order={writeOffFor}
          onClose={() => setWriteOffFor(null)}
          onDone={async (message) => {
            setWriteOffFor(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}

      {transferFor && (
        <TransferDialog
          order={transferFor}
          onClose={() => setTransferFor(null)}
          onDone={async (message) => {
            setTransferFor(null);
            setDone(message);
            setError(null);
            await list.reload();
          }}
        />
      )}
    </PageShell>
  );
}
