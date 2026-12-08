// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * X3 — the rules center holds the no-answer plan builder and the ONE winback rules editor, both inside the same draft / «check» / save
 * flow as the other cards. The old cards of the page are mocked flat: this file is about the two mounted parts only.
 */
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
vi.mock('./AgentsColumn', () => ({ AgentsColumn: () => null }));
vi.mock('./ForcedEditor', () => ({ ForcedEditor: () => null }));
vi.mock('./StoreVersions', () => ({ StoreVersions: () => null }));

import { RulesCenter } from './RulesCenter';
import { CHECK_AFTER_MS } from './useCenter';

const plan = { minGapMinutes: 60, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 120 }, who: 'SAME' }, { day: 2, when: { kind: 'HANDLER_HOUR' }, who: 'SAME' }] };
const settings = { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', pullOrder: null, noAnswerPlan: plan, forced: { noAnswer: null, winback: null }, winback: { afterDays: 3, reasons: [], discounts: [] }, deferred: null, issues: null, numbers: null };
const view = {
  storeId: 's1', settings, conflicts: [], pending: null, previous: [], savedAt: null, byUserId: null, unreadable: false, today: settings,
  ranges: { planAttempts: { min: 1, max: 6 }, planDay: { min: 1, max: 7 }, minGapMinutes: { min: 5, max: 720 }, afterMinutes: { min: 5, max: 1440 }, slotMinutes: { min: 5, max: 120 }, agentsAtOnce: { min: 1, max: 5 } },
  nextWorkStart: '2026-12-01T06:00:00.000Z', seats: [], desk: [], todayTable: { rows: [] }, todayPlan: plan, names: {}, grantNotices: [], modeSince: null,
};
const catalogue = { currency: 'JOD', minorUnit: 3, products: [], reasons: [], ranges: { afterDays: { min: 1, max: 30 } }, fromCompany: { afterDays: 3, reasons: [] } };

let checkConflicts: unknown[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => {
  checkConflicts = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/winback/offers')) return json(init?.method === 'POST' ? { prices: [], warnings: [] } : catalogue);
    if (url.includes('confirmation-rule/editors')) return json({ editors: null });
    if (url.includes('confirmation-center')) return init?.method === 'POST' ? json({ conflicts: checkConflicts, todayTable: view.todayTable }) : json({ confirmationCenter: view, canEdit: canEdit });
    return json({});
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
let canEdit = true;
const saveButton = () => screen.queryByRole('button', { name: 'احفظ' }) as HTMLButtonElement | null;

describe('the rules center mounts the plan builder and the winback section', () => {
  it('renders both for an editor, with a one-line summary each, and exactly one winback editor', async () => {
    canEdit = true;
    const { container } = render(<RulesCenter onRulesChanged={() => {}} rulesRound={0} />);
    await waitFor(() => expect(container.querySelector('[data-plan-builder]')).toBeTruthy());
    expect(screen.getByText('3 محاولات على يومين · أقل فاصل 60 دقيقة')).toBeTruthy();
    expect(screen.getByText('بينزل بعد 3 يوم · 0 أسباب · 0 خصومات عروض')).toBeTruthy();
    expect(container.querySelectorAll('[data-winback-slot]').length).toBe(0);
    expect(screen.getAllByText('الاسترجاع').length).toBe(1);
  });

  it('read-only without rules_edit: the builder is there, nothing can be changed or added', async () => {
    canEdit = false;
    const { container } = render(<RulesCenter onRulesChanged={() => {}} rulesRound={0} />);
    await waitFor(() => expect(container.querySelector('[data-plan-builder]')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'زيد محاولة' })).toBeNull();
    expect(screen.queryByRole('button', { name: /رجّعها/ })).toBeNull();
    expect(saveButton()).toBeNull();
    for (const s of Array.from(container.querySelectorAll('[data-plan-builder] select, [data-plan-builder] input')) as HTMLInputElement[]) expect(s.disabled).toBe(true);
  });

  it('editing the plan moves the summary; a server conflict shows beside the plan and keeps «احفظ» shut', async () => {
    canEdit = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { container } = render(<RulesCenter onRulesChanged={() => {}} rulesRound={0} />);
      await waitFor(() => expect(container.querySelector('[data-plan-builder]')).toBeTruthy());
      checkConflicts = [{ code: 'PLAN_GAP', section: 'plan', scope: { kind: 'GENERAL' }, scopeAr: 'خطة «لا رد»', messageAr: 'الفاصل أقصر من المسموح.' }];
      fireEvent.click(screen.getByRole('button', { name: 'زيد محاولة' }));
      expect(container.textContent).toContain('4 محاولات على');
      await act(async () => { await vi.advanceTimersByTimeAsync(CHECK_AFTER_MS + 50); });
      await waitFor(() => expect(container.querySelector('[data-plan-builder] [data-conflicts]')?.textContent).toContain('الفاصل أقصر من المسموح.'));
      expect(saveButton()!.disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
