import { describe, expect, it, vi } from 'vitest';

// «تعديل بلا شوفة» lives in the permission doors, whose file names the database; nothing here reads it.
vi.mock('../db', () => ({ db: {} }));

import { newOrphanRefusal } from '../user-permissions';
import { CENTER_NEVER_WINBACK, discountedOfferPrice, findConflicts, findPermissionConflicts, findPlanConflicts, forcedSlots, type CenterAgent, type ConflictCode, type OfferPrice } from './conflicts';
import { CENTER_SETTINGS_TODAY, type CenterSettings, type ForcedRotation, type NoAnswerPlan, type PlanAttempt } from './settings-model';

/**
 * THE CONFLICT CHECK — for every rule of the prompt's section 2.6: the value it refuses, with its scope, and the neighbouring value it lets through.
 */

const agent = (id: string, name: string, over: Partial<CenterAgent> = {}): CenterAgent => ({
  id, name, workFrom: 9 * 60, workTo: 23 * 60, takesWinback: true, noAnswerHour: null, winbackHour: null, ...over,
});
const two = () => [agent('a', 'ألف'), agent('b', 'باء')];
const three = () => [...two(), agent('c', 'جيم')];

const settings = (over: Partial<CenterSettings> = {}): CenterSettings => ({ ...structuredClone(CENTER_SETTINGS_TODAY), ...over });
const rotation = (start: string, over: Partial<ForcedRotation> = {}): ForcedRotation => ({ start, slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false, ...over });
const forced = (noAnswer: ForcedRotation | null, winback: ForcedRotation | null = null) => settings({ forced: { noAnswer, winback } });

const check = (s: CenterSettings, agents: CenterAgent[] = two(), offers: OfferPrice[] = []) => findConflicts(s, { agents, offers });
const codes = (s: CenterSettings, agents?: CenterAgent[], offers?: OfferPrice[]): ConflictCode[] => check(s, agents, offers).map((c) => c.code);

describe('today', () => {
  it('a store nobody saved anything for contradicts nothing, with one agent or three', () => {
    expect(check(settings(), [agent('a', 'ألف')])).toEqual([]);
    expect(check(settings(), three())).toEqual([]);
  });
});

describe('the desk and the mode', () => {
  it('nobody who can pull is refused; one is enough', () => {
    expect(check(settings(), [])).toMatchObject([{ code: 'NO_AGENT_ON_DUTY', scopeAr: 'عامة', section: 'team' }]);
    expect(codes(settings(), [agent('a', 'ألف')])).toEqual([]);
  });

  it('every mode may be saved, AI included (it pulls by the rules; who may switch into it is the doors’ question, not the rules’)', () => {
    expect(codes(settings({ mode: 'AI' }))).toEqual([]);
    expect(codes(settings({ mode: 'MANUAL', manualSubMode: 'AGENTS_PICK' }))).toEqual([]);
  });
});

