// @vitest-environment jsdom
import React, { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { fakeDoor, freshFake, type FakeState } from '../../simple/state/engine.fixture';

let fake: FakeState;
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => fakeDoor(fake)(url, init) }));

import { useEngineEditor, type EngineEditor } from '../../simple/state';
import type { SelectionItem } from '../model';
import { ProPanelsDock } from './ProPanelsDock';
import { rule, seededDoc } from './world.fixture';

/**
 * FIX-E4 — THE PRO PROPERTIES AUTHOR THE ONE-OFF, through the real `useEngineEditor`. Pinned: the toggle and each kind of end are one `apply` through the form model (the engine's sentence judges) ·
 * for a rule that RUNS, «مدّدها · خلّصها هلق · خليها دايمة» are the door's own verbs and the state is read again · an ended one shows «انتهت» and no buttons · an unsaved draft waits ·
 * a reader sees no working control.
 */
let latest: EngineEditor;
let select: (i: SelectionItem) => void = () => undefined;
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function Harness() {
  const editor = useEngineEditor();
  const [selection, setSelection] = useState<SelectionItem[]>([]);
  useEffect(() => {
    latest = editor;
    select = (i) => setSelection([i]);
  });
  return <ProPanelsDock editor={editor} selection={selection} onSelect={(i) => setSelection([i])} storage={memory()} />;
}

