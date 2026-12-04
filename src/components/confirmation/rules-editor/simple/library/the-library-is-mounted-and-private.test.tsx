// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { docWith, fakeDoor, freshFake, type FakeState } from '../state/engine.fixture';

let fake: FakeState;
vi.mock('@/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/components/shell/ScreenGuide', () => ({ GuideButton: () => null }));
vi.mock('@/components/confirmation/distribution/ModeIndicatorGate', () => ({ ModeIndicatorGate: () => null }));
vi.mock('@/components/confirmation/rules/AgentFlowCard', () => ({ AgentFlowCard: () => null }));
vi.mock('@/components/confirmation/rules/RulesCenter', () => ({ RulesCenter: () => null }));
vi.mock('@/components/confirmation/rules/RuleSummaryBox', () => ({ RuleSummaryBox: () => null }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: () => undefined, warn: () => undefined, failed: () => undefined }) }));

import { EngineEditorMount } from '../versions/EngineEditorMount';

/**
 * RE3d — the library is in the shell's `library` slot, its roster comes from the engine's own read doors (a name only when the door sent one), and the library's source holds no customer and sends nothing anywhere.
 */
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
const seats = (named: boolean) => [1, 2].map((turn) => ({ id: `a${turn}`, turn, nameAr: named ? `موظفة تجريبية ${turn}` : null, cells: [] }));
const dayTable = (named: boolean) => ({ storeId: 's1', day: '2026-12-04', engine: { enabled: true }, pending: false, canEdit: true, nowMinute: null, rows: [], gaps: [], seats: seats(named) });
const options = { storeId: 's1', fields: [{ key: 'agent.role', noun: 'AGENT', labelAr: 'دور الموظفة', type: 'id', operators: [], source: 'LIVE', options: [{ value: 'role-a', labelAr: 'دور تجريبي' }] }] };
const stubDoors = (named: boolean) =>
  vi.stubGlobal('fetch', (url: string) => (url.includes('/day-table') ? json(dayTable(named)) : url.includes('/options') ? json(options) : Promise.resolve(new Response('{}', { status: 404 }))));

beforeEach(() => {
  // These pin the SIMPLE body: a viewer who may edit opens «محترف» by default (RE4f), so the choice is stored.
  window.localStorage.setItem('zaki.rulesEditor.mode', 'simple');
  fake = freshFake({ document: docWith('r1', 'r2') });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the library in the shell', () => {
  it('is drawn in the library slot with its rail of people and roles — «الموظفة رقم N» when the door sent no name', async () => {
    stubDoors(false);
    const { container } = render(<EngineEditorMount lines={[]} />);
    const slot = await waitFor(() => {
      const el = container.querySelector('[data-slot="library"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    const rail = await waitFor(() => {
      const el = slot.querySelector('[data-roster]') as HTMLElement;
      expect(within(el).getByText('الموظفة رقم 2')).toBeTruthy();
      return el;
    });
    expect(within(rail).getByText('دور تجريبي')).toBeTruthy();
    expect(slot.querySelectorAll('[data-rule-id]')).toHaveLength(2);
    expect(screen.queryByText(/موظفة تجريبية/)).toBeNull();
  });

  it('shows a name only when the door sent one', async () => {
    stubDoors(true);
    const { container } = render(<EngineEditorMount lines={[]} />);
    await waitFor(() => expect(within(container.querySelector('[data-roster]') as HTMLElement).getByText('موظفة تجريبية 1')).toBeTruthy());
  });
});

const DIR = join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'simple', 'library');
const FILES = readdirSync(DIR)
  .filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n))
  .map((n): [string, string] => [n, readFileSync(join(DIR, n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')]);

describe('the library holds no customer and sends nothing', () => {
  it('found its own files', () => expect(FILES.length).toBeGreaterThanOrEqual(6));
  it.each(FILES)('%s reads no customer field, calls no network, no model, no storage, draws no arrow', (_name, code) => {
    expect(code).not.toMatch(/\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|aiChat|WebSocket)\b/);
    expect(code).not.toMatch(/\b(phone|address|customerName|whatsapp|email)\b/i);
    expect(code).not.toMatch(/\bRiArrow/);
    expect(code).not.toMatch(/\bany\b\s*[>,)=;\]]|: any\b|as any\b/);
  });
});
