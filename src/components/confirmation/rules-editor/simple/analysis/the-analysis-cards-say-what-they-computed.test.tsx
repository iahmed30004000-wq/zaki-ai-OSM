// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cellSentence, confirmedHeatmap, type HeatOrder } from '@/lib/confirmation-center/rules-engine/analysis/heatmap';
import { compareRules } from '@/lib/confirmation-center/rules-engine/analysis/compare';
import { judgeExperiment } from '@/lib/confirmation-center/rules-engine/analysis/experiment';
import type { Experiment } from '@/lib/confirmation-center/rules-engine/model';
import { AnalysisCards } from './AnalysisCards';
import { EngineReadProvider } from '../state/engineRead';
import { letterIndex, levelOf } from './words';
import type { CompareAnswer, ExperimentsAnswer, HeatmapAnswer } from './types';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE5c3 — THE «التحليل» CARDS. DEFINITION OF DONE it pins:
 *  1. drawn ONLY when the editor and engine switches are ON — otherwise nothing and no analysis request (A0c); each card draws nothing while it has nothing true to say;
 *  2. the heatmap: every cell the door's own number, a sentence on hover and on focus, «عيّنة صغيرة» marked, the rule's letter and a legend, the «قاعدة الاحتساب» under the grid;
 *  3. compare: two selects, the figures side by side with ↑/↓ and the formula under each, the verdict sentence, «عيّنة صغيرة — ما في حكم», the overlap refusal;
 *  4. experiments: the creator only for someone who can edit (a supervisor reads results), «ابدأ تجربة» posts the real body, the engine's Arabic refusal shows, «الغي» posts, «لسا ما كمّلت عيّنة كافية» before the sample;
 *  5. loading and error (with a retry) say so; the files draw only zre-a-/zre-p-/zre-v- classes, read no money, name no customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

let seq = 0;
const cell = (hour: number, weekday: number, n: number, ok: number, rules: string[]): HeatOrder[] =>
  Array.from({ length: n }, (_, i) => ({ orderId: `o${seq++}`, agentId: 'A', pulledAtMs: 0, hour, weekday, dayKey: '2026-12-01', bucket: 'NEW' as const, source: 'WEB', productId: null, reached: i < ok, confirmed: i < ok, delivery: 'NONE' as const, firstCallMinutes: 5, rules }));
const name = (id: string) => `قاعدة ${id}`;
const grid = [[10, 0], [10, 1], [11, 0], [11, 1]];
const make = (ids: string[], ok: number) => grid.flatMap(([h, w]) => cell(h, w, 10, ok, ids));

const heatmapAnswer = (orders: HeatOrder[]): HeatmapAnswer => {
  const heatmap = confirmedHeatmap(orders);
  return {
    storeId: 's1', from: '2026-11-12T00:00:00.000Z', to: '2026-12-10T12:00:00.000Z', timezone: 'UTC', truncated: false, truncatedAr: null,
    heatmap: { ...heatmap, cells: heatmap.cells.map((c) => ({ ...c, sentenceAr: cellSentence(c, name), topRuleNameAr: c.topRuleId ? name(c.topRuleId) : null, rules: c.rules.map((r) => ({ ...r, nameAr: name(r.ruleId) })) })) },
  };
};
const compareAnswer = (orders: HeatOrder[]): CompareAnswer => ({ storeId: 's1', kind: 'rule', from: 'x', to: 'y', truncated: false, truncatedAr: null, comparison: compareRules(orders, { ruleIds: ['r1'], labelAr: 'قاعدة r1' }, { ruleIds: ['r2'], labelAr: 'قاعدة r2' }) });
const EXP: Experiment = { id: 't1', nameAr: 'تجربة الصبح', ruleAId: 'r1', ruleBId: 'r2', armRuleIds: { a: ['exp-t1-d1-a'], b: ['exp-t1-d2-b'] }, startDate: '2026-12-09', days: 2, status: 'RUNNING' };
const experiments = (over: Partial<ExperimentsAnswer> = {}, orders: HeatOrder[] = []): ExperimentsAnswer => ({
  storeId: 's1', today: '2026-12-10', canEdit: true, engineEnabled: true, truncated: false, rules: [{ ruleId: 'r1', nameAr: 'قاعدة r1' }, { ruleId: 'r2', nameAr: 'قاعدة r2' }],
  experiments: [{ ...EXP, lastDay: '2026-12-10', ruleANameAr: 'قاعدة r1', ruleBNameAr: 'قاعدة r2', verdict: judgeExperiment(EXP, orders, '2026-12-10', name) }], ...over,
});
const library = (over: { engine?: boolean; editor?: boolean } = {}) => ({
  storeId: 's1', engine: { enabled: over.engine ?? true, pending: null }, editor: { enabled: over.editor ?? true },
  access: { canEdit: true, readOnly: false, readOnlyReasonAr: null, canReadPeople: false, peopleNoteAr: null }, rules: [], plans: [{ id: 'p1', nameAr: 'خطة 1', enabled: true, ruleIds: ['r1'] }, { id: 'p2', nameAr: 'خطة 2', enabled: true, ruleIds: ['r2'] }], assignments: [],
});
const LIVES = { storeId: 's1', rules: [{ ruleId: 'r1', nameAr: 'قاعدة r1', everActive: true, activeNow: true, ended: false }, { ruleId: 'r2', nameAr: 'قاعدة r2', everActive: true, activeNow: true, ended: false }] };

