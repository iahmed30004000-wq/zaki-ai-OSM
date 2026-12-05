// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { CheckAgent } from './CheckAgent';
import { EngineViews } from './EngineViews';
import { RuleBrief } from './RuleBrief';
import { TodayTable } from './TodayTable';
import { readCheck, readDayTable } from './client';
import type { DayTableHook } from './hooks';
import type { CheckDoorAnswer, DayCell, DayTableAnswer } from './types';
import { NO_RULES_AR, briefSentence, cellView, clock, rangeLabel, rowAt } from './words';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3f — THE THREE READ-SIDE VIEWS: «جدول اليوم (بالمحرك)» · «افحص موظفة (بالمحرك)» · «القاعدة بالمختصر (بالمحرك)». DEFINITION OF DONE it pins:
 *  1. each card has its four states — loading, empty, error (with «جرّب كمان مرة»), read-only (names hidden, said so) — and its ready state says what the door answered;
 *  2. a one-off wears «عابرة · باقي …», a gap in the store's coverage is red and said, a girl with no name is «الموظفة رقم N»;
 *  3. «افحص» asks nothing until she presses, asks for the girl chosen, and shows the sentence, what stops her and the buckets with their quota and filter in words;
 *  4. the three are drawn ONLY when the editor's switch is ON and `rulesEngine.enabled` is ON — with the engine off (or while not yet known) nothing at all (A0c);
 *  5. the client reads its two doors with GET and never throws; the files write no class literal outside `zre-v-*`, and name no customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cell = (over: Partial<DayCell> = {}): DayCell => ({ working: true, buckets: ['NEW', 'NO_ANSWER_DUE'], pullFrom: 'NEW', quotaLeft: { NEW: 20 }, caps: { NEW: { DAY: 20 } }, wonBy: [], whyAr: [], ...over });
const ONE_OFF: DayCell = cell({ buckets: ['NO_ANSWER_DUE'], pullFrom: 'NO_ANSWER_DUE', quotaLeft: { NO_ANSWER_DUE: 5 }, wonBy: [{ ruleId: 'once', nameAr: 'تصفية لا رد', oneOff: true }] });
const OFF: DayCell = cell({ working: false, buckets: [], pullFrom: null });

const TABLE: DayTableAnswer = {
  storeId: 's1', engine: { enabled: true }, pending: false, canEdit: true, nowMinute: 600, day: '2026-12-03',
  rows: [{ from: 0, to: 540 }, { from: 540, to: 720 }, { from: 720, to: 1260 }, { from: 1260, to: 1440 }],
  gaps: [{ from: 720, to: 780 }],
  seats: [
    { id: 'u1', turn: 1, nameAr: 'سارة', cells: [OFF, cell(), cell(), OFF] },
    { id: 'u2', turn: 2, nameAr: null, cells: [OFF, cell({ buckets: ['NO_ANSWER_DUE'], pullFrom: 'NO_ANSWER_DUE', quotaLeft: { NO_ANSWER_DUE: null } }), ONE_OFF, OFF] },
  ],
};
const RULE: Rule = {
  id: 'once', nameAr: 'تصفية لا رد', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null,
  then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE'] }], limits: {}, end: { count: 5 }, oneOff: true,
};
const hook = (over: Partial<DayTableHook> & { state: DayTableHook['state'] }): DayTableHook => ({ reload: vi.fn(), ...over }) as DayTableHook;
const ready = (data: DayTableAnswer = TABLE) => hook({ state: 'ready', data } as never);
const failed = (reload = vi.fn()) => hook({ state: 'failed', failure: { kind: 'FAILED', messageAr: 'صار خلل وإحنا بنجيب الجدول.', status: 500, code: null }, reload } as never);

