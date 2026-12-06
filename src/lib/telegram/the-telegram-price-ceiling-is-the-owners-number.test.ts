import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_NUMBER_DEFAULTS, GAME_NUMBER_DEFS, gameNumbersFrom, validateGameNumbers } from '../game-numbers';
import { parseAdvertisedPrice } from './order-creation';

/**
 * The ceiling on a Telegram order's advertised total was `MAX_UNIT_PRICE = 100_000` in code. Ahmed (5/12): «أي شي لازم يكون كوستمايز» — it is the owner's number now («أرقام اللعبة» ·
 * `maxAdvertisedTotal`), the default is the old 100,000, so a store that wrote nothing behaves exactly as before. It only decides whether a written price is accepted: no figure is computed from it.
 */
describe('the Telegram price ceiling', () => {
  it('is 100,000 until the owner writes another: the same answers as before', () => {
    expect(GAME_NUMBER_DEFAULTS.maxAdvertisedTotal).toBe(100_000);
    expect(parseAdvertisedPrice('100000 دولار')).toBe(100_000);
    expect(parseAdvertisedPrice('100001 دولار')).toBeNull();
    expect(parseAdvertisedPrice('45 دولار', 2)).toBe(45);
    expect(parseAdvertisedPrice('٤٥ دولار')).toBe(45);
    expect(parseAdvertisedPrice('-5')).toBeNull();
  });

  it('is the owner’s number when he writes one, for his store', () => {
    const mine = gameNumbersFrom({ maxAdvertisedTotal: 500 }).maxAdvertisedTotal;
    expect(mine).toBe(500);
    expect(parseAdvertisedPrice('500', 2, mine)).toBe(500);
    expect(parseAdvertisedPrice('501', 2, mine)).toBeNull();
    const higher = gameNumbersFrom({ maxAdvertisedTotal: 5_000_000 }).maxAdvertisedTotal;
    expect(parseAdvertisedPrice('250000', 2, higher)).toBe(250_000);
  });

  it('has its range and sentence like every owner number: an out-of-range or fractional value is ignored and the default answers', () => {
    expect(GAME_NUMBER_DEFS.maxAdvertisedTotal.min).toBe(1);
    expect(validateGameNumbers({ maxAdvertisedTotal: 0 }).ok).toBe(false);
    expect(validateGameNumbers({ maxAdvertisedTotal: 12.5 }).ok).toBe(false);
    expect(validateGameNumbers({ maxAdvertisedTotal: 2_000 }).ok).toBe(true);
    expect(gameNumbersFrom({ maxAdvertisedTotal: 0 }).maxAdvertisedTotal).toBe(100_000);
  });

  it('the door reads it once per message from the owner’s settings, and the creator holds no number of its own', () => {
    const inbound = readFileSync(join(__dirname, 'inbound.ts'), 'utf8');
    expect(inbound).toContain('readGameNumbers(db, companyId)');
    expect(inbound).toContain('parseAdvertisedPrice(priceText, country.minorUnit, maxAdvertisedTotal)');
    expect(readFileSync(join(__dirname, 'order-creation.ts'), 'utf8')).not.toMatch(/MAX_UNIT_PRICE|100_000/);
  });
});
