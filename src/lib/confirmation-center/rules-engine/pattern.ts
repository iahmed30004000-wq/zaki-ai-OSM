import type { Pattern, PatternLength, PatternNode, Selection } from './model';
import type { BucketKey } from './registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PATTERN'S MACHINE (RE6; pure): where she is in a repeating pattern, and the baskets to try now. No clock, no database, no randomness — the instant, the anchor and
 * her pull lines are parameters. The pattern is data: a tree of steps that is UNROLLED into a flat list first (groups repeat their steps), so everything below walks a
 * list of at most `PATTERN_LIMITS.leavesMax` steps and always ends.
 *
 *   · a step of N orders ends after N of HER pulls dealt under it;
 *   · a step of T minutes ends T minutes after it began, by the clock — and a pattern made only of such steps is read from the clock alone (anchor + period), so a
 *     pull from another basket (the step's own was empty) never moves it: the hour that was given to a girl stays hers;
 *   · a step «to the next N-minute mark» (every N minutes from the anchor's midnight) ends by the clock too — that is how «every 2 hours» is said;
 *   · a step «until a condition / an event» ends the moment it holds NOW (read by the resolver with the facts it has).
 * The pulls the pattern dealt are the only thing it remembers: each history line says which step dealt it. A pull from a step further on than the cursor means the
 * steps before it had nothing to deal and were passed over, so the cursor moves there.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface FlatStep {
  bucket?: BucketKey;
  filter?: Selection;
  length: PatternLength;
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** A hard stop for the clock walk — the pattern's own caps already make it small; this makes «always ends» true whatever the data. */
const WALK_LIMIT = 20_000;

const both = (a: Selection | undefined, b: Selection | undefined): Selection | undefined => (a && b ? { op: 'AND', items: [a, b] } : (a ?? b));
const isGroup = (n: PatternNode): n is Extract<PatternNode, { steps: PatternNode[] }> => 'steps' in n;

/** The steps in the order they run, groups unrolled, a group's filter laid over every step inside it. */
export function flatten(pattern: Pattern): FlatStep[] {
  const out: FlatStep[] = [];
  const walk = (nodes: readonly PatternNode[], over: Selection | undefined): void => {
    for (const node of nodes) {
      if (isGroup(node)) {
        for (let i = 0; i < node.times; i++) walk(node.steps, both(over, node.filter));
      } else {
        const filter = both(over, node.filter);
        out.push({ ...(node.bucket && { bucket: node.bucket }), ...(filter && { filter }), length: node.length });
      }
    }
  };
  walk(pattern.steps, undefined);
  return out;
}

/** A pull the pattern dealt, as the history line says it: the rule, the step (index in the unrolled list) and when. */
export interface PatternLine {
  rule: string;
  step: number;
  atMs: number;
}

export interface Cursor {
  step: number;
  used: number;
  stepStartMs: number;
  rounds: number;
}

export interface WalkInput {
  steps: readonly FlatStep[];
  times?: number;
  lines: readonly PatternLine[];
  nowMs: number;
  /** The local midnight of today. */
  dayStartMs: number;
  /** The local midnight of the day the rule was saved, when it has one. */
  anchorMs?: number;
  /** Does the step's condition / event hold now? Asked only of the step the cursor stands on. */
  holds: (length: PatternLength) => boolean;
}

const clocked = (steps: readonly FlatStep[]): boolean => steps.every((s) => s.length.kind === 'MINUTES');
const timeBased = (l: PatternLength): boolean => l.kind === 'MINUTES' || l.kind === 'CYCLE';

/** The pattern's turn at `nowMs` — or null when it has run its rounds (`times`), which makes it the identity. */
export function cursorOf(input: WalkInput): Cursor | null {
  const { steps, times, nowMs } = input;
  if (steps.length === 0) return null;
  const pure = clocked(steps);
  const period = steps.reduce((n, s) => n + (s.length.kind === 'MINUTES' ? s.length.n : 0), 0) * MINUTE_MS;
  // A pure clock pattern counts its rounds from the anchor, so it stays in step from one day to the next; any other starts afresh each local day.
  const start = pure && input.anchorMs !== undefined && input.anchorMs <= input.dayStartMs ? input.anchorMs + Math.floor((input.dayStartMs - input.anchorMs) / period) * period : input.dayStartMs;
  // The clock marks a «to the next N minutes» step waits for: every N minutes from the anchor's midnight (else today's).
  const grid = input.anchorMs !== undefined && input.anchorMs <= input.dayStartMs ? input.anchorMs : input.dayStartMs;
  const c: Cursor = { step: 0, used: 0, stepStartMs: start, rounds: 0 };
  const next = (at: number): void => {
    c.step++;
    c.used = 0;
    c.stepStartMs = at;
    if (c.step >= steps.length) {
      c.step = 0;
      c.rounds++;
    }
  };
  const done = (): boolean => times !== undefined && c.rounds >= times;
  /** The moment the step under the cursor ends by the clock; null when the clock does not end it. */
  const endsAt = (): number | null => {
    const l = steps[c.step].length;
    if (l.kind === 'MINUTES') return c.stepStartMs + l.n * MINUTE_MS;
    return l.kind === 'CYCLE' ? grid + (Math.floor((c.stepStartMs - grid) / (l.n * MINUTE_MS)) + 1) * l.n * MINUTE_MS : null;
  };
  let budget = WALK_LIMIT;
  const run = (to: number): void => {
    for (;;) {
      const end = endsAt();
      if (end === null || end > to || done() || --budget < 0) return;
      next(end);
    }
  };
  if (pure) {
    run(nowMs);
  } else {
    for (const line of input.lines) {
      if (line.atMs < start || line.atMs > nowMs || line.step < 0 || line.step >= steps.length) continue;
      run(line.atMs);
      if (done()) break;
      if (line.step !== c.step) {
        if (line.step < c.step) c.rounds++;
        c.step = line.step;
        c.used = 0;
        c.stepStartMs = line.atMs;
        if (done()) break;
      }
      c.used++;
      const l = steps[c.step].length;
      if (l.kind === 'ORDERS' && c.used >= l.n) next(line.atMs);
      if (done()) break;
    }
    if (!done()) run(nowMs);
  }
  // The steps that end by a condition or an event: only NOW can say, so each is asked once, in turn, and the loop is as long as the list at most.
  for (let i = 0; i < steps.length && !done(); i++) {
    const l = steps[c.step].length;
    if (timeBased(l) || l.kind === 'ORDERS' || !input.holds(l)) break;
    next(nowMs);
    run(nowMs);
  }
  return done() ? null : c;
}

/** One try of a deal: the basket, the step's own order filter (AND the basket's) and the step it belongs to. */
export interface PatternStep {
  bucket: BucketKey;
  step: number;
  filter?: Selection;
}

/** The baskets to try, in order, from the step she is on round the whole list once; a step with no basket is every basket her rules give her, in their order. */
export function stepsFrom(steps: readonly FlatStep[], from: number, buckets: readonly BucketKey[], gate: (filter: Selection | undefined) => Selection | null | undefined): PatternStep[] {
  const out: PatternStep[] = [];
  const named = new Set(steps.flatMap((s) => (s.bucket ? [s.bucket] : [])));
  for (let i = 0; i < steps.length; i++) {
    const at = (from + i) % steps.length;
    const s = steps[at];
    // `gate` decides the conditions of the step that are about her, the queue or the time: null = the step does not fit now, undefined = it fits and filters no order.
    const filter = gate(s.filter);
    if (filter === null) continue;
    for (const bucket of s.bucket ? [s.bucket] : buckets) if (buckets.includes(bucket)) out.push({ bucket, step: at, ...(filter && { filter }) });
  }
  // Baskets no step names are still hers: they come last, so a pattern that names few never starves her (unless a step covers «all the rest»).
  if (!steps.some((s) => s.bucket === undefined)) for (const bucket of buckets) if (!named.has(bucket)) out.push({ bucket, step: -1 });
  return out;
}

export const dayStartOf = (instantMs: number, minuteOfDay: number): number => instantMs - (instantMs % MINUTE_MS) - minuteOfDay * MINUTE_MS;
export const anchorOf = (dayStartMs: number, today: string, anchorDate: string | undefined): number | undefined => {
  if (!anchorDate) return undefined;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${anchorDate}T00:00:00Z`)) / DAY_MS);
  return days >= 0 ? dayStartMs - days * DAY_MS : undefined;
};
