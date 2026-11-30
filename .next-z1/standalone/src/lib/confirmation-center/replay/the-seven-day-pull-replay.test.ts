import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';
import { storeCenterOf } from '../store-settings';
import { memoryDb, type MemoryDb, type MemoryOptions, type Row } from './memory-db';
import { AGENTS, COUNTRY, LIVE_RULES, SUPERVISOR, canPullAt, runWeek, seed, type Doors, type PlayedWeek, type WeekRules } from './week';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE SEVEN-DAY PULL REPLAY — «with the new flow OFF, the pulls are today's pulls» (the centre's quality gate; it replaces the manual comparison on production).
 *
 * Seven synthetic days (`week.ts`) are played through the two REAL doors — `POST /api/confirmation/pull` and `POST /api/orders/[id]/contact-attempts` — over a
 * strict database in memory (`memory-db.ts`). Who got which order, from which step of the pick, what each pull released and held, every refusal and every counted
 * attempt with its next due is one line of `the-seven-day-pull-replay.golden.txt`.
 *
 * THE GOLDEN WAS RECORDED FROM `origin/main` AT fbb4b5e7 (the merge of #503), before any line of the centre's later stages. A change that moves one pick turns
 * this red and prints the first step that differs. Re-recording it is a ruling that today's pull is meant to change — never a way to get CI green:
 *   REPLAY_RECORD=1 npx vitest run src/lib/confirmation-center/replay
 *
 * What stands in for production, and only this: the signed-in person and her store, the permission engine's roster, the order-scope check of the call door, the
 * ending of an order on its fifth no-answer, and the audit / refusal / PII logs. Every line of the pick, of the releases, of the holds, of the pace, of the
 * routing rule, of the queue priority and of the attempt plan is the shipped one.
 * ═══════════════════════════════════════════════════════════════════════
 */

const stage = vi.hoisted(() => ({
  db: null as unknown as Record<string, unknown>,
  actor: '',
  ids: { companyId: '', storeId: '' },
}));

/** What each of them holds: the agents work a desk; the supervisor logs calls on any order (`orders.assign` frees her of «اسحبي الطلب أول»). */
function person(id: string): SessionUser {
  const keys = ['orders.contact_log', 'orders.claim', 'orders.edit', 'orders.view', ...(id === 'مشرفة' ? ['orders.assign'] : ['confirmation.pull', 'confirmation.work', 'orders.confirm'])];
  return {
    id,
    name: id,
    role: 'CONFIRMATION_AGENT',
    status: 'ACTIVE',
    companyId: stage.ids.companyId,
    permissions: keys,
    effectiveGrants: { fullAccess: false, grants: Object.fromEntries(keys.map((k) => [k, { scope: 'ALL_COMPANY' }])) },
  } as unknown as SessionUser;
}

vi.mock('@/lib/db', () => ({ db: new Proxy({}, { get: (_t, name: string) => stage.db[name] }) }));
vi.mock('@/lib/geo-context', async (original) => ({
  ...(await original<object>()),
  requireContext: async () => ({ user: person(stage.actor), ...stage.ids, country: COUNTRY }),
}));
vi.mock('@/lib/authorization', async (original) => ({
  ...(await original<object>()),
  requirePermission: async (permission: string) => {
    const user = person(stage.actor);
    if (!user.permissions.includes(permission as never)) throw new Error('FORBIDDEN');
    return user;
  },
}));
vi.mock('@/lib/notification-audience', () => ({
  resolveAudience: async () => AGENTS.filter((a) => canPullAt(a, new Date())).map(person),
}));
vi.mock('@/lib/rbac', async (original) => ({
  ...(await original<object>()),
  assertOrderAccess: async (orderId: string) => ({ allowed: true, order: { ...(await (stage.db.order as { findFirst: (a: object) => Promise<Row> }).findFirst({ where: { id: orderId } })) } }),
}));
vi.mock('@/lib/order-cancel', () => ({
  endOrder: async (input: { orderId: string; endAs: string; reason: string }) => {
    await (stage.db.order as { updateMany: (a: object) => Promise<unknown> }).updateMany({
      where: { id: input.orderId },
      data: { confirmationStatus: input.endAs, status: input.endAs, rejectionReason: input.reason },
    });
    return { ok: true, afterCommit: async () => {} };
  },
}));
vi.mock('@/lib/audit', async (original) => ({ ...(await original<object>()), logAudit: async () => {} }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => {} }));
vi.mock('@/lib/desk-refusals', async (original) => ({ ...(await original<object>()), logDeskRefusal: async () => true }));