describe('forced hours', () => {
  it('slot i is of the people [i*k, i*k+k) in turn order; a special hour starts where it says and is not counted in the rotation', () => {
    expect(forcedSlots(rotation('18:00', { agentsAtOnce: 2 }), three(), 'noAnswer').map((s) => [s.agentId, s.from / 60, s.to / 60])).toEqual([
      ['a', 18, 19], ['b', 18, 19], ['c', 19, 20],
    ]);
    const special = [agent('a', 'ألف', { noAnswerHour: 12 * 60 }), agent('b', 'باء')];
    expect(forcedSlots(rotation('18:00'), special, 'noAnswer').map((s) => [s.agentId, s.from / 60, s.special])).toEqual([['a', 12, true], ['b', 18, false]]);
  });

  it('the winback rotation is of those who take winback only; a rotation that is off has no slot', () => {
    const agents = [agent('a', 'ألف', { takesWinback: false }), agent('b', 'باء')];
    expect(forcedSlots(rotation('12:00'), agents, 'winback').map((s) => s.agentId)).toEqual(['b']);
    expect(forcedSlots(null, agents, 'winback')).toEqual([]);
  });

  it('everybody forced at one moment is refused, between them by name; moved by an hour it passes', () => {
    // 19:00–20:00: ألف on winback, باء on no-answer.
    const refused = check(forced(rotation('18:00'), rotation('19:00')));
    expect(refused).toMatchObject([{ code: 'ALL_AGENTS_FORCED', scopeAr: 'بين ألف وباء', scope: { kind: 'AGENTS', agentIds: ['a', 'b'] } }]);
    expect(refused[0].messageAr).toContain('19:00 لـ20:00');
    expect(codes(forced(rotation('18:00'), rotation('20:00')))).toEqual([]);
  });

  it('two at once with two on the desk leaves nobody on «الجديد» — refused; with three it passes', () => {
    expect(codes(forced(rotation('18:00', { agentsAtOnce: 2 })))).toEqual(['ALL_AGENTS_FORCED']);
    expect(codes(forced(rotation('18:00', { agentsAtOnce: 2 })), three())).toEqual([]);
  });

  it('one agent alone is never refused for it: she takes new first, then her forced bucket', () => {
    expect(codes(forced(rotation('18:00'), rotation('20:00')), [agent('a', 'ألف')])).toEqual([]);
  });

  it('whatever is let through leaves somebody free at every minute — over every pair of starts, lengths and group sizes', () => {
    let accepted = 0;
    for (const agents of [two(), three()]) {
      for (const na of ['09:00', '12:00', '18:00', '19:00']) {
        for (const wb of ['10:00', '13:00', '18:30', '20:00']) {
          for (const slotMinutes of [30, 60, 90]) {
            for (const agentsAtOnce of [1, 2, 3]) {
              const s = forced(rotation(na, { slotMinutes, agentsAtOnce }), rotation(wb, { slotMinutes, agentsAtOnce }));
              if (codes(s, agents).includes('ALL_AGENTS_FORCED')) continue;
              accepted++;
              const all = [...forcedSlots(s.forced.noAnswer, agents, 'noAnswer'), ...forcedSlots(s.forced.winback, agents, 'winback')];
              for (let minute = 0; minute < 24 * 60; minute++) {
                const busy = new Set(all.filter((x) => minute >= x.from && minute < x.to).map((x) => x.agentId));
                expect(busy.size).toBeLessThan(agents.length);
              }
            }
          }
        }
      }
    }
    expect(accepted).toBeGreaterThan(20);
  }, 60_000);

  it('her own two forced hours at once are refused as «between her own rules»; apart they pass', () => {
    const refused = check(forced(rotation('18:00'), rotation('18:30')), three()).filter((c) => c.code === 'OWN_SLOTS_OVERLAP');
    expect(refused.map((c) => c.scopeAr)).toContain('بين قواعد ألف نفسها');
    expect(codes(forced(rotation('18:00'), rotation('13:00')), three())).toEqual([]);
  });

  it('a slot of the rotation outside her working hours is «عامة»; from her own special hour it is hers; inside them it passes', () => {
    expect(check(forced(rotation('22:00', { slotMinutes: 120 })))[0]).toMatchObject({ code: 'SLOT_OUTSIDE_WORK_HOURS', scopeAr: 'عامة' });
    const special = [agent('a', 'ألف', { noAnswerHour: 8 * 60 }), agent('b', 'باء')];
    expect(check(forced(rotation('18:00')), special)).toMatchObject([{ code: 'SLOT_OUTSIDE_WORK_HOURS', scopeAr: 'خاصة: ألف' }]);
    expect(codes(forced(rotation('18:00')))).toEqual([]);
  });

  it('winback hours with nobody taking winback are refused; one taker is enough', () => {
    const none = two().map((a) => ({ ...a, takesWinback: false }));
    expect(codes(forced(null, rotation('12:00')), none)).toEqual(['WINBACK_HOURS_WITHOUT_TAKER']);
    expect(codes(forced(null, rotation('12:00')), [agent('a', 'ألف'), { ...none[1] }])).toEqual([]);
  });
});

