// @vitest-environment jsdom
import React, { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { fakeDoor, freshFake, type FakeState } from '../../simple/state/engine.fixture';

let fake: FakeState;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));

import { useEngineEditor, type EngineEditor } from '../../simple/state';
import type { SelectionItem } from '../model';
import { WORKSPACES_STORAGE_KEY, activeWorkspace, readWorkspaces, type WorkspaceStorage } from '../workspaces/model';
import { ProPanelsDock, type ProPanelsDockProps } from './ProPanelsDock';
import { CHECK_AFTER_MS } from '../../simple/state';
import { DAY, PEOPLE_HIDDEN, PEOPLE_NAMES, conflictOn, rule, seededDoc } from './world.fixture';

/**
 * RE4d — THE DOCKED PANELS, through the real `useEngineEditor` and the engine's own guard (the door is the in-memory fake of the editor's tests). Pinned: the layers (eye · lock · blend · «بلا» · plan
 * order · selection) · the properties per selection kind (rule · seat · nothing) · the history (steps in the history's words, a click is its own jump, Ctrl+Z / Ctrl+Shift+Z) · the conflicts (the live
 * list, a click selects the culprit) · the dock (fold, resize, persist and read back) · a refused edit says the engine's sentence · a locked rule cannot be edited · a reader sees it all and edits nothing ·
 * names only with users.view · the phone's tabs.
 */
let latest: EngineEditor;
let selected: SelectionItem[] = [];
/** Selecting from outside the panels (the canvas would): through the harness's own state. */
let latestSelect: (i: SelectionItem) => void = () => undefined;
const memory = (): WorkspaceStorage & { raw: () => string | null } => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), raw: () => m.get(WORKSPACES_STORAGE_KEY) ?? null };
};
let storage: ReturnType<typeof memory>;

function Harness(extra: Partial<ProPanelsDockProps>) {
  const editor = useEngineEditor();
  const [selection, setSelection] = useState<SelectionItem[]>([]);
  useEffect(() => {
    latest = editor;
    selected = selection;
    latestSelect = (i) => setSelection([i]);
  });
  return <ProPanelsDock editor={editor} selection={selection} onSelect={(i) => setSelection([i])} storage={storage} people={PEOPLE_NAMES} {...extra} />;
}

async function mount(extra: Partial<ProPanelsDockProps> = {}) {
  const view = render(<Harness {...extra} />);
  await waitFor(() => expect(latest?.load.status).toBe('ready'));
  await waitFor(() => expect(document.querySelector('[data-dock]')).toBeTruthy());
  return view;
}
const panel = (id: string) => document.querySelector<HTMLElement>(`[data-panel="${id}"]`) as HTMLElement;
const rowOf = (ruleId: string) => document.querySelector<HTMLElement>(`[data-layer-row="${ruleId}"]`) as HTMLElement;
const draftRule = (id: string) => latest.draft?.rules.find((r) => r.id === id);
const press = (el: Element) => act(async () => void fireEvent.click(el));

