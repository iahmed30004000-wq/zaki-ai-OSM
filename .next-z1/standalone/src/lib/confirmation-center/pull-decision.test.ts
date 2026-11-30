import { describe, expect, it, vi } from 'vitest';

vi.mock('../db', () => ({ db: {} }));

import { findConflicts, type CenterAgent } from './conflicts';
import { decidePull, type PullDecision } from './pull-decision';
import { CENTER_SETTINGS_TODAY, PULL_BUCKETS, type CenterSettings, type ForcedRotation, type PullBucket } from './settings-model';

/**
 * THE PULL DECISION — the order the buckets are asked in, for one puller at one minute (the prompt's section 2.6 and its two gates: «with one agent on duty
 * nothing blocks» and «at no minute are all on-duty agents forced away from New»).
 */

const agent = (id: string, over: Partial<CenterAgent> = {}): CenterAgent => ({
  id, name: id, workFrom: 0, workTo: 24 * 60, takesWinback: true, noAnswerHour: null, winbackHour: null, ...over,
});
const rotation = (start: string, over: Partial<ForcedRotation> = {}): ForcedRotation => ({ start, slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false, ...over });
const settings = (over: Partial<CenterSettings> = {}): CenterSettings => ({ ...structuredClone(CENTER_SETTINGS_TODAY), ...over });
const forced = (noAnswer: ForcedRotation | null, winback: ForcedRotation | null = null) => settings({ forced: { noAnswer, winback } });
const at = (hour: number, minute = 0) => hour * 60 + minute;

const decide = (s: CenterSettings, onDuty: CenterAgent[], puller: CenterAgent, minute: number) => decidePull(s, { onDuty, puller, minute })!;
const buckets = (d: PullDecision) => d.choices.map((c) => c.bucket);
const [a, b, c] = [agent('a'), agent('b'), agent('c')];

describe('a store that saved nothing', () => {
  it('has no decision at all — the engine keeps its own order, at any minute', () => {
    for (const minute of [0, at(11), at(18, 30), at(23, 59)]) {
      expect(decidePull(settings(), { onDuty: [a, b], puller: a, minute })).toBeNull();
    }
  });
});

describe('the saved order', () => {
  const saved = settings({ pullOrder: ['NEW', 'WINBACK', 'NO_ANSWER_DUE', 'DEFERRED_DUE'] });

  it('is walked as saved, and nothing is forced', () => {
    const d = decide(saved, [a, b], a, at(18));
    expect(buckets(d)).toEqual(['NEW', 'WINBACK', 'NO_ANSWER_DUE', 'DEFERRED_DUE']);
    expect(d.choices.every((x) => x.reason === 'PULL_ORDER')).toBe(true);
    expect(d).toMatchObject({ forced: [], newAhead: null });
  });

  it('never offers winback to somebody whose seat does not take it', () => {
    const no = agent('a', { takesWinback: false });
    expect(buckets(decide(saved, [no, b], no, at(18)))).toEqual(['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE']);
  });
});

