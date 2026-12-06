import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const told: { audience: { userIds: string[] }; message: string }[] = [];
vi.mock('../../notification', () => ({
  createNotification: vi.fn(async (a: { audience: { userIds: string[] }; message: string }) => {
    told.push({ audience: a.audience, message: a.message });
    return a.audience.userIds.length;
  }),
}));
const supervisors = vi.hoisted(() => ({ ids: ['sup1', 'sup2'], fails: false, asked: [] as unknown[] }));
vi.mock('../../notification-audience', () => ({
  resolveAudience: vi.fn(async (q: unknown) => {
    supervisors.asked.push(q);
    if (supervisors.fails) throw new Error('db down');
    return supervisors.ids.map((id) => ({ id }));
  }),
}));

import { carryAlerts } from './effects';
import { findEngineConflicts } from './conflicts';
import { DEFAULT_RULE_PREFIX, defaultDocument, defaultRules, installDefaults, isDefaultVersion } from './defaults';
import { decideDuplicates } from './duplicates/decide';
import type { OrderShape } from './duplicates/shape';
import { LIST_POLICY_DEFAULT, listPolicyOf, policyDue } from './list-policy';
import { validateEngineDocument, validateRule, type EngineDocument } from './model';
import type { OrderFacts } from './registry';
import { momentOf } from './resolve';
import type { ConflictAgent, ConflictBase } from './segments';
import { engineStoreOf, readEngineDocument, saveEngine, setEngineSwitch, type EngineSaveEnv } from './storage';

/**
 * P5a — THE DEFAULT RULES ARE DATA (guards; no registry entry is wired by this file, so it is not a `.proof.test.ts`). The set is valid, the camera finds no ERROR in it, it gives the owner's
 * table a–i of the duplicates, its list policy is the old pair of numbers, the installer writes it through the guard only to a store that has written nothing and never moves the switch, and
 * the alert reaches the store's supervisors by the permission, resolved when it is carried. «Same pull as today» with the real pull: `the-default-rules-give-todays-pull.test.ts`.
 */

const NOW = new Date('2026-12-01T09:00:00Z');
const MOMENT = momentOf(NOW, 'UTC');
const agent = (id: string): ConflictAgent => ({
  id, nameAr: id, workFrom: 540, workTo: 1020, restDays: [5], restToday: false, disabled: false, jobRoleIds: ['r1'], shiftsToday: [],
  attendance: { checkedIn: false, checkedOut: false, firstInAtMs: null, lastOutAtMs: null },
});
const BASE: ConflictBase = { buckets: ['NEW', 'NO_ANSWER_DUE'], filters: {}, caps: { NEW: { DAY: 40 } }, stack: {}, pullsPerHour: 12 };
const env = (): EngineSaveEnv => ({ now: NOW, nextWorkStart: NOW, byUserId: 'owner', context: { desk: { timezone: 'UTC', agents: [agent('a1')] }, base: BASE } });
const SCOPE = { companyId: 'c1', storeId: 's1' };

type Client = Parameters<typeof saveEngine>[0];
function memoryClient(initial: string | null) {
  const row = { settings: initial, writes: 0 };
  const tx = {
    $queryRaw: async () => [{ settings: row.settings }],
    company: {
      findUnique: async () => ({ settings: row.settings }),
      update: async ({ data }: { data: { settings: string } }) => {
        row.settings = data.settings;
        row.writes++;
      },
    },
  };
  return { row, client: { ...tx, $transaction: async <T,>(fn: (t: typeof tx) => Promise<T>) => fn(tx) } as unknown as Client };
}
const storedOf = (settings: string | null) => engineStoreOf(settings ? (JSON.parse(settings) as Record<string, unknown>).rulesEngine : undefined, SCOPE.storeId).doc;

