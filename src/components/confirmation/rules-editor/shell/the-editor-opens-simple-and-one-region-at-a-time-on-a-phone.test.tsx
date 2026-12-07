// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => <span data-hosted="mode-indicator" /> }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => <section data-hosted="agent-flow" /> }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => <section data-hosted="rules-center" /> }));

import { RulesEditorShell } from './RulesEditorShell';
import { EDITOR_MODE_STORAGE_KEY } from './mode';

/**
 * PH1 — THE EDITOR ON A PHONE (360 · 390 · 430). Pinned in the browser's own terms (matchMedia says «phone»): with no stored choice an owner who may edit opens «بسيط», not the canvas · the regions of the
 * page are ONE row of buttons (a tablist) and exactly ONE of them is open · opening another closes the first, pressing the open one folds it · a closed region stays in the page (`hidden`), so nothing is
 * removed and no half-typed rule is lost · her stored choice still wins · and on the desk (no phone) nothing changed: the owner still opens «محترف» and there is no tab row.
 */
const LINES = ['السطر الأول.'];
const slots = {
  library: <div data-lib>المكتبة</div>,
  start: <div data-start>ابدأ</div>,
  duplicates: <div data-dups>المكرر</div>,
  summary: <div data-sum>الملخص</div>,
  versions: <div data-ver>النسخ</div>,
};
const asPhone = () => {
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
};
const openRegions = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-region]')].filter((e) => !e.hidden).map((e) => e.dataset.region);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  // @ts-expect-error — jsdom has no matchMedia; the desk and every other test run without one.
  delete window.matchMedia;
});

describe('on a phone', () => {
  it('with no stored choice an owner who may edit opens «بسيط» (the canvas is not drawn)', () => {
    asPhone();
    const { container } = render(<RulesEditorShell lines={LINES} slots={slots} canEdit pro={<div data-pro-canvas />} />);
    expect(container.querySelector('[data-pro-canvas]')).toBeNull();
    expect(screen.getByRole('radio', { name: 'بسيط' }).getAttribute('aria-checked')).toBe('true');
  });

  it('her stored «محترف» still wins on a phone', () => {
    asPhone();
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'pro');
    const { container } = render(<RulesEditorShell lines={LINES} slots={slots} canEdit pro={<div data-pro-canvas />} />);
    expect(container.querySelector('[data-pro-canvas]')).toBeTruthy();
  });

  it('the regions are one row of tabs and exactly one is open; another press closes the first; the open one folds', () => {
    asPhone();
    const { container } = render(<RulesEditorShell lines={LINES} slots={slots} canEdit />);
    const row = screen.getByRole('tablist', { name: 'أقسام المحرر' });
    const tabs = within(row).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['قواعد المتجر', 'المكتبة', 'ابدأ بسرعة', 'قواعد المكرر', 'الملخّص', 'النسخ السابقة']);
    expect(openRegions(container)).toEqual(['library']);
    fireEvent.click(within(row).getByRole('tab', { name: 'ابدأ بسرعة' }));
    expect(openRegions(container)).toEqual(['start']);
    fireEvent.click(within(row).getByRole('tab', { name: 'قواعد المكرر' }));
    expect(openRegions(container)).toEqual(['duplicates']);
    fireEvent.click(within(row).getByRole('tab', { name: 'قواعد المكرر' }));
    expect(openRegions(container)).toEqual([]);
  });

  it('nothing is removed: every region is still in the page, closed ones only hidden', () => {
    asPhone();
    const { container } = render(<RulesEditorShell lines={LINES} slots={slots} canEdit />);
    for (const marker of ['[data-lib]', '[data-start]', '[data-dups]', '[data-sum]', '[data-ver]', '[data-hosted="rules-center"]', '[data-hosted="agent-flow"]']) expect(container.querySelector(marker), marker).toBeTruthy();
    expect(container.querySelectorAll('[data-region]')).toHaveLength(6);
  });
});

describe('on the desk (no phone) nothing changed', () => {
  it('the owner who may edit still opens «محترف», and the simple page has no tab row', () => {
    const pro = render(<RulesEditorShell lines={LINES} slots={slots} canEdit pro={<div data-pro-canvas />} />);
    expect(pro.container.querySelector('[data-pro-canvas]')).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: 'أقسام المحرر' })).toBeNull();
    pro.unmount();
    window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, 'simple');
    const simple = render(<RulesEditorShell lines={LINES} slots={slots} canEdit />);
    expect(screen.queryByRole('tablist', { name: 'أقسام المحرر' })).toBeNull();
    expect(simple.container.querySelectorAll('[data-region]')).toHaveLength(0);
    expect(simple.container.querySelector('.zre-body')).toBeTruthy();
  });
});

describe('the phone stylesheet', () => {
  const css = readFileSync(join(process.cwd(), 'src/components/confirmation/rules-editor/shell/rules-editor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const phone = css.slice(css.indexOf('@media (max-width: 767px)'));
  it('type is 16px and rows are not cut: no ellipsis on a library chip, the template buttons wrap', () => {
    expect(phone).toMatch(/\.zre-lib-chip-text\s*\{[^}]*white-space:\s*normal/);
    expect(phone).toMatch(/\.zre-bld-template[^{]*\{[^}]*white-space:\s*normal/);
    expect(phone).toMatch(/\.zre-bld-sentence\s*\{[^}]*font-size:\s*1rem/);
    expect(phone).toMatch(/\.zre-phone-sheet\s*\{[^}]*inline-size:\s*100%/);
  });
});
