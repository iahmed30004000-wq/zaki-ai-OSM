/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE WORLD THE PULL PROOFS RUN IN (RE2a2; test support only — nothing in the app imports it).
 *
 * The REAL `POST /api/confirmation/pull` — the real `centerPickFor`, the real engine adapter, the real resolver, the real `pullNextOrder` — over the strict database
 * in memory of the seven-day replay. Only the signed-in person and her store, the roster of who may pull, and the audit / refusal / PII sinks are stand-ins, as in the
 * replay. The clock is injected (`Date` is faked) and the store's rules are written in the format the engine's door keeps them in.
 *
 * A proof file imports this module BEFORE anything of the app and then `await import`s the route, so the mocks below are in place when it loads.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { CONFIRMATION_RULE_DEFAULT } from '../../confirmation-rule-settings';
import { vi } from 'vitest';
import type { SessionUser } from '@/types/auth';
import { CENTER_SETTINGS_TODAY, type CenterSettings } from '../settings-model';
import { memoryDb, type MemoryDb, type Row } from '../replay/memory-db';
import { validateRule, type BacklogRelease, type EngineDocument, type Rule } from './model';

const stage = vi.hoisted(() => ({ db: null as unknown as Record<string, unknown>, actor: '', ids: { companyId: '', storeId: '' }, agents: [] as string[] }));

export const COUNTRY = { timezone: 'UTC', workHoursStart: '00:00', workHoursEnd: '23:59', weekendDays: [] as number[], code: 'JO', allowNegativeStock: false, minorUnit: 2, currencyCode: 'JOD' };

function person(id: string): SessionUser {
  const keys = ['orders.contact_log', 'orders.claim', 'orders.edit', 'orders.view', 'confirmation.pull', 'confirmation.work', 'orders.confirm', 'confirmation.rules_view', 'confirmation.rules_edit', 'confirmation.mode_switch'];
  return {
    id, name: id, role: 'CONFIRMATION_AGENT', status: 'ACTIVE', companyId: stage.ids.companyId, permissions: keys,
    effectiveGrants: { fullAccess: false, grants: Object.fromEntries(keys.map((k) => [k, { scope: 'ALL_COMPANY' }])) },
  } as unknown as SessionUser;
}

vi.mock('@/lib/db', () => ({ db: new Proxy({}, { get: (_t, name: string) => stage.db[name] }) }));
vi.mock('@/lib/geo-context', async (original) => ({ ...(await original<object>()), requireContext: async () => ({ user: person(stage.actor), ...stage.ids, country: COUNTRY }) }));
vi.mock('@/lib/authorization', async (original) => ({
  ...(await original<object>()),
  requirePermission: async (permission: string) => {
    const user = person(stage.actor);
    if (!user.permissions.includes(permission as never)) throw new Error('FORBIDDEN');
    return user;
  },
}));
vi.mock('@/lib/notification-audience', () => ({ resolveAudience: async (q: { audience: { userIds?: (string | null | undefined)[] } }) => stage.agents.filter((a) => !q.audience.userIds || q.audience.userIds.includes(a)).map(person) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => {} }));
vi.mock('@/lib/desk-refusals', async (original) => ({ ...(await original<object>()), logDeskRefusal: async () => true }));

/** Tuesday 1 December 2026, UTC. */
export const at = (hour: number, minute = 0, day = 1): Date => new Date(Date.UTC(2026, 11, day, hour, minute));
export const minutesBefore = (now: Date, minutes: number): Date => new Date(now.getTime() - minutes * 60_000);

let worlds = 0;
const SAVED = '2026-11-20T00:00:00.000Z';
const versioned = <T>(current: T) => ({ v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: null, previous: [] as never[] });

/** A rule as the engine's door would have validated it — an invalid one fails the test that wrote it. */
export function rule(id: string, over: Partial<Rule> & Pick<Rule, 'then'>): Rule {
  const r: Rule = {
    id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, limits: {}, end: null, oneOff: false, ...over,
  };
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(`${id}: ${checked.errorAr}`);
  return r;
}

