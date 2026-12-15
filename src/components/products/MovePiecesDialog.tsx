'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RiArrowGoBackLine, RiLoader4Line } from '@remixicon/react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { apiJson } from '@/lib/api-client';

/**
 * THE OWNER MOVES FREE PIECES FROM THIS PRODUCT TO ANOTHER, COLOUR BY COLOUR (the owner, 13/12).
 *
 * «بنقل قطعو لـYUVA 2 بألوانها الحقيقية، بنقلة صريحة وبسبب.» — the screen of `POST /api/products/[id]/move-pieces`. It computes
 * NOTHING: every figure it prints (what is free, what a move costs, how much the unit cost was rounded) is the server's, and the
 * counterpart of each colour is the server's own match (option id and value id — never the label). What it adds is the order of
 * the steps: choose the product, the warehouse (a placed store), the pieces and the reason → «راجع النقلة» carries the WHOLE move
 * out on the server and rolls it back (the cost and every refusal, written nowhere) → «انقل هلأ» is the real one, with a key the
 * server remembers, so a press that was sent twice is one move. Any change after the review takes the review away.
 *
 * Only free pieces move (متاح): what an order holds, what is with the courier and a parcel coming back that nobody has counted are
 * not on the shelf. The undo is a move the other way through this same door — the pieces come back only if they are still free.
 */

interface Candidate {
  id: string;
  name: string;
  hasOptions: boolean;
}
interface PreviewVariant {
  id: string;
  label: string;
  status: string;
  onHand: number;
  free: number;
  suggestedToVariantId: string | null;
}
interface Preview {
  to: Candidate;
  compatible: boolean;
  warehouseId: string | null;
  free: number;
  variants: PreviewVariant[];
  toVariants: { id: string; label: string; status: string }[];
}
interface Info {
  placed: boolean;
  warehouses: { id: string; name: string }[];
  from: Candidate;
  candidates: Candidate[];
  preview: Preview | null;
  needsWarehouse?: boolean;
}
interface Told {
  moveId: string;
  dryRun: boolean;
  units: number;
  fromReturnBatch: number;
  warehouseId: string | null;
  from: { id: string; name: string };
  to: { id: string; name: string };
  lines: { fromVariantId: string | null; toVariantId: string | null; fromLabel: string | null; toLabel: string | null; quantity: number }[];
  costOut?: number;
  costIn?: number;
  unitCost?: number;
  roundingGap?: number;
}
interface Line {
  fromVariantId: string | null;
  toVariantId: string | null;
  quantity: number;
}

const ONE = '*';
const JSON_HEADERS = { 'Content-Type': 'application/json' };
// A move holds its locks for up to 30 seconds on the server: the browser waits a little longer than that, never less.
const MOVE_WAIT_MS = 40_000;

const newKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const wordsOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function MovePiecesDialog({ productId, onClose, onMoved }: { productId: string; onClose: () => void; onMoved: () => void }) {
  const [fromId, setFromId] = useState(productId);
  const [toId, setToId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  // What the door answered, with the address it answered for: an answer for another address is not shown (the undo changes the
  // product, the person changes the target or the warehouse) — so nothing needs clearing by hand, and a late answer cannot land.
  const [loadedInfo, setLoadedInfo] = useState<{ at: string; info: Info } | null>(null);
  const [loadedPreview, setLoadedPreview] = useState<{ at: string; preview: Preview | null } | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [prefill, setPrefill] = useState<Line[] | null>(null);
  const [review, setReview] = useState<Told | null>(null);
  const [done, setDone] = useState<Told | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(newKey);

  const base = `/api/products/${fromId}/move-pieces`;
  /** Anything the person changes takes the review away and starts a new key (a different body under the old key would be refused). */
  const touch = () => {
    setReview(null);
    setError(null);
    setKey(newKey());
  };

  useEffect(() => {
    let live = true;
    apiJson<Info>(base)
      .then((d) => live && setLoadedInfo({ at: base, info: d }))
      .catch((e) => live && setError(wordsOf(e, 'تعذّر تحميل المنتجات')));
    return () => {
      live = false;
    };
  }, [base]);
  const info = loadedInfo?.at === base ? loadedInfo.info : null;

  const placed = info?.placed ?? false;
  const mustPickWarehouse = placed && !warehouseId;
  const previewAt = toId && !mustPickWarehouse ? `${base}?${new URLSearchParams({ to: toId, ...(warehouseId ? { warehouse: warehouseId } : {}) })}` : null;
  useEffect(() => {
    if (!previewAt) return;
    let live = true;
    apiJson<Info>(previewAt)
      .then((d) => {
        if (!live) return;
        setLoadedPreview({ at: previewAt, preview: d.preview });
        const typed: Record<string, string> = {};
        const chosen: Record<string, string> = {};
        for (const l of prefill ?? []) {
          // Two lines of the move that ended in one colour come back as ONE row of the undo: the pieces add up, none is dropped.
          const row = l.fromVariantId ?? ONE;
          typed[row] = String(Number(typed[row] ?? 0) + l.quantity);
          if (l.fromVariantId && l.toVariantId) chosen[l.fromVariantId] = l.toVariantId;
        }
        setQty(typed);
        setPick(chosen);
        setChanging({});
        setPrefill(null);
      })
      .catch((e) => live && setError(wordsOf(e, 'تعذّر قراءة المتاح')));
    return () => {
      live = false;
    };
    // `prefill` is read once, when the preview arrives: the undo sets it together with the products.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewAt]);
  const preview = previewAt && loadedPreview?.at === previewAt ? loadedPreview.preview : null;

  const hasOptions = info?.from.hasOptions ?? false;
  const lines = useMemo<Line[]>(() => {
    if (!preview) return [];
    if (!hasOptions) {
      const n = Number(qty[ONE]);
      return Number.isInteger(n) && n > 0 ? [{ fromVariantId: null, toVariantId: null, quantity: n }] : [];
    }
    return preview.variants.flatMap((v) => {
      const n = Number(qty[v.id]);
      return Number.isInteger(n) && n > 0 ? [{ fromVariantId: v.id, toVariantId: pick[v.id] || v.suggestedToVariantId, quantity: n }] : [];
    });
  }, [preview, hasOptions, qty, pick]);
  const typedUnits = lines.reduce((s, l) => s + l.quantity, 0);
  const ready = Boolean(preview?.compatible) && lines.length > 0 && reason.trim().length >= 3;

  const send = async (dryRun: boolean): Promise<Told> =>
    apiJson<Told>(base, {
      method: 'POST',
      headers: dryRun ? JSON_HEADERS : { ...JSON_HEADERS, 'Idempotency-Key': key },
      body: JSON.stringify({ toProductId: toId, warehouseId: warehouseId || null, reason: reason.trim(), orderNumber: orderNumber.trim() || null, lines, ...(dryRun ? { dryRun: true } : {}) }),
      timeoutMs: MOVE_WAIT_MS,
    });
  const run = async (dryRun: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const told = await send(dryRun);
      if (dryRun) setReview(told);
      else setDone(told);
    } catch (e) {
      setError(wordsOf(e, 'تعذّرت النقلة'));
    } finally {
      setBusy(false);
    }
  };

  const undo = () => {
    if (!done) return;
    // The same pieces, the other way: from the product that holds them now, colour for colour.
    setPrefill(done.lines.map((l) => ({ fromVariantId: l.toVariantId, toVariantId: l.fromVariantId, quantity: l.quantity })));
    setFromId(done.to.id);
    setToId(done.from.id);
    setWarehouseId(done.warehouseId ?? '');
    setReason('');
    setOrderNumber('');
    setReview(null);
    setDone(null);
    setError(null);
    setKey(newKey());
  };

  const close = () => {
    onClose();
    if (done) onMoved();
  };

  const targets = (info?.candidates ?? []).filter((c) => c.hasOptions === hasOptions);
  const money = (n: number | undefined) => (n === undefined ? null : plain(n));

  return (
    <Modal isOpen onClose={close} title="نقل قطع لمنتج تاني" maxWidth="2xl">
      <div className="space-y-3" data-testid="move-pieces">
        {done ? (
          <div className="space-y-3" data-testid="move-done">
            <p className="rounded-lg bg-[var(--sys-success-soft)] px-3 py-2 text-sm text-[var(--sys-success)]">
              تمّ النقل: {done.units} قطعة من «{done.from.name}» لـ«{done.to.name}». رقم النقلة {done.moveId.slice(0, 8)} — مكتوب بسجل المخزون.
            </p>
            <ul className="space-y-1 text-sm text-[var(--sys-foreground)]">
              {done.lines.map((l, i) => (
                <li key={i}>
                  {l.fromLabel ? `${l.fromLabel} ← ${l.toLabel}` : 'القطع'}: {l.quantity}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--sys-border)] pt-2">
              <Button type="button" size="sm" variant="secondary" onClick={undo}>
                <RiArrowGoBackLine className="icon-mirror h-4 w-4" aria-hidden />
                تراجع عن النقلة
              </Button>
              <Button type="button" size="sm" onClick={close}>
                تمام
              </Button>
            </div>
            <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
              التراجع نقلة تانية بالاتجاه المعاكس من نفس الباب: القطع بترجع بس لو لسا متاحة (ما انحجزت لطلب ولا انشحنت).
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-[var(--sys-foreground)]">
              بتنقل قطع <b>متاحة</b> بس. المحجوز لطلبات والمشحون (مع المندوب) والراجع اللي لسا ما انستلم ما بينتقلوا. القطع بتوصل المنتج التاني
              بألوانها الحقيقية وكلفتها بتنتقل معها، وكل نقلة بتنكتب بالسجل بسببها.
            </p>

            {info === null ? (
              <p className="inline-flex items-center gap-2 text-note text-[var(--sys-muted-foreground)]">
                <RiLoader4Line className="h-4 w-4 animate-spin" aria-hidden />
                جارٍ تحميل المنتجات…
              </p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label={`انقل من «${info.from.name}» إلى`}
                    value={toId}
                    onChange={(e) => {
                      setToId(e.target.value);
                      touch();
                    }}
                    options={[{ value: '', label: 'اختار المنتج' }, ...targets.map((c) => ({ value: c.id, label: c.name }))]}
                  />
                  {placed && (
                    <Select
                      label="من مخزن"
                      value={warehouseId}
                      onChange={(e) => {
                        setWarehouseId(e.target.value);
                        touch();
                      }}
                      options={[{ value: '', label: 'اختار المخزن' }, ...info.warehouses.map((w) => ({ value: w.id, label: w.name }))]}
                    />
                  )}
                </div>
                {targets.length === 0 && (
                  <p className="text-note leading-relaxed text-[var(--sys-warning)]">
                    ما في منتج تاني {hasOptions ? 'بألوان أو مقاسات' : 'بلا ألوان ولا مقاسات'} بهالمتجر — النقل بين منتجين بنفس نوع الخيارات بس.
                  </p>
                )}

                {preview && !preview.compatible && (
                  <p className="text-note leading-relaxed text-[var(--sys-warning)]">أحد المنتجين بألوان والتاني بلا — ما بينقل قطع بينهم. وحّد خياراتهم أول.</p>
                )}

                {preview?.compatible && (
                  <div className="space-y-2" data-testid="move-rows">
                    <p className="text-sm text-[var(--sys-heading)]">
                      المتاح للنقل{placed ? ' بهالمخزن' : ''}: <b dir="ltr">{preview.free}</b>
                    </p>
                    {hasOptions ? (
                      <ul className="divide-y divide-[var(--sys-border)] rounded-lg border border-[var(--sys-border)]">
                        {preview.variants.map((v) => {
                          const target = pick[v.id] || v.suggestedToVariantId || '';
                          const choosing = changing[v.id] || !v.suggestedToVariantId;
                          return (
                            <li key={v.id} className="flex flex-wrap items-end gap-2 px-3 py-2">
                              <div className="min-w-[140px] flex-1">
                                <p className="text-sm text-[var(--sys-heading)]">{v.label}</p>
                                <p className="text-note text-[var(--sys-muted-foreground)]">
                                  متاح <span dir="ltr">{v.free}</span>
                                </p>
                              </div>
                              {choosing ? (
                                <Select
                                  label={`مقابله بـ«${preview.to.name}»`}
                                  value={target}
                                  onChange={(e) => {
                                    setPick((p) => ({ ...p, [v.id]: e.target.value }));
                                    touch();
                                  }}
                                  options={[
                                    { value: '', label: 'اختار المقابل' },
                                    ...preview.toVariants.filter((t) => t.status === 'ACTIVE').map((t) => ({ value: t.id, label: t.label })),
                                  ]}
                                  className="min-w-[160px]"
                                />
                              ) : (
                                <div className="min-w-[120px] text-note text-[var(--sys-muted-foreground)]">
                                  ← {preview.toVariants.find((t) => t.id === target)?.label}{' '}
                                  <Button type="button" variant="quiet" size="sm" onClick={() => setChanging((c) => ({ ...c, [v.id]: true }))}>
                                    غيّر
                                  </Button>
                                </div>
                              )}
                              <Input
                                label="الكمّية"
                                type="number"
                                min={0}
                                max={v.free}
                                inputMode="numeric"
                                dir="ltr"
                                value={qty[v.id] ?? ''}
                                onChange={(e) => {
                                  setQty((q) => ({ ...q, [v.id]: e.target.value }));
                                  touch();
                                }}
                                className="w-24"
                              />
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <Input
                        label="الكمّية"
                        type="number"
                        min={0}
                        max={preview.free}
                        inputMode="numeric"
                        dir="ltr"
                        value={qty[ONE] ?? ''}
                        onChange={(e) => {
                          setQty((q) => ({ ...q, [ONE]: e.target.value }));
                          touch();
                        }}
                        className="w-32"
                      />
                    )}

                    <Input
                      label="رقم الطلب المرتجع (اختياري)"
                      value={orderNumber}
                      onChange={(e) => {
                        setOrderNumber(e.target.value);
                        touch();
                      }}
                      dir="ltr"
                      helperText="لو القطع من طلب استلمو مكتب المرتجعات، اكتب رقمو: القطعة بتاخد كلفة دفعتو."
                    />
                    <Input
                      label="سبب النقل"
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        touch();
                      }}
                      maxLength={300}
                      helperText="بينكتب بسجل المخزون وبسجل التدقيق."
                    />
                  </div>
                )}
              </>
            )}

            {error && <p className="rounded-lg bg-[var(--sys-destructive-soft)] px-3 py-2 text-sm text-[var(--sys-destructive)]">{error}</p>}

            {review && (
              <div className="space-y-1 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-muted)] px-3 py-2 text-sm text-[var(--sys-foreground)]" data-testid="move-review">
                <p>
                  رح تنتقل <b dir="ltr">{review.units}</b> قطعة من «{review.from.name}» لـ«{review.to.name}».
                  {review.fromReturnBatch > 0 && ` منها ${review.fromReturnBatch} من دفعة الطلب المرتجع${review.fromReturnBatch < review.units ? '، والباقي من الدفعات الأقدم' : ''}.`}
                </p>
                {orderNumber.trim() && review.fromReturnBatch === 0 && (
                  <p className="text-note leading-relaxed text-[var(--sys-warning)]" data-testid="move-return-empty">
                    ما طلعت ولا قطعة من دفعة الطلب المرتجع (ممكن دفعتو بمخزن تاني، أو انصرفت، أو لمنتج غير هاد) — كلها انسحبت من الدفعات الأقدم بكلفتها هي. راجع رقم الطلب والمخزن قبل ما تنقل.
                  </p>
                )}
                {money(review.unitCost) !== null && (
                  <p>
                    الكلفة: <span dir="ltr">{money(review.unitCost)}</span> للقطعة
                    {review.roundingGap ? ` — فرق التقريب ${money(review.roundingGap)} (بسبب تقريب كلفة القطعة، مش خسارة)` : ''}.
                  </p>
                )}
                <p className="text-note text-[var(--sys-muted-foreground)]">هاي مراجعة بس — ما انكتب شي لسا.</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--sys-border)] pt-2">
              {review ? (
                <Button type="button" size="sm" onClick={() => void run(false)} disabled={busy}>
                  {busy && <RiLoader4Line className="h-4 w-4 animate-spin" aria-hidden />}
                  {busy ? 'جارٍ النقل…' : 'انقل هلأ'}
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={() => void run(true)} disabled={!ready || busy}>
                  {busy && <RiLoader4Line className="h-4 w-4 animate-spin" aria-hidden />}
                  {busy ? 'جارٍ المراجعة…' : `راجع النقلة${typedUnits > 0 ? ` (${typedUnits} قطعة)` : ''}`}
                </Button>
              )}
              <Button type="button" size="sm" variant="secondary" onClick={close}>
                إغلاق
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** A figure as the server sent it, for the eye only (no rounding, no arithmetic). */
function plain(n: number): string {
  return String(n);
}
