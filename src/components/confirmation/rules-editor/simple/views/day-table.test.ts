import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateRule, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { resolve, type AgentContext, type Moment } from '@/lib/confirmation-center/rules-engine/resolve';
import { NEUTRAL_QUEUE, agentContextOf, isWorking } from '@/lib/confirmation-center/rules-engine/segments';
import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import { WORLD_DATE, WORLD_DAY_START_MS, seededWorld } from '../../pro/geometry/seeded-world';
import { buildDayTable } from './day-table';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * RE3f — «جدول اليوم (بالمحرك)»'s BUILDER (`day-table.ts`). DEFINITION OF DONE it pins:
 *  1. DIFFERENTIAL: for seeded worlds, every cell of the day table equals `resolve()` called DIRECTLY for the same (seat, minute) — buckets, pull-from, quota left, caps and the rules that
 *     won (seeded PRNG as `gate.test.ts`; the seed is in every failure message, so it replays);
 *  2. the gap of the store's coverage is exactly the stretch inside its hours where nobody can pull; names go out only when asked for;
 *  3. the file holds no customer field and no clock of its own.
 * ═══════════════════════════════════════════════════════════════════════
 */
const SEEDS = Array.from({ length: 300 }, (_, i) => 41000 + i);
const WEEKDAY = new Date(`${WORLD_DATE}T00:00:00Z`).getUTCDay();
const HOURS = { from: 540, to: 1260 };

const tableOf = (seed: number, over: { names?: boolean } = {}) => {
  const w = seededWorld(seed);
  const names = over.names === false ? null : new Map(w.seats.map((s, i) => [s.id, `الموظفة ${i + 1}`]));
  const table = buildDayTable({ document: w.document, seats: w.seats, names, base: w.base, queue: w.queue, runs: w.runs, day: WORLD_DATE, dayStartMs: WORLD_DAY_START_MS, storeHours: HOURS });
  return { w, table };
};

describe('1 · every cell IS the resolver’s answer', () => {
  it(`${SEEDS.length} seeded worlds: the table equals resolve() called directly for the same seat and minute`, () => {
    let cells = 0;
    let decided = 0;
    for (const seed of SEEDS) {
      const { w, table } = tableOf(seed);
      const { buckets, filters, caps, stack } = w.base;
      expect(table.seats.map((s) => s.id), `seed=${seed} seats`).toEqual(w.seats.map((a) => a.id));
      table.rows.forEach((row, i) => {
        w.seats.forEach((agent, a) => {
          const moment: Moment = { instantMs: WORLD_DAY_START_MS + row.from * 60_000, date: WORLD_DATE, minute: row.from, weekday: WEEKDAY };
          const context: AgentContext = agentContextOf(agent, isWorking(agent, WEEKDAY, row.from));
          const direct = resolve({ document: w.document, base: { buckets, filters, caps, stack }, queue: w.queue, runs: w.runs }, context, moment);
          const cell = table.seats[a].cells[i];
          const at = `seed=${seed} seat=${a} minute=${row.from}`;
          expect(cell.buckets, at).toEqual([...direct.buckets]);
          expect(cell.pullFrom, at).toBe(direct.pullFrom);
          expect(cell.quotaLeft, at).toEqual(direct.quotaLeft);
          expect(cell.caps, at).toEqual(direct.caps);
          expect(cell.wonBy.map((x) => x.ruleId), at).toEqual(direct.why.filter((x) => x.code === 'APPLIED').map((x) => x.ruleId));
          expect(cell.working, at).toBe(context.facts.inShift);
          cells++;
          if (cell.wonBy.length > 0) decided++;
        });
      });
    }
    // The property is not vacuous: it looked at a good many cells, and in a good many of them a rule decided.
    expect(cells).toBeGreaterThan(5000);
    expect(decided).toBeGreaterThan(200);
  });

  it('the rows tile the whole day with no hole, and every seat has exactly one cell per row', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const { table } = tableOf(seed);
      expect(table.rows[0].from, `seed=${seed}`).toBe(0);
      expect(table.rows[table.rows.length - 1].to, `seed=${seed}`).toBe(1440);
      table.rows.forEach((r, i) => i > 0 && expect(r.from, `seed=${seed} row ${i}`).toBe(table.rows[i - 1].to));
      for (const s of table.seats) expect(s.cells.length, `seed=${seed}`).toBe(table.rows.length);
    }
  });

  it('the same world with the arrays reordered gives the same table', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const w = seededWorld(seed);
      const flip = { ...w.document, rules: [...w.document.rules].reverse(), assignments: [...w.document.assignments].reverse() };
      const make = (document: EngineDocument) => buildDayTable({ document, seats: w.seats, names: null, base: w.base, queue: w.queue, runs: w.runs, day: WORLD_DATE, dayStartMs: WORLD_DAY_START_MS, storeHours: HOURS });
      expect(make(flip), `seed=${seed}`).toEqual(make(w.document));
    }
  });
});

