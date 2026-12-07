'use client';

import React, { useId, useState } from 'react';
import { PICKABLE_REJECTION_REASONS, REJECTION_REASON_AR, rejectionNeedsConversation } from '@/lib/confirmation-workflow';
import { CHANGE_INTENTS, INTENT_AR, refusalFor, type ChangeIntent } from '@/lib/change-request-intent';
import { CHANGEABLE_FIELDS, CHANGE_FIELD_AR, touchesMoney } from '@/lib/change-request-fields';
import { ProductPicker } from '@/components/ui/ProductPicker';
import { useProducts } from '@/hooks/useProducts';
import { useRegions } from '@/hooks/useRegions';
import { Modal } from '@/components/ui/Modal';
import { NO_ANSWER_NOT_A_POSTPONE_HINT, POSTPONE_REASONS, PREFERRED_TIMES } from '@/lib/postpone-reasons';
import { Button } from '@/components/ui/Button';
import { adoptedOfferFor } from '@/components/orders/ProductLinesEditor';

/**
 * Dialogs for the confirmation screen: a date picker for postponing, and
 * real dropdowns for issue and change-request reasons. Nothing here is typed
 * free-hand unless the reason itself is "other".
 */

const FIELD_CLS =
  'w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] text-sm focus:outline-none focus:border-[var(--sys-primary)]';

/**
 * THE ROW THAT ENDS A DIALOG — IN THE MODAL'S FOOTER, AND THE SHARED BUTTON.
 *
 * These were two hand-made `py-2` buttons, 36px tall with 8px between them,
 * in the dialogs an agent opens most on a phone — and with their own idea of
 * «جارٍ الحفظ» that no other button in the product shared. The shared Button
 * is 44px on a phone, locks itself while the request is in the air, and the
 * Modal's footer keeps the row on screen when the form scrolls.
 *
 * The row sits OUTSIDE the `<form>` now, so its submit button names the form
 * it belongs to: pressing it, or pressing Enter in a field, submits it.
 */
function Buttons({
  onCancel,
  busy,
  disabled,
  submitLabel,
  cancelLabel = 'إلغاء',
  formId,
  danger,
}: {
  onCancel: () => void;
  busy?: boolean;
  /** Not ready — as opposed to `busy`, which locks the button while it works. */
  disabled?: boolean;
  submitLabel: string;
  /** «إلغاء» unless the dialog's own words are better («تراجع» on a cancellation). */
  cancelLabel?: string;
  formId: string;
  /** The submit is a destructive decision: drawn in the destructive colour. */
  danger?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <Button
        type="submit"
        form={formId}
        loading={busy}
        disabled={disabled}
        variant={danger ? 'danger' : 'primary'}
        className="flex-1 md:flex-none"
      >
        {submitLabel}
      </Button>
      <Button type="button" variant="secondary" onClick={onCancel} className="flex-1 md:flex-none">
        {cancelLabel}
      </Button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-[var(--sys-foreground)] mb-1">{label}</span>
      {children}
    </label>
  );
}

export { POSTPONE_REASONS };

export interface PostponeValue {
  date: string;
  preferredTime: string;
  reason: string;
  note: string;
}

