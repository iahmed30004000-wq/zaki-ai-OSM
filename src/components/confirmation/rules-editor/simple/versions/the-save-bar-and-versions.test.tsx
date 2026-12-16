// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ERROR_CONFLICT, docWith, fakeDoor, freshFake, ruleOf, type FakeState } from '../state/engine.fixture';
import { DIRTY_FIRST_AR, SOMEONE_SAVED_FIRST, type EngineEditor } from '../state';

let fake: FakeState;
/** The editor the mount itself holds — the test reaches the mount's ONE hook through this spy and makes edits the way the builder (RE3c2) will: through `apply`. */
let tap: EngineEditor;
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../state', async (original) => {
  const real = await original<typeof import('../state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => null }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
interface Said {
  kind: string;
  text: string;
  action?: { label: string; href: string };
}
const toasts: Said[] = [];
vi.mock('@/components/ui/Toast', () => ({
  useToast: () => ({
    done: (text: string, _detail?: string, action?: Said['action']) => toasts.push({ kind: 'done', text, action }),
    warn: (text: string) => toasts.push({ kind: 'warn', text }),
    failed: (text: string) => toasts.push({ kind: 'failed', text }),
  }),
}));

import { EngineEditorMount, VERSIONS_HREF } from './EngineEditorMount';
import { ExperimentCard } from '../analysis/ExperimentCard';
import { conflictCountAr } from './conflictsText';

/**
 * RE3c1 — THE SAVE BAR, THE WAITING-CHANGE BANNER AND «النسخ السابقة», mounted as the page mounts them (the shell + one `useEngineEditor`), against an in-memory door.
 * Pinned: nothing is drawn while the draft is clean and nothing waits (A0c) · the bar appears with the first edit, with the live count and the moment · «احفظ» is shut while an error stands or the check is
 * on its way · Ctrl+Z / Ctrl+Shift+Z work and are not drawn as buttons · a save toasts «انحفظ» with the way to «تراجع» · a refusal shows the server's sentences and keeps the draft · the banner and the versions
 * are drawn only when real · «رجّع هالنسخة» and «إلغاء» call the door · a read-only user sees them and has no buttons.
 */
beforeEach(() => {
  // These pin the SIMPLE body: a viewer who may edit opens «محترف» by default (RE4f), so the choice is stored.
  window.localStorage.setItem('zaki.rulesEditor.mode', 'simple');
  fake = freshFake();
  toasts.length = 0;
});
afterEach(cleanup);

const mount = async () => {
  const utils = render(<EngineEditorMount lines={[]} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const barOf = (c: HTMLElement) => c.querySelector('[data-engine-save-bar]') as HTMLElement | null;
const edit = (id = 'r2') => act(() => void tap.apply({ kind: 'SAVE_RULE', rule: ruleOf(id) }));
const answered = () => waitFor(() => expect(tap.checking).toBe(false));
const key = (init: KeyboardEventInit) => act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));

describe('nothing decorative', () => {
  it('a clean editor with no versions and nothing waiting draws no bar, no banner, no versions — not even an empty region', async () => {
    const { container } = await mount();
    expect(barOf(container)).toBeNull();
    expect(container.querySelector('[data-pending-banner]')).toBeNull();
    expect(container.querySelector('[data-versions-panel]')).toBeNull();
    // the library (RE3d), the rule builder (RE3c2) and «ابدأ بسرعة» (P6b-1: the editor with `ai.assist` has «اقترح عليّ») and «قواعد المكرر» (P4-8: whoever may edit can write one) are real content, so their own regions are drawn; every other region is not
    expect([...container.querySelectorAll('[data-slot]')].map((s) => s.getAttribute('data-slot')).sort()).toEqual(['builderCard', 'duplicates', 'library', 'start']);
  });

  it('the conflict count reads in the page\'s voice', () => {
    expect([0, 1, 2, 3, 11].map(conflictCountAr)).toEqual(['ما في تعارض', 'تعارض واحد — اكبس لتشوفه', 'تعارضين — اكبس لتشوفهم', '3 تعارضات — اكبس لتشوفهم', '11 تعارض — اكبس لتشوفهم']);
  });

  it('a failed first load says so with a retry', async () => {
    fake = freshFake({ failRead: 'السيرفر مشغول' });
    render(<EngineEditorMount lines={[]} />);
    expect(await screen.findByText('السيرفر مشغول')).toBeTruthy();
    fake.failRead = null;
    fireEvent.click(screen.getByRole('button', { name: 'جرّب مرة ثانية' }));
    await waitFor(() => expect(screen.queryByText('السيرفر مشغول')).toBeNull());
  });
});

describe('the save bar', () => {
  it('appears with the first edit: region «حفظ المحرك», «ما في تعارض» once the server answered, the moment, «احفظ» open', async () => {
    const { container } = await mount();
    edit();
    const bar = barOf(container)!;
    expect(bar.getAttribute('aria-label')).toBe('حفظ المحرك');
    expect(within(bar).getByText('عم نفحص التعارضات…')).toBeTruthy();
    expect((within(bar).getByRole('button', { name: 'احفظ' }) as HTMLButtonElement).disabled).toBe(true);
    await answered();
    expect(bar.querySelector('[data-no-conflicts]')?.textContent).toBe('ما في تعارض');
    expect(within(bar).getByRole('radiogroup', { name: 'إيمتى بتسري' })).toBeTruthy();
    expect(within(bar).getByText(/بتسري/)).toBeTruthy();
    expect((within(bar).getByRole('button', { name: 'احفظ' }) as HTMLButtonElement).disabled).toBe(false);
    expect(within(bar).getByRole('button', { name: 'تراجع عن التعديل' })).toBeTruthy();
  });

  it('with an ERROR conflict: the count is the button, «احفظ» stays shut, the click lists ONE sentence each', async () => {
    fake.check = [ERROR_CONFLICT];
    const { container } = await mount();
    edit();
    await answered();
    const bar = barOf(container)!;
    expect((within(bar).getByRole('button', { name: 'احفظ' }) as HTMLButtonElement).disabled).toBe(true);
    expect(bar.querySelector('[data-conflicts]')).toBeNull();
    fireEvent.click(within(bar).getByRole('button', { name: 'تعارض واحد — اكبس لتشوفه' }));
    const items = bar.querySelectorAll('[data-conflicts] li');
    expect([...items].map((i) => i.textContent)).toEqual([ERROR_CONFLICT.messageAr]);
  });

  it('«تراجع عن التعديل» throws the draft away and the bar goes with it', async () => {
    const { container } = await mount();
    edit();
    fireEvent.click(within(barOf(container)!).getByRole('button', { name: 'تراجع عن التعديل' }));
    expect(tap.dirty).toBe(false);
    expect(barOf(container)).toBeNull();
  });

  it('«هلق» is chosen from the segmented control and is what the save sends', async () => {
    const { container } = await mount();
    edit();
    fireEvent.click(within(barOf(container)!).getByRole('radio', { name: 'هلق' }));
    await answered();
    fireEvent.click(within(barOf(container)!).getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(fake.calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(fake.calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ when: 'NOW' });
  });

  it('a save toasts «انحفظ · تراجع» (non-blocking, the way to «تراجع» is the versions panel) and the bar leaves', async () => {
    const { container } = await mount();
    edit();
    await answered();
    fireEvent.click(within(barOf(container)!).getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(toasts).toEqual([{ kind: 'done', text: 'انحفظ', action: { label: 'تراجع', href: VERSIONS_HREF } }]));
    expect(barOf(container)).toBeNull();
    expect(container.querySelector(VERSIONS_HREF)).toBeTruthy();
  });

  it('a refusal (409) stays on screen with the server\'s sentences, the draft is kept and nothing toasts «انحفظ»', async () => {
    const { container } = await mount();
    edit();
    await answered();
    fake.refuseSave = [ERROR_CONFLICT];
    fireEvent.click(within(barOf(container)!).getByRole('button', { name: 'احفظ' }));
    const bar = await waitFor(() => {
      const b = barOf(container)!;
      expect(b.querySelector('[data-save-error]')).toBeTruthy();
      return b;
    });
    expect(bar.querySelector('[data-save-error]')?.textContent).toContain('في تعارض');
    expect(tap.dirty).toBe(true);
    expect(toasts).toEqual([]);
    expect((within(bar).getByRole('button', { name: 'احفظ' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('someone saved first (D-11, option ب): nothing is saved, the bar and a warning toast say so, and the draft stays on screen', async () => {
    const { container } = await mount();
    edit();
    await answered();
    fake.savedAt = '2026-12-02T10:00:00.000Z';
    fireEvent.click(within(barOf(container)!).getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(toasts).toEqual([{ kind: 'warn', text: SOMEONE_SAVED_FIRST }]));
    expect(barOf(container)!.querySelector('[data-save-error]')?.textContent).toBe(SOMEONE_SAVED_FIRST);
    expect(tap.dirty).toBe(true);
    expect(tap.draft?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
  });
});

describe('her own experiment from the mounted editor (D-11)', () => {
  it('a dirty draft, «ابدأ تجربة» on the same page, then «احفظ»: the card sends the editor\'s read, the save goes through and nothing says «somebody saved»', async () => {
    const posts: unknown[] = [];
    const experimentsAnswer = { storeId: 's1', today: '2026-12-10', canEdit: true, engineEnabled: true, rules: [{ ruleId: 'r1', nameAr: 'قاعدة r1' }, { ruleId: 'r2', nameAr: 'قاعدة r2' }], experiments: [], truncated: false };
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return new Response(JSON.stringify(experimentsAnswer), { status: 200 });
      const body = JSON.parse(String(init.body)) as { savedAt?: string };
      posts.push(body);
      if (body.savedAt !== fake.savedAt) return new Response(JSON.stringify({ errorAr: 'حدا حفظ القواعد بعد ما فتحت الصفحة', code: 'SAVED_SINCE' }), { status: 409 });
      // The experiments door writes a new version of the same document.
      fake.previous = [{ version: 0, document: fake.document, replacedAt: '2026-12-02T10:00:00.000Z', byUserId: null }, ...fake.previous.map((p, i) => ({ ...p, version: i + 1 }))];
      fake.document = { ...fake.document, rules: [...fake.document.rules, ruleOf('exp-x1-d1-a')] };
      fake.savedAt = '2026-12-02T10:00:00.000Z';
      return new Response(JSON.stringify({ experiment: { id: 'x1' }, savedAt: fake.savedAt }), { status: 200 });
    }));
    try {
      const { container } = render(<EngineEditorMount lines={[]} analysis={<ExperimentCard on />} />);
      await waitFor(() => expect(tap?.load.status).toBe('ready'));
      edit();
      await answered();
      await waitFor(() => expect(container.querySelector('form[data-creator]')).toBeTruthy());
      fireEvent.change(container.querySelector('[data-x-name]') as HTMLElement, { target: { value: 'تجربة الصبح' } });
      fireEvent.submit(container.querySelector('form[data-creator]') as HTMLElement);
      await waitFor(() => expect(tap.snapshot?.savedAt).toBe('2026-12-02T10:00:00.000Z'));
      expect(posts[0]).toMatchObject({ action: 'start', savedAt: '2026-12-01T08:00:00.000Z' });
      expect(tap.dirty).toBe(true);
      await answered();
      fireEvent.click(within(barOf(container)!).getByRole('button', { name: 'احفظ' }));
      await waitFor(() => expect(toasts).toEqual([{ kind: 'done', text: 'انحفظ', action: { label: 'تراجع', href: VERSIONS_HREF } }]));
      expect(tap.error).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Ctrl+Z / Ctrl+Shift+Z', () => {
  it('undo and redo by keyboard — and no arrow buttons are drawn for them', async () => {
    const { container } = await mount();
    edit();
    expect(tap.dirty).toBe(true);
    expect(barOf(container)!.textContent).not.toMatch(/تراجع$|إعادة|Undo|Redo/);
    expect(barOf(container)!.querySelectorAll('button').length).toBeLessThanOrEqual(4);
    key({ key: 'z', ctrlKey: true });
    expect(tap.dirty).toBe(false);
    expect(tap.canRedo).toBe(true);
    key({ key: 'Z', ctrlKey: true, shiftKey: true });
    expect(tap.dirty).toBe(true);
    key({ key: 'z', metaKey: true });
    expect(tap.dirty).toBe(false);
  });

  it('NEGATIVE: typing in a text field keeps the browser\'s own undo', async () => {
    await mount();
    edit();
    const input = document.body.appendChild(document.createElement('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(tap.dirty).toBe(true);
    input.remove();
  });

  it('NEGATIVE: a reader without rules_edit changes nothing by keyboard', async () => {
    fake = freshFake({ canEdit: false });
    await mount();
    key({ key: 'z', ctrlKey: true });
    expect(tap.dirty).toBe(false);
    // Reads only (the editor’s own, and the store cards’ one read each): nothing is written by the keyboard.
    expect(fake.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });
});

describe('the waiting change and the versions', () => {
  const pending = { document: docWith('r1', 'r2'), effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] };
  const old = { version: 0, document: docWith('r1'), replacedAt: '2026-12-02T08:00:00.000Z', byUserId: null };

  it('a waiting change draws the banner and the pending row; «إلغاء» cancels it through the door', async () => {
    fake = freshFake({ pending, previous: [old] });
    const { container } = await mount();
    const banner = container.querySelector('[data-pending-banner]') as HTMLElement;
    expect(banner.textContent).toContain('فيه تعديل معلّق بيسري');
    fireEvent.click(within(banner).getByRole('button', { name: 'إلغاء' }));
    await waitFor(() => expect(container.querySelector('[data-pending-banner]')).toBeNull());
    expect(fake.pending).toBeNull();
    // The toast is said after the door answers and the editor reloads: on a slow machine that is a tick after the banner is gone, so it is waited for, not read at once.
    await waitFor(() => expect(toasts.map((t) => t.text)).toEqual(['انلغى التعديل المعلّق']));
  });

  it('the panel\'s own «إلغاء التعديل المعلّق» does the same', async () => {
    fake = freshFake({ pending });
    const { container } = await mount();
    fireEvent.click(within(container.querySelector('[data-versions-panel]') as HTMLElement).getByRole('button', { name: 'إلغاء التعديل المعلّق' }));
    await waitFor(() => expect(fake.pending).toBeNull());
  });

  it('each version says what changed between it and the one after, and «رجّع هالنسخة» makes a NEW version', async () => {
    fake = freshFake({ document: docWith('r1', 'r2'), previous: [old] });
    const { container } = await mount();
    const row = container.querySelector('[data-version="0"]') as HTMLElement;
    expect(row.textContent).toContain('انضافت القاعدة «قاعدة r2»');
    fireEvent.click(within(row).getByRole('button', { name: 'رجّع هالنسخة' }));
    await waitFor(() => expect(toasts.map((t) => t.text)).toEqual(['رجعت النسخة']));
    expect(fake.document.rules.map((r) => r.id)).toEqual(['r1']);
    expect(container.querySelectorAll('[data-version]')).toHaveLength(2);
  });

  it('a version with no rule difference says so instead of a blank', async () => {
    fake = freshFake({ document: docWith('r1'), previous: [old] });
    const { container } = await mount();
    expect(container.querySelector('[data-version="0"]')?.textContent).toContain('ما تغيّرت القواعد');
  });

  it('versions only, nothing waiting: the panel is drawn, the banner is not', async () => {
    fake = freshFake({ previous: [old] });
    const { container } = await mount();
    expect(container.querySelector('[data-versions-panel]')).toBeTruthy();
    expect(container.querySelector('[data-pending-banner]')).toBeNull();
  });

  it('with an unsaved draft «رجّع» is refused in words and nothing is sent', async () => {
    fake = freshFake({ document: docWith('r1', 'r2'), previous: [old] });
    const { container } = await mount();
    edit('r3');
    fireEvent.click(within(container.querySelector('[data-version="0"]') as HTMLElement).getByRole('button', { name: 'رجّع هالنسخة' }));
    await waitFor(() => expect(barOf(container)!.querySelector('[data-save-error]')?.textContent).toBe(DIRTY_FIRST_AR));
    expect(fake.calls.some((c) => (c.body as { action?: string } | null)?.action === 'revert')).toBe(false);
  });
});

describe('who sees what', () => {
  const old = { version: 0, document: docWith('r1'), replacedAt: '2026-12-02T08:00:00.000Z', byUserId: null };
  const pending = { document: docWith('r1', 'r2'), effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] };

  it('a supervisor with rules_view only reads the banner and the versions, and has no button that writes', async () => {
    fake = freshFake({ canEdit: false, pending, previous: [old] });
    const { container } = await mount();
    expect(container.querySelector('[data-pending-banner]')).toBeTruthy();
    expect(container.querySelector('[data-versions-panel]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /رجّع هالنسخة|إلغاء/ })).toBeNull();
    expect(barOf(container)).toBeNull();
  });

  it('the owner (rules_edit) has the buttons', async () => {
    fake = freshFake({ pending, previous: [old] });
    await mount();
    expect(screen.getAllByRole('button', { name: /إلغاء/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'رجّع هالنسخة' })).toBeTruthy();
  });
});