interface Stub { library?: unknown; heatmap?: [number, unknown]; compare?: [number, unknown]; experiments?: [number, unknown]; lives?: unknown; post?: [number, unknown] }
const stub = (a: Stub = {}) => {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    const [status, body] =
      init?.method === 'POST' ? (a.post ?? [200, { experiment: { id: 'x1' } }])
      : u.includes('rules-editor/library') ? [200, a.library ?? library()]
      : u.includes('analysis/heatmap') ? (a.heatmap ?? [200, heatmapAnswer(make(['r1'], 7))])
      : u.includes('analysis/compare') ? (a.compare ?? [200, compareAnswer([...make(['r1'], 7), ...make(['r2'], 5)])])
      : u.includes('rules-engine/experiments') ? (a.experiments ?? [200, experiments()])
      : [200, a.lives ?? LIVES];
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }));
  return calls;
};
const analysis = (calls: { url: string }[]) => calls.filter((c) => /analysis\/|rules-engine\/experiments/.test(c.url));

describe('1 · drawn only when it can be true', () => {
  it('engine OFF or editor OFF: nothing, and no analysis request', async () => {
    for (const over of [{ engine: false }, { editor: false }]) {
      const calls = stub({ library: library(over) });
      const { container } = render(<AnalysisCards />);
      await waitFor(() => expect(calls.some((c) => c.url.includes('rules-editor/library'))).toBe(true));
      await new Promise((r) => setTimeout(r, 30));
      expect(container.innerHTML).toBe('');
      expect(analysis(calls)).toEqual([]);
      cleanup();
    }
  });
  it('nothing was pulled, fewer than two rules, no experiment and nobody to start one: no card at all', async () => {
    stub({ heatmap: [200, heatmapAnswer([])], lives: { storeId: 's1', rules: [LIVES.rules[0]] }, library: { ...library(), plans: [] }, experiments: [200, experiments({ canEdit: false, experiments: [] })] });
    const { container } = render(<AnalysisCards />);
    await new Promise((r) => setTimeout(r, 60));
    expect(container.querySelector('[data-view="heatmap"],[data-view="compare"],[data-view="experiments"]')).toBeNull();
  });
});

