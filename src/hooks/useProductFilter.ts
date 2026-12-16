'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiJson } from '@/lib/api-client';
import { PRODUCTS_PARAM, productIdsParam, readProductIds } from '@/lib/order-filters';
import type { ProductChoice } from '@/lib/ops-product-choices';

/**
 * «المنتج» — THE PRODUCTS CHOSEN ON A SHIPPING DESK, KEPT IN THE ADDRESS (the owner, 16/12).
 *
 *   · read ONCE from the address (`?products=id1,id2`, the same reader the door uses — `readProductIds`), so a copied link or
 *     a refresh opens on the same products;
 *   · written back on every change (`history.replaceState` with the router's own state, so the router does NOT re-render the screen; a later router update
 *     would write its old address back — neither desk calls the router), keeping every other parameter of the
 *     address as it is; none chosen = the parameter leaves;
 *   · the choices are the store's own products from the desk's own door (`choicesUrl`, asked of the desk's key), fetched ONCE
 *     and only when needed: when the reader first reaches for the box (`want`), or at once when the address already names
 *     products (their chips need names). A screen opened without the filter asks exactly what it asked before it existed.
 *     A refusal leaves the list empty — the picker then says «لا منتج» — and never breaks the screen.
 *
 * `param` is what the list sends to its door: `undefined` for none, so the request is the one it was before the filter.
 */
export function useProductFilter(choicesUrl: string) {
  const asked = useSearchParams();
  const [ids, setIdsState] = useState<string[]>(() => readProductIds(asked.get(PRODUCTS_PARAM)));
  const [products, setProducts] = useState<ProductChoice[]>([]);
  const [wanted, setWanted] = useState(() => ids.length > 0);
  const want = useCallback(() => setWanted(true), []);

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    apiJson<{ products?: ProductChoice[] }>(choicesUrl)
      .then((body) => {
        if (!cancelled) setProducts(body.products ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [choicesUrl, wanted]);

  const setIds = useCallback((next: string[]) => {
    const clean = readProductIds(next.join(','));
    setIdsState(clean);
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const value = productIdsParam(clean);
    if (value) params.set(PRODUCTS_PARAM, value);
    else params.delete(PRODUCTS_PARAM);
    const qs = params.toString();
    window.history.replaceState(window.history.state, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }, []);

  return { ids, setIds, products, want, param: productIdsParam(ids) };
}