export function PostponeDialog({
  open,
  orderNumber,
  postponeCount,
  busy,
  noAnswerLock,
  planOn,
  onClose,
  onSubmit,
}: {
  open: boolean;
  orderNumber: string;
  postponeCount: number;
  busy?: boolean;
  /**
   * Request C2: «إثبات المكالمات وجدول المحاولات» is on — the reason «لا يرد» is not offered at all (the door refuses it with 409), and one line says why. Absent/false =
   * today's dialog. The desk passes its `proofOn` (the same switch).
   */
  planOn?: boolean;
  /**
   * «إثبات المكالمات» on: why the reason «لا يرد» cannot be picked yet (no «اتصال» press of hers, or the thirty seconds are not over) — the same sentence the
   * card prints, given by the screen. The option is disabled and the sentence shown; the server refuses it anyway. Absent/null = today's dialog.
   */
  noAnswerLock?: string | null;
  onClose: () => void;
  onSubmit: (value: PostponeValue) => void;
}) {
  // Computed once on mount: reading the clock during render is impure.
  const [value, setValue] = useState<PostponeValue>(() => ({
    date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    preferredTime: PREFERRED_TIMES[0],
    reason: 'POSTPONED',
    note: '',
  }));
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const formId = useId();

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="تأجيل الطلب"
      subtitle={orderNumber}
      maxWidth="sm"
      footer={<Buttons onCancel={onClose} busy={busy} submitLabel="تأجيل" formId={formId} />}
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          if ((noAnswerLock || planOn) && value.reason === 'NO_ANSWER') return;
          onSubmit(value);
        }}
        className="space-y-3"
      >
        {postponeCount > 0 && (
          <p className="text-xs text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/30 rounded-lg p-2">
            هذا الطلب مؤجل {postponeCount} مرة سابقاً.
          </p>
        )}
        <Field label="تاريخ المعاودة">
          <input
            type="date"
            required
            min={today}
            value={value.date}
            onChange={(e) => setValue({ ...value, date: e.target.value })}
            className={FIELD_CLS}
            dir="ltr"
          />
        </Field>
        <Field label="الوقت المفضّل للعميل">
          <select
            value={value.preferredTime}
            onChange={(e) => setValue({ ...value, preferredTime: e.target.value })}
            className={FIELD_CLS}
          >
            {PREFERRED_TIMES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="السبب">
          <select
            value={value.reason}
            onChange={(e) => setValue({ ...value, reason: e.target.value })}
            className={FIELD_CLS}
          >
            {POSTPONE_REASONS.filter((r) => !planOn || r.value !== 'NO_ANSWER').map((r) => (
              <option key={r.value} value={r.value} disabled={!!noAnswerLock && r.value === 'NO_ANSWER'}>
                {r.label}
              </option>
            ))}
          </select>
          {planOn ? (
            <p className="mt-1 text-note text-[var(--sys-muted-foreground)]">{NO_ANSWER_NOT_A_POSTPONE_HINT}</p>
          ) : (
            noAnswerLock && <p className="mt-1 text-xs text-[var(--sys-warning)]">{noAnswerLock}</p>
          )}
        </Field>
        <Field label="ملاحظة (اختياري)">
          <input
            value={value.note}
            onChange={(e) => setValue({ ...value, note: e.target.value })}
            className={FIELD_CLS}
            placeholder="مثال: العميل مسافر حتى الأحد"
          />
        </Field>
      </form>
    </Modal>
  );
}

export const ISSUE_REASONS = [
  { value: 'WRONG_PHONE', label: 'رقم الهاتف خاطئ' },
  { value: 'WRONG_ADDRESS', label: 'العنوان خاطئ أو ناقص' },
  { value: 'WRONG_PRODUCT', label: 'المنتج خاطئ' },
  { value: 'MISSING_DATA', label: 'بيانات ناقصة' },
  { value: 'DUPLICATE', label: 'طلب مكرر' },
  { value: 'OTHER', label: 'سبب آخر' },
] as const;

export function IssueDialog({
  open,
  orderNumber,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  orderNumber: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (value: { reason: string; note: string }) => void;
}) {
  const [reason, setReason] = useState<string>('MISSING_DATA');
  const [note, setNote] = useState('');
  const noteRequired = reason === 'OTHER';
  const formId = useId();

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="إشكال في بيانات الإدخال"
      subtitle={orderNumber}
      maxWidth="sm"
      footer={<Buttons onCancel={onClose} busy={busy} submitLabel="فتح الإشكال" formId={formId} />}
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ reason, note });
        }}
        className="space-y-3"
      >
        <p className="text-xs text-[var(--sys-muted-foreground)]">
          يعود الطلب إلى الطابور بتاريخه الأصلي، ولا يُحتسب إلغاءً عليك.
        </p>
        <Field label="نوع الإشكال">
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD_CLS}>
            {ISSUE_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={noteRequired ? 'التفاصيل (إلزامية)' : 'تفاصيل (اختياري)'}>
          <textarea
            required={noteRequired}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] text-sm focus:outline-none focus:border-[var(--sys-primary)]"
            placeholder="مثال: رقم الهاتف 8 أرقام فقط"
          />
        </Field>
      </form>
    </Modal>
  );
}

