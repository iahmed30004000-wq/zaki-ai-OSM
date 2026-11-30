import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({ db: {} }));

import { pickNextCandidate, type PullStep } from './confirmation-queue';

/**
 * EVERY PULL SAYS WHY (the centre's stage 2, first part) — the step of the pick that dealt the order is named, and naming it asks the database nothing new:
 * the same queries, in the same order, with or without somebody listening.
 */

const NOW = new Date('2026-11-20T12:00:00.000Z');
const scope = { companyId: 'c1', storeId: 's1' };

/** A queue where the pick's n-th question is the first one answered. */
function queueAnsweringAt(n: number) {
  const asked: unknown[] = [];
  const findFirst = vi.fn(async (query: unknown) => {
    asked.push(query);
    return asked.length === n ? { id: 'o1' } : null;
  });
  return { tx: { order: { findFirst } } as never, asked };
}

describe('the pick names the step that dealt the order', () => {
  it.each<[number, PullStep]>([
    [1, 'NEW'],
    [2, 'POSTPONED_DUE'],
    [3, 'OLDEST'],
  ])('the answer to question %i is «%s», and the queries are the same ones nobody listening asks', async (n, step) => {
    const heard = queueAnsweringAt(n);
    const told: { step?: PullStep } = {};
    expect(await pickNextCandidate(heard.tx, scope, NOW, undefined, { told })).toBe('o1');
    expect(told.step).toBe(step);

    const silent = queueAnsweringAt(n);
    expect(await pickNextCandidate(silent.tx, scope, NOW)).toBe('o1');
    expect(silent.asked).toEqual(heard.asked);
  });

  it('an empty queue names nothing', async () => {
    const told: { step?: PullStep } = {};
    expect(await pickNextCandidate(queueAnsweringAt(99).tx, scope, NOW, undefined, { told })).toBeNull();
    expect(told.step).toBeUndefined();
  });
});
