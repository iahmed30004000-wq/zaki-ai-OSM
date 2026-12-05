import { describe, expect, it } from 'vitest';
import { validateRule, type Assignment, type EngineDocument, type Pattern, type Rule } from './model';
import { cursorOf, flatten, stepsFrom, type FlatStep, type PatternLine } from './pattern';
import { PATTERN_LIMITS, BUCKET_KEYS, type BucketKey, type QueueFacts } from './registry';
import { momentOf, resolve, type AgentContext, type BaseState } from './resolve';

/**
 * RE6 — the pattern's machine and its place in the resolver: pure, deterministic, always ends, the order of the arrays changes nothing, and a pattern that is off
 * (or in a forced hour, or has run its rounds) is the identity.
 */

const MIN = 60_000;
const DAY = Date.UTC(2026, 11, 1);
const NOW = DAY + 10 * 60 * MIN;
const leaf = (bucket: BucketKey | undefined, length: FlatStep['length']): FlatStep => ({ ...(bucket && { bucket }), length });
const orders = (n: number): FlatStep['length'] => ({ kind: 'ORDERS', n });
const minutes = (n: number): FlatStep['length'] => ({ kind: 'MINUTES', n });
const never = () => false;
const walk = (steps: FlatStep[], over: Partial<Parameters<typeof cursorOf>[0]> = {}) => cursorOf({ steps, lines: [], nowMs: NOW, dayStartMs: DAY, holds: never, ...over });
const lines = (...pairs: [number, number][]): PatternLine[] => pairs.map(([step, minute]) => ({ rule: 'p', step, atMs: DAY + minute * MIN }));

describe('flatten: groups are unrolled, a group\'s filter lies over every step in it', () => {
  it('unrolls nested groups in order', () => {
    const pattern: Pattern = { steps: [{ steps: [{ bucket: 'NEW', length: orders(1) }, { bucket: 'NO_ANSWER_DUE', length: orders(1) }], times: 2 }, { bucket: 'DEFERRED_DUE', length: orders(1) }] };
    expect(flatten(pattern).map((s) => s.bucket)).toEqual(['NEW', 'NO_ANSWER_DUE', 'NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE']);
  });
  it('lays the group filter over the step\'s own with AND', () => {
    const group = { op: 'AND' as const, items: [{ field: 'order.source', operator: 'is', value: 'B' }] };
    const own = { op: 'AND' as const, items: [{ field: 'order.age', operator: 'olderThan', value: 5 }] };
    const [first] = flatten({ steps: [{ steps: [{ bucket: 'NEW', filter: own, length: orders(1) }], times: 1, filter: group }] });
    expect(first.filter).toEqual({ op: 'AND', items: [group, own] });
  });
});

