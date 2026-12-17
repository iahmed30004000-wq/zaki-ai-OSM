'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useOrderPatch } from '@/components/orders/useOrderPatch';
import { ProductThumb } from '@/components/ui/ProductThumb';
import { useProducts } from '@/hooks/useProducts';
import { amount, moneyStep, type Currency } from '@/lib/format';
import { previewOrderDiscount } from '@/lib/order-discount-preview';
import { ProductLinesEditor, priceCheckedOf, pricesUnconfirmed, type DraftLine } from '@/components/orders/ProductLinesEditor';
import { RiArchiveLine, RiErrorWarningLine, RiLoader4Line, RiPencilLine, RiToolsLine } from '@remixicon/react';
import { raiseEditRequest } from '@/components/orders/raiseEditRequest';
import { TERMINAL_CONFIRMATION_STATUSES } from '@/lib/confirmation-workflow';
import { touchesMoney, type ChangeableField } from '@/lib/change-request-fields';
import { MAX_REASON, MIN_REASON } from '@/lib/order-edit-reason';
import { useAsk } from '@/components/ui/Confirm';
import { useIsPhone } from '@/hooks/useIsPhone';
import { useAppOptional } from '@/context/AppContext';
import { userCan } from '@/lib/can';
import { editsNow, type WindowOrder } from '@/lib/edit-confirmed-window';
import { useOrderDraft } from '@/components/orders/order-drafts';
import { apiJson } from '@/lib/api-client';
import { planRebind, promiseAfter, type RebindOffer, type RebindOrderOffer } from '@/lib/order-offer-rebind';
import { blurOnWheel } from '@/components/ui/Input';


/**
 * What was ordered.
 *
 * Laid out as a list of lines even while an order can hold only one, because
 * that is what it is: the items table has always been per-line, and every
 * screen downstream — preparation, partial delivery, returns — already reads
 * it that way. Only intake and editing are still single-line, so the card is
 * ready for the rest without pretending the rest is finished.
 *
 * The shipping fee is deliberately not an input here. It follows the courier,
 * and the courier is chosen when the shipment is created; a box asking for it
 * at intake invites a number that the fee table will later contradict.
 */

interface Line {
  id: string;
  productId: string;
  productName: string;
  /** The size and colour of every piece, for a product with variants. */
  variantSummary?: string | null;
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  discountShare: number;
  lineTotal: number;
  /**
   * What the line cost BEFORE the order's discount — the figure its price
   * box opens on, because that is what the door reads the box as. The
   * server sends it (`GET /api/orders/[id]`, `totalsBeforeDiscount`); this
   * card never adds the share back itself.
   */
  beforeDiscount: number;
}

interface Props {
  /**
   * `WindowOrder`'s fields (who holds it, which trolley, the shipping state) are optional here: when the screen's read carries
   * them, the card can say BEFORE the press whether the save is applied at once (`orders.edit_confirmed`); when it does not,
   * the card says what it always said.
   */
  order: Omit<WindowOrder, 'confirmationStatus'> & {
    id: string;
    version: number;
    /** Confirmation is the line after which an edit becomes a request. */
    confirmationStatus: string;
    /** The stored total — read, never recomputed in a screen. */
    totalAmount: number;
    quantity: number;
    sellingPrice: number;
    discountAmount: number;
    deliveryFee: number | null;
    priceIncludesDelivery: boolean;
    internalNotes: string | null;
    customerNotes: string | null;
    items?: Line[];
    /** The server's sentence when a piece has no size/colour chosen — a confirmed order's lines are not saved until it is gone (2026-12-07). */
    variantRequired?: string | null;
    product?: { name: string; image?: string | null } | null;
    productNameSnapshot?: string | null;
    productImageSnapshot?: string | null;
    offer?: { id: string; name: string; quantity: number; sellingPrice: number } | null;
    deliveryProvider?: { id: string; name: string } | null;
  };
  currency: Currency | null;
  canEdit: boolean;
  onAcquireLock: () => Promise<unknown> | void;
  /** The form is done (saved or cancelled): the lock it took is given back. */
  onReleaseLock?: (key?: string) => Promise<unknown> | void;
  /** Said whenever the form opens or closes, so the window gives the shared lock back only when no form is left open. */
  onFormOpenChange?: (key: string, open: boolean) => void;
  onSaved: () => void;
}

