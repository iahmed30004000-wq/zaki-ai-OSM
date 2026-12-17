'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RiFilter3Line } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DateRange, type Range } from '@/components/ui/DateRange';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input, Select } from '@/components/ui/Input';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { Modal } from '@/components/ui/Modal';
import { OrderRef } from '@/components/orders/OrderRef';
import { SavedViews } from '@/components/ui/SavedViews';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import {
  BUCKETS,
  BUCKET_AR,
  EMPTY_LIST_FILTERS,
  STAGES,
  STAGE_AR,
  SMART_AR,
  SMART_FILTERS,
  activeFilterCount,
  anyFilter,
  filtersFromQuery,
  filtersToQuery,
  nextStepAr,
  type DistributionOrderRow,
  type DistributionOrdersResponse,
  type ListFilters,
  type SmartFilter,
  type Stage,
} from './model';

/**
 * قائمة الطلبات في شاشة «التوزيع» — قلب الشاشة (المواصفات 2.5 A3 · 2.10 · 2.11).
 *
 * مكوّن قائم بذاته: بيقرأ من `/api/confirmation/distribution/orders` وبيتركّب بأي صفحة. الصفحة (Z1) بتعطيه:
 *   · `storeId`        — نطاق المتجر؛ لما يتغيّر المتجر بتنعاد القراءة. (السيرفر بياخد المتجر من الجلسة، مش من هون.)
 *   · `agentId`        — الموظفة المختارة من شريط الموظفات (`'none'` = الطابور)، أو فاضي = الكل.
 *   · `onOpenOrder`    — لما حدا بدو يفتح الطلب كامل.
 *   · `renderExpanded` — مكان رحلة الطلب و«ليش هو هون» والإجراءات (D4-journey). إذا ما انعطى، بيظهر زر «افتح الطلب» بس.
 *
 * الموبايل أول: بحث + زر «فلاتر» واحد بعدّاد + شرائح الحالة بصف واحد بيتحرّك أفقي، وأول صف ظاهر بالشاشة الأولى. الصف سطرين؛ اللمس بيفتحه.
 * كل شي (منتج، مصدر، محافظة، شركة شحن، تاريخ، العروض المحفوظة، الفلاتر الذكية) تحت زر «فلاتر». زر واحد لمسح الكل.
 */

export interface DistributionOrdersListProps {
  storeId?: string;
  agentId?: string | null;
  onOpenOrder?: (orderId: string) => void;
  /** مكان الجزء الموسّع من الصف (رحلة الطلب والإجراءات). */
  renderExpanded?: (row: DistributionOrderRow) => React.ReactNode;
  /**
   * لوحة المشرفة (الجزء 6): العدّادات السبعة (جديد · لا رد · مؤجل حان · مؤجل لاحقاً · استرجاع · مرتجع · بإيد البنات) بصف يلتف بدل شرائح الحالة،
   * كل عدّاد بلمسة فلتر. الشرائح التانية (الكل · رقم غلط · مؤكد · ملغي نهائي) بتروح لقائمة «الحالة» تحت زر «فلاتر». بدون هالخاصية القائمة زي ما كانت.
   */
  counters?: boolean;
  /** مع `counters`: بيتحط تحت العدّادات مباشرة (شريط الموظفات) وقبل البحث والصفوف — ترتيب اللوحة: العدّادات ثم الموظفات ثم القائمة. */
  afterCounters?: React.ReactNode;
}

const PAGE = 25;
const SEARCH_WAIT_MS = 300;
/** How often the list asks again by itself — the strip's cadence; the door runs some twenty-five counts per read, so not faster. */
export const LIST_REFRESH_MS = 60_000;
/** The door's own cap on one read (`readLimit(…, 25, 100)`): a list shown past it is not re-read by the timer. */
const DOOR_MAX = 100;

/**
 * Is a quiet refresh's answer the picture already drawn? Every field a row shows (ids, statuses, holders, the next step), the
 * total and the three counter rows. Equal ⇒ the refresh draws nothing (A-030 review: no redraw of a hundred rows every minute).
 */