/**
 * DERIVED, NOT COPIED — AND NOW NOTHING IS WITHHELD.
 *
 * This was a fourth hand-written copy of the changeable fields, and the
 * copies had already drifted once — four of the ten reached the person
 * deciding under their English code names.
 *
 * Two were then held back for reasons that have both gone: the product had
 * no picker to choose it with, and `ProductPicker` now exists; the offer had
 * no way to be applied, and it has left the list rather than sit in a menu
 * promising something the apply path would refuse.
 *
 * So the list is the list. Adding a field to `CHANGEABLE_FIELDS` offers it
 * here, and a guard refuses one the apply path cannot carry out — which is
 * what kept the city, and then the offer, in this menu for months.
 */
export const CHANGE_FIELDS = CHANGEABLE_FIELDS.map((value) => ({
  value,
  label: CHANGE_FIELD_AR[value],
}));

export interface ChangeRequestValue {
  intent: ChangeIntent;
  /** EDIT only. */
  field: string;
  to: string;
  /**
   * EDIT of the count only: the line's NEW price for that count, typed by her, and the word that she checked it
   * («تأكدت من السعر»). The count never goes alone — the price is not carried over from the old count.
   */
  linePrice?: string;
  priceChecked?: boolean;
  /** POSTPONE only — yyyy-mm-dd. */
  postponeDate: string;
  /** CANCEL only — one of the structured reasons. */
  cancelReason: string;
  reason: string;
}

/**
 * THREE DOORS, NOT ONE.
 *
 * What the customer says on the phone after the order is confirmed is one
 * of three things: change something, cancel it, or not this week. The agent
 * had a door for the first and, once she had pressed «تأكيد», none at all
 * for the other two — her «ألغِ» and «تأجيل» buttons live on the queue
 * screen and are gone by then.
 *
 * So the three are chosen first, because they are three different
 * conversations and asking «which field?» of somebody cancelling an order
 * is the wrong first question. Each shows only what it needs, and the
 * reason — the sentence the decider actually reads — is common to all.
 *
 * WHAT IS IMPOSSIBLE IS NOT OFFERED. A parcel already with the courier
 * cannot be postponed: there is nothing left to hold back. `refusalFor`
 * says so — the same function the route refuses with, so the door and the
 * answer can never disagree — and the button is disabled with its sentence
 * beside it rather than failing two hours later in somebody's queue.
 */
