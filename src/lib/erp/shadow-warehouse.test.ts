import { describe, expect, it } from 'vitest';
import { availableKey, chooseWarehouses, type WarehouseNeed } from './shadow-warehouse';

const need = (id: string, itemKey: string, qty: number, variantKey = ''): WarehouseNeed => ({ id, itemKey, variantKey, qty });
const figures = (rows: [string, string, number, string?][]) => new Map(rows.map(([w, item, n, v]) => [availableKey(w, { itemKey: item, variantKey: v ?? '' }), n]));

describe('02 §3.4 — which warehouse a confirmation reserves from', () => {
  it('1. the first warehouse where EVERY line has enough, even when a later one is fuller', () => {
    const r = chooseWarehouses({ links: ['W1', 'W2'], needs: [need('a', 'i1', 2), need('b', 'i2', 1)], available: figures([['W1', 'i1', 2], ['W1', 'i2', 1], ['W2', 'i1', 50], ['W2', 'i2', 50]]) });
    expect(r?.how).toBe('ALL_IN_ONE');
    expect([...r!.warehouseOf]).toEqual([['a', 'W1'], ['b', 'W1']]);
  });

  it('1. priority 1 lacks one line → the whole order goes to priority 2 when it has all', () => {
    const r = chooseWarehouses({ links: ['W1', 'W2'], needs: [need('a', 'i1', 2), need('b', 'i2', 1)], available: figures([['W1', 'i1', 9], ['W2', 'i1', 2], ['W2', 'i2', 1]]) });
    expect(r?.how).toBe('ALL_IN_ONE');
    expect([...r!.warehouseOf.values()]).toEqual(['W2', 'W2']);
  });

  it('2. no warehouse covers all → line by line, the first with enough', () => {
    const r = chooseWarehouses({ links: ['W1', 'W2'], needs: [need('a', 'i1', 2), need('b', 'i2', 3)], available: figures([['W1', 'i1', 5], ['W2', 'i2', 3]]) });
    expect(r?.how).toBe('PER_LINE');
    expect([...r!.warehouseOf]).toEqual([['a', 'W1'], ['b', 'W2']]);
  });

  it('3. a line nobody covers goes to priority 1 (today’s shortage behaviour)', () => {
    const r = chooseWarehouses({ links: ['W1', 'W2'], needs: [need('a', 'i1', 2)], available: figures([['W1', 'i1', 1], ['W2', 'i1', 1]]) });
    expect(r?.how).toBe('FALLBACK_TO_FIRST');
    expect(r!.warehouseOf.get('a')).toBe('W1');
  });

  it('two lines of one item share the figure: the second sees what the first took', () => {
    const r = chooseWarehouses({ links: ['W1', 'W2'], needs: [need('a', 'i1', 2), need('b', 'i1', 2)], available: figures([['W1', 'i1', 3], ['W2', 'i1', 2]]) });
    expect(r?.how).toBe('PER_LINE');
    expect([...r!.warehouseOf]).toEqual([['a', 'W1'], ['b', 'W2']]);
  });

  it('variants are their own rows', () => {
    const r = chooseWarehouses({ links: ['W1', 'W2'], needs: [need('a', 'i1', 1, 'v2')], available: figures([['W1', 'i1', 9, 'v1'], ['W2', 'i1', 1, 'v2']]) });
    expect(r!.warehouseOf.get('a')).toBe('W2');
  });

  it('no links or no needs → nothing to choose', () => {
    expect(chooseWarehouses({ links: [], needs: [need('a', 'i', 1)], available: new Map() })).toBeNull();
    expect(chooseWarehouses({ links: ['W1'], needs: [], available: new Map() })).toBeNull();
  });
});
