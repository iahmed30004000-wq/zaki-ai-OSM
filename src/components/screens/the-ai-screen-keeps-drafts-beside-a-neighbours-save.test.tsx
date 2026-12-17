// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-09 · A-112 — beside the audit's proof (which stays as it came): a neighbouring card's save keeps the draft, a clean screen still refreshes, a typed provider survives.
 *
 * (Harness and fixtures are the proof's.) admin-06 — «الذكاء الاصطناعي والنصوص» KEEPS WHAT IS TYPED WHEN THE WINDOW COMES BACK.
 *
 * The screen loads through `useLiveRefresh(load)` (AiSettingsScreen.tsx:242),
 * and that hook calls `load` again every time the tab becomes visible, the
 * window takes focus or the network returns (useLiveRefresh.ts — the three
 * listeners). `load` ends with `setDrafts(json.settings?.prompts ?? {})`
 * (AiSettingsScreen.tsx:210) and `setSettings(json.settings)`, so everything
 * typed and not yet saved — a prompt, the chosen provider and model, the
 * per-assistant routing — is replaced by what the server holds.
 *
 * Writing a prompt is copy-and-paste work: the owner types, goes to another
 * window for a paragraph, comes back — and the text is gone, with no message.
 *
 * The REAL hook runs here (the neighbouring tests replace it with a single
 * first load). Fixtures are the neighbouring test's, fake values only.
 */

const { apiJson, fetchMock, clock } = vi.hoisted(() => ({
  apiJson: vi.fn(),
  fetchMock: vi.fn(),
  clock: { now: 1_800_000_000_000 },
}));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/ai',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({
    currentUser: { id: 'u1', role: 'MODERATOR', status: 'ACTIVE', permissions: ['settings.view', 'settings.manage', 'settings.messages'] },
    t: {},
    locale: 'ar',
  }),
}));

import { AiSettingsScreen } from '@/components/screens/AiSettingsScreen';
import { ToastProvider } from '@/components/ui/Toast';
import { ConfirmProvider } from '@/components/ui/Confirm';

