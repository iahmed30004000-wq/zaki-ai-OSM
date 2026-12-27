import { describe, expect, it } from 'vitest';
/**
 * «التسليم التلقائي» — THE SWITCH AND THE SWEEP'S OWN QUESTIONS (`auto-delivery.ts`).
 *
 * Off is the default and the answer to anything damaged; each courier in each store is its own switch; and the sweep only ever
 * refuses MORE than the door: a live answer that is not «تم التوصيل», an order a person once took back, a word younger than the
 * owner's minutes, a word our state already agrees with (delivered twice is delivered once).
 */
import {
  AUTO_DELIVERY_DEFAULTS,
  AUTO_DELIVERY_NOTE_AR,
  AUTO_HOLD_AR,
  AUTO_MARK_METADATA,
  autoModeOf,
  isWatched,
  judgeAuto,
  modeKey,
  parseAutoDelivery,
  wordIsFresh,
} from './auto-delivery';

const now = new Date('2026-12-27T12:00:00Z');
const line = (status: string, minutesAgo = 30) => ({
  newStatus: status,
  metadata: JSON.stringify({ rawStatus: 'DELIVERED_TO_RECIPIENT', courierSaid: 'تم التوصيل' }),
  createdAt: new Date(now.getTime() - minutesAgo * 60_000),
});

describe('the switch', () => {
  it('is OFF for everything when nothing is saved, and when what is saved is damaged', () => {
    for (const raw of [undefined, null, 'x', 7, [], { modes: 'ON' }]) {
      const s = parseAutoDelivery(raw);
      expect(s.modes).toEqual({});
      expect(autoModeOf(s, 'p1', 's1')).toBe('OFF');
    }
    expect(parseAutoDelivery(undefined)).toEqual(AUTO_DELIVERY_DEFAULTS);
  });

  it('keeps each courier in each store apart, and drops a word it does not know', () => {
    const s = parseAutoDelivery({ modes: { [modeKey('p1', 's1')]: 'ON', [modeKey('p2', 's1')]: 'TRIAL', [modeKey('p3', 's1')]: 'YES' } });
    expect(autoModeOf(s, 'p1', 's1')).toBe('ON');
    expect(autoModeOf(s, 'p1', 's2')).toBe('OFF');
    expect(autoModeOf(s, 'p2', 's1')).toBe('TRIAL');
    expect(autoModeOf(s, 'p3', 's1')).toBe('OFF');
  });

  it('puts a number out of bounds back to its default', () => {
    const s = parseAutoDelivery({ delayMinutes: -5, watchDays: 9999, announceWithinHours: 'a' });
    expect(s.delayMinutes).toBe(AUTO_DELIVERY_DEFAULTS.delayMinutes);
    expect(s.watchDays).toBe(AUTO_DELIVERY_DEFAULTS.watchDays);
    expect(s.announceWithinHours).toBe(AUTO_DELIVERY_DEFAULTS.announceWithinHours);
  });
});

describe('the watch window', () => {
  it('watches while ON, and for its days after it was taken off ON — then stops', () => {
    const on = parseAutoDelivery({ modes: { 'p1:s1': 'ON' } });
    expect(isWatched(on, 'p1', 's1', now)).toBe(true);
    const off = parseAutoDelivery({ watchUntil: { 'p1:s1': new Date(now.getTime() + 3_600_000).toISOString() } });
    expect(isWatched(off, 'p1', 's1', now)).toBe(true);
    expect(isWatched(off, 'p1', 's1', new Date(now.getTime() + 7_200_000))).toBe(false);
    expect(isWatched(parseAutoDelivery({ modes: { 'p1:s1': 'TRIAL' } }), 'p1', 's1', now)).toBe(false);
    expect(isWatched(on, 'p1', null, now)).toBe(false);
  });
});

describe('the mark', () => {
  it('is found on the row the sweep writes, and never in a note a person typed', () => {
    const sweeps = JSON.stringify({ note: AUTO_DELIVERY_NOTE_AR, automatedBy: 'AUTO_DELIVERY' });
    const typed = JSON.stringify({ note: `${AUTO_DELIVERY_NOTE_AR} "automatedBy":"AUTO_DELIVERY"` });
    expect(sweeps.includes(AUTO_MARK_METADATA)).toBe(true);
    expect(typed.includes(AUTO_MARK_METADATA)).toBe(false);
  });
});

describe("the sweep's own questions", () => {
  const base = { liveStatus: 'DELIVERED', shippingStatus: 'OUT_FOR_DELIVERY', newestLine: line('DELIVERED'), now, delayMinutes: 0, undoneBefore: false };

  it('goes on a live «تم التوصيل» that is also the newest saved line', () => {
    expect(judgeAuto(base)).toEqual({ go: true });
  });

  it('holds every live answer that is not «تم التوصيل» — partial, cancelled, postponed, returned, unknown', () => {
    for (const liveStatus of ['PARTIALLY_DELIVERED', 'CANCELLED', 'POSTPONED', 'RETURNED', 'FAILED_DELIVERY', null]) {
      expect(judgeAuto({ ...base, liveStatus })).toEqual({ go: false, reason: AUTO_HOLD_AR.NOT_NOW });
    }
  });

  it('holds when the newest saved line says something else, or there is none', () => {
    expect(judgeAuto({ ...base, newestLine: line('RETURNED') }).go).toBe(false);
    expect(judgeAuto({ ...base, newestLine: undefined }).go).toBe(false);
  });

  it('holds an order already delivered — the same word twice is one delivery', () => {
    expect(judgeAuto({ ...base, shippingStatus: 'DELIVERED' })).toEqual({ go: false, reason: AUTO_HOLD_AR.NOT_NOW });
  });

  it('never again for an order a person took back', () => {
    expect(judgeAuto({ ...base, undoneBefore: true })).toEqual({ go: false, reason: AUTO_HOLD_AR.UNDONE });
  });

  it("waits the owner's minutes", () => {
    expect(judgeAuto({ ...base, delayMinutes: 60 })).toEqual({ go: false, reason: AUTO_HOLD_AR.WAITING });
    expect(judgeAuto({ ...base, delayMinutes: 20 })).toEqual({ go: true });
  });

  it('tells the other systems only about a fresh word', () => {
    expect(wordIsFresh(new Date(now.getTime() - 3_600_000), now, 24)).toBe(true);
    expect(wordIsFresh(new Date(now.getTime() - 25 * 3_600_000), now, 24)).toBe(false);
    expect(wordIsFresh(new Date(now.getTime() - 60_000), now, 0)).toBe(false);
  });
});
