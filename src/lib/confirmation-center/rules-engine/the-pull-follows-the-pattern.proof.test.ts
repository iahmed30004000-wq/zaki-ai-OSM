import { World, at, minutesBefore, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATTERN_CASES, type OrderSeed } from './pattern-cases';
import { validateEngineDocument, validateRule } from './model';

/**
 * RE6 PROOF — THE PATTERN. The real `POST /api/confirmation/pull` over the replay's strict database in memory, the clock injected. The cases are a TABLE
 * (`pattern-cases.ts`) read by one runner: nothing here is written per case. A pattern that is OFF (the rule, or the engine) deals today's order.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

function seed(w: World, o: OrderSeed): void {
  const createdAt = minutesBefore(w.now, o.ageMin);
  if (o.kind === 'NEW') w.order({ id: o.id, createdAt, ...(o.source && { source: o.source }) });
  else if (o.kind === 'RETRY') w.order({ id: o.id, createdAt, confirmationStatus: 'NO_ANSWER', attempts: 1 });
  else w.order({ id: o.id, createdAt, confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
}

describe('the owner\'s patterns, as a table', () => {
  it('has at least thirty cases', () => expect(PATTERN_CASES.length).toBeGreaterThanOrEqual(30));

  for (const c of PATTERN_CASES) {
    it(`${c.id} — ${c.titleAr}`, async () => {
      if (c.refused !== undefined) {
        const checked = validateRule({ enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, limits: {}, end: null, oneOff: false, ...c.rules[0], nameAr: 'x' });
        expect(checked.ok).toBe(false);
        if (!checked.ok) expect(checked.errorAr).toContain(c.refused);
        return;
      }
      const w = new World(c.agents);
      for (const o of c.orders) seed(w, o);
      const rules = c.rules.map((r) => rule(r.id, r));
      expect(validateEngineDocument({ version: 1, enabled: true, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: [...(c.assigned ?? c.agents)], roleIds: [] })) }).ok).toBe(true);
      w.setEngine(rules, [...(c.assigned ?? c.agents)], c.engine !== false);
      for (const step of c.steps) {
        if ('advance' in step) w.advance(step.advance);
        else if ('goto' in step) w.goto(at(step.goto[0], step.goto[1], step.goto[2]));
        else expect((await w.pull(route, step.pull)).id, `${c.id}: ${step.pull}`).toBe(step.expect);
      }
    });
  }
});

describe('the way back: the rule off, or the engine off, is today\'s pull again', () => {
  it('switching the pattern rule off (or the engine) stops it at once, mid-pattern', async () => {
    const mixed = (w: World) => w.setEngine([rule('p', { then: [{ action: 'PATTERN', pattern: { steps: [{ bucket: 'NO_ANSWER_DUE', length: { kind: 'ORDERS', n: 1 } }, { bucket: 'NEW', length: { kind: 'ORDERS', n: 1 } }] } }] })]);
    const seeded = (): World => {
      const w = new World(['a1']);
      for (const o of [{ id: 'N1', kind: 'NEW', ageMin: 500 }, { id: 'N2', kind: 'NEW', ageMin: 400 }, { id: 'R1', kind: 'RETRY', ageMin: 1300 }] as const) seed(w, o);
      return w;
    };
    const w = seeded();
    mixed(w);
    expect((await w.pull(route, 'a1')).id).toBe('R1');
    w.switchRule('p', false);
    expect((await w.pull(route, 'a1')).id).toBe('N1');
    const e = seeded();
    mixed(e);
    e.switchEngine(false);
    expect((await e.pull(route, 'a1')).id).toBe('N1');
  });

  it('the pull a pattern dealt names its step in the line it writes, and writes no order and no customer field', async () => {
    const w = new World(['a1']);
    seed(w, { id: 'N1', kind: 'NEW', ageMin: 500 });
    w.setEngine([rule('p', { then: [{ action: 'PATTERN', pattern: { steps: [{ bucket: 'NEW', length: { kind: 'ORDERS', n: 1 } }] } }] })]);
    await w.pull(route, 'a1');
    const meta = w.line('N1') as unknown as { engine: { pattern: { rule: string; step: number } } };
    expect(meta.engine.pattern).toEqual({ rule: 'p', step: 0 });
    expect(JSON.stringify(meta)).not.toMatch(/phone|customer|address/i);
  });
});
