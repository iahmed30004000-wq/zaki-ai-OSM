// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const can = vi.hoisted(() => ({ ai: true }));
vi.mock('@/hooks/useCan', () => ({ useCan: (key: string) => (key === 'ai.assist' ? can.ai : true) }));

import type { EngineEditor } from '../state';
import { StartCard, useStart } from './StartCard';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * P6b-1 — «ابدأ بسرعة». DEFINITION OF DONE it pins:
 *  1. the defaults: a store that wrote nothing is offered them; a press only ASKS (what will be written, the names) and nothing is written until the confirm; one POST, then the editor reloads;
 *     a store that IS the defaults wears «افتراضي»; a store with its own rules is offered nothing; a viewer never gets a button;
 *  2. «اقترح عليّ»: nothing is asked of the model until the press; a suggestion shows its reason, the guard's warnings and yesterday's replay; «حطّها بالمسودة» is the editor's own `SAVE_RULE`
 *     into the DRAFT (no assignment, nothing saved); a refusal says its sentence; a model that fails says so; no `ai.assist` = no button;
 *  3. no empty region: nothing to say = nothing drawn;
 *  4. the files call only the three doors, import no write of the engine's store and hold no customer field.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  can.ai = true;
});

const DEFAULTS_URL = '/api/settings/confirmation-center/rules-engine/defaults';
const SUGGEST_URL = '/api/settings/confirmation-center/rules-engine/ai-suggest';
const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const DEFAULT_RULES = [{ id: 'default-a', nameAr: 'المكرر: الأفضل بيبقى', section: 'DUPLICATES', trigger: 'INTAKE' }, { id: 'default-list', nameAr: 'سياسة القوائم', section: null, trigger: 'PERIODIC' }];
const defaultsBody = (over: Record<string, unknown> = {}) => ({ defaults: { rules: DEFAULT_RULES, prefix: 'default-' }, canInstall: true, isDefault: false, unreadable: false, canEdit: true, ...over });
const RULE = { id: 'ai-x-0', nameAr: 'الأقدم أول', enabled: true, locked: false, blend: 'ORDER', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: {}, end: null, oneOff: false };
const suggestBody = (over: Record<string, unknown> = {}) => ({
  aiFailure: null, dropped: 1, refused: 0, basis: { days: 14, pulled: 120, confirmed: 70, truncated: false }, appliesToAr: 'الاقتراح ما بيحفظ ولا بيفعّل شي.',
  suggestions: [{ rule: RULE, reasonAr: 'نسبة التأكيد بالساعة 10 أعلى', warnings: [{ code: 'RULE_BINDS_NOBODY', messageAr: 'القاعدة ما بتوصل لحدا — عيّنيها' }], dryRun: { differs: true, pulled: 30, smallSample: false, sentencesAr: ['الموظفة رقم 1 كانت رح تسحب 12 بدل 8'], smallSampleAr: null }, dryRunAr: null }],
  ...over,
});

interface Routes { defaults?: () => Promise<Response>; install?: () => Promise<Response>; suggest?: () => Promise<Response> }
function route(r: Routes) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    calls.push(`${m} ${url}`);
    if (url === DEFAULTS_URL && m === 'GET') return (r.defaults ?? (() => reply(defaultsBody())))();
    if (url === DEFAULTS_URL && m === 'POST') return (r.install ?? (() => reply({ installed: true, rules: 2, enabled: false, isDefault: true })))();
    if (url === SUGGEST_URL && m === 'POST') return (r.suggest ?? (() => reply(suggestBody())))();
    return reply({ errorAr: 'غلط' }, 404);
  });
  return calls;
}

function fakeEditor(over: Partial<Record<string, unknown>> = {}) {
  const apply = vi.fn((_c: unknown) => ({ ok: true }) as { ok: true } | { ok: false; sentence: string });
  const reload = vi.fn(async () => undefined);
  const editor = { snapshot: { unreadable: false }, canEdit: true, apply, reload, ...over } as unknown as EngineEditor;
  return { editor, apply, reload };
}

function Probe({ editor }: { editor: EngineEditor }) {
  const start = useStart(editor);
  return start.shows ? <StartCard editor={editor} start={start} /> : <p data-nothing />;
}
const mount = async (editor: EngineEditor) => {
  const out = render(<Probe editor={editor} />);
  await act(async () => undefined);
  return out;
};

