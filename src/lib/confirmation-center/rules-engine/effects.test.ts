import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { heldBuckets, noticesOf } from './effects';
import type { Effect } from './resolve';

const postpone = (bucket: string, minutes: number, ruleId = 'r'): Effect => ({ ruleId, action: { action: 'POSTPONE', bucket, minutes } });
const notify = (textAr: string): Effect => ({ ruleId: 'n', action: { action: 'NOTIFY', textAr } });
const NOW = Date.UTC(2026, 11, 1, 10, 0);

describe('the effects the pull carries out', () => {
  it('a bucket is held only while her last pull from it is inside the minutes; never pulled = not held', () => {
    expect([...heldBuckets([postpone('NEW', 30)], { NEW: NOW - 10 * 60_000 }, NOW)]).toEqual(['NEW']);
    expect(heldBuckets([postpone('NEW', 30)], { NEW: NOW - 30 * 60_000 }, NOW).size).toBe(0);
    expect(heldBuckets([postpone('NEW', 30)], {}, NOW).size).toBe(0);
    expect(heldBuckets([], { NEW: NOW }, NOW).size).toBe(0);
  });
  it('the strongest layer (the last effect) has the last word on a bucket', () => {
    expect(heldBuckets([postpone('NEW', 60, 'weak'), postpone('NEW', 5, 'strong')], { NEW: NOW - 10 * 60_000 }, NOW).size).toBe(0);
  });
  it('the notices are the rule texts, once each', () => {
    expect(noticesOf([notify('أ'), notify('ب'), notify('أ'), postpone('NEW', 5)])).toEqual(['أ', 'ب']);
  });
  it('the file reads and writes no customer field', () => {
    const source = readFileSync(new URL('./effects.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/customer|phone|address|name\b|orderId/i);
  });
});
