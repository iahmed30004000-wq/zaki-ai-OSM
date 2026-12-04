import { World, at, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOTIFY_DAILY_CAP, NOTIFY_TITLE } from './effects';

/**
 * RE5b PROOF — «بدّل الخطة» · «تأجيل السحب» · «تنبيه». The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected.
 * None of the three writes an order: the plan switch is read by the resolver for one answer, the postponement is a hold on what is dealt to her, the notice goes
 * to her own bell through the notification piece. With the rule off, or the engine off, the pull is today's.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

function seedThree(w: World): void {
  w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
  w.order({ id: 'noans-1', createdAt: minutesBefore(w.now, 500), confirmationStatus: 'NO_ANSWER', attempts: 1 });
  w.order({ id: 'def-1', createdAt: minutesBefore(w.now, 400), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
}

describe('SWITCH_PLAN: a layer that fits turns another plan on for her', () => {
  const rules = () => [
    rule('sw', { then: [{ action: 'SWITCH_PLAN', planId: 'plan-b' }] }),
    rule('a', { then: [pullFrom(['DEFERRED_DUE'])] }),
    rule('b', { then: [pullFrom(['NO_ANSWER_DUE'])] }),
  ];
  const plans = [
    { id: 'plan-a', nameAr: 'أ', enabled: true, ruleIds: ['a'] },
    { id: 'plan-b', nameAr: 'ب', enabled: false, ruleIds: ['b'] },
  ];

  it('the saved plan runs until the switching layer fits; switch it off and the saved plan is back; the engine off is today', async () => {
    const first = async (setup: (w: World) => void): Promise<string | null> => {
      const w = new World(['a1']);
      seedThree(w);
      w.setPlans(plans);
      setup(w);
      return (await w.pull(route, 'a1')).id;
    };
    expect(await first((w) => w.setEngine(rules().filter((r) => r.id !== 'sw')))).toBe('def-1'); // plan A (saved enabled): its rule «a»
    expect(await first((w) => w.setEngine(rules()))).toBe('noans-1'); // «sw» turned plan B on: «b» counts, «a» does not
    expect(await first((w) => { w.setEngine(rules()); w.switchRule('sw', false); })).toBe('def-1'); // switch the layer off: the saved plan is back
    expect(await first((w) => { w.setEngine(rules()); w.switchEngine(false); })).toBe('new-1'); // engine off: today's order
  });

  it('writes no order and no plan: the saved document keeps plan A enabled', async () => {
    const w = new World(['a1']);
    seedThree(w);
    w.setPlans(plans);
    w.setEngine(rules());
    await w.pull(route, 'a1');
    const saved = JSON.parse(w.mem.row('company', w.ids.companyId).settings as string) as { rulesEngine: { stores: Record<string, { current: { plans: { id: string; enabled: boolean }[] } }> } };
    expect(saved.rulesEngine.stores[w.ids.storeId].current.plans.map((p) => [p.id, p.enabled])).toEqual([['plan-a', true], ['plan-b', false]]);
    for (const id of ['new-1', 'noans-1', 'def-1']) expect(w.mem.rows('order').find((o) => o.id === id)?.confirmationStatus).not.toBe('CANCELLED');
  });
});

describe('POSTPONE: the bucket is held for her for N minutes after her last pull from it', () => {
  it('the second pull skips «new» while the hold lasts, takes it after, and with the rule off it is today', async () => {
    const w = new World(['a1', 'a2']);
    seedThree(w);
    w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 300) });
    w.setEngine([rule('hold', { then: [{ action: 'POSTPONE', bucket: 'NEW', minutes: 60 }] })], ['a1']);
    expect((await w.pull(route, 'a1')).id).toBe('new-1');
    expect((await w.pull(route, 'a1')).id).toBe('def-1'); // «new» is held for her: next in today's order is the deferred one
    expect((await w.pull(route, 'a2')).id).toBe('new-2'); // not assigned: not held (today's order)
    w.advance(61);
    w.order({ id: 'new-3', createdAt: minutesBefore(w.now, 100) });
    expect((await w.pull(route, 'a1')).id).toBe('new-3'); // the hold ended: «new» is hers again
  });

  it('the hold ends by the clock: new-2 is dealt after the minutes pass', async () => {
    const w = new World(['a1']);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 300) });
    w.setEngine([rule('hold', { then: [{ action: 'POSTPONE', bucket: 'NEW', minutes: 30 }] })]);
    expect((await w.pull(route, 'a1')).id).toBe('new-1');
    expect((await w.pull(route, 'a1')).id).toBeNull(); // held: nothing else to deal
    w.advance(31);
    expect((await w.pull(route, 'a1')).id).toBe('new-2');
  });

  it('rule off / engine off: the second pull is today\'s, and no order is changed by the hold', async () => {
    const w = new World(['a1']);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 300) });
    w.setEngine([rule('hold', { then: [{ action: 'POSTPONE', bucket: 'NEW', minutes: 30 }] })]);
    await w.pull(route, 'a1');
    w.switchRule('hold', false);
    expect((await w.pull(route, 'a1')).id).toBe('new-2');
    expect(w.mem.rows('order').find((o) => o.id === 'new-2')?.postponedUntil ?? null).toBeNull();
  });
});

describe('NOTIFY: her own bell, the rule\'s text, once a day', () => {
  const TEXT = 'ركّزي على المتأخر اليوم';
  const told = (w: World, user: string) => w.mem.rows('notification').filter((n) => n.userId === user && n.title === NOTIFY_TITLE);

  it('one notice to her alone, none for the unassigned, none twice in a day, one more tomorrow', async () => {
    const w = new World(['a1', 'a2']);
    seedThree(w);
    w.order({ id: 'new-2', createdAt: minutesBefore(w.now, 300) });
    w.setEngine([rule('tell', { blend: 'ADD', then: [{ action: 'NOTIFY', textAr: TEXT }] })], ['a1']);
    await w.pull(route, 'a1');
    await w.pull(route, 'a1');
    await w.pull(route, 'a2');
    expect(told(w, 'a1')).toHaveLength(1);
    expect(told(w, 'a1')[0].message).toBe(TEXT);
    expect(told(w, 'a2')).toHaveLength(0);
    w.goto(at(10, 0, 2));
    await w.pull(route, 'a1');
    expect(told(w, 'a1')).toHaveLength(2);
  });

  it('carries no customer and no order: only the title, the rule\'s text and the alert type', async () => {
    const w = new World(['a1']);
    seedThree(w);
    w.setEngine([rule('tell', { blend: 'ADD', then: [{ action: 'NOTIFY', textAr: TEXT }] })]);
    await w.pull(route, 'a1');
    const [row] = told(w, 'a1');
    expect(row.type).toBe('SYSTEM_ALERT');
    expect(row.message).toBe(TEXT);
    for (const key of ['orderId', 'entityId', 'data', 'metadata']) expect(row[key] ?? null).toBeNull();
    expect(JSON.stringify(row)).not.toMatch(/new-1|noans-1|def-1|N-/);
  });

  it('a day gets at most the cap, however many different texts fit', async () => {
    const w = new World(['a1']);
    seedThree(w);
    w.setEngine(Array.from({ length: NOTIFY_DAILY_CAP + 3 }, (_, i) => rule(`t${i}`, { blend: 'ADD', then: [{ action: 'NOTIFY', textAr: `نص ${i}` }] })));
    await w.pull(route, 'a1');
    expect(told(w, 'a1')).toHaveLength(NOTIFY_DAILY_CAP);
  });

  it('rule off / engine off: no notice at all and the pull is today\'s', async () => {
    const w = new World(['a1']);
    seedThree(w);
    w.setEngine([rule('tell', { blend: 'ADD', then: [{ action: 'NOTIFY', textAr: TEXT }] })]);
    w.switchEngine(false);
    expect((await w.pull(route, 'a1')).id).toBe('new-1');
    w.switchEngine(true);
    w.switchRule('tell', false);
    await w.pull(route, 'a1');
    expect(told(w, 'a1')).toHaveLength(0);
  });
});