describe('1 · the default rules', () => {
  it('a store that wrote nothing: a press ASKS first — nothing is written until the confirm; then one POST and the editor reloads', async () => {
    const calls = route({});
    const { editor, reload } = fakeEditor();
    can.ai = false;
    const { container } = await mount(editor);
    expect(container.querySelector('[data-install-press]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-install-press]')!);
    expect(container.querySelector('[data-install-ask]')?.textContent).toContain('2 قاعدة');
    expect([...container.querySelectorAll('[data-default-names] li')].map((l) => l.textContent)).toEqual(['المكرر: الأفضل بيبقى', 'سياسة القوائم']);
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual([]);
    await act(async () => void fireEvent.click(container.querySelector('[data-install-confirm]')!));
    await waitFor(() => expect(container.querySelector('[data-installed]')).not.toBeNull());
    expect(calls.filter((c) => c === `POST ${DEFAULTS_URL}`)).toHaveLength(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-installed]')?.textContent).toContain('المحرك لسا مطفي');
  });

  it('«لا» goes back; the door refusing (the store has rules) says its sentence; a failure is a retry, not a crash', async () => {
    route({});
    const a = await mount(fakeEditor().editor);
    fireEvent.click(a.container.querySelector('[data-install-press]')!);
    fireEvent.click(screen.getByRole('button', { name: 'لا' }));
    expect(a.container.querySelector('[data-install-press]')).not.toBeNull();
    cleanup();
    route({ install: () => reply({ installed: false, reason: 'HAS_RULES', errorAr: 'المتجر عنده قواعد محفوظة' }) });
    const b = await mount(fakeEditor().editor);
    fireEvent.click(b.container.querySelector('[data-install-press]')!);
    await act(async () => void fireEvent.click(b.container.querySelector('[data-install-confirm]')!));
    await waitFor(() => expect(b.container.querySelector('[data-refused]')?.textContent).toBe('المتجر عنده قواعد محفوظة'));
    cleanup();
    route({ install: () => reply({ errorAr: 'ما صار شي: في تعارض' }, 409) });
    const c = await mount(fakeEditor().editor);
    fireEvent.click(c.container.querySelector('[data-install-press]')!);
    await act(async () => void fireEvent.click(c.container.querySelector('[data-install-confirm]')!));
    await waitFor(() => expect(c.container.textContent).toContain('ما صار شي: في تعارض'));
  });

  it('a store that IS the defaults wears «افتراضي», with no install button; a viewer sees the badge and no button at all', async () => {
    route({ defaults: () => reply(defaultsBody({ canInstall: false, isDefault: true })) });
    const e = await mount(fakeEditor().editor);
    expect(e.container.querySelector('[data-default-badge]')?.textContent).toBe('افتراضي');
    expect(e.container.querySelector('[data-install-press]')).toBeNull();
    cleanup();
    route({ defaults: () => reply(defaultsBody({ canInstall: false, isDefault: true, canEdit: false })) });
    can.ai = true;
    const v = await mount(fakeEditor({ canEdit: false }).editor);
    expect(v.container.querySelector('[data-default-badge]')).not.toBeNull();
    expect(v.container.querySelectorAll('button')).toHaveLength(0);
  });

  it('3 · NEGATIVE: a store with its own rules and no model right draws nothing (no empty region); so does a viewer of a store with rules', async () => {
    route({ defaults: () => reply(defaultsBody({ canInstall: false, isDefault: false })) });
    can.ai = false;
    const a = await mount(fakeEditor().editor);
    expect(a.container.querySelector('[data-nothing]')).not.toBeNull();
    expect(a.container.querySelector('[data-view="start"]')).toBeNull();
    cleanup();
    route({});
    const b = await mount(fakeEditor({ canEdit: false }).editor);
    expect(b.container.querySelector('[data-nothing]')).not.toBeNull();
    cleanup();
    route({});
    const c = await mount(fakeEditor({ snapshot: null }).editor);
    expect(c.container.querySelector('[data-nothing]')).not.toBeNull();
  });
});