export function ChangeRequestDialog({
  open,
  orderNumber,
  busy,
  handedToCourier = false,
  onOpenTrolley = false,
  appliesNow,
  mayChangePrice = false,
  productId,
  onClose,
  onSubmit,
}: {
  open: boolean;
  orderNumber: string;
  busy?: boolean;
  /** The order's product: a typed count with a visible offer of exactly that many pieces takes the offer's price by itself. */
  productId?: string | null;
  /**
   * On a trolley that has not been handed over (`onOpenTrolley`, the owner's ruling 4/11): none of the three is asked, the
   * server refuses each with the same sentence — so every button is greyed with it, and nothing can be sent.
   */
  onOpenTrolley?: boolean;
  /**
   * The courier has taken the parcel («إغلاق الشحنة — سُلّمت للشركة» was
   * pressed) — what that rules out is shown, not hidden. A printed waybill is
   * NOT this: until the press, cancelling and postponing are still ours.
   */
  handedToCourier?: boolean;
  /**
   * WHICH OF THE THREE WILL BE APPLIED AT ONCE (`orders.edit_confirmed`, 2/11) — per ask, because an edit is also stopped by a
   * printed waybill and a cancel or a postponement is not. The screen computes it with `editsNow`, from the same predicate the
   * server answers with; absent means «none», and the dialog says what it always said.
   */
  appliesNow?: Partial<Record<ChangeIntent, boolean>>;
  /**
   * Holds `orders.change_price`. A request that moves a figure (the price, the discount, the quantity, the product) is applied
   * at once only for somebody who holds it; the server leaves it for a decider otherwise, so the dialog must not promise it.
   */
  mayChangePrice?: boolean;
  onClose: () => void;
  onSubmit: (value: ChangeRequestValue) => void;
}) {
  const [intent, setIntent] = useState<ChangeIntent>('EDIT');
  const [field, setField] = useState<string>(CHANGE_FIELDS[0].value);
  const [to, setTo] = useState('');
  const [linePrice, setLinePrice] = useState('');
  const [priceChecked, setPriceChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelReason, setCancelReason] = useState<string>(PICKABLE_REJECTION_REASONS[0]);
  const [postponeDate, setPostponeDate] = useState(() =>
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const numeric = field === 'quantity' || field === 'discountAmount' || field === 'sellingPrice';
  /**
   * THE CATALOGUE, FOR THE OTHER FIELD THAT IS A CHOICE.
   *
   * «منتج آخر اختاره وكميته وسعره». A typed product name is the city's
   * bug again — the order takes an id — and a plain dropdown over a
   * hundred products on a phone is what the seller reported twice. One
   * hook, one fetch, the whole catalogue: see hooks/useProducts.
   */
  const { products, loading: productsLoading } = useProducts();
  /**
   * A COUNT WITH A VISIBLE OFFER TAKES ITS PRICE BY ITSELF (the owner, 7/12): the offer of exactly the typed count — the default
   * one if several; a hidden one never — and nothing to confirm. No such offer (or the product unknown): the price is typed and
   * «تأكدت من السعر» pressed.
   */
  const typedCount = field === 'quantity' && /^\d+$/.test(to.trim()) ? Number.parseInt(to.trim(), 10) : undefined;
  const offerForCount =
    typedCount !== undefined && productId
      ? adoptedOfferFor(products.find((p) => p.id === productId) as Parameters<typeof adoptedOfferFor>[0], typedCount)
      : undefined;
  const facts = { handedToCourier, onOpenTrolley };
  // On an open trolley the sentence is said once, below the buttons — not again as the postponement's.
  const blockedPostpone = onOpenTrolley ? null : refusalFor('POSTPONE', facts);
  const frozen = onOpenTrolley ? refusalFor(intent, facts) : null;
  /**
   * THE GOVERNORATES, FOR THE ONE FIELD THAT IS A CHOICE.
   *
   * «لازم تعطيه يختار المحافظات» — and it must be, because the delivery
   * fee is keyed on the region: a typed name is a request nobody can
   * carry out, which is how the city came to be refused with «عدّلها
   * يدوياً» every time.
   */
  const { regions, loading: regionsLoading } = useRegions();
  const formId = useId();
  /**
   * WILL WHAT SHE ASKS BE APPLIED AT ONCE? (`orders.edit_confirmed`, 2/11)
   *
   * The holder of the key, on her own order that is in no batch: yes, and the dialog says so instead of «يراجع المشرف الطلب». A
   * request that moves a figure only if she also holds the price key — the server leaves it for a decider otherwise and the
   * sentence after the press says so, but the dialog must not promise what it will not do.
   */
  const now = appliesNow?.[intent] === true && !(intent === 'EDIT' && touchesMoney({ [field]: 1 }) && !mayChangePrice);

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={now ? 'تعديل طلب مؤكد' : 'طلب على طلب مؤكد'}
      subtitle={orderNumber}
      maxWidth="sm"
      footer={
        <Buttons
          onCancel={onClose}
          busy={busy}
          disabled={!!frozen || (intent === 'EDIT' && !to.trim()) || (intent === 'EDIT' && field === 'quantity' && !offerForCount && !(linePrice.trim() && priceChecked))}
          submitLabel={now ? 'طبّق الآن' : 'إرسال الطلب'}
          formId={formId}
        />
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          // Enter in a field submits the form too: on an open trolley nothing is sent, whatever the button says.
          if (frozen) return;
          onSubmit({
            intent, field, to, postponeDate, cancelReason, reason,
            ...(intent === 'EDIT' && field === 'quantity'
              ? offerForCount
                ? { linePrice: String(offerForCount.sellingPrice), priceChecked: false }
                : { linePrice, priceChecked }
              : {}),
          });
        }}
        className="space-y-3"
      >
        {/* WHAT YOU ARE ASKING FOR — first, because it decides the rest. */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--sys-surface-strong)] p-0.5">
          {CHANGE_INTENTS.map((k) => {
            const blocked = refusalFor(k, facts);
            return (
              <button
                key={k}
                type="button"
                disabled={!!blocked}
                title={blocked ?? undefined}
                onClick={() => setIntent(k)}
                className={`min-h-11 md:min-h-9 rounded-md px-2 text-xs font-semibold transition disabled:opacity-40 ${
                  intent === k
                    ? 'bg-[var(--sys-card)] text-[var(--sys-primary)] shadow-raised'
                    : 'text-[var(--sys-muted-foreground)] hover:text-[var(--sys-foreground)]'
                }`}
              >
                {INTENT_AR[k]}
              </button>
            );
          })}
        </div>

        {frozen && (
          <p
            role="alert"
            className="text-xs text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/30 rounded-lg p-2"
          >
            {frozen}
          </p>
        )}
        {!frozen && handedToCourier && intent !== 'POSTPONE' && (
          <p className="text-xs text-[var(--sys-warning)] bg-[var(--sys-warning-soft)] border border-[var(--sys-warning)]/30 rounded-lg p-2">
            الطرد عند شركة الشحن — يُنفَّذ برسالةٍ إليهم بعد الموافقة، لا بتعديلٍ عندنا.
          </p>
        )}
        {blockedPostpone && (
          <p className="text-xs text-[var(--sys-muted-foreground)]">{blockedPostpone}</p>
        )}

        {!frozen && (
          <p className="text-xs text-[var(--sys-muted-foreground)]">
            {now
              ? 'الطلب لم يدخل دفعة شحن بعد — التغيير بينطبق فوراً وبيتسجّل باسمك مع السبب. بعد ما يدخل دفعة بيصير طلباً لمن يبتّ فيه.'
              : 'الطلب المؤكد للقراءة فقط. يراجع المشرف الطلب، ويتوقف تقدّم الطلب حتى صدور القرار.'}
          </p>
        )}

        {intent === 'EDIT' && (
          <>
            <Field label="الحقل المطلوب تعديله">
              <select value={field} onChange={(e) => setField(e.target.value)} className={FIELD_CLS}>
                {CHANGE_FIELDS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="القيمة الجديدة">
              {field === 'productId' ? (
                <ProductPicker
                  products={products}
                  value={to}
                  onChange={setTo}
                  disabled={productsLoading}
                  placeholder={productsLoading ? 'جارٍ تحميل المنتجات…' : 'ابحث بالاسم أو الرمز…'}
                />
              ) : field === 'regionId' ? (
                <select
                  required
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className={FIELD_CLS}
                  disabled={regionsLoading}
                >
                  <option value="">{regionsLoading ? 'جارٍ التحميل…' : '— اختر المحافظة —'}</option>
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  type={numeric ? 'number' : 'text'}
                  min={numeric ? 0 : undefined}
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    if (field === 'quantity') setPriceChecked(false);
                  }}
                  className={FIELD_CLS}
                  dir={field === 'customerPhone' || field === 'customerAltPhone' || numeric ? 'ltr' : undefined}
                />
              )}
            </Field>
            {/* Changing how many changes what is owed. Said here, because
                the person asking is on the phone with the customer and the
                amount is the next thing they will be asked — and said with
                the BASIS, because «يعيد الحساب» on its own does not tell her
                whether the piece price holds. It does: the stored total is
                divided by the quantity it was priced for and multiplied by
                the new one. The free piece, if there is one, stays free. */}
            {field === 'quantity' && offerForCount && (
              <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]" data-testid="quantity-offer">
                في عرض ظاهر لهالعدد — سعره <span dir="ltr">{offerForCount.sellingPrice}</span> بينحط لحاله.
              </p>
            )}
            {field === 'quantity' && !offerForCount && (
              <div className="space-y-2" data-testid="quantity-price">
                <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
                  ما في عرض ظاهر لهالعدد — اكتبي سعر السطر كاملاً للعدد الجديد وكبّسي «تأكدت من السعر».
                </p>
                <Field label="سعر السطر كاملاً للعدد الجديد">
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={linePrice}
                    onChange={(e) => {
                      setLinePrice(e.target.value);
                      setPriceChecked(false);
                    }}
                    className={FIELD_CLS}
                  />
                </Field>
                <Button type="button" variant="secondary" onClick={() => setPriceChecked(true)} disabled={!linePrice.trim() || priceChecked}>
                  {priceChecked ? 'السعر مؤكَّد' : 'تأكدت من السعر'}
                </Button>
              </div>
            )}
            {/* THE PRICE IS THE LINE'S TOTAL, NOT THE PRICE OF ONE UNIT —
                the order stores it that way. Saying it here is the whole
                difference between «سعر القطعة ستّون» and a discount nobody
                asked for, and the person asking is on the phone. */}
            {field === 'sellingPrice' && (
              <p className="text-xs leading-relaxed text-[var(--sys-muted-foreground)]">
                هذا سعر السطر كاملاً للكمية الحالية، لا سعر القطعة — ويعيد حساب المبلغ
                المطلوب عند التسليم وينعكس على الفاتورة.
              </p>
            )}
            {/* A different product is a different price. Said before the
                request is sent, because the approval applies both. */}
            {field === 'productId' && (
              <p className="text-xs leading-relaxed text-[var(--sys-muted-foreground)]">
                تغيير المنتج لا يغيّر السعر — إن كان سعر الجديد مختلفاً، ارفع طلباً آخر
                على السعر بعد الموافقة.
              </p>
            )}
          </>
        )}

        {intent === 'CANCEL' && (
          <Field label="سبب الإلغاء">
            {/* The taxonomy, picked by the person who heard it. The decider
                reads her sentence below; they should not also have to guess
                which of the eight she meant — the reports count this one. */}
            <select value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className={FIELD_CLS}>
              {PICKABLE_REJECTION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {REJECTION_REASON_AR[r] ?? r}
                </option>
              ))}
            </select>
          </Field>
        )}

        {intent === 'POSTPONE' && (
          <Field label="يُؤجَّل حتى">
            <input
              type="date"
              required
              min={today}
              value={postponeDate}
              onChange={(e) => setPostponeDate(e.target.value)}
              className={FIELD_CLS}
              dir="ltr"
            />
          </Field>
        )}

        <Field label={intent === 'EDIT' ? 'سبب التعديل' : 'ما قاله العميل'}>
          <textarea
            required
            minLength={5}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] text-sm focus:outline-none focus:border-[var(--sys-primary)]"
            placeholder={
              intent === 'EDIT'
                ? 'مثال: العميل أعطى عنواناً جديداً عند الاتصال'
                : intent === 'CANCEL'
                  ? 'مثال: العميل اشترى المنتج من مكان آخر'
                  : 'مثال: العميل مسافر ويعود يوم الأحد'
            }
          />
        </Field>
        {/* `required` cannot guard the picker — it is not an input — so the
            one rule covers all three: an EDIT with no new value is not a
            request, it is an empty queue entry somebody has to chase. The
            rule is on the submit button, in the dialog's footer. */}
      </form>
    </Modal>
  );
}