describe('2 · the heatmap', () => {
  it('each cell carries its own number; hover and focus say the sentence; small samples are marked; the letter, the legend and the formula are there', async () => {
    stub();
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('table[data-heatmap]')).toBeTruthy());
    const c = container.querySelector('[data-cell="10-0"]') as HTMLElement;
    expect(c.textContent).toContain('70%');
    expect(c.getAttribute('data-level')).toBe('3');
    expect(c.getAttribute('data-sample')).toBe('SMALL'); // 10 orders < 30
    expect(c.getAttribute('aria-label')).toMatch(/^الأحد 10:00 — 70% تأكيد من 10 طلب — بقاعدة قاعدة r1 — عيّنة صغيرة$/);
    expect(container.querySelector('[data-cell-sentence]')?.textContent).toContain('مرّر');
    fireEvent.mouseEnter(c);
    expect(container.querySelector('[data-cell-sentence]')?.textContent).toBe(c.getAttribute('aria-label'));
    fireEvent.mouseLeave(c);
    fireEvent.focus(container.querySelector('[data-cell="11-1"]') as HTMLElement);
    expect(container.querySelector('[data-cell-sentence]')?.textContent).toMatch(/^الاثنين 11:00/);
    expect(container.querySelector('[data-legend]')?.textContent).toMatch(/عيّنة صغيرة[\s\S]*قاعدة r1/);
    expect(container.querySelector('[data-view="heatmap"] [data-formula]')?.textContent).toContain('÷');
    expect(container.querySelectorAll('.zre-a-cell[data-level="none"]').length).toBeGreaterThan(0); // a cell nobody pulled in says so, and is no button
    expect(container.querySelector('.zre-a-scroll')).toBeTruthy(); // the phone scrolls inside its own container
  });
  it('the shade steps and the rule letters are pure', () => {
    expect([null, 0, 19, 20, 59, 60, 79, 80, 100].map(levelOf)).toEqual([null, 0, 0, 1, 2, 3, 3, 4, 4]);
    expect([...letterIndex([{ rules: [{ ruleId: 'b' }] }, { rules: [{ ruleId: 'a' }, { ruleId: 'b' }] }]).entries()]).toEqual([['b', 'أ'], ['a', 'ب']]);
  });
  it('an error says so with a retry', async () => {
    const calls = stub({ heatmap: [429, { errorAr: 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب', code: 'RATE_LIMITED' }] });
    const { container, getByRole } = render(<AnalysisCards />);
    await waitFor(() => expect(container.textContent).toContain('طلبات كتير ورا بعض'));
    fireEvent.click(getByRole('button', { name: 'جرّب مرة ثانية' }));
    await waitFor(() => expect(calls.filter((c) => c.url.includes('analysis/heatmap'))).toHaveLength(2));
  });
});

describe('3 · compare', () => {
  it('two selects, the figures side by side with the arrow and the formula under each, the verdict', async () => {
    const calls = stub({ compare: [200, compareAnswer([...make(['r1'], 7), ...make(['r2'], 5)])] });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('table[data-compare-table]')).toBeTruthy());
    expect(calls.filter((c) => c.url.includes('analysis/compare'))[0].url).toContain('kind=rule&a=r1&b=r2');
    const row = container.querySelector('tr[data-row="confirmed"]') as HTMLElement;
    expect(row.textContent).toContain('70%');
    expect(row.textContent).toContain('50%');
    expect(row.textContent).toMatch(/↑ 20 نقطة/);
    expect(row.querySelectorAll('[data-formula]')).toHaveLength(2);
    expect(row.querySelector('[data-better="yes"]')).toBeTruthy();
    expect(container.querySelector('[data-view="compare"] [data-verdict]')?.textContent).toContain('الأفضل بنسبة التأكيد: قاعدة r1');
    expect([...container.querySelectorAll('[data-compare-kind] option')].map((o) => o.textContent)).toEqual(['قاعدتين', 'خطتين']);
  });
  it('a small sample says «عيّنة صغيرة — ما في حكم»; the picker re-asks; the same rule twice is refused on the screen', async () => {
    const few = (ids: string[]) => grid.flatMap(([h, w]) => cell(h, w, 5, 3, ids));
    const calls = stub({ compare: [200, compareAnswer([...few(['r1']), ...few(['r2'])])] });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('[data-view="compare"] [data-verdict]')?.textContent).toBe('عيّنة صغيرة — ما في حكم'));
    fireEvent.change(container.querySelector('[data-compare-kind]') as HTMLElement, { target: { value: 'plan' } });
    await waitFor(() => expect(calls.some((c) => c.url.includes('kind=plan&a=p1&b=p2'))).toBe(true));
    fireEvent.change(container.querySelector('[data-compare-b]') as HTMLElement, { target: { value: 'p1' } });
    await waitFor(() => expect(container.querySelector('[data-view="compare"] [data-empty]')?.textContent).toContain('مختلفتين'));
  });
  it('too little overlap is said instead of a table', async () => {
    stub({ compare: [200, compareAnswer([...cell(1, 0, 40, 20, ['r1']), ...cell(2, 1, 40, 20, ['r2'])])] });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('[data-view="compare"] [data-status="LOW_OVERLAP"]')).toBeTruthy());
    expect(container.querySelector('table[data-compare-table]')).toBeNull();
  });
});