function sameList(rows: DistributionOrderRow[], drawn: DistributionOrdersResponse, next: DistributionOrdersResponse): boolean {
  return (
    drawn.pagination.total === next.pagination.total &&
    JSON.stringify(rows) === JSON.stringify(next.orders) &&
    JSON.stringify(drawn.stageCounts ?? null) === JSON.stringify(next.stageCounts ?? null) &&
    JSON.stringify(drawn.counts) === JSON.stringify(next.counts) &&
    JSON.stringify(drawn.smartCounts) === JSON.stringify(next.smartCounts)
  );
}

const initials = (name: string) => [...name.trim()].slice(0, 1).join('') || '؟';

export function DistributionOrdersList({ storeId, agentId, onOpenOrder, renderExpanded, counters = false, afterCounters }: DistributionOrdersListProps) {
  const [filters, setFilters] = useState<ListFilters>(EMPTY_LIST_FILTERS);
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DistributionOrderRow[]>([]);
  const [data, setData] = useState<DistributionOrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const lastKey = useRef('');

  // البحث بينتظر شوي بعد آخر حرف.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === typed ? f : { ...f, q: typed })), SEARCH_WAIT_MS);
    return () => clearTimeout(t);
  }, [typed]);

  const set = useCallback((patch: Partial<ListFilters>) => setFilters((f) => ({ ...f, ...patch })), []);

  // تغيّر أي فلتر أو الموظفة أو المتجر = من الصفحة الأولى.
  const baseKey = `${storeId ?? ''}|${agentId ?? ''}|${filtersToQuery(filters)}`;
  useEffect(() => {
    setPage(1);
    setExpanded(null);
  }, [baseKey]);

  useEffect(() => {
    const ctrl = new AbortController();
    const query = filtersToQuery(filters, { agentId: agentId ?? undefined, page, limit: PAGE });
    setLoading(true);
    setFailed(null);
    apiJson<DistributionOrdersResponse>(`/api/confirmation/distribution/orders${query ? `?${query}` : ''}`, { signal: ctrl.signal })
      .then((d) => {
        setData(d);
        // صفحة 1 بتبدّل القائمة؛ «أظهر المزيد» بتزيد عليها.
        setRows((prev) => (page === 1 || lastKey.current !== baseKey ? d.orders : [...prev, ...d.orders]));
        lastKey.current = baseKey;
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setFailed(e instanceof Error ? e.message : 'تعذّر تحميل الطلبات.');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
    // `baseKey` is the filters and the agent; `page` and `tick` are the other two reasons to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey, page, tick]);

  /*
   * THE LIST AND ITS COUNTERS REFRESH BY THEMSELVES, LIKE THE STRIP ABOVE THEM (A-030, audit F-49). They were read on open
   * and on a filter change only, so the seven counters and the rows were of the moment she opened the screen while
   * «بإيدها» moved every minute. Now every minute (and when she comes back to the window) the rows she has on screen are
   * asked again QUIETLY: the same filters and agent, every page she opened in one read (`page 1 · limit = what is
   * shown`), no spinner, nothing cleared, and a failure keeps what is drawn. Not while a read of her own is out, and an
   * answer that lands after she changed a filter or opened another page is dropped. Past the door's cap of one read it
   * does not run (she pressed «أظهر المزيد» four times; the next filter or reload reads it).
   */
  const live = useRef({ baseKey, page, loading, filters, agentId, rows, data, failed });
  useEffect(() => {
    live.current = { baseKey, page, loading, filters, agentId, rows, data, failed };
  });
  const refresh = useCallback(async () => {
    const at = live.current;
    if (at.loading || at.page * PAGE > DOOR_MAX) return;
    const query = filtersToQuery(at.filters, { agentId: at.agentId ?? undefined, page: 1, limit: at.page * PAGE });
    // `fresh=1`: the door skips the filter options, and the screen keeps the ones it has.
    const url = `/api/confirmation/distribution/orders?${query ? `${query}&` : ''}fresh=1`;
    try {
      const d = await apiJson<DistributionOrdersResponse>(url);
      const now = live.current;
      if (now.baseKey !== at.baseKey || now.page !== at.page || now.loading) return;
      // Nothing moved: no redraw (a minute's answer is mostly the same picture).
      if (!now.failed && now.data && sameList(now.rows, now.data, d)) return;
      if (now.failed) setFailed(null);
      setRows(d.orders);
      // The pages are still counted in pages of PAGE, as «أظهر المزيد» reads them; the options are the ones drawn.
      setData({
        ...d,
        options: d.options ?? now.data?.options,
        pagination: { ...d.pagination, page: at.page, limit: PAGE, totalPages: Math.ceil(d.pagination.total / PAGE) },
      });
    } catch {
      // A quiet read: what is drawn stays, and the next minute asks again.
    }
  }, []);
  useLiveRefresh(refresh, { everyMs: LIST_REFRESH_MS, initial: false });

  const count = activeFilterCount(filters);
  const hasMore = !!data && page < data.pagination.totalPages;
  const range = useMemo<Range>(() => ({ from: filters.from, to: filters.to }), [filters.from, filters.to]);

  const clear = () => {
    setTyped('');
    setFilters(EMPTY_LIST_FILTERS);
  };

  return (
    <section aria-label="طلبات التوزيع" dir="rtl" className="flex min-w-0 flex-col gap-3">
      {counters && (
        <div role="group" aria-label="مراحل الطلبات" className="flex flex-wrap gap-2">
          {STAGES.map((g: Stage) => (
            <Button
              key={g}
              size="sm"
              variant={filters.stage === g ? 'primary' : 'secondary'}
              aria-pressed={filters.stage === g}
              className="min-h-11"
              onClick={() => set({ stage: filters.stage === g ? '' : g, bucket: 'ALL' })}
            >
              {STAGE_AR[g]} {data?.stageCounts ? data.stageCounts[g] : ''}
            </Button>
          ))}
          {anyFilter(filters) && (
            <Button size="sm" variant="quiet" className="min-h-11" onClick={clear}>
              مسح الفلاتر
            </Button>
          )}
        </div>
      )}
      {counters && afterCounters}

      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label="بحث"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="رقم الطلب، المنتج، الزبون، الهاتف"
            inputMode="search"
            aria-label="بحث بالطلبات"
          />
        </div>
        <Button variant="secondary" onClick={() => setOpen(true)} aria-label={`فلاتر${count ? ` (${count} مفعّل)` : ''}`}>
          <RiFilter3Line className="h-4 w-4" aria-hidden />
          فلاتر{count > 0 ? ` · ${count}` : ''}
        </Button>
      </div>

      {!counters && (
        <div role="tablist" aria-label="حالة الطلبات" className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
          {BUCKETS.map((b) => (
            <Button
              key={b}
              role="tab"
              aria-selected={filters.bucket === b}
              size="sm"
              variant={filters.bucket === b ? 'primary' : 'quiet'}
              className="shrink-0 snap-start"
              onClick={() => set({ bucket: b })}
            >
              {BUCKET_AR[b]} {data ? data.counts[b] : ''}
            </Button>
          ))}
          {anyFilter(filters) && (
            <Button size="sm" variant="quiet" className="shrink-0" onClick={clear}>
              مسح الفلاتر
            </Button>
          )}
        </div>
      )}

      {failed ? (
        <LoadFailed message={failed} onRetry={() => setTick((t) => t + 1)} />
      ) : loading && rows.length === 0 ? (
        <SkeletonRows rows={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="ما في طلبات بهالفلتر"
          why={anyFilter(filters) ? 'الفلاتر ضيّقة — امسحيها لترجع القائمة كاملة.' : 'ما في طلبات بمرحلة التأكيد هلّق.'}
          action={anyFilter(filters) ? { label: 'مسح الفلاتر', onClick: clear } : undefined}
        />
      ) : (
        <ul className="divide-y divide-[var(--sys-border)]">
          {rows.map((row) => {
            const isOpen = expanded === row.id;
            return (
              <li key={row.id}>
                <div className="flex min-w-0 items-center gap-2 py-1">
                  <Badge variant={row.bucket === 'ISSUE' ? 'danger' : row.bucket === 'CONFIRMED' ? 'success' : row.bucket === 'NO_ANSWER' ? 'warning' : 'default'}>
                    {BUCKET_AR[row.bucket]}
                  </Badge>
                  <OrderRef id={row.id} number={row.orderNumber} onOpen={() => (onOpenOrder ? onOpenOrder(row.id) : setExpanded(isOpen ? null : row.id))} className="font-medium" />
                  <Button
                    variant="quiet"
                    className="!grid grid-cols-1 !h-auto min-h-11 md:min-h-0 min-w-0 flex-1 !justify-start !whitespace-normal py-1 text-start"
                    aria-expanded={isOpen}
                    aria-label={`${row.orderNumber}: ${row.product?.name ?? ''}`}
                    onClick={() => setExpanded(isOpen ? null : row.id)}
                  >
                    <span className="flex w-full min-w-0 items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">{row.product?.name ?? '—'}</span>
                      {row.manual && <Badge variant="info">يدوي</Badge>}
                      {row.forcedNow && <Badge variant="purple">إجباري</Badge>}
                      <span
                        aria-label={row.holder ? `عند ${row.holder.name}` : 'بالطابور'}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--sys-surface-strong)] text-note"
                      >
                        {row.holder ? initials(row.holder.name) : 'ط'}
                      </span>
                    </span>
                  </Button>
                </div>
                <Button variant="quiet" className="!grid grid-cols-1 !h-auto w-full min-w-0 !justify-start py-0 text-start" tabIndex={-1} onClick={() => setExpanded(isOpen ? null : row.id)}>
                  <span className="truncate text-note text-[var(--sys-muted)]">{nextStepAr(row)}</span>
                </Button>
                {isOpen && (
                  <div className="pb-3 ps-2">
                    {renderExpanded ? (
                      renderExpanded(row)
                    ) : onOpenOrder ? (
                      <Button size="sm" variant="secondary" onClick={() => onOpenOrder(row.id)}>
                        افتح الطلب
                      </Button>
                    ) : null}
                    {renderExpanded && onOpenOrder && (
                      <Button size="sm" variant="quiet" onClick={() => onOpenOrder(row.id)}>
                        افتح الطلب
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && !failed && (
        <Button variant="secondary" loading={loading} onClick={() => setPage((p) => p + 1)}>
          أظهر المزيد
        </Button>
      )}
      {data && (
        <p className="text-note text-[var(--sys-muted)]" aria-live="polite">
          {rows.length} من {data.pagination.total}
        </p>
      )}

      <Modal isOpen={open} onClose={() => setOpen(false)} title="فلاتر" side="bottom">
        <div className="flex flex-col gap-4">
          <div role="group" aria-label="فلاتر ذكية" className="flex flex-wrap gap-2">
            {SMART_FILTERS.map((s: SmartFilter) => (
              <Button
                key={s}
                size="sm"
                variant={filters.smart === s ? 'primary' : 'quiet'}
                aria-pressed={filters.smart === s}
                onClick={() => set({ smart: filters.smart === s ? '' : s })}
              >
                {SMART_AR[s]} {data ? data.smartCounts[s] : ''}
              </Button>
            ))}
          </div>

          {counters && (
            <Select label="الحالة" value={filters.bucket} onChange={(e) => set({ bucket: e.target.value as ListFilters['bucket'], stage: '' })}>
              {BUCKETS.map((b) => (
                <option key={b} value={b}>
                  {BUCKET_AR[b]} {data ? data.counts[b] : ''}
                </option>
              ))}
            </Select>
          )}

          <Select label="المنتج" value={filters.productId} onChange={(e) => set({ productId: e.target.value })}>
            <option value="all">كل المنتجات</option>
            {(data?.options?.products ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select label="المصدر" value={filters.source} onChange={(e) => set({ source: e.target.value })}>
            <option value="all">كل المصادر</option>
            {(data?.options?.sources ?? []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select label="المحافظة" value={filters.regionId} onChange={(e) => set({ regionId: e.target.value })}>
            <option value="all">كل المحافظات</option>
            {(data?.options?.regions ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Select label="شركة الشحن" value={filters.courierId} onChange={(e) => set({ courierId: e.target.value })}>
            <option value="all">كل الشركات</option>
            <option value="none">بلا شركة</option>
            {(data?.options?.couriers ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <DateRange label="تاريخ الطلب" value={range} onChange={(r) => set({ from: r.from, to: r.to })} initial="30d" options={['today', 'yesterday', '7d', '30d', 'month', 'custom']} />

          <SavedViews
            screen="distribution"
            current={filtersToQuery(filters)}
            onApply={(query) => {
              const next = filtersFromQuery(query);
              setTyped(next.q);
              setFilters(next);
              setOpen(false);
            }}
          />

          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => setOpen(false)}>
              اعرض الطلبات
            </Button>
            {anyFilter(filters) && (
              <Button variant="secondary" onClick={clear}>
                مسح الفلاتر
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </section>
  );
}