const running: Rule = rule('ro', 'عابرة شغّالة', { oneOff: true, end: { durationMinutes: 120 }, startedAt: '2026-12-04T08:00:00.000Z', then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE'] }] });
const docWith = (...more: Rule[]): EngineDocument => ({ ...seededDoc(), rules: [...seededDoc().rules, ...more] });

async function mount(open: string) {
  const view = render(<Harness />);
  await waitFor(() => expect(latest?.load.status).toBe('ready'));
  await waitFor(() => expect(document.querySelector('[data-dock]')).toBeTruthy());
  act(() => select({ kind: 'RULE', id: open }));
  await waitFor(() => expect(document.querySelector(`[data-props="RULE"][data-rule="${open}"]`)).toBeTruthy());
  return view;
}
const section = () => document.querySelector<HTMLElement>('[data-prop-section="القاعدة العابرة"]') as HTMLElement;
const button = (name: string) => within(section()).getByRole('button', { name }) as HTMLButtonElement;
const draftRule = (id: string) => latest.draft?.rules.find((r) => r.id === id);
const press = (el: Element) => act(async () => void fireEvent.click(el));
const putCalls = () => fake.calls.filter((c) => c.method === 'PUT').map((c) => (c.body as { change: { kind: string } }).change);

beforeEach(() => {
  fake = freshFake({ document: docWith(running) });
});
afterEach(cleanup);

describe('authoring in the properties', () => {
  it('«عابرة» on a plain rule starts from a valid duration; each kind of end is one apply and the draft shows it', async () => {
    await mount('ra');
    await press(button('عابرة'));
    expect(draftRule('ra')).toMatchObject({ oneOff: true, end: { durationMinutes: 120 } });
    expect(section().querySelector('[data-end-hint]')?.textContent).toMatch(/من ما تنحفظ/);
    await press(button('بعد عدد طلبات'));
    const count = within(section()).getByLabelText('عدد الطلبات') as HTMLInputElement;
    fireEvent.change(count, { target: { value: '25' } });
    fireEvent.blur(count);
    expect(draftRule('ra')).toMatchObject({ oneOff: true, end: { count: 25 } });
    await press(button('بتاريخ'));
    expect(draftRule('ra')?.end).toEqual({ at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    await press(button('لحد ما…'));
    expect(draftRule('ra')?.end).toEqual({ until: { op: 'AND', items: [{ field: 'queue.count.NEW', operator: 'lte', value: 0 }] } });
    await press(button('عابرة'));
    expect(draftRule('ra')).toMatchObject({ oneOff: false, end: null });
  });

  it('a zero count is refused with the engine’s own sentence and the draft keeps the last good end', async () => {
    await mount('ra');
    await press(button('عابرة'));
    await press(button('بعد عدد طلبات'));
    const count = within(section()).getByLabelText('عدد الطلبات') as HTMLInputElement;
    fireEvent.change(count, { target: { value: '0' } });
    fireEvent.blur(count);
    expect(document.querySelector('[data-dock-refusal]')?.textContent).toContain('العدد من 1 لمليون');
    expect(draftRule('ra')?.end).toEqual({ count: 20 });
  });
});

describe('the three buttons of a running one-off', () => {
  it('«خلّصها هلق» ends it through the door and the properties read the state again', async () => {
    await mount('ro');
    await press(button('خلّصها هلق'));
    await waitFor(() => expect(section().querySelector('[data-one-off-ended]')).toBeTruthy());
    expect(putCalls()).toEqual([{ kind: 'END_ONEOFF', ruleId: 'ro' }]);
    expect(fake.document.rules.find((r) => r.id === 'ro')).toMatchObject({ endReason: 'MANUAL' });
    expect(section().querySelector('[data-oneoff-buttons]')).toBeNull();
  });

  it('«خليها دايمة» stops it being a one-off; «مدّدها» adds minutes', async () => {
    await mount('ro');
    const by = within(section()).getByLabelText('كم دقيقة زيادة') as HTMLInputElement;
    fireEvent.change(by, { target: { value: '60' } });
    await press(button('مدّدها'));
    await waitFor(() => expect(fake.document.rules.find((r) => r.id === 'ro')?.end).toEqual({ durationMinutes: 180 }));
    await press(button('خليها دايمة'));
    await waitFor(() => expect(fake.document.rules.find((r) => r.id === 'ro')).toMatchObject({ oneOff: false, end: null }));
    expect(putCalls().map((c) => c.kind)).toEqual(['EXTEND_ONEOFF', 'KEEP_ONEOFF']);
  });

  it('a refusal of the door is said under the buttons, in its own sentence', async () => {
    fake = freshFake({ document: docWith({ ...running, end: { count: 5 } }) });
    await mount('ro');
    fireEvent.change(within(section()).getByLabelText('كم طلب زيادة'), { target: { value: '5' } });
    // the door says a wrong state in Arabic: a rule that is not a one-off cannot be extended
    fake.document = { ...fake.document, rules: fake.document.rules.map((r) => (r.id === 'ro' ? { ...r, oneOff: false, end: null } : r)) };
    await press(button('مدّدها'));
    await waitFor(() => expect(section().querySelector('[data-oneoff-said]')?.textContent).toBe('هاي مش قاعدة عابرة.'));
  });

  it('an unsaved draft makes them wait (they act on what is stored)', async () => {
    await mount('ro');
    await press(button('عابرة')); // off: a draft edit
    expect(draftRule('ro')?.oneOff).toBe(false);
    expect(section().querySelector('[data-oneoff-buttons]')).toBeNull(); // no longer a one-off in the draft
    await press(button('عابرة'));
    expect(button('خلّصها هلق').disabled).toBe(true);
    expect(button('خليها دايمة').disabled).toBe(true);
    expect(section().textContent).toContain('احفظيها الأول');
  });

  it('an ended one-off shows «انتهت» and offers no button and no end editor', async () => {
    fake = freshFake({ document: docWith({ ...running, endedAt: '2026-12-04T10:00:00.000Z', endReason: 'DURATION' }) });
    await mount('ro');
    expect(section().querySelector('[data-one-off-ended]')?.textContent).toContain('انتهت');
    expect(section().querySelector('[data-oneoff-buttons]')).toBeNull();
    expect(section().querySelector('[data-prop-end]')).toBeNull();
    expect(button('عابرة').disabled).toBe(true);
  });

  it('a reader sees the one-off but no working control', async () => {
    fake = freshFake({ document: docWith(running), canEdit: false });
    await mount('ro');
    expect(button('عابرة').disabled).toBe(true);
    expect(section().querySelector('[data-oneoff-buttons]')).toBeNull();
    for (const b of section().querySelectorAll('button:not(.zre-prop-head)')) expect((b as HTMLButtonElement).disabled).toBe(true);
  });
});