const CHECK: CheckDoorAnswer = {
  agentId: 'u1', turn: 1, nameAr: null, at: '2026-12-03T10:00:00.000Z', stops: [], engineDeals: true, pullFrom: 'NO_ANSWER_DUE',
  buckets: [
    { bucket: 'NO_ANSWER_DUE', labelAr: 'لا رد اللي إجا وقته', quotaLeft: 5, spent: false, filter: { op: 'AND', items: [{ field: 'order.source', operator: 'is', value: 'فيسبوك' }] }, waiting: 3 },
    { bucket: 'NEW', labelAr: 'الجديد', quotaLeft: null, spent: true, filter: null, waiting: 2 },
  ],
  decidedBy: [{ ruleId: 'once', nameAr: 'تصفية لا رد', oneOff: true }], moves: [], notes: ['«تصفية لا رد» قاعدة عابرة شغّالة هلق.'], whyAr: [],
  sentenceAr: 'لو ضغطت «اسحب» هلق بتسحب من «لا رد اللي إجا وقته».',
};

describe('the words', () => {
  it('a cell in words: the first bucket, how many follow, the quota left; a one-off wears its badge; off is off', () => {
    expect(cellView(cell())).toMatchObject({ kind: 'base', text: 'الجديد +1', note: 'باقي 20' });
    expect(cellView(cell({ quotaLeft: { NEW: null } })).note).toBe('بلا حد');
    expect(cellView(ONE_OFF)).toMatchObject({ kind: 'oneoff', text: 'لا رد', note: 'عابرة · باقي 5' });
    expect(cellView(cell({ wonBy: [{ ruleId: 'r', nameAr: 'ر', oneOff: false }] })).kind).toBe('rules');
    expect(cellView(OFF)).toMatchObject({ kind: 'off', text: 'برّا الدوام' });
  });

  it('time and rows', () => {
    expect(clock(0)).toBe('00:00');
    expect(clock(615)).toBe('10:15');
    expect(rangeLabel({ from: 1260, to: 1440 })).toBe('21:00–23:59');
    expect(rowAt(TABLE.rows, 600)).toBe(1);
    expect(rowAt(TABLE.rows, null)).toBe(-1);
  });

  it('the brief: the buckets she pulls from and the rule that wins, in its own sentence; no rule = the base; off = off', () => {
    const rules = new Map([[RULE.id, RULE]]);
    const won = briefSentence({ turn: 2, nameAr: null }, ONE_OFF, rules);
    expect(won).toContain('الموظفة رقم 2');
    expect(won).toContain('«تصفية لا رد»');
    expect(won).toContain('عابرة');
    expect(briefSentence({ turn: 1, nameAr: 'سارة' }, cell(), rules)).toContain('بالأساس');
    expect(briefSentence({ turn: 1, nameAr: 'سارة' }, OFF, rules)).toContain('برّا دوامها');
  });
});

