import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * A HAND-WRITTEN BENCH AD SPEND EMITS `ads.manual_spend` (S29) — the REAL `changeBenchSpend` and the REAL outbox writer.
 *
 *  · SHADOW / ON: every new live entry (a spend, or the corrected entry of a correction) stages ONE fact in the SAME transaction as the save — and a refused change stages nothing.
 *  · OFF (the default, anything unreadable), and a call with no place to announce (an old caller): exactly what it was — the settings write has no hook, no outbox row.
 *  · A void adds no entry and says nothing (the contract has no «cancelled spend»).
 *  · The fact is the contract's: entry, store, product, day, amount as text, currency — no customer key.
 * ═════════════════════════════════════════════════════════════════
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => ({
  settings: new Map<string, string>(),
  doc: {} as Record<string, unknown>,
  outbox: [] as Row[],
  hooked: [] as boolean[],
}));

vi.mock('./db', () => ({
  db: { systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (h.settings.has(where.key) ? { value: h.settings.get(where.key) } : null) } },
}));
vi.mock('./apps/events', () => ({ emitErpPoke: async () => 0 }));
vi.mock('./company-settings', () => ({
  // like the real one: the change sees the stored key, the document is rewritten, then the hook runs in the same «transaction» — and if anything throws, the document is put back
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown, hook?: (tx: unknown, next: unknown) => Promise<void>) => {
    h.hooked.push(!!hook);
    const savedDoc = JSON.parse(JSON.stringify(h.doc));
    const stagedHere: Row[] = [];
    const tx = {
      systemSetting: { findUnique: async ({ where }: { where: { key: string } }) => (h.settings.has(where.key) ? { value: h.settings.get(where.key) } : null) },
      $queryRaw: async (_s: TemplateStringsArray, companyId: string, type: string, key: string | null, payload: string) => {
        stagedHere.push({ companyId, type, key, payload: JSON.parse(payload) });
        return [{ id: BigInt(stagedHere.length) }];
      },
      $executeRaw: async () => 0,
    };
    try {
      const next = change(h.doc[key]);
      h.doc[key] = next;
      if (hook) await hook(tx, next);
      h.outbox.push(...stagedHere);
      return next;
    } catch (e) {
      h.doc = savedDoc;
      throw e;
    }
  },
}));

import { changeBenchSpend } from './bench-book';
import { addSpend, correctSpend, voidSpend, BenchRefused } from './bench-spend';

const announce = { storeId: 'bench-store', countryId: 'k1', currencyCode: 'jod', minorUnit: 3 };
const base = { byId: 'u1', at: '2026-12-10T08:00:00.000Z', today: '2026-12-10', minorUnit: 3 };

beforeEach(() => {
  h.settings.clear();
  h.settings.set('erp.link:c1', '{"on":true}');
  h.doc = {};
  h.outbox = [];
  h.hooked = [];
});

describe('SHADOW and ON announce a new entry in the same transaction as its save', () => {
  for (const mode of ['SHADOW', 'ON'] as const) {
    it(`${mode}: a spend stages one ads.manual_spend with the contract’s fields`, async () => {
      h.settings.set('erp.money.mode:k1', `{"mode":"${mode}"}`);
      const out = await changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e1', day: '2026-12-09', amount: 12.5 }), announce);
      expect(out).toHaveLength(1);
      expect(h.outbox).toHaveLength(1);
      expect(h.outbox[0]).toEqual({
        companyId: 'c1', type: 'ads.manual_spend', key: 'c1:ads.manual_spend:e1',
        payload: { entry_id: 'e1', store_id: 'bench-store', product_id: 'p1', day: '2026-12-09', amount: '12.500', currency: 'JOD' },
      });
    });
  }

  it('a correction announces the NEW entry only (the old one is voided, and a void says nothing)', async () => {
    h.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    await changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e1', day: '2026-12-09', amount: 10 }), announce);
    h.outbox = [];
    await changeBenchSpend('c1', 'p1', (l) => correctSpend(l, { ...base, entryId: 'e1', newId: 'e2', amount: 14, reason: 'تصحيح' }), announce);
    expect(h.outbox.map((e) => e.payload.entry_id)).toEqual(['e2']);
    expect(h.outbox[0].payload.amount).toBe('14.000');
    h.outbox = [];
    await changeBenchSpend('c1', 'p1', (l) => voidSpend(l, { entryId: 'e2', reason: 'غلط', byId: 'u1', at: base.at }), announce);
    expect(h.outbox).toEqual([]);
  });

  it('a refused change stages nothing (and saves nothing)', async () => {
    h.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    await changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e1', day: '2026-12-09', amount: 10 }), announce);
    h.outbox = [];
    await expect(changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e2', day: '2026-12-09', amount: 11 }), announce)).rejects.toBeInstanceOf(BenchRefused);
    expect(h.outbox).toEqual([]);
  });

  it('the link off: the spend is saved as always and nothing is staged', async () => {
    h.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    h.settings.set('erp.link:c1', '{"on":false}');
    expect(await changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e1', day: '2026-12-09', amount: 10 }), announce)).toHaveLength(1);
    expect(h.outbox).toEqual([]);
  });
});

describe('OFF is what it was', () => {
  it.each([['no row', null], ['OFF', '{"mode":"OFF"}'], ['garbage', 'nope'], ['an unknown word', '{"mode":"on"}']])('%s: no hook, no outbox row, the same list', async (_n, row) => {
    if (row !== null) h.settings.set('erp.money.mode:k1', row);
    const out = await changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e1', day: '2026-12-09', amount: 12.5 }), announce);
    expect(out.map((e) => [e.id, e.day, e.amount])).toEqual([['e1', '2026-12-09', 12.5]]);
    expect(h.hooked).toEqual([false]);
    expect(h.outbox).toEqual([]);
  });

  it('a caller that gives no place to announce (the old call) is unchanged even with the mode ON', async () => {
    h.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    await changeBenchSpend('c1', 'p1', (l) => addSpend(l, { ...base, id: 'e1', day: '2026-12-09', amount: 12.5 }));
    expect(h.hooked).toEqual([false]);
    expect(h.outbox).toEqual([]);
  });
});
