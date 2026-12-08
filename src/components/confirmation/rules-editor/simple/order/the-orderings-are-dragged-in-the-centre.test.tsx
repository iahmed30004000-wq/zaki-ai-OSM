// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

vi.mock('@/components/settings/CallProofCard', () => ({ CallProofCard: () => null }));
// ADDED 2026-12-08 (call logging, C1): the call-before-decision switch is a card of the centre; its own test holds what it says.
vi.mock('@/components/settings/CallBeforeDecisionCard', () => ({ CallBeforeDecisionCard: () => null }));
vi.mock('@/components/settings/GameNumbersCard', () => ({ GameNumbersCard: () => null }));
vi.mock('@/components/settings/IntakeFilterCard', () => ({ IntakeFilterCard: () => null }));
vi.mock('@/components/settings/QueuePriorityCard', () => ({ QueuePriorityCard: () => null }));
vi.mock('@/components/settings/WinbackV2Card', () => ({ WinbackV2Card: () => null }));
vi.mock('@/components/settings/LeadsV2Card', () => ({ LeadsV2Card: () => null }));
vi.mock('@/components/settings/RulesEditorSwitchCard', () => ({ RulesEditorSwitchCard: () => null }));
vi.mock('@/components/settings/QueueModesCard', () => ({ QueueModesCard: () => null }));
vi.mock('@/components/settings/ConfirmationRuleEditor', () => ({ ConfirmationRuleEditor: () => null }));
vi.mock('@/components/confirmation/DeskPeopleTable', () => ({ DeskPeopleTable: () => null }));
vi.mock('@/components/confirmation/OwnRulesCard', () => ({ OwnRulesCard: () => null }));
vi.mock('@/components/confirmation/rules/ForcedEditor', () => ({ ForcedEditor: () => null }));
vi.mock('@/components/confirmation/rules/StoreVersions', () => ({ StoreVersions: () => null }));
vi.mock('@/components/confirmation/winback/WinbackBucketControls', () => ({ WinbackBucketControls: () => null }));
vi.mock('@/components/confirmation/winback/WinbackRulesSection', () => ({ WinbackRulesSection: () => null }));

import { RulesCenter } from '@/components/confirmation/rules/RulesCenter';
import { dragOrderControls } from './dragOrderControls';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3p2 — THE THREE ORDERINGS OF THE EDITOR, mounted in the REAL `RulesCenter` through `orderControls` (what the shell gives it): drag, keyboard, locked row, server conflict on its row, «رجّعه متل اليوم», read-only, phone.
 *
 * DEFINITION OF DONE it pins:
 *  1. the pull order: «رتّبه إنت» → 4 rows, «الجديد» locked first (no grip, cannot be passed), the other three move by DRAG (pointer), by the KEYBOARD sensor (Space, ↓, Space) and by
 *     Alt+↑/↓ on the grip; «رجّعه متل اليوم» puts back today's order; NO arrow button is drawn anywhere;
 *  2. the roles/seats order and the no-answer plan's attempts 2–7 move the same three ways, through the SAME draft and the SAME save door (PUT /confirmation-center), nothing else;
 *  3. a reorder the server's check refuses keeps «احفظ» shut and shows the conflict on the row it names;
 *  4. whoever may only read (the supervisor) gets no grip, no button that edits, no save bar;
 *  5. the phone: the grip alone refuses the browser's scroll gesture; the drag starts after a few pixels, so a tap or a scroll never moves a row;
 *  6. nothing customer-shaped is drawn or fetched.
 * jsdom has no layout: the rows' rectangles are stubbed (as `the-menu-can-be-dragged.test.tsx` does), so «where the drop lands» is real dnd-kit over stubbed boxes.
 * ═══════════════════════════════════════════════════════════════════════
 */