describe('2 · «اقترح عليّ»', () => {
  const noDefaults = () => reply(defaultsBody({ canInstall: false, isDefault: false }));

  it('nothing is asked of the model until the press; a suggestion shows its reason, the guard\'s warning and yesterday\'s replay', async () => {
    const calls = route({ defaults: noDefaults });
    const { container } = await mount(fakeEditor().editor);
    expect(calls).toEqual([`GET ${DEFAULTS_URL}`]);
    expect(container.querySelector('[data-suggest-press]')).not.toBeNull();
    await act(async () => void fireEvent.click(container.querySelector('[data-suggest-press]')!));
    await waitFor(() => expect(container.querySelector('[data-suggestion="ai-x-0"]')).not.toBeNull());
    expect(calls.filter((c) => c === `POST ${SUGGEST_URL}`)).toHaveLength(1);
    const s = container.querySelector('[data-suggestion]')!;
    expect(s.textContent).toContain('الأقدم أول');
    expect(s.textContent).toContain('نسبة التأكيد بالساعة 10 أعلى');
    expect(s.querySelector('[data-warning="RULE_BINDS_NOBODY"]')).not.toBeNull();
    expect(s.querySelector('[data-dry]')?.textContent).toBe('الموظفة رقم 1 كانت رح تسحب 12 بدل 8');
    expect(container.querySelector('[data-basis]')?.textContent).toBe('الأساس: 120 سحبة و70 تأكيد بآخر 14 يوم.');
    expect(container.querySelector('[data-dropped]')).not.toBeNull();
  });

  it('«حطّها بالمسودة» is the editor\'s own SAVE_RULE into the draft — the rule as the door sent it, no assignment — and says where to go next', async () => {
    route({ defaults: noDefaults });
    const { editor, apply } = fakeEditor();
    const { container } = await mount(editor);
    await act(async () => void fireEvent.click(container.querySelector('[data-suggest-press]')!));
    await waitFor(() => expect(container.querySelector('[data-put-in-draft]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-put-in-draft]')!);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0]).toEqual({ kind: 'SAVE_RULE', rule: RULE });
    expect(container.querySelector('[data-in-draft]')?.textContent).toContain('احفظ');
    expect(container.querySelector('[data-put-in-draft]')).toBeNull();
  });

  it('a refusal of the draft says its sentence and keeps the button', async () => {
    route({ defaults: noDefaults });
    const { editor, apply } = fakeEditor();
    apply.mockReturnValueOnce({ ok: false, sentence: 'التعديل بيعارض قاعدة تانية' });
    const { container } = await mount(editor);
    await act(async () => void fireEvent.click(container.querySelector('[data-suggest-press]')!));
    await waitFor(() => expect(container.querySelector('[data-put-in-draft]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-put-in-draft]')!);
    expect(container.querySelector('[data-put-failed]')?.textContent).toBe('التعديل بيعارض قاعدة تانية');
    expect(container.querySelector('[data-put-in-draft]')).not.toBeNull();
  });

  it('a model that is missing, late or unreadable says so (200 with a word); a refusing door says its sentence; no suggestion says so', async () => {
    route({ defaults: noDefaults, suggest: () => reply({ aiFailure: { code: 'NOT_CONFIGURED', messageAr: 'الموديل مش مضبوط' }, suggestions: [] }) });
    const a = await mount(fakeEditor().editor);
    await act(async () => void fireEvent.click(a.container.querySelector('[data-suggest-press]')!));
    await waitFor(() => expect(a.container.querySelector('[data-ai-failure]')?.textContent).toBe('الموديل مش مضبوط'));
    cleanup();
    route({ defaults: noDefaults, suggest: () => reply({ errorAr: 'طلبات كتير ورا بعض — استنّى دقيقة', code: 'RATE_LIMITED' }, 429) });
    const b = await mount(fakeEditor().editor);
    await act(async () => void fireEvent.click(b.container.querySelector('[data-suggest-press]')!));
    await waitFor(() => expect(b.container.textContent).toContain('طلبات كتير ورا بعض'));
    cleanup();
    route({ defaults: noDefaults, suggest: () => reply(suggestBody({ suggestions: [], dropped: 0 })) });
    const c = await mount(fakeEditor().editor);
    await act(async () => void fireEvent.click(c.container.querySelector('[data-suggest-press]')!));
    await waitFor(() => expect(c.container.querySelector('[data-none]')).not.toBeNull());
  });

  it('NEGATIVE: without `ai.assist` or without the right to edit there is no «اقترح عليّ» and the model is never asked', async () => {
    const calls = route({ defaults: noDefaults });
    can.ai = false;
    const a = await mount(fakeEditor().editor);
    expect(a.container.querySelector('[data-suggest-press]')).toBeNull();
    cleanup();
    can.ai = true;
    const b = await mount(fakeEditor({ canEdit: false }).editor);
    expect(b.container.querySelector('[data-suggest-press]')).toBeNull();
    expect(calls.some((c) => c.includes('ai-suggest'))).toBe(false);
  });
});

describe('4 · the files', () => {
  const DIR = 'src/components/confirmation/rules-editor/simple/start';
  const files = readdirSync(DIR).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes('.test.'));
  const text = files.map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n');

  it('call only the three doors, import no writer of the engine\'s store, and name no customer field', () => {
    expect([...text.matchAll(/'(\/api\/[^']+)'/g)].map((m) => m[1]).sort()).toEqual(['/api/settings/confirmation-center/rules-engine/ai-suggest', '/api/settings/confirmation-center/rules-engine/defaults']);
    expect(text).not.toMatch(/from '@\/lib\/db'|rules-engine\/storage|saveEngine|applyChange/);
    expect(text).not.toMatch(/\b(phone|rawPhone|fullName|address|customer)\b/i);
  });

  it('write no class outside `zre-start-*`', () => {
    for (const m of text.matchAll(/className="([^"]+)"/g)) for (const c of m[1].split(/\s+/)) if (c.startsWith('zre-')) expect(c.startsWith('zre-start')).toBe(true);
  });
});
