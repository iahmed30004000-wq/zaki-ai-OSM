// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => <span data-mode-badge /> }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => <section data-old="flow" /> }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => <section data-old="center" /> }));

import { ConfirmationRulesScreen } from '@/components/screens/ConfirmationRulesScreen';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3e — THE PARITY LIST (PLAN §2, P01–P30) FOR THE SIMPLE EDITOR. The equivalent of `the-rules-page-holds-the-eight-cards.test.tsx` for the new editor.
 *
 * That old test is NOT replaced and NOT edited: the old page is untouched and stays what the switches OFF show, so its claims still hold and its own file still pins them. THIS file
 * answers the question the cutover (Phase 6) will ask: for each of the thirty things the rules page does today — where is it when `editor.simple` is ON?
 *
 *   PRESENT      — the simple editor has it: the component and the selector are named, and the test draws the editor and finds the selector (or finds the line in the component's source).
 *   OLD_SCREEN   — it is not in the simple editor; it lives in the old screen, which is reachable while the switches are OFF. The reason is written, and the test checks that the old screen
 *                  still draws it (the file and the line that mounts it). NO Phase 3 PR owns these: the cutover cannot remove the old page before each of them has a home.
 *   PENDING(RE3c|RE3d) — a sibling PR of Phase 3 delivers it. The part names the stub file that PR replaces; THIS TEST FAILS THE DAY THE STUB IS REPLACED, and that PR flips the part to
 *                  PRESENT (with the component and the selector it brings). That is how the list cannot go stale.
 *
 * The list is checked against PLAN §2 itself: a row added to the plan there and not here fails.
 * ═══════════════════════════════════════════════════════════════════════
 */
afterEach(cleanup);
const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const EDITOR = 'src/components/confirmation/rules-editor';
const OLD = 'src/components/confirmation/rules';

type Where =
  | { kind: 'PRESENT'; component: string; selector: string; text?: string }
  | { kind: 'PRESENT'; component: string; source: { file: string; needle: string } }
  | { kind: 'OLD_SCREEN'; file: string; needle: string; reason: string }
  | { kind: 'PENDING'; owner: 'RE3c' | 'RE3d'; stub: string; what: string };
interface Part {
  what: string;
  where: Where;
}

const NOT_IN_PHASE_3 = 'No PR of Phase 3 delivers it; the old screen stays reachable while the switches are OFF, and Phase 6 (the cutover) cannot remove it before it has a home.';
const old = (file: string, needle: string, reason = NOT_IN_PHASE_3): Where => ({ kind: 'OLD_SCREEN', file, needle, reason });
const rulesCenter = `${OLD}/RulesCenter.tsx`;
const screenFile = 'src/components/screens/ConfirmationRulesScreen.tsx';
const pending = (owner: 'RE3c' | 'RE3d', stub: string, what: string): Where => ({ kind: 'PENDING', owner, stub: `${EDITOR}/simple/sections/${stub}`, what });

const PARITY: Record<string, Part[]> = {
  P01: [{ what: 'the page title and its description', where: { kind: 'PRESENT', component: 'RulesEditorMount (PageShell)', selector: 'h1', text: 'قواعد مركز التأكيد' } }],
  P02: [{ what: 'the badge «شغّال هلّق: {وضع}»', where: { kind: 'PRESENT', component: 'RulesEditorMount (ModeIndicatorGate)', selector: '[data-mode-badge]' } }],
  P03: [{ what: '«القاعدة بالمختصر» and the line that says the old rules were replaced', where: pending('RE3c', 'TodaySection.tsx', 'the rule in one reading') }],
  P04: [{ what: '«شغّل الشاشة الجديدة» + its confirmation (the agent-flow switch)', where: old(screenFile, '<AgentFlowCard />') }],
  P05: [{ what: '«إطفاء — رجّع الشاشة القديمة», one press', where: old(screenFile, '<AgentFlowCard />') }],
  P06: [{ what: 'the sentence about who may turn it on and off', where: old(screenFile, '<AgentFlowCard />') }],
  P07: [
    { what: 'the notice «حدا حفظ قبلك بعد ما فتحت الصفحة»', where: { kind: 'PRESENT', component: 'OrderSection', source: { file: `${EDITOR}/simple/sections/OrderSection.tsx`, needle: 'center.notice' } } },
    { what: 'LoadFailed with a retry when the rules cannot be loaded', where: { kind: 'PRESENT', component: 'OrderSection', source: { file: `${EDITOR}/simple/sections/OrderSection.tsx`, needle: '<LoadFailed' } } },
    { what: '«شغّال هلّق», «للقراءة بس», the pending-change banner', where: pending('RE3c', 'ReadOnlyNotice.tsx', 'the read-only notice and the status lines') },
  ],
  P08: [
    { what: 'a role earlier or later in the cycle (the order of the seats), the agent, the turn, on duty', where: { kind: 'PRESENT', component: 'RolesOrder', selector: '[data-order-block="roles"] [data-seat-turn] button[data-order-grip]' } },
    { what: 'the opened card of a role: who sits in it, her hours + the link to her page, «بالدوام»', where: old(rulesCenter, "title=\"الأدوار وقواعد كل دور\"") },
  ],
  P09: [{ what: '«ساعة لا رد» (own/general) · «بتاخد استرجاع» · «ساعة الاسترجاع»', where: old(`${OLD}/AgentsColumn.tsx`, 'id="no-answer-hour"') }],
  P10: [{ what: '«حد اليد» (general/own) + the numbers sentences', where: old(`${OLD}/AgentsColumn.tsx`, 'id="hand-limit"') }],
  P11: [{ what: '«عطيها دور» · «شيل هالدور» · «زيد دور فاضي»', where: old(`${OLD}/AgentsColumn.tsx`, 'زيد دور فاضي') }],
  P12: [{ what: '«قوالب جاهزة» (8) + «شغّلها»', where: pending('RE3d', 'ComposerSection.tsx', 'rule templates') }],
  P13: [{ what: '«قاعدة جديدة» + the dialog «اكتب قاعدتك» + «شوف مين بتمسك» + «احفظ وشغّل»', where: pending('RE3d', 'ComposerSection.tsx', 'a new rule from a template or from scratch') }],
  P14: [{ what: '«القواعد المكتوبة»: rename, change the length, stop, «حوّل لأدوار»', where: old(rulesCenter, '<OwnRulesCard') }],
  P15: [{ what: '«أدوار المتجر والمناوبات»: edit, stop, new role, the role dialog', where: old('src/components/confirmation/OwnRulesCard.tsx', '<JobRolesSection') }],
  P16: [{ what: '«مين مربوطة بالقواعد» + today/yesterday counters + the link to her page', where: pending('RE3c', 'PeopleSection.tsx', 'who is bound') }],
  P17: [{ what: '«افحص موظفة»', where: pending('RE3c', 'PeopleSection.tsx', 'check an agent') }],
  P18: [{ what: '«ترتيب السحب»: «رتّبه إنت», 4 rows, «الجديد» locked, «رجّعه متل اليوم»', where: { kind: 'PRESENT', component: 'PullOrder', selector: '[data-order-block="pull"] [data-pull-order] [data-bucket="NEW"][data-locked]' } }],
  P19: [{ what: 'خطة «لا رد»: attempts 2–7 by drag, day/when/who, minimum gap, conflicts per row, «رجّعها متل اليوم»', where: { kind: 'PRESENT', component: 'PlanOrder', selector: '[data-order-block="plan"] [data-plan] [data-attempt="2"] [data-attempt-line]' } }],
  P20: [{ what: '«الساعات الإجبارية وجدول اليوم»', where: old(rulesCenter, '<ForcedEditor') }],
  P21: [{ what: '«المؤجلة»: «إيمتى بيرجع المؤجل»', where: old(rulesCenter, '<DeferredEditor') }],
  P22: [{ what: '«الاسترجاع»: after how many days, the reasons and their prices, the offers\' discounts', where: old(rulesCenter, '<WinbackRulesSection') }],
  P23: [{ what: '«الإشكالات»: «ما بيرد ← لا رد»', where: old(rulesCenter, '<IssuesEditor') }],
  P24: [{ what: '«الأرقام الأساسية»: the six numbers, the morning/evening times, «يسري», save, restore, pending, versions', where: old(rulesCenter, '<ConfirmationRuleEditor />') }],
  P25: [{ what: 'call proof (switch)', where: old(rulesCenter, '<CallProofCard />') }],
  P26: [{ what: 'queue priority (switch) and the two queue modes\' hours', where: old(rulesCenter, '<QueuePriorityCard />') }],
  P27: [{ what: 'intake filter · daily winback · page leads + the link «المتابعة»', where: old(rulesCenter, '<IntakeFilterCard />') }],
  P28: [{ what: '«نسخ إعدادات المتجر»: who may edit, last save, restore defaults, restore this version, cancel the pending change', where: pending('RE3d', 'ComposerSection.tsx', 'copies and revert') }],
  P29: [{ what: '«صلاحيات متناقضة» + the link to the permissions', where: old(rulesCenter, 'grantNotices') }],
  P30: [{ what: 'the save bar: «ما في تعارض» / the server\'s list + «ورجيني», «إيمتى بتسري», «احفظ» shut with a conflict, «تراجع عن التعديل»', where: { kind: 'PRESENT', component: 'OrderSection (the old SaveBar, unchanged)', selector: '[data-save-bar] [data-no-conflicts]' } }],
};

// ───────────────────────── the world, for the one drawing ─────────────────────────
const ranges = { planAttempts: { min: 1, max: 6 }, planDay: { min: 1, max: 7 }, minGapMinutes: { min: 5, max: 720 }, afterMinutes: { min: 5, max: 1440 }, slotMinutes: { min: 5, max: 120 }, agentsAtOnce: { min: 1, max: 5 } };
const plan = { minGapMinutes: 60, attempts: [{ day: 1, when: { kind: 'AFTER', minutes: 120 }, who: 'SAME' }, { day: 2, when: { kind: 'HANDLER_HOUR' }, who: 'NEXT' }] };
const settings = { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', pullOrder: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'], noAnswerPlan: plan, forced: { noAnswer: null, winback: null }, winback: null, deferred: null, issues: null, numbers: null };
const view = {
  storeId: 's1', settings, conflicts: [], pending: null, previous: [], savedAt: null, byUserId: null, unreadable: false, today: { ...settings, pullOrder: null, noAnswerPlan: null }, ranges,
  nextWorkStart: '2026-12-03T06:00:00.000Z',
  seats: [{ turn: 1, userId: 'a1', takesWinback: true, noAnswerHour: null, winbackHour: null }, { turn: 2, userId: 'a2', takesWinback: true, noAnswerHour: null, winbackHour: null }],
  desk: [{ id: 'a1', name: 'موظفة أ', workFrom: 540, workTo: 1020, checkedIn: true, roles: [], shiftsToday: [], numbers: null }, { id: 'a2', name: 'موظفة ب', workFrom: 540, workTo: 1020, checkedIn: true, roles: [], shiftsToday: [], numbers: null }],
  todayTable: { rows: [] }, todayPlan: plan, names: {}, grantNotices: [], modeSince: null,
};
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const LINES = ['السطر الأول.'];