describe('the no-answer plan', () => {
  const at = (day: number, time: string, who: PlanAttempt['who'] = 'ANY'): PlanAttempt => ({ day, when: { kind: 'AT', time }, who });
  const after = (day: number, minutes: number, who: PlanAttempt['who'] = 'ANY'): PlanAttempt => ({ day, when: { kind: 'AFTER', minutes }, who });
  const hers = (day: number, who: PlanAttempt['who'] = 'ANY'): PlanAttempt => ({ day, when: { kind: 'HANDLER_HOUR' }, who });
  const planned = (attempts: PlanAttempt[], minGapMinutes = 0, noAnswer: ForcedRotation | null = rotation('18:00')) =>
    settings({ noAnswerPlan: { minGapMinutes, attempts } satisfies NoAnswerPlan, forced: { noAnswer, winback: null } });

  it("the owner's example — #2 the same day in her hour, #3 the next day by the next in turn — passes", () => {
    expect(codes(planned([hers(1, 'SAME'), after(2, 60, 'NEXT')]))).toEqual([]);
  });

  it('a day before the previous one is refused; the same or a later day passes', () => {
    expect(codes(planned([after(2, 60), after(1, 60)]))).toEqual(['PLAN_DAY_BACKWARDS']);
    expect(codes(planned([after(2, 60), after(2, 60)]))).toEqual([]);
  });

  it('two «her hour» attempts on one day are refused even with another between them; on two days they pass', () => {
    const refused = check(planned([hers(1), after(1, 60), hers(1)]));
    expect(refused).toMatchObject([{ code: 'PLAN_TWO_HANDLER_HOURS_SAME_DAY', scopeAr: 'عامة' }]);
    expect(refused[0].messageAr).toContain('المحاولة 2 والمحاولة 4');
    expect(codes(planned([hers(1), after(1, 60), hers(2)]))).toEqual([]);
  });

  it('«after N» shorter than the least gap is refused; equal to it passes', () => {
    expect(codes(planned([after(1, 30)], 60))).toEqual(['PLAN_AFTER_SHORTER_THAN_GAP']);
    expect(codes(planned([after(1, 60)], 60))).toEqual([]);
  });

  it('two fixed hours of one day closer than the gap are refused, the non-adjacent pair too; a gap apart, or on two days, they pass', () => {
    expect(codes(planned([at(1, '11:00'), at(1, '11:30')], 60))).toEqual(['PLAN_FIXED_TOO_CLOSE']);
    expect(codes(planned([at(1, '18:00'), after(1, 90), at(1, '12:00')]))).toEqual(['PLAN_FIXED_TOO_CLOSE']);
    expect(codes(planned([at(1, '11:00'), at(1, '11:00')]))).toEqual(['PLAN_FIXED_TOO_CLOSE']);
    expect(codes(planned([at(1, '11:00'), at(1, '12:00')], 60))).toEqual([]);
    expect(codes(planned([at(1, '18:00'), at(2, '11:00')], 60))).toEqual([]);
  });

  it('«two after her» with two on the desk lands on her again — refused; with three it passes, and «next» passes with two', () => {
    expect(codes(planned([after(1, 60, 'SECOND_NEXT')]))).toEqual(['PLAN_WHO_IS_SAME_AGENT']);
    expect(codes(planned([after(1, 60, 'SECOND_NEXT')]), three())).toEqual([]);
    expect(codes(planned([after(1, 60, 'NEXT')]))).toEqual([]);
  });

  it('with one agent no «who» is refused, and «same» and «any» never are', () => {
    expect(codes(planned([after(1, 60, 'NEXT'), after(1, 60, 'SECOND_NEXT')]), [agent('a', 'ألف')])).toEqual([]);
    expect(codes(planned([after(1, 60, 'SAME'), after(1, 60, 'ANY')]))).toEqual([]);
  });

  it('«in her no-answer hour» with the forced hours off would never come due — refused; with them on it passes', () => {
    expect(codes(planned([hers(1)], 0, null))).toEqual(['PLAN_HANDLER_HOUR_WITHOUT_HOURS']);
    expect(codes(planned([hers(1)]))).toEqual([]);
  });
});

