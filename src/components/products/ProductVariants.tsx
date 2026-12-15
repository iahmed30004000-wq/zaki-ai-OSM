'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Select } from '@/components/ui/Input';
import { Rows } from '@/components/ui/Rows';
import { apiJson } from '@/lib/api-client';
import type { VariantShelf } from '@/lib/variant-shelf';
import { RiAddLine, RiCloseLine, RiInformationLine, RiPaletteLine } from '@remixicon/react';

/**
 * المقاسات والألوان — A PRODUCT'S OPTIONS AND ITS COMBINATIONS (the owner, 2026-11-18).
 *
 * The seller names the option types («المقاس»، «اللون») and their values; every combination is drawn below as a row
 * with its own price difference, its own counted stock and its own SKU, and may be switched off when it is not made
 * (no «XL · كحلي»). Saved through `PUT /api/products/[id]/variants`, which keeps a combination's id while it is edited
 * and archives — never deletes — one that leaves the list, because an order may name it.
 *
 * A product with no options is a product without variants and sells exactly as before.
 *
 * 22/11 (F1) — A STORE PLACED IN WAREHOUSES. A combination's count is a WAREHOUSE's there (W8a), so the screen asks
 * which warehouse was counted — the choices are the server's (`warehouses`, the list the count's own check accepts;
 * `defaultWarehouseId` = the one she keeps) — and each box holds what THAT warehouse has of the combination, with a
 * reason for a change. Without a warehouse the boxes are shut and the totals go back as they are, so a price, a SKU or
 * a name still saves. Under each box: where the pieces are («بلا مكان», «بالطريق» for a transfer's road — never mixed).
 * A store that is NOT placed: the screen and the request are the ones they were.
 *
 * 13/12 (the stock buckets, PR-4) — THE NUMBER IN THE BOX IS THE SHELF. «عالرف» is what a person standing at the shelf finds: the book
 * less the pieces that are off it (with the courier, or packed under a printed waybill). The book goes down only at delivery, so the
 * old «المخزون» counted the courier's pieces too — and a person who counted the shelf and typed it wrote them out of the books. The
 * figures come from `GET …/variants/stock` (`lib/variant-shelf.ts`), already computed — nothing is added up here: the box starts at
 * `onShelf`, the save sends it back as `onHandWas` (the basis the door checks), and the columns «محجوز · مشحون · متاح» are the
 * owner's buckets as the server read them. A placed store's box is the CHOSEN warehouse's shelf; the three columns are the store's.
 * When that door cannot answer, the count boxes of saved combinations are shut with a word saying why, and everything else (prices,
 * names, SKUs) still saves — a box we cannot start from is never guessed.
 */

interface Value {
  id: string;
  label: string;
  swatch: string | null;
}
interface Option {
  id: string;
  name: string;
  values: Value[];
}
interface Combo {
  id?: string;
  values: string[];
  label?: string;
  sku: string | null;
  priceDelta: number;
  onHand: number;
  held?: number;
  free?: number;
  status?: string;
  active?: boolean;
  /** A placed store only: where the pieces are (`warehouseId` null = «بلا مكان»; `inTransit` = on a transfer's road). */
  places?: Place[];
}
interface Place {
  warehouseId: string | null;
  onHand: number;
  inTransit?: boolean;
}
interface Warehouse {
  id: string;
  name: string;
}
interface ComboRow {
  values: string[];
  label: string;
  combo: Combo;
}

const newId = (p: string) => `${p}${Math.random().toString(36).slice(2, 8)}`;

function cartesian(options: Option[]): string[][] {
  if (options.length === 0) return [];
  return options.reduce<string[][]>((acc, o) => acc.flatMap((row) => o.values.map((v) => [...row, v.id])), [[]]);
}

const keyOf = (values: string[]) => JSON.stringify(values);
const blank = (values: string[]): Combo => ({ values, sku: null, priceDelta: 0, onHand: 0, active: true });

/** What one warehouse holds of a combination — a shelf place, never the road. */
const heldIn = (combo: Combo, warehouseId: string) =>
  combo.places?.find((p) => p.warehouseId === warehouseId && !p.inTransit)?.onHand ?? 0;