let drawn: HTMLElement;
beforeAll(async () => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // The mount loads the editor lazily; the first transform of the editor's modules (the icon set, the drag library) is slow on a busy machine, so it is paid here, once, not inside a test.
  await import('./SimpleEditor');
}, 120_000);
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? json({ conflicts: [], todayTable: view.todayTable }) : json({ confirmationCenter: view, canEdit: true }))));
});
afterEach(() => vi.unstubAllGlobals());

async function drawTheEditor() {
  const { container } = render(<ConfirmationRulesScreen lines={LINES} editor={{ simple: true, pro: false }} />);
  await waitFor(() => expect(container.querySelector('[data-order-section]')).toBeTruthy(), { timeout: 15000 });
  drawn = container;
  return container;
}

// ───────────────────────── 1 · the list is the plan's list ─────────────────────────
describe('1 · the list is PLAN §2\'s list, whole', () => {
  it('every P01–P30 row of the plan has an entry here, and nothing else does', () => {
    const plan2 = read('docs/agents/rules-editor/PLAN.md');
    const ids = [...plan2.matchAll(/^\| (P\d{2}) \|/gm)].map((m) => m[1]);
    expect(ids).toHaveLength(30);
    expect(Object.keys(PARITY).sort()).toEqual([...ids].sort());
    for (const [id, parts] of Object.entries(PARITY)) expect(parts.length, id).toBeGreaterThan(0);
  });

  it('every part says where it is — PRESENT, OLD_SCREEN or PENDING(RE3c|RE3d) — and the counts are known', () => {
    const all = Object.values(PARITY).flat();
    const count = (k: Where['kind']) => all.filter((p) => p.where.kind === k).length;
    expect(count('PRESENT') + count('OLD_SCREEN') + count('PENDING')).toBe(all.length);
    // These numbers move only when a part changes hands: a sibling PR flips PENDING → PRESENT (and says so here), the cutover moves OLD_SCREEN → PRESENT.
    expect({ PRESENT: count('PRESENT'), OLD_SCREEN: count('OLD_SCREEN'), PENDING: count('PENDING') }).toEqual({ PRESENT: 8, OLD_SCREEN: 18, PENDING: 7 });
  });
});

