import { describe, expect, it } from 'vitest';
import { ALERT_ONLY_DOORS } from './confirmation-center/rules-engine/duplicates/decide';
import { INTAKE_DOORS } from './confirmation-center/rules-engine/registry';
import { repoFile, stripComments } from './guard-source';

/**
 * P4 — ONE DUPLICATES FUNCTION, SEVEN DOORS. Every door an order enters by calls `handleIntakeDuplicates` once, after the order is saved, naming itself. The doors are `INTAKE_DOORS` (the registry's own
 * list, what an owner's rule may name): this table must say the same seven, so a door added to the registry — or to the code — has to be named here and has to call the function.
 */

/** door → the file that calls the function for it, and the text of the call. The landing page / storefront and the abandoned cart are one file (the abandoned cart is the same order engine with a cart attached). */
const DOORS: Record<(typeof INTAKE_DOORS)[number], { file: string; call: RegExp }> = {
  PUBLIC_ORDER: { file: 'src/lib/public-order.ts', call: /door:\s*surface\.abandonedCartId\s*\?\s*'ABANDONED_CART'\s*:\s*'PUBLIC_ORDER'/ },
  ABANDONED_CART: { file: 'src/lib/public-order.ts', call: /'ABANDONED_CART'/ },
  MANUAL_FORM: { file: 'src/app/api/orders/route.ts', call: /door:\s*'MANUAL_FORM'/ },
  AI_INTAKE: { file: 'src/app/api/orders/ai-intake/route.ts', call: /door:\s*'AI_INTAKE'/ },
  API_V1: { file: 'src/lib/v1/order-intake.ts', call: /door:\s*'API_V1'/ },
  TELEGRAM: { file: 'src/lib/telegram/order-creation.ts', call: /door:\s*'TELEGRAM'/ },
  FILE_IMPORT: { file: 'src/app/api/orders/import/migrate/route.ts', call: /door:\s*'FILE_IMPORT'/ },
};

const code = (rel: string) => stripComments(repoFile(rel));

describe('the seven doors', () => {
  it('are the registry’s own seven, and no door is missing from this table or invented in it', () => {
    expect(Object.keys(DOORS).sort()).toEqual([...INTAKE_DOORS].sort());
    expect(INTAKE_DOORS).toHaveLength(7);
  });

  it.each(Object.entries(DOORS))('%s calls the one function, naming itself', (door, { file, call }) => {
    const src = code(file);
    expect(src, `${file}: the import`).toMatch(/import \{ handleIntakeDuplicates \} from '[^']*rules-engine\/duplicates\/intake'/);
    expect(src, `${file}: the call for ${door}`).toMatch(/await handleIntakeDuplicates\(/);
    expect(src, `${file}: names ${door}`).toMatch(call);
  });

  it('nobody calls the advisory flag by itself any more: the one function does, for the doors where somebody is on the phone', () => {
    for (const { file } of Object.values(DOORS)) expect(code(file), file).not.toMatch(/\bflagRecentTwins\b/);
    const one = code('src/lib/confirmation-center/rules-engine/duplicates/intake.ts');
    expect(one).toMatch(/flagRecentTwins\(/);
    expect(one).toMatch(/!\(ask\.door in ALERT_ONLY_DOORS\)/);
  });

  it('exactly one door is alert only, with its reason, and it is the file import', () => {
    expect(Object.keys(ALERT_ONLY_DOORS)).toEqual(['FILE_IMPORT']);
    expect(ALERT_ONLY_DOORS.FILE_IMPORT.length).toBeGreaterThan(20);
    expect(code('src/lib/recent-twin-order.ts')).not.toMatch(/old-order migration — dated history/);
    expect(repoFile('src/lib/recent-twin-order.ts')).toMatch(/ALERT ONLY and on the order's own date/);
  });

  it('the function neither refuses nor moves anything: it writes a history row and an alert, never an order, a line, a customer, a price or stock', () => {
    const src = code('src/lib/confirmation-center/rules-engine/duplicates/intake.ts');
    expect(src).not.toMatch(/\bthrow\s/);
    expect(src).not.toMatch(/NextResponse|status:\s*4\d\d/);
    const writes = [...src.matchAll(/\.(\w+)\.(create|update|updateMany|delete|deleteMany|upsert|createMany)\(/g)].map((m) => `${m[1]}.${m[2]}`);
    expect(writes).toEqual(['orderActivity.create']);
  });
});
