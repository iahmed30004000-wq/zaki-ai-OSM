'use client';

import { apiJson } from '@/lib/api-client';
import type { PageBuckets } from '@/lib/stock-buckets-page';

/**
 * WHAT `GET /api/products/[id]/stock` ANSWERS — one shape for the two components that read it (the headline on top of the product
 * and the stock card below it). Nothing here is computed: every figure is the server's.
 */
export interface ProductStockAnswer {
  /** The batches' units. They stay on the books until a delivery takes them off, so they include what the courier holds. */
  onHand: number;
  reserved: number;
  available: number;
  /**
   * WHERE THE PIECES ARE (the owner's model of 13/12): متاح · محجوز · مشحون (مع المندوب · راجع) · بالمستودع · الكل. ABSENT — not zero —
   * when the server could not read it; the screens then say what they said before.
   */
  buckets?: PageBuckets;
  /** The three cost figures are ABSENT (not zero) for a caller without `costs.view`. */
  averageCost?: number;
  nextOutCost?: number;
  stockValue?: number;
  /** For a caller who may see a cost: the fixed figure an admin set (null: none yet), and what the batches say beside it. */
  fixedCost?: number | null;
  batchAverageCost?: number;
  batchCount: number;
  currencyCode: string;
  sourceType: 'MANUFACTURED' | 'PURCHASED';
}

const running = new Map<string, Promise<ProductStockAnswer>>();

/**
 * ONE REQUEST AT A TIME, PER PRODUCT. The headline and the card ask the door in the same breath, and each answer is a read of
 * the buckets (a transaction of a dozen statements): two screens, one question, one read. A read that has FINISHED is not kept —
 * a save that asks again (the fixed cost) gets the new numbers, never the old ones.
 */
export function readProductStock(productId: string): Promise<ProductStockAnswer> {
  const inFlight = running.get(productId);
  if (inFlight) return inFlight;
  const read: Promise<ProductStockAnswer> = apiJson<ProductStockAnswer>(`/api/products/${productId}/stock`).finally(() => {
    if (running.get(productId) === read) running.delete(productId);
  });
  running.set(productId, read);
  return read;
}
