# the-ai-screen-keeps-what-is-typed-when-the-window-comes-back.test.tsx

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-112** — Coming back to the tab — or saving a neighbouring card — wipes everything typed and not saved: «الذكاء الاصطناعي والنصوص» and the store's design screens

```tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * admin-06 — «الذكاء الاصطناعي والنصوص» KEEPS WHAT IS TYPED WHEN THE WINDOW COMES BACK.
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

const loads = () => fetchMock.mock.calls.filter(([u]) => u === '/api/settings/ai').length;

describe('a prompt being written on «النصوص والقوالب»', () => {
  it('is still in its box after the owner goes to another window and comes back', async () => {
    const { container } = render(
      <ToastProvider>
        <ConfirmProvider>
          <AiSettingsScreen />
        </ConfirmProvider>
      </ToastProvider>
    );
    await screen.findByText('اختبار الاتصال');

    fireEvent.click(screen.getByRole(screen.queryAllByRole('radio').length ? 'radio' : 'button', { name: 'النصوص والقوالب' }));
    fireEvent.click(screen.getByRole('button', { name: /الملخّص اليومي/ }));
    const box = () =>
      Array.from(container.querySelectorAll<HTMLTextAreaElement>('textarea')).find(
        (t) => t.value === 'النص المحفوظ' || t.value.startsWith('نصّ جديد')
      )!;
    expect(box().value).toBe('النص المحفوظ');

    // The owner types a new wording and has not pressed «احفظ الإعدادات والنصوص» yet.
    fireEvent.change(box(), { target: { value: 'نصّ جديد يكتبه المالك ولم يحفظه بعد' } });
    expect(box().value).toBe('نصّ جديد يكتبه المالك ولم يحفظه بعد');

    // A minute in another window, then back to this one.
    const before = loads();
    clock.now += 60_000;
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(loads()).toBeGreaterThan(before)); // the screen did read the server again
    await act(async () => {
      await Promise.resolve();
    });

    expect(box()?.value, 'ما كتبه المالك ولم يحفظه اختفى عند العودة للنافذة').toBe('نصّ جديد يكتبه المالك ولم يحفظه بعد');
  });
});
```