describe('«جدول اليوم (بالمحرك)»', () => {
  it('loading', () => {
    render(<TodayTable table={hook({ state: 'loading' })} />);
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('error: the sentence and a retry that asks again', () => {
    const reload = vi.fn();
    render(<TodayTable table={failed(reload)} />);
    expect(screen.getByRole('alert').textContent).toContain('صار خلل');
    fireEvent.click(screen.getByRole('button'));
    expect(reload).toHaveBeenCalled();
  });

  it('empty: nobody on the desk', () => {
    render(<TodayTable table={ready({ ...TABLE, seats: [], gaps: [] })} />);
    expect(document.querySelector('[data-empty]')).toBeTruthy();
    expect(document.querySelector('table')).toBeNull();
  });

  it('ready: rows × girls, a number for a girl with no name, the one-off badge, the gap red and said, «now» marked', () => {
    const { container } = render(<TodayTable table={ready()} />);
    const heads = [...container.querySelectorAll('thead th')].map((h) => h.textContent);
    expect(heads).toEqual(['الوقت', 'سارة', 'الموظفة رقم 2']);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(4);
    expect(container.querySelector('[data-oneoff]')?.textContent).toBe('عابرة · باقي 5');
    expect(container.querySelector('[data-gap-note]')?.textContent).toContain('12:00–13:00');
    // The row the table was cut at is the gap row only where the rows are equal to the gap: here the gap lies inside the 12:00–21:00 row, so no row is wholly red…
    expect(container.querySelectorAll('tr[data-gap]')).toHaveLength(0);
    expect(container.querySelector('tr[data-now]')?.getAttribute('data-row')).toBe('540');
  });

  it('a row that is wholly a gap is red', () => {
    const rows = [{ from: 0, to: 720 }, { from: 720, to: 780 }, { from: 780, to: 1440 }];
    const { container } = render(<TodayTable table={ready({ ...TABLE, rows, seats: TABLE.seats.map((s) => ({ ...s, cells: [OFF, OFF, OFF] })) })} />);
    expect(container.querySelector('tr[data-row="720"]')?.hasAttribute('data-gap')).toBe(true);
    expect(container.querySelectorAll('tr[data-gap]')).toHaveLength(1);
  });

  it('read-only (no `users.view`): the note is said above the table', () => {
    render(<TodayTable table={ready()} peopleNoteAr="أسماء الموظفات مخفية عنك." />);
    expect(document.querySelector('[data-people-note]')?.textContent).toContain('مخفية');
  });

  it('the table scrolls inside its own container (a focusable region), so the page does not', () => {
    const { container } = render(<TodayTable table={ready()} />);
    const box = container.querySelector('.zre-v-scroll');
    expect(box?.getAttribute('tabindex')).toBe('0');
    expect(box?.getAttribute('role')).toBe('region');
    expect(box?.querySelector('table')).toBeTruthy();
  });
});

describe('«افحص موظفة (بالمحرك)»', () => {
  const seats = TABLE.seats;
  const reading = (answer: CheckDoorAnswer = CHECK) => vi.fn(async () => ({ ok: true as const, data: answer })) as unknown as typeof readCheck & ReturnType<typeof vi.fn>;

  it('empty: nobody to check', () => {
    render(<CheckAgent seats={[]} />);
    expect(document.querySelector('[data-empty]')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks nothing until she presses «افحص», and not without a girl chosen', async () => {
    const read = reading();
    render(<CheckAgent seats={seats} read={read} />);
    const press = screen.getByRole('button', { name: 'افحص' }) as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.click(press);
    expect(read).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u2' } });
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'افحص' }));
    await waitFor(() => expect(read).toHaveBeenCalledWith('u2'));
  });

  it('shows the sentence, the buckets with quota and filter in words, who decides, the notes', async () => {
    render(<CheckAgent seats={seats} read={reading()} />);
    expect([...screen.getByLabelText('الموظفة').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['اختاري موظفة…', 'سارة', 'الموظفة رقم 2']);
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: 'افحص' }));
    const answer = await waitFor(() => {
      const el = document.querySelector('[data-check-answer]');
      if (!el) throw new Error('not yet');
      return el as HTMLElement;
    });
    expect(within(answer).getByText(/بتسحب من «لا رد اللي إجا وقته»/)).toBeTruthy();
    const first = answer.querySelector('[data-bucket="NO_ANSWER_DUE"]')?.textContent ?? '';
    expect(first).toContain('باقي 5');
    expect(first).toContain('بالانتظار 3');
    expect(first).toContain('بس:');
    expect(first).toContain('فيسبوك');
    expect(answer.querySelector('[data-bucket="NEW"]')?.hasAttribute('data-spent')).toBe(true);
    expect(answer.querySelector('[data-decided]')?.textContent).toContain('تصفية لا رد');
    expect(answer.textContent).toContain('قاعدة عابرة');
  });

  it('RE5b-3: the move chains are listed in plain Arabic under the answer', async () => {
    const read = vi.fn(async () => ({ ok: true as const, data: { ...CHECK, moves: ['لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد'] } }));
    render(<CheckAgent seats={seats} read={read as never} />);
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: 'افحص' }));
    await waitFor(() => expect(document.querySelector('[data-moves]')?.textContent).toBe('لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد'));
  });

  it('what stops her is a list of sentences', async () => {
    render(<CheckAgent seats={seats} read={reading({ ...CHECK, stops: ['اليوم يوم راحتها — ما بتسحب.'], pullFrom: null, sentenceAr: 'اليوم يوم راحتها — ما بتسحب.' })} />);
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: 'افحص' }));
    await waitFor(() => expect(document.querySelector('[data-sentence]')?.textContent).toContain('يوم راحتها'));
    // the single stop is the headline: it is not said twice
    expect(document.querySelector('[data-stops]')).toBeNull();
  });

  it('error: the door’s sentence, not a throw', async () => {
    const read = vi.fn(async () => ({ ok: false as const, failure: { kind: 'TOO_MANY' as const, messageAr: 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب.', status: 429, code: 'RATE_LIMITED' } })) as unknown as typeof readCheck;
    render(<CheckAgent seats={seats} read={read} />);
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: 'افحص' }));
    await waitFor(() => expect(document.querySelector('[data-check-error]')?.textContent).toContain('طلبات كتير'));
  });

  it('read-only: the people note is said; changing the girl clears the old answer', async () => {
    render(<CheckAgent seats={seats} read={reading()} peopleNoteAr="أسماء الموظفات مخفية عنك." />);
    expect(document.querySelector('[data-people-note]')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: 'افحص' }));
    await waitFor(() => expect(document.querySelector('[data-check-answer]')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u2' } });
    expect(document.querySelector('[data-check-answer]')).toBeNull();
  });
});

