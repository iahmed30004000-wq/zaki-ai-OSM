// @vitest-environment jsdom
import { World, at, minutesBefore, pullFrom, rule, COUNTRY } from '@/lib/confirmation-center/rules-engine/pull-proof-world';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { useEffect, useState } from 'react';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import { useEngineEditor, type EngineEditor } from '../../simple/state';
import type { SelectionItem } from '../model';
import { ProPanelsDock } from './ProPanelsDock';

/**
 * PARITY-F G14 / FIX-F2 — THE OWNER'S 4th RULE BUILT BY HAND IN THE PRO EDITOR'S PROPERTIES PANEL:
 * «موظفة X · مرتجع · أقدم من 3 أيام · 20 طلب · بكرا الساعة 2 · الأقدم أول · مرة وحدة».
 * The real chain, the clock injected: real pointer / keyboard events over the real `ProPanelsDock` and `useEngineEditor`; the draft is saved through the real rules door (`PUT …/rules-engine`);
 * it is read back from the door; «افحص موظفة» (`GET …/check`) and the real `POST …/pull` then follow it on its day and not before. `apiJson` is the only seam, bridged to the route handlers
 * over the replay's in-memory database. The panel's «today» is the STORE's day (the world's `startDate`) — never the browser's.
 */

const { store, bridge } = vi.hoisted(() => ({
  store: { companyId: '', id: '' },
  bridge: { call: null as null | ((url: string, init?: { method?: string; body?: string }) => Promise<unknown>) },
}));
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/notification', () => ({ createNotification: async () => 1 }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/jobs/definitions/shared', () => ({ activeStores: async () => [{ id: store.id, companyId: store.companyId, country: COUNTRY }] }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => bridge.call?.(url, init) }));

let pullRoute: () => Promise<Response>;
let door: { GET: () => Promise<Response>; PUT: (r: Request) => Promise<Response>; POST: (r: Request) => Promise<Response> };
let check: (r: Request) => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  door = await import('@/app/api/settings/confirmation-center/rules-engine/route');
  check = (await import('@/app/api/settings/confirmation-center/rules-engine/check/route')).GET;
});
afterAll(() => vi.useRealTimers());
afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
});

const CHECK = '/api/settings/confirmation-center/rules-engine/check?agentId=a1';
const STORE_TODAY = '2026-12-01';
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

/** The store: three returns (received 9 / 5 / 1 days ago), two new orders (the new ones are the OLDEST, so today's base deals «new» first), and a1 on duty. */
function world(canEdit = true): World {
  const w = new World(['a1', 'a2']);
  store.companyId = w.ids.companyId;
  store.id = w.ids.storeId;
  w.setCenter({ winback: { afterDays: 14, reasons: [], discounts: [], returnsAfterDays: 3 } });
  w.switchWinbackRules(true);
  w.switchWinbackPull(true);
  w.returned({ id: 'r-9', returnedDaysAgo: 9 });
  w.returned({ id: 'r-5', returnedDaysAgo: 5 });
  w.returned({ id: 'r-1', returnedDaysAgo: 1 });
  w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 900) });
  w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 700) });
  w.order({ id: 'na-1', createdAt: minutesBefore(w.now, 5000), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'na-2', createdAt: minutesBefore(w.now, 400), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.setEngine(canEdit ? [] : [rule('v1', { then: [pullFrom(['RETURNS'])] })], ['a1'], true);
  for (const day of [1, 2, 3]) for (const a of ['a1', 'a2']) w.checkIn(a, at(0, 30, day));
  bridge.call = async (_url, init) => {
    const method = init?.method ?? 'GET';
    const res = method === 'GET' ? await w.ask(door.GET as never, '/rules-engine') : await w.door(method === 'PUT' ? door.PUT : door.POST, method, JSON.parse(init?.body ?? '{}'));
    if (res.status >= 400) throw Object.assign(new Error(String(res.body.errorAr ?? res.body.error ?? `HTTP ${res.status}`)), { status: res.status, data: res.body });
    return method === 'GET' && !canEdit ? { ...res.body, canEdit: false } : res.body;
  };
  return w;
}

let latest: EngineEditor;
let select: (i: SelectionItem) => void = () => undefined;
function Harness({ today = STORE_TODAY }: { today?: string }) {
  const editor = useEngineEditor();
  const [selection, setSelection] = useState<SelectionItem[]>([]);
  useEffect(() => {
    latest = editor;
    select = (i) => setSelection([i]);
  });
  return <ProPanelsDock editor={editor} selection={selection} onSelect={(i) => setSelection([i])} storage={memory()} today={today} />;
}

/** The first thing the owner has on the canvas: a rule for a1 (what drawing makes — a bucket, a weekday, a window). The panel does everything after that. */
const drawn = (id: string, bucket: 'NEW' | 'RETURNS' | 'NO_ANSWER_DUE'): { rule: Rule; assignment: { userIds: string[]; roleIds: string[] } } => ({
  rule: { id, nameAr: 'قاعدة مرسومة', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [0], window: { from: '09:00', to: '17:00' } } }, filters: null, then: [{ action: 'PULL', buckets: [bucket] }], limits: {}, end: null, oneOff: false },
  assignment: { userIds: ['a1'], roleIds: [] },
});

