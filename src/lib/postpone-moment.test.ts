import { describe, expect, it } from 'vitest';
import { POSTPONE_HOUR, SAME_DAY_FLOOR_MS, postponeMoment, storeDayKey } from './postpone-moment';

/**
 * F-14 · A-024 — the moment a postponement from the desk is sent with. A future day: 10:00 of that day, as ever. The STORE's today:
 * 10:00 or an hour from now, whichever is later — accepted at any hour, never in the past. Fake clocks only.
 */

const AMMAN = 'Asia/Amman'; // UTC+3 all year
const HOUR = 60 * 60 * 1000;

describe('a postponement to today falls due later today, never in the past', () => {
  it('after ten, in the store: an hour from now', () => {
    const now = Date.UTC(2027, 0, 15, 12, 0); // 15:00 in the store
    expect(postponeMoment('2027-01-15', now, AMMAN)?.toISOString()).toBe('2027-01-15T13:00:00.000Z');
  });

  it('before nine, in the store: 10:00 of the store’s today (later than an hour from now)', () => {
    const now = Date.UTC(2027, 0, 15, 5, 0); // 08:00 in the store
    expect(postponeMoment('2027-01-15', now, AMMAN)?.toISOString()).toBe('2027-01-15T07:00:00.000Z');
  });

  it('at 09:30 in the store: an hour from now beats ten', () => {
    const now = Date.UTC(2027, 0, 15, 6, 30); // 09:30 in the store
    expect(postponeMoment('2027-01-15', now, AMMAN)?.getTime()).toBe(now + SAME_DAY_FLOOR_MS);
  });

  it('late in the evening: still accepted, an hour from now (past the store’s midnight is fine)', () => {
    const now = Date.UTC(2027, 0, 15, 20, 30); // 23:30 in the store
    expect(postponeMoment('2027-01-15', now, AMMAN)?.getTime()).toBe(now + HOUR);
  });
});

describe('the store’s day near midnight', () => {
  it('01:30 in the store (22:30 UTC the day before): the store’s date is today, due at the store’s 10:00', () => {
    const now = Date.UTC(2027, 0, 15, 22, 30);
    expect(storeDayKey(now, AMMAN)).toBe('2027-01-16');
    expect(postponeMoment('2027-01-16', now, AMMAN)?.toISOString()).toBe('2027-01-16T07:00:00.000Z');
  });

  it('the UTC date at that moment is the store’s yesterday: sent as before (10:00 of that day, in the past — the door refuses it)', () => {
    const now = Date.UTC(2027, 0, 15, 22, 30);
    const at = postponeMoment('2027-01-15', now, AMMAN)!;
    expect(at.getTime()).toBe(new Date(`2027-01-15T${String(POSTPONE_HOUR).padStart(2, '0')}:00:00`).getTime());
    expect(at.getTime()).toBeLessThan(now);
  });
});

describe('any later day: unchanged', () => {
  it('tomorrow and next week are 10:00 of that day, exactly as the desk always sent them', () => {
    const now = Date.UTC(2027, 0, 15, 12, 0);
    for (const day of ['2027-01-16', '2027-01-22']) {
      expect(postponeMoment(day, now, AMMAN)?.getTime()).toBe(new Date(`${day}T10:00:00`).getTime());
      expect(postponeMoment(day, now)?.getTime()).toBe(new Date(`${day}T10:00:00`).getTime());
    }
  });
});

describe('without the store’s zone, or with a broken one', () => {
  it('no zone: the browser’s day, and the same rule', () => {
    const now = new Date(2027, 0, 15, 15, 0).getTime(); // 15:00 on the browser's clock
    expect(storeDayKey(now)).toBe('2027-01-15');
    expect(postponeMoment('2027-01-15', now)?.getTime()).toBe(now + HOUR);
    const early = new Date(2027, 0, 15, 7, 0).getTime();
    expect(postponeMoment('2027-01-15', early)?.getTime()).toBe(new Date(2027, 0, 15, 10, 0).getTime());
  });

  it('a name that is not a zone reads as no zone — never a throw', () => {
    const now = new Date(2027, 0, 15, 15, 0).getTime();
    expect(storeDayKey(now, 'Not/AZone')).toBe('2027-01-15');
    expect(postponeMoment('2027-01-15', now, 'Not/AZone')?.getTime()).toBe(now + HOUR);
  });

  it('a date that is not one is null (the desk says «تاريخ غير صالح»)', () => {
    expect(postponeMoment('', Date.now())).toBeNull();
    expect(postponeMoment('15/01/2027', Date.now())).toBeNull();
  });
});
