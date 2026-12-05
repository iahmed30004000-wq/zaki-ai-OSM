import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { resolve, type Resolved } from '@/lib/confirmation-center/rules-engine/resolve';
import { agentContextOf, isWorking } from '@/lib/confirmation-center/rules-engine/segments';
import { dayGridOf, weekdayOf, type DayInput } from '../../geometry/day-grid';
import { seededWorld, WORLD_DATE, WORLD_DAY_START_MS, type World } from '../../geometry/seeded-world';
import { heatmapOf } from './heatmap';

/**
 * RE4b — the heatmap. Every cell is `resolve()`'s answer for one (lane, minute-bucket), never a second copy of the logic: the differential test below asks `resolve` directly
 * for each cell and compares. Seeded; a failure prints its seed (GEOMETRY_SEEDS).
 */

const SEEDS = Array.from({ length: Number(process.env.GEOMETRY_SEEDS ?? 300) }, (_, i) => 5000 + i);
const input = (w: World): DayInput => ({ document: w.document, seats: w.seats, base: w.base, queue: w.queue, runs: w.runs, date: w.date, dayStartMs: w.dayStartMs });

function direct(w: World, lane: number, minute: number): { resolved: Resolved; working: boolean } {
  const seat = w.seats[lane];
  const weekday = weekdayOf(w.date);
  const working = isWorking(seat, weekday, minute);
  const base = { buckets: w.base.buckets, filters: w.base.filters, caps: w.base.caps, stack: w.base.stack };
  return { working, resolved: resolve({ document: w.document, base, queue: w.queue, runs: w.runs }, agentContextOf(seat, working), { instantMs: w.dayStartMs + minute * 60_000, date: w.date, minute, weekday }) };
}
const pullsNew = (r: Resolved) => r.buckets.includes('NEW') && r.quotaLeft.NEW !== 0;

