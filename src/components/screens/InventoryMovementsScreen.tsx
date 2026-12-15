'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiJson } from '@/lib/api-client';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';
import { RiArrowDownLine, RiArrowUpLine, RiHistoryLine, RiLoader4Line, RiSearchLine } from '@remixicon/react';
import { Rows } from '@/components/ui/Rows';
import { EmptyState } from '@/components/ui/EmptyState';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { arDateTime } from '@/lib/format';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { EXIT_MOVEMENT_TYPE, EXIT_REASON_AR, EXIT_REASONS } from '@/lib/stock-exit-reasons';

/**
 * /inventory/movements — how the stock got to where it is.
 *
 * A ledger, read by hunting: filter to one product or one kind of movement
 * rather than scrolling. Nothing is editable, because a movement is never
 * edited — a wrong one is corrected by another movement the other way, the
 * same rule the wallet ledger follows.
 */

interface Movement {
  id: string;
  type: string;
  /** Null for a transfer still on the road, to anybody but its sender (the door says why in `reason`). */
  quantity: number | null;
  balanceAfter: number;
  reason: string | null;
  createdAt: string;
  product: { id: string; name: string; sku: string | null } | null;
  batchNumber: string | null;
  createdByName: string | null;
  /** A store placed in warehouses only: the warehouse whose shelf moved (null = a line of the whole store). */
  warehouseName?: string | null;
}

const TYPE_AR: Record<string, string> = {
  PRODUCTION: 'إدخال / إنتاج',
  SALE: 'بيع',
  RETURN: 'مرتجع',
  MANUAL_ADJUSTMENT: 'تسوية يدوية',
  DAMAGE: 'تالف',
  LOSS: 'ناقص — ما رجع',
  TRANSFER: 'نقل',
  TRANSFER_OUT: 'نقل — طالع من مخزن',
  TRANSFER_IN: 'نقل — داخل على مخزن',
  // 7/12 (piece correction, `lib/piece-correction/`): the three types the returns desk writes. They showed in English (PC-4).
  RECOLOUR: 'تصحيح لون القطع',
  SUCCESSOR_OUT: 'قطع مرتجعة — طالعة من المنتج القديم',
  SUCCESSOR_IN: 'قطع مرتجعة — داخلة على المنتج الجديد',
  // 13/12: the owner moves free pieces by hand from one product to another (`piece-correction/product-move.ts`).
  PRODUCT_MOVE_OUT: 'نقل قطع — طالعة لمنتج تاني',
  PRODUCT_MOVE_IN: 'نقل قطع — داخلة من منتج تاني',
  // 20/11 (W6b): an approved stock exit writes the type of its reason (W6a, `stock-exit-reasons.EXIT_MOVEMENT_TYPE`). The damaged
  // write `DAMAGE` above; the other six are said here as «إخراج — <the reason's own word>», from the one list of words.
  ...Object.fromEntries(
    EXIT_REASONS.filter((r) => EXIT_MOVEMENT_TYPE[r] !== 'DAMAGE').map((r) => [EXIT_MOVEMENT_TYPE[r], `إخراج — ${EXIT_REASON_AR[r]}`])
  ),
};