describe('the cursor', () => {
  const two = [leaf('NEW', orders(2)), leaf('NO_ANSWER_DUE', orders(1))];
  it('starts at the first step, with nothing dealt', () => expect(walk(two)).toMatchObject({ step: 0, used: 0 }));
  it('moves on after a step\'s orders and wraps round', () => {
    expect(walk(two, { lines: lines([0, 1], [0, 2]) })).toMatchObject({ step: 1, used: 0 });
    expect(walk(two, { lines: lines([0, 1], [0, 2], [1, 3]) })).toMatchObject({ step: 0, used: 0, rounds: 1 });
    expect(walk(two, { lines: lines([0, 1]) })).toMatchObject({ step: 0, used: 1 });
  });
  it('a pull from a step further on means the ones before it were empty: it moves there', () => {
    expect(walk(two, { lines: lines([1, 1]) })).toMatchObject({ step: 0, rounds: 1 });
  });
  it('ignores lines of a step the pattern no longer has', () => expect(walk(two, { lines: lines([9, 1], [-1, 2]) })).toMatchObject({ step: 0, used: 0 }));
  it('is null once the rounds are done (the identity)', () => {
    expect(walk(two, { times: 1, lines: lines([0, 1], [0, 2], [1, 3]) })).toBeNull();
    expect(walk(two, { times: 2, lines: lines([0, 1], [0, 2], [1, 3]) })).not.toBeNull();
  });
  it('a step to the next N-minute mark ends on the clock, not on the pulls', () => {
    const rhythm = [leaf('NO_ANSWER_DUE', orders(3)), leaf(undefined, { kind: 'CYCLE', n: 120 })];
    const first = walk(rhythm, { lines: lines([0, 601], [0, 602], [0, 603]), nowMs: DAY + 700 * MIN });
    expect(first).toMatchObject({ step: 1 });
    const after = walk(rhythm, { lines: lines([0, 601], [0, 602], [0, 603]), nowMs: DAY + 725 * MIN });
    expect(after).toMatchObject({ step: 0, used: 0, rounds: 1 });
  });
  it('a pattern of minutes only is read from the clock alone and never moves with the pulls', () => {
    const hours = [leaf('NO_ANSWER_DUE', minutes(60)), leaf('NEW', minutes(60))];
    expect(walk(hours, { nowMs: DAY + 10 * 60 * MIN })?.step).toBe(0);
    expect(walk(hours, { nowMs: DAY + 11 * 60 * MIN + 1 })?.step).toBe(1);
    expect(walk(hours, { nowMs: DAY + 11 * 60 * MIN + 1, lines: lines([0, 650], [0, 651]) })?.step).toBe(1);
  });
  it('a clock pattern stays in step from one day to the next (counted from the anchor)', () => {
    const three = [leaf('NO_ANSWER_DUE', minutes(60)), leaf('NEW', minutes(120))];
    const day2 = DAY + 24 * 60 * MIN;
    // 180-minute period; the anchor is yesterday's midnight: 24h = 8 periods, so today starts at step 0 too.
    expect(walk(three, { anchorMs: DAY, dayStartMs: day2, nowMs: day2 + 30 * MIN })?.step).toBe(0);
    expect(walk(three, { anchorMs: DAY, dayStartMs: day2, nowMs: day2 + 90 * MIN })?.step).toBe(1);
    // an anchor that makes the period not divide the day: 100-minute period, anchor 1 day before → phase continues.
    const odd = [leaf('NEW', minutes(40)), leaf('NO_ANSWER_DUE', minutes(60))];
    expect(walk(odd, { anchorMs: DAY, dayStartMs: day2, nowMs: day2 + 10 * MIN })?.step).toBe(1); // 1450 min % 100 = 50 → second half
  });
  it('a step «until a condition» ends the moment the condition holds now', () => {
    const until = [leaf('NEW', { kind: 'UNTIL', until: { op: 'AND', items: [{ field: 'time.hour', operator: 'gte', value: 12 }] } }), leaf('NO_ANSWER_DUE', orders(1))];
    expect(walk(until, { holds: never })?.step).toBe(0);
    expect(walk(until, { holds: () => true })?.step).toBe(1);
  });
  it('ALWAYS ENDS, whatever the data: every step instant, every condition true, the smallest minutes', () => {
    const instant = Array.from({ length: PATTERN_LIMITS.leavesMax }, () => leaf('NEW', { kind: 'UNTIL', until: { op: 'AND', items: [] } }));
    expect(() => walk(instant, { holds: () => true })).not.toThrow();
    const ones = Array.from({ length: PATTERN_LIMITS.leavesMax }, () => leaf('NEW', minutes(1)));
    expect(walk(ones, { anchorMs: DAY - 400 * 24 * 60 * MIN })).not.toBeUndefined();
    const marks = Array.from({ length: 4 }, () => leaf('NEW', { kind: 'CYCLE', n: 1 }));
    expect(walk(marks)).not.toBeUndefined();
  });
  it('is deterministic: the same inputs, the same cursor', () => {
    const l = lines([0, 5], [0, 6], [1, 7]);
    const steps = [leaf('NEW', orders(2)), leaf('NO_ANSWER_DUE', orders(1))];
    expect(walk(steps, { lines: l })).toEqual(walk(steps, { lines: l }));
    expect(walk(steps, { lines: [...l].reverse().sort((a, b) => a.atMs - b.atMs) })).toEqual(walk(steps, { lines: l }));
  });
});

describe('the baskets to try', () => {
  const steps = [leaf('NEW', orders(1)), leaf('NO_ANSWER_DUE', orders(1))];
  const all = (f: Parameters<typeof stepsFrom>[3] = () => undefined) => stepsFrom(steps, 1, ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], f);
  it('goes round once from the cursor, then the baskets no step names (so she is never starved)', () => {
    expect(all().map((s) => [s.bucket, s.step])).toEqual([['NO_ANSWER_DUE', 1], ['NEW', 0], ['DEFERRED_DUE', -1]]);
  });
  it('never names a basket her rules do not give her', () => expect(stepsFrom(steps, 0, ['NEW'], () => undefined).map((s) => s.bucket)).toEqual(['NEW']));
  it('a step that does not fit now is passed over', () => expect(all((f) => (f === undefined ? undefined : null)).length).toBe(3));
  it('a step with no basket is every basket she has, in her order, and leaves no tail', () => {
    expect(stepsFrom([leaf(undefined, orders(1))], 0, ['NEW', 'DEFERRED_DUE'], () => undefined).map((s) => s.bucket)).toEqual(['NEW', 'DEFERRED_DUE']);
  });
});

// ───────────────────────── in the resolver ─────────────────────────