describe('the heatmap agrees with resolve, cell by cell', () => {
  it('who pulls what, how much quota is left, what is exhausted, which layers — for every cell of every seeded world', () => {
    const bad: string[] = [];
    let cells = 0;
    for (const seed of SEEDS) {
      const w = seededWorld(seed);
      const bucketMinutes = [5, 15, 30, 60][seed % 4];
      const hm = heatmapOf(dayGridOf(input(w)), bucketMinutes);
      expect(hm.cells.length).toBe(w.seats.length * hm.cols);
      for (const c of hm.cells) {
        cells++;
        const { resolved, working } = direct(w, c.lane, c.from);
        const want = {
          working,
          pullFrom: working ? resolved.pullFrom : null,
          buckets: working ? resolved.buckets : [],
          quotaLeft: working && resolved.buckets.length > 0 ? (resolved.quotaLeft[resolved.pullFrom ?? resolved.buckets[0]] ?? null) : null,
          exhausted: working ? resolved.exhausted : [],
          pullsNew: working && pullsNew(resolved),
          layerIds: resolved.why.filter((x) => x.code === 'APPLIED' || x.code === 'REJECTED_EMPTY').map((x) => x.ruleId),
          refused: resolved.why.filter((x) => x.code === 'REJECTED_EMPTY').map((x) => x.ruleId),
        };
        const got = { working: c.working, pullFrom: c.pullFrom, buckets: c.buckets, quotaLeft: c.quotaLeft, exhausted: c.exhausted, pullsNew: c.pullsNew, layerIds: c.layerIds, refused: c.refused };
        if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`seed=${seed} lane=${c.lane} from=${c.from}\n  want=${JSON.stringify(want)}\n  got =${JSON.stringify(got)}`);
      }
    }
    expect(cells).toBeGreaterThan(20_000);
    expect(bad.slice(0, 4).join('\n')).toBe('');
  });

  it('a steady cell holds for EVERY minute inside it (that is what steady means)', () => {
    const bad: string[] = [];
    let steady = 0;
    for (const seed of SEEDS.slice(0, 14)) {
      const w = seededWorld(seed);
      const hm = heatmapOf(dayGridOf(input(w)), 30);
      for (const c of hm.cells) {
        if (!c.steady) continue;
        steady++;
        for (let m = c.from; m < c.to; m += 3) {
          const { resolved, working } = direct(w, c.lane, m);
          const mine = resolved.pullFrom ?? resolved.buckets[0];
          const same = working === c.working && (!working || (resolved.pullFrom === c.pullFrom && pullsNew(resolved) === c.pullsNew && (mine ? (resolved.quotaLeft[mine] ?? null) === c.quotaLeft : c.quotaLeft === null)));
          if (!same) bad.push(`seed=${seed} lane=${c.lane} cell=${c.from} minute=${m}`);
        }
      }
    }
    expect(steady).toBeGreaterThan(500);
    expect(bad.slice(0, 5).join('\n')).toBe('');
  });

  it('a column counts who works and who can pull «الجديد» at its first minute; a gap is working > 0 and pulling = 0', () => {
    for (const seed of SEEDS) {
      const w = seededWorld(seed);
      const hm = heatmapOf(dayGridOf(input(w)), 15);
      expect(hm.columns.length).toBe(hm.cols);
      for (const col of hm.columns) {
        let working = 0;
        let newPullers = 0;
        for (let lane = 0; lane < w.seats.length; lane++) {
          const d = direct(w, lane, col.from);
          if (d.working) {
            working++;
            if (pullsNew(d.resolved)) newPullers++;
          }
        }
        expect({ working: col.working, pullingNew: col.pullingNew, gap: col.gap }, `seed=${seed} col=${col.col}`).toEqual({ working, pullingNew: newPullers, gap: working > 0 && newPullers === 0 });
      }
    }
  });

  it('the gap runs are exactly the maximal runs of gap columns', () => {
    for (const seed of SEEDS) {
      const hm = heatmapOf(dayGridOf(input(seededWorld(seed))), 30);
      const want: [number, number][] = [];
      for (const c of hm.columns) {
        if (!c.gap) continue;
        const last = want[want.length - 1];
        if (last && last[1] === c.from) last[1] = c.to;
        else want.push([c.from, c.to]);
      }
      expect(hm.gaps.map((g) => [g.from, g.to])).toEqual(want);
    }
  });

  it('the worlds really have gaps, refusals, ties and exhausted quotas (the checks above are not vacuous)', () => {
    const all = SEEDS.map((s) => heatmapOf(dayGridOf(input(seededWorld(s))), 15));
    expect(all.some((h) => h.gaps.length > 0)).toBe(true);
    expect(all.some((h) => h.cells.some((c) => c.refused.length > 0))).toBe(true);
    expect(all.some((h) => h.cells.some((c) => c.tied.length > 0))).toBe(true);
    expect(all.some((h) => h.cells.some((c) => c.exhausted.length > 0))).toBe(true);
    expect(all.some((h) => h.cells.some((c) => c.pullFrom && c.pullFrom !== 'NEW'))).toBe(true);
  });

  it('is deterministic and does not care how the document is ordered', () => {
    for (const seed of SEEDS.slice(0, 100)) {
      const w = seededWorld(seed);
      const d = w.document;
      const flipped: World = { ...w, document: { ...d, rules: [...d.rules].reverse(), assignments: [...d.assignments].reverse(), plans: [...d.plans].reverse() } };
      const a = JSON.stringify(heatmapOf(dayGridOf(input(w)), 15));
      expect(JSON.stringify(heatmapOf(dayGridOf(input(w)), 15))).toBe(a);
      expect(JSON.stringify(heatmapOf(dayGridOf(input(flipped)), 15)), `seed=${seed}`).toBe(a);
    }
  });

  it('refuses a bucket that does not tile the day', () => {
    const grid = dayGridOf(input(seededWorld(5001)));
    for (const bad of [0, -5, 7, 1441, 2.5, Number.NaN]) expect(() => heatmapOf(grid, bad)).toThrow();
  });
});

// ───────────────────────── hand-built days: the gap, the quota, the refusal ─────────────────────────

const seat = (id: string, workFrom: number, workTo: number, over: Partial<EngineDeskAgent> = {}): EngineDeskAgent => ({
  id,
  workFrom,
  workTo,
  restDays: [],
  restToday: false,
  disabled: false,
  jobRoleIds: [],
  shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
  ...over,
});
const rule = (id: string, over: Partial<Rule>): Rule => ({
  id,
  nameAr: `قاعدة ${id}`,
  enabled: true,
  locked: false,
  blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '12:00', to: '13:00' } } },
  filters: null,
  then: [{ action: 'PULL', buckets: ['RETURNS'] }],
  limits: {},
  end: null,
  oneOff: false,
  ...over,
});
const day = (rules: Rule[], assignments: { ruleId: string; userIds: string[] }[], seats: EngineDeskAgent[]): DayInput => {
  const document: EngineDocument = { version: 1, enabled: true, rules, plans: [], assignments: assignments.map((a, i) => ({ id: `as${i}`, roleIds: [], ...a })) };
  const queue = { count: { NEW: 3, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0, NO_ANSWER_EARLY: 0, WINBACK_NEW: 0, WINBACK_OLD: 0, RETURNS: 0, ISSUES: 0 }, oldestAgeMinutes: { NEW: 0, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0, NO_ANSWER_EARLY: 0, WINBACK_NEW: 0, WINBACK_OLD: 0, RETURNS: 0, ISSUES: 0 } };
  return { document, seats, base: { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: {}, stack: {} }, queue, date: WORLD_DATE, dayStartMs: WORLD_DAY_START_MS };
};