describe('«القاعدة بالمختصر (بالمحرك)»', () => {
  it('no rules at all: «ما في قواعد محرك — الأساس هو اللي ماشي», whatever the table says', () => {
    render(<RuleBrief table={hook({ state: 'loading' })} rules={[]} />);
    expect(screen.getByText(NO_RULES_AR)).toBeTruthy();
  });

  it('loading and error', () => {
    const { rerender } = render(<RuleBrief table={hook({ state: 'loading' })} rules={[RULE]} />);
    expect(screen.getByRole('status')).toBeTruthy();
    const reload = vi.fn();
    rerender(<RuleBrief table={failed(reload)} rules={[RULE]} />);
    fireEvent.click(screen.getByRole('button'));
    expect(reload).toHaveBeenCalled();
  });

  it('ready: one sentence per girl — the buckets she pulls from now and the winning rule in its own words', () => {
    const { container } = render(<RuleBrief table={ready({ ...TABLE, nowMinute: 800 })} rules={[RULE]} peopleNoteAr="أسماء الموظفات مخفية عنك." />);
    const lines = [...container.querySelectorAll('[data-brief-list] li')].map((li) => li.textContent ?? '');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('سارة');
    expect(lines[0]).toContain('بالأساس');
    expect(lines[1]).toContain('الموظفة رقم 2');
    expect(lines[1]).toContain('«تصفية لا رد»');
    expect(container.querySelector('[data-people-note]')).toBeTruthy();
  });

  it('a table with nobody on the desk says so', () => {
    render(<RuleBrief table={ready({ ...TABLE, seats: [] })} rules={[RULE]} />);
    expect(document.querySelector('[data-empty]')).toBeTruthy();
  });
});

describe('the views are drawn only when both switches are ON', () => {
  const library = (over: { engine?: boolean; editor?: boolean; rules?: Rule[] } = {}) => ({
    storeId: 's1', engine: { enabled: over.engine ?? true, pending: null }, editor: { enabled: over.editor ?? true },
    access: { canEdit: false, readOnly: true, readOnlyReasonAr: 'x', canReadPeople: false, peopleNoteAr: 'أسماء الموظفات مخفية عنك.' }, rules: over.rules ?? [RULE], plans: [], assignments: [],
  });
  const stub = (answers: { library: [number, unknown]; day?: [number, unknown] }) => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(String(url));
      const [status, body] = String(url).includes('rules-editor/library') ? answers.library : (answers.day ?? [200, TABLE]);
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    }));
    return calls;
  };

  it('both ON: the three cards, one read of the day, and the people note of a reader without users.view', async () => {
    const calls = stub({ library: [200, library()] });
    const { container } = render(<EngineViews />);
    await waitFor(() => expect(container.querySelector('[data-view="today-table"] table')).toBeTruthy());
    expect(container.querySelector('[data-view="rule-brief"]')).toBeTruthy();
    expect(container.querySelector('[data-view="check-agent"]')).toBeTruthy();
    expect(container.querySelector('[data-people-note]')).toBeTruthy();
    expect(calls.filter((u) => u.includes('day-table'))).toHaveLength(1);
  });

  it('asks the day table ONCE and keeps asking nobody afterwards (no request loop), over a half second', async () => {
    const calls = stub({ library: [200, library()] });
    const { container } = render(<EngineViews />);
    await waitFor(() => expect(container.querySelector('[data-view="today-table"] table')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 400));
    expect(calls.filter((u) => u.includes('day-table'))).toHaveLength(1);
    expect(calls.filter((u) => u.includes('rules-editor/library'))).toHaveLength(1);
  });

  it('the engine OFF: nothing at all, and the day table is never asked', async () => {
    const calls = stub({ library: [200, library({ engine: false })] });
    const { container } = render(<EngineViews />);
    await waitFor(() => expect(calls.length).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
    expect(calls.some((u) => u.includes('day-table'))).toBe(false);
  });

  it('the editor OFF (the door says EDITOR_OFF), or still loading: nothing at all', async () => {
    stub({ library: [404, { errorAr: 'المحرر الجديد مش مفعّل لهالمتجر.', code: 'EDITOR_OFF' }] });
    const { container } = render(<EngineViews />);
    expect(container.innerHTML).toBe('');
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
  });

  it('a library that fails for another reason is said, with a retry — never a silent blank', async () => {
    stub({ library: [500, { errorAr: 'صار خلل وإحنا بنجيب القواعد.' }] });
    render(<EngineViews />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('صار خلل'));
  });

  it('a day table that fails is said inside its cards, the others keep their place', async () => {
    stub({ library: [200, library()], day: [500, { errorAr: 'صار خلل وإحنا بنجيب الجدول.' }] });
    const { container } = render(<EngineViews />);
    await waitFor(() => expect(container.querySelector('[data-view="today-table"] [role="alert"]')).toBeTruthy());
    expect(container.querySelector('[data-view="check-agent"]')).toBeTruthy();
  });
});

