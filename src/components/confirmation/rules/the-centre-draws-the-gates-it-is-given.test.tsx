// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

/** FIX-E C08, the centre's half: gates replace the three cards and fire no request; no gates (the old page) → the cards ask their doors as before. */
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
vi.mock('@/components/confirmation/winback/WinbackBucketControls', () => ({ WinbackBucketControls: () => null }));
vi.mock('./AgentsColumn', () => ({ AgentsColumn: () => null }));
vi.mock('./ForcedEditor', () => ({ ForcedEditor: () => null }));
vi.mock('./StoreVersions', () => ({ StoreVersions: () => null }));
vi.mock('@/components/confirmation/OwnRulesCard', async () => {
  const { JobRolesSection } = await import('@/components/confirmation/JobRolesSection');
  return { OwnRulesCard: ({ jobRolesGate }: { jobRolesGate?: React.ReactNode }) => <>{jobRolesGate ?? <JobRolesSection />}</> };
});

import { RulesCenter } from './RulesCenter';

const plan = { minGapMinutes: 60, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 120 }, who: 'SAME' }] };
const settings = { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', pullOrder: null, noAnswerPlan: plan, forced: { noAnswer: null, winback: null }, winback: { afterDays: 3, reasons: [], discounts: [] }, deferred: null, issues: null, numbers: null };
const view = {
  storeId: 's1', settings, conflicts: [], pending: null, previous: [], savedAt: null, byUserId: null, unreadable: false, today: settings,
  ranges: { planAttempts: { min: 1, max: 6 }, planDay: { min: 1, max: 7 }, minGapMinutes: { min: 5, max: 720 }, afterMinutes: { min: 5, max: 1440 }, slotMinutes: { min: 5, max: 120 }, agentsAtOnce: { min: 1, max: 5 } },
  nextWorkStart: '2026-12-01T06:00:00.000Z', seats: [], desk: [], todayTable: { rows: [] }, todayPlan: plan, names: {}, grantNotices: [], modeSince: null,
};
const catalogue = { currency: 'JOD', minorUnit: 3, products: [], reasons: [], ranges: { afterDays: { min: 1, max: 30 } }, fromCompany: { afterDays: 3, reasons: [] } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const DOORS = ['/api/confirmation/rules/people', '/api/confirmation/job-roles', '/api/confirmation/winback/offers'];
let urls: string[] = [];

beforeEach(() => {
  urls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    urls.push(String(url));
    if (url.includes('/winback/offers')) return json(init?.method === 'POST' ? { prices: [], warnings: [] } : catalogue);
    if (url.includes('/rules/people')) return json({ people: [] });
    if (url.includes('/rules/fired')) return json({ day: '2026-12-04', today: true, timeZone: 'Asia/Amman', refusalLog: true, truncated: false, people: [] });
    if (url.includes('/job-roles')) return json({ roles: [], canEdit: false });
    if (url.includes('confirmation-rule/editors')) return json({ editors: null });
    if (url.includes('confirmation-center')) return json({ confirmationCenter: view, canEdit: false });
    return json({});
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const doorsAsked = () => urls.filter((u) => DOORS.some((d) => u.startsWith(d)));
const gate = (id: string) => <p data-needs-key={id}>بدها صلاحية</p>;

describe('the centre and its gates', () => {
  it('with the three gates given: each sentence is drawn, and no request reaches the three doors', async () => {
    const { container } = render(<RulesCenter onRulesChanged={() => {}} rulesRound={0} cardGates={{ people: gate('people'), roles: gate('roles'), winback: gate('winback') }} />);
    await waitFor(() => expect(container.querySelector('[data-needs-key="winback"]')).toBeTruthy());
    expect(container.querySelector('[data-needs-key="people"]')).toBeTruthy();
    expect(container.querySelector('[data-needs-key="roles"]')).toBeTruthy();
    expect(doorsAsked()).toEqual([]);
  });

  it('with no gates (the old page): the three cards ask their doors', async () => {
    const { container } = render(<RulesCenter onRulesChanged={() => {}} rulesRound={0} />);
    await waitFor(() => expect(DOORS.every((d) => urls.some((u) => u.startsWith(d)))).toBe(true));
    expect(container.querySelector('[data-needs-key]')).toBeNull();
  });
});