const GOLDEN = join(__dirname, 'the-seven-day-pull-replay.golden.txt');

let pullDoor: () => Promise<Response>;
let contactDoor: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
const warnings: string[] = [];
let runs = 0;

interface Played extends PlayedWeek {
  mem: MemoryDb;
  ids: { companyId: string; storeId: string };
}

/** One whole week, from an empty desk. Every run has its own company and store, so no cache of the engine carries anything from the run before. */
async function play(rules: WeekRules = LIVE_RULES, options: MemoryOptions = {}, enough?: (line: string) => boolean): Promise<Played> {
  const ids = { companyId: `company-${++runs}`, storeId: `store-${runs}` };
  const mem = memoryDb(options);
  stage.db = mem.client;
  stage.ids = ids;
  vi.setSystemTime(new Date('2026-11-21T00:00:00.000Z'));
  seed(mem, ids, rules);
  const answered = async (response: Response) => ({ status: response.status, body: (await response.json()) as Row });
  const doors: Doors = {
    pull: async (agent) => {
      stage.actor = agent;
      return answered(await pullDoor());
    },
    contact: async (agent, orderId, body) => {
      stage.actor = agent;
      const req = new Request('http://replay.test/contact', { method: 'POST', body: JSON.stringify(body) });
      return answered(await contactDoor(req, { params: Promise.resolve({ id: orderId }) }));
    },
  };
  const run = await runWeek(mem, doors, ids, (now) => vi.setSystemTime(now), enough);
  return { ...run, mem, ids };
}

/** The first step where two weeks part, with the steps before it — null when they are the same week. */
function firstDifference(expected: readonly string[], actual: readonly string[]): string | null {
  const length = Math.max(expected.length, actual.length);
  for (let i = 0; i < length; i++) {
    if (expected[i] === actual[i]) continue;
    return [`line ${i + 1} of ${expected.length} (this run: ${actual.length})`, ...expected.slice(Math.max(0, i - 4), i).map((l) => `    ${l}`), `  golden: ${expected[i] ?? '(end)'}`, `  now:    ${actual[i] ?? '(end)'}`].join('\n');
  }
  return null;
}

const golden = () => readFileSync(GOLDEN, 'utf8').replace(/\r\n/g, '\n').trimEnd().split('\n');
/** The lines that say who got which order — the rest of the transcript is why the next one differs. */
const isPull = (line: string) => line.includes(' pull → ');
const pulls = (transcript: readonly string[]) => transcript.filter(isPull);

