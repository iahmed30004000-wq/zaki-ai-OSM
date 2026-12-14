'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { RiArrowLeftRightLine, RiBuilding4Line, RiInboxArchiveLine, RiLoader4Line, RiLockLine, RiStackLine, RiTruckLine } from '@remixicon/react';
import { moneyText } from '@/lib/money';
import { minorUnitFor } from '@/lib/currencies';
import { FixedCostEditor } from '@/components/products/FixedCostEditor';
import { readProductStock, type ProductStockAnswer } from '@/components/products/stock-read';

/**
 * What this product has, what it cost, and the one door that adds more.
 *
 * Where the pieces are (the owner's model of 13/12; `PiecesTiles` below): what is still sellable, what open orders have spoken for and
 * still sits in the building, what is with the courier, and the two totals — in the warehouse, and everything the shop still owns. They
 * used to be three numbers on three screens that rarely agreed (what the batches hold, what open orders have spoken for, and what is
 * therefore sellable), and the batches' number counted what the courier held. Sellable is the only one anybody acts on.
 * When the door could not read the new figures, the card says what it always said — with a line that says so.
 *
 * The cost shown is the weighted average of the stock actually on hand.
 * A product does not have one cost — a March run at 3.20 and a June delivery
 * at 4.10 are different money on the same shelf — so the figure says which
 * blend it is rather than picking a batch and hoping.
 */

type Stock = ProductStockAnswer;

/**
 * `canReceive` / `canProduce`: the keys the shortcut's two destinations are guarded by — stock received on
 * /inventory/balances (inventory.view + inventory.adjust), a production run on /manufacturing (production.view +
 * production.manage). It asked `products.edit`, which neither screen checks.
 */
export function ProductStock({
  productId,
  canReceive,
  canProduce,
  canChangeCost = false,
}: {
  productId: string;
  canReceive: boolean;
  canProduce: boolean;
  /** `products.change_cost`: the admin who may set the fixed cost. The door asks it again. */
  canChangeCost?: boolean;
}) {
  const [stock, setStock] = useState<Stock | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStock(await readProductStock(productId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل المخزون');
    }
  }, [productId]);

  useEffect(() => { void load(); }, [load]);

  if (error) {
    return (
      <Card>
        <CardContent className="p-4">
          <p className="text-note text-[var(--sys-destructive)]">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (!stock) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 p-4 text-note text-[var(--sys-muted-foreground)]">
          <RiLoader4Line className="h-4 w-4 animate-spin" /> جارٍ تحميل المخزون…
        </CardContent>
      </Card>
    );
  }

  const money = (n: number) =>
    moneyText(Number(n), stock.currencyCode, minorUnitFor(stock.currencyCode) ?? 2);
  const made = stock.sourceType === 'MANUFACTURED';

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <RiStackLine className="h-4 w-4 text-[var(--sys-primary)]" />
            <span>معلومات المنتج وبياناته</span>
            <span className="rounded-full bg-[var(--sys-surface-strong)] px-2 py-0.5 text-note font-bold text-[var(--sys-foreground)]">
              {made ? 'منتج مصنّع' : 'منتج جاهز'}
            </span>
          </span>
        }
        action={
          (made ? canProduce : canReceive) && (
            // One door, the one that fits this product. Offering both invites
            // a bought good to be entered as a production run, which puts
            // invented manufacturing costs into the cost reports.
            // AND IT ARRIVES AT THIS PRODUCT, not at a list of a hundred.
            // «كمان تحديث المخزون مش موجود» was this: the door existed and
            // opened onto a search box. The balances screen now reads
            // `?product=` and opens that product's dialog directly.
            <Link href={made ? '/manufacturing' : `/inventory/balances?product=${productId}`}>
              <Button size="sm" variant="secondary">
                {made ? <RiBuilding4Line className="h-4 w-4" /> : <RiInboxArchiveLine className="h-4 w-4" />}
                {made ? 'تشغيلة إنتاج' : 'إضافة مخزون'}
              </Button>
            </Link>
          )
        }
      />
      <CardContent className="space-y-3">
        {stock.buckets ? (
          <PiecesTiles buckets={stock.buckets} />
        ) : (
          // The buckets could not be read: what this card always said, word for word — never a mix of the two.
          <div className="grid grid-cols-3 gap-2">
            <Tile label="بالمستودع" value={String(stock.onHand)} />
            <Tile
              label="محجوز لطلبات"
              value={String(stock.reserved)}
              icon={<RiLockLine className="h-4 w-4" />}
              tone={stock.reserved > 0 ? 'hold' : 'plain'}
            />
            <Tile
              label="متاح للبيع"
              value={String(stock.available)}
              tone={stock.available <= 0 ? 'bad' : 'good'}
            />
          </div>
        )}
        {!stock.buckets && (
          // These are the batches' figures: «بالمستودع» here still counts what is with the courier. Say so, never let it pass for the new one.
          <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
            هاي أرقام الدفعات القديمة، و«بالمستودع» فيها بيشمل اللي مع المندوب. تفصيل «مشحون» ما انقرأ هلأ — حدّث الصفحة بعد شوي.
          </p>
        )}

        {stock.averageCost !== undefined && stock.nextOutCost !== undefined && stock.stockValue !== undefined && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Tile label={stock.fixedCost != null ? 'تكلفة الوحدة (ثابتة)' : 'تكلفة الوحدة (متوسط مرجّح)'} value={money(stock.averageCost)} />
            <Tile label="تكلفة الدفعة القادمة للخروج" value={money(stock.nextOutCost)} />
            <Tile label="قيمة المخزون" value={money(stock.stockValue)} />
          </div>
        )}

        {stock.fixedCost !== undefined && stock.batchAverageCost !== undefined && (
          <FixedCostEditor
            productId={productId}
            fixedCost={stock.fixedCost}
            batchAverage={stock.batchAverageCost}
            money={money}
            canChange={canChangeCost}
            onSaved={load}
          />
        )}

        <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
          {stock.averageCost !== undefined && stock.fixedCost == null &&
            '«متوسط مرجّح» يعني: كل دفعة بوزن ما تبقّى منها فعلاً. 90 قطعة بـ3 و10 بـ8 تكلفتها 3.50 للقطعة — لا 5.50. الدفعات الفارغة خارج الحساب لأنها تقول ماذا كلّف الماضي، لا ماذا تكلّف قطعة اليوم.'}
          {stock.batchCount > 0 && ` المخزون موزّع على ${stock.batchCount} دفعة.`}
        </p>

        <Link
          href={`/inventory/movements?product=${encodeURIComponent(productId)}`}
          className="inline-flex items-center gap-1.5 text-note font-semibold text-[var(--sys-primary)] hover:underline"
        >
          <RiArrowLeftRightLine className="icon-mirror h-4 w-4" /> سجل حركات هذا المخزون
        </Link>
      </CardContent>
    </Card>
  );
}

