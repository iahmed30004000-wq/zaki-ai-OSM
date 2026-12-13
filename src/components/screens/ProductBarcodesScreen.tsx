'use client';

import React, { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { PageShell } from '@/components/ui/PageShell';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { apiJson } from '@/lib/api-client';
import { copyText } from '@/lib/clipboard';
import { routeLabel } from '@/lib/route-registry';
import { productVerifyLink } from '@/lib/product-verify-design';
import { ProductVerifyEditor, type PageRow, type ProductRow } from '@/components/settings/ProductVerifyEditor';
import { RiFileCopyLine, RiPencilLine, RiSearchLine } from '@remixicon/react';

/**
 * «باركود المنتجات» — EACH PRODUCT ITS OWN BARCODE AND ITS OWN PAGE (25/11, the owner: «لكل منتج باركود خاص فيه
 * وصفحة خاصة فيه»), right beside «رموز الأصالة» in «الإدارة».
 *
 * A list of the company's products, each with the state of its page (none · on · off). «صمّم الصفحة» opens the editor
 * with the page itself beside it (`ProductVerifyEditor`). The product's barcode is a QR of its short link `/v/<slug>`;
 * the piece codes of «رموز الأصالة» are what that page checks — a code tagged to this product, or to none.
 *
 * Reads on `settings.view`; every write asks `settings.edit` (`useCan` decides only what is drawn — the API decides).
 */
export function ProductBarcodesScreen() {
  const toast = useToast();
  const canEdit = useCan('settings.edit');
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [pages, setPages] = useState<PageRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  // F-48 / A-067: the products are read BY PAGES and searched ON THE SERVER (`q` = what was submitted) — what lay beyond the first 500 could not be reached, even by this search.
  const [typing, setTyping] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  type Answer = { products: ProductRow[]; pages: PageRow[]; hasMore?: boolean };
  const url = useCallback((n: number) => `/api/settings/product-verify-pages?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ''}`, [q]);

  const load = useCallback(async () => {
    try {
      const d = await apiJson<Answer>(url(1));
      setProducts(d.products ?? []);
      setPages(d.pages ?? []);
      setHasMore(!!d.hasMore);
      setPage(1);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    }
  }, [url]);

  const qNow = useRef(q);
  useEffect(() => {
    qNow.current = q;
  }, [q]);
  const loadMore = async () => {
    setMore(true);
    const askedFor = q;
    try {
      const d = await apiJson<Answer>(url(page + 1));
      // The search changed while this page was on its way: its rows belong to the old question.
      if (qNow.current !== askedFor) return;
      setProducts((list) => {
        const have = new Set((list ?? []).map((p) => p.id));
        return [...(list ?? []), ...(d.products ?? []).filter((p) => !have.has(p.id))];
      });
      setHasMore(!!d.hasMore);
      setPage((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    } finally {
      setMore(false);
    }
  };
  // While the editor is open the list is not refreshed under it: a poll would reset a half-typed form. And once more pages are shown a refresh would fold them away.
  useLiveRefresh(load, { enabled: !open && page === 1, key: q });

  const byProduct = useMemo(() => new Map(pages.map((p) => [p.productId, p])), [pages]);
  const shown = useMemo(() => products ?? [], [products]);

  const product = open ? (products ?? []).find((p) => p.id === open) : undefined;

  const copy = async (slug: string) => {
    const link = productVerifyLink(window.location.origin, slug);
    if (await copyText(link)) toast.done('تم نسخ الرابط');
    else toast.failed('تعذر النسخ — الرابط: ' + link);
  };

  return (
    <PageShell
      title={routeLabel('/settings/product-barcodes')}
      description="لكل منتج باركود خاص فيه وصفحة تحقق بتصمّمها إنت — والقطعة بتنفحص برمزها عليها."
      width={product ? 'full' : 'medium'}
    >
      {product ? (
        <ProductVerifyEditor
          key={`${product.id}:${byProduct.get(product.id)?.id ?? 'new'}`}
          product={product}
          page={byProduct.get(product.id) ?? null}
          canEdit={canEdit}
          onBack={() => setOpen(null)}
          onSaved={(saved) => setPages((list) => [saved, ...list.filter((p) => p.id !== saved.id)])}
          onDeleted={() => {
            setPages((list) => list.filter((p) => p.productId !== product.id));
            setOpen(null);
          }}
        />
      ) : (
        <div className="space-y-4" dir="rtl">
          {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1); // a new question starts on the first page — and wakes the refresh that was waiting on the extra ones
              setQ(typing.trim());
            }}
          >
          <label className="flex flex-1 items-center gap-2 rounded-lg border border-[var(--sys-border-input)] px-3">
            <RiSearchLine className="h-4 w-4 text-[var(--sys-muted-foreground)]" />
            <input
              value={typing}
              onChange={(e) => setTyping(e.target.value)}
              placeholder="دوّر على منتج بالاسم أو الرمز"
              aria-label="بحث عن منتج"
              className="h-11 md:h-10 flex-1 text-sm"
              style={{ border: 0, outline: 'none', background: 'transparent', minWidth: 0 }}
            />
          </label>
          <Button type="submit" variant="quiet" size="sm">بحث</Button>
          </form>

          {products && shown.length === 0 && (
            <p className="rounded-lg border border-[var(--sys-border)] p-3 text-note text-[var(--sys-muted-foreground)]">
              {q ? 'ما في منتج بهالاسم.' : 'ما في منتجات بعد.'}
            </p>
          )}

          <div className="space-y-2">
            {shown.map((p) => {
              const page = byProduct.get(p.id);
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--sys-border)] p-2.5 text-note">
                  <div className="flex items-center gap-3" style={{ minWidth: 0, flex: '1 1 14rem' }}>
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', flex: 'none' }} />
                    ) : (
                      <span style={{ width: 44, height: 44, borderRadius: 10, flex: 'none', background: 'var(--sys-surface)' }} />
                    )}
                    <div className="flex flex-col gap-0.5" style={{ minWidth: 0 }}>
                      <span className="font-semibold text-[var(--sys-foreground)]">{p.name}</span>
                      <span className="text-[var(--sys-muted-foreground)]">
                        {page ? (
                          <>
                            {page.active ? 'الصفحة شغالة' : 'الصفحة موقوفة'} · <span dir="ltr">/v/{page.slug}</span>
                          </>
                        ) : (
                          'بلا صفحة بعد'
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {page && (
                      <Button variant="quiet" size="sm" onClick={() => void copy(page.slug)}>
                        <RiFileCopyLine className="h-4 w-4" /> نسخ الرابط
                      </Button>
                    )}
                    <Button variant={page ? 'quiet' : 'primary'} size="sm" onClick={() => setOpen(p.id)}>
                      <RiPencilLine className="h-4 w-4" /> صمّم الصفحة
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          {hasMore && (
            <div className="text-center">
              <Button variant="quiet" size="sm" onClick={() => void loadMore()} disabled={more}>اعرض المزيد</Button>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}
