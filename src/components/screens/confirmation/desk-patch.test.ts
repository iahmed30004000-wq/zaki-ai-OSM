import { describe, expect, it } from 'vitest';
import { patchOneOrder, type DeskLayout } from './desk-patch';

/** F-48 / A-028 — the patch puts the one card into the desk held and takes the layout from the server; any disagreement about another order refuses. */
type Card = { id: string; v: number; dueNow?: boolean };
type Desk = { work: Card[]; noAnswer: Card[]; due?: { count: number }; waitingLater: number; closedToday: Card[] };
const c = (id: string, v = 1): Card => ({ id, v });
const held: Desk = { work: [c('a'), c('b')], noAnswer: [c('c')], due: { count: 2 }, waitingLater: 0, closedToday: [] };
const answer = (layout: DeskLayout, work: Card[], noAnswer: Card[], extra: Partial<Desk> = {}): Desk & { partial: DeskLayout } => ({
  work, noAnswer, due: { count: 1 }, waitingLater: 3, closedToday: [], ...extra, partial: layout,
});

describe('patchOneOrder', () => {
  it('the changed card replaces the old one in place, the others are the held ones, and the rest of the answer is the server\'s', () => {
    const out = patchOneOrder(held, answer({ id: 'a', work: ['a', 'b'], noAnswer: ['c'] }, [c('a', 2)], []))!;
    expect(out.work).toEqual([c('a', 2), c('b')]);
    expect(out.noAnswer).toEqual([c('c')]);
    expect(out.due).toEqual({ count: 1 });
    expect(out.waitingLater).toBe(3);
    expect('partial' in out).toBe(false);
    // the cards the answer did not carry are the very objects held
    expect(out.work[1]).toBe(held.work[1]);
  });

  it('the order moved to the other tab: it is there, in the place the server gave it', () => {
    const out = patchOneOrder(held, answer({ id: 'a', work: ['b'], noAnswer: ['a', 'c'] }, [], [c('a', 2)]))!;
    expect(out.work.map((x) => x.id)).toEqual(['b']);
    expect(out.noAnswer).toEqual([c('a', 2), c('c')]);
  });

  it('the order left her desk: no card, and it is gone from both lists', () => {
    const out = patchOneOrder(held, answer({ id: 'a', work: ['b'], noAnswer: ['c'] }, [], []))!;
    expect(out.work.map((x) => x.id)).toEqual(['b']);
    expect(out.noAnswer.map((x) => x.id)).toEqual(['c']);
  });

  it('refuses when ANOTHER order sits elsewhere than the screen holds it (a call fell due), or came, or left', () => {
    expect(patchOneOrder(held, answer({ id: 'a', work: ['a', 'b', 'c'], noAnswer: [] }, [c('a', 2)], []))).toBeNull(); // c changed tab
    expect(patchOneOrder(held, answer({ id: 'a', work: ['a', 'b', 'z'], noAnswer: ['c'] }, [c('a', 2)], []))).toBeNull(); // z came
    expect(patchOneOrder(held, answer({ id: 'a', work: ['a'], noAnswer: ['c'] }, [c('a', 2)], []))).toBeNull(); // b left
  });

  it('refuses when another card says «not due» and the server says it is due now (or the reverse): the card is stale', () => {
    const withDue: Desk = { ...held, work: [{ ...c('a'), dueNow: true }, { ...c('b'), dueNow: false }] };
    const ok = answer({ id: 'a', work: ['a', 'b'], noAnswer: ['c'], due: { a: true, b: false, c: false } }, [{ ...c('a', 2), dueNow: false }], []);
    expect(patchOneOrder(withDue, ok)).not.toBeNull();
    const aDateArrived = answer({ id: 'a', work: ['a', 'b'], noAnswer: ['c'], due: { a: false, b: true, c: false } }, [c('a', 2)], []);
    expect(patchOneOrder(withDue, aDateArrived)).toBeNull();
  });

  it('refuses an answer it cannot read: no layout, no desk held, or a layout and a card that disagree', () => {
    expect(patchOneOrder(held, { work: [], noAnswer: [], waitingLater: 0, closedToday: [] })).toBeNull();
    expect(patchOneOrder(null, answer({ id: 'a', work: ['a'], noAnswer: [] }, [c('a')], []))).toBeNull();
    expect(patchOneOrder(held, answer({ id: 'a', work: ['a', 'b'], noAnswer: ['c'] }, [], []))).toBeNull(); // listed but no card
    expect(patchOneOrder(held, answer({ id: 'a', work: ['b'], noAnswer: ['c'] }, [c('a')], []))).toBeNull(); // a card but not listed
    expect(patchOneOrder(held, answer({ id: 'a', work: ['a', 'b'], noAnswer: ['a', 'c'] }, [c('a', 2)], []))).toBeNull(); // listed twice
  });
});