export function OrderLinesCard({ order, currency, canEdit, onAcquireLock, onReleaseLock, onFormOpenChange, onSaved }: Props) {
  const patchOrder = useOrderPatch();
  /* A phone wraps a product's name over two lines where a desk cuts it with an ellipsis (ORD-24). */
  const phone = useIsPhone();
  const ask = useAsk();
  const currentUser = useAppOptional()?.currentUser ?? null;
  /**
   * WILL THIS SAVE BE APPLIED AT ONCE? (`orders.edit_confirmed`, 2/11) — she holds a confirmed order, holds the key, and the order
   * is in no batch. The server is the judge; this is only the sentence BEFORE the press. A save that moves a figure (the
   * discount, a quantity, a product) is applied at once only for somebody who also holds `orders.change_price`.
   */
  const holdsWindow = editsNow(currentUser, order, 'EDIT');
  const mayChangePrice = userCan(currentUser, 'orders.change_price');
  const [open, setOpen] = useState(false);
  /* A FORM BELONGS TO ONE ORDER AT ONE VERSION (F-02 · A-002): see CustomerCard. The draft dies with its order, and the save says «I read THAT version». */
  const [openedOn, setOpenedOn] = useState<{ id: string; version: number } | null>(null);
  // The window's callback is read at the moment of the event, not made a dependency of the effect.
  const onFormOpenChangeRef = useRef(onFormOpenChange);
  useEffect(() => {
    onFormOpenChangeRef.current = onFormOpenChange;
  });
  useEffect(() => {
    onFormOpenChangeRef.current?.('lines', open);
    return () => onFormOpenChangeRef.current?.('lines', false);
  }, [open]);
  if (open && openedOn && openedOn.id !== order.id) {
    setOpen(false);
    setOpenedOn(null);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** «بانتظار الموافقة» — said out loud, not left to be guessed. */
  const [notice, setNotice] = useState<string | null>(null);
  /** «تم تطبيق التعديل» — said out loud too, when the holder's own window applied it. */
  const [done, setDone] = useState<string | null>(null);
  const [form, setForm] = useState({
    discountAmount: String(order.discountAmount ?? 0),
    // What the customer asked for, or what this order needs. Internal notes
    // are a thread of their own below, not a box one person overwrites.
    customerNotes: order.customerNotes ?? '',
  });
  const [draft, setDraft] = useState<DraftLine[]>([]);
  /**
   * «تعديل السطور بيربط الطلب بالعرض الجديد» (F-10 · A-007) — the company's switch, read ONCE per mount, when the form first opens,
   * so the card can say which promise the order keeps. true = on · false = off · null = not known (no answer, or one this card does
   * not read): then nothing is said about the switch or about what a save will do, only what the order holds. The store's own
   * delivery policy comes with it (for what a save that moves the offer writes). An answer that arrives after the form was closed
   * is kept for the next opening and changes nothing on screen. The server is the judge; this changes no body the save sends.
   */
  const [followsLines, setFollowsLines] = useState<boolean | null>(null);
  const [storeIncludes, setStoreIncludes] = useState<boolean | null>(null);
  const switchAsked = useRef(false);
  const formOpen = useRef(false);
  /** An answer that arrived while the form was closed: shown at the next opening, never pushed onto a closed card. */
  const pendingSwitch = useRef<{ enabled: boolean | null; policy: boolean | null } | null>(null);
  useEffect(() => {
    formOpen.current = open;
  }, [open]);
  /*
   * The catalogue comes from the one place that fetches it. This card had
   * a bare `fetch` of its own, and a bare fetch does not redirect on an
   * expired session: the person got an empty product list instead of the
   * login screen, which reads as «المنتج مش موجود».
   */
  const { products } = useProducts({ enabled: open });

  const offerName = order.offer?.name || null;
  /**
   * THE LINES THE SERVER WROTE, AND NO LINE IT DID NOT.
   *
   * A synthetic line stood here for an order with no `items`, and its unit
   * price was `sellingPrice / quantity` — rounded by nothing.
   * `the-frontend-invariants.test.ts` carried it on the DIVERGED list, and
   * its entry ends «the remedy is to delete the branch, not to re-justify
   * it».
   *
   * THE DISAGREEMENT, measured by restoring the branch rather than quoted
   * from the old entry: 3 units over a selling price of 50 drew
   * «3 × 16.667 JOD», while the server derives a unit price as
   * `lineTotal / quantity` to TWO places (`settlement.ts`) and stores
   * 16.67. The «50.01» the DIVERGED entry named was the OTHER half of this
   * branch — `unitPrice × quantity` — deleted on 2026-10-03; repeating it
   * here would have been a number carried over from a different
   * expression.
   *
   * Deleted. And it was not reachable while it stood: measured on this
   * database, **0 of 56 orders have no items** — `assertReadyToShip`
   * refuses a lineless order and `e92df25` closed the last door that could
   * make one. A second copy of a money rule that cannot currently run is
   * still a second copy; it waits for the day something makes a lineless
   * order and then prints a figure nobody can trace.
   *
   * AN ORDER WITH NO LINES NOW SAYS SO. The summary underneath already
   * shows `sellingPrice`, `quantity` and the discount as the SERVER holds
   * them, so nothing a reader needs is lost — what goes is a per-unit
   * breakdown this card was inventing.
   */
  const lines: Line[] = order.items ?? [];

  /*
   * A DRAFT, FOR THE WINDOW'S DECISIONS (F-01 · A-001). «بيانات الطلب» holds a draft while its form is open AND what it holds
   * differs from the saved order — the lines (product, count, the figure in the price box), the discount or the notes. An open,
   * untouched form is not a draft. `countChanged` also shuts «حفظ القطع» on the pieces card: its units belong to the saved count.
   */
  const countDiffers = open && (draft.length !== lines.length || draft.some((d, i) => d.quantity !== lines[i]?.quantity));
  const linesDiffer =
    open &&
    (draft.length !== lines.length ||
      draft.some((d, i) => {
        const was = lines[i];
        return !was || d.productId !== was.productId || d.quantity !== was.quantity || (d.price ?? '') === '' || Number(d.price) !== Number(was.beforeDiscount);
      }));
  const draftDirty =
    open &&
    (linesDiffer ||
      Number(form.discountAmount) !== Number(order.discountAmount ?? 0) ||
      form.customerNotes !== (order.customerNotes ?? ''));
  useOrderDraft('lines', { dirty: draftDirty, label: 'بيانات الطلب', countChanged: countDiffers });

  /** The form is done — saved, cancelled or closed: it forgets its order and gives back the lock it took. */
  function closeForm() {
    formOpen.current = false;
    setOpen(false);
    setOpenedOn(null);
    void onReleaseLock?.('lines');
  }

  async function openForm() {
    // The button says إغلاق once the form is open, so pressing it again has
    // to close it — it used to re-open the form onto itself and look dead.
    if (open) {
      closeForm();
      setError(null);
      return;
    }
    setForm({
      discountAmount: String(order.discountAmount ?? 0),
      customerNotes: order.customerNotes ?? '',
    });
    setDraft(
      lines.map((l) => ({
        key: l.id,
        productId: l.productId,
        offerId: null,
        quantity: l.quantity,
        /*
         * The editor works in line totals, as the API does — and it opens on
         * THE LINE BEFORE THE ORDER'S DISCOUNT, as the server states it,
         * never on a reconstruction of it.
         *
         * IT OPENED ON `lineTotal`, WHICH IS AFTER THE DISCOUNT. `save()`
         * posts this figure as `items[].unitPrice`, the door reads that as
         * the line BEFORE the discount, and spreads the discount box over the
         * lines again — so every press of حفظ with nothing touched took the
         * discount off once more: 64.200, then 57.400, then 50.600. And once
         * the discount was more than the lines left after it, the door
         * refused the save outright, so not even a note could be kept.
         *
         * `beforeDiscount` comes from `GET /api/orders/[id]`
         * (`totalsBeforeDiscount`): `lineTotal + discountShare` when the
         * shares are the order's own discount, and the line total as it
         * stands when they are an offer's reduction the order does not carry
         * as a discount of its own. The card adds nothing: a line total is
         * money, money is computed on the server, and a second opinion about
         * it here is how two numbers start disagreeing. That rule is also why
         * `|| Number(l.unitPrice) * l.quantity` stays gone — the stored
         * `unitPrice` is rounded, so 3 × 16.67 reads 50.01 against a stored
         * 50, and a 0 is a real 0, never a gap to fill.
         *
         * `String(…)` and not `Number(…)` SINCE THE EDITOR'S PRICE BOX HOLDS
         * CHARACTERS. It had to, so that «I cleared this box» could be said
         * at all — `Number('')` is `0` and the box was redrawing a cleared
         * price as a free line. `Number()` here is only the parse of what
         * came over the wire, written back as the digits a person would have
         * typed.
         */
        price: String(Number(l.beforeDiscount)),
        /*
         * AND THE EDITOR TREATS IT AS AGREED. A quantity change never
         * rewrites a saved total; the editor names the base price beside it
         * and a person chooses (see `DraftLine.pricing`).
         */
        pricing: 'saved' as const,
        // What it opened as: lets the editor say «the count moved» and put the saved price back when the count comes home.
        opened: { quantity: l.quantity, price: String(Number(l.beforeDiscount)) },
      }))
    );
    setError(null);
    setDone(null);
    if (!canEdit) await onAcquireLock();
    setOpenedOn({ id: order.id, version: order.version });
    setOpen(true);
    formOpen.current = true;
    if (pendingSwitch.current) {
      setFollowsLines(pendingSwitch.current.enabled);
      setStoreIncludes(pendingSwitch.current.policy);
      pendingSwitch.current = null;
    }
    if (!switchAsked.current) {
      switchAsked.current = true;
      void readFollowsLines();
    }
  }

  async function readFollowsLines() {
    let enabled: boolean | null = null;
    let policy: boolean | null = null;
    try {
      const d = await apiJson<{ offerFollowsLines?: { enabled?: unknown }; storeIncludesDelivery?: unknown } | undefined>(
        '/api/settings/offer-follows-lines'
      );
      enabled = typeof d?.offerFollowsLines?.enabled === 'boolean' ? d.offerFollowsLines.enabled : null;
      policy = typeof d?.storeIncludesDelivery === 'boolean' ? d.storeIncludesDelivery : null;
    } catch {
      enabled = null;
    }
    // Read once per mount: a failed read is not asked again until the card is drawn again.
    if (!formOpen.current) {
      // The form was closed while the answer travelled: nothing on screen moves; the next opening shows it.
      pendingSwitch.current = { enabled, policy };
      return;
    }
    setFollowsLines(enabled);
    setStoreIncludes(policy);
  }


  /**
   * ONCE IT IS CONFIRMED, THIS SAVE IS A REQUEST.
   *
   * Same rule as the customer card. What is different here is WHAT can be
   * asked for: the change-request pipeline carries single values —
   * `productId`, `quantity`, `sellingPrice`, `discountAmount`,
   * `customerNotes` — and `CHANGEABLE_FIELDS` says so for a reason
   * («offerId» was removed from it precisely because one id moved five
   * money inputs through a path built for none of them).
   *
   * A ONE-LINE order maps onto those fields exactly, and that is nearly
   * every order here. A MULTI-LINE one does not: «line 2's quantity» is
   * not sayable in that vocabulary, and inventing a shape for it would
   * mean a request a supervisor can approve and the apply path then
   * refuses — the city bug and the offer bug, for the third time.
   *
   * So a multi-line confirmed order is refused in words that say what to
   * do instead, and it is recorded as RV44 rather than half-built.
   */
  const pastConfirmation = (TERMINAL_CONFIRMATION_STATUSES as string[]).includes(order.confirmationStatus);

  function lineChanges():
    | { ok: true; changes: Partial<Record<ChangeableField, string | number | null>> }
    | { ok: false; why: string } {
    const changes: Partial<Record<ChangeableField, string | number | null>> = {};
    if (Number(form.discountAmount) !== order.discountAmount) {
      changes.discountAmount = Number(form.discountAmount);
    }
    const notes = form.customerNotes.trim() || null;
    if (notes !== (order.customerNotes ?? null)) changes.customerNotes = notes;

    if (draft.length > 1) {
      // Only a refusal if the lines are what changed; a discount edit on a
      // multi-line order is still sayable. The price is compared with the
      // figure its box opened on, in the same notation, so an untouched box
      // reads as untouched.
      const linesTouched =
        draft.length !== (order.items?.length ?? 1) ||
        draft.some((l, i) => {
          const was = order.items?.[i];
          return (
            !was ||
            was.productId !== l.productId ||
            was.quantity !== l.quantity ||
            String(Number(was.beforeDiscount)) !== String(l.price ?? '')
          );
        });
      if (linesTouched) {
        return {
          ok: false,
          why: 'الطلب مؤكَّد وفيه أكتر من سطر — تعديل السطور بينعمل بطلب إلغاء وطلب جديد، أو بموافقة مشرف على كلّ سطر لحاله.',
        };
      }
      return { ok: true, changes };
    }

    const line = draft[0];
    const was = order.items?.[0];
    if (line) {
      if (line.productId !== (was?.productId ?? null)) changes.productId = line.productId;
      if (line.quantity !== (was?.quantity ?? order.quantity)) {
        changes.quantity = line.quantity;
        /*
         * A NEW COUNT TRAVELS WITH ITS OWN PRICE — the one she typed and confirmed («تأكدت من السعر»), as the line's total for
         * the new count. The request never divides the old price (that is how «٣ بـ٢٥» became one piece at 8.33).
         */
        if (line.price !== undefined && line.price !== '') changes.sellingPrice = Number(line.price);
      }
      /*
       * AND THE PRICE IS NOT MAPPED FROM THIS BOX — ON PURPOSE.
       *
       * `DraftLine.price` is the characters in the LINE TOTAL box: the
       * total for that line's quantity, not a unit price. The request
       * pipeline carries `sellingPrice`, which IS per unit. Turning one
       * into the other here would be money arithmetic in a screen, and
       * this product forbids that for a good reason — the totals come
       * from one path and a second opinion in a card is how two numbers
       * start disagreeing.
       *
       * So a price change on a confirmed order is refused with the door
       * that CAN carry it: «تعديل» in the change-request card asks for the
       * new price directly, as one value the person types. Recorded as
       * RV45 rather than half-built.
       */
      /*
       * THE FIGURE THE BOX OPENED ON, READ — not `unitPrice × quantity`
       * computed here. «No money arithmetic in a screen» is a rule in this
       * product, and the first version of this comparison broke it (the
       * frontend-invariants guard caught it). A second opinion about a
       * total in a card is how two numbers start disagreeing.
       *
       * And the SAME figure the box opened on: this read `was.lineTotal`,
       * which is the line after the discount while the box now holds it
       * before — and which arrives as a string, so `!==` against a number
       * called every confirmed one-line save a price change, a note alone
       * included. Both sides are now one server figure, parsed alike.
       */
      const totalWas = was ? Number(was.beforeDiscount) : order.totalAmount;
      if (changes.quantity === undefined && line.price !== undefined && Number(line.price) !== totalWas) {
        return {
          ok: false,
          why: 'الطلب مؤكَّد — تغيير السعر بينعمل من «تعديل» بكرت طلبات التعديل، لأنّه بيطلب السعر الجديد للوحدة مباشرةً.',
        };
      }
    }
    return { ok: true, changes };
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (pastConfirmation) {
        const mapped = lineChanges();
        if (!mapped.ok) {
          setError(mapped.why);
          return;
        }
        if (Object.keys(mapped.changes).length === 0) {
          closeForm();
          return;
        }
        // Applied at once only if the window is open AND, for a figure, she also holds the price key (the server asks the same).
        const appliesNow = holdsWindow && (!touchesMoney(mapped.changes) || mayChangePrice);
        const reason = await ask({
          title: appliesNow ? 'تعديل الطلب' : 'طلب تعديل',
          body: appliesNow
            ? 'الطلب مؤكَّد ولم يدخل دفعة شحن بعد، فالتعديل بينطبق فوراً. السبب بينحفظ مع الطلب باسمك.'
            : 'الطلب مؤكَّد، فالتعديل بيروح كطلب لمن يبتّ فيه. السبب بينحفظ مع الطلب وبيقراه اللي بيوافق.',
          confirmLabel: appliesNow ? 'طبّق التعديل' : 'ارفع الطلب',
          input: {
            label: 'ليش بدّه يتعدّل؟',
            placeholder: 'مثال: الزبون زاد الكمية بالتلفون',
            required: true,
            multiline: true,
            maxLength: MAX_REASON,
          },
        });
        const trimmed = (reason ?? '').trim();
        if (trimmed.length < MIN_REASON) return;
        const { applied, message, viaWindow } = await raiseEditRequest(order.id, mapped.changes, trimmed, openedOn?.version ?? order.version, {
          priceChecked: mapped.changes.quantity !== undefined ? draft.some(priceCheckedOf) : undefined,
        });
        closeForm();
        if (applied) {
          // Said when it was her own window that applied it; every other authority's save just refreshes, as it always did.
          if (viaWindow) setDone(message);
          onSaved();
        } else setNotice('بانتظار الموافقة — التعديل انرفع كطلب، والطلب ما تغيّر لحتى حدا يوافق.');
        return;
      }

      const res = await patchOrder(order.id, {
        expectedVersion: openedOn?.version ?? order.version,
        items: draft.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitPrice: l.price,
          priceChecked: priceCheckedOf(l),
        })),
        discountAmount: Number(form.discountAmount),
        customerNotes: form.customerNotes.trim() || null,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        // The door refused a version the form was NOT opened on: the order moved under it. Said plainly; the form stays as typed.
        if (res.status === 409 && data.code === 'VERSION_CONFLICT') throw new Error('الطلب اتغيّر بعد ما فتحت التعديل — انحفظ عليه شي (من زميل أو من بطاقة ثانية بنفس الشاشة) أو انطبق عليه طلب. ألغِ هالتعديل وافتحه من جديد حتى تشوف آخر نسخة، وما تنكتب فوق شغل غيرك.');
        throw new Error(data.errorAr || data.error || 'تعذر الحفظ');
      }
      closeForm();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border)] text-sm focus:outline-none focus:border-[var(--sys-primary)]';

  /*
   * «بعد الخصم» — WHAT THE DISCOUNT BOX WILL DO, BEFORE THE PRESS.
   *
   * The boxes above are handed to the server's own `computeCod` (`order-discount-preview.ts`), the same call the door
   * makes on حفظ, so the figure here is the figure that will be written — to the last decimal, in every currency. This
   * card still adds and subtracts nothing: it draws what the function returns. A discount bigger than the goods, or one
   * the door would refuse, is said here and locks the button, instead of being answered with a 400 after the press.
   */
  const preview = previewOrderDiscount({
    lines: draft.map((l) => ({ quantity: l.quantity, price: l.price })),
    discount: form.discountAmount,
    minorUnit: currency?.minorUnit,
  });
  const refused = preview.kind === 'tooBig' || preview.kind === 'invalid';
  // NO EDIT OF A YES UNLESS EVERY PIECE HAS ITS SIZE AND COLOUR (2026-12-07): the card shuts its save with the server's own sentence.
  const piecesOwed = order.confirmationStatus === 'CONFIRMED' ? (order.variantRequired ?? null) : null;
  const nameOf = (productId: string) => products.find((p) => p.id === productId)?.name ?? '';
  /*
   * THE PROMISE THE ORDER KEEPS, AND AN OFFER PICKED HERE THAT PROMISES OTHERWISE (F-10 · A-007). Off, a lines save sets counts
   * and prices only: the order stays on the offer it holds and on its «شامل التوصيل». A line set on a live offer whose own
   * delivery promise differs from the order's is said with its fix. Read from the live offers the product list already carries.
   */
  const includedNow = order.priceIncludesDelivery === true;
  const promiseClash = draft
    .map((l) => {
      if (!l.offerId) return null;
      const live = products.find((p) => p.id === l.productId)?.liveOffers?.find((o) => o.id === l.offerId) as
        | { name: string; deliveryIncluded?: unknown }
        | undefined;
      if (!live || typeof live.deliveryIncluded !== 'boolean' || live.deliveryIncluded === includedNow) return null;
      return { name: live.name, included: live.deliveryIncluded };
    })
    .find((c): c is { name: string; included: boolean } => c !== null);

  /*
   * ON: WHAT THE SAVE WILL WRITE — the same pure plan the door runs (`order-offer-rebind.ts`), on the lines as they stand in the
   * form and the live offers the product list carries. The server reads its own facts and has the last word; this is the
   * sentence before the press. Nothing is said while a price box is empty or the switch is not known to be on.
   */
  const liveOffersById = new Map<string, { productId: string; name: string; offer: RebindOffer }>();
  for (const p of products) {
    for (const o of p.liveOffers ?? []) {
      liveOffersById.set(o.id, {
        productId: p.id,
        name: o.name,
        offer: { id: o.id, quantity: o.quantity, freeQuantity: o.freeQuantity ?? 0, price: o.price, listPrice: o.listPrice ?? null, deliveryIncluded: o.deliveryIncluded === true },
      });
    }
  }
  /*
   * A CONFIRMED ORDER'S SAVE IS A CHANGE REQUEST in single values (`quantity` · `sellingPrice`, no lines snapshot), and the door
   * writes such a request as it was approved — it does not re-bind, switch or not (its decider was shown no re-bound total;
   * BACKLOG AU-F10-7). So with the switch ON the card promises a re-bind only where the save is the direct one; on a confirmed
   * order it says the order keeps its recorded offer, as it does with the switch OFF.
   */
  const rebindsHere = followsLines === true && !pastConfirmation;
  const keepsOffer = followsLines === false || (followsLines === true && pastConfirmation);
  const afterSave = (() => {
    if (!rebindsHere || !open || draft.length === 0 || draft.some((d) => (d.price ?? '') === '' || !Number.isFinite(Number(d.price)))) return null;
    const offersByProduct = new Map<string, RebindOffer[]>();
    for (const [, v] of liveOffersById) offersByProduct.set(v.productId, [...(offersByProduct.get(v.productId) ?? []), v.offer]);
    const ownId = order.offer?.id ?? null;
    const ownLive = ownId ? liveOffersById.get(ownId) : undefined;
    // An offer the order holds that is not on sale any more: carried by its product's line, with the order's own promise.
    const own: RebindOrderOffer | null = ownId
      ? ownLive
        ? { id: ownId, productId: ownLive.productId, deliveryIncluded: ownLive.offer.deliveryIncluded }
        : lines[0]
          ? { id: ownId, productId: lines[0].productId, deliveryIncluded: includedNow }
          : null
      : null;
    const plan = planRebind({
      stored: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, total: Number(l.beforeDiscount) })),
      next: draft.map((d) => ({ productId: d.productId, quantity: d.quantity, total: Number(d.price) })),
      offersByProduct,
      minorUnit: currency?.minorUnit ?? 2,
      orderOfferId: ownId,
      orderOffer: own,
    });
    if (!plan.goodsMoved || !plan.offerMoved) return { offerName: offerName, included: includedNow as boolean | null };
    const included = plan.offersSay === true ? true : storeIncludes === null ? null : promiseAfter(plan, storeIncludes, includedNow);
    return { offerName: plan.offerId ? (liveOffersById.get(plan.offerId)?.name ?? offerName) : null, included };
  })();

  return (
    <Card plain padding="md" className="space-y-3">
      <div className={phone ? 'flex flex-wrap items-center justify-between gap-2' : 'flex items-center justify-between gap-2'}>
        <h4 className="text-sm font-black text-[var(--sys-foreground)] flex items-center gap-2">
          <RiArchiveLine className="w-4 h-4 text-[var(--sys-primary)]" />
          بيانات الطلب
          {offerName && (
            <span className="text-note font-medium text-[var(--sys-primary)] bg-[var(--sys-primary-soft)] border border-[var(--sys-primary-soft)] rounded-md px-1.5 py-0.5">
              عرض: {offerName}
            </span>
          )}
        </h4>
        <Button variant="secondary" size="sm" onClick={() => { void openForm(); }}>
          <RiPencilLine className="w-4 h-4" />
          {open ? 'إغلاق' : 'تعديل'}
        </Button>
      </div>

      <div className="border border-[var(--sys-border)] rounded-lg divide-y divide-[var(--sys-border)]">
        {lines.length === 0 && (
          <p className="px-3 py-2.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]">
            لا أسطرَ مسجَّلةٌ على هذا الطلب. الأرقام أدناه هي ما يحمله الطلب نفسه —
            اضغط «تعديل» لتسجيل ما فيه.
          </p>
        )}
        {lines.map((line) => (
          <div key={line.id} className="flex items-center gap-3 px-3 py-2.5">
            <ProductThumb
              src={order.productImageSnapshot || order.product?.image}
              alt={line.productName}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium text-[var(--sys-heading)] ${phone ? 'line-clamp-2' : 'truncate'}`}>{line.productName}</p>
              {line.variantSummary && (
                <p className="text-sm font-semibold text-[var(--sys-heading)] break-words" dir="auto">
                  القطع: {line.variantSummary}
                </p>
              )}
              <p className="text-xs text-[var(--sys-muted)] tabular-nums" dir="ltr">
                {line.quantity} × {amount(line.unitPrice, currency)}
                {line.freeQuantity > 0 && ` + ${line.freeQuantity} هدية`}
              </p>
            </div>
            <span className="text-sm font-bold text-[var(--sys-heading)] tabular-nums shrink-0" dir="ltr">
              {amount(line.lineTotal, currency)}
            </span>
          </div>
        ))}
      </div>

      {done && (
        <p role="status" className="text-note text-[var(--sys-success)] bg-[var(--sys-success-soft)] rounded-lg px-2.5 py-1.5">
          {done}
        </p>
      )}

      {!open && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-sm">
          <Small label="سعر البيع" value={amount(order.sellingPrice, currency)} />
          <Small label="الكمية" value={String(order.quantity)} />
          <Small label="الخصم" value={amount(order.discountAmount, currency)} />
          <Small
            label="أجرة التوصيل"
            value={
              order.deliveryProvider || Number(order.deliveryFee ?? 0)
                ? amount(order.deliveryFee ?? 0, currency)
                : 'تُحدَّد مع الشحنة'
            }
          />
        </dl>
      )}

      {order.priceIncludesDelivery && !open && (
        <p className="text-note text-[var(--sys-muted)]">سعر البيع شامل التوصيل.</p>
      )}

      {order.customerNotes && !open && (
        <p className="text-note text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/40 rounded-lg px-2.5 py-1.5 whitespace-pre-line">
          <span className="text-[var(--sys-warning)]">ملاحظات الطلب: </span>
          {order.customerNotes}
        </p>
      )}

      {open && (
        <div className="space-y-3">
          <ProductLinesEditor
            lines={draft}
            products={products}
            currency={currency}
            onChange={setDraft}
            disabled={busy}
            forcePrice
          />

          <div className="space-y-1" data-testid="offer-promise">
            <p className="text-note text-[var(--sys-muted-foreground)]">
              العرض المسجّل: {offerName ?? 'بلا عرض'} · {includedNow ? 'السعر شامل التوصيل' : 'التوصيل بينضاف فوق السعر'}
            </p>
            {followsLines === false && (
              <p className="text-note text-[var(--sys-muted)]">
                اختيار عرض هون بيغيّر الكمية والسعر بس: الطلب بيضل على العرض المسجّل ووعد التوصيل تبعه.
              </p>
            )}
            {followsLines === true && pastConfirmation && (
              <p data-testid="offer-promise-request-keeps" className="text-note text-[var(--sys-muted)]">
                الطلب مؤكَّد، فالتعديل بيروح كطلب تعديل: الطلب بيضل على العرض المسجّل ووعد التوصيل تبعه — الربط بعرض السطور الجديدة بيصير بالحفظ المباشر قبل التأكيد بس.
              </p>
            )}
            {rebindsHere && (
              <p className="text-note text-[var(--sys-muted)]">
                الحفظ بيربط الطلب بعرض السطور الجديدة: التوصيل بيتبع هالعرض (وإذا ما في عرض، سياسة المتجر)، والهدايا والتكلفة بيمشوا مع السطور.
              </p>
            )}
            {afterSave && (
              <p data-testid="offer-promise-after" className="text-note text-[var(--sys-heading)]">
                بعد الحفظ: {afterSave.offerName ?? 'بلا عرض'} ·{' '}
                {afterSave.included === null
                  ? 'التوصيل حسب سياسة المتجر'
                  : afterSave.included
                    ? 'السعر شامل التوصيل — الأجرة ما بتنضاف'
                    : 'الأجرة بتنضاف فوق السعر'}
              </p>
            )}
            {!rebindsHere && promiseClash && (
              <>
                <p data-testid="offer-promise-warning" className="text-note text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/40 rounded-lg px-2.5 py-1.5">
                  <RiErrorWarningLine aria-hidden className="inline w-4 h-4 me-1 align-text-bottom" />
                  عرض «{promiseClash.name}» {promiseClash.included ? 'شامل التوصيل' : 'مش شامل التوصيل'}، بس الطلب{' '}
                  {includedNow ? 'شامل التوصيل' : 'مش شامل'}
                  {keepsOffer
                    ? includedNow
                      ? ' — بعد الحفظ الأجرة ما بتنضاف'
                      : ' — بعد الحفظ الأجرة بتنضاف فوق السعر'
                    : ''}
                  .
                </p>
                {keepsOffer && (
                  <p data-testid="offer-promise-fix" className="text-note text-[var(--sys-muted-foreground)]">
                    <RiToolsLine aria-hidden className="inline w-4 h-4 me-1 align-text-bottom" />
                    {followsLines === false
                      ? 'الحل: صاحب صلاحية «إعدادات النظام الحسّاسة» بيشغّل «تعديل السطور بيربط الطلب بالعرض الجديد» من «إعدادات النظام»، أو صاحب «تغيير أجرة التوصيل» بيغيّر مربع «شامل التوصيل» على الطلب.'
                      : 'الحل: صاحب «تغيير أجرة التوصيل» بيغيّر مربع «شامل التوصيل» على الطلب.'}
                  </p>
                )}
              </>
            )}
          </div>

          <label className="block max-w-xs">
            <span className="block text-note font-medium text-[var(--sys-muted-foreground)] mb-1">الخصم على الطلب</span>
            <input
              onWheel={blurOnWheel}
              type="number" min="0" step={moneyStep(currency)} dir="ltr"
              value={form.discountAmount}
              onChange={(e) => setForm({ ...form, discountAmount: e.target.value })}
              className={inputClass}
            />
          </label>
          {preview.kind === 'tooBig' && (
            <p role="alert" className="text-xs text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg px-2.5 py-1.5">
              الخصم أكبر من قيمة البضاعة (<span dir="ltr">{amount(preview.goods, currency)}</span>) — صغّره لتقدر تحفظ.
            </p>
          )}
          {preview.kind === 'invalid' && (
            <p role="alert" className="text-note text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg px-2.5 py-1.5">
              اكتب خصماً صحيحاً — رقم من صفر وما فوق.
            </p>
          )}
          {/*
            Said, because the price box above holds a different figure from
            the line in the list: the line before the discount, which is what
            the save reads it as. One rule, in the open: each line is priced
            before the discount, and the discount is taken ONCE, off the
            whole order.
          */}
          <p className="text-note text-[var(--sys-muted)]">
            سعر كل سطر قبل الخصم؛ الخصم مرة واحدة على مجموع الطلب.
          </p>
          <div aria-live="polite">
            <p className="text-note text-[var(--sys-muted-foreground)]">
              بضاعة الطلب بعد الخصم (بدون التوصيل والإضافات):{' '}
              <span className="font-bold text-[var(--sys-heading)] tabular-nums" dir="ltr">
                {preview.kind === 'ok' ? amount(preview.after, currency) : '—'}
              </span>
            </p>
            {preview.kind === 'ok' && draft.length > 1 && preview.discount > 0 &&
              draft.map((l, i) => (
                <p key={l.key} className="text-note text-[var(--sys-muted)]">
                  حصة {nameOf(l.productId) || `السطر ${i + 1}`} من الخصم:{' '}
                  <span dir="ltr">{amount(preview.shares[i] ?? 0, currency)}</span>
                </p>
              ))}
            {pastConfirmation && (
              <p className="text-note text-[var(--sys-muted)]">
                {holdsWindow && mayChangePrice
                  ? 'الطلب لم يدخل دفعة شحن بعد — الخصم والتعديل بيتطبّقوا فوراً.'
                  : 'الخصم بعد التأكيد طلب تعديل — لا يتغير الطلب حتى الموافقة.'}
              </p>
            )}
          </div>

          <label className="block">
            <span className="block text-note font-medium text-[var(--sys-muted-foreground)] mb-1">ملاحظات الطلب</span>
            <textarea
              rows={2}
              value={form.customerNotes}
              onChange={(e) => setForm({ ...form, customerNotes: e.target.value })}
              placeholder="ما طلبه العميل: وقت التوصيل المفضل، تفاصيل العنوان…"
              className="w-full px-3 py-2 rounded-lg border border-[var(--sys-border-input)] text-sm focus:outline-none focus:border-[var(--sys-primary)]"
            />
          </label>

          <p className="text-note text-[var(--sys-muted)]">
            أجرة التوصيل لا تُكتب هنا — تُحسب من جدول الأجور حين يُسند الطلب لشركة شحن.
          </p>

          {error && <p className="text-note text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg px-2.5 py-1.5">{error}</p>}
          {/*
            «بانتظار الموافقة» — said, not left to be guessed. A save that
            raises a request closes the form and changes nothing on the
            order, which otherwise looks exactly like a save that failed.
          */}
          {notice && <p className="text-note text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/40 rounded-lg px-2.5 py-1.5">{notice}</p>}

          {piecesOwed && (
            <p role="alert" data-testid="variant-required" className="text-note text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg px-2.5 py-1.5">
              {piecesOwed}
            </p>
          )}

          <div className="flex gap-2">
            <Button variant="primary" size="sm" onClick={() => { void save(); }} disabled={busy || refused || pricesUnconfirmed(draft) || !!piecesOwed}>
              {busy && <RiLoader4Line className="w-4 h-4 animate-spin" />}
              حفظ بيانات الطلب
            </Button>
            <Button variant="secondary" size="sm" onClick={closeForm}>
              إلغاء
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function Small({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--sys-muted)]">{label}</dt>
      <dd className="text-[var(--sys-heading)] font-medium tabular-nums" dir="ltr">{value}</dd>
    </div>
  );
}