// ───────────────────────── the world ─────────────────────────
const ranges = { planAttempts: { min: 1, max: 6 }, planDay: { min: 1, max: 7 }, minGapMinutes: { min: 5, max: 720 }, afterMinutes: { min: 5, max: 1440 }, slotMinutes: { min: 5, max: 120 }, agentsAtOnce: { min: 1, max: 5 } };
const plan = {
  minGapMinutes: 60,
  attempts: [
    { day: 1, when: { kind: 'AFTER', minutes: 120 }, who: 'SAME' },
    { day: 2, when: { kind: 'HANDLER_HOUR' }, who: 'NEXT' },
    { day: 3, when: { kind: 'AT', time: '18:00' }, who: 'ANY' },
  ],
};
const baseSettings = (over: Record<string, unknown> = {}) => ({ mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', pullOrder: null, noAnswerPlan: plan, forced: { noAnswer: null, winback: null }, winback: null, deferred: null, issues: null, numbers: null, ...over });
const agent = (id: string, name: string) => ({ id, name, workFrom: 540, workTo: 1020, checkedIn: true, roles: [], shiftsToday: [], numbers: null });
const seat = (turn: number, userId: string | null) => ({ turn, userId, takesWinback: true, noAnswerHour: null, winbackHour: null });
const makeView = (over: Record<string, unknown> = {}, settingsOver: Record<string, unknown> = {}) => {
  const settings = baseSettings(settingsOver);
  return {
    storeId: 's1', settings, conflicts: [], pending: null, previous: [], savedAt: '2026-12-01T05:00:00.000Z', byUserId: null, unreadable: false, today: baseSettings({ noAnswerPlan: null }),
    ranges, nextWorkStart: '2026-12-03T06:00:00.000Z',
    seats: [seat(1, 'a1'), seat(2, 'a2'), seat(3, 'a3')],
    desk: [agent('a1', 'موظفة أ'), agent('a2', 'موظفة ب'), agent('a3', 'موظفة ج')],
    todayTable: { rows: [] }, todayPlan: plan, names: {}, grantNotices: [], modeSince: null, ...over,
  };
};

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
let view = makeView();
let canEdit = true;
let checkConflicts: unknown[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  calls = [];
  view = makeView();
  canEdit = true;
  checkConflicts = [];
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes('confirmation-rule/editors')) return json({ editors: null });
    if (!url.includes('/api/settings/confirmation-center')) return json({}, 404);
    if (method === 'GET') return json({ confirmationCenter: view, canEdit });
    if (method === 'POST') return json({ conflicts: checkConflicts, todayTable: view.todayTable });
    // PUT: the server keeps what it was sent
    const sent = JSON.parse(String(init!.body)) as { settings: Record<string, unknown>; seats?: unknown[] };
    view = { ...view, settings: sent.settings as never, seats: (sent.seats ?? view.seats) as never, savedAt: '2026-12-02T08:00:00.000Z' };
    return json({ confirmationCenter: view, canEdit });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ───────────────────────── the page: stubbed boxes, so dnd-kit has somewhere to drop ─────────────────────────
const ROW = 40;
let restoreLayout: () => void;
beforeEach(() => {
  const real = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const rect = (top: number, height: number) => ({ x: 0, y: top, left: 0, top, right: 400, bottom: top + height, width: 400, height, toJSON: () => ({}) }) as DOMRect;
    if (this.tagName === 'LI' && this.parentElement && this.parentElement.matches('[data-order-list]')) {
      const slot = Array.from(this.parentElement.children).indexOf(this) * ROW;
      const shift = /translate3d\(\s*[-\d.]+(?:px)?\s*,\s*([-\d.]+)px/.exec((this as HTMLElement).style.transform)?.[1];
      return rect(slot + (shift ? Number(shift) : 0), ROW);
    }
    if (this.tagName === 'OL' && this.matches('[data-order-list]')) return rect(0, this.children.length * ROW);
    return real.call(this);
  };
  restoreLayout = () => {
    Element.prototype.getBoundingClientRect = real;
  };
});
afterEach(() => restoreLayout());

// ───────────────────────── helpers ─────────────────────────
const until = (check: () => void) => waitFor(check, { timeout: 4000 });
const settle = (ms = 80) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const ev = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 };
const block = (name: 'pull' | 'roles' | 'plan') => document.querySelector(`[data-order-block="${name}"]`) as HTMLElement;
const rowsOf = (name: 'pull' | 'roles' | 'plan') => [...block(name).querySelectorAll('[data-order-list] > li')] as HTMLElement[];
const grips = (name: 'pull' | 'roles' | 'plan') => [...block(name).querySelectorAll('button[data-order-grip]')] as HTMLElement[];
const gripOf = (name: 'pull' | 'roles' | 'plan', index: number) => grips(name)[index];
const pullKeys = () => rowsOf('pull').map((r) => r.getAttribute('data-bucket'));
const seatUsers = () => rowsOf('roles').map((r) => r.getAttribute('data-seat-user'));
const attemptLines = () => rowsOf('plan').map((r) => r.querySelector('[data-attempt-line]')!.textContent);
const saveButton = () => screen.queryByRole('button', { name: 'احفظ' }) as HTMLButtonElement | null;
const announced = () => [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent ?? '').join(' ');

async function mount(opts: { edit?: boolean; settings?: Record<string, unknown>; over?: Record<string, unknown>; drag?: boolean } = {}) {
  canEdit = opts.edit ?? true;
  view = makeView(opts.over, opts.settings);
  const result = render(<RulesCenter onRulesChanged={() => {}} rulesRound={0} {...(opts.drag === false ? {} : { orderControls: dragOrderControls })} />);
  await until(() => expect(document.querySelector('[data-plan]')).toBeTruthy());
  return result;
}
const withOrder = { pullOrder: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'] };

async function dragBy(grip: HTMLElement, dy: number) {
  await act(async () => { fireEvent.pointerDown(grip, { ...ev, clientX: 20, clientY: 20 }); });
  await act(async () => { fireEvent.pointerMove(document, { ...ev, clientX: 20, clientY: 20 + 12 }); });
  await act(async () => { fireEvent.pointerMove(document, { ...ev, clientX: 20, clientY: 20 + dy }); });
  await act(async () => { fireEvent.pointerUp(document, { ...ev, clientX: 20, clientY: 20 + dy }); });
}
const altKey = (grip: HTMLElement, key: 'ArrowUp' | 'ArrowDown') => act(async () => { fireEvent.keyDown(grip, { key, code: key, altKey: true }); });

// ═════════════════════════════ 1 · the pull order ═════════════════════════════
describe('1 · «ترتيب السحب»', () => {
  it('with no saved order it says «متل اليوم» and offers «رتّبه إنت»; one press makes the four rows, «الجديد» first and locked', async () => {
    await mount();
    expect(block('pull').textContent).toContain('متل اليوم');
    expect(rowsOf('pull')).toHaveLength(0);
    fireEvent.click(within(block('pull')).getByRole('button', { name: 'رتّبه إنت' }));
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    const locked = block('pull').querySelector('[data-bucket="NEW"]') as HTMLElement;
    expect(locked.hasAttribute('data-locked')).toBe(true);
    expect(locked.textContent).toContain('الجديد');
    expect(locked.textContent).toContain('مقفول');
    // the locked row has no grip; the other three have one each
    expect(locked.querySelector('button')).toBeNull();
    expect(grips('pull')).toHaveLength(3);
    expect(block('pull').textContent).toContain('ثابت: وحدة ع الأقل على «الجديد»');
  });

  it('a POINTER drag from the grip puts the row where it was dropped, says so in Arabic — and the draft is saved by the one door', async () => {
    await mount({ settings: withOrder });
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    const grip = gripOf('pull', 0);
    await act(async () => { fireEvent.pointerDown(grip, { ...ev, clientX: 20, clientY: 20 }); });
    await act(async () => { fireEvent.pointerMove(document, { ...ev, clientX: 20, clientY: 32 }); });
    await until(() => expect(announced()).toContain('أمسكتَ «المؤجل المستحق»'));
    await act(async () => { fireEvent.pointerMove(document, { ...ev, clientX: 20, clientY: 100 }); });
    await until(() => expect(announced()).toContain('«المؤجل المستحق» فوق «الاسترجاع»'));
    await act(async () => { fireEvent.pointerUp(document, { ...ev, clientX: 20, clientY: 100 }); });
    await until(() => expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'WINBACK', 'DEFERRED_DUE']));
    await until(() => expect(announced()).toContain('أُفلتت «المؤجل المستحق» مكان «الاسترجاع»'));

    // the draft is checked, then «احفظ» opens and sends the order in the one door
    await until(() => expect(saveButton()!.disabled).toBe(false));
    await act(async () => { fireEvent.click(saveButton()!); });
    await until(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT')!;
    expect((put.body as { settings: { pullOrder: string[] } }).settings.pullOrder).toEqual(['NEW', 'NO_ANSWER_DUE', 'WINBACK', 'DEFERRED_DUE']);
    expect(put.url).toBe('/api/settings/confirmation-center');
    expect(calls.filter((c) => c.method !== 'GET').every((c) => c.url.startsWith('/api/settings/confirmation-center'))).toBe(true);
  });

  it('a tap on the grip that does not travel moves nothing and does not start a drag; pressing the NAME starts nothing', async () => {
    await mount({ settings: withOrder });
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    const grip = gripOf('pull', 0);
    await act(async () => { fireEvent.pointerDown(grip, { ...ev, clientX: 20, clientY: 20 }); });
    await act(async () => { fireEvent.pointerMove(document, { ...ev, clientX: 21, clientY: 23 }); });
    await act(async () => { fireEvent.pointerUp(document, { ...ev, clientX: 21, clientY: 23 }); });
    await settle();
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    expect(announced()).not.toContain('أمسكتَ');
    const name = within(rowsOf('pull')[0]).getByText(/المؤجل المستحق/);
    await act(async () => { fireEvent.pointerDown(name, { ...ev, clientX: 20, clientY: 20 }); });
    await act(async () => { fireEvent.pointerMove(document, { ...ev, clientX: 20, clientY: 100 }); });
    await act(async () => { fireEvent.pointerUp(document, { ...ev, clientX: 20, clientY: 100 }); });
    await settle();
    expect(announced()).not.toContain('أمسكتَ');
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
  });

  it('the KEYBOARD sensor: Space to pick up, ↓ to move, Space to put down; Esc puts it back', async () => {
    await mount({ settings: withOrder });
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    const grip = gripOf('pull', 0);
    await act(async () => { fireEvent.keyDown(grip, { code: 'Space', key: ' ' }); });
    await until(() => expect(announced()).toContain('أمسكتَ «المؤجل المستحق»'));
    await settle();
    await act(async () => { fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' }); });
    await until(() => expect(announced()).toContain('«المؤجل المستحق» فوق ««لا رد» المستحق»'));
    await act(async () => { fireEvent.keyDown(document, { code: 'Space', key: ' ' }); });
    await until(() => expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']));

    // Esc
    await act(async () => { fireEvent.keyDown(gripOf('pull', 0), { code: 'Space', key: ' ' }); });
    await until(() => expect(announced()).toContain('أمسكتَ ««لا رد» المستحق»'));
    await settle();
    await act(async () => { fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' }); });
    await act(async () => { fireEvent.keyDown(document, { code: 'Escape', key: 'Escape' }); });
    await until(() => expect(announced()).toContain('أُلغي تحريك ««لا رد» المستحق»'));
    await settle();
    expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']);
  });

  it('Alt+↓ / Alt+↑ on the grip move the row one place, and the focus follows it so the next press moves the same row', async () => {
    await mount({ settings: withOrder });
    await altKey(gripOf('pull', 0), 'ArrowDown');
    expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']);
    expect(document.activeElement).toBe(gripOf('pull', 1));
    await altKey(document.activeElement as HTMLElement, 'ArrowDown');
    expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'WINBACK', 'DEFERRED_DUE']);
    expect(document.activeElement).toBe(gripOf('pull', 2));
    await altKey(document.activeElement as HTMLElement, 'ArrowUp');
    expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']);
    // the arrow alone does nothing to the order
    await act(async () => { fireEvent.keyDown(gripOf('pull', 1), { key: 'ArrowDown', code: 'ArrowDown' }); });
    expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']);
  });

  it('«الجديد» cannot move and nothing can pass it: Alt+↑ on the second row stays second, Alt+↓ on the last stays last, dragging above lands on the second', async () => {
    await mount({ settings: withOrder });
    await altKey(gripOf('pull', 0), 'ArrowUp');
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    await altKey(gripOf('pull', 2), 'ArrowDown');
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    await dragBy(gripOf('pull', 2), -400);
    await until(() => expect(pullKeys()).toEqual(['WINBACK', 'DEFERRED_DUE', 'NO_ANSWER_DUE']));
    // the locked row is still first, drawn once
    expect(block('pull').querySelectorAll('[data-bucket="NEW"]')).toHaveLength(1);
    expect(block('pull').querySelector('[data-bucket="NEW"]')!.hasAttribute('data-locked')).toBe(true);
    // the save would carry «الجديد» first
    await until(() => expect(saveButton()!.disabled).toBe(false));
    await act(async () => { fireEvent.click(saveButton()!); });
    await until(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(((calls.find((c) => c.method === 'PUT')!.body as { settings: { pullOrder: string[] } }).settings.pullOrder)[0]).toBe('NEW');
  });

  it('«رجّعه متل اليوم» puts today\'s order back (null), and the draft is clean again', async () => {
    await mount();
    fireEvent.click(within(block('pull')).getByRole('button', { name: 'رتّبه إنت' }));
    await altKey(gripOf('pull', 0), 'ArrowDown');
    await until(() => expect(saveButton()).toBeTruthy());
    fireEvent.click(within(block('pull')).getByRole('button', { name: 'رجّعه متل اليوم' }));
    expect(rowsOf('pull')).toHaveLength(0);
    expect(block('pull').textContent).toContain('متل اليوم');
    await until(() => expect(saveButton()).toBeNull());
    expect(screen.getByText('ما في تعديل.')).toBeTruthy();
  });
});

// ═════════════════════════════ 2 · the roles ═════════════════════════════
describe('2 · «الأدوار وقواعد كل دور»: a role earlier or later in the cycle', () => {
  it('shows the seats in turn order with the agent and the turn; each has a grip', async () => {
    await mount();
    expect(seatUsers()).toEqual(['a1', 'a2', 'a3']);
    expect(rowsOf('roles')[0].textContent).toContain('موظفة أ');
    expect(rowsOf('roles')[0].textContent).toContain('الدور 1');
    expect(rowsOf('roles')[2].textContent).toContain('الدور 3');
    expect(grips('roles')).toHaveLength(3);
  });

  it('Alt+↓ moves a role later, the turns are renumbered, and the save sends the seats in the one door', async () => {
    await mount();
    await altKey(gripOf('roles', 0), 'ArrowDown');
    expect(seatUsers()).toEqual(['a2', 'a1', 'a3']);
    expect(rowsOf('roles')[0].textContent).toContain('الدور 1');
    await until(() => expect(saveButton()!.disabled).toBe(false));
    await act(async () => { fireEvent.click(saveButton()!); });
    await until(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT')!.body as { seats: { turn: number; userId: string }[]; settings: unknown };
    expect(put.seats.map((s) => [s.turn, s.userId])).toEqual([[1, 'a2'], [2, 'a1'], [3, 'a3']]);
  });

  it('a pointer drag puts a role where it was dropped; an empty seat is a row like the others', async () => {
    await mount({ over: { seats: [seat(1, 'a1'), seat(2, null), seat(3, 'a3')] } });
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    await dragBy(gripOf('roles', 0), 80);
    await until(() => expect(seatUsers()).toEqual(['', 'a3', 'a1']));
    expect(rowsOf('roles')[0].textContent).toContain('فاضي');
  });

  it('NEGATIVE: whoever has no seat is listed after the seats, with no grip — she is not in the cycle', async () => {
    await mount({ over: { seats: [seat(1, 'a1'), seat(2, 'a2')] } });
    expect(grips('roles')).toHaveLength(2);
    expect(block('roles').textContent).toContain('موظفة ج');
    expect(block('roles').textContent).toContain('بلا دور');
  });

  it('a reorder the server refuses shows its conflict on the row of the agent it names, and keeps «احفظ» shut', async () => {
    await mount();
    checkConflicts = [{ code: 'ALL_AGENTS_FORCED', section: 'forced', scope: { kind: 'AGENT', agentId: 'a1' }, scopeAr: 'خاصة: موظفة أ', messageAr: 'موظفة أ ما بيضل إلها وقت للجديد.' }];
    await altKey(gripOf('roles', 0), 'ArrowDown');
    await until(() => expect(block('roles').querySelector('[data-conflicts]')).toBeTruthy());
    const row = rowsOf('roles').find((r) => r.getAttribute('data-seat-user') === 'a1')!;
    expect(row.textContent).toContain('موظفة أ ما بيضل إلها وقت للجديد.');
    const other = rowsOf('roles').find((r) => r.getAttribute('data-seat-user') === 'a2')!;
    expect(other.querySelector('[data-conflicts]')).toBeNull();
    expect(saveButton()!.disabled).toBe(true);
    expect(document.querySelector('[data-save-bar] [data-conflict="ALL_AGENTS_FORCED"]')).toBeTruthy();
  });
});

// ═════════════════════════════ 3 · the plan ═════════════════════════════
describe('3 · خطة «لا رد»: the attempts 2–7', () => {
  it('shows the locked first attempt, the others as sortable rows with their one-line summary, and the minimum gap', async () => {
    await mount();
    const first = block('plan').querySelector('[data-attempt="1"]') as HTMLElement;
    expect(first.textContent).toContain('المحاولة 1');
    expect(first.querySelector('button[data-order-grip]')).toBeNull();
    expect(rowsOf('plan')).toHaveLength(3);
    expect(attemptLines()[0]).toBe('نفس يوم السحب · بعد 120 دقيقة · نفس الموظفة اللي سحبت');
    expect(grips('plan')).toHaveLength(3);
    expect(within(block('plan')).getByLabelText(/أقل فاصل بين محاولتين/)).toBeTruthy();
    expect(block('plan').querySelector('[data-plan-line]')!.textContent).toBe('4 محاولات على 3 أيام · أقل فاصل 60 دقيقة');
  });

  it('Alt+↓ and a pointer drag reorder the attempts; the plan saved is the one on screen', async () => {
    await mount();
    await altKey(gripOf('plan', 0), 'ArrowDown');
    expect(attemptLines()).toEqual(['اليوم 2 · بساعة «لا رد» · اللي بعدها بالدور', 'نفس يوم السحب · بعد 120 دقيقة · نفس الموظفة اللي سحبت', 'اليوم 3 · الساعة 18:00 · أي موظفة']);
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    await dragBy(gripOf('plan', 0), 80);
    await until(() => expect(attemptLines()[2]).toBe('اليوم 2 · بساعة «لا رد» · اللي بعدها بالدور'));
    await until(() => expect(saveButton()!.disabled).toBe(false));
    await act(async () => { fireEvent.click(saveButton()!); });
    await until(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const sent = (calls.find((c) => c.method === 'PUT')!.body as { settings: { noAnswerPlan: { attempts: { day: number }[]; minGapMinutes: number } } }).settings.noAnswerPlan;
    expect(sent.attempts.map((a) => a.day)).toEqual([1, 3, 2]);
    expect(sent.minGapMinutes).toBe(60);
  });

  it('a reorder that creates a server conflict keeps «احفظ» shut and shows the conflict on the ROW it names (row 3), not on the others', async () => {
    await mount();
    checkConflicts = [{ code: 'PLAN_DAY_BACKWARDS', section: 'plan', scope: { kind: 'GENERAL' }, scopeAr: 'خطة «لا رد»', messageAr: 'المحاولة 3 يومها قبل يوم المحاولة اللي قبلها.' }];
    await altKey(gripOf('plan', 0), 'ArrowDown');
    await until(() => expect(block('plan').querySelector('[data-attempt="3"] [data-conflicts]')).toBeTruthy());
    expect(block('plan').querySelector('[data-attempt="3"] [data-conflicts]')!.textContent).toContain('المحاولة 3 يومها قبل');
    expect(block('plan').querySelector('[data-attempt="2"] [data-conflicts]')).toBeNull();
    expect(block('plan').querySelector('[data-attempt="4"] [data-conflicts]')).toBeNull();
    expect(saveButton()!.disabled).toBe(true);
    // while the answer is on its way (and before it) the bar says it is checking, and a stale conflict is not drawn on the wrong row
    expect(document.querySelector('[data-save-bar] [data-conflict="PLAN_DAY_BACKWARDS"]')).toBeTruthy();
  });

  it('the fields of an attempt, the minimum gap, «زيد محاولة», «شيل المحاولة» and «رجّعها متل اليوم» are all here, on the same draft', async () => {
    await mount();
    expect(within(block('plan')).getAllByLabelText('أي يوم')).toHaveLength(3);
    expect(within(block('plan')).getAllByLabelText('إيمتى')).toHaveLength(3);
    expect(within(block('plan')).getAllByLabelText('مين بيتصل')).toHaveLength(3);
    fireEvent.click(within(block('plan')).getByRole('button', { name: 'زيد محاولة' }));
    expect(rowsOf('plan')).toHaveLength(4);
    fireEvent.click(within(block('plan')).getByRole('button', { name: 'شيل المحاولة 5' }));
    expect(rowsOf('plan')).toHaveLength(3);
    fireEvent.change(within(block('plan')).getByLabelText(/أقل فاصل بين محاولتين/), { target: { value: '90' } });
    expect(block('plan').querySelector('[data-plan-line]')!.textContent).toContain('أقل فاصل 90 دقيقة');
    fireEvent.click(within(block('plan')).getByRole('button', { name: 'رجّعها متل اليوم' }));
    expect(block('plan').textContent).toContain('ابنيها إنت (من جدول اليوم)');
  });

  it('the server\'s limits only: a number the editor does not like is still sent, the server says why it cannot be saved', async () => {
    await mount();
    checkConflicts = [{ code: 'PLAN_AFTER_SHORTER_THAN_GAP', section: 'plan', scope: { kind: 'GENERAL' }, scopeAr: 'خطة «لا رد»', messageAr: 'المحاولة 2 أقرب من أقل فاصل.' }];
    fireEvent.change(within(block('plan')).getByLabelText(/أقل فاصل بين محاولتين/), { target: { value: '720' } });
    await until(() => expect(block('plan').querySelector('[data-attempt="2"] [data-conflicts]')).toBeTruthy());
    expect(saveButton()!.disabled).toBe(true);
  });
});

// ═════════════════════════════ 4 · read only ═════════════════════════════
describe('4 · whoever may only read (the supervisor)', () => {
  it('sees the three orders and no grip, no editing button, no field to edit, no save bar — and nothing to press for a plan or an order', async () => {
    await mount({ edit: false, settings: withOrder });
    expect(rowsOf('pull')).toHaveLength(3);
    expect(rowsOf('roles')).toHaveLength(3);
    expect(rowsOf('plan')).toHaveLength(3);
    expect(document.querySelectorAll('button[data-order-grip]')).toHaveLength(0);
    expect(document.querySelector('[data-save-bar]')).toBeNull();
    expect(saveButton()).toBeNull();
    for (const name of [/رتّبه إنت/, /رجّعه/, /رجّعها/, /زيد محاولة/, /شيل/]) expect(screen.queryByRole('button', { name }), String(name)).toBeNull();
    for (const f of [...document.querySelectorAll('[data-order-block] select, [data-order-block] input')] as HTMLInputElement[]) expect(f.disabled).toBe(true);
    // Alt+↓ on a row does nothing — there is no grip to carry it
    await act(async () => { fireEvent.keyDown(rowsOf('pull')[0], { key: 'ArrowDown', altKey: true }); });
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    // nothing was ever sent but the read
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  it('with no saved order, a reader is told «متل اليوم» and is offered no «رتّبه إنت»', async () => {
    await mount({ edit: false });
    expect(block('pull').textContent).toContain('متل اليوم');
    expect(screen.queryByRole('button', { name: 'رتّبه إنت' })).toBeNull();
  });

  it('an unreadable store is read only too: its saved settings are not written over', async () => {
    await mount({ settings: withOrder, over: { unreadable: true } });
    expect(document.querySelectorAll('button[data-order-grip]')).toHaveLength(0);
    expect(document.querySelector('[data-save-bar]')).toBeNull();
  });
});

// ═════════════════════════════ 5 · the phone ═════════════════════════════
describe('5 · the phone', () => {
  it('ONLY the grip refuses the browser\'s scroll gesture; the rows and the lists around it scroll as before', async () => {
    await mount({ settings: withOrder });
    const noScroll = [...document.querySelectorAll<HTMLElement>('[data-rules-center] [style*="touch-action"]')];
    expect(noScroll).toHaveLength(9);
    for (const el of noScroll) expect(el.hasAttribute('data-order-grip')).toBe(true);
    for (const el of [...document.querySelectorAll<HTMLElement>('[data-order-list], [data-order-list] > li')]) expect(el.style.touchAction).not.toBe('none');
  });

  it('a TOUCH pointer drags like a mouse one (the sensor listens to pointers, after a few pixels), and a small touch moves nothing', async () => {
    await mount({ settings: withOrder });
    await until(() => expect(document.querySelectorAll('[id^="DndDescribedBy"]').length).toBeGreaterThan(0));
    const touch = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 };
    const grip = gripOf('pull', 0);
    await act(async () => { fireEvent.pointerDown(grip, { ...touch, clientX: 20, clientY: 20 }); });
    await act(async () => { fireEvent.pointerMove(document, { ...touch, clientX: 20, clientY: 23 }); });
    await act(async () => { fireEvent.pointerUp(document, { ...touch, clientX: 20, clientY: 23 }); });
    await settle();
    expect(pullKeys()).toEqual(['DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
    await act(async () => { fireEvent.pointerDown(grip, { ...touch, clientX: 20, clientY: 20 }); });
    await act(async () => { fireEvent.pointerMove(document, { ...touch, clientX: 20, clientY: 34 }); });
    await act(async () => { fireEvent.pointerMove(document, { ...touch, clientX: 20, clientY: 100 }); });
    await act(async () => { fireEvent.pointerUp(document, { ...touch, clientX: 20, clientY: 100 }); });
    await until(() => expect(pullKeys()).toEqual(['NO_ANSWER_DUE', 'WINBACK', 'DEFERRED_DUE']));
  });

  it('every grip is a real target a thumb can hit (44 px, in the stylesheet) and names its row in Arabic, with no «sortable»; its instructions say Alt+↑/↓', async () => {
    await mount({ settings: withOrder });
    const grip = gripOf('pull', 0);
    expect(grip.getAttribute('aria-label')).toBe('اسحب المؤجل المستحق لتغيير الترتيب');
    expect(grip.getAttribute('aria-roledescription')).toBe('مقبض ترتيب');
    await until(() => expect(document.getElementById(grip.getAttribute('aria-describedby') ?? '')?.textContent ?? '').toContain('Alt'));
    expect(read('src/components/confirmation/rules-editor/shell/rules-editor.css')).toMatch(/\.zre-ord-grip\s*\{[^}]*min-height:\s*2\.75rem[^}]*min-width:\s*2\.75rem/);
  });
});

// ═════════════════════════════ 6 · no arrows, no customer, no new door ═════════════════════════════
describe('6 · what is NOT there', () => {
  it('no arrow button anywhere: not «طلّع/نزّل», not «قدّم/أخّر الدور», not «فوّت/لفوق/لتحت»', async () => {
    await mount({ settings: withOrder });
    for (const name of [/طلّع/, /نزّل/, /قدّم الدور/, /أخّر الدور/, /فوّت/, /لفوق/, /لتحت/]) expect(screen.queryByRole('button', { name }), String(name)).toBeNull();
    const files = filesOf('src/components/confirmation/rules-editor/simple/order');
    for (const file of files) expect(read(file), file).not.toMatch(/RiArrow(Up|Down)/);
  });

  it('nothing customer-shaped: the page draws no phone, no address, no e-mail; and only the one door is called', async () => {
    await mount({ settings: withOrder });
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/\d{7,}|@|\+\d/);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((c) => c.method !== 'GET').every((c) => c.url.startsWith('/api/settings/confirmation-center'))).toBe(true);
    for (const file of filesOf('src/components/confirmation/rules-editor/simple/order')) {
      expect(stripped(file), file).not.toMatch(/\b(phone|mobile|address|customer|email|whatsapp)\b/i);
    }
  });

  it('no new door and no second save path: the files only read and write the centre\'s door, through `useCenter`', () => {
    for (const file of filesOf('src/components/confirmation/rules-editor/simple/order')) {
      expect(stripped(file), file).not.toMatch(/\bfetch\(|apiJson|apiFetch|\/api\//);
    }
  });
});

// ═════════════════════════════ 7 · the mounting decision: switch ON ⇒ drag, OFF ⇒ the old arrows ═════════════════════════════
describe('7 · the centre draws the arrows unless it is given the drag versions', () => {
  const ARROWS = [/^طلّع /, /^نزّل /, /^قدّم الدور/, /^أخّر الدور/, /^فوّت المحاولة/, /^نزّل المحاولة/];

  it('OFF (no `orderControls` — the old page, `?classic=1`): the arrow buttons are there and there is no grip anywhere', async () => {
    await mount({ drag: false, settings: withOrder });
    expect(document.querySelectorAll('button[data-order-grip]')).toHaveLength(0);
    expect(document.querySelector('[data-order-block]')).toBeNull();
    expect(screen.getByRole('button', { name: 'طلّع المؤجل المستحق' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^قدّم الدور/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /^فوّت المحاولة/ }).length).toBeGreaterThan(0);
    // and one arrow press still moves the old pull order, through the same draft
    fireEvent.click(screen.getByRole('button', { name: 'نزّل المؤجل المستحق' }));
    await until(() => expect(saveButton()!.disabled).toBe(false));
  });

  it('ON (the shell gives `dragOrderControls`): a grip per movable row and not one of the arrow buttons, in the three places', async () => {
    await mount({ settings: withOrder });
    expect(document.querySelectorAll('button[data-order-grip]')).toHaveLength(9);
    for (const name of ARROWS) expect(screen.queryByRole('button', { name }), String(name)).toBeNull();
    for (const k of ['pull', 'roles', 'plan'] as const) expect(document.querySelectorAll(`[data-order-block="${k}"]`), k).toHaveLength(1);
  });

  it('ON keeps the rest of the roles card: «زيد دور فاضي» and the seat cards with their rules are still drawn (only the arrows go)', async () => {
    await mount();
    expect(screen.getByRole('button', { name: 'زيد دور فاضي' })).toBeTruthy();
    expect(document.querySelectorAll('[data-agent-card]').length).toBeGreaterThan(0);
  });

  it('ON, read-only: the order is shown without a grip, the same as the old card shows it without arrows', async () => {
    await mount({ edit: false, settings: withOrder });
    expect(document.querySelectorAll('button[data-order-grip]')).toHaveLength(0);
    await cleanup();
    await mount({ drag: false, edit: false, settings: withOrder });
    for (const name of ARROWS) expect(screen.queryByRole('button', { name }), String(name)).toBeNull();
  });
});

// ───────────────────────── files ─────────────────────────
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const stripped = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
function filesOf(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(process.cwd(), dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(process.cwd(), rel)).isDirectory()) out.push(...filesOf(rel));
    else if (/\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(rel);
  }
  return out;
}