const ZEROS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;
const NULLS = Object.fromEntries(BUCKET_KEYS.map((b) => [b, null])) as Record<BucketKey, null>;
const queue: QueueFacts = { count: { ...ZEROS, NEW: 5 }, oldestAgeMinutes: { ...ZEROS } };
const agent = (over: Partial<AgentContext> = {}): AgentContext => ({ id: 'a1', roleIds: [], workFrom: 0, workTo: 1439, facts: { role: '', inShift: true, inHand: 0, doneToday: { ...ZEROS }, quotaLeft: { ...NULLS } }, counters: {}, ...over });
const BASE: BaseState = { buckets: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} };
const patternRule = (id: string, pattern: Pattern, over: Partial<Rule> = {}): Rule => {
  const r: Rule = { id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PATTERN', pattern }], limits: {}, end: null, oneOff: false, ...over };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(checked.errorAr);
  return r;
};
const docOf = (rules: Rule[]): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: rules.map((r): Assignment => ({ id: `as-${r.id}`, ruleId: r.id, userIds: ['a1'], roleIds: [] })) });
const MIX: Pattern = { steps: [{ bucket: 'NEW', length: orders(4) }, { bucket: 'NO_ANSWER_DUE', length: orders(1) }] };
const at = (iso: string) => momentOf(new Date(iso), 'UTC');
const ask = (rules: Rule[], a = agent()) => resolve({ document: docOf(rules), base: BASE, queue }, a, at('2026-12-01T10:00:00Z'));

describe('the pattern in the resolver (the seven properties still hold)', () => {
  it('(7) with no pattern layer the answer is exactly the base, and there is no pattern', () => {
    const out = ask([]);
    expect(out.pattern).toBeNull();
    expect(out.buckets).toEqual(BASE.buckets);
  });
  it('(1) a pattern that is off, locked or outside its mask is the identity', () => {
    const none = ask([]);
    for (const over of [{ enabled: false }, { locked: true }, { when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [3] } } } as Partial<Rule>]) {
      const out = ask([patternRule('p', MIX, over)]);
      expect(out.pattern).toBeNull();
      expect(out.buckets).toEqual(none.buckets);
    }
  });
  it('a pattern shapes only the ORDER: the baskets, caps and filters are the base\'s', () => {
    const out = ask([patternRule('p', MIX)]);
    expect(out.pattern?.steps.map((s) => s.bucket)).toEqual(['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE']);
    expect(out.buckets).toEqual(BASE.buckets);
  });
  it('(4)(5) one answer, whatever the order of the rules; RESTRICT cannot widen what the pattern may try', () => {
    const restrict: Rule = { ...patternRule('c', MIX), id: 'c', blend: 'RESTRICT', then: [{ action: 'PULL', buckets: ['NEW'] }] };
    const a = ask([patternRule('a', MIX), restrict]);
    const b = ask([restrict, patternRule('a', MIX)]);
    expect(a).toEqual(b);
    expect(a.pattern?.steps.map((s) => s.bucket)).toEqual(['NEW']);
  });
  it('the strongest of two patterns has the last word, in any order of the array', () => {
    const other: Pattern = { steps: [{ bucket: 'NO_ANSWER_DUE', length: orders(1) }, { bucket: 'NEW', length: orders(1) }] };
    const a = ask([patternRule('a', MIX), patternRule('b', other)]);
    expect(a.pattern?.ruleId).toBe('a');
    expect(ask([patternRule('b', other), patternRule('a', MIX)])).toEqual(a);
  });
  it('a REPLACE that names baskets and has no pattern takes the pattern away', () => {
    const pull: Rule = { ...patternRule('a', MIX), id: 'a', then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE'] }] };
    expect(ask([pull, patternRule('b', MIX)]).pattern).toBeNull();
  });
  it('a forced hour wins: the pattern waits', () => expect(ask([patternRule('p', MIX)], agent({ inForcedHour: true })).pattern).toBeNull());
  it('where she is in the pattern is read from her own lines only, and only the rule\'s', () => {
    const mine = Array.from({ length: 4 }, (_, i) => ({ rule: 'p', step: 0, atMs: Date.UTC(2026, 11, 1, 9, i) }));
    expect(ask([patternRule('p', MIX)], agent({ patternLines: mine })).pattern?.position).toEqual({ step: 1, used: 0 });
    expect(ask([patternRule('p', MIX)], agent({ patternLines: mine.map((l) => ({ ...l, rule: 'other' })) })).pattern?.position).toEqual({ step: 0, used: 0 });
  });
  it('holds no customer: the pattern\'s source and registry carry no name, phone or address', () => {
    expect(JSON.stringify(ask([patternRule('p', MIX)]).pattern)).not.toMatch(/phone|customer|address|name/i);
  });
});