describe('winback', () => {
  const offer = (offerId: string, units: number, price: number, productId = 'p1'): OfferPrice => ({ offerId, productId, productName: 'كريم', offerName: `${units} قطع`, units, price });
  const offers = [offer('one', 1, 15), offer('three', 3, 30), offer('other', 1, 90, 'p2')];
  const winback = (reasons: string[], discounts: { offerId: string; kind: 'PERCENT' | 'AMOUNT'; value: number }[] = []) =>
    settings({ winback: { afterDays: 3, reasons: reasons.map((code) => ({ code, pricing: 'DISCOUNT' as const })), discounts } });
  const run = (s: CenterSettings) => codes(s, two(), offers);

  it("winback left as today is not judged — the company's rule, which may tick «خارج التغطية», is not touched", () => {
    expect(run(settings({ winback: null }))).toEqual([]);
  });

  it('no reason at all is refused; one is enough', () => {
    expect(run(winback([]))).toEqual(['WINBACK_NO_REASON']);
    expect(run(winback(['PRICE_TOO_HIGH']))).toEqual([]);
  });

  it.each(CENTER_NEVER_WINBACK)('%s never drops into winback', (code) => {
    expect(run(winback(['PRICE_TOO_HIGH', code]))).toEqual(['WINBACK_FORBIDDEN_REASON']);
  });

  it('the never list is the four nobody may ring and «خارج التغطية» (decision 7)', () => {
    expect([...CENTER_NEVER_WINBACK].sort()).toEqual(['DUPLICATE_ORDER', 'FAKE_ORDER', 'MODERATOR_DATA_ERROR', 'OUT_OF_SERVICE_AREA', 'WRONG_NUMBER']);
  });

  it('a code winback does not know is refused', () => {
    expect(run(winback(['SOMETHING_ELSE']))).toEqual(['WINBACK_UNKNOWN_REASON']);
  });

  it('a discount on an offer the server does not have is refused', () => {
    expect(run(winback(['PRICE_TOO_HIGH'], [{ offerId: 'ghost', kind: 'PERCENT', value: 10 }]))).toEqual(['WINBACK_OFFER_UNKNOWN']);
  });

  it('a price of zero or less after the discount is refused, by percentage and by amount; above zero passes', () => {
    expect(run(winback(['PRICE_TOO_HIGH'], [{ offerId: 'one', kind: 'PERCENT', value: 100 }]))).toEqual(['WINBACK_PRICE_NOT_POSITIVE']);
    expect(run(winback(['PRICE_TOO_HIGH'], [{ offerId: 'one', kind: 'AMOUNT', value: 15 }]))).toEqual(['WINBACK_PRICE_NOT_POSITIVE']);
    expect(run(winback(['PRICE_TOO_HIGH'], [{ offerId: 'one', kind: 'AMOUNT', value: 14.99 }]))).toEqual([]);
  });

  it('the bigger offer must stay dearer than the smaller one of the same product — equal is refused; another product is not compared', () => {
    const cheap = winback(['PRICE_TOO_HIGH'], [{ offerId: 'one', kind: 'PERCENT', value: 10 }, { offerId: 'three', kind: 'AMOUNT', value: 16.5 }]);
    expect(run(cheap)).toEqual(['WINBACK_BIGGER_OFFER_NOT_DEARER']);
    expect(run(winback(['PRICE_TOO_HIGH'], [{ offerId: 'one', kind: 'PERCENT', value: 10 }, { offerId: 'three', kind: 'AMOUNT', value: 10 }]))).toEqual([]);
    expect(run(winback(['PRICE_TOO_HIGH'], [{ offerId: 'other', kind: 'PERCENT', value: 10 }, { offerId: 'three', kind: 'AMOUNT', value: 10 }]))).toEqual([]);
  });

  it('a sibling that is NOT discounted counts too: the 3-pack discounted to 14.99 sits under the normal 15 of the single (one implementation, W6’s)', () => {
    const [c] = findConflicts(settings({ winback: winback(['PRICE_TOO_HIGH'], [{ offerId: 'three', kind: 'AMOUNT', value: 15.01 }]).winback }), { agents: [agent('a', 'ألف')], offers });
    expect(c).toMatchObject({ code: 'WINBACK_BIGGER_OFFER_NOT_DEARER', scopeAr: 'عامة', section: 'winback' });
    expect(c.messageAr).toContain('14.99');
  });

  it('the discounted price is the offer’s own, less the percentage or the amount, to the cent', () => {
    expect(discountedOfferPrice(19.99, { kind: 'PERCENT', value: 15 })).toBe(16.99);
    expect(discountedOfferPrice(30, { kind: 'AMOUNT', value: 0.1 })).toBe(29.9);
  });
});

