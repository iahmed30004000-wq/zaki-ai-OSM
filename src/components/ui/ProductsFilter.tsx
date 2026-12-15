'use client';

import React, { useId, useMemo } from 'react';
import { RiCloseLine } from '@remixicon/react';
import { Button } from './Button';
import { ProductPicker, type PickableProduct } from './ProductPicker';

/**
 * «المنتج» — CHOOSING ONE PRODUCT OR SEVERAL TO NARROW A LIST (the owner, 16/12: «متابعة الشحن» and «المرتجعات»).
 *
 * Not a second picker: the search box IS `ProductPicker` — the same Arabic folding, the same SKU match, the same keys —
 * and each product it chooses joins a row of chips above it. A chip is the product's name and a ✕ that takes it out; the
 * box keeps offering only what is not chosen yet. Nothing chosen = no filter, and the row of chips is not drawn.
 *
 * It owns no state: the screen holds the ids (in the address — `useProductFilter`) and hands them back here to draw. An id
 * that is not in the store's list (a link from another store, a product since removed) still shows as a chip that says so,
 * so it can be taken out — a filter the reader cannot see is a list the reader cannot explain.
 */

/** The chip of an id the store's list does not hold. */
export const UNKNOWN_PRODUCT_AR = 'منتج غير معروف';

/** The chosen products in the order they were chosen, each with its name — or `UNKNOWN_PRODUCT_AR`. Pure, for the tests. */
export function chosenProducts(ids: readonly string[], products: readonly PickableProduct[]): { id: string; name: string }[] {
  const byId = new Map(products.map((p) => [p.id, p.name]));
  return ids.map((id) => ({ id, name: byId.get(id) ?? UNKNOWN_PRODUCT_AR }));
}

export function ProductsFilter({
  label = 'المنتج',
  products,
  value,
  onChange,
  onOpen,
  className = '',
}: {
  label?: string;
  products: PickableProduct[];
  /** The chosen ids. Empty = no filter. */
  value: string[];
  onChange: (ids: string[]) => void;
  /** The reader reached for the box (focus inside it) — the screen fetches the catalogue then, not before. */
  onOpen?: () => void;
  className?: string;
}) {
  const labelId = useId();
  const chosen = chosenProducts(value, products);
  const offered = useMemo(() => products.filter((p) => !value.includes(p.id)), [products, value]);

  return (
    <div role="group" aria-labelledby={labelId} onFocusCapture={onOpen} className={`space-y-1.5 ${className}`}>
      <span id={labelId} className="block text-xs font-medium text-[var(--sys-heading)]">
        {label}
      </span>
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((p) => (
            <Button
              key={p.id}
              variant="secondary"
              size="sm"
              aria-label={`شيل «${p.name}» من الفلتر`}
              title={`شيل «${p.name}» من الفلتر`}
              onClick={() => onChange(value.filter((id) => id !== p.id))}
              className="max-w-full gap-1"
            >
              <span className="min-w-0 truncate">{p.name}</span>
              <RiCloseLine className="h-4 w-4 shrink-0" aria-hidden />
            </Button>
          ))}
        </div>
      )}
      <ProductPicker
        products={offered}
        value=""
        onChange={(id) => {
          if (id && !value.includes(id)) onChange([...value, id]);
        }}
        placeholder={chosen.length > 0 ? 'ضيف منتج تاني — ابحث بالاسم أو الرمز…' : 'كل المنتجات — ابحث بالاسم أو الرمز…'}
      />
    </div>
  );
}