export interface OrderSpec {
  id: string;
  createdAt: Date;
  source?: string;
  productId?: string;
  offerId?: string | null;
  regionId?: string | null;
  totalAmount?: number;
  confirmationStatus?: string;
  postponedUntil?: Date | null;
  channelKind?: string;
  /** How many calls were logged on it (a number ≥ 1 puts it in «لا رد»). */
  attempts?: number;
  claimedById?: string;
  /** The order's cancel / rejection reason code (`order.cancelReason`). */
  cancelReason?: string;
  /** How many times it was postponed (`order.postponements`). */
  postponeCount?: number;
  /** The order's own currency code (default `JOD`). */
  currency?: string;
  /** The customer it belongs to — two orders of one customer are twins (P2). */
  customerId?: string;
}

export class World {
  readonly mem: MemoryDb;
  readonly ids: { companyId: string; storeId: string };
  /** The injected clock. */
  now: Date;
  private engine: { rules: Rule[]; assignments: { ruleId: string; userIds: string[]; roleIds: string[] }[]; enabled: boolean } | null = null;
  private center: CenterSettings = { ...CENTER_SETTINGS_TODAY, agentFlow: 'NEW' };
  private pulls = 0;
  /** «نظام الجولات» (call proof and cadence) — the mode in which the hand limit and the return of an order bind. Off unless a proof turns it on. */
  private cadence = false;
  /** The win-back pull's own switch (inside the engine's document, independent of the engine's). */
  private winbackPull: boolean | null = null;
  /** The win-back rules switch and the shared-pool switch (RE2d proofs); null = the key is not in the document at all. */
  private winbackRules: boolean | null = null;
  private sharedPool: boolean | null = null;
  /** The automatic backlog release's setting (RE2e proofs); null = the key is not in the document at all. */
  private release: BacklogRelease | null = null;
  private customers = 0;
  /** The owner's one fresh age (`confirmationRule.freshMinutes`); null = nothing saved, so the default's. */
  private freshMinutes: number | null = null;
  /** One rule assigned to these people (or roles) only; the document's other rules keep who they had (MAT-2). */
  assignOnly(ruleId: string, who: string[] | { userIds?: string[]; roleIds?: string[] }): void {
    const named = Array.isArray(who) ? { userIds: who, roleIds: [] } : { userIds: who.userIds ?? [], roleIds: who.roleIds ?? [] };
    if (this.engine) this.engine.assignments = this.engine.assignments.map((a) => (a.ruleId === ruleId ? { ruleId, ...named } : a));
    this.save();
  }

  /** A job role of the store and the people who hold it (a person may hold several). */
  role(id: string, members: readonly string[]): void {
    this.mem.insert('confirmationJobRole', { id, companyId: this.ids.companyId, storeId: this.ids.storeId, name: id, isActive: true });
    for (const userId of members) this.mem.insert('confirmationJobRoleMember', { companyId: this.ids.companyId, roleId: id, jobRoleId: id, userId });
  }

  /** The engine's plans (RE5b): groups of rules, one enabled; empty = no plan. */
  private plans: EngineDocument['plans'] = [];
  private channels = new Map<string, string>();

  constructor(readonly agents: readonly string[], start: Date = at(10)) {
    const n = ++worlds;
    this.ids = { companyId: `proof-company-${n}`, storeId: `proof-store-${n}` };
    this.mem = memoryDb();
    this.now = start;
    // The engine's writers take the company's settings row lock (`SELECT … FOR UPDATE`); one process has nothing to wait for, so it just answers the row.
    const { mem } = this;
    const companyId = this.ids.companyId;
    const wrapped: Record<string, unknown> = new Proxy(mem.client, {
      get: (t, name, r) => (name === '$queryRaw' ? async () => [{ settings: mem.row('company', companyId).settings }] : name === '$transaction' ? async (run: (tx: unknown) => Promise<unknown>) => run(wrapped) : Reflect.get(t, name, r)),
    });
    stage.db = wrapped;
    stage.ids = this.ids;
    stage.agents = [...agents];
    vi.setSystemTime(start);
    this.mem.insert('company', { id: this.ids.companyId, settings: '{}' });
    for (const id of agents) this.mem.insert('user', { id, companyId: this.ids.companyId, name: id, role: 'CONFIRMATION_AGENT', status: 'ACTIVE' });
    this.save();
  }

