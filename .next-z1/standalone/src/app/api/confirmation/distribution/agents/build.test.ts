import { describe, expect, it } from 'vitest';
import type { CenterAgent } from '@/lib/confirmation-center/conflicts';
import { CENTER_SETTINGS_TODAY, type CenterSettings } from '@/lib/confirmation-center/settings-model';
import { buildStrip, confirmationRate } from './build';

const agent = (id: string): CenterAgent => ({ id, name: `a-${id}`, workFrom: 480, workTo: 1200, takesWinback: true, noAnswerHour: null, winbackHour: null });
const desk = [agent('1'), agent('2'), agent('3')];
// Forced «لا رد» slots of 120 minutes, one agent at a time, from 10:00: agent 1 10–12, agent 2 12–14, agent 3 14–16.
const forcedStore: CenterSettings = {
  ...CENTER_SETTINGS_TODAY,
  forced: { noAnswer: { start: '10:00', slotMinutes: 120, agentsAtOnce: 1, newInterrupts: false }, winback: null },
};
const base = { desk, pairedIds: new Set<string>(), numbers: null };

describe('the agents strip, decided', () => {
  it('says «forced no-answer until HH:MM» for the agent in her slot and «on New» for another on duty', () => {
    const cards = buildStrip({ ...base, settings: forcedStore, onDutyIds: new Set(['1', '2']), minute: 10 * 60 + 30 });
    expect(cards[0].status).toEqual({ kind: 'FORCED_NO_ANSWER', until: '12:00' });
    expect(cards[0].next).toEqual({ bucket: 'NO_ANSWER_DUE', reason: 'FORCED_HOUR' });
    expect(cards[1].status.kind).toBe('ON_NEW');
    expect(cards[1].next?.bucket).toBe('NEW');
  });

  it('an agent who did not check in is off duty, whatever the slots say, and has no next pull', () => {
    const cards = buildStrip({ ...base, settings: forcedStore, onDutyIds: new Set(['2']), minute: 10 * 60 + 30 });
    expect(cards[0]).toMatchObject({ onDuty: false, status: { kind: 'OFF_DUTY' }, next: null });
  });

  it('one agent on duty: New first, alone', () => {
    const cards = buildStrip({ ...base, settings: forcedStore, onDutyIds: new Set(['1']), minute: 10 * 60 + 30 });
    expect(cards[0].status.kind).toBe('ALONE_NEW_FIRST');
    expect(cards[0].next).toEqual({ bucket: 'NEW', reason: 'ALONE' });
  });

  it('a store with nothing saved is dealt by today’s order — «by order», no invented bucket', () => {
    const cards = buildStrip({ ...base, settings: CENTER_SETTINGS_TODAY, onDutyIds: new Set(['1', '2']), minute: 600 });
    expect(cards[0]).toMatchObject({ status: { kind: 'BY_ORDER' }, next: { bucket: null, reason: 'TODAYS_ORDER' } });
  });

  it('manual mode has no next pull', () => {
    const cards = buildStrip({ ...base, settings: { ...forcedStore, mode: 'MANUAL' }, onDutyIds: new Set(['1', '2']), minute: 630 });
    expect(cards.every((c) => c.next === null)).toBe(true);
  });

  it('carries the paired phone from the call helper’s own state', () => {
    const cards = buildStrip({ ...base, settings: CENTER_SETTINGS_TODAY, onDutyIds: new Set(), minute: 0, pairedIds: new Set(['2']) });
    expect(cards.map((c) => c.phonePaired)).toEqual([false, true, false]);
  });

  it('leaves the figures out without numbers, and computes the rate as confirmed ÷ pulled with them', () => {
    expect(buildStrip({ ...base, settings: CENTER_SETTINGS_TODAY, onDutyIds: new Set(), minute: 0 }).every((c) => c.numbers === null)).toBe(true);
    const numbers = new Map([['1', { inHand: 3, handLimit: 5, pulled: 8, confirmed: 2 }]]);
    const cards = buildStrip({ ...base, settings: CENTER_SETTINGS_TODAY, onDutyIds: new Set(), minute: 0, numbers });
    expect(cards[0].numbers).toEqual({ inHand: 3, handLimit: 5, pulled: 8, confirmed: 2, ratePercent: 25 });
    expect(cards[1].numbers?.ratePercent).toBeNull();
  });

  it('a rate is null with nothing pulled, never 0', () => {
    expect(confirmationRate(0, 0)).toBeNull();
    expect(confirmationRate(1, 3)).toBe(33);
  });
});