/**
 * WHERE THE PIECES ARE — the owner's model of 13/12, printed as the server sent it (nothing is added up here).
 *
 *   متاح → محجوز → مشحون          the three places a piece can be before it is delivered
 *   بالمستودع · الكل              what is in the building, and everything the shop still owns
 *
 * «بالمستودع» used to be the batches' units, which stay on the books until a delivery takes them off: a hoodie with 65 pieces with
 * the courier and 27 on their way back said 284 while the shelf held 192 (and the count 208 of them). «مشحون» starts at the press
 * «إغلاق الشحنة — سُلّمت للشركة», not at delivery and not at the printer.
 */
function PiecesTiles({ buckets }: { buckets: NonNullable<Stock['buckets']> }) {
  const { shipped } = buckets;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        <Tile label="متاح للبيع" value={String(buckets.free)} tone={buckets.free <= 0 ? 'bad' : 'good'} />
        <Tile
          label="محجوز لطلبات"
          value={String(buckets.booked)}
          icon={<RiLockLine className="h-4 w-4" />}
          tone={buckets.booked > 0 ? 'hold' : 'plain'}
          detail="طلبات مؤكّدة لسا بالمبنى"
        />
        <Tile
          label="مشحون"
          value={String(shipped.total)}
          icon={<RiTruckLine className="h-4 w-4" />}
          detail={
            shipped.total > 0 ? (
              <>
                {shipped.withCourier > 0 && <span className="block">{`مع المندوب ${shipped.withCourier}`}</span>}
                {shipped.comingBack > 0 && <span className="block">{`راجع، لسا ما انستلم ${shipped.comingBack}`}</span>}
              </>
            ) : undefined
          }
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Tile label="بالمستودع" value={String(buckets.inWarehouse)} detail="متاح + محجوز" />
        <Tile label="الكل" value={String(buckets.owned)} detail="بالمستودع + مشحون" />
      </div>
      <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
        «بالمستودع» هو اللي فعلاً بالمبنى. «مشحون» بيبدأ من ضغطة «إغلاق الشحنة — سُلّمت للشركة»، وبيضل لحد التسليم، أو لحد ما مكتب
        المرتجعات يستلم المرتجع.
      </p>
    </div>
  );
}

function Tile({
  label, value, icon, detail, tone = 'plain',
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
  /** A line (or two) under the figure: what it is made of. Nothing is computed from it. */
  detail?: React.ReactNode;
  tone?: 'plain' | 'good' | 'bad' | 'hold';
}) {
  const tones = {
    plain: 'border-[var(--sys-border)] bg-[var(--sys-card)] text-[var(--sys-heading)]',
    good: 'border-[var(--sys-success-soft)] bg-[var(--sys-success-soft)] text-[var(--sys-success)]',
    bad: 'border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] text-[var(--sys-destructive)]',
    hold: 'border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]',
  } as const;

  return (
    <div className={`rounded-lg border p-3 ${tones[tone]}`}>
      <p className="flex items-center gap-1 text-note font-medium text-[var(--sys-muted-foreground)]">
        {icon} {label}
      </p>
      <p className="mt-0.5 text-sm font-black tabular-nums" dir="ltr">{value}</p>
      {detail && <div className="mt-1 text-note font-normal leading-snug text-[var(--sys-muted-foreground)]">{detail}</div>}
    </div>
  );
}