describe('the set is data the engine already understands', () => {
  it('every rule passes the model’s own validator and the document passes the document validator', () => {
    for (const r of defaultRules()) expect(validateRule(r), r.id).toMatchObject({ ok: true });
    expect(validateEngineDocument(defaultDocument()).ok).toBe(true);
    expect(new Set(defaultRules().map((r) => r.id)).size).toBe(defaultRules().length);
    for (const r of defaultRules()) expect(r.id.startsWith(DEFAULT_RULE_PREFIX)).toBe(true);
  });

  it('it is OFF, nobody is assigned and no plan — the switch and the audience are never the set’s', () => {
    expect(defaultDocument()).toMatchObject({ enabled: false, plans: [], assignments: [] });
  });

  it('the camera finds no ERROR and no warning in it, even with the engine on and nobody assigned', () => {
    const judged = findEngineConflicts({ document: { ...defaultDocument(), enabled: true } }, { timezone: 'UTC', agents: [agent('a1')] }, BASE, undefined, NOW);
    expect(judged.map((c) => `${c.severity}:${c.code}`)).toEqual([]);
  });

  it('it reads no customer: no name, phone or address is written in it', () => {
    const text = JSON.stringify(defaultDocument());
    expect(text).not.toMatch(/phone|mobile|address|email|customer\./i);
  });

  it('it holds no rule that shapes the pull (that is why it changes nothing there)', () => {
    for (const r of defaultRules()) expect(['INTAKE', 'PERIODIC']).toContain(r.trigger);
    for (const r of defaultRules()) for (const a of r.then) expect(['PULL', 'QUOTA', 'CYCLE', 'FEED', 'TWINS', 'POSTPONE', 'NOTIFY', 'SWITCH_RULE', 'SWITCH_PLAN']).not.toContain(a.action);
  });
});

const FACTS: OrderFacts = { bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 0, source: null, channelKind: null, productId: 'p1', offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 10, currency: 'JOD', createdOn: '2026-12-01', today: '2026-12-01' };
const ago = (m: number) => NOW.getTime() - m * 60_000;
const ord = (id: string, over: Partial<OrderShape> = {}): OrderShape => ({
  id, orderNumber: `#${id}`, createdAtMs: NOW.getTime(), confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', claimedById: null, followUpAtMs: null,
  lines: [{ productId: 'p1', quantity: 1, variant: null }], price: 10, offerId: null, name: 'سامي الأحمد', address: 'دمشق المزة', ...over,
});
const lines = (...l: [string, number, (string | null)?][]) => l.map(([productId, quantity, variant]) => ({ productId, quantity, variant: variant ?? null }));
const live: EngineDocument = { ...defaultDocument(), enabled: true };
const decide = (neo: OrderShape, twins: OrderShape[], door = 'PUBLIC_ORDER') => decideDuplicates(live, { door, neo, twins, order: FACTS, moment: MOMENT, peopleOfRoles: () => [] });

describe('the owner’s table a–i, as rules', () => {
  it('a · none confirmed, the same thing: the better one stays, the rest is cancelled', () => {
    expect(decide(ord('n', { lines: lines(['p1', 3]) }), [ord('old', { createdAtMs: ago(30) })])).toMatchObject({ verdict: 'KEEP_BEST_CANCEL_REST', plan: { keepId: 'n', cancelIds: ['old'] } });
  });
  it('b · an earlier confirmed order: not larger → the new one is cancelled; larger → ask the girl who confirmed', () => {
    const confirmed = ord('c', { createdAtMs: ago(60), confirmationStatus: 'CONFIRMED', claimedById: 'g2' });
    expect(decide(ord('n'), [confirmed])).toMatchObject({ verdict: 'CANCEL_NEW', plan: { keepId: 'c', cancelIds: ['n'] } });
    expect(decide(ord('n', { lines: lines(['p1', 4]) }), [confirmed])).toMatchObject({ verdict: 'ASK_RAISE_QTY', plan: { askUserId: 'g2', cancelIds: [] } });
  });
  it('c · an earlier shipped order: the new one stays and the supervisors are told', () => {
    const d = decide(ord('n'), [ord('s', { createdAtMs: ago(600), confirmationStatus: 'CONFIRMED', shippingStatus: 'SHIPPED' })]);
    expect(d).toMatchObject({ verdict: 'KEEP_NEW', plan: { cancelIds: [] }, alerts: [{ text: 'عنده طلب مؤكد بالطريق', supervisors: true }] });
  });
  it('e · a different variant: one stays with its variant cleared and the supervisors are told to ask', () => {
    const d = decide(ord('n', { lines: lines(['p1', 1, 'M']) }), [ord('t', { createdAtMs: ago(10), lines: lines(['p1', 1, 'L']) })]);
    expect(d).toMatchObject({ verdict: 'KEEP_ONE_CLEAR_VARIANT', alerts: [{ text: 'الزبون اختار خيارين، اسأليه', supervisors: true }] });
  });
  it('f · one contains the other: the contained is cancelled; a partial overlap only tells the supervisors', () => {
    const big = ord('big', { createdAtMs: ago(20), lines: lines(['p1', 1], ['p2', 1]) });
    expect(decide(ord('n'), [big])).toMatchObject({ verdict: 'CANCEL_CONTAINED', plan: { keepId: 'big', cancelIds: ['n'] } });
    const partial = decide(ord('n', { lines: lines(['p1', 1], ['p3', 1]) }), [big]);
    expect(partial).toMatchObject({ verdict: null, plan: null, alerts: [{ text: 'طلبين بيتقاطعوا جزئياً', supervisors: true }] });
  });
  it('g · the price differs: the oldest stays and the supervisors are told', () => {
    const d = decide(ord('n', { offerId: 'o2' }), [ord('old', { createdAtMs: ago(30) })]);
    expect(d).toMatchObject({ verdict: 'KEEP_OLDEST', plan: { keepId: 'old', cancelIds: ['n'] }, alerts: [{ text: 'السعر مختلف بين الطلبين', supervisors: true }] });
  });
  it('h · the same number under another name or address: only the supervisors are told, nothing is decided', () => {
    const d = decide(ord('n', { name: 'محمد' }), [ord('old', { createdAtMs: ago(30) })]);
    expect(d).toMatchObject({ verdict: null, plan: null, alerts: [{ text: 'نفس الرقم باسم أو عنوان مختلف', supervisors: true }] });
  });
  it('the file import only tells (no plan is executable)', () => {
    expect(decide(ord('n', { lines: lines(['p1', 3]) }), [ord('old', { createdAtMs: ago(30) })], 'FILE_IMPORT')?.executable).toBe(false);
  });
});