describe('forced hours', () => {
  const s = forced(rotation('18:00'));

  it('puts her hour ahead of «الجديد», which stays first for the others; the rest of the order stands behind it', () => {
    const hers = decide(s, [a, b], a, at(18, 30));
    expect(buckets(hers)).toEqual(['NO_ANSWER_DUE', 'NEW', 'DEFERRED_DUE', 'WINBACK']);
    expect(hers.choices[0].reason).toBe('FORCED_HOUR');
    expect(hers).toMatchObject({ forced: [{ bucket: 'NO_ANSWER_DUE', from: at(18), to: at(19) }], newAhead: null });
    expect(buckets(decide(s, [a, b], b, at(18, 30)))).toEqual(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK']);
  });

  it('starts on its first minute and ends before the next one’s', () => {
    expect(decide(s, [a, b], a, at(17, 59)).forced).toEqual([]);
    expect(decide(s, [a, b], a, at(18)).forced).toHaveLength(1);
    expect(decide(s, [a, b], a, at(19)).forced).toEqual([]);
    expect(decide(s, [a, b], b, at(19)).forced).toHaveLength(1);
  });

  it('is counted among those on duty: when the first has not checked in, the second takes the first slot', () => {
    expect(decide(s, [a, b, c], b, at(18)).forced).toEqual([]);
    expect(decide(s, [b, c], b, at(18)).forced).toHaveLength(1);
  });

  it('«الجديد بيقطعها» puts «الجديد» first and her hour right behind it', () => {
    const d = decide(forced(rotation('18:00', { newInterrupts: true })), [a, b], a, at(18));
    expect(buckets(d)).toEqual(['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']);
    expect(d.newAhead).toBe('NEW_INTERRUPTS');
  });

  it('alone on duty nothing blocks: «الجديد» first, then her hour, then the order', () => {
    const d = decide(s, [a], a, at(18));
    expect(buckets(d)).toEqual(['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK']);
    expect(d.choices[1].reason).toBe('FORCED_HOUR');
    expect(d.newAhead).toBe('ALONE');
  });

  it('when fewer check in than the desk holds and all of them land in one slot, «الجديد» is first for each', () => {
    const pair = forced(rotation('18:00', { agentsAtOnce: 2 }));
    expect(findConflicts(pair, { agents: [a, b, c], offers: [] })).toEqual([]);
    for (const puller of [a, b]) {
      const d = decide(pair, [a, b], puller, at(18));
      expect(buckets(d)[0]).toBe('NEW');
      expect(d.newAhead).toBe('EVERYBODY_FORCED');
    }
    // With all three on duty the third is free, so the two stay forced.
    expect(buckets(decide(pair, [a, b, c], a, at(18)))[0]).toBe('NO_ANSWER_DUE');
  });

  it('somebody pulling without being on duty has no turn in any rotation', () => {
    const d = decide(s, [a, b], c, at(18));
    expect(d.forced).toEqual([]);
    expect(buckets(d)[0]).toBe('NEW');
  });

  it('her own special hour is where it says', () => {
    const early = agent('b', { noAnswerHour: at(12) });
    expect(buckets(decide(s, [a, early], early, at(12)))[0]).toBe('NO_ANSWER_DUE');
    expect(decide(s, [a, early], early, at(19)).forced).toEqual([]);
  });

  it('in two hours at once, the one «الجديد» does not interrupt is ahead of it and the other behind', () => {
    const both = forced(rotation('18:00'), rotation('18:00', { newInterrupts: true }));
    const d = decide(both, [a, b], a, at(18));
    expect(buckets(d)).toEqual(['NO_ANSWER_DUE', 'NEW', 'WINBACK', 'DEFERRED_DUE']);
    expect(d.forced.map((f) => f.bucket)).toEqual(['NO_ANSWER_DUE', 'WINBACK']);
    expect(d.newAhead).toBeNull();
  });
});

describe('at no minute is everybody forced away from «الجديد»', () => {
  const desks: CenterAgent[][] = [
    [a],
    [a, b],
    [a, b, c],
    [a, b, c, agent('d')],
    [agent('a', { takesWinback: false }), b, c],
    [agent('a', { noAnswerHour: at(19), winbackHour: at(19) }), agent('b', { noAnswerHour: at(19) })],
  ];
  const starts = ['18:00', '18:30', '19:00'];

  it('for every desk, group size, start, and part of the desk that checked in', () => {
    let checked = 0;
    for (const desk of desks) {
      // Every non-empty part of the desk, in turn order.
      for (let mask = 1; mask < 1 << desk.length; mask++) {
        const onDuty = desk.filter((_, i) => mask & (1 << i));
        for (let k = 1; k <= 4; k++) {
          for (const first of starts) {
            for (const second of [null, ...starts]) {
              for (const newInterrupts of [false, true]) {
                const s = forced(rotation(first, { agentsAtOnce: k, newInterrupts }), second === null ? null : rotation(second, { agentsAtOnce: k }));
                for (let minute = at(17, 30); minute <= at(23, 30); minute += 30) {
                  const decisions = onDuty.map((puller) => decide(s, onDuty, puller, minute));
                  expect(decisions.some((d) => buckets(d)[0] === 'NEW')).toBe(true);
                  for (const d of decisions) {
                    const list = buckets(d);
                    expect(new Set(list).size).toBe(list.length);
                    expect(list).toContain<PullBucket>('NEW');
                    expect(PULL_BUCKETS.filter((x) => x !== 'WINBACK').every((x) => list.includes(x))).toBe(true);
                  }
                  checked++;
                }
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  }, 120_000);
});
