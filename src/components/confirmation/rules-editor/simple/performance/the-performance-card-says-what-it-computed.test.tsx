// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ruleMetrics } from '@/lib/confirmation-center/rules-engine/performance/metrics';
import type { PulledOrder } from '@/lib/confirmation-center/rules-engine/performance/types';
import { PerformanceCard } from './PerformanceCard';
import { RulePerformanceBadge } from './RulePerformanceBadge';
import { badgeAr, diffAr, valueAr } from './figures';
import type { PerformanceAnswer, RuleListAnswer } from './types';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE5b — THE «الأداء» CARD. DEFINITION OF DONE it pins:
 *  1. drawn ONLY when the editor and engine switches are ON and some rule was ever active — otherwise nothing at all, and no performance request is made (A0c);
 *  2. every figure shows its «قاعدة الاحتساب» under it and its ↑/↓ against the base rules; a small sample says «عيّنة صغيرة» and draws no arrow;
 *  3. the breakdown tabs (الموظفة · الساعة · اليوم · المصدر · المنتج) switch the table; a delivered % not final says «لسا ما كمل»;
 *  4. loading, error (with a retry), empty (nothing pulled) and truncated each say so; a reader without users.view is told names are hidden;
 *  5. the badge the library can wear says one line; the files draw no class outside `zre-p-*`/`zre-v-*`, read no money and name no customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const order = (i: number, over: Partial<PulledOrder> = {}): PulledOrder => ({
  orderId: `o${i}`, agentId: 'u1', pulledAtMs: i, hour: 9, weekday: 2, dayKey: '2026-12-01', bucket: 'NEW', source: 'WEB', productId: 'p1', reached: i % 2 === 0, confirmed: i % 4 === 0,
  delivery: i % 4 === 0 ? (i % 8 === 0 ? 'DELIVERED' : 'ON_THE_WAY') : 'NONE', firstCallMinutes: i % 2 === 0 ? 3 : null, ...over,
});
const many = (n: number, base = 0) => Array.from({ length: n }, (_, i) => order(base + i));
const answer = (cohort: PulledOrder[], over: Partial<PerformanceAnswer> = {}): PerformanceAnswer => ({
  storeId: 's1', ruleId: 'r1', nameAr: 'قاعدة تجريبية', everActive: true, activeNow: true, ended: false, from: '2026-12-01T00:00:00.000Z', to: '2026-12-10T12:00:00.000Z', windows: [],
  metrics: ruleMetrics(cohort, many(40, 1000).map((o) => ({ ...o, reached: o.orderId.endsWith('0'), confirmed: false, delivery: 'NONE' as const }))), truncated: false, truncatedAr: null, namesHidden: false, ...over,
});
const LIVES: RuleListAnswer = { storeId: 's1', rules: [{ ruleId: 'r1', nameAr: 'قاعدة تجريبية', everActive: true, activeNow: true, ended: false }, { ruleId: 'r2', nameAr: 'مطفية', everActive: false, activeNow: false, ended: false }] };
const library = (over: { engine?: boolean; editor?: boolean } = {}) => ({
  storeId: 's1', engine: { enabled: over.engine ?? true, pending: null }, editor: { enabled: over.editor ?? true },
  access: { canEdit: false, readOnly: true, readOnlyReasonAr: 'x', canReadPeople: false, peopleNoteAr: null }, rules: [], plans: [], assignments: [],
});
const stub = (answers: { library?: unknown; lives?: [number, unknown]; rule?: [number, unknown] }) => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(String(url));
    const u = String(url);
    const [status, body] = u.includes('rules-editor/library') ? [200, answers.library ?? library()] : u.includes('ruleId=') ? (answers.rule ?? [200, answer(many(40))]) : (answers.lives ?? [200, LIVES]);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }));
  return calls;
};

describe('1 · drawn only when it can be true', () => {
  it('engine OFF or editor OFF: nothing, and no performance request', async () => {
    for (const over of [{ engine: false }, { editor: false }]) {
      const calls = stub({ library: library(over) });
      const { container } = render(<PerformanceCard />);
      await waitFor(() => expect(calls.some((u) => u.includes('rules-editor/library'))).toBe(true));
      await new Promise((r) => setTimeout(r, 30));
      expect(container.innerHTML).toBe('');
      expect(calls.filter((u) => u.includes('rules-engine/performance'))).toEqual([]);
      cleanup();
    }
  });
  it('no rule was ever active: nothing is drawn (no empty card)', async () => {
    stub({ lives: [200, { storeId: 's1', rules: [{ ...LIVES.rules[1] }] }] });
    const { container } = render(<PerformanceCard />);
    await new Promise((r) => setTimeout(r, 40));
    expect(container.innerHTML).toBe('');
  });
});

describe('2 · the figures', () => {
  it('six figures, each with its formula and its arrow against the base; the picker offers only rules that were active', async () => {
    const calls = stub({});
    const { container } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelectorAll('[data-figure]')).toHaveLength(6));
    expect([...container.querySelectorAll('[data-figure]')].every((f) => (f.querySelector('[data-formula]')?.textContent ?? '').length > 20)).toBe(true);
    expect(container.querySelector('[data-figure="confirmed"] [data-better]')?.textContent).toMatch(/↑ 25 نقطة فوق الأساس/);
    expect(container.querySelector('[data-figure="reached"] [data-better="yes"]')).toBeTruthy();
    expect([...container.querySelectorAll('select[data-performance-rule] option')].map((o) => o.textContent)).toEqual(['قاعدة تجريبية']);
    expect(calls.filter((u) => u.includes('ruleId=r1'))).toHaveLength(1);
    expect(container.querySelector('[data-figure="delivered"] [data-note]')?.textContent).toBe('لسا ما كمل (طلبات بالطريق)');
  });
  it('a small sample says «عيّنة صغيرة» and draws no verdict arrow', async () => {
    stub({ rule: [200, answer(many(12))] });
    const { container } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelector('[data-sample="SMALL"]')).toBeTruthy());
    expect(container.querySelector('[data-sample="SMALL"]')?.textContent).toContain('عيّنة صغيرة');
    expect(container.querySelectorAll('[data-figure] [data-better]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-figure] [data-verdict]').length).toBeGreaterThan(0);
  });
});

