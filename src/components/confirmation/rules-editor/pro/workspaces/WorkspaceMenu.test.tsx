// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { INITIAL_VIEW, layoutOf, reduceView, type ViewAction, type ViewState } from '../model';
import { sanitizePanels } from '../model/view-state';
import { BUILTIN_WORKSPACES, applyWorkspace, builtinBook, loadBook, storageForUser } from './builtin';
import { WORKSPACES_STORAGE_KEY, readWorkspaces, type WorkspaceBook, type WorkspaceStorage } from './model';
import { WorkspaceMenu } from './WorkspaceMenu';
import { useWorkspaceBook } from './useWorkspaceBook';

/** RE4e — the workspaces menu: the three built-in layouts are real and round-trip through the model, CRUD works, a storage that fails never throws, and the key is per user. */
afterEach(cleanup);
const memory = (): WorkspaceStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
const broken: WorkspaceStorage = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('full');
  },
};

function Host({ storage = memory(), actions }: { storage?: WorkspaceStorage; actions?: ViewAction[][] }) {
  const { book, setBook, persisted } = useWorkspaceBook(storage, 'u1');
  const [view] = useState<ViewState>(INITIAL_VIEW);
  return <WorkspaceMenu book={book} current={layoutOf(view)} onBookChange={setBook} onApply={(a) => actions?.push(a)} persisted={persisted} />;
}
const open = () => fireEvent.click(screen.getByRole('button', { name: /مساحة عمل/ }));
const names = () => [...document.querySelectorAll('[data-workspace] .zre-pm-ws-item')].map((e) => e.textContent);

describe('the built-in layouts', () => {
  it('are «افتراضي» · «تخطيط الأسبوع» · «مراجعة التعارضات», all different, all already clean for the model', () => {
    expect(BUILTIN_WORKSPACES.map((w) => w.nameAr)).toEqual(['افتراضي', 'تخطيط الأسبوع', 'مراجعة التعارضات']);
    const layouts = BUILTIN_WORKSPACES.map((w) => JSON.stringify(w.layout));
    expect(new Set(layouts).size).toBe(3);
    for (const w of BUILTIN_WORKSPACES) expect(w.layout.panels).toEqual(sanitizePanels(w.layout.panels));
  });
  it('applying one gives the model exactly that layout, round trip (panels open / order / size, and the viewport)', () => {
    for (const w of builtinBook().workspaces) {
      const actions = applyWorkspace(w);
      const view = actions.reduce(reduceView, { ...INITIAL_VIEW, panels: [...INITIAL_VIEW.panels].reverse() });
      expect(layoutOf(view), w.nameAr).toEqual(w.layout);
    }
    const week = BUILTIN_WORKSPACES[1].layout;
    expect(week.panels.find((p) => p.id === 'MINIMAP')?.open).toBe(true);
    expect(BUILTIN_WORKSPACES[2].layout.panels.find((p) => p.id === 'HEATMAP')?.open).toBe(true);
  });
  it('a first run (empty, corrupt, unreadable) gets the built-ins; a stored book is kept', () => {
    expect(loadBook(memory()).book.workspaces).toHaveLength(3);
    expect(loadBook(broken).book.workspaces).toHaveLength(3);
    const s = memory();
    s.setItem(WORKSPACES_STORAGE_KEY, '{nope');
    expect(loadBook(s).source).toBe('CORRUPT');
  });
});

describe('the per-user key', () => {
  it('two people on one browser keep their own layouts', () => {
    const s = memory();
    const a = storageForUser(s, 'u1');
    const b = storageForUser(s, 'u2');
    a.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(builtinBook()));
    expect(readWorkspaces(b).source).toBe('EMPTY');
    expect(readWorkspaces(a).source).toBe('STORED');
    expect([...s.data.keys()]).toEqual([`${WORKSPACES_STORAGE_KEY}.u1`]);
  });
});

describe('the menu', () => {
  it('lists the layouts, marks the active one, and switching applies its layout', () => {
    const actions: ViewAction[][] = [];
    render(<Host actions={actions} />);
    open();
    expect(names()).toEqual(['افتراضي', 'تخطيط الأسبوع', 'مراجعة التعارضات']);
    fireEvent.click(screen.getByRole('button', { name: 'تخطيط الأسبوع' }));
    expect(actions).toEqual([applyWorkspace(BUILTIN_WORKSPACES[1])]);
    expect(screen.getByRole('button', { name: 'تخطيط الأسبوع' }).getAttribute('aria-current')).toBe('true');
  });
  it('save as (name ≤ 40), update, rename, delete — each written to storage; the last cannot be deleted', () => {
    const storage = memory();
    render(<Host storage={storage} />);
    open();
    const input = screen.getByLabelText('اسم المساحة الجديدة') as HTMLInputElement;
    expect(input.maxLength).toBe(40);
    const save = screen.getByRole('button', { name: 'حفظ كمساحة جديدة' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'مساحتي' } });
    fireEvent.click(save);
    expect(names()).toContain('مساحتي');
    fireEvent.click(screen.getByRole('button', { name: 'إعادة تسمية مساحتي' }));
    const edit = screen.getByLabelText('اسم مساحة العمل');
    fireEvent.change(edit, { target: { value: 'مساحة ثانية' } });
    fireEvent.keyDown(edit, { key: 'Enter' });
    expect(names()).toContain('مساحة ثانية');
    fireEvent.click(screen.getByRole('button', { name: /^تحديث/ }));
    const stored = JSON.parse(storage.getItem(`${WORKSPACES_STORAGE_KEY}.u1`)!) as WorkspaceBook;
    expect(stored.workspaces.map((w) => w.nameAr)).toContain('مساحة ثانية');
    for (const n of ['مساحة ثانية', 'مراجعة التعارضات', 'تخطيط الأسبوع']) fireEvent.click(screen.getByRole('button', { name: `حذف ${n}` }));
    expect(names()).toEqual(['افتراضي']);
    expect(screen.queryByRole('button', { name: /^حذف/ })).toBeNull();
  });
  it('twelve is the most: a full book offers no «حفظ كمساحة جديدة» and says why', () => {
    const storage = memory();
    render(<Host storage={storage} />);
    open();
    for (let i = 0; i < 9; i++) {
      fireEvent.change(screen.getByLabelText('اسم المساحة الجديدة'), { target: { value: `م${i}` } });
      fireEvent.click(screen.getByRole('button', { name: 'حفظ كمساحة جديدة' }));
    }
    expect(names()).toHaveLength(12);
    expect(screen.queryByRole('button', { name: 'حفظ كمساحة جديدة' })).toBeNull();
    expect(document.querySelector('[data-full]')).not.toBeNull();
  });
  it('a storage that refuses never throws: the menu works for the session and says it is not remembered', () => {
    render(<Host storage={broken} />);
    open();
    expect(names()).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('اسم المساحة الجديدة'), { target: { value: 'جديدة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ كمساحة جديدة' }));
    expect(names()).toContain('جديدة');
    expect(document.querySelector('[data-not-persisted]')).not.toBeNull();
  });
  it('is the same for a person who can only view: nothing in it asks for an edit permission', () => {
    const onApply = vi.fn();
    render(<WorkspaceMenu book={builtinBook()} current={layoutOf(INITIAL_VIEW)} onBookChange={() => undefined} onApply={onApply} />);
    open();
    fireEvent.click(within(document.body).getByRole('button', { name: 'مراجعة التعارضات' }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