/** The server's shelf answer, or null when it is not one we can read — the card then keeps working with its count boxes shut. */
function shelfOf(answer: unknown): VariantShelf | null {
  const s = (answer as { shelf?: Partial<VariantShelf> | null } | null)?.shelf;
  if (!s || typeof s !== 'object' || !s.combinations || typeof s.combinations !== 'object') return null;
  return { combinations: s.combinations, warehouses: s.warehouses, gap: s.gap ?? null };
}

/**
 * What goes on the wire for a count box: what she typed as a whole number, never below 0 — except a box she did not touch, which goes back
 * exactly as it was loaded (a shelf reads negative when the book holds fewer pieces than the orders have taken off it, and a count fixes that).
 */
function wireOf(typed: number, was: number | undefined): number {
  const n = Math.trunc(Number(typed) || 0);
  return n === was ? n : Math.max(0, n);
}

/** A difference with its sign, in a word that survives right-to-left text: «+4» · «−6» · «0». */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${Math.abs(n)}` : '0');

/** One bucket's figure as the server read it; a dash where it has none (a combination not saved yet, or a read that failed). */
const bucket = (n: number | undefined) =>
  n === undefined ? <span className="text-[var(--sys-muted)]">—</span> : <span className="tabular-nums">{n}</span>;

/** «مخزن أ 4 · بلا مكان 2 · بالطريق 1» — the server's places, by name. */
function placesLine(combo: Combo, warehouses: readonly Warehouse[]): string {
  const parts = (combo.places ?? [])
    .filter((p) => p.onHand !== 0)
    .map((p) => {
      const name = p.inTransit
        ? 'بالطريق'
        : p.warehouseId === null
          ? 'بلا مكان'
          : (warehouses.find((w) => w.id === p.warehouseId)?.name ?? 'مخزن تاني');
      return `${name} ${p.onHand}`;
    });
  return parts.length > 0 ? parts.join(' · ') : 'ولا قطعة';
}

export function ProductVariants({
  productId,
  canManage,
  canChangePrice,
  currency,
}: {
  productId: string;
  canManage: boolean;
  canChangePrice: boolean;
  currency: string;
}) {
  const [options, setOptions] = useState<Option[]>([]);
  const [combos, setCombos] = useState<Map<string, Combo>>(new Map());
  // 13/12: what each saved combination's box held AS THE SCREEN LOADED IT is the server's shelf figure (`startOf`), sent back as `onHandWas` so the door can tell «touched» from «not touched» (F-21 · A-056).
  const [shelf, setShelf] = useState<VariantShelf | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // 22/11 (F1): a placed store only — null for any other, and then nothing below is drawn or sent.
  const [placed, setPlaced] = useState<{ warehouses: Warehouse[] } | null>(null);
  const [warehouseId, setWarehouseId] = useState('');
  const [reason, setReason] = useState('');
  // What was typed in a count box, by combination (both kinds of store). A box with nothing here is untouched and shows its starting figure.
  const [counted, setCounted] = useState<Map<string, number>>(new Map());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [v, shelfAnswer] = await Promise.all([
        apiJson<{
          options: Option[];
          combinations: Combo[];
          placed?: boolean;
          warehouses?: Warehouse[];
          defaultWarehouseId?: string | null;
        }>(`/api/products/${productId}/variants`),
        // The shelf figures ride a door of their own; a failed read is `null`, never a card that does not open.
        apiJson<unknown>(`/api/products/${productId}/variants/stock`).catch(() => null),
      ]);
      setShelf(shelfOf(shelfAnswer));
      // An answer without the two lists (an older server, a failed read) is a product without variants, never a crash.
      setOptions(Array.isArray(v?.options) ? v.options : []);
      const saved = Array.isArray(v?.combinations) ? v.combinations : [];
      setCombos(new Map(saved.map((c) => [keyOf(c.values), { ...c, active: c.status === 'ACTIVE' }])));
      setCounted(new Map());
      if (v?.placed === true) {
        const warehouses = Array.isArray(v.warehouses) ? v.warehouses : [];
        setPlaced({ warehouses });
        // The warehouse she was counting stays chosen after a save; otherwise the server's choice for her, or none.
        setWarehouseId((was) => (warehouses.some((w) => w.id === was) ? was : (v.defaultWarehouseId ?? '')));
        setReason('');
      } else {
        setPlaced(null);
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر التحميل' });
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Every combination the options make, each with what is saved for it — or a fresh row, active, with no stock.
  const rows = useMemo<ComboRow[]>(
    () =>
      cartesian(options).map((values) => ({
        values,
        label: options.map((o, i) => o.values.find((v) => v.id === values[i])?.label ?? '').join(' · '),
        combo: combos.get(keyOf(values)) ?? blank(values),
      })),
    [options, combos]
  );

  const setCombo = (values: string[], patch: Partial<Combo>) =>
    setCombos((m) => {
      const next = new Map(m);
      const k = keyOf(values);
      next.set(k, { ...(m.get(k) ?? blank(values)), ...patch });
      return next;
    });

  const setOption = (i: number, patch: Partial<Option>) => setOptions((os) => os.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const setValue = (i: number, k: number, patch: Partial<Value>) =>
    setOption(i, { values: options[i].values.map((v, j) => (j === k ? { ...v, ...patch } : v)) });

  /**
   * 13/12: THE SHELF FIGURE of a saved combination — the server's, already computed: the whole store's, or (a placed store with a
   * warehouse chosen) that warehouse's. A combination not saved yet has none, and neither has one the door could not read.
   */
  const figureOf = (r: ComboRow) => {
    if (!r.combo.id) return undefined;
    return placed && warehouseId ? shelf?.warehouses?.[warehouseId]?.[r.combo.id] : shelf?.combinations[r.combo.id];
  };
  /** The number a box starts at, and the basis of the save: the shelf. With no figure to read, the book as the old card showed it — and the box is shut. */
  const startOf = (r: ComboRow): number => {
    if (!r.combo.id) return 0;
    const f = figureOf(r);
    if (f) return f.onShelf;
    return placed && warehouseId ? heldIn(r.combo, warehouseId) : r.combo.onHand;
  };
  const countOf = (r: ComboRow) => counted.get(keyOf(r.values)) ?? startOf(r);
  /**
   * 13/12: a placed store's pieces off the shelf on orders that name NO warehouse — the server's figure. They are in no warehouse's count, so the door
   * does not take a count of that combination from here (`VARIANT_OFF_SHELF_NO_WAREHOUSE`): its box is shut and says why. Nothing is computed here.
   */
  const noWarehouseOf = (r: ComboRow) => (placed && r.combo.id ? shelf?.combinations[r.combo.id]?.noWarehouse ?? 0 : 0);
  /** A saved combination's box opens only when we know the figure it starts from (and the door would take its count); a new combination always starts at 0. */
  const canCount = (r: ComboRow) => !r.combo.id || (figureOf(r) !== undefined && noWarehouseOf(r) === 0);
  const bucketsOf = (r: ComboRow) => (r.combo.id ? shelf?.combinations[r.combo.id]?.buckets : undefined);
  /** A box that has no figure to start from — the door did not answer, or (a placed store, a warehouse chosen) did not know that warehouse: a box we cannot start from is never guessed. */
  const noShelf = rows.some((r) => r.combo.id && (!placed || warehouseId) && figureOf(r) === undefined);

  /**
   * 22/11 (F1): the placed store's PUT — the door's own shape (W8a). With a warehouse: each combination's number is what
   * THAT warehouse's shelf holds of it (13/12), with the warehouse and the reason. Without one: the totals as the server gave
   * them (a new combination: 0), so only the options, names, prices and SKUs change.
   */
  const placedBody = () =>
    JSON.stringify({
      options: options.map((o) => ({ ...o, name: o.name.trim(), values: o.values.map((v) => ({ ...v, label: v.label.trim() })) })),
      combinations: rows.map((r) => {
        const was = warehouseId && r.combo.id ? startOf(r) : undefined;
        return {
          values: r.values,
          sku: r.combo.sku || null,
          priceDelta: Number(r.combo.priceDelta) || 0,
          onHand: warehouseId ? wireOf(countOf(r), was) : r.combo.id ? r.combo.onHand : 0,
          ...(was !== undefined ? { onHandWas: was } : {}),
          active: r.combo.active !== false,
        };
      }),
      ...(warehouseId ? { warehouseId, reason: reason.trim() } : {}),
    });

  async function save() {
    setMsg(null);
    try {
      await apiJson(`/api/products/${productId}/variants`, {
        method: 'PUT',
        body: placed ? placedBody() : JSON.stringify({
          options: options.map((o) => ({ ...o, name: o.name.trim(), values: o.values.map((v) => ({ ...v, label: v.label.trim() })) })),
          combinations: rows.map((r) => {
            // F-21 (A-056): a saved row says what its box held when the screen loaded it, so the door can tell a typed count from an untouched one.
            const was = r.combo.id ? startOf(r) : undefined;
            return {
              values: r.values,
              sku: r.combo.sku || null,
              priceDelta: Number(r.combo.priceDelta) || 0,
              onHand: wireOf(countOf(r), was),
              ...(was !== undefined ? { onHandWas: was } : {}),
              active: r.combo.active !== false,
            };
          }),
        }),
      });
      setMsg({ ok: true, text: 'تم الحفظ' });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' });
      throw e;
    }
  }

  if (loading) return <p className="text-sm text-[var(--sys-muted-foreground)]">جارٍ التحميل…</p>;

  return (
    <div className="space-y-4">
      {options.length === 0 && (
        <p className="flex items-start gap-1.5 text-sm text-[var(--sys-muted-foreground)]">
          <RiInformationLine className="mt-0.5 h-4 w-4 shrink-0" />
          <span>هذا المنتج بلا مقاسات أو ألوان، ويُباع كما هو. أضف خيارًا (مثل «المقاس» أو «اللون») ليختار الزبون لكل قطعة.</span>
        </p>
      )}

      {options.map((o, i) => (
        <div key={o.id} className="rounded-lg border border-[var(--sys-border)] p-3 space-y-2">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input label="اسم الخيار" value={o.name} disabled={!canManage} maxLength={40} onChange={(e) => setOption(i, { name: e.target.value })} />
            </div>
            {canManage && (
              <IconButton label="احذف هذا الخيار" onClick={() => setOptions((os) => os.filter((_, j) => j !== i))}>
                <RiCloseLine className="h-4 w-4" />
              </IconButton>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {o.values.map((v, k) => (
              <div key={v.id} className="flex items-end gap-1">
                <div className="w-24">
                  <Input
                    aria-label={`قيمة ${k + 1} من ${o.name || 'الخيار'}`}
                    value={v.label}
                    maxLength={40}
                    disabled={!canManage}
                    onChange={(e) => setValue(i, k, { label: e.target.value })}
                  />
                </div>
                {/* The swatch: a colour value draws as a dot on the page; a value without one draws as text. */}
                <input
                  type="color"
                  aria-label={`لون ${v.label || 'القيمة'}`}
                  title="لون العيّنة (اختياري)"
                  className={`h-11 md:h-10 w-11 md:w-10 cursor-pointer rounded-md bg-transparent ${v.swatch ? '' : 'opacity-30'}`}
                  value={v.swatch ?? '#000000'}
                  disabled={!canManage}
                  onChange={(e) => setValue(i, k, { swatch: e.target.value })}
                />
                {canManage && v.swatch && (
                  <IconButton label={`بلا لون لـ ${v.label || 'القيمة'}`} onClick={() => setValue(i, k, { swatch: null })}>
                    <RiPaletteLine className="h-4 w-4" />
                  </IconButton>
                )}
                {canManage && (
                  <IconButton label={`احذف ${v.label || 'القيمة'}`} onClick={() => setOption(i, { values: o.values.filter((_, j) => j !== k) })}>
                    <RiCloseLine className="h-4 w-4" />
                  </IconButton>
                )}
              </div>
            ))}
            {canManage && o.values.length < 30 && (
              <Button variant="secondary" size="sm" onClick={() => setOption(i, { values: [...o.values, { id: newId('v'), label: '', swatch: null }] })}>
                <RiAddLine className="h-4 w-4" /> قيمة
              </Button>
            )}
          </div>
        </div>
      ))}

      {canManage && options.length < 3 && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setOptions((os) => [...os, { id: newId('o'), name: os.length === 0 ? 'المقاس' : os.length === 1 ? 'اللون' : '', values: [{ id: newId('v'), label: '', swatch: null }] }])
          }
        >
          <RiAddLine className="h-4 w-4" /> أضف خيارًا
        </Button>
      )}

      {rows.length > 0 && (
        <>
          {placed && canManage && (
            // 22/11 (F1): which warehouse was counted — only the ones the server says she may count in.
            <div className="space-y-2">
              {placed.warehouses.length === 0 ? (
                <p className="text-sm text-[var(--sys-destructive)]">
                  هالمتجر موزّع على مخازن، وما إلك وصول على ولا مخزن منها. بتقدر تغيّر الأسعار والأسماء، والعدّ بيعمله أمين المخزن.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Select
                    label="المخزن اللي عدّيته"
                    value={warehouseId}
                    onChange={(e) => {
                      setWarehouseId(e.target.value);
                      setCounted(new Map());
                    }}
                    options={[
                      { value: '', label: 'بلا عدّ — أسعار وأسماء بس' },
                      ...placed.warehouses.map((w) => ({ value: w.id, label: w.name })),
                    ]}
                  />
                  {warehouseId && (
                    <Input label="سبب العدّ" value={reason} maxLength={300} placeholder="مثال: جرد آخر الشهر" onChange={(e) => setReason(e.target.value)} />
                  )}
                </div>
              )}
            </div>
          )}
          <Rows<ComboRow>
            rows={rows}
            keyOf={(r) => keyOf(r.values)}
            columns={[
              { key: 'label', label: 'التركيبة', primary: true, render: (r) => <span className="font-bold">{r.label}</span> },
              {
                key: 'active',
                // 13/12: «متاح» is now the free-stock column beside it, so the switch says what it does.
                label: 'للبيع',
                render: (r) => (
                  <Checkbox
                    aria-label={`${r.label} متاحة للبيع`}
                    checked={r.combo.active !== false}
                    disabled={!canManage}
                    onChange={(checked) => setCombo(r.values, { active: checked })}
                  />
                ),
              },
              {
                key: 'delta',
                label: `فرق السعر (${currency})`,
                render: (r) => (
                  <Input
                    type="number"
                    step="any"
                    aria-label={`فرق سعر ${r.label}`}
                    value={r.combo.priceDelta}
                    disabled={!canManage || !canChangePrice}
                    onChange={(e) => setCombo(r.values, { priceDelta: e.target.value === '' ? 0 : Number(e.target.value) })}
                  />
                ),
              },
              {
                key: 'onHand',
                label: 'عالرف',
                render: (r) =>
                  placed ? (
                    // 22/11 (F1): a placed store — the chosen warehouse's shelf, and under it where every piece is.
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          aria-label={`عدد ${r.label} بالمخزن`}
                          value={countOf(r)}
                          disabled={!canManage || !warehouseId || !canCount(r)}
                          onChange={(e) =>
                            setCounted((m) => new Map(m).set(keyOf(r.values), e.target.value === '' ? 0 : Number(e.target.value)))
                          }
                        />
                        {r.combo.free !== undefined && r.combo.free <= 0 && r.combo.active !== false && (
                          <span className="text-sm font-bold text-[var(--sys-destructive)]">نفدت</span>
                        )}
                      </div>
                      <p className="text-note text-[var(--sys-muted-foreground)]">
                        الكل {r.combo.onHand}: {placesLine(r.combo, placed.warehouses)}
                      </p>
                      {noWarehouseOf(r) > 0 && (
                        <p className="text-note text-[var(--sys-destructive)]">
                          فيه <bdi className="tabular-nums">{noWarehouseOf(r)}</bdi> قطعة طالعة بطلبات ما إلها مخزن، فما بنقدر نضيفها لعدّ مخزن — عدّو من «ورقة الجرد».
                        </p>
                      )}
                    </div>
                  ) : (
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      aria-label={`مخزون ${r.label}`}
                      value={countOf(r)}
                      disabled={!canManage || !canCount(r)}
                      onChange={(e) =>
                        setCounted((m) => new Map(m).set(keyOf(r.values), e.target.value === '' ? 0 : Number(e.target.value)))
                      }
                    />
                    {r.combo.free !== undefined && r.combo.free <= 0 && r.combo.active !== false && (
                      <span className="text-sm font-bold text-[var(--sys-destructive)]">نفدت</span>
                    )}
                  </div>
                  ),
              },
              // 13/12: the owner's buckets of the combination, as the server read them — the three are the store's, whichever warehouse is chosen.
              { key: 'booked', label: 'محجوز', align: 'end', render: (r) => bucket(bucketsOf(r)?.booked) },
              {
                key: 'shipped',
                label: 'مشحون',
                align: 'end',
                render: (r) => {
                  const b = bucketsOf(r);
                  return (
                    <div className="space-y-0.5">
                      {bucket(b?.shipped.total)}
                      {b && b.shipped.comingBack > 0 && <p className="text-note text-[var(--sys-muted-foreground)]">منها راجع {b.shipped.comingBack}</p>}
                    </div>
                  );
                },
              },
              { key: 'free', label: 'متاح', align: 'end', render: (r) => bucket(bucketsOf(r)?.free) },
              {
                key: 'sku',
                label: 'SKU',
                render: (r) => (
                  <Input
                    aria-label={`SKU ${r.label}`}
                    value={r.combo.sku ?? ''}
                    maxLength={80}
                    disabled={!canManage}
                    onChange={(e) => setCombo(r.values, { sku: e.target.value })}
                  />
                ),
              },
            ]}
          />
          {noShelf && (
            // 13/12: the door that says what is on the shelf did not answer — a box we cannot start from is never guessed.
            <p role="status" className="flex items-start gap-1.5 text-sm text-[var(--sys-destructive)]">
              <RiInformationLine className="mt-0.5 h-4 w-4 shrink-0" />
              <span>تعذّر تحميل أرقام الرف هالمرة، فخانات العدد مقفولة. بتقدر تحفظ الأسعار والأسماء والـSKU، ولتعدّ أعد تحميل الصفحة.</span>
            </p>
          )}
          {shelf?.gap && (
            // 13/12: the colours do not add up to the product's batches — the difference, by the owner's buckets, so nobody has to subtract.
            <p className="flex items-start gap-1.5 text-sm text-[var(--sys-muted-foreground)]">
              <RiInformationLine className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                فرق الألوان عن دفعات المنتج (الدفعات ناقص مجموع الألوان): الكل <bdi className="tabular-nums">{signed(shelf.gap.owned)}</bdi> · بالمستودع{' '}
                <bdi className="tabular-nums">{signed(shelf.gap.inWarehouse)}</bdi> · متاح <bdi className="tabular-nums">{signed(shelf.gap.free)}</bdi> · محجوز{' '}
                <bdi className="tabular-nums">{signed(shelf.gap.booked)}</bdi> · مشحون <bdi className="tabular-nums">{signed(shelf.gap.shipped.total)}</bdi>. الجرد من «ورقة الجرد» هو اللي بيصلّحه.
              </span>
            </p>
          )}
          {placed && (
            <p className="text-sm text-[var(--sys-muted-foreground)]">
              هالمتجر موزّع على مخازن: كل خانة عدد هي اللي لقيتيه على رف المخزن اللي اخترته (من غير اللي مع الشحن والمغلّف). تغيير عدد بدّو سبب. «بلا مكان» قطع ما انعدّت بمخزن لسا، و«بالطريق» قطع بنقل ما وصل. «محجوز» و«مشحون» و«متاح» للمتجر كله.
            </p>
          )}
          <p className="text-sm text-[var(--sys-muted-foreground)]">
            فرق السعر يُضاف على سعر العرض لكل قطعة من هذه التركيبة (القطع المجانية أيضًا). «عالرف» هو اللي بتلاقيه على الرف فعلاً لهذه التركيبة؛ القطع اللي مع شركة الشحن أو المغلّفة تحت اسم طلب بتضل بدفاتر المخزون لحد التسليم وما بتنعدّ هون. «محجوز» طلبات مؤكدة لسا بالمبنى، و«مشحون» مع الشركة، و«متاح» اللي بيتحجز لطلب جديد.
          </p>
        </>
      )}

      {canManage && (
        <div className="flex items-center gap-3">
          <Button onClick={save}>حفظ المقاسات والألوان</Button>
          {msg && <span className={`text-sm ${msg.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg.text}</span>}
        </div>
      )}
      {!canManage && msg && <p className="text-sm text-[var(--sys-destructive)]">{msg.text}</p>}
    </div>
  );
}
