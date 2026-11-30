import { describe, expect, it } from 'vitest';
import { manualDoors, roomOf, spreadEvenly } from './manual-modes';

describe('which manual doors a store opens', () => {
  it('rules and AI open neither', () => {
    expect(manualDoors({ mode: 'RULES', manualSubMode: 'AGENTS_PICK' })).toEqual({ assign: false, pick: false });
    expect(manualDoors({ mode: 'AI', manualSubMode: 'AGENTS_PICK' })).toEqual({ assign: false, pick: false });
  });
  it('manual, supervisor assigns: only the supervisor’s door', () => {
    expect(manualDoors({ mode: 'MANUAL', manualSubMode: 'SUPERVISOR_ASSIGNS' })).toEqual({ assign: true, pick: false });
  });
  it('manual, agents pick: both (a supervisor may always help)', () => {
    expect(manualDoors({ mode: 'MANUAL', manualSubMode: 'AGENTS_PICK' })).toEqual({ assign: true, pick: true });
  });
});

describe('spread the queue evenly', () => {
  it('goes to the lightest desk first and balances', () => {
    const plan = spreadEvenly(['a', 'b', 'c', 'd'], [
      { id: 'x', inHand: 0, room: 10 },
      { id: 'y', inHand: 2, room: 10 },
    ]);
    expect(plan.gives.map((g) => g.agentId)).toEqual(['x', 'x', 'x', 'y']);
    expect(plan.left).toEqual([]);
  });
  it('never past anybody’s room; what nobody has room for stays in the queue', () => {
    const plan = spreadEvenly(['a', 'b', 'c'], [
      { id: 'x', inHand: 0, room: 1 },
      { id: 'y', inHand: 0, room: 1 },
    ]);
    expect(plan.gives).toHaveLength(2);
    expect(plan.left).toEqual(['c']);
  });
  it('an agent with no room gets nothing', () => {
    const plan = spreadEvenly(['a', 'b'], [
      { id: 'x', inHand: 0, room: 0 },
      { id: 'y', inHand: 5, room: 5 },
    ]);
    expect(plan.gives.every((g) => g.agentId === 'y')).toBe(true);
  });
  it('nobody on duty: all stay', () => {
    expect(spreadEvenly(['a'], [])).toEqual({ gives: [], left: ['a'] });
  });
});

describe('room', () => {
  it('is the smaller of the hand limit and the no-attempt cap, never negative, holds counted', () => {
    expect(roomOf({ total: 2, heldForHer: 1, withoutAttempt: 0 }, 5, 40)).toBe(2);
    expect(roomOf({ total: 0, withoutAttempt: 39 }, 5, 40)).toBe(1);
    expect(roomOf({ total: 9, withoutAttempt: 50 }, 5, 40)).toBe(0);
  });
});
