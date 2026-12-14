import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VARIANT_MOVE } from '@/lib/variant-stock';

/**
 * PC-4 — the movements ledger (`/inventory/movements`) said «RECOLOUR», «SUCCESSOR_OUT» and «SUCCESSOR_IN» in English: the three types the
 * returns desk's piece correction writes had no Arabic word. Every one of them has one now, beside the other types' words.
 */
const screen = readFileSync(join(process.cwd(), 'src/components/screens/InventoryMovementsScreen.tsx'), 'utf8');
const table = screen.slice(screen.indexOf('const TYPE_AR'), screen.indexOf('export function InventoryMovementsScreen'));

describe('the ledger’s words for the piece-correction movements', () => {
  it.each(['RECOLOUR', 'SUCCESSOR_OUT', 'SUCCESSOR_IN'] as const)('%s has an Arabic word, with no Latin letter in it', (type) => {
    expect(Object.keys(VARIANT_MOVE)).toContain(type);
    const m = new RegExp(`\\b${type}:\\s*'([^']+)'`).exec(table);
    expect(m, type).not.toBeNull();
    expect(m![1]).toMatch(/[؀-ۿ]/);
    expect(m![1]).not.toMatch(/[A-Za-z]/);
  });
});