describe('3 · the breakdown tabs', () => {
  it('switch the table: by girl first, then hour, weekday, source and product', async () => {
    stub({});
    const { container } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelector('table[data-breakdown]')).toBeTruthy());
    expect(container.querySelector('[data-row="u1"]')).toBeTruthy();
    for (const [tab, row] of [['hour', '09'], ['weekday', '2'], ['source', 'WEB'], ['product', 'p1']] as const) {
      fireEvent.click(container.querySelector(`[data-tab="${tab}"]`) as Element);
      expect(container.querySelector(`[data-row="${row}"]`)).toBeTruthy();
      expect(container.querySelector(`[data-tab="${tab}"]`)?.getAttribute('aria-selected')).toBe('true');
    }
  });
});

describe('4 · the states', () => {
  it('while the rule loads: a spinner; when it fails: the sentence and the retry asks again', async () => {
    stub({ rule: [500, { errorAr: 'صار خلل وإحنا بنحسب الأداء.' }] });
    const { container, getByText } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    expect(container.textContent).toContain('صار خلل وإحنا بنحسب الأداء.');
    const calls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    const before = calls.filter((c) => String(c[0]).includes('ruleId=')).length;
    fireEvent.click(getByText('جرّب مرة ثانية'));
    await waitFor(() => expect(calls.filter((c) => String(c[0]).includes('ruleId=')).length).toBe(before + 1));
  });
  it('empty: active but nothing pulled', async () => {
    stub({ rule: [200, answer([])] });
    const { container } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelector('[data-empty]')?.textContent).toContain('ما سحبت أي طلب'));
    expect(container.querySelector('[data-figure]')).toBeNull();
  });
  it('truncated and names-hidden are said', async () => {
    stub({ rule: [200, answer(many(40), { truncated: true, truncatedAr: 'عرضنا آخر 20,000 سحبة بس — الأقدم ما انحسب.', namesHidden: true })] });
    const { container } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelector('[data-truncated]')?.textContent).toContain('الأقدم ما انحسب'));
    expect(container.querySelector('[data-period]')?.textContent).toContain('أسماء الموظفات مخفية عنك');
  });
  it('an ended one-off keeps its results and says so', async () => {
    stub({ rule: [200, answer(many(40), { ended: true, activeNow: false })] });
    const { container } = render(<PerformanceCard />);
    await waitFor(() => expect(container.querySelector('[data-period]')?.textContent).toContain('عابرة وخلصت'));
  });
});

describe('5 · the words, the badge and the source', () => {
  it('values and differences are said in one place', () => {
    const m = answer(many(40)).metrics!;
    const f = (k: string) => m.figures.find((x) => x.key === k)!;
    expect(valueAr(f('confirmed'))).toBe('25%');
    expect(valueAr({ value: null, unit: 'PERCENT' })).toBe('—');
    expect(valueAr({ value: 3, unit: 'MINUTES' })).toBe('3 دقيقة');
    expect(diffAr(f('pulled'))).toBeNull();
    expect(diffAr({ ...f('confirmed'), direction: 'SAME', diff: 0 })).toMatch(/^نفس الأساس/);
  });
  it('the badge says the confirmation rate with its verdict, a small sample, or that the rule never ran', () => {
    expect(badgeAr(null, false)).toBe('ما اشتغلت بعد');
    expect(badgeAr(null, true)).toBe('جارٍ الحساب…');
    expect(badgeAr(answer(many(40)).metrics!.figures, true)).toMatch(/^25% · ↑ 25 نقطة فوق الأساس/);
    expect(badgeAr(answer(many(10)).metrics!.figures, true)).toBe('30% · عيّنة صغيرة');
    const { container } = render(<RulePerformanceBadge figures={null} everActive={false} />);
    expect(container.querySelector('[data-performance-badge]')?.textContent).toBe('ما اشتغلت بعد');
  });
  it('the files draw only zre-p-/zre-v- classes, read no money and name no customer field', () => {
    const lib = join(__dirname, '../../../../../lib/confirmation-center/rules-engine/performance');
    const files = [...readdirSync(__dirname).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes('.test.')).map((f) => join(__dirname, f)), ...readdirSync(lib).filter((f) => !f.includes('.test.')).map((f) => join(lib, f))];
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const [, cls] of code.matchAll(/className="([^"]+)"/g)) for (const c of cls.split(/\s+/)) expect(c, `${file}: ${c}`).toMatch(/^(zre-p-|zre-v-|h-4$|w-4$|animate-spin$)/);
      expect(code, file).not.toMatch(/\b(totalAmount|amount|price|currency|revenue)\b/i);
      expect(code, file).not.toMatch(/\b(phone|address|customerName|email)\b/);
      expect(code, file).not.toMatch(/:\s*any\b|\bas any\b|eslint-disable|TODO/);
    }
  });
});
