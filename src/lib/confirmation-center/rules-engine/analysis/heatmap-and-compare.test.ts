import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cellSentence, confirmedHeatmap, type HeatOrder } from './heatmap';
import { compareRules, LOW_OVERLAP_AR, MIN_SHARED_CELLS, NO_ORDERS_AR, SMALL_VERDICT_AR } from './compare';

/** Seeded, hand-computed cohorts. `n` orders in a cell, the first `ok` confirmed, all dealt by `rules`. */
let seq = 0;
function cell(hour: number, weekday: number, n: number, ok: number, rules: string[]): HeatOrder[] {
  return Array.from({ length: n }, (_, i) => ({
    orderId: `o${seq++}`, agentId: 'A', pulledAtMs: 0, hour, weekday, dayKey: '2026-12-01', bucket: 'NEW' as const, source: 'WEB', productId: null,
    reached: i < ok, confirmed: i < ok, delivery: 'NONE' as const, firstCallMinutes: 5, rules,
  }));
}
const name = (id: string) => `قاعدة ${id}`;

describe('confirmedHeatmap', () => {
  const orders = [...cell(14, 0, 48, 30, ['X']), ...cell(14, 0, 2, 0, ['Y']), ...cell(9, 1, 10, 5, []), ...cell(9, 2, 4, 4, ['Y', 'X'])];
  const map = confirmedHeatmap(orders);
  const at = (h: number, w: number) => map.cells.find((c) => c.hour === h && c.weekday === w)!;

  it('counts numerator and denominator per cell and the percent from them', () => {
    expect(at(14, 0)).toMatchObject({ pulled: 50, confirmed: 30, confirmedPct: 60, sample: 'OK' });
    expect(at(9, 1)).toMatchObject({ pulled: 10, confirmed: 5, confirmedPct: 50, sample: 'SMALL' });
  });
  it('draws only the hours pulled in, all seven weekdays, and a zero denominator is null never 0', () => {
    expect(map.hours).toEqual([9, 14]);
    expect(map.cells).toHaveLength(14);
    expect(at(14, 3)).toMatchObject({ pulled: 0, confirmedPct: null, sample: 'NONE', topRuleId: null });
  });
  it('overlays the rule that dealt most of the cell, the smaller id on a tie, none when the base dealt', () => {
    expect(at(14, 0)).toMatchObject({ topRuleId: 'X', topRuleOrders: 48 });
    expect(at(9, 2)).toMatchObject({ topRuleId: 'X', topRuleOrders: 4 });
    expect(at(9, 1).topRuleId).toBeNull();
  });
  it('totals, an explicit hour list, and determinism whatever the order', () => {
    expect(map).toMatchObject({ pulled: 64, confirmed: 39, sample: 'OK' });
    expect(confirmedHeatmap(orders, [14]).pulled).toBe(50);
    expect(confirmedHeatmap([...orders].reverse())).toEqual(map);
    expect(map.ruleAr).toContain('÷');
  });
  it('says the sentence, small samples and empty cells included', () => {
    expect(cellSentence(at(14, 0), name)).toBe('الأحد 14:00 — 60% تأكيد من 50 طلب — بقاعدة قاعدة X');
    expect(cellSentence(at(9, 1), name)).toBe('الاثنين 09:00 — 50% تأكيد من 10 طلب — بالقواعد الأساسية — عيّنة صغيرة');
    expect(cellSentence(at(14, 3), name)).toContain('ما انسحب');
  });
});

describe('compareRules', () => {
  const grid = [[10, 0], [10, 1], [11, 0], [11, 1]];
  const make = (ids: string[], ok: number) => grid.flatMap(([h, w]) => cell(h, w, 10, ok, ids)); // 40 orders each
  const A = { ruleIds: ['A'], labelAr: 'قاعدة A' };
  const B = { ruleIds: ['B'], labelAr: 'قاعدة B' };

  it('compares on the same cells, with the difference, the better side, and a verdict when both ≥ 30', () => {
    const c = compareRules([...make(['A'], 7), ...make(['B'], 5)], A, B);
    expect(c.status).toBe('OK');
    expect(c).toMatchObject({ sharedCells: 4, winner: 'A' });
    const row = c.rows.find((r) => r.key === 'confirmed')!;
    expect(row).toMatchObject({ diff: 20, direction: 'UP', better: 'A' });
    expect(row.a).toMatchObject({ value: 70, numerator: 28, denominator: 40 });
    expect(row.a.ruleAr).toContain('÷');
    expect(c.verdictAr).toContain('قاعدة A');
  });
  it('cuts both arms to the shared cells only', () => {
    const c = compareRules([...make(['A'], 7), ...make(['B'], 5), ...cell(20, 6, 40, 40, ['A'])], A, B);
    expect(c.a.orders).toBe(40);
  });
  it('a plan is the union of its rules; an order both arms dealt is in neither', () => {
    const c = compareRules([...make(['A1'], 7), ...make(['A2'], 7), ...make(['B'], 5), ...cell(10, 0, 3, 3, ['A1', 'B'])], { ruleIds: ['A1', 'A2'], labelAr: 'خطة' }, B);
    expect(c.bothDealt).toBe(3);
    expect(c.a.orders).toBe(80);
  });
  it('small samples give no verdict, equal arms no winner, too little overlap or no orders says so', () => {
    const few = (ids: string[]) => grid.flatMap(([h, w]) => cell(h, w, 5, 3, ids));
    const small = compareRules([...few(['A']), ...few(['B'])], A, B);
    expect(small).toMatchObject({ winner: null, verdictAr: SMALL_VERDICT_AR });
    expect(compareRules([...make(['A'], 5), ...make(['B'], 5)], A, B)).toMatchObject({ winner: 'TIE' });
    expect(compareRules([...cell(1, 0, 40, 20, ['A']), ...cell(2, 1, 40, 20, ['B'])], A, B)).toMatchObject({ status: 'LOW_OVERLAP', rows: [], verdictAr: LOW_OVERLAP_AR });
    expect(MIN_SHARED_CELLS).toBe(3);
    expect(compareRules(make(['A'], 5), A, B)).toMatchObject({ status: 'NO_ORDERS', verdictAr: NO_ORDERS_AR });
  });
  it('is deterministic whatever the order of the orders', () => {
    const all = [...make(['A'], 7), ...make(['B'], 5)];
    expect(compareRules([...all].reverse(), A, B)).toEqual(compareRules(all, A, B));
  });
});

describe('the analysis folder holds no money and no customer field', () => {
  const dir = join(__dirname);
  for (const file of ['heatmap.ts', 'compare.ts', 'experiment.ts']) {
    it(file, () => {
      const code = readFileSync(join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code).not.toMatch(/\b(amount|price|total|currency|phone|address|customerName|customer)\b/i);
    });
  }
});