const PROVIDERS = [
  { id: 'ANTHROPIC', label: 'المزوّد الأول', defaultModel: 'm1', models: ['m1', 'm2'], keyHelp: 'من لوحة المزوّد' },
  { id: 'LOCAL', label: 'خادمك', defaultModel: 'l1', models: ['l1'], keyHelp: 'غالباً بلا مفتاح', needsEndpoint: true, keyOptional: true },
];
const SETTINGS = {
  provider: 'ANTHROPIC', model: 'm1', prompt: '',
  prompts: { daily_summary: 'النص المحفوظ' },
  promptHistory: {}, hasKey: true, intelligenceScopes: ['orders'], assistants: {},
  spendCap: { dailyTokens: 1000, monthlyTokens: null },
};
const JOBS = [
  { key: 'daily_summary', label: 'الملخّص اليومي', where: 'كل يوم', note: 'من أرقام اليوم', slots: ['{context}'], default: 'الأصل {context}' },
];
const SYSTEM = {
  provider: 'ANTHROPIC', model: 'm1',
  providerKeys: { ANTHROPIC: { configured: true, savedAt: '2026-11-10T08:00:00.000Z' }, LOCAL: { configured: false, savedAt: null } },
  localBaseUrl: 'http://localhost:11434', compat: null,
  savedAt: '2026-11-10T08:00:00.000Z', savedBy: 'المالك', encryptionAvailable: true,
};
const json = (ok: boolean, body: unknown) => ({ ok, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  clock.now = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
  fetchMock.mockImplementation(async (url: string) => {
    if (url === '/api/settings/ai') {
      return json(true, {
        settings: SETTINGS, usage: { dayTokens: 10, monthTokens: 200 }, providers: PROVIDERS, jobs: JOBS,
        routes: {}, defaultRoute: { provider: 'ANTHROPIC', model: 'm1', keyFrom: 'system', baseUrl: null },
      });
    }
    if (url === '/api/settings/ai/system') return json(true, { system: SYSTEM, providers: PROVIDERS });
    return json(true, {});
  });
  vi.stubGlobal('fetch', fetchMock);
  apiJson.mockImplementation(async () => ({ templates: [], vars: [], languages: [], sample: {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const _unused = () => fetchMock.mock.calls.filter(([u]) => u === '/api/settings/ai').length;


let server = { ...SETTINGS } as typeof SETTINGS & { spendCap: { dailyTokens: number | null; monthlyTokens: number | null } };
const reset = () => {
  server = { ...SETTINGS, prompts: { daily_summary: 'النص المحفوظ' } };
  fetchMock.mockImplementation(async (url: string) => {
    if (url === '/api/settings/ai') {
      return json(true, { settings: server, usage: { dayTokens: 10, monthTokens: 200 }, providers: PROVIDERS, jobs: JOBS, routes: {}, defaultRoute: { provider: 'ANTHROPIC', model: 'm1', keyFrom: 'system', baseUrl: null } });
    }
    if (url === '/api/settings/ai/system') return json(true, { system: SYSTEM, providers: PROVIDERS });
    return json(true, {});
  });
  // The spend-cap card saves through `apiJson`; the server then holds the new cap.
  apiJson.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
    if (url === '/api/settings/ai' && init?.method === 'PUT') {
      server = { ...server, spendCap: JSON.parse(init.body ?? '{}').spendCap };
      return {};
    }
    return { templates: [], vars: [], languages: [], sample: {} };
  });
};
beforeEach(reset);

const open = async () => {
  const view = render(
    <ToastProvider>
      <ConfirmProvider>
        <AiSettingsScreen installationAdmin />
      </ConfirmProvider>
    </ToastProvider>
  );
  await screen.findByText('اختبار الاتصال');
  return view;
};
const goToPrompt = (container: HTMLElement) => {
  fireEvent.click(screen.getByRole(screen.queryAllByRole('radio').length ? 'radio' : 'button', { name: 'النصوص والقوالب' }));
  fireEvent.click(screen.getByRole('button', { name: /الملخّص اليومي/ }));
  return () => Array.from(container.querySelectorAll<HTMLTextAreaElement>('textarea')).find((t) => t.value !== '' && !t.readOnly)!;
};
const comeBack = async () => {
  clock.now += 60_000;
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await act(async () => {
    await Promise.resolve();
  });
};

describe('a draft and the neighbouring card', () => {
  it('«احفظ السقف» with a dirty prompt keeps the prompt', async () => {
    const { container } = await open();
    const box = goToPrompt(container);
    fireEvent.change(box(), { target: { value: 'نصّ لم يُحفظ بعد' } });
    fireEvent.change(screen.getByLabelText('السقف اليومي (رمز)'), { target: { value: '5000' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /احفظ السقف/ }));
    });
    await waitFor(() => expect(apiJson).toHaveBeenCalledWith('/api/settings/ai', expect.objectContaining({ method: 'PUT' })));
    await act(async () => {
      await Promise.resolve();
    });
    expect(box().value).toBe('نصّ لم يُحفظ بعد');
  });

  it('the provider she chose and has not saved survives coming back', async () => {
    await open();
    const select = screen.getByLabelText('المزوّد') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'LOCAL' } });
    expect(select.value).toBe('LOCAL');
    await comeBack();
    expect((screen.getByLabelText('المزوّد') as HTMLSelectElement).value).toBe('LOCAL');
  });
});

describe('a clean screen still refreshes', () => {
  it('a prompt nobody touched takes what a colleague saved meanwhile', async () => {
    const { container } = await open();
    const box = goToPrompt(container);
    server = { ...server, prompts: { daily_summary: 'نص حفظه زميل' } };
    await comeBack();
    expect(box().value).toBe('نص حفظه زميل');
  });
});