async function mount(id: string, bucket: 'NEW' | 'RETURNS' | 'NO_ANSWER_DUE', today?: string) {
  const user = userEvent.setup({ delay: null });
  render(<Harness today={today} />);
  await waitFor(() => expect(latest?.load.status).toBe('ready'));
  await waitFor(() => expect(document.querySelector('[data-dock]')).toBeTruthy());
  act(() => {
    const res = latest.apply({ kind: 'SAVE_RULE', ...drawn(id, bucket) });
    expect(res).toMatchObject({ ok: true });
  });
  act(() => select({ kind: 'RULE', id }));
  await waitFor(() => expect(document.querySelector(`[data-props="RULE"][data-rule="${id}"]`)).toBeTruthy());
  return user;
}
const section = (title: string) => document.querySelector<HTMLElement>(`[data-prop-section="${title}"]`) as HTMLElement;
const inSection = (title: string) => within(section(title));
const draftRule = (id: string) => latest.draft?.rules.find((r) => r.id === id) as Rule;
const storedRule = async (w: World, id: string): Promise<Rule> => {
  const answer = await w.ask(door.GET as never, '/rules-engine');
  return ((answer.body.rulesEngine as { document: { rules: Rule[] } }).document.rules.find((r) => r.id === id)) as Rule;
};
const settle = (w: World) => w.advance(1); // the engine's caches live thirty seconds

/** Every part of the rule, one hand-made edit at a time, in the panel. */
async function buildFourthRule(user: ReturnType<typeof userEvent.setup>) {
  await user.click(inSection('شو بتسحب').getByRole('button', { name: 'المرتجع' }));
  await user.click(inSection('شو بتسحب').getByRole('button', { name: 'الجديد' }));
  await user.click(inSection('الأوقات والأيام').getByRole('button', { name: 'بكرا' }));
  const hour = inSection('الأوقات والأيام').getByLabelText('الساعة') as HTMLInputElement;
  fireEvent.change(hour, { target: { value: '14:00' } });
  await user.type(hour, '{Enter}');
  await user.click(inSection('بس الطلبات اللي').getByRole('button', { name: '+ عمر الطلب' }));
  await user.type(inSection('بس الطلبات اللي').getByLabelText('عمر الطلب — كم يوم'), '3');
  await user.selectOptions(inSection('الترتيب').getByLabelText('أضف قطعة ترتيب'), 'OLDEST');
  await user.type(inSection('حصة').getByLabelText('حصة «المرتجع»'), '20');
  await user.clear(inSection('الاسم').getByLabelText('اسم القاعدة'));
  await user.type(inSection('الاسم').getByLabelText('اسم القاعدة'), 'مرتجع قديم — بكرا ٢{Enter}');
}

