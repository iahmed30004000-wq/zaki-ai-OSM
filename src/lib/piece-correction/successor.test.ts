import { describe, expect, it } from 'vitest';
import { matchSuccessor } from './successor';

const opts = (labels: Record<string, string>) =>
  JSON.stringify([{ id: 'colour', name: 'اللون', values: Object.entries(labels).map(([id, label]) => ({ id, label })) }]);
const OLD = opts({ burgundy: 'خمري', navy: 'كحلي', black: 'أسود', grey: 'رمادي' });
const NEW = opts({ burgundy: 'عنابي', navy: 'كحلي', black: 'أسود', grey: 'رمادي' }); // one label renamed on the new side
const v = (id: string, value: string, status = 'ACTIVE') => ({ id, optionValues: JSON.stringify([value]), status });

describe('the successor is matched by option id and value id', () => {
  const successorRows = [v('n1', 'navy'), v('n2', 'burgundy'), v('n3', 'black'), v('n4', 'grey')];
  it('a renamed label still matches', () => {
    expect(matchSuccessor(OLD, v('o', 'burgundy'), NEW, successorRows)).toBe('n2');
  });
  it('grey matches grey (Case C)', () => {
    expect(matchSuccessor(OLD, v('o', 'grey'), NEW, successorRows)).toBe('n4');
  });
  it('no match when the successor has no such value, or it is archived', () => {
    expect(matchSuccessor(OLD, v('o', 'grey'), NEW, successorRows.slice(0, 3))).toBeNull();
    expect(matchSuccessor(OLD, v('o', 'grey'), NEW, [...successorRows.slice(0, 3), v('n4', 'grey', 'ARCHIVED')])).toBeNull();
  });
  it('a different option id never matches, even with the same value id', () => {
    const other = JSON.stringify([{ id: 'size', name: 'المقاس', values: [{ id: 'grey', label: 'x' }] }]);
    expect(matchSuccessor(OLD, v('o', 'grey'), other, [v('z', 'grey')])).toBeNull();
  });
});