describe('3b · only plans to compare', () => {
  it('with fewer than two rules active the plans are what is compared, with no click needed', async () => {
    const calls = stub({ lives: { storeId: 's1', rules: [LIVES.rules[0]] } });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('table[data-compare-table]')).toBeTruthy());
    expect(calls.some((c) => c.url.includes('kind=plan&a=p1&b=p2'))).toBe(true);
    expect([...container.querySelectorAll('[data-compare-kind] option')].map((o) => o.textContent)).toEqual(['خطتين']);
  });
});

describe('4 · experiments', () => {
  it('the owner starts one: the real body is posted, then the list is read again', async () => {
    const calls = stub({ experiments: [200, experiments({ experiments: [] })] });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('form[data-creator]')).toBeTruthy());
    expect((container.querySelector('[data-x-start-button]') as HTMLButtonElement).disabled).toBe(true); // no name yet
    fireEvent.change(container.querySelector('[data-x-name]') as HTMLElement, { target: { value: 'تجربة الصبح' } });
    fireEvent.change(container.querySelector('[data-x-days]') as HTMLElement, { target: { value: '6' } });
    fireEvent.submit(container.querySelector('form[data-creator]') as HTMLElement);
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ action: 'start', nameAr: 'تجربة الصبح', ruleAId: 'r1', ruleBId: 'r2', startDate: '2026-12-10', days: 6 });
    await waitFor(() => expect(calls.filter((c) => !c.method || c.method === 'GET').filter((c) => c.url.endsWith('/experiments')).length).toBeGreaterThan(1));
  });
  it('the engine’s own Arabic refusal (a conflict) is shown and nothing is claimed', async () => {
    stub({ experiments: [200, experiments({ experiments: [] })], post: [409, { errorAr: 'في تعارض بالقواعد، فما انحفظ إشي. صلّح كل تعارض وجرّب.', code: 'RULE_CONFLICTS' }] });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('form[data-creator]')).toBeTruthy());
    fireEvent.change(container.querySelector('[data-x-name]') as HTMLElement, { target: { value: 'تجربة' } });
    fireEvent.submit(container.querySelector('form[data-creator]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-x-error]')?.textContent).toContain('في تعارض بالقواعد'));
  });
  it('a supervisor reads results and has no «ابدأ تجربة» and no cancel; before the sample the verdict waits', async () => {
    stub({ experiments: [200, experiments({ canEdit: false })] });
    const { container } = render(<AnalysisCards />);
    await waitFor(() => expect(container.querySelector('[data-experiment="t1"]')).toBeTruthy());
    expect(container.querySelector('form[data-creator]')).toBeNull();
    expect(container.querySelector('[data-x-cancel]')).toBeNull();
    expect(container.querySelector('[data-experiment="t1"] [data-verdict]')?.textContent).toContain('لسا ما كمّلت عيّنة كافية');
    expect(container.querySelector('[data-experiment="t1"] [data-sizes]')?.textContent).toContain('0 طلب');
  });
  it('a finished one shows the winner, its sizes and its formula; «الغي» posts for a running one', async () => {
    const orders = [...cell(10, 2, 40, 20, ['exp-t1-d1-a']), ...cell(10, 2, 40, 30, ['exp-t1-d2-b'])];
    const done = { ...EXP, status: 'ENDED' as const };
    const a = experiments({ experiments: [{ ...done, lastDay: '2026-12-10', ruleANameAr: 'قاعدة r1', ruleBNameAr: 'قاعدة r2', verdict: judgeExperiment(done, orders, '2026-12-12', name) }] });
    stub({ experiments: [200, a] });
    const first = render(<AnalysisCards />);
    await waitFor(() => expect(first.container.querySelector('[data-experiment="t1"][data-status="ENDED"]')).toBeTruthy());
    expect(first.container.querySelector('[data-experiment="t1"] [data-verdict]')?.textContent).toContain('الفايزة: قاعدة r2 (75%)');
    expect(first.container.querySelector('[data-experiment="t1"] [data-formula]')?.textContent).toContain('÷');
    expect(first.container.querySelector('[data-x-cancel]')).toBeNull();
    cleanup();
    const calls = stub({ experiments: [200, experiments()] });
    const second = render(<AnalysisCards />);
    await waitFor(() => expect(second.container.querySelector('[data-x-cancel]')).toBeTruthy());
    fireEvent.click(second.container.querySelector('[data-x-cancel]') as HTMLElement);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ action: 'cancel', id: 't1' }));
  });
});