describe('the 4th rule, built by hand in the pro properties panel', () => {
  it('every part lands in the draft; the door keeps it; «افحص موظفة» and the real pull follow it on its day, in the store’s calendar', async () => {
    const w = world();
    const user = await mount('r4', 'NEW');
    await buildFourthRule(user);

    expect(draftRule('r4')).toMatchObject({
      nameAr: 'مرتجع قديم — بكرا ٢',
      when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-02', at: '14:00' } },
      filters: { op: 'AND', items: [{ field: 'order.age', operator: 'gte', value: 3 * 1440 }] },
      limits: { perBucket: { RETURNS: 20 } },
      then: [{ action: 'PULL', buckets: ['RETURNS'], stack: { none: false, pieces: [{ piece: 'OLDEST', on: true }] } }],
    });
    expect(latest.draft?.assignments.find((a) => a.ruleId === 'r4')).toMatchObject({ userIds: ['a1'] });

    // saved through the same door the save bar uses, then read back FROM THE DOOR (not from the draft)
    await act(async () => void (await latest.save('NOW')));
    expect(latest.error).toBeNull();
    expect(await storedRule(w, 'r4')).toMatchObject({
      when: { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-02', at: '14:00' } },
      filters: { items: [{ field: 'order.age', operator: 'gte', value: 4320 }] },
      limits: { perBucket: { RETURNS: 20 } },
      then: [{ action: 'PULL', buckets: ['RETURNS'], stack: { pieces: [{ piece: 'OLDEST' }] } }],
    });

    settle(w);
    // today (1 Dec): not its day — «افحص موظفة» says the base, and the real pull deals the oldest «new»
    expect((await w.ask(check, CHECK)).body).toMatchObject({ pullFrom: 'NEW' });
    expect((await w.pull(pullRoute, 'a1')).id).toBe('new-1');
    // tomorrow at 14:05: its day and hour — the check names the rule, RETURNS, her quota of 20 and the age filter (the check does not count the win-back baskets: `pullFrom` stays null for them), and the pull deals the oldest return older than 3 days, then the next, then nothing else (r-1 is too young)
    w.goto(at(14, 5, 2));
    const told = await w.ask(check, CHECK);
    expect(told.body).toMatchObject({ engineDeals: true, stops: [] });
    expect(told.body).toMatchObject({ buckets: [{ bucket: 'RETURNS', quotaLeft: 20, filter: { items: [{ field: 'order.age', operator: 'gte', value: 4320 }] } }], decidedBy: [{ ruleId: 'r4' }] });
    const dealt = [(await w.pull(pullRoute, 'a1')).id, (await w.pull(pullRoute, 'a1')).id, (await w.pull(pullRoute, 'a1')).id];
    expect(dealt).toEqual(['r-9', 'r-5', null]);
    expect(w.line('r-9')).toMatchObject({ why: 'WINBACK_RETURN', engine: { bucket: 'RETURNS', rules: ['r4'] } });
    // the day after: the one-off day is over — the base again
    w.goto(at(14, 5, 3));
    expect((await w.ask(check, CHECK)).body).toMatchObject({ pullFrom: 'NEW' });
    expect(w.faults).toEqual([]);
  });

  it('«بكرا» is tomorrow in the STORE’s day the panel is given, not the browser’s', async () => {
    world();
    const user = await mount('r4', 'RETURNS', '2026-12-05'); // the browser's clock says 1 December
    await user.click(inSection('الأوقات والأيام').getByRole('button', { name: 'بكرا' }));
    expect(draftRule('r4').when).toMatchObject({ schedule: { kind: 'ONCE', date: '2026-12-06' } });
  });

  it('an ordinary bucket works in the same panel: «لا رد» with a quota per day, an age, the oldest first — the pull follows it', async () => {
    const w = world();
    const user = await mount('r5', 'NO_ANSWER_DUE');
    await user.click(inSection('الأوقات والأيام').getByRole('button', { name: 'كل يوم' }));
    await user.click(inSection('بس الطلبات اللي').getByRole('button', { name: '+ عمر الطلب' }));
    await user.type(inSection('بس الطلبات اللي').getByLabelText('عمر الطلب — كم يوم'), '1');
    await user.selectOptions(inSection('الترتيب').getByLabelText('أضف قطعة ترتيب'), 'OLDEST');
    await user.type(inSection('حصة').getByLabelText('حصة باليوم'), '1');
    expect(draftRule('r5')).toMatchObject({
      when: { schedule: { kind: 'RECURRING', weekdays: [] } },
      filters: { items: [{ field: 'order.age', operator: 'gte', value: 1440 }] },
      limits: { perDay: 1 },
    });
    await act(async () => void (await latest.save('NOW')));
    expect(latest.error).toBeNull();
    settle(w);
    // the one «no answer» order older than a day goes through the rule (na-1 is 3½ days old; na-2 is not a day old), then her day's quota of one is spent
    expect((await w.pull(pullRoute, 'a1')).id).toBe('na-1');
    expect((await w.ask(check, CHECK)).body).not.toMatchObject({ pullFrom: 'NO_ANSWER_DUE' });
  });

  it('a refusal is the engine’s own sentence, in the same place the dock says every refusal', async () => {
    world();
    const user = await mount('r4', 'RETURNS');
    await user.click(inSection('الأوقات والأيام').getByRole('button', { name: 'بكرا' }));
    fireEvent.change(inSection('الأوقات والأيام').getByLabelText('تاريخ القاعدة'), { target: { value: '' } });
    expect(document.querySelector('[data-dock-refusal]')?.textContent).not.toBe('');
    expect(document.querySelector('[data-dock-refusal]')).toBeTruthy();
    expect(draftRule('r4').when).toMatchObject({ schedule: { kind: 'ONCE', date: '2026-12-02' } });
  });

  it('a viewer who may not edit sees the rule’s parts as text and no working control', async () => {
    world(false);
    const user = userEvent.setup({ delay: null });
    render(<Harness />);
    await waitFor(() => expect(latest?.load.status).toBe('ready'));
    act(() => select({ kind: 'RULE', id: 'v1' }));
    await waitFor(() => expect(document.querySelector('[data-props="RULE"][data-rule="v1"]')).toBeTruthy());
    expect(latest.canEdit).toBe(false);
    void user;
    expect(document.querySelector('[data-prop-filters] input')).toBeNull();
    expect(document.querySelector('[data-prop-quotas] input')).toBeNull();
    expect(document.querySelector('[aria-label="أضف قطعة ترتيب"]')).toBeNull();
  });
});
