'use client';

import React, { useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { blurOnWheel } from '@/lib/blur-on-wheel';
import { ORIGIN } from '@/lib/batch-grade';
import { ReceiveColours, receivedOf, useReceiveColours } from '@/components/inventory/ReceiveColours';

/**
 * «استلام» — PUT BOUGHT STOCK IN, FROM THE CARD THAT SAYS IT IS RUNNING OUT.
 *
 * This used to be the whole of its own screen (`/inventory/receiving`): a
 * second list of the same products, read from the same `/api/inventory`, whose
 * only feature was this form. It lives on the balances card now — the place
 * you see «قارب على الانتهاء» is the place you act on it.
 *
 * Received units open a batch, because a batch is where units actually live:
 * on-hand is the sum of batch remainders, and anything that writes only a
 * ledger line leaves the shipment screen reporting a shortage for stock you
 * just entered. The cost you type is the cost of THIS delivery and stays
 * with its own batch, so receiving at a new price never rewrites the old
 * cost of goods.
 *
 * Only a product you BUY ready comes in through here. What you make comes in
 * through a production run, where its costs are broken down; the server
 * refuses the other way round (`WRONG_DOOR`) after the quantity was typed, so
 * the caller does not offer this dialog for a made product at all.
 */

export interface ReceiveProduct {
  id: string;
  name: string;
  remaining: number;
  /**
   * The newest costed price, or null when this product has never been costed. ABSENT (undefined) for a caller without
   * `costs.view`: the number is not shown and no claim is made about it — a blank is still the server's decision.
   */
  lastUnitCost?: number | null;
  /** Colours or sizes: the quantity is then filled colour by colour (`ReceiveColours`, 20/12). Absent: one box, as always. */
  hasOptions?: boolean;
}

/**
 * WHERE THE GOODS LANDED — for a store placed in warehouses only (the warehouse plan, W2c).
 *
 * The receive door REQUIRES a warehouse for a placed store (`warehouse-intake.intakePlace`, 400 `WAREHOUSE_REQUIRED`), so
 * the dialog asks for one: the warehouses the server says this person may receive into (`mayReceive` — the same reach
 * rule the door checks). One of them is chosen for her when there is only one. None at all: the dialog says why and does
 * not send. ABSENT (undefined) for a store that is not placed — the dialog and the body it posts are today's, byte for byte.
 */
export interface ReceiveWarehouse {
  id: string;
  name: string;
}

export function ReceiveDialog({
  product,
  onClose,
  onSaved,
  warehouses,
}: {
  product: ReceiveProduct;
  onClose: () => void;
  onSaved: (message: string) => void;
  warehouses?: readonly ReceiveWarehouse[];
}) {
  const [warehouseId, setWarehouseId] = useState(warehouses?.length === 1 ? warehouses[0].id : '');
  const noWarehouse = warehouses !== undefined && warehouses.length === 0;
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [zeroReason, setZeroReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { colours, retry } = useReceiveColours(product.id, product.hasOptions === true);
  const [typed, setTyped] = useState<Record<string, string>>({});
  // A product whose colours are all switched off has no rows: it is received with one number, like any other.
  const table = colours !== null && !(Array.isArray(colours) && colours.length === 0);
  const received = Array.isArray(colours) && table ? receivedOf(colours, typed) : null;

  return (
    <Modal isOpen onClose={onClose} title={`استلام بضاعة — ${product.name}`} dirty={!saving && Object.values(typed).some((v) => v.trim() !== '')}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError(null);
          try {
            await apiJson('/api/inventory', {
              method: 'POST',
              body: JSON.stringify({
                action: 'receive',
                productId: product.id,
                quantity: received ? received.total : Number(quantity),
                ...(received ? { variants: received.lines } : {}),
                // A BLANK IS A BLANK. Sending 0 for an empty field is how
                // this screen used to open batches at zero cost, and every
                // unit sold out of one reads as pure profit for ever. The
                // server decides what an empty price means — carry the last
                // one forward, or refuse.
                unitCost: unitCost === '' ? undefined : Number(unitCost),
                zeroCostReason: zeroReason.trim() || null,
                note: note.trim() || null,
                ...(warehouses ? { warehouseId } : {}),
              }),
            });
            onSaved(`أُضيفت ${received ? received.total : quantity} وحدة إلى ${product.name}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'تعذر الاستلام');
            // A colour switched off meanwhile is refused by the door: the rows are read again, what was typed stays.
            if (received) retry();
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-3"
      >
        <Card plain padding="sm">
        <p className="text-sm text-[var(--sys-foreground)] tabular-nums">
          الرصيد الحالي: <b>{product.remaining}</b> وحدة
        </p>
        </Card>

        {warehouses &&
          (noWarehouse ? (
            <p className="text-sm text-[var(--sys-destructive)]">
              هالمتجر موزّع على مخازن، وما إلك وصول على ولا مخزن منها. الاستلام بيعمله أمين المخزن اللي دخلت عليه البضاعة.
            </p>
          ) : (
            <Select
              label="المخزن اللي دخلت عليه البضاعة"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              required
              options={[
                ...(warehouses.length === 1 ? [] : [{ value: '', label: 'اختار المخزن' }]),
                ...warehouses.map((w) => ({ value: w.id, label: w.name })),
              ]}
            />
          ))}

        {colours !== null && table ? (
          <ReceiveColours
            state={colours}
            retry={retry}
            typed={typed}
            onType={(id, value) => setTyped((t) => ({ ...t, [id]: value }))}
            place={warehouses ? warehouseId : undefined}
          />
        ) : (
          <label className="block">
            <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">الكمية المستلمة</span>
            <input
              onWheel={blurOnWheel}
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              autoFocus
              className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
              dir="ltr"
            />
          </label>
        )}

        {/*
          NOT «(اختياري)» ANY MORE.
          For a bought product this is the only place its cost is recorded —
          the product row holds `basePrice`, which is what we SELL it for.
          A blank used to become a zero, and a zero-cost batch reports every
          unit sold out of it as pure profit, for ever, with no later
          correction. What a blank means is now the server's decision, and
          the line below says which of the two it will be.
        */}
        <label className="block">
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">
            تكلفة الوحدة في هذه الدفعة {product.lastUnitCost === null && <b className="text-[var(--sys-destructive)]">(مطلوبة)</b>}
          </span>
          <input
            onWheel={blurOnWheel}
            type="number"
            min="0"
            step="0.001"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder={typeof product.lastUnitCost === 'number' ? String(product.lastUnitCost) : product.lastUnitCost === undefined ? 'اتركها فارغة أو اكتب الكلفة' : 'اكتب الكلفة'}
            required={product.lastUnitCost === null}
            className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
            dir="ltr"
          />
          <span className="block text-note text-[var(--sys-muted)] mt-1">
            {product.lastUnitCost === undefined ? (
              <>تُفتح دفعة جديدة بهذه التكلفة، فلا تتأثر تكلفة البضاعة القديمة. واتركها فارغةً لتدخل بكلفة آخر دفعة إن وُجدت، وإلا طلب منك النظام كتابتها.</>
            ) : product.lastUnitCost !== null ? (
              <>تُفتح دفعة جديدة بهذه التكلفة، فلا تتأثر تكلفة البضاعة القديمة. واتركها فارغةً لتدخل بكلفة آخر دفعة ({product.lastUnitCost}).</>
            ) : (
              <>لم تُسعَّر هذه البضاعة من قبل، فلا كلفةَ تُبنى عليها. تركُها فارغةً يُدخلها بصفر فيظهر كلُّ ما يُباع منها ربحاً صافياً.</>
            )}
          </span>
        </label>

        {/* A free sample is real, so the door is not shut — it asks for a sentence. */}
        {unitCost.trim() === '0' && (
          <label className="block">
            <span className="block text-note font-medium text-[var(--sys-destructive)] mb-1">
              كلفتُها صفر — لماذا؟
            </span>
            <input
              value={zeroReason}
              onChange={(e) => setZeroReason(e.target.value)}
              placeholder="مثال: عيّنة مجّانية من المورّد"
              required
              className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-destructive-border)] text-sm"
            />
          </label>
        )}

        <label className="block">
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">ملاحظة</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثال: وصلت من المورّد"
            className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
          />
        </label>

        {/* Where what you receive shows up afterwards — in the SAME words the
            production screen uses (`ORIGIN.RECEIVED.why`), because two screens
            explaining one fact in two wordings is how a reader learns to trust
            neither. */}
        <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
          كل استلام يفتح دفعةً باسمه، وتظهر في «تشغيلات الإنتاج» موسومةً بأنها استلام لا تشغيلة: {ORIGIN.RECEIVED.why}
        </p>

        {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}

        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" disabled={saving || noWarehouse || (warehouses !== undefined && !warehouseId) || (table && (!received || received.bad || received.total === 0))}>
            {saving ? 'جارٍ الاستلام…' : 'استلام'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