// ───────────────────────── 2 · PRESENT: draw the editor, find it ─────────────────────────
describe('2 · PRESENT — the simple editor draws it', () => {
  it('every selector is in the drawn editor (the screen with `editor.simple` ON), and every source line is in its component', async () => {
    await drawTheEditor();
    const present = Object.entries(PARITY).flatMap(([id, parts]) => parts.filter((p) => p.where.kind === 'PRESENT').map((p) => ({ id, ...p })));
    expect(present.length).toBeGreaterThan(0);
    for (const { id, where } of present) {
      if (where.kind !== 'PRESENT') continue;
      if ('selector' in where) {
        const found = drawn.querySelector(where.selector);
        expect(found, `${id} · ${where.component} · ${where.selector}`).toBeTruthy();
        if (where.text) expect(found!.textContent, `${id}`).toContain(where.text);
      } else {
        expect(read(where.source.file), `${id} · ${where.component}`).toContain(where.source.needle);
      }
    }
    // P01's description is the page's too
    expect(drawn.textContent).toContain('كل قواعد التأكيد بمكان واحد.');
  });

  it('and the simple editor is on the same page and the same gate as the old one: one mount, one guard', () => {
    expect(read(screenFile).match(/<RulesEditorMount /g)).toHaveLength(1);
    expect(read('src/app/(system)/(shell)/confirmation/rules/page.tsx')).toContain("guardRoute('/confirmation/rules')");
    expect(read(`${EDITOR}/simple/SimpleEditor.tsx`)).toContain("from './sections/OrderSection'");
  });

  it('with the switches OFF none of it is drawn: the old page is the page (and its own test, untouched, pins it)', () => {
    const { container } = render(<ConfirmationRulesScreen lines={LINES} editor={{ simple: false, pro: false }} />);
    expect(container.querySelector('[data-order-section]')).toBeNull();
    expect(container.querySelector('[data-order-block]')).toBeNull();
    expect(container.querySelector('[data-old="center"]')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('قواعد مركز التأكيد');
  });
});

// ───────────────────────── 3 · OLD_SCREEN: it is still drawn there ─────────────────────────
describe('3 · OLD_SCREEN — the old screen still draws what the simple editor does not', () => {
  it('each file exists and still holds the line that mounts it; each says why it is not in the simple editor', () => {
    const olds = Object.entries(PARITY).flatMap(([id, parts]) => parts.filter((p) => p.where.kind === 'OLD_SCREEN').map((p) => ({ id, ...p })));
    expect(olds.length).toBeGreaterThan(0);
    for (const { id, where } of olds) {
      if (where.kind !== 'OLD_SCREEN') continue;
      const file = where.file;
      expect(existsSync(join(ROOT, file)), `${id} · ${file}`).toBe(true);
      expect(read(file), `${id} · ${file} · ${where.needle}`).toContain(where.needle);
      expect(where.reason.length, id).toBeGreaterThan(20);
    }
  });

  it('the old screen draws all of its parts exactly as before: the flow card, the centre, and the centre\'s cards (their own tests are untouched)', () => {
    const center = read(rulesCenter);
    for (const needle of ['<AgentsColumn', '<OwnRulesCard', '<DeskPeopleTable', '<PullOrderEditor', '<PlanEditor', '<ForcedEditor', '<DeferredEditor', '<WinbackRulesSection', '<IssuesEditor', '<ConfirmationRuleEditor', '<CallProofCard', '<QueuePriorityCard', '<QueueModesCard', '<IntakeFilterCard', '<WinbackV2Card', '<LeadsV2Card', '<StoreVersions', '<SaveBar']) expect(center, needle).toContain(needle);
    // the old arrows are still there for the old screen — RE3e changed neither the old editors nor their words (only `DEFAULT_ORDER` is now exported)
    expect(read(`${OLD}/PullOrderEditor.tsx`)).toContain('RiArrowUpSLine');
    expect(read(`${OLD}/AgentsColumn.tsx`)).toContain('قدّم الدور');
  });
});

// ───────────────────────── 4 · PENDING: the stub is still the stub ─────────────────────────
describe('4 · PENDING — a sibling PR delivers it, and this test tells it to flip the part', () => {
  it('each pending part names its owner and a stub that is still a stub; the day the stub is replaced this fails and that PR makes the part PRESENT', () => {
    const pendings = Object.entries(PARITY).flatMap(([id, parts]) => parts.filter((p) => p.where.kind === 'PENDING').map((p) => ({ id, ...p })));
    expect(pendings.length).toBeGreaterThan(0);
    for (const { id, where } of pendings) {
      if (where.kind !== 'PENDING') continue;
      expect(['RE3c', 'RE3d'], id).toContain(where.owner);
      expect(existsSync(join(ROOT, where.stub)), `${id} · ${where.stub}`).toBe(true);
      const text = read(where.stub);
      expect(
        text.match(new RegExp(`^// STUB — replaced whole by ${where.owner}\\b.*$`, 'm')),
        `${id} (${where.what}): ${where.stub} is no longer the ${where.owner} stub — ${where.owner} delivered it. Flip this part to PRESENT with the component and the selector it brought (and update the counts above).`,
      ).not.toBeNull();
    }
  });

  it('the stubs of RE3c and RE3d that this list leans on are exactly the ones the editor imports', () => {
    const simple = read(`${EDITOR}/simple/SimpleEditor.tsx`);
    for (const stub of ['TodaySection', 'PeopleSection', 'ReadOnlyNotice', 'ComposerSection']) expect(simple).toContain(`from './sections/${stub}'`);
  });
});