describe('2 · gaps and names', () => {
  const seat = (id: string, workFrom: number, workTo: number): EngineDeskAgent => ({
    id, workFrom, workTo, restDays: [], restToday: false, disabled: false, jobRoleIds: [], shiftsToday: [], attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
  });
  const empty: EngineDocument = { version: 1, enabled: true, rules: [], plans: [], assignments: [] };
  const base = { buckets: ['NEW' as const], filters: {}, caps: {}, stack: {} };
  const input = { document: empty, base, queue: NEUTRAL_QUEUE, day: WORLD_DATE, dayStartMs: WORLD_DAY_START_MS, storeHours: HOURS, names: null };

  it('a stretch inside the store’s hours where nobody works is a gap, and only that', () => {
    expect(buildDayTable({ ...input, seats: [seat('u1', 540, 840), seat('u2', 780, 1080)] }).gaps).toEqual([{ from: 1080, to: 1260 }]);
  });

  it('full cover has no gap; a night outside the hours is never a gap', () => {
    expect(buildDayTable({ ...input, seats: [seat('u1', 540, 1260)] }).gaps).toEqual([]);
  });

  it('a store hours window through midnight is read as two stretches', () => {
    expect(buildDayTable({ ...input, storeHours: { from: 1320, to: 120 }, seats: [seat('u1', 1320, 60)] }).gaps).toEqual([{ from: 60, to: 120 }]);
  });

  it('names go out only when asked for, and the turn number is her place in the list', () => {
    const hidden = tableOf(41001, { names: false }).table;
    expect(hidden.seats.every((s, i) => s.nameAr === null && s.turn === i + 1)).toBe(true);
    expect(JSON.stringify(hidden)).not.toContain('الموظفة 1');
    expect(tableOf(41001).table.seats[0].nameAr).toBe('الموظفة 1');
  });

  it('a one-off that decides is named as such, and her counters make the quota left real', () => {
    const one = rule({ id: 'one', oneOff: true, end: { count: 5 }, limits: { perBucket: { NO_ANSWER_DUE: 5 } } });
    const document = { ...empty, rules: [one], assignments: [{ id: 'a1', ruleId: 'one', userIds: ['u1'], roleIds: [] }] };
    const noon = (cells: ReturnType<typeof buildDayTable>) => cells.seats[0].cells[cells.rows.findIndex((r) => r.from <= 720 && 720 < r.to)];
    const fresh = noon(buildDayTable({ ...input, document, seats: [seat('u1', 540, 1260)] }));
    expect(fresh.wonBy).toEqual([{ ruleId: 'one', nameAr: 'قاعدة one', oneOff: true }]);
    expect(fresh.buckets).toEqual(['NO_ANSWER_DUE']);
    expect(fresh.quotaLeft.NO_ANSWER_DUE).toBe(5);
    const used = noon(buildDayTable({ ...input, document, seats: [seat('u1', 540, 1260)], counters: { u1: { NO_ANSWER_DUE: { doneToday: 3, doneThisHour: 0, doneThisRun: 3, inHand: 0 } } } }));
    expect(used.quotaLeft.NO_ANSWER_DUE).toBe(2);
  });
});

function rule(over: Partial<Rule> & { id: string }): Rule {
  const r: Rule = {
    nameAr: `قاعدة ${over.id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null,
    then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE'] }], limits: {}, end: null, oneOff: false, ...over,
  };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(checked.errorAr);
  return r;
}

describe('3 · the file', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'components', 'confirmation', 'rules-editor', 'simple', 'views', 'day-table.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  it('names no customer field and reads no clock, database or network', () => {
    expect(src).not.toMatch(/\b(?:customer\w*|phone\w*|mobile|address\w*|whatsapp|email)\b|زبون|هاتف|عنوان/i);
    expect(src).not.toMatch(/\bDate\.now\s*\(|\bnew Date\s*\(|Math\.random\s*\(|from\s+['"][^'"]*\/db['"]|\bfetch\s*\(|\bprisma\b/);
  });
});