  /** The caches of the centre and the engine live thirty seconds: a change of the store's rules is made when they have lapsed. */
  private save(): void {
    this.now = new Date(this.now.getTime() + 31_000);
    vi.setSystemTime(this.now);
    const { storeId, companyId } = this.ids;
    const doc =
      (this.engine || this.winbackPull !== null || this.winbackRules !== null || this.sharedPool !== null || this.release !== null) &&
      ({
        version: 1,
        enabled: this.engine?.enabled ?? false,
        rules: this.engine?.rules ?? [],
        plans: this.plans,
        assignments: (this.engine?.assignments ?? []).map((a) => ({ id: `as-${a.ruleId}`, ...a })),
        ...(this.winbackPull !== null || this.winbackRules !== null || this.sharedPool !== null || this.release !== null
          ? {
              winback: {
                pull: this.winbackPull ?? false,
                ...(this.winbackRules !== null ? { rulesOn: this.winbackRules } : {}),
                ...(this.sharedPool !== null ? { sharedPool: this.sharedPool } : {}),
                ...(this.release !== null ? { release: this.release } : {}),
              },
            }
          : {}),
      } satisfies EngineDocument);
    this.mem.row('company', companyId).settings = JSON.stringify({
      ...(this.cadence ? { callProofAndCadence: { enabled: true, enabledAt: '2026-11-17T10:12:10.952Z' } } : {}),
      ...(this.freshMinutes !== null ? { confirmationRule: versioned({ ...CONFIRMATION_RULE_DEFAULT, freshMinutes: this.freshMinutes }) } : {}),
      confirmationCenter: { v: 1, stores: { [storeId]: versioned(this.center) } },
      ...(doc ? { rulesEngine: { v: 1, stores: { [storeId]: versioned(doc) } } } : {}),
    });
  }

  /** The engine's document: these rules, each assigned to these people (or roles), the engine's own switch on or off. */
  setEngine(rules: Rule[], assigned: string[] | { userIds?: string[]; roleIds?: string[] } = this.agents as string[], enabled = true): void {
    const who = Array.isArray(assigned) ? { userIds: assigned, roleIds: [] } : { userIds: assigned.userIds ?? [], roleIds: assigned.roleIds ?? [] };
    this.engine = { rules, assignments: rules.map((r) => ({ ruleId: r.id, ...who })), enabled };
    this.save();
  }

  /** The engine's plans (a group of saved rules, one enabled); the rules themselves come from `setEngine`. */
  setPlans(plans: EngineDocument['plans']): void {
    this.plans = plans;
    this.save();
  }

  /** The engine's switch alone (the switch door moves only this), every rule kept. */
  switchEngine(enabled: boolean): void {
    if (this.engine) this.engine.enabled = enabled;
    this.save();
  }

  /** The win-back pull's switch alone (every rule and the engine's own switch kept). */
  switchWinbackPull(pull: boolean): void {
    this.winbackPull = pull;
    this.save();
  }

  /** The store's win-back rules switch (`winback.rulesOn`) alone. */
  switchWinbackRules(on: boolean): void {
    this.winbackRules = on;
    this.save();
  }

  /** The shared-pool switch (`winback.sharedPool`) alone. */
  switchSharedPool(on: boolean): void {
    this.sharedPool = on;
    this.save();
  }

  /** The automatic backlog release (`winback.release`) alone: a time (store-local `HH:mm`) and a daily amount. */
  switchRelease(release: BacklogRelease | null): void {
    this.release = release;
    this.save();
  }

  /** One rule switched on or off inside the saved document. */
  switchRule(id: string, enabled: boolean): void {
    if (this.engine) this.engine.rules = this.engine.rules.map((r) => (r.id === id ? { ...r, enabled } : r));
    this.save();
  }

  /** The owner saves the ONE fresh age (minutes) in «الأرقام الأساسية» — the same document the settings door writes. */
  setFresh(minutes: number): void {
    this.freshMinutes = minutes;
    this.save();
  }