describe('permissions: «تعديل القواعد» without «شوفتها»', () => {
  it('is refused by the permissions screen’s own check — no second guard is written here', () => {
    expect(newOrphanRefusal(['settings.manage'])).not.toBeNull();
    expect(newOrphanRefusal(['settings.manage', 'settings.view'])).toBeNull();
  });
});

describe('special routing rules: the same «somebody on New» invariant', () => {
  const window = (over: Partial<{ from: number; to: number; people: string[] | null; excluded: string[] }> = {}) => ({
    ruleName: 'منتج الكريم', scopeWordsAr: 'لمنتج كريم', from: 18 * 60, to: 20 * 60, people: ['a'] as string[] | null, excluded: [] as string[], ...over,
  });
  const ask = (routing: ReturnType<typeof window>[]) => findConflicts(forced(rotation('18:00')), { agents: two(), offers: [], routing });

  it('NEGATIVE: a rule that hands new orders to one agent only, who is forced then, is refused with her scope', () => {
    expect(ask([window()])).toMatchObject([{ code: 'ROUTING_LEAVES_NEW_UNCOVERED', scope: { kind: 'AGENT', agentId: 'a' }, scopeAr: 'خاصة: ألف' }]);
  });

  it('passes when her forced hour is somewhere else, when the rule is for everybody, or for the other agent', () => {
    expect(ask([window({ from: 21 * 60, to: 22 * 60 })])).toEqual([]);
    expect(ask([window({ people: null })])).toEqual([]);
    expect(ask([window({ people: ['b'], to: 19 * 60 })])).toEqual([]);
  });
});

describe('permissions: the grants the center judges', () => {
  it('NEGATIVE: edit without view and mode switch without view are each refused, with the holder as scope; with view they pass', () => {
    const out = findPermissionConflicts([
      { id: 'a', name: 'ألف', view: false, edit: true, modeSwitch: false },
      { id: 'b', name: 'باء', view: false, edit: false, modeSwitch: true },
      { id: 'c', name: 'جيم', view: true, edit: true, modeSwitch: true },
    ]);
    expect(out.map((c) => [c.code, c.scopeAr, c.section])).toEqual([
      ['RULES_EDIT_WITHOUT_VIEW', 'خاصة: ألف', 'permissions'],
      ['MODE_SWITCH_WITHOUT_VIEW', 'خاصة: باء', 'permissions'],
    ]);
  });
});

describe('the plan alone (what a plan builder shows while typing)', () => {
  it('NEGATIVE: a day before the previous one is refused by findPlanConflicts with the same code the save gives; a good plan passes', () => {
    const plan = (days: number[]): NoAnswerPlan => ({ minGapMinutes: 0, attempts: days.map((day) => ({ day, when: { kind: 'AFTER', minutes: 60 }, who: 'SAME' })) });
    const ctx = { agents: two(), offers: [], forcedNoAnswer: null };
    expect(findPlanConflicts(plan([2, 1]), ctx).map((c) => c.code)).toEqual(['PLAN_DAY_BACKWARDS']);
    expect(findPlanConflicts(plan([1, 2]), ctx)).toEqual([]);
  });
});