/**
 * The customer said no.
 *
 * Reasons are a fixed list, not free text, because "ألغى" in a hundred rows
 * tells nobody anything while "السعر مرتفع" repeated forty times is a price
 * decision waiting to be made.
 *
 * AND THE LIST IS NOT COPIED HERE ANY MORE. This was the THIRD copy of it —
 * the workflow held ten codes, `ConfirmationActions` held eight, and this
 * held eight in a different order with different words for two of them. The
 * comment above it said «the same one the server accepts», and it had already
 * stopped being that. A reason the server stores and no screen can spell
 * renders to an Arabic reader as a raw English constant.
 */
export const REJECT_REASONS = PICKABLE_REJECTION_REASONS.map((value) => ({
  value,
  label: REJECTION_REASON_AR[value] ?? value,
}));

/** Under the reasons, when the order has no attempt yet: why some are grey, in a line a finger can read. */
export const REJECT_NEEDS_CALL_LINE = 'يحتاج اتصالاً بالزبون أولاً — سجّل محاولة أو اختر سبباً لا يحتاج اتصالاً';
/** The same, for somebody whose role cannot record the attempt: pointing her at a button she does not have misleads. */
export const REJECT_NEEDS_CALL_LINE_NO_KEY = 'يحتاج اتصالاً بالزبون أولاً — اطلب من زميل مخوَّل تسجيل المحاولة أو اختر سبباً لا يحتاج اتصالاً';
/** The empty first choice when there is no attempt: no reason is picked for her, so a quick press closes nothing. */
export const REJECT_PICK_A_REASON = 'اختر السبب';

