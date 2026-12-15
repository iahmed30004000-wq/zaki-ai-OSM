import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readMovementsPage } from './erp-client';
import { movementTypeLabel } from './movement-type';

/** The ERP's own schema of the answer (copied from zaki-erp `contracts/erp-oms.v1/schemas/store-movements.response.json`), so a drift on either side fails here. */
const schema = JSON.parse(readFileSync(join(process.cwd(), 'src/lib/erp/fixtures/store-movements.response.json'), 'utf8')) as {
  required: string[];
  properties: { items: { items: { required: string[]; properties: Record<string, { type?: string; minLength?: number }> } } };
};
const item = schema.properties.items.items;

describe('«حركات المتجر» kind of movement', () => {
  it('the contract types it as any text, so the screen cannot rely on the ERP’s wording', () => {
    expect(item.properties.type).toMatchObject({ type: 'string', minLength: 1 });
  });

  it('the seven fields the order system keeps are exactly the contract’s required ones', () => {
    const page = readMovementsPage({ items: [{ number: 'E-1', wallet_id: 'w1', direction: 'OUT', amount: '1.000', currency: 'JOD', type: 'مصروف', occurred_on: '2026-12-10', extra: 'x' }], next_cursor: null });
    expect(Object.keys(page!.items[0]).sort()).toEqual([...item.required].sort());
    expect(schema.required.sort()).toEqual(['items', 'next_cursor']);
  });

  it('an Arabic word stays, a known code reads in Arabic, anything else is a dash — no English on screen', () => {
    expect(movementTypeLabel('مصروف')).toBe('مصروف');
    expect(movementTypeLabel('تحويل طالع')).toBe('تحويل طالع');
    expect(movementTypeLabel('EXPENSE')).toBe('مصروف');
    expect(movementTypeLabel('partner_draw')).toBe('سحب شريك');
    for (const odd of ['SOMETHING_NEW', 'expense paid', 'مصروف (paid)', '']) expect(movementTypeLabel(odd), odd).toBe('—');
  });
});
