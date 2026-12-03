import { describe, expect, it } from 'vitest';
import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';
import { moveSeat } from '@/components/confirmation/rules/seats-edit';
import { altStep, indexesAfterDrag, moveSeatTo } from './reorder';

/**
 * RE3e — THE PURE MOVES BEHIND THE THREE ORDERINGS. A drag by pointer and a drag by keyboard end in `indexesAfterDrag`; the shortcut ends in `altStep`; and a seat dropped
 * somewhere is the SAME arrangement the old «قدّم/أخّر» buttons made one step at a time (`moveSeat`, which the old screen still uses and which is not touched).
 */
const seat = (turn: number, userId: string | null): TurnSeat => ({ turn, userId, takesWinback: true, noAnswerHour: null, winbackHour: null });
const SEATS = [seat(1, 'a'), seat(2, 'b'), seat(3, 'c'), seat(4, null), seat(5, 'e')];

describe('indexesAfterDrag', () => {
  const ids = ['x', 'y', 'z'];
  it('a drop on another row says from → to', () => {
    expect(indexesAfterDrag(ids, { active: { id: 'x' }, over: { id: 'z' } })).toEqual({ from: 0, to: 2 });
    expect(indexesAfterDrag(ids, { active: { id: 'z' }, over: { id: 'y' } })).toEqual({ from: 2, to: 1 });
  });
  it.each([
    ['a drop on nothing', { active: { id: 'x' }, over: null }],
    ['a drop on itself', { active: { id: 'y' }, over: { id: 'y' } }],
    ['a row that is not in this list (the locked one, another list)', { active: { id: 'NEW' }, over: { id: 'y' } }],
    ['a drop onto a row that is not in this list', { active: { id: 'x' }, over: { id: 'NEW' } }],
  ])('%s moves nothing', (_n, e) => {
    expect(indexesAfterDrag(ids, e)).toBeNull();
  });
});

describe('altStep — Alt+↑ / Alt+↓ and nothing else', () => {
  it('Alt+↑ is one place up, Alt+↓ one place down', () => {
    expect(altStep({ key: 'ArrowUp', altKey: true }, 2, 4)).toBe(1);
    expect(altStep({ key: 'ArrowDown', altKey: true }, 2, 4)).toBe(3);
  });
  it('at the edge there is nowhere to go', () => {
    expect(altStep({ key: 'ArrowUp', altKey: true }, 0, 4)).toBeNull();
    expect(altStep({ key: 'ArrowDown', altKey: true }, 3, 4)).toBeNull();
  });
  it('NEGATIVE: the arrow alone, other keys, and Alt with a second modifier are not the shortcut', () => {
    expect(altStep({ key: 'ArrowUp', altKey: false }, 2, 4)).toBeNull();
    expect(altStep({ key: ' ', altKey: true }, 2, 4)).toBeNull();
    expect(altStep({ key: 'ArrowLeft', altKey: true }, 2, 4)).toBeNull();
    expect(altStep({ key: 'ArrowUp', altKey: true, ctrlKey: true }, 2, 4)).toBeNull();
    expect(altStep({ key: 'ArrowUp', altKey: true, shiftKey: true }, 2, 4)).toBeNull();
  });
});

describe('moveSeatTo — a seat dropped at a place is the old buttons pressed that many times', () => {
  it('equals `moveSeat` repeated, for every from/to', () => {
    let checked = 0;
    for (let from = 0; from < SEATS.length; from++) {
      for (let to = 0; to < SEATS.length; to++) {
        let expected = SEATS as TurnSeat[];
        const by = to > from ? 1 : -1;
        for (let step = from; step !== to; step += by) expected = moveSeat(expected, step + 1, by);
        expect(moveSeatTo(SEATS, from, to), `${from}→${to}`).toEqual(expected);
        checked++;
      }
    }
    expect(checked).toBe(25);
  });
  it('turns are renumbered 1…n in the order shown, and nobody is lost or doubled', () => {
    const out = moveSeatTo(SEATS, 0, 4);
    expect(out.map((s) => s.turn)).toEqual([1, 2, 3, 4, 5]);
    expect(out.map((s) => s.userId)).toEqual(['b', 'c', null, 'e', 'a']);
  });
  it('out of range or the same place moves nothing', () => {
    for (const [from, to] of [[1, 1], [-1, 2], [0, 9], [9, 0]]) expect(moveSeatTo(SEATS, from, to)).toEqual(SEATS);
  });
});
