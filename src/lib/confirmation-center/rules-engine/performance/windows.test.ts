import { describe, expect, it } from 'vitest';
import type { EngineDocument, Rule } from '../model';
import type { EngineStoreDocument } from '../storage';
import { activeWindows, ruleActiveIn, ruleLives } from './windows';

const T = (h: number) => Date.UTC(2026, 11, 1, h);
const iso = (h: number) => new Date(T(h)).toISOString();

const rule = (over: Partial<Rule> = {}): Rule => ({ id: 'r1', nameAr: 'قاعدة تجريبية', enabled: true, locked: false, blend: 'REPLACE', when: { schedule: null, days: null, validity: null, event: null, conditions: [] } as unknown as Rule['when'], filters: null, then: [], limits: {}, end: null, oneOff: false, ...over });
const doc = (over: Partial<EngineDocument> = {}): EngineDocument => ({ version: 1, enabled: true, rules: [rule()], plans: [], assignments: [{ id: 'a1', ruleId: 'r1', userIds: ['u1'], roleIds: [] }], ...over });
/** current from hour 10; previous = [{rule, replacedAt}] newest first. */
const stored = (current: EngineDocument, previous: { rule: EngineDocument; at: number }[], effectiveAt = T(10)): EngineStoreDocument => ({
  v: 1, current, effectiveAt: new Date(effectiveAt).toISOString(), savedAt: new Date(effectiveAt).toISOString(), byUserId: null, previous: previous.map((p) => ({ rule: p.rule, replacedAt: new Date(p.at).toISOString(), byUserId: null })),
});

describe('the windows a rule was active', () => {
  it('a rule never stored, off, locked, unassigned or in a disabled plan is never active', () => {
    expect(activeWindows(null, 'r1', T(20))).toEqual([]);
    const off = [rule({ enabled: false }), rule({ locked: true })];
    for (const r of off) expect(ruleActiveIn(doc({ rules: [r] }), r)).toBe(false);
    expect(ruleActiveIn(doc({ assignments: [] }), rule())).toBe(false);
    expect(ruleActiveIn(doc({ enabled: false }), rule())).toBe(false);
    expect(ruleActiveIn(doc({ plans: [{ id: 'p', nameAr: 'خطة', enabled: false, ruleIds: ['r1'] }] }), rule())).toBe(false);
    expect(ruleActiveIn(doc({ plans: [{ id: 'p', nameAr: 'خطة', enabled: true, ruleIds: ['r1'] }] }), rule())).toBe(true);
  });

  it('a rule switched ON, OFF and ON again has two windows, oldest first', () => {
    const on = doc();
    const off = doc({ rules: [rule({ enabled: false })] });
    // on until 12, off 12–14, on from 14 (current); the oldest version reaches back without a known start.
    const s = stored(on, [{ rule: off, at: T(14) }, { rule: on, at: T(12) }], T(14));
    expect(activeWindows(s, 'r1', T(20))).toEqual([{ fromMs: Number.NEGATIVE_INFINITY, toMs: T(12) }, { fromMs: T(14), toMs: T(20) }]);
  });

  it('adjacent versions in which it stays active are one window', () => {
    const on = doc();
    const s = stored(on, [{ rule: on, at: T(10) }]);
    expect(activeWindows(s, 'r1', T(20))).toEqual([{ fromMs: Number.NEGATIVE_INFINITY, toMs: T(20) }]);
  });

  it('a one-off that ENDED is active only from its start to its end — in every version', () => {
    const ended = rule({ oneOff: true, startedAt: iso(11), endedAt: iso(13), endReason: 'MANUAL' });
    const d = doc({ rules: [ended] });
    const s = stored(d, [{ rule: d, at: T(10) }]);
    expect(activeWindows(s, 'r1', T(20))).toEqual([{ fromMs: T(11), toMs: T(13) }]);
    expect(ruleLives(s, T(20))).toEqual([{ ruleId: 'r1', everActive: true, activeNow: false, ended: true }]);
  });

  it('a pending version (not yet in force) is not counted before its moment; windows never pass «now»', () => {
    const on = doc();
    const off = doc({ rules: [rule({ enabled: false })] });
    const s = stored(on, [{ rule: off, at: T(30) }], T(30));
    expect(activeWindows(s, 'r1', T(20))).toEqual([]);
    expect(activeWindows(stored(on, []), 'r1', T(12))).toEqual([{ fromMs: T(10), toMs: T(12) }]);
  });

  it('lives: active now, ever active, and a rule that never was; sorted by id whatever the storage order', () => {
    const d = doc({ rules: [rule({ id: 'r2', nameAr: 'ب' }), rule()], assignments: [{ id: 'a1', ruleId: 'r1', userIds: ['u1'], roleIds: [] }] });
    const lives = ruleLives(stored(d, []), T(12));
    expect(lives).toEqual([{ ruleId: 'r1', everActive: true, activeNow: true, ended: false }, { ruleId: 'r2', everActive: false, activeNow: false, ended: false }]);
  });
});
