// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { NEUTRAL_QUEUE } from '@/lib/confirmation-center/rules-engine/segments';
import { fakeDoor, freshFake, type FakeState } from '../../simple/state/engine.fixture';
import type { EngineEditor } from '../../simple/state';
import { BASE, SEATS, START, THREE } from '../canvas/canvas.fixture';
import { INITIAL_VIEW } from '../model';
import { geoOf } from '../canvas/viewport-bridge';
import { weekLayoutOf } from '../canvas/world';
import { PHONE_QUERY } from '../ProEditor';
import type { WorldAnswer } from './types';

let fake: FakeState;
let tap: EngineEditor;
let worldNow: WorldAnswer;
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('../../simple/state', async (original) => {
  const real = await original<typeof import('../../simple/state')>();
  return { ...real, useEngineEditor: () => (tap = real.useEngineEditor()) };
});
// `next/dynamic` code-splits in the build; in a test the same loader is a lazy component.
vi.mock('next/dynamic', () => ({
  default: (load: () => Promise<React.ComponentType<Record<string, unknown>>>) => {
    const Lazy = React.lazy(() => load().then((C) => ({ default: C })));
    return (props: Record<string, unknown>) => (
      <React.Suspense fallback={null}>
        <Lazy {...props} />
      </React.Suspense>
    );
  },
}));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => <section data-hosted="rules-center" /> }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: () => undefined, warn: () => undefined, failed: () => undefined }) }));

import { EngineEditorMount } from '../../simple/versions/EngineEditorMount';
import { EDITOR_MODE_STORAGE_KEY } from '../../shell/mode';

/**
 * RE4f — THE PRO EDITOR AS THE PAGE MOUNTS IT: the real `EngineEditorMount` (the shell, ONE `useEngineEditor`, the lazy `ProEditorMount`) against an in-memory engine door and stubbed read doors. Pinned: composition from the real
 * state · one selection across canvas / panels · a canvas edit reaches the save bar and the history, and undo reverts it · the library assigns · the mode default matrix · read-only has no edit affordance · names only with
 * `users.view` · the phone composition · the settings drawer keeps the old cards · no customer field in the files.
 * Geometry in jsdom: the canvas is 960 px wide, the plot 864 px over seven days (`X(day, minute)`, `Y(lane)`), as in the canvas tests.
 */
const OWNER: WorldAnswer = { storeId: 's1', viewerId: 'viewer-1', canEdit: true, seesNames: false, timezone: 'UTC', startDate: START, nowMinute: 600, seats: SEATS, names: null, base: BASE, queue: NEUTRAL_QUEUE, runs: {}, counters: {} };
const NAMES = Object.fromEntries(SEATS.map((s, i) => [s.id, `موظفة تجريبية ${i + 1}`]));
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const dayTable = () => ({
  storeId: 's1', day: START, engine: { enabled: true }, pending: false, canEdit: true, nowMinute: 600, rows: [{ from: 0, to: 1440 }], gaps: [],
  seats: SEATS.map((s, i) => ({ id: s.id, turn: i + 1, nameAr: null, cells: [{ working: true, buckets: ['NEW'], pullFrom: 'NEW', quotaLeft: {}, caps: {}, wonBy: [], whyAr: [] }] })),
});
const options = { storeId: 's1', fields: [{ key: 'agent.role', noun: 'AGENT', labelAr: 'الدور', type: 'ENUM', operators: [], source: 'LIVE', options: [{ value: 'role-a', labelAr: 'دور تجريبي' }] }] };
const fetched: string[] = [];