describe('the seven-day pull replay', () => {
  let live: Played;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.spyOn(console, 'warn').mockImplementation((...args) => void warnings.push(args.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...args) => void warnings.push(args.join(' ')));
    pullDoor = (await import('@/app/api/confirmation/pull/route')).POST;
    contactDoor = (await import('@/app/api/orders/[id]/contact-attempts/route')).POST;
    live = await play();
  }, 120_000);

  afterAll(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('the engine asked nothing the replay cannot answer, and nothing fell back in silence', () => {
    expect([...new Set(live.mem.faults)]).toEqual([]);
    expect(warnings).toEqual([]);
    expect(Object.keys(live.counts).filter((k) => k.startsWith('call-refused:') && k !== 'call-refused:NOT_HELD')).toEqual([]);
    expect(Object.keys(live.counts).filter((k) => /^refused:(\d+|INTERNAL|FORBIDDEN)/.test(k))).toEqual([]);
  });

  it('is a real week: hundreds of pulls, every step of the pick, every refusal the live rules can reach, releases, holds and closes', () => {
    const n = (key: string) => live.counts[key] ?? 0;
    expect(n('arrival')).toBeGreaterThanOrEqual(350);
    expect(n('pull')).toBeGreaterThanOrEqual(500);
    for (const step of ['HELD_FOR_HER', 'PRIORITY', 'NEW', 'PROMISE', 'POSTPONED_DUE', 'RETRY_DUE', 'OLDEST']) {
      expect(n(`step:${step}`), `step ${step}`).toBeGreaterThanOrEqual(3);
    }
    /* `CAP_WITHOUT_ATTEMPT` (40 untouched) is not reachable under a hand of 3, and «الشغل أول» is silent in the returns mode the plan brings with it. */
    for (const code of ['UNTOUCHED_ORDER', 'CAP_TOTAL', 'PULL_TOO_FAST', 'QUEUE_EMPTY', 'ROUTED_EMPTY']) {
      expect(n(`refused:${code}`), `refusal ${code}`).toBeGreaterThanOrEqual(1);
    }
    expect(n('release:AUTO_RELEASE_IDLE_RETURNED')).toBeGreaterThanOrEqual(5);
    expect(n('hold:HELD_FOR_AGENT')).toBeGreaterThanOrEqual(3);
    expect(n('hold:HELD_WITH_HIS_OTHER_ORDER')).toBeGreaterThanOrEqual(3);
    expect(n('outcome:NO_ANSWER') + n('outcome:BUSY')).toBeGreaterThanOrEqual(150);
    expect(n('outcome:POSTPONE')).toBeGreaterThanOrEqual(20);
    expect(n('auto-closed')).toBeGreaterThanOrEqual(1);
    expect(live.mostInHand).toBe(3);
  });

  it('the routing rule bound to the job role acts: nobody outside it draws from the pool 15:00–17:00 while it can pull, and the fallback opens it when it cannot', () => {
    expect(live.routedWhileStaffed).toEqual([]);
    expect(live.routedFallback).toBeGreaterThanOrEqual(3);
  });

  it('gives the same orders to the same people at the same steps as `main` did when the golden was recorded', () => {
    if (process.env.REPLAY_RECORD === '1') {
      writeFileSync(GOLDEN, `${live.transcript.join('\n')}\n`);
      expect.fail('the golden was recorded — run again without REPLAY_RECORD');
    }
    expect(firstDifference(golden(), live.transcript)).toBeNull();
  });

  it('is the same week when rows the database may return in any order come back the other way round', async () => {
    const reversed = await play(LIVE_RULES, { reverseTies: true });
    expect(firstDifference(golden(), reversed.transcript)).toBeNull();
  }, 60_000);

  it('stays that week when the store saved the centre with the new flow off (every field as today)', async () => {
    const saved = await play({ ...LIVE_RULES, centerSaved: true });
    // The document is really there and readable — otherwise this would prove nothing.
    const stored = JSON.parse(saved.mem.row('company', saved.ids.companyId).settings as string);
    expect(storeCenterOf(stored.confirmationCenter, saved.ids.storeId)).toMatchObject({ unreadable: false, doc: { current: { mode: 'RULES' } } });
    expect(saved.mem.faults).toEqual([]);
    expect(warnings).toEqual([]);
    expect(firstDifference(golden(), saved.transcript)).toBeNull();
  }, 60_000);

  /* ── and it FAILS when the dealing changes: each of these moves one thing the pick decides by, and the pulls must part from the golden ── */
  it.each<[string, Partial<WeekRules>, MemoryOptions]>([
    ['the pick takes the newest order where it takes the oldest', {}, { newestFirstPick: true }],
    ['the queue-priority switch is off', { queuePriority: false }, {}],
    ['the two time-of-day modes move by one hour', { queueModes: { nightFrom: 11, nightTo: 13, peakFrom: 13, peakTo: 17 } }, {}],
    ['the routing rule is stopped', { routingRuleOn: false }, {}],
    ['the hand holds two instead of three', { hand: 2 }, {}],
    ['the attempt plan is off', { cadence: false }, {}],
  ])('turns red when %s', async (_what, change, options) => {
    const expected = pulls(golden());
    let heard = 0;
    let parted: string | null = null;
    // The week stops at the first pull that is not the golden’s.
    await play({ ...LIVE_RULES, ...change }, options, (line) => {
      if (!isPull(line)) return false;
      if (line !== expected[heard]) parted = line;
      heard++;
      return parted !== null;
    });
    expect(parted).not.toBeNull();
  }, 60_000);

  it('knows its own cast: nobody but the four agents pulls, and the supervisor never does', () => {
    const who = new Set(pulls(live.transcript).map((l) => l.split(' ')[2]));
    expect([...who].sort()).toEqual([...AGENTS].sort());
    expect(who.has(SUPERVISOR)).toBe(false);
  });
});