  /** The centre's saved settings, on top of «the new flow is on» (which the engine needs). */
  setCenter(over: Partial<CenterSettings>): void {
    this.center = { ...CENTER_SETTINGS_TODAY, agentFlow: 'NEW', ...over };
    this.save();
  }

  /** The owner's own numbers: a hand limit for everyone (it binds in the rounds mode, which this turns on). */
  setHand(hand: number): void {
    this.cadence = true;
    this.mem.insert('confirmationRule', { id: 'r-hand', companyId: this.ids.companyId, storeId: this.ids.storeId, name: 'حد اليد', kind: 'EMPLOYEE_NUMBERS', effectiveFrom: new Date('2026-11-01T00:00:00Z'), isActive: true, payload: { hand }, createdAt: new Date('2026-11-01T00:00:00Z') });
    this.save();
  }

  order(spec: OrderSpec): string {
    const { companyId, storeId } = this.ids;
    let channelId: string | null = null;
    if (spec.channelKind) {
      channelId = this.channels.get(spec.channelKind) ?? this.mem.insert('orderChannel', { kind: spec.channelKind }).id;
      this.channels.set(spec.channelKind, channelId as string);
    }
    this.mem.insert('order', {
      id: spec.id, companyId, storeId, orderNumber: `N-${spec.id}`, createdAt: spec.createdAt, productId: spec.productId ?? 'p1', source: spec.source ?? 'Manual', offerId: spec.offerId ?? null, regionId: spec.regionId ?? null,
      totalAmount: spec.totalAmount ?? 10, currency: spec.currency ?? 'JOD', confirmationStatus: spec.confirmationStatus ?? 'NEW', postponedUntil: spec.postponedUntil ?? null, channelId,
      postponeCount: spec.postponeCount ?? 0,
      ...(spec.customerId ? { customerId: spec.customerId } : {}),
      ...(spec.cancelReason ? { rejectionReason: spec.cancelReason } : {}),
      ...(spec.claimedById ? { claimedById: spec.claimedById, claimedAt: spec.createdAt, currentOwnerId: spec.claimedById, confirmationStatus: 'IN_PROGRESS' } : {}),
    });
    for (let i = 0; i < (spec.attempts ?? 0); i++) this.call(spec.id, 'someone', new Date(spec.createdAt.getTime() + (i + 1) * 60_000));
    return spec.id;
  }

  /**
   * A win-back order in the pool, and the cancelled order it replaces (lost `lostDaysAgo` days ago). `state` puts it where a refusal would find it: the customer closed
   * for good, with a live order of his own, with an open issue on the row, on somebody's private list, or already held.
   */
  winback(spec: { id: string; lostDaysAgo: number; createdAt?: Date; cancelReason?: string; lostReason?: string; priced?: true; state?: 'closed-for-good' | 'live-order' | 'open-issue' | 'private-list' | 'held'; customer?: string; listOf?: string; untouched?: true; tried?: true }): string {
    const { companyId, storeId } = this.ids;
    const customerId = spec.customer ?? `cust-${++this.customers}`;
    if (!this.mem.rows('customer').some((c) => c.id === customerId)) this.mem.insert('customer', { id: customerId, winbackNeverAt: spec.state === 'closed-for-good' ? new Date(0) : null });
    const lostAt = new Date(this.now.getTime() - spec.lostDaysAgo * 86_400_000);
    const sourceId = `src-${spec.id}`;
    this.mem.insert('order', { id: sourceId, companyId, storeId, customerId, orderNumber: `N-${sourceId}`, createdAt: new Date(lostAt.getTime() - 3_600_000), confirmationStatus: 'CANCELLED', rejectionReason: spec.lostReason ?? 'PRICE', totalAmount: 10, currency: 'JOD' });
    this.mem.insert('orderStatusLog', { companyId, orderId: sourceId, statusType: 'CONFIRMATION', previousValue: 'NEW', newValue: 'CANCELLED', createdAt: lostAt });
    // Born after its source's loss, as the offer door makes it; handed out and let go untouched = «انعرض من قبل».
    const createdAt = spec.createdAt ?? new Date(lostAt.getTime() + 2 * 86_400_000);
    this.mem.insert('order', {
      id: spec.id, companyId, storeId, customerId, orderNumber: `N-${spec.id}`, createdAt, replacesOrderId: sourceId, winbackListAt: createdAt, totalAmount: 10, currency: 'JOD', productId: 'p1', source: 'Manual',
      ...(spec.cancelReason ? { rejectionReason: spec.cancelReason } : {}),
      // Already priced by the store's rules (its terms written), so the pull deals it as it stands when the win-back rules act.
      ...(spec.priced ? { winbackTerms: { v: 1, reason: null, returned: false, productId: 'p1', selected: null } } : {}),
      ...(spec.state === 'private-list' ? { winbackListUserId: spec.listOf ?? 'someone', claimedById: spec.listOf ?? 'someone', confirmationStatus: spec.untouched ? 'NEW' : 'IN_PROGRESS' } : {}),
      ...(spec.state === 'held' ? { claimedById: 'someone', confirmationStatus: 'IN_PROGRESS' } : {}),
    });
    if (spec.tried) this.call(spec.id, spec.listOf ?? 'someone', new Date(createdAt.getTime() + 60_000));
    if (spec.state === 'open-issue') this.mem.insert('orderIssue', { companyId, orderId: spec.id, status: 'OPEN' });
    if (spec.state === 'live-order') this.mem.insert('order', { id: `live-${spec.id}`, companyId, storeId, customerId, orderNumber: `N-live-${spec.id}`, createdAt: minutesBefore(this.now, 30), confirmationStatus: 'IN_PROGRESS', claimedById: 'someone', totalAmount: 10, currency: 'JOD' });
    return spec.id;
  }