describe('the list policy is the old pair of numbers', () => {
  it('with the set on, the policy is exactly the default, and the rule’s cadence is the job’s own tick (it is looked at on every wake)', () => {
    const policy = listPolicyOf(live, NOW, 'UTC');
    expect(policy).toMatchObject({ expireDays: LIST_POLICY_DEFAULT.expireDays, idleShifts: LIST_POLICY_DEFAULT.idleShifts, ruleId: `${DEFAULT_RULE_PREFIX}list-policy` });
    for (const minutes of [0, 1, 7, 14, 15, 16, 29, 44, 61, 100, 1234]) expect(policyDue(policy, new Date(Date.UTC(2026, 11, 1, 9, minutes)), 900_000), `+${minutes}`).toBe(true);
  });
  it('the job’s tick is the 15 minutes the rule says (a change of the job’s tick must change the rule)', () => {
    expect(readFileSync(new URL('../../jobs/definitions-are-pinned.test.ts', import.meta.url), 'utf8')).toContain("['winback-lists', 900, undefined]");
  });
});

describe('the label «افتراضي» is computed, so it never lies', () => {
  it('the set is the default; one edit makes it the owner’s', () => {
    expect(isDefaultVersion(defaultDocument())).toBe(true);
    expect(isDefaultVersion({ ...defaultDocument(), enabled: true })).toBe(true);
    const [first, ...rest] = defaultRules();
    expect(isDefaultVersion({ ...defaultDocument(), rules: [{ ...first, enabled: false }, ...rest] })).toBe(false);
    expect(isDefaultVersion({ ...defaultDocument(), rules: rest })).toBe(false);
    expect(isDefaultVersion({ version: 1, enabled: false, rules: [], plans: [], assignments: [] })).toBe(false);
  });
});