describe('the client', () => {
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

  it('GETs its own door, no body, never cached; `day` and `pending` go in the query', async () => {
    const f = answer(200, TABLE);
    expect(await readDayTable({ day: '2026-12-04', pending: true }, f)).toEqual({ ok: true, data: TABLE });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/settings/confirmation-center/rules-engine/day-table?day=2026-12-04&pending=1');
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store' });
    expect(init.body).toBeUndefined();
    const g = answer(200, CHECK);
    await readCheck('u 1', g);
    expect((g as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('/api/settings/confirmation-center/rules-engine/check?agentId=u%201');
  });

  it('never throws: an answer of the wrong shape, a refusal and a network that is down are values with a sentence', async () => {
    const bad = await readDayTable({}, answer(200, { seats: 'no' }));
    expect(bad).toMatchObject({ ok: false, failure: { kind: 'BAD_ANSWER' } });
    expect(await readDayTable({}, answer(200, { ...TABLE, seats: [{ ...TABLE.seats[0], cells: [] }] }))).toMatchObject({ ok: false });
    expect(await readCheck('u1', answer(403, { errorAr: 'ما عندك صلاحية.' }))).toMatchObject({ ok: false, failure: { kind: 'NO_PERMISSION', messageAr: 'ما عندك صلاحية.' } });
    const down = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await readCheck('u1', down)).toMatchObject({ ok: false, failure: { kind: 'OFFLINE' } });
  });
});

describe('the files', () => {
  const dir = join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'simple', 'views');
  const sources = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)).map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const);
  const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('found its own files', () => {
    expect(sources.length).toBeGreaterThanOrEqual(9);
  });

  it('every class literal is a `zre-v-*` class of the editor’s own stylesheet, or one of the shared UI’s utilities for a spinner', () => {
    for (const [f, src] of sources) {
      for (const m of code(src).matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
        const classes = (m[1] ?? m[2]).split(/\s+/).filter(Boolean);
        for (const c of classes) expect(/^zre-v-/.test(c) || ['h-4', 'w-4', 'animate-spin'].includes(c), `${f}: ${c}`).toBe(true);
      }
    }
  });

  it('every `zre-v-*` class the files use exists in the editor’s stylesheet', () => {
    const css = readFileSync(join(dir, '..', '..', 'shell', 'rules-editor.css'), 'utf8');
    const used = new Set(sources.flatMap(([, src]) => [...code(src).matchAll(/zre-v-[a-z-]+/g)].map((m) => m[0])));
    for (const c of used) expect(css, c).toContain(`.${c}`);
  });

  it('names no customer field', () => {
    for (const [f, src] of sources) expect(code(src), f).not.toMatch(/\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|هاتف|عنوان/i);
  });
});
