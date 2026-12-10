import { describe, expect, it } from 'vitest';
import type { EngineDocument, Rule } from '../model';
import { DUPLICATE_VERDICTS, TWIN_VALUES, type OrderFacts } from '../registry';
import { momentOf } from '../resolve';
import { decideDuplicates } from './decide';
import { planOf } from './plan';
import { situationOf, stageOf, type OrderShape } from './shape';

/**
 * P4 — properties for ANY owner's orders and ANY verdict (seeded, so a failure replays): whatever the rule says, a plan never cancels an order that was confirmed or shipped, never cancels one a girl is
 * on (she is told), keeps an order that is not cancelled, and gives one answer however the twins came back from the database or the rules were written in the document.
 */

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const NOW = Date.parse('2026-12-01T12:00:00Z');

function order(r: () => number, id: string, minutesAgo: number): OrderShape {
  const stage = pick(r, ['OPEN', 'OPEN', 'CONFIRMED', 'SHIPPED']);
  const nLines = 1 + Math.floor(r() * 3);
  return {
    id, orderNumber: `#${id}`, createdAtMs: NOW - minutesAgo * 60_000,
    confirmationStatus: stage === 'OPEN' ? pick(r, ['NEW', 'NO_ANSWER', 'POSTPONED', 'IN_PROGRESS']) : 'CONFIRMED',
    shippingStatus: stage === 'SHIPPED' ? 'SHIPPED' : 'NOT_READY',
    claimedById: r() < 0.4 ? pick(r, ['g1', 'g2', 'g3']) : null,
    followUpAtMs: r() < 0.3 ? NOW + 3_600_000 : null,
    lines: Array.from({ length: nLines }, (_, i) => ({ productId: `p${1 + ((i + Math.floor(r() * 2)) % 3)}`, quantity: 1 + Math.floor(r() * 4), variant: r() < 0.3 ? pick(r, ['S', 'M']) : null })),
    price: pick(r, [10, 12]), offerId: r() < 0.2 ? 'o1' : null, name: pick(r, ['سامي', 'منى']), address: pick(r, ['دمشق', 'حلب']),
  };
}
const CASES = Array.from({ length: 400 }, (_, i) => {
  const r = rng(i + 1);
  const neo = { ...order(r, 'neo', 0), confirmationStatus: 'NEW', shippingStatus: 'NOT_READY' };
  const twins = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, k) => order(r, `t${k}`, 1 + k * 7 + Math.floor(r() * 5)));
  return { neo, twins, r };
});

describe('a plan, for any verdict and any orders', () => {
  it('cancels only open orders, never one a girl is on, and keeps what it does not cancel', () => {
    for (const { neo, twins } of CASES) {
      for (const verdict of DUPLICATE_VERDICTS) {
        const plan = planOf(verdict, neo, twins);
        const all = new Map([neo, ...twins].map((o) => [o.id, o]));
        for (const id of plan.cancelIds) {
          const o = all.get(id)!;
          expect(stageOf(o), `${verdict}: ${id} is not open`).toBe('OPEN');
          expect(o.claimedById !== null && o.confirmationStatus === 'IN_PROGRESS', `${verdict}: ${id} has a girl on it`).toBe(false);
        }
        if (plan.keepId !== null) {
          expect(all.has(plan.keepId)).toBe(true);
          expect(plan.cancelIds).not.toContain(plan.keepId);
        }
        for (const u of plan.tellUserIds) expect([neo, ...twins].some((o) => o.claimedById === u && o.confirmationStatus === 'IN_PROGRESS')).toBe(true);
        if (plan.handToUserId !== null) expect([neo, ...twins].some((o) => o.claimedById === plan.handToUserId)).toBe(true);
      }
    }
  });

  it('answers for a new order that is itself past «open» too — it never throws, cancels nothing that is not open, and keeps one of the orders it was given (F-36)', () => {
    for (const { neo, twins, r } of CASES) {
      const past = { ...neo, confirmationStatus: 'CONFIRMED', shippingStatus: r() < 0.5 ? 'SHIPPED' : 'NOT_READY' };
      for (const verdict of DUPLICATE_VERDICTS) {
        const plan = planOf(verdict, past, twins);
        const all = new Map([past, ...twins].map((o) => [o.id, o]));
        for (const id of plan.cancelIds) expect(stageOf(all.get(id)!), `${verdict}: ${id} is not open`).toBe('OPEN');
        if (plan.keepId !== null) expect(all.has(plan.keepId)).toBe(true);
        if (plan.keepId !== null) expect(plan.cancelIds).not.toContain(plan.keepId);
      }
    }
  });

  it('is one answer however the twins came back', () => {
    for (const { neo, twins, r } of CASES) {
      const shuffled = [...twins].sort(() => r() - 0.5);
      for (const verdict of DUPLICATE_VERDICTS) expect(planOf(verdict, neo, shuffled)).toEqual(planOf(verdict, neo, twins));
      expect(situationOf(neo, shuffled)).toEqual(situationOf(neo, twins));
    }
  });

  it('the situation is always one of the vocabulary’s codes, so a rule can always be written for it', () => {
    for (const { neo, twins } of CASES) {
      const f = situationOf(neo, twins)!;
      for (const k of Object.keys(TWIN_VALUES) as (keyof typeof TWIN_VALUES)[]) expect(TWIN_VALUES[k].map(([v]) => v as string)).toContain(f[k]);
      expect(f.count).toBe(twins.length);
    }
  });
});

describe('a decision, for any owner’s rule set', () => {
  const FACTS: OrderFacts = { bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 0, source: null, channelKind: null, productId: 'p1', offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 10, currency: 'USD' };
  const always: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
  it('is one answer however the rules are ordered in the document', () => {
    for (const { neo, twins, r } of CASES.slice(0, 150)) {
      const rules: Rule[] = Array.from({ length: 2 + Math.floor(r() * 4) }, (_, i) => ({
        id: `r${i}`, nameAr: `r${i}`, enabled: true, locked: false, blend: 'ADD', when: always, trigger: 'INTAKE', section: 'DUPLICATES', limits: {}, end: null, oneOff: false,
        filters: r() < 0.7 ? { op: 'AND', items: [{ field: 'intake.twin.stage', operator: 'is', value: pick(r, TWIN_VALUES.stage.map(([v]) => v)) }] } : null,
        then: [{ action: 'DUPLICATE', verdict: pick(r, DUPLICATE_VERDICTS) }],
      })) as Rule[];
      const doc = (rs: Rule[]): EngineDocument => ({ version: 1, enabled: true, rules: rs, plans: [], assignments: rs.map((x) => ({ id: `a-${x.id}`, ruleId: x.id, userIds: ['u'], roleIds: [] })) });
      const ask = { door: 'PUBLIC_ORDER', neo, twins, order: FACTS, moment: momentOf(new Date(NOW), 'UTC'), peopleOfRoles: () => [] };
      expect(decideDuplicates(doc([...rules].reverse()), ask)).toEqual(decideDuplicates(doc(rules), ask));
    }
  });
});