describe('installing goes through the guard and never overwrites', () => {
  it('a store with nothing stored gets the set as ONE version, with the engine still OFF', async () => {
    const { row, client } = memoryClient('{}');
    const result = await installDefaults(client, SCOPE, env());
    expect(result.installed).toBe(true);
    const doc = storedOf(row.settings);
    expect(doc?.current.rules.map((r) => r.id)).toEqual(defaultRules().map((r) => r.id));
    expect(doc?.current.enabled).toBe(false);
    expect(isDefaultVersion(doc!.current)).toBe(true);
    // «رجّع» brings the empty store back: what was there before is the one kept version.
    expect(doc?.previous.map((p) => p.rule)).toEqual([{ version: 1, enabled: false, rules: [], plans: [], assignments: [] }]);
    expect(row.writes).toBe(1);
  });

  it('twice installs once: the second time nothing is written', async () => {
    const { row, client } = memoryClient('{}');
    await installDefaults(client, SCOPE, env());
    const written = row.writes;
    const again = await installDefaults(client, SCOPE, env());
    expect(again).toMatchObject({ installed: false, reason: 'HAS_RULES' });
    expect(row.writes).toBe(written);
  });

  it('a store whose only document is the engine switch gets the set and keeps the switch as it was (ON stays ON)', async () => {
    const { row, client } = memoryClient('{}');
    // The switch alone: a document with nothing in it.
    const { changeStoreEngine } = await import('./storage');
    await changeStoreEngine(client, SCOPE.companyId, SCOPE.storeId, (s) => setEngineSwitch(s, true, NOW.getTime(), 'owner'));
    expect(storedOf(row.settings)?.current).toMatchObject({ enabled: true, rules: [] });
    expect((await installDefaults(client, SCOPE, env())).installed).toBe(true);
    expect(storedOf(row.settings)?.current).toMatchObject({ enabled: true });
    expect(storedOf(row.settings)?.current.rules).toHaveLength(defaultRules().length);
  });

  it('a store that wrote even one rule is left exactly as it is', async () => {
    const { row, client } = memoryClient('{}');
    const mine = validateRule({ id: 'mine', nameAr: 'قاعدتي', enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW', 'NO_ANSWER_DUE'] }], limits: {}, end: null, oneOff: false });
    if (!mine.ok) throw new Error(mine.errorAr);
    const saved = await saveEngine(client, SCOPE, { kind: 'SAVE_RULE', rule: mine.value, assignment: { userIds: ['a1'], roleIds: [] } }, 'NOW', env());
    expect(saved.ok ? [] : saved).toEqual([]);
    const before = row.settings;
    expect(await installDefaults(client, SCOPE, env())).toMatchObject({ installed: false, reason: 'HAS_RULES' });
    expect(row.settings).toBe(before);
  });

  it('an unreadable stored value is never written over', async () => {
    const { row, client } = memoryClient(JSON.stringify({ rulesEngine: { v: 99 } }));
    const before = row.settings;
    expect(await installDefaults(client, SCOPE, env())).toMatchObject({ installed: false, reason: 'UNREADABLE' });
    expect(row.settings).toBe(before);
  });

  it('every other key of the settings stays as it was', async () => {
    const others = { ai: { provider: 'local' }, confirmationCenter: { v: 1, stores: {} } };
    const { row, client } = memoryClient(JSON.stringify(others));
    await installDefaults(client, SCOPE, env());
    const after = JSON.parse(row.settings ?? '{}') as Record<string, unknown>;
    expect(after.ai).toEqual(others.ai);
    expect(after.confirmationCenter).toEqual(others.confirmationCenter);
  });

  it('the stored set can be read back by the editor’s own reader', async () => {
    const { client } = memoryClient('{}');
    await installDefaults(client, SCOPE, env());
    const read = await readEngineDocument(client, SCOPE.companyId, SCOPE.storeId);
    expect(read.unreadable).toBe(false);
    expect(read.doc?.current.rules).toHaveLength(defaultRules().length);
  });
});

describe('the alert reaches the store’s supervisors by the permission, when it is carried', () => {
  const ask = { companyId: 'c1', storeId: 's1', dayStart: new Date('2026-12-01T00:00:00Z') };
  const tx = (already: { message: string; userId: string }[] = []) => ({ notification: { findMany: vi.fn(async () => already) } });

  it('the people who hold `confirmation.supervise` for THAT store are told, once each', async () => {
    told.length = 0;
    supervisors.asked.length = 0;
    const n = await carryAlerts(tx(), ask, [{ text: 'عنده طلب مؤكد بالطريق', userIds: [], supervisors: true }]);
    expect(n).toBe(2);
    expect(told).toEqual([{ audience: { userIds: ['sup1', 'sup2'] }, message: 'عنده طلب مؤكد بالطريق' }]);
    expect(supervisors.asked).toEqual([{ companyId: 'c1', storeId: 's1', audience: { permission: 'confirmation.supervise' } }]);
  });

  it('a supervisor already told this text today is not told again; a colleague named by the rule is told as well', async () => {
    told.length = 0;
    await carryAlerts(tx([{ message: 'نص', userId: 'sup1' }]), ask, [{ text: 'نص', userIds: ['g1'], supervisors: true }]);
    expect(told).toEqual([{ audience: { userIds: ['g1', 'sup2'] }, message: 'نص' }]);
  });

  it('an alert that does not ask for the supervisors never reads them', async () => {
    told.length = 0;
    supervisors.asked.length = 0;
    await carryAlerts(tx(), ask, [{ text: 'x', userIds: ['g1'] }]);
    expect(supervisors.asked).toEqual([]);
    expect(told).toEqual([{ audience: { userIds: ['g1'] }, message: 'x' }]);
  });

  it('when the supervisors cannot be read the named people are still told and nothing throws', async () => {
    told.length = 0;
    supervisors.fails = true;
    await expect(carryAlerts(tx(), ask, [{ text: 'y', userIds: ['g1'], supervisors: true }])).resolves.toBe(1);
    supervisors.fails = false;
    expect(told).toEqual([{ audience: { userIds: ['g1'] }, message: 'y' }]);
  });
});
