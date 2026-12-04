// @vitest-environment jsdom
import { World, at, minutesBefore, COUNTRY } from '@/lib/confirmation-center/rules-engine/pull-proof-world';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';
import { pressOneOff, useEngineEditor, type EngineEditor } from '../state';
import { RuleBuilderCard } from './RuleBuilderCard';

/**
 * FIX-E4 PROOF — A ONE-OFF AUTHORED IN THE EDITOR ENDS BY ITSELF. The real chain, with the clock injected: the builder is DRIVEN by its own events (clicks and typing) over the real
 * `useEngineEditor`; its draft is saved through the real rules door (`PUT …/rules-engine`, a whole-document `RESTORE` like the save bar sends); the real `POST …/pull` follows the rule while it
 * runs and returns to the base BY ITSELF when it ends; the real `rules-engine-ends` job writes the end down once; and «خليها دايمة» (the door's own verb, through the editor's client) keeps it.
 * Nothing here talks to the door but the editor's client: `apiJson` is the only seam, and it is bridged to the route handlers over the replay's in-memory database.
 */

const { sink, store, bridge } = vi.hoisted(() => ({
  sink: { audit: [] as Record<string, unknown>[], notices: [] as Record<string, unknown>[] },
  store: { companyId: '', id: '' },
  bridge: { call: null as null | ((url: string, init?: { method?: string; body?: string }) => Promise<unknown>) },
}));
vi.mock('@/lib/audit', () => ({ logAudit: async (row: Record<string, unknown>) => void sink.audit.push(row) }));
vi.mock('@/lib/notification', () => ({ createNotification: async (row: Record<string, unknown>) => (sink.notices.push(row), 1) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/jobs/definitions/shared', () => ({ activeStores: async () => [{ id: store.id, companyId: store.companyId, country: COUNTRY }] }));
vi.mock('@/lib/api-client', () => ({ apiJson: (url: string, init?: { method?: string; body?: string }) => bridge.call?.(url, init) }));

let pullRoute: () => Promise<Response>;
let door: { GET: () => Promise<Response>; PUT: (r: Request) => Promise<Response>; POST: (r: Request) => Promise<Response> };
let job: { run: (ctx: never) => Promise<{ processed: number }> };
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  door = await import('@/app/api/settings/confirmation-center/rules-engine/route');
  job = (await import('@/lib/jobs/definitions/rules-engine-ends')).rulesEngineEnds as never;
});
afterAll(() => vi.useRealTimers());
afterEach(cleanup);
beforeEach(() => {
  sink.audit.length = 0;
  sink.notices.length = 0;
});

type StoredRule = { id: string; oneOff: boolean; end: unknown; startedAt?: string; endedAt?: string; endReason?: string; then: { buckets: string[] }[] };
const stored = (w: World): StoredRule[] =>
  (JSON.parse(w.mem.row('company', w.ids.companyId).settings as string) as { rulesEngine: { stores: Record<string, { current: { rules: StoredRule[] } }> } }).rulesEngine.stores[w.ids.storeId].current.rules;

/** Two girls, orders in «new» (the base deals them first) and in «no answer» (what the one-off pulls from). a1 holds the editor's keys and gets the one-off. */
function world(): World {
  const w = new World(['a1', 'a2']);
  store.companyId = w.ids.companyId;
  store.id = w.ids.storeId;
  w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 900) });
  for (const n of [1, 2, 3]) w.order({ id: `na-${n}`, createdAt: minutesBefore(w.now, 800 - n), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 700) });
  w.setEngine([], ['a1'], true);
  // the editor's one seam to the server: `apiJson`, answered by the real door
  bridge.call = async (_url, init) => {
    const method = init?.method ?? 'GET';
    const res = method === 'GET' ? await w.ask(door.GET as never, '/rules-engine') : await w.door(method === 'PUT' ? door.PUT : door.POST, method, JSON.parse(init?.body ?? '{}'));
    if (res.status >= 400) throw Object.assign(new Error(String(res.body.errorAr ?? res.body.error ?? `HTTP ${res.status}`)), { status: res.status, data: res.body });
    return res.body;
  };
  return w;
}

let tap: EngineEditor;
function Harness({ nowMs }: { nowMs: number }) {
  const editor = useEngineEditor();
  useEffect(() => {
    tap = editor;
  });
  return editor.load.status === 'ready' ? <RuleBuilderCard editor={editor} options={null} makeId={() => 'one-off-ui'} now={() => nowMs} /> : null;
}
const mount = async (w: World) => {
  const utils = render(<Harness nowMs={w.now.getTime()} />);
  await waitFor(() => expect(tap?.load.status).toBe('ready'));
  return utils;
};
const typeIn = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (selector: string, c: HTMLElement) => fireEvent.click(c.querySelector(selector) as HTMLElement);

/** The owner's hands: a name, «لا رد» as the bucket, «عابرة», one kind of end — then the draft is given to a1 and saved through the save bar's own call. */
async function author(w: World, name: string, choose: (c: HTMLElement) => void): Promise<void> {
  const { container } = await mount(w);
  typeIn('اسم القاعدة', name);
  click('[data-bucket="NO_ANSWER_DUE"]', container);
  click('[data-one-off-toggle]', container);
  choose(container);
  fireEvent.click(screen.getByRole('button', { name: 'احفظ القاعدة' }));
  expect(tap.draft?.rules.find((r) => r.id === 'one-off-ui')).toMatchObject({ oneOff: true });
  expect(tap.apply({ kind: 'ASSIGN', ruleId: 'one-off-ui', userIds: ['a1'], roleIds: [] }).ok).toBe(true);
  await act(async () => void (await tap.save('NOW')));
  expect(tap.error).toBeNull();
}
const settle = (w: World) => w.advance(1); // the engine's caches live thirty seconds
const pulled = async (w: World) => (await w.pull(pullRoute, 'a1')).id;

