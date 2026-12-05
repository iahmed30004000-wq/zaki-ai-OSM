import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WRONG_NUMBER_SOURCES, MAX_WRONG_NUMBER_SOURCES, WRONG_NUMBER_RULE_AR, parseWrongNumberSources, validateWrongNumberSources, wrongNumberEnd,
} from './wrong-number';
import { REJECTION_REASONS } from './confirmation-workflow';

/**
 * DEFINITION OF DONE — the pure half of «رقم خاطئ» by source (item D): the default list is the moderator and the replies system; a listed source (or a moderator's
 * order, when MODERATOR is listed) goes to ISSUE, anything else — an unknown, empty or missing source — to REJECT; the list validates whole; the reason code `WRONG_NUMBER`
 * is the one that already existed (no code added or renamed).
 */
describe('wrongNumberEnd', () => {
  const D = [...DEFAULT_WRONG_NUMBER_SOURCES];
  it('the default is the moderator and the replies system', () => {
    expect(D).toEqual(['MODERATOR', 'AIresponse']);
    expect(wrongNumberEnd({ source: 'Manual', moderatorId: 'm' }, D)).toBe('ISSUE');
    expect(wrongNumberEnd({ source: 'AIresponse', moderatorId: null }, D)).toBe('ISSUE');
    expect(wrongNumberEnd({ source: ' airesponse ' }, D)).toBe('ISSUE');
  });
  it('every other source, an empty one and a missing one are «other» → REJECT', () => {
    for (const source of ['Landing Page', 'Store', 'Website', '', '   ', null, undefined]) {
      expect(wrongNumberEnd({ source, moderatorId: null }, D), String(source)).toBe('REJECT');
    }
  });
  it('MODERATOR out of the list stops a moderator’s order going to issues; a listed name brings its orders in', () => {
    expect(wrongNumberEnd({ source: 'Manual', moderatorId: 'm' }, ['AIresponse'])).toBe('REJECT');
    expect(wrongNumberEnd({ source: 'Landing Page' }, ['landing page'])).toBe('ISSUE');
    expect(wrongNumberEnd({ source: 'Manual', moderatorId: 'm' }, [])).toBe('REJECT');
  });
});

describe('the list validates whole', () => {
  it('trims, drops repeats (case aside), keeps the order', () => {
    expect(validateWrongNumberSources({ sources: [' Store ', 'store', 'moderator', 'X'] })).toEqual({ ok: true, sources: ['Store', 'MODERATOR', 'X'] });
  });
  it.each([
    [undefined], [null], ['x'], [{ sources: 'x' }], [{ sources: [1] }], [{ sources: [''] }], [{ sources: ['a'.repeat(61)] }],
    [{ sources: Array.from({ length: MAX_WRONG_NUMBER_SOURCES + 1 }, (_, i) => `s${i}`) }],
  ])('refuses %j with an Arabic sentence', (input) => {
    const out = validateWrongNumberSources(input);
    expect(out.ok).toBe(false);
    expect(out.ok ? '' : out.errorAr).toMatch(/[؀-ۿ]/);
  });
  it('a stored value that is not a valid list is the default', () => {
    expect(parseWrongNumberSources('nope')).toEqual(['MODERATOR', 'AIresponse']);
    expect(parseWrongNumberSources(['A'])).toEqual(['A']);
  });
  it('says the rule in one Arabic sentence', () => {
    expect(WRONG_NUMBER_RULE_AR).toMatch(/رقم خاطئ/);
  });
});

describe('the reason code', () => {
  it('WRONG_NUMBER was already one of the codes, once', () => {
    expect(REJECTION_REASONS.filter((r) => r === 'WRONG_NUMBER')).toHaveLength(1);
  });
});