  /**
   * A returned parcel and the replacement the creator raised from it (RET): the source left, came back (`RETURNED`) and was received `returnedDaysAgo` days ago; the replacement
   * is a pool row like a win-back. `received` false = the desk has not received it yet (no receipt): the creator would not have raised it, so the row says what an old one would.
   */
  returned(spec: { id: string; returnedDaysAgo: number; state?: 'closed-for-good' | 'open-issue' | 'held'; customer?: string; written?: 'off' }): string {
    const { companyId, storeId } = this.ids;
    const customerId = spec.customer ?? `cust-${++this.customers}`;
    if (!this.mem.rows('customer').some((c) => c.id === customerId)) this.mem.insert('customer', { id: customerId, winbackNeverAt: spec.state === 'closed-for-good' ? new Date(0) : null });
    const receivedAt = new Date(this.now.getTime() - spec.returnedDaysAgo * 86_400_000);
    const sourceId = `src-${spec.id}`;
    this.mem.insert('order', {
      id: sourceId, companyId, storeId, customerId, orderNumber: `N-${sourceId}`, createdAt: new Date(receivedAt.getTime() - 5 * 86_400_000), confirmationStatus: 'CONFIRMED', shippingStatus: 'RETURNED',
      shippedAt: new Date(receivedAt.getTime() - 3 * 86_400_000), totalAmount: 10, currency: 'JOD',
    });
    this.mem.insert('returnReceipt', { id: `rr-${spec.id}`, companyId, orderId: sourceId, inspectedAt: receivedAt, receivedQty: spec.written === 'off' ? 0 : 1, damagedQty: 0, missingQty: spec.written === 'off' ? 1 : 0 });
    const createdAt = new Date(receivedAt.getTime() + 1_000);
    this.mem.insert('order', {
      id: spec.id, companyId, storeId, customerId, orderNumber: `N-${spec.id}`, createdAt, replacesOrderId: sourceId, winbackListAt: createdAt, totalAmount: 10, currency: 'JOD', productId: 'p1', source: 'Manual',
      // Already priced by the store's rules (the creator wrote its terms), so the pull deals it as it stands.
      winbackTerms: { v: 1, reason: null, returned: true, productId: 'p1', selected: null },
      ...(spec.state === 'held' ? { claimedById: 'someone', confirmationStatus: 'IN_PROGRESS' } : {}),
    });
    if (spec.state === 'open-issue') this.mem.insert('orderIssue', { companyId, orderId: spec.id, status: 'OPEN' });
    return spec.id;
  }