export function RejectDialog({
  open,
  orderNumber,
  busy,
  hasAttempt = true,
  canLogContact = true,
  onClose,
  onSubmit,
  title = 'إلغاء الطلب',
  lead = 'يُغلق الطلب ويعود المحجوز من بضاعته إلى المخزون. القرار يُسجَّل باسمك.',
}: {
  open: boolean;
  orderNumber: string;
  busy?: boolean;
  /** «إلغاء نهائي» on «قايمة الاسترجاع» names itself and says what else it does; everywhere else the defaults. */
  title?: string;
  lead?: string;
  /**
   * Does the order carry a contact attempt? Only the desk («طلباتي») knows, and only there is the rule in force;
   * every other caller leaves it out and every reason stays open. Without an attempt the reasons that need a word
   * with the customer are shut — see `NO_CONVERSATION_REJECTION_REASONS`.
   */
  hasAttempt?: boolean;
  /** Can the person record the attempt (`orders.contact_log`)? Only changes which line is drawn. */
  canLogContact?: boolean;
  onClose: () => void;
  onSubmit: (value: { rejectionReason: string; note: string }) => void;
}) {
  const [rejectionReason, setReason] = useState<string>(hasAttempt ? 'CUSTOMER_CHANGED_MIND' : '');
  const [note, setNote] = useState('');
  // The server demands a note of its own for OTHER; asking here saves a
  // round trip that ends in a red error.
  const noteRequired = rejectionReason === 'OTHER';
  const formId = useId();

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={title}
      subtitle={orderNumber}
      maxWidth="sm"
      footer={
        <Buttons onCancel={onClose} busy={busy} submitLabel="ألغِ الطلب" cancelLabel="تراجع" formId={formId} danger disabled={!rejectionReason} />
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          if (!rejectionReason) return;
          onSubmit({ rejectionReason, note });
        }}
        className="space-y-3"
      >
        <p className="text-xs text-[var(--sys-muted-foreground)]">{lead}</p>
        <Field label="السبب">
          <select value={rejectionReason} onChange={(e) => setReason(e.target.value)} className={FIELD_CLS}>
            {!hasAttempt && (
              <option value="" disabled>
                {REJECT_PICK_A_REASON}
              </option>
            )}
            {REJECT_REASONS.map((r) => (
              <option key={r.value} value={r.value} disabled={!hasAttempt && rejectionNeedsConversation(r.value)}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        {!hasAttempt && (
          <p className="text-xs text-[var(--sys-muted-foreground)]">
            {canLogContact ? REJECT_NEEDS_CALL_LINE : REJECT_NEEDS_CALL_LINE_NO_KEY}
          </p>
        )}
        <Field label={noteRequired ? 'التفاصيل (إلزامية)' : 'تفاصيل (اختياري)'}>
          <textarea
            required={noteRequired}
            minLength={noteRequired ? 5 : undefined}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={500}
            className={FIELD_CLS}
          />
        </Field>
      </form>
    </Modal>
  );
}