beforeEach(() => {
  fake = freshFake({ document: THREE });
  worldNow = OWNER;
  fetched.length = 0;
  window.localStorage.clear();
  vi.stubGlobal('fetch', (url: string) => {
    fetched.push(url);
    if (url.includes('/rules-engine/world')) return json(worldNow);
    if (url.includes('/day-table')) return json(dayTable());
    if (url.includes('/options')) return json(options);
    return json({}, 404);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mountPage = async (stored?: string) => {
  if (stored) window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, stored);
  const view = render(<EngineEditorMount lines={[]} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return view;
};
const mountPro = async (stored?: string) => {
  const view = await mountPage(stored);
  await waitFor(() => expect(view.container.querySelector('[data-plot]')).not.toBeNull());
  return view;
};

const GEO = geoOf(INITIAL_VIEW.viewport, weekLayoutOf(THREE, { seats: SEATS, base: BASE, startDate: START, timezone: 'UTC' }, 'WEEK').world, { width: 864, height: 200 });
const X = (day: number, minute: number) => (day * 1440 + minute - GEO.x) * GEO.zoomX;
const Y = (lane: number) => (lane * 48 + 24 - GEO.y) * GEO.zoomY;
const pointer = (p: { x: number; y: number }) => ({ clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse' });
const click = (plot: HTMLElement, p: { x: number; y: number }) => {
  fireEvent.pointerDown(plot, pointer(p));
  fireEvent.pointerUp(plot, pointer(p));
};
const drag = (plot: HTMLElement, from: { x: number; y: number }, to: { x: number; y: number }) => {
  fireEvent.pointerDown(plot, pointer(from));
  fireEvent.pointerMove(plot, pointer({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }));
  fireEvent.pointerMove(plot, pointer(to));
  fireEvent.pointerUp(plot, pointer(to));
};
const windowOf = (d: EngineDocument | null, id: string): string => {
  const r = d?.rules.find((x) => x.id === id);
  return r && r.when.kind === 'SCHEDULE' && 'window' in r.when.schedule && r.when.schedule.window ? `${r.when.schedule.window.from}-${r.when.schedule.window.to}` : 'none';
};
const usersOf = (id: string): string[] => tap.draft?.assignments.find((a) => a.ruleId === id)?.userIds ?? [];

describe('the composition, from the real state', () => {
  it('the owner with no stored choice opens «محترف»: the canvas draws the seeded week, the dock, the minimap, the zoom field, the workspaces menu, the settings drawer — and the world door was asked once', async () => {
    const { container } = await mountPro();
    expect(container.querySelector('[data-pro-mount]')).not.toBeNull();
    expect(new Set([...container.querySelectorAll<HTMLElement>('[data-block]')].map((b) => b.dataset.rule))).toEqual(new Set(['r1', 'r2', 'r3']));
    expect(container.querySelectorAll('[data-lane]').length).toBeGreaterThanOrEqual(4);
    const keys = [...container.querySelectorAll<HTMLElement>('[data-block]')].map((b) => b.dataset.block);
    expect(new Set(keys).size, keys.join(' ')).toBe(keys.length);
    expect(container.querySelector('[data-pro-dock]')).not.toBeNull();
    expect(container.querySelector('[data-view="minimap"]')).not.toBeNull();
    expect(container.querySelectorAll('.zre-pm-bar').length, 'the minimap draws the week’s layers').toBeGreaterThan(0);
    expect(container.querySelector('[data-view="zoom-field"]')).not.toBeNull();
    expect(container.querySelector('[data-view="workspace-menu"]')).not.toBeNull();
    expect(container.querySelector('[data-store-settings]')).not.toBeNull();
    expect(container.querySelector('[data-hosted="rules-center"]')).toBeNull();
    expect(fetched.filter((u) => u.includes('/rules-engine/world'))).toHaveLength(1);
    // The dock is the built-in «افتراضي» layout: the inspector, the layers and the conflicts open.
    expect(screen.getByRole('region', { name: 'الطبقات' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'التعارضات' })).toBeTruthy();
  });

  it('the workspaces menu applies a built-in layout through the view state: «مراجعة التعارضات» opens the coverage heatmap', async () => {
    const { container } = await mountPro();
    expect(container.querySelector('[data-view="coverage-heatmap"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /مساحة عمل/ }));
    fireEvent.click(container.querySelector('[data-workspace="conflicts"] .zre-pm-ws-item') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-view="coverage-heatmap"]')).not.toBeNull());
  });

  it('the workspace is kept under the viewer’s OWN key in the browser', async () => {
    const { container } = await mountPro();
    fireEvent.click(screen.getByRole('button', { name: /مساحة عمل/ }));
    fireEvent.click(container.querySelector('[data-workspace="week"] .zre-pm-ws-item') as HTMLElement);
    await waitFor(() => expect(Object.keys(window.localStorage).some((k) => k.endsWith('.viewer-1'))).toBe(true));
  });

  it('settings: «إعدادات المتجر العامة» mounts the old cards only when opened', async () => {
    const { container } = await mountPro();
    fireEvent.click(within(container.querySelector('[data-store-settings]') as HTMLElement).getByRole('button', { name: /إعدادات المتجر العامة/ }));
    expect(container.querySelectorAll('[data-hosted="rules-center"]')).toHaveLength(1);
  });
});

describe('ONE selection across the canvas, the panels and the minimap', () => {
  it('a click on a block selects its rule in the inspector and the layers; picking a layer row selects the block on the canvas', async () => {
    const { container } = await mountPro();
    const plot = container.querySelector<HTMLElement>('[data-plot]') as HTMLElement;
    click(plot, { x: X(0, 720), y: Y(0) });
    await waitFor(() => expect(container.querySelector('[data-props="RULE"]')?.getAttribute('data-rule')).toBe('r1'));
    expect(container.querySelector('[data-layer-row="r1"]')?.hasAttribute('data-selected')).toBe(true);
    expect(container.querySelector('[data-layer-row="r2"]')?.hasAttribute('data-selected')).toBe(false);
    const row = container.querySelector('[data-layer-row="r2"]') as HTMLElement;
    fireEvent.click(within(row).getByText('قاعدة r2'));
    await waitFor(() => expect(container.querySelector('[data-props="RULE"]')?.getAttribute('data-rule')).toBe('r2'));
    expect(container.querySelector('[data-block][data-rule="r2"][data-selected]')).not.toBeNull();
    expect(container.querySelector('[data-block][data-rule="r1"][data-selected]')).toBeNull();
  });

  it('the minimap and the canvas read ONE viewport: the zoom field’s 200% narrows the rectangle the minimap shows', async () => {
    const { container } = await mountPro();
    const width = () => Number(container.querySelector('[data-viewport]')?.getAttribute('width'));
    const before = width();
    const field = container.querySelector('[data-view="zoom-field"] input') as HTMLInputElement;
    fireEvent.change(field, { target: { value: '200' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(width()).toBeLessThan(before));
  });
});

describe('an edit on the canvas', () => {
  it('reaches the save bar and the history, and Ctrl+Z reverts it (the bar goes away)', async () => {
    const { container } = await mountPro();
    expect(container.querySelector('[data-engine-save-bar]')).toBeNull();
    const steps = tap.history?.entries.length ?? 0;
    fireEvent.keyDown(container.querySelector('[data-pro-editor]') as HTMLElement, { key: 'm' });
    drag(container.querySelector<HTMLElement>('[data-plot]') as HTMLElement, { x: X(0, 720), y: Y(0) }, { x: X(0, 781), y: Y(0) });
    await waitFor(() => expect(windowOf(tap.draft, 'r1')).toBe('10:00-14:00'));
    expect(tap.history?.entries.length).toBe(steps + 1);
    expect(tap.dirty).toBe(true);
    await waitFor(() => expect(container.querySelector('[data-engine-save-bar]')).not.toBeNull());
    act(() => {
      fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    });
    await waitFor(() => expect(windowOf(tap.draft, 'r1')).toBe('09:00-13:00'));
    expect(tap.dirty).toBe(false);
    await waitFor(() => expect(container.querySelector('[data-engine-save-bar]')).toBeNull());
  });

  it('the history panel lists it', async () => {
    const { container } = await mountPro();
    fireEvent.keyDown(container.querySelector('[data-pro-editor]') as HTMLElement, { key: 'm' });
    drag(container.querySelector<HTMLElement>('[data-plot]') as HTMLElement, { x: X(0, 720), y: Y(0) }, { x: X(0, 781), y: Y(0) });
    await waitFor(() => expect(tap.dirty).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'افتح لوحة السجل' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'السجل' })).toBeTruthy());
  });
});

describe('the library panel («المكتبة»)', () => {
  it('a girl dragged (by keyboard) onto a saved rule assigns her through the editor’s `apply` — undoable like any edit', async () => {
    const { container } = await mountPro();
    fireEvent.click(screen.getByRole('button', { name: 'افتح لوحة المكتبة' }));
    await waitFor(() => expect(container.querySelector('[data-roster]')).not.toBeNull());
    await waitFor(() => expect(within(container.querySelector('[data-roster]') as HTMLElement).getAllByRole('button').length).toBeGreaterThan(0));
    const chip = within(container.querySelector('[data-roster]') as HTMLElement).getAllByRole('button', { name: /^الموظفة رقم 4،/ })[0];
    fireEvent.keyDown(chip, { key: 'Enter' });
    fireEvent.keyDown(chip, { key: 'ArrowDown' });
    fireEvent.keyDown(chip, { key: 'Enter' });
    await waitFor(() => expect(usersOf('r2')).toContain('u4'));
    expect(tap.dirty).toBe(true);
    act(() => {
      fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    });
    await waitFor(() => expect(usersOf('r2')).not.toContain('u4'));
  });
});

describe('the mode default, through the page', () => {
  it('the owner with a stored «بسيط» gets the simple body (the builder, no pro canvas)', async () => {
    const { container } = await mountPage('simple');
    await waitFor(() => expect(container.querySelector('[data-slot="builderCard"]')).not.toBeNull());
    expect(container.querySelector('[data-pro-editor]')).toBeNull();
  });

  it('a supervisor without `rules_edit` and no stored choice opens «بسيط» (read-only): no builder, no pro canvas', async () => {
    fake = freshFake({ document: THREE, canEdit: false });
    worldNow = { ...OWNER, canEdit: false };
    const { container } = await mountPage();
    await waitFor(() => expect(tap.snapshot).not.toBeNull());
    expect(container.querySelector('[data-pro-editor]')).toBeNull();
    expect(container.querySelector('[data-slot="builderCard"]')).toBeNull();
    expect(container.querySelector('[data-hosted="rules-center"]')).not.toBeNull();
  });

  it('the header toggle draws both options and flips the page both ways', async () => {
    const { container } = await mountPro();
    const group = screen.getByRole('radiogroup', { name: 'وضع المحرر' });
    fireEvent.click(within(group).getByRole('radio', { name: 'بسيط' }));
    // F-15b (A-040): the pro body she left is kept mounted and only hidden.
    await waitFor(() => expect(container.querySelector('[data-pro-editor]')?.closest('[hidden]')).toBeTruthy());
    fireEvent.click(within(group).getByRole('radio', { name: 'محترف' }));
    await waitFor(() => expect(container.querySelector('[data-plot]')).not.toBeNull());
  });
});

describe('a viewer who may not edit', () => {
  it('(stored «محترف») sees the canvas and the dock with NO edit affordance anywhere: no editing tool, no grip, no save bar, and the editor refuses', async () => {
    const owner = await mountPro();
    const ownerTools = owner.container.querySelectorAll('[data-tool]').length;
    cleanup();
    fake = freshFake({ document: THREE, canEdit: false });
    worldNow = { ...OWNER, canEdit: false };
    const { container } = await mountPro('pro');
    expect(container.querySelector('[data-pro-editor]')?.hasAttribute('data-read-only')).toBe(true);
    expect(container.querySelectorAll('[data-tool]').length).toBeLessThan(ownerTools);
    fireEvent.keyDown(container.querySelector('[data-pro-editor]') as HTMLElement, { key: 'm' });
    expect(container.querySelectorAll('[data-grip]')).toHaveLength(0);
    drag(container.querySelector<HTMLElement>('[data-plot]') as HTMLElement, { x: X(0, 720), y: Y(0) }, { x: X(0, 781), y: Y(0) });
    expect(tap.dirty).toBe(false);
    expect(container.querySelector('[data-engine-save-bar]')).toBeNull();
    expect(tap.apply({ kind: 'SWITCH_RULE', ruleId: 'r1', enabled: false }).ok).toBe(false);
  });
});

describe('names, only with users.view', () => {
  it('without it every lane says «الموظفة رقم N» — even if a name were somehow in the answer', async () => {
    worldNow = { ...OWNER, seesNames: false, names: NAMES };
    const { container } = await mountPro();
    const lane = container.querySelector('[data-lane="u1"]') as HTMLElement;
    expect(lane.textContent).toContain('الموظفة رقم 1');
    expect(container.textContent).not.toContain('موظفة تجريبية 1');
  });
  it('with it the lanes carry the names the door sent', async () => {
    worldNow = { ...OWNER, seesNames: true, names: NAMES };
    const { container } = await mountPro();
    expect((container.querySelector('[data-lane="u1"]') as HTMLElement).textContent).toContain('موظفة تجريبية 1');
  });
});

describe('the phone (390)', () => {
  it('draws the stacked list, no rail and the dock as tabs and one sheet — the same data, the same save path', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === PHONE_QUERY || /max-width/.test(q), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    // PH1: a phone with no stored choice opens «بسيط»; this one chose «محترف» (a stored choice always wins), so it is the pro editor on a phone that is drawn.
    window.localStorage.setItem('zaki.rulesEditor.mode', 'pro');
    const { container } = await mountPage();
    await waitFor(() => expect(container.querySelector('[data-phone-list]')).not.toBeNull());
    expect(container.querySelector('[data-tool-rail]')).toBeNull();
    expect(container.querySelector('[data-plot]')).toBeNull();
    await waitFor(() => expect(container.querySelector('[data-dock-narrow]')).not.toBeNull());
    expect(new Set([...container.querySelectorAll<HTMLElement>('[data-phone-list] [data-rule]')].map((r) => r.dataset.rule))).toEqual(new Set(['r1', 'r2', 'r3']));
  });
});

describe('privacy: no customer field anywhere in what this ships', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const files = readdirSync(join(process.cwd(), 'src/components/confirmation/rules-editor/pro/mount'))
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f))
    .map((f) => `src/components/confirmation/rules-editor/pro/mount/${f}`)
    .concat(['src/app/api/settings/confirmation-center/rules-engine/world/route.ts', 'src/components/confirmation/rules-editor/shell/StoreSettingsDrawer.tsx']);
  it.each(files)('%s reads and sends no customer name, phone, address or order', (file) => {
    const code = strip(readFileSync(join(process.cwd(), file), 'utf8'));
    expect(code, file).not.toMatch(/customer(Name|Phone|Address)|\.(phone|address)\b|order\.(findMany|findFirst)|aiChat|sendBeacon|localStorage\.setItem\(.*customer/i);
  });
  it('the door names a seat only through `names`, which is null without users.view — and the display name is stripped from the seats', () => {
    const route = strip(readFileSync(join(process.cwd(), 'src/app/api/settings/confirmation-center/rules-engine/world/route.ts'), 'utf8'));
    expect(route).toMatch(/const names = seesNames \?/);
    expect(route).toMatch(/nameAr: _name/);
  });
});
