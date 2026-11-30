import { describe, expect, it } from 'vitest';
import { bodyOf, emptyDraft, type OwnRuleNumber } from './OwnRulesCard';

/** What the rule dialog sends (the owner, 29/11): the job roles where the rule is about people, and nowhere else. */
const NUMBERS: OwnRuleNumber[] = [
  { key: 'hand', kind: 'EMPLOYEE_NUMBERS', label: 'حد اليد', unit: 'طلب', range: { min: 1, max: 10 } },
  { key: 'toUserIds', kind: 'ROUTING', label: 'هالطلبات بس لهالموظفات', unit: 'دقيقة دوام', range: { min: 5, max: 480 } },
  { key: 'first', kind: 'PRIORITY', label: 'هالطلبات أول', unit: '', range: null },
];
const draft = (number: string, over: Partial<ReturnType<typeof emptyDraft>> = {}) => ({ ...emptyDraft(NUMBERS), number, storeId: 's1', ...over });

describe('the rule dialog and job roles', () => {
  it('a routing rule sends the roles it is for and the shift it leaves out, with no names', () => {
    const body = bodyOf(draft('toUserIds', { jobRoleIds: ['r1'], excludeShiftRoleIds: ['r2'], value: '45' }), NUMBERS);
    expect([body.jobRoleIds, body.excludeShiftRoleIds, body.userIds, body.payload]).toEqual([['r1'], ['r2'], null, { toUserIds: [], fallbackMinutes: 45 }]);
  });

  it('an employee rule sends the roles only when «أصحاب دور» is chosen; the exclusion goes with any choice', () => {
    expect(bodyOf(draft('hand', { who: 'ROLES', jobRoleIds: ['r1'], value: '2' }), NUMBERS).jobRoleIds).toEqual(['r1']);
    const named = bodyOf(draft('hand', { who: 'NAMED', userIds: ['u1'], jobRoleIds: ['r1'], excludeShiftRoleIds: ['r2'], value: '2' }), NUMBERS);
    expect([named.jobRoleIds, named.excludeShiftRoleIds, named.userIds]).toEqual([undefined, ['r2'], ['u1']]);
  });

  it('NEGATIVE: a kind about orders sends no role at all, whatever was ticked before the kind changed', () => {
    const body = bodyOf(draft('first', { jobRoleIds: ['r1'], excludeShiftRoleIds: ['r2'] }), NUMBERS);
    expect(['jobRoleIds' in body, 'excludeShiftRoleIds' in body]).toEqual([false, false]);
  });
});