describe('4b · inside the editor (D-11): the card sends the editor\'s read and hands the new savedAt back', () => {
  const inEditor = (adopt: (savedAt: string) => void) => render(<EngineReadProvider value={{ savedAt: '2026-12-01T08:00:00.000Z', adopt }}><AnalysisCards /></EngineReadProvider>);

  it('«ابدأ تجربة»: the read travels with the body and the door\'s new savedAt becomes the editor\'s — her own experiment is never «somebody saved since»', async () => {
    const calls = stub({ experiments: [200, experiments({ experiments: [] })], post: [200, { experiment: { id: 'x1' }, savedAt: '2026-12-10T12:00:00.000Z' }] });
    const adopt = vi.fn();
    const { container } = inEditor(adopt);
    await waitFor(() => expect(container.querySelector('form[data-creator]')).toBeTruthy());
    fireEvent.change(container.querySelector('[data-x-name]') as HTMLElement, { target: { value: 'تجربة الصبح' } });
    fireEvent.submit(container.querySelector('form[data-creator]') as HTMLElement);
    await waitFor(() => expect(adopt).toHaveBeenCalledWith('2026-12-10T12:00:00.000Z'));
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ action: 'start', savedAt: '2026-12-01T08:00:00.000Z' });
  });

  it('«الغي»: the same', async () => {
    const calls = stub({ experiments: [200, experiments()], post: [200, { experiment: { id: 't1' }, savedAt: '2026-12-10T12:00:00.000Z' }] });
    const adopt = vi.fn();
    const { container } = inEditor(adopt);
    await waitFor(() => expect(container.querySelector('[data-x-cancel]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-x-cancel]') as HTMLElement);
    await waitFor(() => expect(adopt).toHaveBeenCalledWith('2026-12-10T12:00:00.000Z'));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ action: 'cancel', id: 't1', savedAt: '2026-12-01T08:00:00.000Z' });
  });

  it('NEGATIVE: somebody else saved since — the door\'s refusal is shown and the editor adopts nothing', async () => {
    stub({ experiments: [200, experiments({ experiments: [] })], post: [409, { errorAr: 'حدا حفظ القواعد بعد ما فتحت الصفحة، فما انعمل إشي بالتجربة. حمّل الصفحة من جديد وجرّب.', code: 'SAVED_SINCE' }] });
    const adopt = vi.fn();
    const { container } = inEditor(adopt);
    await waitFor(() => expect(container.querySelector('form[data-creator]')).toBeTruthy());
    fireEvent.change(container.querySelector('[data-x-name]') as HTMLElement, { target: { value: 'تجربة' } });
    fireEvent.submit(container.querySelector('form[data-creator]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-x-error]')?.textContent).toContain('حدا حفظ القواعد'));
    expect(adopt).not.toHaveBeenCalled();
  });
});

describe('5 · the files', () => {
  it('draw only zre-a-/zre-p-/zre-v- classes, read no money, name no customer field, hold no any / TODO / disabled lint', () => {
    const files = readdirSync(__dirname).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes('.test.')).map((f) => join(__dirname, f));
    expect(files.length).toBeGreaterThan(7);
    for (const file of files) {
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const [, cls] of code.matchAll(/className="([^"]+)"/g)) for (const c of cls.split(/\s+/)) expect(c, `${file}: ${c}`).toMatch(/^(zre-a-|zre-p-|zre-v-|h-4$|w-4$|animate-spin$)/);
      expect(code, file).not.toMatch(/\b(totalAmount|amount|price|currency|revenue)\b/i);
      expect(code, file).not.toMatch(/\b(phone|address|customerName|email)\b/);
      expect(code, file).not.toMatch(/:\s*any\b|\bas any\b|eslint-disable|TODO/);
    }
  });
});
