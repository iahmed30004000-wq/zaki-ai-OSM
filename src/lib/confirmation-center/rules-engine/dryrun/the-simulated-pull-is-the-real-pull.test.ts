import { World, at, minutesBefore, piece, pullFrom, rule, stackOf, where } from '../pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CenterAgent } from '../../conflicts';
import { CENTER_SETTINGS_TODAY } from '../../settings-model';
import type { Rule, StackPiece } from '../model';
import type { BucketKey } from '../registry';
import { baseStateOf } from '../today';
import { agent, document, order as dryOrder, seeded } from './fixtures';
import { pickOne, countersFrom, type PullLine } from './simulate';
import { momentOf } from '../resolve';
import type { DryOrder } from './world';

/**
 * RE5a1 — DIFFERENTIAL: THE SIMULATED PULL IS THE REAL PULL. For 300 seeded worlds (new orders, retries and promised ones; one or two rules of every kind that decides who is dealt what), the
 * order each of five consecutive presses of «اسحب» gets through the REAL route (`pull-proof-world`) is the order `pickOne` chooses on the same facts. The seed of a failing world is printed.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const SEEDS = 300;
const BASE_SEED = 20261204;
const SOURCES = ['Manual', 'Facebook', 'TikTok'];
const ALL: BucketKey[] = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'];

interface Spec {
  id: string;
  kind: 'NEW' | 'RETRY' | 'DEFERRED';
  ageMin: number;
  source: string;
  value: number;
  promisedAgoMin: number;
}

const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const subset = <T,>(r: () => number, xs: readonly T[]): T[] => {
  const s = xs.filter(() => r() < 0.6);
  return s.length > 0 ? s : [xs[0]];
};

function pieceOf(r: () => number): StackPiece {
  switch (Math.floor(r() * 6)) {
    case 0:
      return piece('OLDEST');
    case 1:
      return piece('NEWEST');
    case 2:
      return piece('SOURCE_RANK', { ranking: subset(r, SOURCES), excluded: [] });
    case 3:
      return piece('FRESH_UNDER', { minutes: 60 + Math.floor(r() * 600) });
    case 4:
      return piece('LATE_RETRY_SHARE', { percent: 40 });
    default:
      return piece('VALUE_RANGE_FIRST', { ranges: [{ from: 100, to: 300 }] });
  }
}

function rulesOf(r: () => number): Rule[] {
  const out: Rule[] = [];
  const kinds = [Math.floor(r() * 4), Math.floor(r() * 4)];
  kinds.slice(0, r() < 0.5 ? 1 : 2).forEach((kind, i) => {
    const id = `r${i}`;
    // A piece that does not fit a bucket is refused by the validator itself; the world then keeps only the buckets it fits (and, failing that, the plainest ordering).
    if (kind === 0) {
      const stack = stackOf(pieceOf(r), ...(r() < 0.5 ? [pieceOf(r)] : []));
      const tries = [ALL, ['NEW', 'NO_ANSWER_DUE'] as BucketKey[], ['NEW'] as BucketKey[]];
      const made = tries.map((b) => () => rule(id, { blend: 'ORDER', then: [pullFrom(b, stack)] }));
      made.push(() => rule(id, { blend: 'ORDER', then: [pullFrom(ALL, stackOf(piece('NEWEST')))] }));
      const first = made.reduce<Rule | null>((got, make) => {
        if (got) return got;
        try {
          return make();
        } catch {
          return null;
        }
      }, null);
      if (first) out.push(first);
    }
    if (kind === 1) out.push(rule(id, { then: [pullFrom(subset(r, ALL))] }));
    if (kind === 2) out.push(rule(id, { blend: 'RESTRICT', filters: where('order.source', 'in', subset(r, SOURCES)), then: [pullFrom(ALL)] }));
    if (kind === 3) out.push(rule(id, { limits: { perBucket: { NEW: 1 + Math.floor(r() * 2) } }, then: [pullFrom(ALL)] }));
  });
  return out;
}

describe(`the simulated pull is the real pull (${SEEDS} seeds from ${BASE_SEED})`, () => {
  it('chooses, press after press, the very order the real route deals', async () => {
    console.log(`[RE5a1 differential] base seed ${BASE_SEED}, ${SEEDS} worlds`);
    for (let n = 0; n < SEEDS; n++) {
      const seed = BASE_SEED + n;
      const r = seeded(seed);
      const w = new World(['a1'], at(10));
      const rules = rulesOf(r);
      w.setEngine(rules);
      const specs: Spec[] = Array.from({ length: 5 + Math.floor(r() * 6) }, (_, i) => ({
        id: `o${i}`, kind: pick(r, ['NEW', 'NEW', 'NEW', 'RETRY', 'DEFERRED'] as const), ageMin: 20 + Math.floor(r() * 1500), source: pick(r, SOURCES), value: 5 + Math.floor(r() * 295), promisedAgoMin: 5 + Math.floor(r() * 300),
      }));
      const now = w.now;
      const dry: DryOrder[] = [];
      for (const s of specs) {
        const createdAt = minutesBefore(now, s.ageMin);
        if (s.kind === 'NEW') w.order({ id: s.id, createdAt, source: s.source, totalAmount: s.value });
        else if (s.kind === 'RETRY') w.order({ id: s.id, createdAt, source: s.source, totalAmount: s.value, confirmationStatus: 'NO_ANSWER', attempts: 1 });
        else w.order({ id: s.id, createdAt, source: s.source, totalAmount: s.value, confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(now, s.promisedAgoMin) });
        dry.push(
          dryOrder(s.id, {
            createdAtMs: createdAt.getTime(), arrivalMs: createdAt.getTime(), bucket: s.kind === 'NEW' ? 'NEW' : s.kind === 'RETRY' ? 'NO_ANSWER_DUE' : 'DEFERRED_DUE', source: s.source, value: s.value,
            attempts: s.kind === 'RETRY' ? 1 : 0, confirmationStatus: s.kind === 'NEW' ? 'NEW' : s.kind === 'RETRY' ? 'NO_ANSWER' : 'POSTPONED', promisedAtMs: s.kind === 'DEFERRED' ? minutesBefore(now, s.promisedAgoMin).getTime() : null,
          })
        );
      }

      const doc = document(rules, ['a1']);
      const me: CenterAgent = { id: 'a1', name: 'موظفة تجريبية 1', workFrom: 0, workTo: 1439, takesWinback: false, noAnswerHour: null, winbackHour: null };
      const desk = agent('a1', { attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null } });
      const dayStartMs = Date.UTC(2026, 11, 1);
      const taken = new Set<string>();
      const lines: PullLine[] = [];
      for (let press = 0; press < 5; press++) {
        const real = await w.pull(route, 'a1');
        const moment = momentOf(now, 'UTC');
        const sim = pickOne({
          document: doc, base: baseStateOf({ ...CENTER_SETTINGS_TODAY, agentFlow: 'NEW' }, [me], null, { puller: me, minute: moment.minute }), agent: desk, moment, timezone: 'UTC',
          counters: countersFrom(lines, now.getTime(), dayStartMs), pulled: lines.length, waiting: dry.filter((o) => !taken.has(o.id)),
        });
        const where = `seed ${seed}, press ${press + 1}, rules ${JSON.stringify(rules.map((x) => [x.blend, x.limits, x.filters, x.then]))}`;
        expect(sim.pick?.orderId ?? null, where).toBe(real.id);
        if (!sim.pick) break;
        taken.add(sim.pick.orderId);
        lines.push({ atMs: now.getTime(), bucket: sim.pick.bucket });
      }
      expect(w.faults, `seed ${seed}`).toEqual([]);
    }
  }, 600_000);
});
