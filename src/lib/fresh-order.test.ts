import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONFIRMATION_RULE_DEFAULT, CONFIRMATION_RULE_RANGES, validateConfirmationRule } from './confirmation-rule-settings';
import { FRESH_MINUTES_DEFAULT, freshCreatedWhere, freshSentenceAr, freshSince, isFreshOrder } from './fresh-order';

const NOW = Date.UTC(2026, 11, 5, 10, 0);
const young = (minutes: number, over: Partial<Parameters<typeof isFreshOrder>[0]> = {}) => ({ confirmationStatus: 'NEW', attempts: 0, createdAtMs: NOW - minutes * 60_000, ...over });

describe('«طازج» — the one definition', () => {
  it('the setting defaults to 120 minutes, and the rule’s default is the same number', () => {
    expect(FRESH_MINUTES_DEFAULT).toBe(120);
    expect(CONFIRMATION_RULE_DEFAULT.freshMinutes).toBe(FRESH_MINUTES_DEFAULT);
  });

  it('a NEW order that was never pulled, at or under the age, is fresh — one minute over is not', () => {
    expect(isFreshOrder(young(119), NOW)).toBe(true);
    expect(isFreshOrder(young(120), NOW)).toBe(true);
    expect(isFreshOrder(young(121), NOW)).toBe(false);
    expect(isFreshOrder(young(30), NOW, 20)).toBe(false);
  });

  it('an order that was rung, or is no longer NEW, is never fresh', () => {
    expect(isFreshOrder(young(1, { attempts: 1 }), NOW)).toBe(false);
    expect(isFreshOrder(young(1, { confirmationStatus: 'POSTPONED' }), NOW)).toBe(false);
  });

  it('the database half is the same line as the instant', () => {
    const now = new Date(NOW);
    expect(freshSince(now, 120).getTime()).toBe(NOW - 7_200_000);
    expect(freshCreatedWhere(now, 120)).toEqual({ createdAt: { gte: freshSince(now, 120) } });
  });

  it('the sentence names the number it is given', () => {
    expect(freshSentenceAr(90)).toContain('90 دقيقة');
    expect(freshSentenceAr()).toContain(`${FRESH_MINUTES_DEFAULT} دقيقة`);
  });

  it('the owner’s setting has a validated range, and an Arabic sentence when it is outside', () => {
    const base = { ...CONFIRMATION_RULE_DEFAULT };
    expect(CONFIRMATION_RULE_RANGES.freshMinutes).toEqual({ min: 5, max: 720 });
    expect(validateConfirmationRule({ ...base, freshMinutes: 720 }).ok).toBe(true);
    const bad = validateConfirmationRule({ ...base, freshMinutes: 721 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.field).toBe('freshMinutes');
      expect(bad.error).toContain('مدة الطلب الطازج');
    }
    expect(validateConfirmationRule({ ...base, freshMinutes: 4 }).ok).toBe(false);
  });

  it('nobody keeps a number of their own: the old constant is gone and the readers ask this file', () => {
    expect(readFileSync('src/lib/no-answer-watch.ts', 'utf8')).not.toContain('FRESH_NEW_HOURS');
    expect(readFileSync('src/lib/no-answer-watch.ts', 'utf8')).toContain("from './fresh-order'");
    expect(readFileSync('src/lib/confirmation-queue.ts', 'utf8')).toContain('freshCreatedWhere');
    expect(readFileSync('src/lib/confirmation-center/rules-engine/sort.ts', 'utf8')).not.toMatch(/p\.minutes/);
  });
});
