'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { blurOnWheel } from '@/lib/blur-on-wheel';
import { Money } from '@/components/ui/Money';
import { apiJson } from '@/lib/api-client';
import type { CenterWinback, DiscountKind, OfferDiscount, WinbackPricing } from '@/lib/confirmation-center/settings-model';

/**
 * «الاسترجاع» OF ONE STORE (2.7) — the controlled editor of `CenterSettings.winback`, for whoever saves the store's settings (the rules
 * center mounts it under its own save bar; `WinbackSettingsCard` wraps it with a save of its own). It edits and saves nothing itself.
 *
 * «بعد كم يوم»، every cancel reason (drops or not — with the discount or at the normal price; the five that never drop are shown shut),
 * and one discount per product and per offer, as a percentage or an amount. The products, their offers and every price shown are the
 * server's: no price is typed here, and the «after discount» figure is the one the server computes.
 */
export interface WinbackRulesSectionProps {
  value: CenterWinback | null;
  onChange: (next: CenterWinback | null) => void;
  canEdit: boolean;
}

interface Catalogue {
  currency: string;
  minorUnit: number;
  products: { id: string; name: string; offers: { offerId: string; name: string; quantity: number; freeQuantity: number; price: number }[] }[];
  reasons: { code: string; label: string; never: boolean }[];
  ranges: { afterDays: { min: number; max: number } };
  fromCompany: { afterDays: number; reasons: { code: string; pricing: WinbackPricing }[] };
}
interface Preview {
  prices: { offerId: string; price: number | null }[];
  warnings: string[];
}

const field = 'h-11 md:h-10 rounded-md border border-[var(--sys-border-strong)] bg-[var(--sys-card)] px-2 text-sm';
const PREVIEW_AFTER_MS = 500;