describe('built in the builder, saved through the door: the pull follows it and the base comes back by itself', () => {
  it('«بعد ساعتين»: the duration counts from the save (the door stamps the start); the job writes the end once', async () => {
    const w = world();
    await author(w, 'تصفية لا رد', (c) => {
      click('[data-end-kind="DURATION"]', c); // 2 hours by default
    });
    expect(stored(w).find((r) => r.id === 'one-off-ui')).toMatchObject({ oneOff: true, end: { durationMinutes: 120 }, startedAt: expect.any(String) });
    settle(w);
    expect(await pulled(w)).toBe('na-1'); // running: only «no answer»
    w.advance(130);
    expect(await pulled(w)).toBe('new-1'); // ended: the base is back, nobody undid anything
    expect((await job.run({ now: w.now } as never)).processed).toBe(1);
    expect(stored(w).find((r) => r.id === 'one-off-ui')).toMatchObject({ endedAt: expect.any(String), endReason: 'DURATION' });
    expect(sink.audit.filter((a) => a.action === 'RULES_ENGINE_ONEOFF_ENDED')).toHaveLength(1);
    expect(JSON.stringify(sink.audit)).not.toMatch(/phone|address|fullName/);
  });

  it('«بعد 2 طلب»: two orders go through it, then the base is back', async () => {
    const w = world();
    await author(w, 'طلبين', (c) => {
      click('[data-end-kind="COUNT"]', c);
      typeIn('عدد طلبات العابرة', '2');
    });
    settle(w);
    expect([await pulled(w), await pulled(w)]).toEqual(['na-1', 'na-2']);
    expect(await pulled(w)).toBe('new-1');
    await job.run({ now: w.now } as never);
    expect(stored(w).find((r) => r.id === 'one-off-ui')).toMatchObject({ endReason: 'COUNT' });
  });

  it('«آخر يوم»: the whole day it names still counts, the day after the base is back', async () => {
    const w = world();
    await author(w, 'لحد الأربعاء', (c) => {
      click('[data-end-kind="AT"]', c);
      typeIn('تاريخ النهاية', '2026-12-02');
    });
    settle(w);
    w.goto(at(23, 0, 2));
    expect(await pulled(w)).toBe('na-1');
    w.goto(at(1, 0, 3));
    expect(await pulled(w)).toBe('new-1');
    await job.run({ now: w.now } as never);
    expect(stored(w).find((r) => r.id === 'one-off-ui')).toMatchObject({ endReason: 'AT' });
  });

  it('«لحد ما يفضى طابور لا رد»: the condition ends it when the queue is empty', async () => {
    const w = world();
    await author(w, 'لحد ما يفضى', (c) => {
      click('[data-end-kind="UNTIL"]', c);
      typeIn('شرط النهاية', 'NO_ANSWER_DUE');
    });
    settle(w);
    expect([await pulled(w), await pulled(w), await pulled(w)]).toEqual(['na-1', 'na-2', 'na-3']);
    expect(await pulled(w)).toBe('new-1'); // empty: the condition holds
    await job.run({ now: w.now } as never);
    expect(stored(w).find((r) => r.id === 'one-off-ui')).toMatchObject({ endReason: 'UNTIL' });
  });

  it('«خليها دايمة» (the door verb, through the editor’s client) keeps it past its old end, and the job writes nothing', async () => {
    const w = world();
    await author(w, 'بتصير دايمة', (c) => click('[data-end-kind="DURATION"]', c));
    settle(w);
    w.advance(100);
    await pressOneOff({ kind: 'KEEP_ONEOFF', ruleId: 'one-off-ui' });
    expect(stored(w).find((r) => r.id === 'one-off-ui')).toMatchObject({ oneOff: false, end: null });
    w.advance(500);
    expect(await pulled(w)).toBe('na-1'); // long past the old end: still her rule
    expect((await job.run({ now: w.now } as never)).processed).toBe(0);
  });

  it('a dated schedule written by «بكرا» holds only that day in the real pull', async () => {
    const w = world();
    const { container } = await mount(w);
    typeIn('اسم القاعدة', 'بكرا');
    click('[data-bucket="NO_ANSWER_DUE"]', container);
    click('[data-schedule="TOMORROW"]', container);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القاعدة' }));
    expect(tap.apply({ kind: 'ASSIGN', ruleId: 'one-off-ui', userIds: ['a1'], roleIds: [] }).ok).toBe(true);
    await act(async () => void (await tap.save('NOW')));
    settle(w);
    expect(await pulled(w)).toBe('new-1'); // today: not its day
    w.goto(at(12, 0, 2));
    expect(await pulled(w)).toBe('na-1'); // tomorrow: its day
    w.goto(at(12, 0, 3));
    expect(await pulled(w)).toBe('new-2'); // the day after: the base again
  });
});
