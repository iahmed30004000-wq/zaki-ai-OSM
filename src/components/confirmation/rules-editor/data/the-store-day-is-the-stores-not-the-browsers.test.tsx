// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';
import { fakeDoor, freshFake, type FakeState } from '../simple/state/engine.fixture';
import { useEngineEditor, type EngineEditor } from '../simple/state';
import { RuleBuilderCard } from '../simple/builder/RuleBuilderCard';
import type { OptionsAnswer } from './types';
import { localToday, storeToday } from './today';

let fake: FakeState;
let tap: EngineEditor;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));

/**
 * ═══════════════════════════════════════════════════════════════════════
 * FIX-F1 · G23 — «بكرا» comes from the STORE'S day, not the viewer's browser clock.
 * DEFINITION OF DONE it pins: with the browser in UTC at 22:30 (= 01:30 of the NEXT day in Amman) the simple builder writes «بكرا» as the day after the store's today · at 00:30 UTC (03:30, same day) it does not jump ·
 * the library and the builder read ONE function (`storeToday`), the same day the pro canvas starts from (`momentOf`, `world.startDate`) · with no timezone yet it falls back to the browser's day.
 * ═══════════════════════════════════════════════════════════════════════
 */
const AMMAN = 'Asia/Amman';
const LATE = Date.parse('2026-12-04T22:30:00.000Z'); // 2026-12-05 01:30 in Amman
const EARLY = Date.parse('2026-12-05T00:30:00.000Z'); // 2026-12-05 03:30 in Amman

describe('storeToday — the one function', () => {
  it('is the store’s local day, the very day the pro canvas starts from', () => {
    expect(storeToday(LATE, AMMAN)).toBe('2026-12-05');
    expect(storeToday(EARLY, AMMAN)).toBe('2026-12-05');
    expect(storeToday(Date.parse('2026-12-04T20:59:00.000Z'), AMMAN)).toBe('2026-12-04');
    for (const at of [LATE, EARLY]) expect(storeToday(at, AMMAN)).toBe(momentOf(new Date(at), AMMAN).date);
  });
  it('without a timezone it is the browser’s own day', () => {
    expect(storeToday(LATE)).toBe(localToday(new Date(LATE)));
  });
});

const options = (timezone: string): OptionsAnswer => ({ storeId: 's1', timezone, fields: [] });
function Harness({ now, tz }: { now: number; tz: string }) {
  const editor = useEngineEditor();
  useEffect(() => {
    tap = editor;
  });
  return editor.load.status === 'ready' ? <RuleBuilderCard editor={editor} options={options(tz)} makeId={() => 'rule-a'} now={() => now} /> : null;
}
beforeEach(() => {
  fake = freshFake();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function tomorrowRule(now: number): Promise<Rule | undefined> {
  // The editor's own save check (`clientContext(new Date())`) reads the system clock: a one-off dated «tomorrow» is refused once the REAL today has passed it.
  // Pin only `Date` (timers stay real for waitFor) to the same instant the builder is given, so the test never depends on the day it runs.
  vi.useFakeTimers({ toFake: ['Date'], now });
  const { container } = render(<Harness now={now} tz={AMMAN} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  fireEvent.change(screen.getByLabelText('اسم القاعدة'), { target: { value: 'بكرا' } });
  fireEvent.click(container.querySelector('[data-bucket="NEW"]') as HTMLElement);
  fireEvent.click(container.querySelector('[data-schedule="TOMORROW"]') as HTMLElement);
  fireEvent.click(screen.getByRole('button', { name: 'احفظ القاعدة' }));
  return tap.draft?.rules.find((r) => r.id === 'rule-a');
}

describe('the simple builder’s «بكرا»', () => {
  it('at 22:30 UTC (already tomorrow in Amman) it is the day after the store’s today', async () => {
    expect((await tomorrowRule(LATE))?.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-06' } });
  });
  it('at 00:30 UTC (03:30 in Amman, the same day) it is the same answer', async () => {
    expect((await tomorrowRule(EARLY))?.when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-06' } });
  });
});