describe('the cases an owner would read off the picture', () => {
  it('one girl moved off «الجديد» for an hour while she is the only one working = a gap exactly there', () => {
    const hm = heatmapOf(dayGridOf(day([rule('r1', {})], [{ ruleId: 'r1', userIds: ['u1'] }], [seat('u1', 540, 1020)])), 30);
    expect(hm.gaps).toEqual([{ from: 720, to: 780 }]);
    const noon = hm.cells.find((c) => c.from === 720)!;
    expect(noon.pullFrom).toBe('RETURNS');
    expect(noon.pullsNew).toBe(false);
    expect(noon.layerIds).toEqual(['r1']);
    const morning = hm.cells.find((c) => c.from === 600)!;
    expect(morning.pullFrom).toBe('NEW');
    expect(morning.pullsNew).toBe(true);
  });
  it('a second girl on the base covers the hour: no gap', () => {
    const hm = heatmapOf(dayGridOf(day([rule('r1', {})], [{ ruleId: 'r1', userIds: ['u1'] }], [seat('u1', 540, 1020), seat('u2', 540, 1020)])), 30);
    expect(hm.gaps).toEqual([]);
    expect(hm.columns.find((c) => c.from === 720)).toMatchObject({ working: 2, pullingNew: 1, gap: false });
  });
  it('nobody working is not a gap — the desk is closed', () => {
    const hm = heatmapOf(dayGridOf(day([], [], [seat('u1', 540, 1020)])), 60);
    expect(hm.columns.find((c) => c.from === 180)).toMatchObject({ working: 0, pullingNew: 0, gap: false });
    expect(hm.gaps).toEqual([]);
  });
  it('a spent quota says how much is left and moves her on: «الجديد» 0 left = she does not pull it', () => {
    const spent = rule('q', { blend: 'REPLACE', then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }], limits: { perDay: 0 }, when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } } });
    const hm = heatmapOf(dayGridOf(day([spent], [{ ruleId: 'q', userIds: ['u1'] }], [seat('u1', 540, 1020)])), 60);
    const c = hm.cells.find((x) => x.from === 600)!;
    expect(c.quotaLeft).toBe(0);
    expect(c.exhausted).toContain('NEW');
    expect(c.pullsNew).toBe(false);
    expect(hm.gaps.length).toBeGreaterThan(0);
  });
  it('a restriction that would leave no bucket is shown as refused, and the base is what she pulls', () => {
    const cut = rule('x', { blend: 'RESTRICT', then: [{ action: 'PULL', buckets: ['RETURNS'] }] });
    const hm = heatmapOf(dayGridOf(day([cut], [{ ruleId: 'x', userIds: ['u1'] }], [seat('u1', 540, 1020)])), 30);
    const c = hm.cells.find((x) => x.from === 720)!;
    expect(c.refused).toEqual(['x']);
    expect(c.pullFrom).toBe('NEW');
    expect(hm.gaps).toEqual([]);
  });
});

describe('nothing but engine words and opaque ids', () => {
  it('the heatmap, geometry and minimap sources hold no customer and no person field, and no screen or browser call', () => {
    const root = join(process.cwd(), 'src/components/confirmation/rules-editor/pro');
    const files = ['geometry', 'minimap/model', 'heatmap/model'].flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'seeded-world.ts').map((f) => join(root, d, f)));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/\b(phone|address|customerName|fullName|email|nameAr|displayName)\b/i);
      expect(src, f).not.toMatch(/from ['"]react|\bwindow\.|\bnavigator\.|\blocalStorage\b|\bdocument\.(getElement|querySelector|createElement|body)|Math\.random|Date\.now|new Date\(\)/);
    }
  });
});
