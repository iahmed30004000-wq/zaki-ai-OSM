import { describe, expect, it } from 'vitest';
import { comboOfRow, copyPrevious, countLeft, emptyRow, pick, resizeRows, rowsToUnits, soldOutEntirely, unitsToRows, valueIsShut, type PieceCombo, type PieceRow } from './piece-rows';

/**
 * DEFINITION OF DONE — the piece rows of a card (card v2, Part 5): the count left of a value is the shelf minus what the OTHER rows of this order already took; a value at 0 is shut unless the row
 * holds it; changing an earlier option clears the later ones; «مثل اللي قبلها» copies the row above, or only its first option when that combination has none left; the units sent to the door
 * are complete or nothing; a smaller offer keeps the picks of the rows that remain.
 */
// two colours × two sizes: red-L has 2 on the shelf, red-XL 0, blue-L 1, blue-XL 5
const COMBOS: PieceCombo[] = [
  { id: 'rL', values: ['red', 'L'] },
  { id: 'rXL', values: ['red', 'XL'] },
  { id: 'bL', values: ['blue', 'L'] },
  { id: 'bXL', values: ['blue', 'XL'] },
];
const FREE = { rL: 2, rXL: 0, bL: 1, bXL: 5 };

describe('count left', () => {
  it('a colour is the sum of its sizes; a size is its own combination', () => {
    const rows: PieceRow[] = [emptyRow(2)];
    expect(countLeft(COMBOS, FREE, rows, 0, 0, 'red')).toBe(2);
    expect(countLeft(COMBOS, FREE, rows, 0, 0, 'blue')).toBe(6);
    const withRed: PieceRow[] = [['red', null]];
    expect(countLeft(COMBOS, FREE, withRed, 0, 1, 'L')).toBe(2);
    expect(countLeft(COMBOS, FREE, withRed, 0, 1, 'XL')).toBe(0);
  });

  it('what the other rows already took is taken off, what this row holds is not', () => {
    const rows: PieceRow[] = [['blue', 'L'], ['blue', null]];
    // blue-L has 1 and row 0 holds it: row 1 sees none left
    expect(countLeft(COMBOS, FREE, rows, 1, 1, 'L')).toBe(0);
    // row 0 itself still sees its own piece (the others took nothing)
    expect(countLeft(COMBOS, FREE, rows, 0, 1, 'L')).toBe(1);
  });

  it('a value at 0 is shut — unless the row already holds it', () => {
    expect(valueIsShut(COMBOS, FREE, [['red', null]], 0, 1, 'XL')).toBe(true);
    expect(valueIsShut(COMBOS, FREE, [['red', 'XL']], 0, 1, 'XL')).toBe(false);
    expect(valueIsShut(COMBOS, FREE, [['red', null]], 0, 1, 'L')).toBe(false);
  });

  it('every value of the first option at 0 = nothing of the product can be picked', () => {
    expect(soldOutEntirely(COMBOS, FREE, ['red', 'blue'])).toBe(false);
    expect(soldOutEntirely(COMBOS, { rL: 0, rXL: 0, bL: 0, bXL: 0 }, ['red', 'blue'])).toBe(true);
    expect(soldOutEntirely(COMBOS, FREE, [])).toBe(false);
  });
});

describe('picking', () => {
  it('changing an earlier option clears the later ones', () => {
    expect(pick(['red', 'L'], 0, 'blue')).toEqual(['blue', null]);
    expect(pick(['red', null], 1, 'L')).toEqual(['red', 'L']);
  });
  it('a complete row names its combination, an unfinished one names none', () => {
    expect(comboOfRow(COMBOS, ['blue', 'XL'])?.id).toBe('bXL');
    expect(comboOfRow(COMBOS, ['blue', null])).toBeNull();
  });
});

describe('«مثل اللي قبلها»', () => {
  it('copies the whole row above while that combination has pieces left', () => {
    const rows: PieceRow[] = [['blue', 'XL'], emptyRow(2), emptyRow(2)];
    expect(copyPrevious(COMBOS, FREE, rows, 1)).toEqual(['blue', 'XL']);
  });
  it('copies only the first option when that combination has none left', () => {
    // blue-L has ONE piece, row 0 holds it: row 1 gets only «blue»
    const rows: PieceRow[] = [['blue', 'L'], emptyRow(2)];
    expect(copyPrevious(COMBOS, FREE, rows, 1)).toEqual(['blue', null]);
  });
  it('three pieces, one colour and size, two presses: the third copies the second', () => {
    let rows: PieceRow[] = [pick(pick(emptyRow(2), 0, 'blue'), 1, 'XL'), emptyRow(2), emptyRow(2)];
    rows[1] = copyPrevious(COMBOS, FREE, rows, 1);
    rows[2] = copyPrevious(COMBOS, FREE, rows, 2);
    expect(rowsToUnits(COMBOS, rows)).toEqual(['bXL', 'bXL', 'bXL']);
    rows = [...rows];
  });
  it('the first row has nothing above it', () => {
    expect(copyPrevious(COMBOS, FREE, [emptyRow(2)], 0)).toEqual([null, null]);
  });
});

describe('what goes to the door', () => {
  it('units are complete or nothing', () => {
    expect(rowsToUnits(COMBOS, [['red', 'L'], ['blue', null]])).toBeNull();
    expect(rowsToUnits(COMBOS, [['red', 'L'], ['blue', 'XL']])).toEqual(['rL', 'bXL']);
  });
  it('the rows of an order come from the combinations it already holds', () => {
    expect(unitsToRows(COMBOS, 2, ['bXL', null])).toEqual([['blue', 'XL'], [null, null]]);
  });
  it('a smaller offer keeps the picks of the rows that remain and drops the extra ones; a bigger one adds empty rows', () => {
    const rows: PieceRow[] = [['red', 'L'], ['blue', 'XL'], ['blue', 'L']];
    expect(resizeRows(rows, 2, 2)).toEqual([['red', 'L'], ['blue', 'XL']]);
    expect(resizeRows(rows.slice(0, 1), 2, 3)).toEqual([['red', 'L'], [null, null], [null, null]]);
  });
});