export function InventoryMovementsScreen() {
  const [data, setData] = useState<{
    movements: Movement[];
    types: { type: string; count: number }[];
    hasMore: boolean;
    /** A store placed in warehouses only (W2c): the warehouses its ledger names. Absent = today's screen. */
    warehouses?: { id: string; name: string }[];
  } | null>(null);
  const [term, setTerm] = useState('');
  const [type, setType] = useState('all');
  const [warehouse, setWarehouse] = useState('all');
  const [error, setError] = useState<string | null>(null);
  // «حركات هذا المخزون» on a product's page opens this screen with `?product=` — the ledger of that one product, not the whole store's. Cleared by the chip below.
  const [product, setProduct] = useState(useSearchParams()?.get('product')?.trim() || '');
  const [older, setOlder] = useState(false);
  const [busy, setBusy] = useState(false);

  const query = useCallback(
    (cursor?: string | null) => {
      const q = new URLSearchParams();
      if (term.trim()) q.set('q', term.trim());
      if (type !== 'all') q.set('type', type);
      if (warehouse !== 'all') q.set('warehouse', warehouse);
      if (product) q.set('product', product);
      if (cursor) q.set('before', cursor);
      return q;
    },
    [term, type, warehouse, product]
  );

  /** «حركات أقدم»: the page after the last one shown, appended below it (the same filters; the cursor is the door's (time, id)). */
  const askedNow = useRef('');
  const loadOlder = useCallback(async () => {
    const last = data?.movements[data.movements.length - 1];
    if (!data || !last || busy) return;
    setBusy(true);
    setError(null);
    try {
      const asked = query().toString();
      const more = await apiJson<NonNullable<typeof data>>(`/api/inventory/movements?${query(`${last.createdAt}|${last.id}`)}`);
      // The filters changed while the page was on its way: its rows belong to the OLD question and are dropped.
      if (askedNow.current !== asked) return;
      // Appended to what is on screen NOW (not to the copy this press captured), without a line twice.
      setData((d) => {
        if (!d) return d;
        const seen = new Set(d.movements.map((x) => x.id));
        return { ...d, movements: [...d.movements, ...more.movements.filter((x) => !seen.has(x.id))], hasMore: more.hasMore };
      });
      setOlder(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    } finally {
      setBusy(false);
    }
  }, [data, busy, query]);

  const load = useCallback(async () => {
    setError(null);
    setOlder(false);
    const q = query();
    askedNow.current = q.toString();
    try {
      setData(await apiJson(`/api/inventory/movements?${q}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    }
  }, [query]);

  // A live refresh re-reads the newest page: once the person has gone to older ones it would throw them away, so the TICK waits — but a CHANGE OF THE QUESTION (a search, a
  // type, a warehouse, «كل الحركات») always reads again, or the old pages would stay on screen under the new filter.
  const filterKey = `${term}·${type}·${warehouse}·${product}`;
  const readKey = useRef<string | null>(null);
  const olderNow = useRef(false);
  useEffect(() => {
    olderNow.current = older;
  }, [older]);
  const refresh = useCallback(async () => {
    if (olderNow.current && readKey.current === filterKey) return;
    readKey.current = filterKey;
    await load();
  }, [load, filterKey]);
  useLiveRefresh(refresh, { key: filterKey });

  /** The warehouse column and filter exist only for a store placed in warehouses — the server says so by sending the list. */
  const places = data?.warehouses;

  return (
    <PageShell
      title={routeLabel('/inventory/movements')}
      width="wide"
      filters={
      <Card padding="md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
        className="flex flex-wrap gap-3 items-end"
      >
        <label className="flex-1 min-w-[220px]">
          <span className="block text-sm font-medium text-[var(--sys-foreground)] mb-1">بحث</span>
          <div className="relative">
            <RiSearchLine className="w-4 h-4 text-[var(--sys-muted)] absolute right-3 top-3" />
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="اسم المنتج، الرمز، رقم الدفعة أو السبب"
              className="w-full h-11 md:h-10 pr-9 pl-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
            />
          </div>
        </label>
        <label>
          <span className="block text-sm font-medium text-[var(--sys-foreground)] mb-1">النوع</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm bg-[var(--sys-card)]"
          >
            <option value="all">الكل</option>
            {(data?.types ?? []).map((t) => (
              <option key={t.type} value={t.type}>
                {TYPE_AR[t.type] ?? t.type} ({t.count})
              </option>
            ))}
          </select>
        </label>
        {places && (
          <label>
            <span className="block text-sm font-medium text-[var(--sys-foreground)] mb-1">المخزن</span>
            <select
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              className="h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm bg-[var(--sys-card)]"
            >
              <option value="all">كل المخازن</option>
              {places.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button type="submit">بحث</Button>
      </form>
      </Card>
      }
    >
      {product && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-[var(--sys-primary-soft)] px-3 py-1 text-[var(--sys-primary)]">
            حركات منتج واحد{data?.movements[0]?.product?.name ? `: ${data.movements[0].product.name}` : ''}
          </span>
          <Button type="button" variant="quiet" size="sm" onClick={() => setProduct('')}>كل الحركات</Button>
        </p>
      )}
      {error && <p className="text-sm text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg p-3">{error}</p>}

      {!data ? (
        <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
          <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
        </div>
      ) : data.movements.length === 0 ? (
        <EmptyState
          icon={RiHistoryLine}
          title="لا حركات مطابقة"
          why="لا حركة مخزون تطابق ما تبحث عنه. وسّع البحث أو امسحه لتعود كل الحركات."
        />
      ) : (
        <Card plain className="overflow-hidden">
                    <Rows
            rows={data.movements}
            keyOf={(m) => m.id}
            columns={[
              { key: 'c0', label: "التاريخ", primary: true,
                render: (m) => (
                  <>{arDateTime(m.createdAt)}</>
                ) },
              { key: 'c1', label: "المنتج", primary: true,
                render: (m) => (
                  <>{m.product?.name ?? '—'}
                    {m.product?.sku && <span className="block text-note text-[var(--sys-muted)]" dir="ltr">{m.product.sku}</span>}</>
                ) },
              { key: 'c2', label: "النوع",
                render: (m) => (TYPE_AR[m.type] ?? m.type) },
              { key: 'c3', label: "الكمية",
                render: (m) => m.quantity === null ? (
                  <span className="text-[var(--sys-muted-foreground)]">مخفي</span>
                ) : (
                  <><span
                      className={`inline-flex items-center gap-1 tabular-nums font-medium ${
                        m.quantity >= 0 ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'
                      }`}
                    >
                      {m.quantity >= 0 ? <RiArrowUpLine className="w-4 h-4" /> : <RiArrowDownLine className="w-4 h-4" />}
                      {Math.abs(m.quantity)}
                    </span></>
                ) },
              { key: 'c4', label: "الرصيد بعدها", align: 'end',
                render: (m) => (m.balanceAfter) },
              { key: 'c5', label: "الدفعة",
                render: (m) => (m.batchNumber ?? '—') },
              ...(places
                ? [{ key: 'cw', label: 'المخزن', render: (m: Movement) => m.warehouseName ?? 'المتجر كله' }]
                : []),
              { key: 'c6', label: "السبب",
                render: (m) => (m.reason ?? '—') },
              { key: 'c7', label: "سجّلها",
                render: (m) => (m.createdByName ?? '—') },
            ]}
            empty={
              <EmptyState
                title="لا حركاتِ مخزونٍ في هذه الفترة"
                why="كلُّ استلامٍ وشحنةٍ ومرتجعٍ يكتب حركةً هنا. إن كنت تنتظر حركةً، فوسّع الفترة أو راجع الفلاتر."
              />
            }
          />
          {data.hasMore && (
            <p className="text-note text-[var(--sys-muted)] px-3 py-2 border-t border-[var(--sys-border)]">
              تُعرض أحدث الحركات — ضيّق البحث لرؤية أقدم منها.
            </p>
          )}
          {data.hasMore && (
            <div className="px-3 pb-3 text-center">
              <Button type="button" variant="secondary" onClick={() => void loadOlder()} disabled={busy}>
                {busy ? 'جارٍ التحميل…' : 'حركات أقدم'}
              </Button>
            </div>
          )}
        </Card>
      )}
    </PageShell>
  );
}
