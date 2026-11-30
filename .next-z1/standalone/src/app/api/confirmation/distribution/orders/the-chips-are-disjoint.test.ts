import { describe, expect, it } from 'vitest';
import { bucketOfRow, bucketWhere, NOTHING, scopeWhere, smartWhere } from './query';

/**
 * كل طلب بشريحة وحدة، والشريحة الفاضية ما بتعني «كل شي»: الفلتر الذكي بلا طلبات = `NOTHING` مش where فاضي.
 */
describe('D4-list · chips and smart filters', () => {
  it('an order with an open issue is «إشكال» — not «جديد»', () => {
    expect(bucketOfRow({ confirmationStatus: 'NEW', winbackListAt: null, issues: [{}] })).toBe('ISSUE');
    expect(JSON.stringify(bucketWhere('NEW'))).toContain('"issues":{"none"');
  });

  it('a winback-list order is «استرجاع» and is kept out of «جديد»', () => {
    expect(bucketOfRow({ confirmationStatus: 'NEW', winbackListAt: new Date(), issues: [] })).toBe('RETURN');
    expect(JSON.stringify(bucketWhere('NEW'))).toContain('winbackListAt');
  });

  it('every status maps to one chip', () => {
    const of = (s: string) => bucketOfRow({ confirmationStatus: s, winbackListAt: null, issues: [] });
    expect([of('NEW'), of('IN_PROGRESS'), of('NO_ANSWER'), of('FOLLOW_UP_REQUIRED'), of('POSTPONED'), of('CONFIRMED'), of('REJECTED'), of('CANCELLED')]).toEqual([
      'NEW', 'NEW', 'NO_ANSWER', 'NO_ANSWER', 'POSTPONED', 'CONFIRMED', 'CANCELLED', 'CANCELLED',
    ]);
  });

  it('a smart filter with nothing behind it matches nothing, never everything', () => {
    expect(smartWhere('LAST_ATTEMPT', { lastAttemptIds: [], forced: { noAnswer: false, winback: false } })).toEqual(NOTHING);
    expect(smartWhere('FORCED_NOW', { lastAttemptIds: [], forced: { noAnswer: false, winback: false } })).toEqual(NOTHING);
  });

  it('«إجباري هالساعة» is only the bucket whose forced hour is running', () => {
    const w = smartWhere('FORCED_NOW', { lastAttemptIds: [], forced: { noAnswer: true, winback: false } });
    expect(JSON.stringify(w)).toContain('NO_ANSWER');
    expect(JSON.stringify(w)).not.toContain('winbackListAt');
  });

  it('the scope is the open orders plus what was decided in the last days', () => {
    expect(JSON.stringify(scopeWhere(new Date('2026-11-30T00:00:00Z'), 3))).toContain('2026-11-27');
  });
});
