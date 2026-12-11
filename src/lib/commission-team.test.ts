import { describe, expect, it } from 'vitest';
import { storeDayStart, storeToday } from './commission-team';
import { DEFAULT_TEAM_PERCENT, isTeamRule, teamPercentProblem, teamShare } from './commission-team-shared';

describe('the supervisor share of one entry', () => {
  it('20% of 100,000 SYP is 20,000; of 12.34 USD it is rounded by the dollar\'s own two decimals', () => {
    expect(teamShare(100000, 20, 0)).toBe(20000);
    expect(teamShare(12.34, 20, 2)).toBe(2.47);
  });
  it('never negative, and nothing from nothing', () => {
    expect(teamShare(0, 20, 2)).toBe(0);
    expect(teamShare(-5, 20, 2)).toBe(0);
  });
  it('the editor pre-fills 20 — a number the owner decided, not one the engine assumes', () => {
    expect(DEFAULT_TEAM_PERCENT).toBe(20);
  });
});

describe('the percent the door accepts', () => {
  it('between 0.01 and 50, at most four decimals, a real number', () => {
    expect(teamPercentProblem(20)).toBeNull();
    expect(teamPercentProblem(50)).toBeNull();
    expect(teamPercentProblem(0)).not.toBeNull();
    expect(teamPercentProblem(50.5)).not.toBeNull();
    expect(teamPercentProblem(12.3456)).toBeNull();
    expect(teamPercentProblem(12.34567)).not.toBeNull();
    expect(teamPercentProblem(NaN)).not.toBeNull();
    expect(teamPercentProblem('20')).not.toBeNull();
  });
});

describe('a day of the store\'s own calendar', () => {
  it('begins at the store\'s midnight (Damascus is UTC+3), not the server\'s', () => {
    expect(storeDayStart('Asia/Damascus', '2026-12-12')!.toISOString()).toBe('2026-12-11T21:00:00.000Z');
  });
  it('plusDays 1 is the start of the day after — the exclusive end of «until this day»', () => {
    expect(storeDayStart('Asia/Damascus', '2026-12-31', 1)!.toISOString()).toBe('2026-12-31T21:00:00.000Z');
  });
  it('a day that does not exist is refused, not carried into the next month', () => {
    expect(storeDayStart('Asia/Damascus', '2026-02-31')).toBeNull();
    expect(storeDayStart('Asia/Damascus', 'x')).toBeNull();
  });
});

describe('today in the store\'s own calendar', () => {
  it('Damascus is three hours ahead: 22:30 UTC is already tomorrow there', () => {
    expect(storeToday('Asia/Damascus', new Date('2026-12-12T22:30:00Z'))).toBe('2026-12-13');
    expect(storeToday('Asia/Damascus', new Date('2026-12-12T12:00:00Z'))).toBe('2026-12-12');
  });
});

describe('what is a team rule', () => {
  it('its own type, none of the three a person\'s own rule has', () => {
    expect(isTeamRule({ type: 'TEAM_PERCENT' })).toBe(true);
    expect(isTeamRule({ type: 'PERCENT' })).toBe(false);
  });
});
