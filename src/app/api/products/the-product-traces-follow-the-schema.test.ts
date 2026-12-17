import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stripComments } from '@/lib/guard-source';

/**
 * THE TRACE LIST FOLLOWS THE SCHEMA (F-22, A-055).
 *
 * «حذف المنتج» refuses a product that entered the books by counting its traces (`src/lib/product-traces.ts`). A new table
 * that points at Product or ProductVariant and holds history would be taken by CASCADE without anybody noticing — so every
 * relation to either model in `prisma/schema.prisma` must be named here: COUNTED (with the trace the door asks) or a
 * SETTING, NOT COUNTED (with its reason). A relation in neither list fails; an entry the schema no longer has fails too.
 */

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

/** `Model.field` of every relation whose OWNING side points at Product or ProductVariant (the line with `fields:`). */
function relationsToTheProduct(schema: string): string[] {
  const out: string[] = [];
  let model = '';
  for (const line of schema.split('\n')) {
    const m = /^model\s+(\w+)\s*\{/.exec(line);
    if (m) {
      model = m[1];
      continue;
    }
    const f = /^\s+(\w+)\s+(Product|ProductVariant)\??\s+@relation\(.*\bfields:/.exec(line);
    if (f) out.push(`${model}.${f[1]}`);
  }
  return out.sort();
}

/** Counted: the trace the door names, and the delegate it asks. */
const COUNTED: Record<string, { trace: string; delegate: string }> = {
  'Order.product': { trace: 'HEAD_ORDER', delegate: 'order' },
  'OrderItem.product': { trace: 'ORDER_LINE', delegate: 'orderItem' },
  'OrderAddOn.product': { trace: 'ADD_ON', delegate: 'orderAddOn' },
  'ProductionBatch.product': { trace: 'BATCH', delegate: 'productionBatch' },
  'InventoryMovement.product': { trace: 'MOVEMENT', delegate: 'inventoryMovement' },
  'ProductVariant.product': { trace: 'VARIANT_STOCK', delegate: 'productVariant' },
  'VariantStockMovement.variant': { trace: 'VARIANT_MOVEMENT', delegate: 'variantStockMovement' },
  'StockTransferLine.product': { trace: 'TRANSFER', delegate: 'stockTransferLine' },
  'StockTransferLine.toProduct': { trace: 'TRANSFER', delegate: 'stockTransferLine' },
  'StockExitLine.product': { trace: 'EXIT', delegate: 'stockExitLine' },
  'StockCountLine.product': { trace: 'COUNT', delegate: 'stockCountLine' },
  'TelegramUpsellProduct.product': { trace: 'TELEGRAM_UPSELL', delegate: 'telegramUpsellProduct' },
};

/** Settings, not counted — one line each on why deleting them with the product loses no book entry. */
const NOT_COUNTED: Record<string, string> = {
  'Product.successor': 'SET NULL: a pointer from another product, which keeps its row.',
  'ProductImage.product': 'the pictures: read inside the delete’s transaction, their files removed after the row.',
  'ProductFixedCost.product': 'a setting (the cost an admin typed), not a book entry.',
  'ProductReview.product': 'page content; a verified review comes from an order, which is counted.',
  'Offer.product': 'a price setting; an order that used it holds the product as its head or a line, counted.',
  'LandingPage.product': 'SET NULL: the page keeps its row.',
  'LandingPageRecommendation.product': 'a landing page setting.',
  'ProductPair.productA': 'the twin link, a setting; a transfer between twins is counted as TRANSFER.',
  'ProductPair.productB': 'the twin link, a setting; a transfer between twins is counted as TRANSFER.',
  'ProductVerifyPage.product': 'the verify page settings (its printed slugs: BACKLOG AU-F22-5).',
  'Campaign.product': 'SET NULL: the campaign keeps its row.',
  'AbandonedCart.product': 'SET NULL: the cart keeps its row.',
  'StockTransferLineVariant.variant': 'rides on its transfer line, counted as TRANSFER.',
  'StockExitLineVariant.variant': 'rides on its exit line, counted as EXIT.',
  'StockCountLineVariant.variant': 'rides on its stocktake line, counted as COUNT.',
  'ProductVariantStock.variant': 'a place’s count; the places sum into product_variants.onHand, counted as VARIANT_STOCK.',
  'OrderItemVariant.variant': 'SET NULL: the piece keeps its row; its order line is counted as ORDER_LINE.',
};

describe('the trace list of «حذف المنتج» follows the schema', () => {
  const relations = relationsToTheProduct(read('prisma/schema.prisma'));
  const traces = stripComments(read('src/lib/product-traces.ts'));

  it('reads the schema at all (the detector still matches)', () => {
    expect(relations.length).toBeGreaterThanOrEqual(20);
    expect(relations).toContain('OrderItem.product');
    expect(relations).toContain('VariantStockMovement.variant');
  });

  it('every relation to Product or ProductVariant is counted or named as a setting', () => {
    const unnamed = relations.filter((r) => !(r in COUNTED) && !(r in NOT_COUNTED));
    expect(unnamed, 'a new relation: count it in product-traces.ts, or name it as a setting here with its reason').toEqual([]);
  });

  it('no relation is in both lists, and no entry outlives the schema', () => {
    expect(Object.keys(COUNTED).filter((r) => r in NOT_COUNTED)).toEqual([]);
    expect([...Object.keys(COUNTED), ...Object.keys(NOT_COUNTED)].filter((r) => !relations.includes(r))).toEqual([]);
  });

  it('every counted relation is asked by the door, under its own trace, stopping at the first row', () => {
    for (const [rel, { trace, delegate }] of Object.entries(COUNTED)) {
      const asked = new RegExp(`\\['${trace}',\\s*await tx\\.${delegate}\\.count\\(\\{[^\\n]*\\.\\.\\.one \\}\\)\\]`);
      expect(traces, rel).toMatch(asked);
    }
  });

  it('every reason is one line', () => {
    for (const [rel, why] of Object.entries(NOT_COUNTED)) {
      expect(why.length, rel).toBeGreaterThan(10);
      expect(why, rel).not.toContain('\n');
    }
  });
});