  /** A logged call on an order (the same row the call door writes) — «she worked it», so her next pull is not refused as «اسحبي الطلب أول». */
  call(orderId: string, by: string, when: Date = this.now, result = 'NO_ANSWER', durationSeconds?: number): void {
    const n = this.mem.rows('orderContactAttempt').filter((r) => r.orderId === orderId).length;
    this.mem.insert('orderContactAttempt', { companyId: this.ids.companyId, orderId, employeeId: by, employeeRole: 'CONFIRMATION_AGENT', attemptNumber: n + 1, contactMethod: 'PHONE', result, createdAt: when, ...(durationSeconds !== undefined ? { durationSeconds } : {}) });
  }

  /** Move the clock. */
  advance(minutes: number): void {
    this.now = new Date(this.now.getTime() + minutes * 60_000);
    vi.setSystemTime(this.now);
  }

  goto(when: Date): void {
    this.now = when;
    vi.setSystemTime(when);
  }

  /** One press of «اسحب» through the real door; the order it dealt (null when none), and the answer. */
  async pull(route: () => Promise<Response>, agent: string, opts: { work?: boolean } = {}): Promise<{ id: string | null; status: number; body: Row }> {
    stage.actor = agent;
    this.pulls++;
    const response = await route();
    const body = (await response.json()) as Row;
    const id: string | null = response.status === 201 ? (body.order as Row).id : null;
    // She works what she pulled, unless the proof says otherwise: one call, so the next pull is hers to take.
    if (id && opts.work !== false) this.call(id, agent);
    return { id, status: response.status, body };
  }

  /** A request to one of the engine's own doors (the rules door, its switch) as the first of the agents, who holds the editor's keys here. */
  async door(handler: (req: Request) => Promise<Response>, method: string, body: unknown): Promise<{ status: number; body: Row }> {
    stage.actor = this.agents[0];
    const response = await handler(new Request('http://localhost/rules-engine', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    return { status: response.status, body: (await response.json()) as Row };
  }

  /** A GET to one of the engine's read doors (RE3f) as one of the agents (the first by default). */
  async ask(handler: (req: Request) => Promise<Response>, url: string, agent: string = this.agents[0]): Promise<{ status: number; body: Row }> {
    stage.actor = agent;
    const response = await handler(new Request(`http://localhost${url}`));
    return { status: response.status, body: (await response.json()) as Row };
  }

  /** She checked in this morning (the mark the pull reads to know who is on duty). */
  checkIn(agent: string, when: Date = new Date(this.now.getTime() - 3_600_000)): void {
    this.mem.insert('attendanceMark', { companyId: this.ids.companyId, userId: agent, kind: 'CHECK_IN', at: when, createdAt: when });
  }

  /** The history line of an order's pull — its `why` and, when the engine dealt it, the `engine` it wrote. */
  line(orderId: string): Row | null {
    const row = this.mem.rows('orderClaimHistory').filter((r) => r.orderId === orderId && r.action === 'CLAIMED').at(-1);
    return row ? (JSON.parse(row.metadata) as Row) : null;
  }

  get faults(): string[] {
    return this.mem.faults;
  }
}

// ───────────────────────── small builders for the proofs ─────────────────────────

import type { OrderingStack, Selection, StackPiece, When } from './model';
import type { BucketKey, SortPieceKey } from './registry';

export const piece = (name: SortPieceKey, params: Record<string, unknown> = {}, on = true): StackPiece => ({ piece: name, on, params });
export const stackOf = (...pieces: StackPiece[]): OrderingStack => ({ none: false, pieces });
export const pullFrom = (buckets: BucketKey[], stack?: OrderingStack) => ({ action: 'PULL', buckets, ...(stack ? { stack } : {}) });
/** Every window of the day, every day. */
export const always: When = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
export const between = (from: string, to: string): When => ({ kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from, to } } });
export const where = (field: string, operator: string, value: string | number | boolean | (string | number)[]): Selection => ({ op: 'AND', items: [{ field, operator, value }] });