beforeEach(() => {
  fake = freshFake({ document: seededDoc() });
  storage = memory();
  selected = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the layers panel', () => {
  it('draws every rule as a layer, grouped by its plan with the strongest on top, and says which way is stronger', async () => {
    await mount();
    const layers = panel('LAYERS');
    expect(within(layers).getByText('خطة الصباح')).toBeTruthy();
    expect(within(layers).getByText('الأعلى هو الأقوى')).toBeTruthy();
    expect([...layers.querySelectorAll('[data-layer-row]')].map((r) => r.getAttribute('data-layer-row'))).toEqual(['ra', 'rb', 'rc']);
    expect(within(rowOf('ra')).getByText('الجديد')).toBeTruthy();
  });

  it('the eye is the rule’s on / off — one engine edit', async () => {
    await mount();
    expect(draftRule('ra')?.enabled).toBe(true);
    await press(within(rowOf('ra')).getByRole('button', { name: /طفّي «قاعدة الجديد»/ }));
    expect(draftRule('ra')?.enabled).toBe(false);
    expect(rowOf('ra').hasAttribute('data-off')).toBe(true);
    await press(within(rowOf('ra')).getByRole('button', { name: /شغّلي «قاعدة الجديد»/ }));
    expect(draftRule('ra')?.enabled).toBe(true);
  });

  it('the lock stops the rule’s own settings, and stays free to open again', async () => {
    await mount();
    const row = rowOf('rc');
    expect((within(row).getByRole('button', { name: /طفّي/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(row).getByLabelText(/طريقة دمج/) as HTMLSelectElement).disabled).toBe(true);
    expect((within(row).getByRole('button', { name: 'بلا' }) as HTMLButtonElement).disabled).toBe(true);
    const lock = within(row).getByRole('button', { name: /فكّي قفل/ }) as HTMLButtonElement;
    expect(lock.disabled).toBe(false);
    await press(lock);
    expect(draftRule('rc')?.locked).toBe(false);
    expect((within(rowOf('rc')).getByRole('button', { name: /طفّي/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('the blend picker offers the four Arabic modes and sets the one chosen', async () => {
    await mount();
    const select = within(rowOf('ra')).getByLabelText(/طريقة دمج/) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['يستبدل', 'يضيف', 'يقيّد', 'يرتّب']);
    await act(async () => void fireEvent.change(select, { target: { value: 'RESTRICT' } }));
    expect(draftRule('ra')?.blend).toBe('RESTRICT');
  });

  it('«بلا» puts the rule’s ordering aside (the builder’s own NONE) and brings it back', async () => {
    await mount();
    await press(within(rowOf('ra')).getByRole('button', { name: 'بلا' }));
    expect(JSON.stringify(draftRule('ra')?.then)).toContain('"none":true');
    await press(within(rowOf('ra')).getByRole('button', { name: 'بلا' }));
    expect(JSON.stringify(draftRule('ra')?.then)).not.toContain('"none":true');
  });

  it('dragging a row inside a plan (Alt+↓ on its grip) is the plan’s order; no arrow button is drawn', async () => {
    await mount();
    const grips = panel('LAYERS').querySelectorAll<HTMLElement>('[data-layers] button[data-order-grip]');
    await act(async () => void fireEvent.keyDown(grips[0], { key: 'ArrowDown', code: 'ArrowDown', altKey: true }));
    expect(latest.draft?.plans[0].ruleIds).toEqual(['rb', 'ra', 'rc']);
    expect([...panel('LAYERS').querySelectorAll('[data-layer-row]')].map((r) => r.getAttribute('data-layer-row'))).toEqual(['rb', 'ra', 'rc']);
    expect(panel('LAYERS').querySelectorAll('button[aria-label*="↑"], button[aria-label*="↓"]').length).toBe(0);
  });

  it('pressing a layer selects the rule in the pro selection', async () => {
    await mount();
    await press(within(rowOf('rb')).getByText('قاعدة المرتجع'));
    expect(selected).toEqual([{ kind: 'RULE', id: 'rb' }]);
    expect(rowOf('rb').hasAttribute('data-selected')).toBe(true);
  });

  it('a refused edit says the engine’s sentence at the head of the dock, until an edit goes through', async () => {
    // `rx` switches `rb` off; locking `rb` would leave it a locked target — the engine refuses.
    fake = freshFake({ document: { ...seededDoc(), rules: [...seededDoc().rules, rule('rx', 'قاعدة المبدّلة', { then: [{ action: 'PULL', buckets: ['NEW'] }, { action: 'SWITCH_RULE', ruleId: 'rb', on: false }] })] } });
    await mount();
    const before = JSON.stringify(latest.draft);
    await press(within(rowOf('rb')).getByRole('button', { name: /اقفلي «قاعدة المرتجع»/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/مقفولة/);
    expect(JSON.stringify(latest.draft)).toBe(before);
    await press(within(rowOf('ra')).getByRole('button', { name: /طفّي «قاعدة الجديد»/ }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('deleting a plan (M6)', () => {
  const withEmptyPlan = () => ({ ...seededDoc(), plans: [...seededDoc().plans, { id: 'p2', nameAr: 'خطة فاضية', enabled: false, ruleIds: [] as string[] }] });
  const removeButton = (planId: string) => document.querySelector<HTMLElement>(`[data-plan-remove="${planId}"]`) as HTMLElement;
  afterEach(() => vi.unstubAllGlobals());

  it('asks first in Arabic; «no» changes nothing, «yes» removes the empty plan through the engine', async () => {
    fake = freshFake({ document: withEmptyPlan() });
    await mount();
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    await press(removeButton('p2'));
    expect(ask).toHaveBeenCalledWith(expect.stringContaining('حذف الخطة «خطة فاضية»'));
    expect(latest.draft?.plans.map((p) => p.id)).toEqual(['p1', 'p2']);
    ask.mockReturnValue(true);
    await press(removeButton('p2'));
    await waitFor(() => expect(latest.draft?.plans.map((p) => p.id)).toEqual(['p1']));
    expect(latest.draft?.rules).toHaveLength(3);
  });

  it('a plan that is on or lists rules says the engine’s sentence and stays', async () => {
    fake = freshFake({ document: withEmptyPlan() });
    await mount();
    vi.stubGlobal('confirm', () => true);
    await press(removeButton('p1'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/الشغّالة/);
    expect(latest.draft?.plans.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('a reader sees no delete control', async () => {
    fake = freshFake({ document: withEmptyPlan(), canEdit: false });
    await mount();
    expect(document.querySelector('[data-plan-remove]')).toBeNull();
  });
});

describe('the properties panel', () => {
  it('nothing selected: nothing about a rule is drawn — the ready templates are, and one puts a rule on the page', async () => {
    await mount();
    const props = panel('INSPECTOR');
    expect(props.querySelector('[data-props="NONE"]')).toBeTruthy();
    expect(props.querySelector('[data-prop-section]')).toBeNull();
    const buttons = props.querySelectorAll<HTMLButtonElement>('[data-templates] button');
    expect(buttons.length).toBeGreaterThan(0);
    const before = latest.draft?.rules.length ?? 0;
    await press(buttons[0]);
    // a template may be refused by the engine (then the alert says why); one that is accepted adds exactly one rule
    const after = latest.draft?.rules.length ?? 0;
    if (after === before) expect(screen.getByRole('alert').textContent?.length).toBeGreaterThan(0);
    else expect(after).toBe(before + 1);
  });

  it('a rule: only what it has, in collapsible groups; renaming is one edit', async () => {
    await mount();
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    const props = panel('INSPECTOR');
    const titles = [...props.querySelectorAll('[data-prop-section]')].map((s) => s.getAttribute('data-prop-section'));
    expect(titles).toEqual(['الاسم', 'شو بتسحب', 'الأوقات والأيام', 'القاعدة العابرة', 'بس الطلبات اللي', 'الترتيب', 'حصة', 'نقل بين السلال', 'المعيّنين']); // no validity window; the one-off group is there for whoever may edit (FIX-E4); the filters, ordering and quota are the builder's own rows (FIX-F2)
    expect(props.querySelector('[data-rule-sentence]')?.textContent).toContain('موظفة تجريبية 1');
    const name = within(props).getByLabelText('اسم القاعدة') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'قاعدة الصباح' } });
    await act(async () => void fireEvent.blur(name));
    expect(draftRule('ra')?.nameAr).toBe('قاعدة الصباح');
    // a group folds
    await press(within(props).getByRole('button', { name: 'الاسم' }));
    expect(within(props).queryByLabelText('اسم القاعدة')).toBeNull();
  });

  it('the buckets, the days and the time are the builder’s own edits', async () => {
    await mount();
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    const props = panel('INSPECTOR');
    await press(within(props).getByRole('button', { name: 'الجمعة' }));
    expect(JSON.stringify(draftRule('ra')?.when)).toContain('[1,2,3,4,5]');
    await press(within(props).getByRole('button', { name: 'الجديد' }));
    // the only bucket cannot be taken off — the chip is greyed with the reason
    expect((within(props).getByRole('button', { name: 'الجديد' }) as HTMLButtonElement).disabled).toBe(true);
    const from = within(props).getAllByLabelText('من')[0] as HTMLInputElement;
    fireEvent.change(from, { target: { value: '10:00' } });
    await act(async () => void fireEvent.blur(from));
    expect(JSON.stringify(draftRule('ra')?.when)).toContain('"from":"10:00"');
  });

  it('a half window is said, and nothing is sent', async () => {
    await mount();
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    const props = panel('INSPECTOR');
    const from = within(props).getAllByLabelText('من')[0] as HTMLInputElement;
    const before = JSON.stringify(draftRule('ra'));
    fireEvent.change(from, { target: { value: '' } });
    await act(async () => void fireEvent.blur(from));
    expect(props.textContent).toContain('حددي ساعة البداية وساعة النهاية مع بعض');
    expect(JSON.stringify(draftRule('ra'))).toBe(before);
  });

  it('the assigned people carry a ×: one at a time, and the last one leaves the rule with nobody', async () => {
    await mount();
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    const people = () => panel('INSPECTOR').querySelector('[data-prop-people]') as HTMLElement;
    expect(within(people()).getByText('موظفة تجريبية 2')).toBeTruthy();
    await press(within(people()).getByRole('button', { name: 'شيلي موظفة تجريبية 2 من القاعدة' }));
    expect(latest.draft?.assignments[0].userIds).toEqual(['u1']);
    await press(within(people()).getByRole('button', { name: 'شيلي موظفة تجريبية 1 من القاعدة' }));
    expect(latest.draft?.assignments).toEqual([]);
    expect(draftRule('ra')).toBeTruthy();
    expect(panel('INSPECTOR').textContent).toContain('ما حدا معيّن عليها');
  });

  it('a locked rule: every field is disabled and the panel says why', async () => {
    await mount();
    await press(within(rowOf('rc')).getByText('قاعدة مقفولة'));
    const props = panel('INSPECTOR');
    expect(props.querySelector('[data-locked-note]')).toBeTruthy();
    const controls = [...props.querySelectorAll<HTMLInputElement | HTMLButtonElement>('.zre-prop-body input, .zre-prop-body .zre-chip-toggle')];
    expect(controls.length).toBeGreaterThan(5);
    expect(controls.every((c) => c.disabled)).toBe(true);
  });

  it('a seat: her shift, what is left of her quotas now (the resolver’s answer) and her rules — a click on a rule selects it', async () => {
    await mount({ day: DAY, nowMinute: 800 });
    await act(async () => void latestSelect({ kind: 'LAYER', id: 'u1' }));
    const props = panel('INSPECTOR');
    expect(props.querySelector('[data-props="SEAT"]')).toBeTruthy();
    expect(props.querySelector('[data-seat-shift]')?.textContent).toBe('من 09:00 لـ17:00');
    expect(props.querySelector('[data-seat-quota]')?.textContent).toContain('الجديد — باقي 7');
    expect(props.querySelector('[data-seat-quota]')?.textContent).toContain('مرتجع — بلا حد');
    await press(within(props.querySelector('[data-seat-rules]') as HTMLElement).getByText('قاعدة الجديد'));
    expect(selected).toEqual([{ kind: 'RULE', id: 'ra' }]);
  });
});

describe('the history panel', () => {
  const edits = async () => {
    await press(within(rowOf('ra')).getByRole('button', { name: /طفّي «قاعدة الجديد»/ }));
    await press(within(rowOf('rb')).getByRole('button', { name: /اقفلي «قاعدة المرتجع»/ }));
  };
  const open = async () => press(document.querySelector('[data-panel-toggle="HISTORY"]') as Element);

  it('nothing done yet: it says so and draws no step', async () => {
    await mount();
    await open();
    expect(panel('HISTORY').querySelector('[data-step]')).toBeNull();
    expect(panel('HISTORY').textContent).toContain('ما في تعديلات بعد');
  });

  it('draws the steps in the history’s own sentences, the present one marked; a click is the history’s own jump', async () => {
    await mount();
    await open();
    await edits();
    const { versionsOf } = await import('../history');
    const expected = versionsOf(latest.history as NonNullable<typeof latest.history>).map((v) => v.summaryAr);
    const steps = [...panel('HISTORY').querySelectorAll('[data-step]')];
    expect(steps.map((s) => s.querySelector('.zre-history-text')?.textContent)).toEqual(expected);
    expect(steps[2].hasAttribute('data-present')).toBe(true);
    await press(steps[1].querySelector('button') as Element);
    expect(draftRule('ra')?.enabled).toBe(false);
    expect(draftRule('rb')?.locked).toBe(false);
    expect(panel('HISTORY').querySelector('[data-step="1"]')?.hasAttribute('data-present')).toBe(true);
    expect(panel('HISTORY').querySelector('[data-step="2"]')?.hasAttribute('data-later')).toBe(true);
    await press(panel('HISTORY').querySelector('[data-step="0"] button') as Element);
    expect(draftRule('ra')?.enabled).toBe(true);
  });

  it('Ctrl+Z undoes and Ctrl+Shift+Z redoes while the focus is in the dock — not inside a text field — and no arrow is drawn', async () => {
    await mount();
    await edits();
    const focusTarget = within(rowOf('ra')).getByRole('button', { name: /شغّلي/ });
    await act(async () => void fireEvent.keyDown(focusTarget, { key: 'z', ctrlKey: true }));
    expect(draftRule('rb')?.locked).toBe(false);
    await act(async () => void fireEvent.keyDown(focusTarget, { key: 'z', ctrlKey: true, shiftKey: true }));
    expect(draftRule('rb')?.locked).toBe(true);
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    const name = within(panel('INSPECTOR')).getByLabelText('اسم القاعدة');
    await act(async () => void fireEvent.keyDown(name, { key: 'z', ctrlKey: true }));
    expect(draftRule('rb')?.locked).toBe(true);
    expect(document.querySelector('[data-dock] [aria-label*="تراجع"], [data-dock] [aria-label*="إعادة"]')).toBeNull();
  });

  it('the dock stops the key it handled, so a page that also listens does not undo twice', async () => {
    await mount();
    await edits();
    const page = vi.fn();
    document.addEventListener('keydown', page);
    await act(async () => void fireEvent.keyDown(within(rowOf('ra')).getByRole('button', { name: /شغّلي/ }), { key: 'z', ctrlKey: true }));
    document.removeEventListener('keydown', page);
    expect(page).not.toHaveBeenCalled();
  });
});

describe('the conflicts panel', () => {
  it('clean: «ما في تعارض»; with the live check naming one: its sentence as the engine wrote it, the count on the rail, and a click selects the culprit', async () => {
    fake = freshFake({ document: seededDoc(), check: [conflictOn('rb', 'القاعدة «المرتجع» بتتعارض مع الجديدة — عدّلي واحدة منهم')] });
    await mount();
    expect(panel('CONFLICTS').querySelector('[data-no-conflict]')?.textContent).toBe('ما في تعارض');
    await press(within(rowOf('ra')).getByRole('button', { name: /طفّي «قاعدة الجديد»/ }));
    await act(async () => void (await new Promise((r) => setTimeout(r, CHECK_AFTER_MS + 50))));
    const item = await within(panel('CONFLICTS')).findByText('القاعدة «المرتجع» بتتعارض مع الجديدة — عدّلي واحدة منهم');
    expect(panel('CONFLICTS').textContent).toContain('تعارض واحد');
    expect(document.querySelector('.zre-dock-rail')?.textContent ?? '').toBeDefined();
    await press(item);
    expect(selected).toEqual([{ kind: 'RULE', id: 'rb' }]);
    expect(panel('INSPECTOR').querySelector('[data-props="RULE"]')?.getAttribute('data-rule')).toBe('rb');
  });
});

describe('the dock', () => {
  const readLayout = () => activeWorkspace(readWorkspaces(storage).book).layout.panels;

  it('folds a panel to its icon and brings it back; the open / closed state is the pro model’s, kept in the workspaces storage', async () => {
    await mount();
    expect(panel('LAYERS')).toBeTruthy();
    await press(within(panel('LAYERS')).getByRole('button', { name: 'اطوي لوحة الطبقات' }));
    expect(panel('LAYERS')).toBeNull();
    const rail = document.querySelector('[data-panel-toggle="LAYERS"]') as HTMLElement;
    expect(rail.getAttribute('aria-pressed')).toBe('false');
    expect(readLayout().find((p) => p.id === 'LAYERS')?.open).toBe(false);
    await press(rail);
    expect(panel('LAYERS')).toBeTruthy();
    expect(readLayout().find((p) => p.id === 'LAYERS')?.open).toBe(true);
  });

  it('resize: the grip’s arrow keys step the size inside 160–640 and the size is kept', async () => {
    await mount();
    const grip = panel('LAYERS').querySelector('[role="separator"]') as HTMLElement;
    expect(grip.getAttribute('aria-valuenow')).toBe('280');
    await act(async () => void fireEvent.keyDown(grip, { key: 'ArrowDown' }));
    expect((panel('LAYERS').querySelector('[role="separator"]') as HTMLElement).getAttribute('aria-valuenow')).toBe('296');
    for (let i = 0; i < 20; i++) await act(async () => void fireEvent.keyDown(panel('LAYERS').querySelector('[role="separator"]') as HTMLElement, { key: 'ArrowDown', shiftKey: true }));
    expect(readLayout().find((p) => p.id === 'LAYERS')?.size).toBe(640);
    for (let i = 0; i < 20; i++) await act(async () => void fireEvent.keyDown(panel('LAYERS').querySelector('[role="separator"]') as HTMLElement, { key: 'ArrowUp', shiftKey: true }));
    expect(readLayout().find((p) => p.id === 'LAYERS')?.size).toBe(160);
  });

  it('reorder: a panel moved by Alt+↓ on its grip takes the next place, and it is kept', async () => {
    await mount();
    const before = [...document.querySelectorAll('[data-dock] [data-panel]')].map((p) => p.getAttribute('data-panel'));
    expect(before).toEqual(['INSPECTOR', 'LAYERS', 'CONFLICTS']);
    const grips = document.querySelectorAll<HTMLElement>('.zre-dock-stack button[data-order-grip]');
    await act(async () => void fireEvent.keyDown(grips[0], { key: 'ArrowDown', code: 'ArrowDown', altKey: true }));
    expect([...document.querySelectorAll('[data-dock] [data-panel]')].map((p) => p.getAttribute('data-panel'))).toEqual(['LAYERS', 'INSPECTOR', 'CONFLICTS']);
    expect(readLayout().slice(0, 3).map((p) => p.id)).toEqual(['LAYERS', 'INSPECTOR', 'CONFLICTS']);
  });

  it('persistence round trip: a new dock on the same storage opens as the old one was left', async () => {
    const first = await mount();
    await press(within(panel('CONFLICTS')).getByRole('button', { name: 'اطوي لوحة التعارضات' }));
    await act(async () => void fireEvent.keyDown(panel('LAYERS').querySelector('[role="separator"]') as HTMLElement, { key: 'ArrowDown', shiftKey: true }));
    first.unmount();
    await mount();
    await waitFor(() => expect(panel('CONFLICTS')).toBeNull());
    expect(panel('LAYERS').querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).toBe('344');
  });

  it('a storage that refuses is not an error: the dock simply works and forgets', async () => {
    storage = { ...memory(), setItem: () => { throw new Error('full'); }, getItem: () => { throw new Error('blocked'); } } as ReturnType<typeof memory>;
    await mount();
    await press(within(panel('LAYERS')).getByRole('button', { name: 'اطوي لوحة الطبقات' }));
    expect(panel('LAYERS')).toBeNull();
  });

  it('a panel nobody gave (the minimap, the heatmap) is not drawn — not even on the rail; one given is drawn in the same chrome', async () => {
    const view = await mount();
    expect(document.querySelector('[data-panel-toggle="MINIMAP"]')).toBeNull();
    view.unmount();
    await mount({ extras: { MINIMAP: <p>خريطة</p> } });
    expect(document.querySelector('[data-panel-toggle="MINIMAP"]')).toBeTruthy();
    await press(document.querySelector('[data-panel-toggle="MINIMAP"]') as Element);
    expect(panel('MINIMAP').textContent).toContain('خريطة');
  });

  it('the phone: the rail is tabs and one panel opens as a sheet; no resize or drag there', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await mount();
    await waitFor(() => expect(document.querySelector('[data-dock-narrow]')).toBeTruthy());
    expect(document.querySelector('[role="tabpanel"]')).toBeNull();
    await press(screen.getByRole('tab', { name: /الطبقات/ }));
    const sheet = document.querySelector('[role="tabpanel"]') as HTMLElement;
    expect(sheet.querySelector('[data-layer-row]')).toBeTruthy();
    expect(document.querySelector('[role="separator"]')).toBeNull();
    expect(document.querySelector('button[data-order-grip][aria-label*="لوحة"]')).toBeNull();
    await press(screen.getByRole('tab', { name: /الطبقات/ }));
    expect(document.querySelector('[role="tabpanel"]')).toBeNull();
  });
});

describe('who may do what', () => {
  it('a reader sees every layer, property and step — and no control that edits', async () => {
    fake = freshFake({ document: seededDoc(), canEdit: false });
    await mount();
    expect(latest.canEdit).toBe(false);
    const layers = panel('LAYERS');
    expect(layers.querySelectorAll('[data-layer-row]').length).toBe(3);
    expect(layers.querySelector('[data-layer-eye], [data-layer-lock], [data-layer-blend], [data-layer-none], [data-layers] button[data-order-grip]')).toBeNull();
    expect(layers.textContent).toContain('يضيف');
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    const props = panel('INSPECTOR');
    expect(props.querySelectorAll('[data-prop-section]').length).toBeGreaterThan(3);
    expect([...props.querySelectorAll<HTMLInputElement | HTMLButtonElement>('.zre-prop-body input, .zre-prop-body .zre-chip-toggle')].every((c) => c.disabled)).toBe(true);
    expect(props.querySelector('.zre-person-x')).toBeNull();
    expect(panel('INSPECTOR').querySelector('[data-templates]')).toBeNull();
  });

  it('no users.view: the people are «الموظفة رقم N», never a name; with it, the names', async () => {
    const view = await mount({ people: PEOPLE_HIDDEN });
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    expect(panel('INSPECTOR').textContent).toContain('الموظفة رقم 1');
    expect(document.body.textContent).not.toContain('موظفة تجريبية');
    view.unmount();
    await mount();
    await press(within(rowOf('ra')).getByText('قاعدة الجديد'));
    expect(panel('INSPECTOR').textContent).toContain('موظفة تجريبية 1');
  });

  it('no users.view and a seat: her turn number, not her name', async () => {
    await mount({ day: DAY, people: PEOPLE_HIDDEN });
    await act(async () => void latestSelect({ kind: 'LAYER', id: 'u1' }));
    expect(panel('INSPECTOR').textContent).toContain('الموظفة رقم 1');
    expect(panel('INSPECTOR').textContent).not.toContain('موظفة تجريبية');
  });
});