export function WinbackRulesSection({ value, onChange, canEdit }: WinbackRulesSectionProps) {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>({ prices: [], warnings: [] });
  /** What is typed in each discount box, before it is a number. */
  const [typed, setTyped] = useState<Record<string, { kind: DiscountKind | ''; value: string }>>({});

  useEffect(() => {
    let live = true;
    apiJson<Catalogue>('/api/confirmation/winback/offers')
      .then((c) => live && setCatalogue(c))
      .catch((e) => live && setFailed(e instanceof Error ? e.message : 'تعذّر جلب العروض'));
    return () => {
      live = false;
    };
  }, []);

  const discounts = useMemo(() => value?.discounts ?? [], [value]);
  const asked = JSON.stringify(discounts);
  useEffect(() => {
    let live = true;
    const list = JSON.parse(asked) as OfferDiscount[];
    if (list.length === 0) {
      setPreview({ prices: [], warnings: [] });
      return;
    }
    const t = window.setTimeout(() => {
      apiJson<Preview>('/api/confirmation/winback/offers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ discounts: list }) })
        .then((p) => live && setPreview(p))
        .catch(() => live && setPreview({ prices: [], warnings: [] }));
    }, PREVIEW_AFTER_MS);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [asked]);

  if (failed) return <p role="alert" className="text-sm text-[var(--sys-destructive)]">{failed}</p>;
  if (!catalogue) return <p className="text-sm text-[var(--sys-muted-foreground)]">عم نجيب العروض…</p>;

  if (!value) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-[var(--sys-muted-foreground)]">هالمتجر ماشي على قاعدة استرجاع الشركة وأسعار الاسترجاع، متل ما هو.</p>
        {canEdit && (
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => onChange({ afterDays: catalogue.fromCompany.afterDays, reasons: catalogue.fromCompany.reasons, discounts: [] })}>
            اعمل قواعد استرجاع لهالمتجر
          </Button>
        )}
      </div>
    );
  }

  const reasonOf = (code: string) => value.reasons.find((r) => r.code === code);
  const setReason = (code: string, pricing: WinbackPricing | null) => {
    const others = value.reasons.filter((r) => r.code !== code);
    onChange({ ...value, reasons: pricing ? [...others, { code, pricing }] : others });
  };
  // A stored reason that may never drop is not hidden: it is listed so it can be taken out (the save refuses it).
  const stored = (offerId: string) => discounts.find((d) => d.offerId === offerId);
  const boxOf = (offerId: string) => typed[offerId] ?? { kind: stored(offerId)?.kind ?? '', value: stored(offerId) ? String(stored(offerId)!.value) : '' };
  const setDiscount = (offerId: string, next: { kind: DiscountKind | ''; value: string }) => {
    setTyped((t) => ({ ...t, [offerId]: next }));
    const n = Number(next.value);
    const others = discounts.filter((d) => d.offerId !== offerId);
    onChange({ ...value, discounts: next.kind && next.value.trim() !== '' && Number.isFinite(n) && n > 0 ? [...others, { offerId, kind: next.kind, value: n }] : others });
  };
  // Zero is a real answer now (the same day), so a cleared box must NOT read as 0: it stays empty (NaN) and the save refuses it.
  const wholeDays = (raw: string) => (raw.trim() === '' ? Number.NaN : Math.trunc(Number(raw)));
  const shown = (n: number | undefined) => (n === undefined || Number.isNaN(n) ? '' : String(n));
  const known = new Set(catalogue.products.flatMap((p) => p.offers.map((o) => o.offerId)));
  const gone = discounts.filter((d) => !known.has(d.offerId));

  return (
    <div className="space-y-4">
      <Input
        label={`بينزل للاسترجاع بعد كم يوم (${catalogue.ranges.afterDays.min}–${catalogue.ranges.afterDays.max})`}
        type="number"
        inputMode="numeric"
        min={catalogue.ranges.afterDays.min}
        max={catalogue.ranges.afterDays.max}
        disabled={!canEdit}
        value={shown(value.afterDays)}
        onChange={(e) => onChange({ ...value, afterDays: wholeDays(e.target.value) })}
      />

      <div className="space-y-2 rounded-lg border border-[var(--sys-border)] p-3" data-returns-days>
        <Checkbox
          checked={value.returnsAfterDays !== undefined}
          disabled={!canEdit}
          onChange={(on) => {
            onChange(on ? { ...value, returnsAfterDays: value.afterDays } : { afterDays: value.afterDays, reasons: value.reasons, discounts: value.discounts });
          }}
          label="المرتجع من شركة الشحن إله مهلة وبوكت لحاله"
        />
        {value.returnsAfterDays !== undefined && (
          <Input
            label={`المرتجع بينزل بعد كم يوم من استلامه (${catalogue.ranges.afterDays.min}–${catalogue.ranges.afterDays.max})`}
            type="number"
            inputMode="numeric"
            min={catalogue.ranges.afterDays.min}
            max={catalogue.ranges.afterDays.max}
            disabled={!canEdit}
            value={shown(value.returnsAfterDays)}
            onChange={(e) => onChange({ ...value, returnsAfterDays: wholeDays(e.target.value) })}
          />
        )}
        <p className="text-note text-[var(--sys-muted-foreground)]">
          الطرد اللي رجع واستلمه المكتب بينعرض من جديد بسعر عرض المنتج (نفس عروض الشاشة تحت)، من غير خصم إلا إذا سبب إلغاء الطلب الأصلي عليه خصم بجدول الأسباب. من غير هالخيار المرتجع بيمشي مع الاسترجاع العادي.
        </p>
      </div>

      <details className="rounded-lg border border-[var(--sys-border)] p-3">
        <summary className="min-h-11 cursor-pointer text-sm font-semibold">{`أسباب الإلغاء — ${value.reasons.length} بينزلوا`}</summary>
        <ul className="mt-2 space-y-2">
          {catalogue.reasons.map((r) => {
            const on = reasonOf(r.code);
            if (r.never && !on) {
              return (
                <li key={r.code} className="flex min-h-11 items-center justify-between gap-2 text-sm text-[var(--sys-muted-foreground)]">
                  <span>{r.label}</span>
                  <span className="text-note">ما بينزل أبداً</span>
                </li>
              );
            }
            return (
              <li key={r.code} className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <Checkbox checked={!!on} disabled={!canEdit} onChange={(v) => setReason(r.code, v ? 'DISCOUNT' : null)} label={r.never ? `${r.label} — لازم تنشال` : r.label} />
                {on && !r.never && (
                  <select aria-label={`سعر ${r.label}`} className={field} disabled={!canEdit} value={on.pricing} onChange={(e) => setReason(r.code, e.target.value as WinbackPricing)}>
                    <option value="DISCOUNT">بخصم العرض</option>
                    <option value="NORMAL">بالسعر العادي</option>
                  </select>
                )}
              </li>
            );
          })}
        </ul>
      </details>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">خصم كل عرض</h4>
        {catalogue.products.length === 0 && <p className="text-sm text-[var(--sys-muted-foreground)]">ما في منتج فعّال إلو عرض بهالمتجر.</p>}
        {catalogue.products.map((p) => {
          const count = p.offers.filter((o) => stored(o.offerId)).length;
          return (
            <details key={p.id} className="rounded-lg border border-[var(--sys-border)] p-3">
              <summary className="min-h-11 cursor-pointer text-sm">
                <span className="font-medium">{p.name}</span>
                <span className="text-note text-[var(--sys-muted-foreground)]">{` — ${count ? `${count} عرض عليه خصم` : 'بلا خصم'}`}</span>
              </summary>
              <ul className="mt-2 space-y-3">
                {p.offers.map((o) => {
                  const box = boxOf(o.offerId);
                  const after = preview.prices.find((x) => x.offerId === o.offerId)?.price;
                  return (
                    <li key={o.offerId} className="space-y-1">
                      <p className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span>{`${o.name} — ${o.quantity + o.freeQuantity} قطع`}</span>
                        <Money value={o.price} currency={catalogue.currency} minorUnit={catalogue.minorUnit} />
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <select aria-label={`نوع الخصم — ${p.name} ${o.name}`} className={field} disabled={!canEdit} value={box.kind} onChange={(e) => setDiscount(o.offerId, { ...box, kind: e.target.value as DiscountKind | '' })}>
                          <option value="">بلا خصم</option>
                          <option value="PERCENT">نسبة ٪</option>
                          <option value="AMOUNT">مبلغ ثابت</option>
                        </select>
                        <input
                          onWheel={blurOnWheel}
                          aria-label={`قيمة الخصم — ${p.name} ${o.name}`}
                          className={field}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          disabled={!canEdit || !box.kind}
                          value={box.value}
                          onChange={(e) => setDiscount(o.offerId, { ...box, value: e.target.value })}
                        />
                      </div>
                      {stored(o.offerId) && after !== undefined && after !== null && (
                        <p className="text-note text-[var(--sys-muted-foreground)]">
                          بعد الخصم: {after > 0 ? <Money value={after} currency={catalogue.currency} minorUnit={catalogue.minorUnit} /> : 'صفر أو أقل — خفّف الخصم'}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
        {gone.length > 0 && canEdit && (
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => onChange({ ...value, discounts: discounts.filter((d) => known.has(d.offerId)) })}>
            {`شيل ${gone.length} خصم لعرض موقوف أو محذوف`}
          </Button>
        )}
        {preview.warnings.map((w) => (
          <p key={w} role="alert" className="text-note text-[var(--sys-destructive)]">
            {w}
          </p>
        ))}
      </div>

      {canEdit && (
        <Button type="button" variant="quiet" className="min-h-11" onClick={() => onChange(null)}>
          ارجع لقاعدة الشركة
        </Button>
      )}
    </div>
  );
}
