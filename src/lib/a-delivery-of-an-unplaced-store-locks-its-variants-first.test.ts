import { describe, expect, it, vi } from 'vitest';
import { drawDownVariants } from './product-variants';

/**
 * F-21 · A-064 — a delivery of a store NOT placed in warehouses reads a size's count and writes it back under that row's lock, in id order,
 * and a size named twice is drawn once. (The overlapping-transactions proof needs a real database; this pins the order of the statements.)
 */
function world(pieces: { variantId: string; quantity: number; freeQuantity: number }[], onHand: Record<string, number>) {
  const log: string[] = [];
  const held = { ...onHand };
  const tx = {
    orderItemVariant: { findMany: vi.fn(async () => pieces) },
    order: { findFirst: vi.fn(async () => ({ companyId: 'c1', storeId: 's1', sourceWarehouseId: null, store: { warehousePlacement: null } })) },
    warehousePlacement: { findUnique: vi.fn(async () => null), findFirst: vi.fn(async () => null) },
    productVariant: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
        log.push(`read:${where.id}`);
        return where.id in held ? { onHand: held[where.id] } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { onHand: number } }) => {
        log.push(`write:${where.id}=${data.onHand}`);
        held[where.id] = data.onHand;
      }),
    },
    $queryRaw: vi.fn(async (_strings: TemplateStringsArray, ids: string[]) => {
      log.push(`lock:${ids.join(',')}`);
      return [];
    }),
  };
  return { tx, log, held };
}

describe('drawDownVariants — a store that is not placed', () => {
  it('locks every size it will touch (sorted by id) BEFORE reading any count', async () => {
    const { tx, log } = world(
      [
        { variantId: 'v-b', quantity: 2, freeQuantity: 1 },
        { variantId: 'v-a', quantity: 1, freeQuantity: 0 },
      ],
      { 'v-a': 10, 'v-b': 10 }
    );
    await drawDownVariants(tx as never, 'o1');
    expect(log).toEqual(['lock:v-a,v-b', 'read:v-a', 'write:v-a=9', 'read:v-b', 'write:v-b=7']);
  });

  it('a size named on two lines is drawn once, for the sum, and never below zero', async () => {
    const { tx, held } = world(
      [
        { variantId: 'v-a', quantity: 2, freeQuantity: 0 },
        { variantId: 'v-a', quantity: 3, freeQuantity: 1 },
      ],
      { 'v-a': 4 }
    );
    await drawDownVariants(tx as never, 'o1');
    expect(held['v-a']).toBe(0);
    expect(tx.productVariant.update).toHaveBeenCalledTimes(1);
  });

  it('an order with no sized pieces takes no lock and writes nothing', async () => {
    const { tx } = world([], {});
    await drawDownVariants(tx as never, 'o1');
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.productVariant.update).not.toHaveBeenCalled();
  });
});
