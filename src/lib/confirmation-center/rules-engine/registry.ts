import { CHANNEL_KINDS, CHANNEL_KIND_AR } from '../../order-channel-kinds';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RULES ENGINE'S REGISTRY — the ONE file that knows the fields, buckets, operators, ordering pieces, actions and events a rule can be made of (RE1a; INERT:
 * no pull, job or screen reads it yet).
 *
 * Adding a field / bucket / operator / piece / action / event later is one entry here; the validators (`model.ts`) and, in a later phase, the editor read from it, so
 * neither needs a change.
 *
 * ABSOLUTE LIMITS, by definition of what can be written here: no field reads or shows a customer's name, phone or address; none touches money or prices; none changes
 * a confirmed order. The engine decides WHO pulls WHAT, WHEN and HOW MANY — nothing else. `order.value` (the order's total) is READ-ONLY here (owner's decision of 30/11 for the NEW engine only; the old 20/11 note in confirmation-rules.ts is untouched): it
 * filters and orders pulls, in the order's own currency, never converted, and nothing in the registry can write a money field.
 *
 * No database import lives here. Live lists (sources, products, offers, regions, roles) come through `OptionReaders`, injected by whoever has the database.
 * ═══════════════════════════════════════════════════════════════════════
 */

// ───────────────────────── values, facts, options ─────────────────────────

export type Scalar = string | number | boolean;
export type Value = Scalar | null;

/** What the engine may know about one order — no customer field exists to put here. */
export interface OrderFacts {
  bucket: BucketKey;
  confirmationStatus: string;
  ageMinutes: number;
  source: string | null;
  channelKind: string | null;
  productId: string | null;
  offerId: string | null;
  cancelReason: string | null;
  regionId: string | null;
  attempts: number;
  lastOutcome: string | null;
  /** «طازج» (`fresh-order.ts`, the one definition): a NEW order, never pulled, at or under the owner's fresh age. Absent = not asked = false. */
  isFresh?: boolean;
  /** Minutes until the promised time; negative = it passed; null = nothing was promised. */
  promisedInMinutes: number | null;
  /** The order's total, read-only, in the ORDER'S OWN currency (`currency`) — never converted. */
  value: number;
  currency: string;
  /**
   * MAT-1 — all OPTIONAL and additive (a facts object built before them reads exactly as it did; a field that reads one of them is empty without it). Codes, counts, flags
   * and times only — no name, phone, address or note.
   * `createdOn` — the calendar DATE the order was created, in the STORE's timezone (`YYYY-MM-DD`). `today` — the store's day the facts were read on: what a relative
   * operand («اليوم − N») counts from, so every reader that has the order's facts can resolve it without a clock.
   */
  createdOn?: string;
  today?: string;
  /** Minutes since the last contact attempt; null = never called. */
  sinceLastCallMinutes?: number | null;
  /** Minutes since the order was lost (the win-back and returns baskets); null = the basket holds no loss date (a live order was never cancelled). */
  sinceCancelMinutes?: number | null;
  /** How many times the order was postponed. */
  postponements?: number;
  /** Seconds the LAST call lasted, when the store records it («إثبات المكالمات»); null = not measured. */
  lastCallSeconds?: number | null;
}

export interface AgentFacts {
  role: string;
  /** ONLY the working-hours schedule: not disabled, not on a rest day, the minute inside her hours (`isWorking`). Her check-in today is NOT read here (separate facts, not this one). */
  inShift: boolean;
  inHand: number;
  /** What she PULLED today from the bucket (the CLAIMED / PULL_NEXT lines of the claim history) — not what she finished. The field's label says «سحبت». */
  doneToday: Readonly<Record<BucketKey, number>>;
  quotaLeft: Readonly<Record<BucketKey, number | null>>;
  /**
   * MAT-2, all OPTIONAL and additive (a builder that does not know them leaves them out: the field then reads «nothing» and a condition on it does not match):
   *  `roles` — EVERY job role she holds (M10); `role` stays the first one, for whoever still reads a single role.
   *  `pulledSince` — per bucket, how many orders she pulled since her last pull from it today (M4; counts all her pulls today when she has not pulled from it).
   *  `checkedIn` · `checkedOut` · `minutesSinceCheckIn` — her attendance today: the first check-in's age (M8). `minutesSinceShiftStart` — null outside her shift.
   *  `forcedHoursNow` — a forced hour of the centre's settings is running now (M8, read-only).
   */
  roles?: readonly string[];
  pulledSince?: Readonly<Record<BucketKey, number>>;
  checkedIn?: boolean;
  checkedOut?: boolean;
  minutesSinceCheckIn?: number | null;
  minutesSinceShiftStart?: number | null;
  forcedHoursNow?: boolean;
  /**
   * P3 — her private win-back list, in counts and minutes only: `listOpen` the open rows she holds, `listUntouched` those nobody has called yet, `listAgeMinutes` the age of
   * the oldest hand-out on it (null with no list). Read only when a rule asks.
   */
  listOpen?: number;
  listUntouched?: number;
  listAgeMinutes?: number | null;
}

/** What the team did, in counts only (M5): no order, no name, no phone — ids and numbers. */
export interface PeerFacts {
  roleIds: readonly string[];
  doneToday: Readonly<Record<BucketKey, number>>;
  inHand: number;
  /** Her limited quotas are all spent (the same reading as «لما بنت تخلّص حصتها», for HER own layers); false when she has none. */
  quotaDone: boolean;
}
export interface TeamFacts {
  /** What the whole store's girls pulled today per bucket, and what is in all their hands now. */
  doneToday: Readonly<Record<BucketKey, number>>;
  inHand: number;
  /** The colleagues a rule names (by id or role), each with her own counts. */
  peers: Readonly<Record<string, PeerFacts>>;
}

/** Whom a rule watches: colleagues by id and by role, chosen by the owner when the rule is written — never named in code. */
export interface PeerSelector {
  userIds: readonly string[];
  roleIds: readonly string[];
}

export interface QueueFacts {
  count: Readonly<Record<BucketKey, number>>;
  oldestAgeMinutes: Readonly<Record<BucketKey, number>>;
  /** How many fresh orders each basket holds (M13) — absent = not asked. */
  freshCount?: Readonly<Record<BucketKey, number>>;
  /** The age, in minutes, of the NEWEST order of each basket (M13); null = the basket is empty. Absent = not asked. */
  newestAgeMinutes?: Readonly<Record<BucketKey, number | null>>;
}

export interface TimeFacts {
  hour: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** `YYYY-MM-DD`. */
  date: string;
}

/** What a rule «لما يدخل طلب» may ask about the way the order came in: the door only — codes, never a name, a phone or an address. */
export interface IntakeFacts {
  door: string;
  /** P4 — how the order that came in stands against the orders of the same customer for the same product, as codes only (`duplicates/situation.ts` reads them; never a name, a phone or an address). Absent = no twin. */
  twin?: TwinFacts;
}

/** The codes a twin situation is made of — every value is one of the lists at `TWIN_VALUES`. */
export interface TwinFacts {
  stage: string;
  inHand: string;
  quantity: string;
  variant: string;
  offer: string;
  lines: string;
  identity: string;
  count: number;
}

export interface Facts {
  intake?: IntakeFacts;
  order?: OrderFacts;
  agent?: AgentFacts;
  queue?: QueueFacts;
  time?: TimeFacts;
  team?: TeamFacts;
}

export interface Option {
  value: string;
  labelAr: string;
}

/** Injected by the caller that owns the database; the registry never reads one. */
export interface OptionReaders {
  sources: () => Promise<Option[]>;
  products: () => Promise<Option[]>;
  offers: () => Promise<Option[]>;
  regions: () => Promise<Option[]>;
  roles: () => Promise<Option[]>;
}

// ───────────────────────── wired or planned ─────────────────────────

/**
 * «المحرر بياخد فعل»: nothing in the editor is decoration. An entry is `PLANNED` until a real end-to-end test proves it changes what happens in production (the
 * rule built through the editor's door, the clock advanced, the REAL pull or job run, and switching it off stops it). Only then does it flip to `WIRED`, by one
 * line in `WIRED_PROOFS` naming that test file. The editor lists `wiredOnly(...)` and nothing else. In RE1a nothing is wired.
 */
export type EntryStatus = 'PLANNED' | 'WIRED';
export interface Staged {
  status: EntryStatus;
  /** Path (from the repository root) of the end-to-end test that proves the entry works. Present exactly when `WIRED`. */
  proof?: string;
}

/**
 * `<kind>:<key>` → the e2e test that proves it (RE2a2). Each proof drives the REAL `POST /api/confirmation/pull` over the replay's strict database in memory (see
 * `pull-proof-world.ts`), with the clock injected, and shows that switching the rule — or the engine — off gives today's pull again. Whatever is not here is PLANNED:
 * the issues bucket and its counters (the win-back buckets are wired by RE2b, the returns by RET, the counters of both and the cancel reason, the last outcome, the quota-left facts and
 * the «agent done her quota» event by RE5a), the postpone / notify / switch-plan / move effects by RE5b, and the list effect.
 */
const DIR = 'src/lib/confirmation-center/rules-engine/';
const BUCKETS_PROOF = `${DIR}the-pull-follows-the-buckets-of-the-rules.proof.test.ts`;
const STACK_PROOF = `${DIR}the-pull-follows-the-ordering-stack.proof.test.ts`;
const QUOTAS_PROOF = `${DIR}the-pull-follows-the-quotas.proof.test.ts`;
const FILTERS_PROOF = `${DIR}the-pull-follows-the-filters.proof.test.ts`;
const WINBACK_PROOF = `${DIR}the-pull-hands-a-winback-order-when-the-new-queue-is-empty.proof.test.ts`;
const RETURNS_PROOF = `${DIR}the-pull-hands-a-returned-parcels-resend-order.proof.test.ts`;
const ORDER_FACTS_PROOF = `${DIR}the-pull-reads-the-last-outcome-and-the-cancel-reason.proof.test.ts`;
const QUOTA_LEFT_PROOF = `${DIR}the-pull-reads-her-quota-left-and-the-done-quota-event-fires.proof.test.ts`;
const EFFECTS_PROOF = `${DIR}the-pull-carries-the-switch-plan-postpone-and-notify-effects.proof.test.ts`;
const FRESH_PROOF = `${DIR}the-pull-reads-the-one-fresh-definition.proof.test.ts`;
const MAT2_PROOF = `${DIR}the-pull-reads-the-team-the-agent-time-and-her-roles.proof.test.ts`;
const POOL_COUNTERS_PROOF = `${DIR}the-pull-counts-the-winback-and-returns-baskets.proof.test.ts`;
const TRIGGERS_PROOF = `${DIR}the-triggers-carry-the-intake-and-the-periodic-rules.proof.test.ts`;
const BREAKER_PROOF = `${DIR}the-breaker-feeds-her-from-the-list-or-the-bank.proof.test.ts`;
const DUPLICATES_PROOF = `${DIR}the-triggers-decide-the-duplicates-on-all-seven-doors.proof.test.ts`;
const CYCLE_PROOF = `${DIR}the-cycle-deals-the-lanes-of-the-owner.proof.test.ts`;
const MATERIALS_PROOF = `${DIR}the-pull-reads-the-time-since-call-and-cancel-the-creation-day-and-the-order-state.proof.test.ts`;

const proofs = (kind: string, keys: readonly string[], file: string): [string, string][] => keys.map((key) => [`${kind}:${key}`, file]);
/** The shared buckets (the three every agent is dealt from). */
export const SHARED = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'] as const;
/** The win-back and returns baskets: their counters are wired (RE5a); the issues basket has none. */
const POOL = ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'] as const;

export const WIRED_PROOFS: Readonly<Record<string, string>> = Object.fromEntries([
  ...proofs('bucket', SHARED, BUCKETS_PROOF),
  ...proofs('bucket', ['WINBACK_NEW', 'WINBACK_OLD'], WINBACK_PROOF),
  ...proofs('bucket', ['RETURNS'], RETURNS_PROOF),
  ...proofs('action', ['PULL', 'SWITCH_RULE'], BUCKETS_PROOF),
  ...proofs('event', ['NEW_EMPTY', 'QUEUE_OVER', 'SHIFT_START', 'SHIFT_END'], BUCKETS_PROOF),
  ...proofs('piece', ['SOURCE_RANK', 'OLDEST', 'NEWEST', 'TIME_WINDOW', 'FRESH_UNDER', 'LATE_RETRY_SHARE', 'PROMISED_TIME', 'VALUE_RANGE_FIRST'], STACK_PROOF),
  ...proofs('action', ['QUOTA'], QUOTAS_PROOF),
  ...proofs('action', ['POSTPONE', 'NOTIFY', 'SWITCH_PLAN'], EFFECTS_PROOF),
  ...proofs('action', ['ALERT'], TRIGGERS_PROOF),
  ...proofs('action', ['CYCLE', 'TWINS'], CYCLE_PROOF),
  ...proofs('action', ['FEED', 'LIST_POLICY'], BREAKER_PROOF),
  ...proofs('field', ['agent.list.open', 'agent.list.untouched', 'agent.list.ageMinutes'], BREAKER_PROOF),
  ...proofs('field', ['intake.door'], TRIGGERS_PROOF),
  ...proofs('action', ['DUPLICATE', 'DUPLICATE_WINDOW'], DUPLICATES_PROOF),
  ...proofs('field', ['intake.twin.stage', 'intake.twin.inHand', 'intake.twin.quantity', 'intake.twin.variant', 'intake.twin.offer', 'intake.twin.lines', 'intake.twin.identity', 'intake.twin.count'], DUPLICATES_PROOF),
  ...proofs('operator', ['is', 'isNot', 'in', 'notIn', 'gt', 'gte', 'lt', 'lte', 'between', 'olderThan', 'newerThan'], FILTERS_PROOF),
  ...proofs('field', ['order.bucket', 'order.status', 'order.age', 'order.source', 'order.channelKind', 'order.product', 'order.offer', 'order.region', 'order.value', 'order.attempts', 'order.promisedIn'], FILTERS_PROOF),
  ...proofs('field', ['agent.inShift', 'agent.inHand', 'time.hour', 'time.weekday', 'time.date'], FILTERS_PROOF),
  ...proofs('field', SHARED.flatMap((b) => [`agent.doneToday.${b}`, `queue.count.${b}`, `queue.oldest.${b}`]), FILTERS_PROOF),
  ...proofs('field', ['order.cancelReason', 'order.lastOutcome'], ORDER_FACTS_PROOF),
  ...proofs('field', SHARED.map((b) => `agent.quotaLeft.${b}`), QUOTA_LEFT_PROOF),
  ...proofs('event', ['AGENT_DONE_QUOTA'], QUOTA_LEFT_PROOF),
  ...proofs('field', ['order.isFresh', ...SHARED.flatMap((b) => [`bucket.${b}.freshCount`, `bucket.${b}.newestAgeMinutes`])], FRESH_PROOF),
  ...proofs('field', ['agent.role', 'agent.checkedIn', 'agent.checkedOut', 'agent.minutesSinceCheckIn', 'agent.minutesSinceShiftStart', 'agent.forcedHoursNow', 'team.inHand', 'peer.inHand'], MAT2_PROOF),
  ...proofs('field', SHARED.flatMap((b) => [`agent.pulledSince.${b}`, `team.doneToday.${b}`, `peer.doneToday.${b}`]), MAT2_PROOF),
  ...proofs('event', ['PEER_DONE_QUOTA'], MAT2_PROOF),
  ...proofs('field', POOL.flatMap((b) => [`agent.doneToday.${b}`, `agent.quotaLeft.${b}`, `queue.count.${b}`, `queue.oldest.${b}`]), POOL_COUNTERS_PROOF),
  // MAT-1: the time since the last call and since the loss, the creation DAY (with the relative operand «اليوم − N»), the currency, the postponements and the last call's length.
  ...proofs('field', ['order.sinceLastCall', 'order.sinceCancel', 'order.createdOn', 'order.currency', 'order.postponements', 'order.lastCallSeconds'], MATERIALS_PROOF),
]);

type Raw<T> = Omit<T, keyof Staged>;
const staged = <T extends { key: string }>(kind: string, list: readonly Raw<T>[]): readonly T[] =>
  list.map((entry) => {
    const proof = WIRED_PROOFS[`${kind}:${entry.key}`];
    return (proof ? { ...entry, status: 'WIRED', proof } : { ...entry, status: 'PLANNED' }) as unknown as T;
  });

export interface Registry {
  fields: readonly FieldDef[];
  buckets: readonly BucketDef[];
  operators: readonly OperatorDef[];
  sortPieces: readonly SortPieceDef[];
  actions: readonly ActionDef[];
  events: readonly EventDef[];
}

const wired = <T extends Staged>(list: readonly T[]): readonly T[] => list.filter((e) => e.status === 'WIRED');

/** What the editor may list: the entries that really work. */
export function wiredOnly(registry: Registry): Registry {
  return {
    fields: wired(registry.fields),
    buckets: wired(registry.buckets),
    operators: wired(registry.operators),
    sortPieces: wired(registry.sortPieces),
    actions: wired(registry.actions),
    events: wired(registry.events),
  };
}

// ───────────────────────── buckets ─────────────────────────

export const BUCKET_KEYS = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK_NEW', 'WINBACK_OLD', 'RETURNS', 'ISSUES'] as const;
export type BucketKey = (typeof BUCKET_KEYS)[number];

export const SORT_PIECE_KEYS = ['SOURCE_RANK', 'OLDEST', 'NEWEST', 'TIME_WINDOW', 'FRESH_UNDER', 'LATE_RETRY_SHARE', 'PROMISED_TIME', 'VALUE_RANGE_FIRST'] as const;
export type SortPieceKey = (typeof SORT_PIECE_KEYS)[number];

export interface BucketDef extends Staged {
  key: BucketKey;
  labelAr: string;
  /** The ordering pieces that make sense on this bucket. */
  sortKeys: readonly SortPieceKey[];
}

const ALL_PIECES: readonly SortPieceKey[] = SORT_PIECE_KEYS;
const AGE_PIECES: readonly SortPieceKey[] = ['OLDEST', 'NEWEST', 'TIME_WINDOW', 'SOURCE_RANK', 'VALUE_RANGE_FIRST'];

export const BUCKETS = staged<BucketDef>('bucket', [
  { key: 'NEW', labelAr: 'الجديد', sortKeys: ALL_PIECES },
  { key: 'DEFERRED_DUE', labelAr: 'المؤجّل اللي إجا وقته', sortKeys: ['OLDEST', 'NEWEST', 'PROMISED_TIME', 'SOURCE_RANK', 'VALUE_RANGE_FIRST'] },
  { key: 'NO_ANSWER_DUE', labelAr: 'لا رد اللي إجا وقته', sortKeys: ['OLDEST', 'NEWEST', 'LATE_RETRY_SHARE', 'SOURCE_RANK', 'VALUE_RANGE_FIRST'] },
  { key: 'WINBACK_NEW', labelAr: 'استرجاع جديد', sortKeys: AGE_PIECES },
  { key: 'WINBACK_OLD', labelAr: 'استرجاع قديم', sortKeys: AGE_PIECES },
  { key: 'RETURNS', labelAr: 'المرتجع', sortKeys: AGE_PIECES },
  { key: 'ISSUES', labelAr: 'المشاكل', sortKeys: AGE_PIECES },
]);

// ───────────────────────── operators ─────────────────────────

export const OPERATOR_KEYS = ['is', 'isNot', 'in', 'notIn', 'gt', 'gte', 'lt', 'lte', 'between', 'olderThan', 'newerThan'] as const;
export type Operator = (typeof OPERATOR_KEYS)[number];

export type Operand = Scalar | readonly Scalar[];

/**
 * MAT-1 — THE RELATIVE OPERAND of a date: «اليوم» (`TODAY`) and «اليوم − N يوم» (`TODAY-N`). It is a plain string, so the Condition's value model is unchanged (additive: a
 * document saved before it reads exactly as it did) and no real date can be mistaken for it. It is resolved PURELY from the store's day (`resolveOperand(operand, today)`):
 * no clock, no browser, no server time — whoever reads the facts hands the day in.
 */
export const RELATIVE_DAY_MAX = 3650;
const RELATIVE_DAY = /^TODAY(?:-(\d{1,4}))?$/;
export const isRelativeDay = (v: unknown): v is string => typeof v === 'string' && RELATIVE_DAY.test(v) && Number(RELATIVE_DAY.exec(v)?.[1] ?? 0) <= RELATIVE_DAY_MAX;
/** How many days back a relative operand counts: 0 = today. */
export const relativeDaysBack = (v: string): number => Number(RELATIVE_DAY.exec(v)?.[1] ?? 0);
/** The calendar day `n` days before `day` (`YYYY-MM-DD`), by the calendar alone. */
export function daysBefore(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}
/**
 * A condition's operand with its relative days made real dates. No day to count from (`today` unknown): a relative operand stays what it is — it matches nothing, as a date
 * of nobody would.
 */
export function resolveOperand(operand: Operand, today: string | undefined): Operand {
  const one = (v: Scalar): Scalar => (isRelativeDay(v) && today ? daysBefore(today, relativeDaysBack(v)) : v);
  return Array.isArray(operand) ? (operand as readonly Scalar[]).map(one) : one(operand as Scalar);
}

export const FIELD_TYPES = ['enum', 'text', 'number', 'decimal', 'minutes', 'time', 'weekday', 'date', 'bool', 'id'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** What an operand of an operator looks like: one value, a list, or an ordered pair. */
export type OperandShape = 'one' | 'many' | 'pair';

export interface OperatorDef extends Staged {
  key: Operator;
  labelAr: string;
  shape: OperandShape;
  test: (value: Value, operand: Operand) => boolean;
}

const isNum = (v: unknown): v is number => typeof v === 'number';
const cmp = (value: Value, operand: Operand, ok: (a: number | string, b: number | string) => boolean): boolean =>
  value !== null && !Array.isArray(operand) && typeof value !== 'boolean' && typeof operand !== 'boolean' && typeof value === typeof operand && ok(value, operand as number | string);
const listHas = (value: Value, operand: Operand): boolean => value !== null && Array.isArray(operand) && operand.includes(value);

export const OPERATORS = staged<OperatorDef>('operator', [
  { key: 'is', labelAr: 'هو', shape: 'one', test: (v, o) => v !== null && !Array.isArray(o) && v === o },
  { key: 'isNot', labelAr: 'مش', shape: 'one', test: (v, o) => !Array.isArray(o) && v !== o },
  { key: 'in', labelAr: 'من بين', shape: 'many', test: listHas },
  { key: 'notIn', labelAr: 'مش من بين', shape: 'many', test: (v, o) => Array.isArray(o) && !o.includes(v as Scalar) },
  { key: 'gt', labelAr: 'أكبر من', shape: 'one', test: (v, o) => cmp(v, o, (a, b) => a > b) },
  { key: 'gte', labelAr: 'أكبر أو يساوي', shape: 'one', test: (v, o) => cmp(v, o, (a, b) => a >= b) },
  { key: 'lt', labelAr: 'أقل من', shape: 'one', test: (v, o) => cmp(v, o, (a, b) => a < b) },
  { key: 'lte', labelAr: 'أقل أو يساوي', shape: 'one', test: (v, o) => cmp(v, o, (a, b) => a <= b) },
  {
    key: 'between',
    labelAr: 'بين',
    shape: 'pair',
    test: (v, o) => v !== null && typeof v !== 'boolean' && Array.isArray(o) && o.length === 2 && typeof o[0] === typeof v && typeof o[1] === typeof v && v >= (o[0] as number | string) && v <= (o[1] as number | string),
  },
  { key: 'olderThan', labelAr: 'أقدم من', shape: 'one', test: (v, o) => isNum(v) && isNum(o) && v > o },
  { key: 'newerThan', labelAr: 'أحدث من', shape: 'one', test: (v, o) => isNum(v) && isNum(o) && v < o },
]);

const EQUALITY: readonly Operator[] = ['is', 'isNot', 'in', 'notIn'];
const ORDERED: readonly Operator[] = [...EQUALITY, 'gt', 'gte', 'lt', 'lte', 'between'];

/** The operators that make sense for a field of each type — a field's own list can only be a subset of this. */
export const TYPE_OPERATORS: Readonly<Record<FieldType, readonly Operator[]>> = {
  enum: EQUALITY,
  text: EQUALITY,
  id: EQUALITY,
  bool: ['is', 'isNot'],
  number: ORDERED,
  decimal: ['gt', 'gte', 'lt', 'lte', 'between'],
  weekday: ORDERED,
  time: ORDERED,
  date: ORDERED,
  minutes: [...ORDERED, 'olderThan', 'newerThan'],
};

// ───────────────────────── fields ─────────────────────────

export const NOUNS = ['ORDER', 'AGENT', 'QUEUE', 'TIME'] as const;
export type Noun = (typeof NOUNS)[number];

/** How the conflict checker thinks about the field: the values it can take, and what an empty/missing value means. */
export interface ConflictReasoning {
  domain: 'set' | 'range' | 'open';
  min?: number;
  max?: number;
  /** A missing value matches «any» (a filter that does not bite) or «none» (it cannot satisfy the condition). */
  whenMissing: 'any' | 'none';
}

export interface FieldDef extends Staged {
  key: string;
  noun: Noun;
  labelAr: string;
  type: FieldType;
  operators: readonly Operator[];
  /** A fixed list of values, when the field has one. */
  values?: readonly Option[];
  /** A live list, read through the injected readers. */
  options?: (readers: OptionReaders) => Promise<Option[]>;
  read: (facts: Facts) => Value;
  /**
   * M10: a field that holds SEVERAL values at once (every role she has). A positive operator («هو», «من بين») matches when ANY of them does; a negative one («مش»,
   * «مش من بين») when NONE does. With one value it is exactly `read`; `read` stays the first one.
   */
  readAll?: (facts: Facts) => readonly Value[];
  /** M5: a field about colleagues the RULE names (`Condition.of`): the sum of their counts. Absent `of` is refused at the door. */
  readOf?: (facts: Facts, of: PeerSelector) => Value;
  reason: ConflictReasoning;
  /**
   * MAT-1: the buckets whose orders carry this fact. Omitted = every bucket. A rule that pulls ONLY from other buckets reads it empty — the condition can never hold, and
   * the conflict checker says so in Arabic (`FILTER_EMPTY`) instead of letting it silently select nothing.
   */
  availableIn?: readonly BucketKey[];
}

const opt = (value: string, labelAr: string): Option => ({ value, labelAr });
const ordersOnly = <T>(pick: (o: OrderFacts) => T) => (f: Facts): T | null => (f.order ? pick(f.order) : null);

const CONFIRMATION_STATUSES: readonly Option[] = [
  opt('NEW', 'جديد'),
  opt('IN_PROGRESS', 'عند موظفة'),
  opt('NO_ANSWER', 'لا رد'),
  opt('FOLLOW_UP_REQUIRED', 'بدو متابعة'),
  opt('POSTPONED', 'مؤجّل'),
  opt('CONFIRMED', 'مؤكّد'),
  opt('REJECTED', 'مرفوض'),
  opt('CANCELLED', 'ملغى'),
];

const CANCEL_REASONS: readonly Option[] = [
  opt('PRICE_TOO_HIGH', 'السعر عالي'),
  opt('CUSTOMER_CHANGED_MIND', 'غيّر رأيه'),
  opt('CUSTOMER_DOES_NOT_WANT_PRODUCT', 'ما بده المنتج'),
  opt('DUPLICATE_ORDER', 'طلب مكرّر'),
  opt('WRONG_NUMBER', 'رقم غلط'),
  opt('FAKE_ORDER', 'طلب وهمي'),
  opt('OUT_OF_SERVICE_AREA', 'برّا التغطية'),
  opt('OTHER', 'سبب ثاني'),
];

const LAST_OUTCOMES: readonly Option[] = [
  opt('ANSWERED', 'رد'),
  opt('NO_ANSWER', 'ما رد'),
  opt('BUSY', 'مشغول'),
  opt('WRONG_NUMBER', 'رقم غلط'),
  opt('CALLBACK_REQUESTED', 'طلب نرجعله'),
  // Every code the contact-attempts door can write (`CONTACT_RESULTS`) has its option — a rule can ask for any outcome a call is filed under.
  opt('CONFIRMED', 'أكّد'),
  opt('REJECTED', 'رفض'),
  opt('UNREACHABLE', 'مغلق / خارج التغطية'),
  opt('MESSAGE_SENT', 'انبعتت رسالة'),
  opt('OPENED', 'انفتح الاتصال بس'),
  opt('OTHER', 'ثانية'),
];

/** The value list of `order.bucket`: the WIRED buckets only (A0c — a PLANNED bucket appears in nothing the editor reads); one source of truth, the buckets' own status. */
export const bucketOptions = (buckets: readonly BucketDef[]): readonly Option[] => wired(buckets).map((b) => opt(b.key, b.labelAr));
const BUCKET_OPTIONS: readonly Option[] = bucketOptions(BUCKETS);
/** The baskets that hold orders already called (the new basket is, by its own definition, never called), and those that hold a loss date (the win-back and returns baskets). */
const CALLED_BUCKETS: readonly BucketKey[] = ['DEFERRED_DUE', 'NO_ANSWER_DUE'];
const LOST_BUCKETS: readonly BucketKey[] = ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'];
const LIVE_BUCKETS: readonly BucketKey[] = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'];
const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

const ORDER_FIELDS: readonly Raw<FieldDef>[] = [
  { key: 'order.bucket', noun: 'ORDER', labelAr: 'السلة', type: 'enum', operators: TYPE_OPERATORS.enum, values: BUCKET_OPTIONS, read: ordersOnly((o) => o.bucket), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'order.status', noun: 'ORDER', labelAr: 'حالة التأكيد', type: 'enum', operators: TYPE_OPERATORS.enum, values: CONFIRMATION_STATUSES, read: ordersOnly((o) => o.confirmationStatus), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'order.age', noun: 'ORDER', labelAr: 'عمر الطلب بالدقائق', type: 'minutes', operators: TYPE_OPERATORS.minutes, read: ordersOnly((o) => o.ageMinutes), reason: { domain: 'range', min: 0, max: 525_600, whenMissing: 'none' } },
  { key: 'order.source', noun: 'ORDER', labelAr: 'المصدر', type: 'text', operators: TYPE_OPERATORS.text, options: (r) => r.sources(), read: ordersOnly((o) => o.source), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'order.channelKind', noun: 'ORDER', labelAr: 'نوع القناة', type: 'enum', operators: TYPE_OPERATORS.enum, values: CHANNEL_KINDS.map((k) => opt(k, CHANNEL_KIND_AR[k] ?? k)), read: ordersOnly((o) => o.channelKind), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'order.product', noun: 'ORDER', labelAr: 'المنتج', type: 'id', operators: TYPE_OPERATORS.id, options: (r) => r.products(), read: ordersOnly((o) => o.productId), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'order.offer', noun: 'ORDER', labelAr: 'العرض', type: 'id', operators: TYPE_OPERATORS.id, options: (r) => r.offers(), read: ordersOnly((o) => o.offerId), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'order.cancelReason', noun: 'ORDER', labelAr: 'سبب الإلغاء', type: 'enum', operators: TYPE_OPERATORS.enum, values: CANCEL_REASONS, read: ordersOnly((o) => o.cancelReason), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'order.region', noun: 'ORDER', labelAr: 'المحافظة / المنطقة', type: 'id', operators: TYPE_OPERATORS.id, options: (r) => r.regions(), read: ordersOnly((o) => o.regionId), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'order.value', noun: 'ORDER', labelAr: 'قيمة الطلب (بعملة الطلب نفسه)', type: 'decimal', operators: TYPE_OPERATORS.decimal, read: ordersOnly((o) => o.value), reason: { domain: 'range', min: 0, max: 100_000_000, whenMissing: 'none' } },
  { key: 'order.attempts', noun: 'ORDER', labelAr: 'عدد المحاولات', type: 'number', operators: TYPE_OPERATORS.number, read: ordersOnly((o) => o.attempts), reason: { domain: 'range', min: 0, max: 100, whenMissing: 'none' } },
  { key: 'order.lastOutcome', noun: 'ORDER', labelAr: 'آخر نتيجة', type: 'enum', operators: TYPE_OPERATORS.enum, values: LAST_OUTCOMES, read: ordersOnly((o) => o.lastOutcome), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'order.isFresh', noun: 'ORDER', labelAr: 'طلب طازج', type: 'bool', operators: TYPE_OPERATORS.bool, read: ordersOnly((o) => o.isFresh ?? false), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'order.promisedIn', noun: 'ORDER', labelAr: 'الموعد الموعود (دقائق من هلق)', type: 'minutes', operators: ['gt', 'gte', 'lt', 'lte', 'between'], read: ordersOnly((o) => o.promisedInMinutes), reason: { domain: 'range', min: -525_600, max: 525_600, whenMissing: 'none' } },
  // MAT-1 — materials the owner fills in: no number below is a default, the ranges are only the field's limits.
  { key: 'order.sinceLastCall', noun: 'ORDER', labelAr: 'دقائق من آخر اتصال', type: 'minutes', operators: TYPE_OPERATORS.minutes, read: ordersOnly((o) => o.sinceLastCallMinutes ?? null), reason: { domain: 'range', min: 0, max: 525_600, whenMissing: 'none' }, availableIn: CALLED_BUCKETS },
  { key: 'order.sinceCancel', noun: 'ORDER', labelAr: 'دقائق من الإلغاء', type: 'minutes', operators: TYPE_OPERATORS.minutes, read: ordersOnly((o) => o.sinceCancelMinutes ?? null), reason: { domain: 'range', min: 0, max: 525_600, whenMissing: 'none' }, availableIn: LOST_BUCKETS },
  { key: 'order.createdOn', noun: 'ORDER', labelAr: 'يوم إنشاء الطلب', type: 'date', operators: TYPE_OPERATORS.date, read: ordersOnly((o) => o.createdOn ?? null), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'order.currency', noun: 'ORDER', labelAr: 'عملة الطلب', type: 'text', operators: TYPE_OPERATORS.text, read: ordersOnly((o) => o.currency), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'order.postponements', noun: 'ORDER', labelAr: 'عدد مرات التأجيل', type: 'number', operators: TYPE_OPERATORS.number, read: ordersOnly((o) => o.postponements ?? null), reason: { domain: 'range', min: 0, max: 100, whenMissing: 'none' }, availableIn: LIVE_BUCKETS },
  { key: 'order.lastCallSeconds', noun: 'ORDER', labelAr: 'مدة آخر مكالمة (ثواني)', type: 'number', operators: TYPE_OPERATORS.number, read: ordersOnly((o) => o.lastCallSeconds ?? null), reason: { domain: 'range', min: 0, max: 86_400, whenMissing: 'none' }, availableIn: CALLED_BUCKETS },
];

const forBuckets = (make: (b: BucketDef) => Raw<FieldDef>): Raw<FieldDef>[] => BUCKETS.map(make);

const agentOnly = <T>(pick: (a: AgentFacts) => T) => (f: Facts): T | null => (f.agent ? pick(f.agent) : null);
const queueOnly = <T>(pick: (q: QueueFacts) => T) => (f: Facts): T | null => (f.queue ? pick(f.queue) : null);
const timeOnly = <T>(pick: (t: TimeFacts) => T) => (f: Facts): T | null => (f.time ? pick(f.time) : null);

const AGENT_FIELDS: readonly Raw<FieldDef>[] = [
  { key: 'agent.role', noun: 'AGENT', labelAr: 'دور الموظفة', type: 'id', operators: TYPE_OPERATORS.id, options: (r) => r.roles(), read: agentOnly((a) => a.role), readAll: (f) => (f.agent ? (f.agent.roles ?? [f.agent.role]) : []), reason: { domain: 'open', whenMissing: 'none' } },
  { key: 'agent.inShift', noun: 'AGENT', labelAr: 'ضمن جدول دوامها هلق (مش تسجيل الدخول)', type: 'bool', operators: TYPE_OPERATORS.bool, read: agentOnly((a) => a.inShift), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'agent.inHand', noun: 'AGENT', labelAr: 'طلبات بإيدها', type: 'number', operators: TYPE_OPERATORS.number, read: agentOnly((a) => a.inHand), reason: { domain: 'range', min: 0, max: 10_000, whenMissing: 'none' } },
  ...forBuckets((b) => ({ key: `agent.doneToday.${b.key}`, noun: 'AGENT' as const, labelAr: `سحبت اليوم من «${b.labelAr}»`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: agentOnly((a) => a.doneToday[b.key]), reason: { domain: 'range' as const, min: 0, max: 10_000, whenMissing: 'none' as const } })),
  ...forBuckets((b) => ({ key: `agent.pulledSince.${b.key}`, noun: 'AGENT' as const, labelAr: `طلبات سحبتها منذ آخر سحبة من «${b.labelAr}»`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: agentOnly((a) => a.pulledSince?.[b.key] ?? null), reason: { domain: 'range' as const, min: 0, max: 10_000, whenMissing: 'none' as const } })),
  { key: 'agent.checkedIn', noun: 'AGENT', labelAr: 'سجّلت دخول اليوم', type: 'bool', operators: TYPE_OPERATORS.bool, read: agentOnly((a) => a.checkedIn ?? null), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'agent.checkedOut', noun: 'AGENT', labelAr: 'سجّلت خروج اليوم', type: 'bool', operators: TYPE_OPERATORS.bool, read: agentOnly((a) => a.checkedOut ?? null), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'agent.minutesSinceCheckIn', noun: 'AGENT', labelAr: 'دقائق من أول تسجيل دخول إلها اليوم', type: 'minutes', operators: TYPE_OPERATORS.minutes, read: agentOnly((a) => a.minutesSinceCheckIn ?? null), reason: { domain: 'range', min: 0, max: 1440, whenMissing: 'none' } },
  { key: 'agent.minutesSinceShiftStart', noun: 'AGENT', labelAr: 'دقائق من بداية دوامها', type: 'minutes', operators: TYPE_OPERATORS.minutes, read: agentOnly((a) => a.minutesSinceShiftStart ?? null), reason: { domain: 'range', min: 0, max: 1440, whenMissing: 'none' } },
  { key: 'agent.forcedHoursNow', noun: 'AGENT', labelAr: 'ساعة إجبارية شغّالة هلق', type: 'bool', operators: TYPE_OPERATORS.bool, read: agentOnly((a) => a.forcedHoursNow ?? null), reason: { domain: 'set', whenMissing: 'none' } },
  { key: 'agent.list.open', noun: 'AGENT', labelAr: 'طلبات مفتوحة بقايمة الاسترجاع إلها', type: 'number', operators: TYPE_OPERATORS.number, read: agentOnly((a) => a.listOpen ?? null), reason: { domain: 'range', min: 0, max: 10_000, whenMissing: 'none' } },
  { key: 'agent.list.untouched', noun: 'AGENT', labelAr: 'طلبات ما انلمست بقايمة الاسترجاع إلها', type: 'number', operators: TYPE_OPERATORS.number, read: agentOnly((a) => a.listUntouched ?? null), reason: { domain: 'range', min: 0, max: 10_000, whenMissing: 'none' } },
  { key: 'agent.list.ageMinutes', noun: 'AGENT', labelAr: 'دقائق من أقدم تسليم بقايمة الاسترجاع إلها', type: 'minutes', operators: TYPE_OPERATORS.minutes, read: agentOnly((a) => a.listAgeMinutes ?? null), reason: { domain: 'range', min: 0, max: 525_600, whenMissing: 'none' } },
  ...forBuckets((b) => ({ key: `agent.quotaLeft.${b.key}`, noun: 'AGENT' as const, labelAr: `الباقي من حصتها بـ«${b.labelAr}»`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: agentOnly((a) => a.quotaLeft[b.key]), reason: { domain: 'range' as const, min: 0, max: 10_000, whenMissing: 'any' as const } })),
];

const QUEUE_FIELDS: readonly Raw<FieldDef>[] = [
  ...forBuckets((b) => ({ key: `queue.count.${b.key}`, noun: 'QUEUE' as const, labelAr: `عدد «${b.labelAr}» بالطابور`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: queueOnly((q) => q.count[b.key]), reason: { domain: 'range' as const, min: 0, max: 100_000, whenMissing: 'none' as const } })),
  ...forBuckets((b) => ({ key: `queue.oldest.${b.key}`, noun: 'QUEUE' as const, labelAr: `عمر أقدم طلب بـ«${b.labelAr}» (دقائق)`, type: 'minutes' as const, operators: TYPE_OPERATORS.minutes, read: queueOnly((q) => q.oldestAgeMinutes[b.key]), reason: { domain: 'range' as const, min: 0, max: 525_600, whenMissing: 'none' as const } })),
];

/** M13 — the basket's fresh figures, read from the queue facts (the one fresh definition, `fresh-order.ts`). */
const FRESH_FIELDS: readonly Raw<FieldDef>[] = [
  ...forBuckets((b) => ({ key: `bucket.${b.key}.freshCount`, noun: 'QUEUE' as const, labelAr: `عدد الطازج بـ«${b.labelAr}»`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: queueOnly((q) => q.freshCount?.[b.key] ?? null), reason: { domain: 'range' as const, min: 0, max: 100_000, whenMissing: 'none' as const } })),
  ...forBuckets((b) => ({ key: `bucket.${b.key}.newestAgeMinutes`, noun: 'QUEUE' as const, labelAr: `عمر أحدث طلب بـ«${b.labelAr}» (دقائق)`, type: 'minutes' as const, operators: TYPE_OPERATORS.minutes, read: queueOnly((q) => q.newestAgeMinutes?.[b.key] ?? null), reason: { domain: 'range' as const, min: 0, max: 525_600, whenMissing: 'none' as const } })),
];

const teamOnly = <T>(pick: (t: TeamFacts) => T) => (f: Facts): T | null => (f.team ? pick(f.team) : null);

/** The colleagues a selector names among the team's peers: by id, or holding any of the named roles. Pure. */
export const peersOf = (team: TeamFacts, of: PeerSelector): PeerFacts[] =>
  Object.entries(team.peers).filter(([id, p]) => of.userIds.includes(id) || p.roleIds.some((r) => of.roleIds.includes(r))).map(([, p]) => p);
const peerSum = (f: Facts, of: PeerSelector, pick: (p: PeerFacts) => number): number | null => (f.team ? peersOf(f.team, of).reduce((n, p) => n + pick(p), 0) : null);

const TEAM_FIELDS: readonly Raw<FieldDef>[] = [
  ...forBuckets((b) => ({ key: `team.doneToday.${b.key}`, noun: 'AGENT' as const, labelAr: `سحب الفريق اليوم من «${b.labelAr}»`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: teamOnly((t) => t.doneToday[b.key]), reason: { domain: 'range' as const, min: 0, max: 100_000, whenMissing: 'none' as const } })),
  { key: 'team.inHand', noun: 'AGENT', labelAr: 'الطلبات اللي بإيد الفريق هلق', type: 'number', operators: TYPE_OPERATORS.number, read: teamOnly((t) => t.inHand), reason: { domain: 'range', min: 0, max: 100_000, whenMissing: 'none' } },
  ...forBuckets((b) => ({ key: `peer.doneToday.${b.key}`, noun: 'AGENT' as const, labelAr: `سحب الزميلات المحدّدات اليوم من «${b.labelAr}»`, type: 'number' as const, operators: TYPE_OPERATORS.number, read: () => null, readOf: (f: Facts, of: PeerSelector) => peerSum(f, of, (p) => p.doneToday[b.key]), reason: { domain: 'range' as const, min: 0, max: 100_000, whenMissing: 'none' as const } })),
  { key: 'peer.inHand', noun: 'AGENT', labelAr: 'الطلبات اللي بإيد الزميلات المحدّدات هلق', type: 'number', operators: TYPE_OPERATORS.number, read: () => null, readOf: (f, of) => peerSum(f, of, (p) => p.inHand), reason: { domain: 'range', min: 0, max: 100_000, whenMissing: 'none' } },
];

const TIME_FIELDS: readonly Raw<FieldDef>[] = [
  { key: 'time.hour', noun: 'TIME', labelAr: 'الساعة', type: 'number', operators: TYPE_OPERATORS.number, read: timeOnly((t) => t.hour), reason: { domain: 'range', min: 0, max: 23, whenMissing: 'none' } },
  { key: 'time.weekday', noun: 'TIME', labelAr: 'يوم الأسبوع', type: 'weekday', operators: TYPE_OPERATORS.weekday, values: WEEKDAYS_AR.map((d, i) => opt(String(i), d)), read: timeOnly((t) => t.weekday), reason: { domain: 'range', min: 0, max: 6, whenMissing: 'none' } },
  { key: 'time.date', noun: 'TIME', labelAr: 'التاريخ', type: 'date', operators: TYPE_OPERATORS.date, read: timeOnly((t) => t.date), reason: { domain: 'open', whenMissing: 'none' } },
];

/** The doors an order enters by (the code's own integration points; the owner's rules pick among them, never name a new one). */
export const INTAKE_DOORS = ['PUBLIC_ORDER', 'MANUAL_FORM', 'AI_INTAKE', 'API_V1', 'TELEGRAM', 'ABANDONED_CART', 'FILE_IMPORT'] as const;
export const INTAKE_DOOR_AR: Readonly<Record<(typeof INTAKE_DOORS)[number], string>> = {
  PUBLIC_ORDER: 'صفحة الهبوط / المتجر',
  MANUAL_FORM: 'الإدخال اليدوي',
  AI_INTAKE: 'إدخال الذكاء',
  API_V1: 'ربط الأنظمة',
  TELEGRAM: 'تيليجرام',
  ABANDONED_CART: 'السلة المتروكة',
  FILE_IMPORT: 'استيراد ملف',
};

/**
 * P4 — «المكرر». The facts a rule «لما يدخل طلب» may ask about the twins of the order that came in (same customer by phone, same product, inside the window), and the verdicts it may
 * give. All of it is a vocabulary: WHICH situation gets WHICH verdict is the owner's rule (the default rule set arrives in P5), never the code's. Codes only — no name, phone or address.
 */
export const TWIN_VALUES = {
  /** How far the furthest twin went: still open (new · no answer · postponed · in a hand), confirmed and not shipped, or shipped and not delivered. */
  stage: [['OPEN', 'لسا مفتوح'], ['CONFIRMED', 'مؤكد ولسا ما انشحن'], ['SHIPPED', 'انشحن ولسا ما وصل']],
  /** An open twin is in a girl's hand now. */
  inHand: [['YES', 'عند موظفة'], ['NO', 'مو عند حدا']],
  /** The new order's units against the biggest twin's. */
  quantity: [['NEW_LARGER', 'الجديد كميته أكبر'], ['NEW_NOT_LARGER', 'الجديد كميته أقل أو مساوية']],
  /** The variant the lines name (size, colour…). */
  variant: [['SAME', 'نفس الخيار'], ['DIFFERENT', 'خيار مختلف']],
  /** The offer and what it sells for, against the oldest twin of the same units. */
  offer: [['SAME', 'نفس السعر والعرض'], ['DIFFERENT', 'سعر أو عرض مختلف']],
  /** The new order's products against the twin's: the same set, one fully inside the other, or only some in common (units are the quantity fact's). */
  lines: [['SAME', 'نفس المنتجات'], ['NEW_INSIDE', 'الجديد داخل القديم'], ['NEW_CONTAINS', 'الجديد بيحتوي القديم'], ['PARTIAL', 'تقاطع جزئي']],
  /** The customer's name and address against the twin's: clearly different, or not. */
  identity: [['SAME', 'نفس الاسم والعنوان'], ['DIFFERENT', 'اسم أو عنوان مختلف بوضوح']],
} as const satisfies Record<string, readonly (readonly [string, string])[]>;
export const TWIN_FIELD_KEYS = ['stage', 'inHand', 'quantity', 'variant', 'offer', 'lines', 'identity', 'count'] as const;
export const TWIN_FIELD_AR: Readonly<Record<(typeof TWIN_FIELD_KEYS)[number], string>> = {
  stage: 'وين وصل الطلب السابق', inHand: 'الطلب السابق عند موظفة', quantity: 'الكمية مقابل السابق', variant: 'الخيار (المقاس/اللون)',
  offer: 'العرض مقابل السابق', lines: 'المنتجات مقابل السابق', identity: 'الاسم والعنوان', count: 'عدد الطلبات السابقة المشابهة',
};
const INTAKE_FIELDS: readonly Raw<FieldDef>[] = [
  {
    key: 'intake.door', noun: 'ORDER', labelAr: 'الباب اللي دخل منه الطلب', type: 'enum', operators: TYPE_OPERATORS.enum,
    values: INTAKE_DOORS.map((d) => opt(d, INTAKE_DOOR_AR[d])), read: (f: Facts) => f.intake?.door ?? null, reason: { domain: 'set', whenMissing: 'none' },
  },
  ...TWIN_FIELD_KEYS.map((k): Raw<FieldDef> => {
    const labelAr = TWIN_FIELD_AR[k];
    if (k === 'count') {
      return { key: `intake.twin.${k}`, noun: 'ORDER', labelAr, type: 'number', operators: TYPE_OPERATORS.number, read: (f: Facts) => f.intake?.twin?.count ?? null, reason: { domain: 'range', min: 1, max: 1000, whenMissing: 'none' } };
    }
    const values = TWIN_VALUES[k].map(([value, ar]) => opt(value, ar));
    return { key: `intake.twin.${k}`, noun: 'ORDER', labelAr, type: 'enum', operators: TYPE_OPERATORS.enum, values, read: (f: Facts) => f.intake?.twin?.[k] ?? null, reason: { domain: 'set', whenMissing: 'none' } };
  }),
];

export const FIELDS = staged<FieldDef>('field', [...INTAKE_FIELDS, ...ORDER_FIELDS, ...AGENT_FIELDS, ...QUEUE_FIELDS, ...FRESH_FIELDS, ...TIME_FIELDS, ...TEAM_FIELDS]);

/** A field that is about colleagues the rule names: its condition must carry `of`. */
export const isPeerField = (field: FieldDef): boolean => field.readOf !== undefined;

export function fieldByKey(key: string): FieldDef | undefined {
  return FIELDS.find((f) => f.key === key);
}

/** The values a field can be compared with: its fixed list, else the live one through the readers, else none. */
export async function fieldOptions(field: FieldDef, readers: OptionReaders): Promise<readonly Option[]> {
  if (field.values) return field.values;
  return field.options ? field.options(readers) : [];
}

// ───────────────────────── ordering pieces ─────────────────────────

export type ParamKind = 'ranges' | 'quota' | 'int' | 'text' | 'bool' | 'time' | 'bucket' | 'buckets' | 'id' | 'enum' | 'textList' | 'stack' | 'slots';

export interface ParamDef {
  key: string;
  labelAr: string;
  kind: ParamKind;
  required: boolean;
  min?: number;
  max?: number;
  /** For `enum`: the allowed values. For a `bucket` / `textList`: the ones the editor offers (the engine's own check stays the judge). */
  values?: readonly string[];
  /** The owner's words for `values`, where the raw key is not a word («POOL» → «البنك»); a value without one is shown as it is. */
  valueLabelsAr?: Readonly<Record<string, string>>;
  /** For a `textList`: the key of the sibling list whose items this one must not repeat («مصدر مرتّب ومستثنى بنفس الوقت») — the conflict checker reads it. */
  exclusiveWith?: string;
}

export interface SortPieceDef extends Staged {
  key: SortPieceKey;
  labelAr: string;
  params: readonly ParamDef[];
  /** `false`: a piece that is added OFF until somebody switches it on. Omitted = no preference. */
  defaultOn?: false;
}

export const SORT_PIECES = staged<SortPieceDef>('piece', [
  {
    key: 'SOURCE_RANK',
    labelAr: 'ترتيب المصادر',
    params: [
      { key: 'ranking', labelAr: 'المصادر بالترتيب', kind: 'textList', required: true, max: 50, exclusiveWith: 'excluded' },
      { key: 'excluded', labelAr: 'مصادر برّا الترتيب', kind: 'textList', required: false, max: 50 },
    ],
  },
  { key: 'OLDEST', labelAr: 'الأقدم أول', params: [] },
  { key: 'NEWEST', labelAr: 'الأحدث أول', params: [] },
  {
    key: 'TIME_WINDOW',
    labelAr: 'طلبات وقت معيّن (متل طلبات الليل)',
    params: [
      { key: 'from', labelAr: 'من', kind: 'time', required: true },
      { key: 'to', labelAr: 'لحد', kind: 'time', required: true },
    ],
  },
  // The fresh age is the owner's ONE setting (`fresh-order.ts`): the piece has no number of its own (a rule saved with the old `minutes` still reads — the door drops it).
  { key: 'FRESH_UNDER', labelAr: 'الطازج أول', params: [] },
  { key: 'LATE_RETRY_SHARE', labelAr: 'حصة الإعادات المتأخرة', params: [{ key: 'percent', labelAr: 'نسبة %', kind: 'int', required: true, min: 0, max: 100 }] },
  { key: 'PROMISED_TIME', labelAr: 'الموعد الموعود', params: [] },
  {
    key: 'VALUE_RANGE_FIRST',
    labelAr: 'نطاق القيمة أول',
    defaultOn: false,
    params: [{ key: 'ranges', labelAr: 'النطاقات بالترتيب (بعملة الطلب)', kind: 'ranges', required: true, max: 20 }],
  },
]);

export function sortPieceByKey(key: string): SortPieceDef | undefined {
  return SORT_PIECES.find((p) => p.key === key);
}

// ───────────────────────── blend modes and actions ─────────────────────────

export const BLEND_MODES = ['REPLACE', 'ADD', 'RESTRICT', 'ORDER'] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

export const BLEND_MODE_AR: Readonly<Record<BlendMode, string>> = { REPLACE: 'يستبدل', ADD: 'يضيف', RESTRICT: 'يقيّد', ORDER: 'يرتّب' };

export const ACTION_KEYS = ['PULL', 'QUOTA', 'CYCLE', 'TWINS', 'FEED', 'LIST_POLICY', 'DUPLICATE', 'DUPLICATE_WINDOW', 'POSTPONE', 'ALERT', 'NOTIFY', 'SWITCH_RULE', 'SWITCH_PLAN'] as const;
export type ActionKey = (typeof ACTION_KEYS)[number];

// ───────────────────────── triggers and sections (P1) ─────────────────────────

/**
 * WHEN — what starts a rule. Every rule is WHEN (trigger) → IF (conditions) → DO (actions).
 *  PULL      «لما تضغط اسحب»  — the rule shapes what the agent is dealt (everything the editor did before the triggers).
 *  INTAKE    «لما يدخل طلب»   — the rule reads the order that has just come in, whatever door it came by.
 *  PERIODIC  «كل فترة»        — the rule is read every N minutes by a job (the pattern of `surface-postponed`).
 * A rule with no `trigger` is a PULL rule: a document saved before the triggers reads exactly as it did.
 */
export const TRIGGER_KEYS = ['PULL', 'INTAKE', 'PERIODIC'] as const;
export type TriggerKey = (typeof TRIGGER_KEYS)[number];
export const TRIGGER_AR: Readonly<Record<TriggerKey, string>> = { PULL: 'لما تضغط اسحب', INTAKE: 'لما يدخل طلب', PERIODIC: 'كل فترة' };
export const PERIODIC_MINUTES = { min: 5, max: 10_080 } as const;
export const triggerOf = (r: { trigger?: TriggerKey }): TriggerKey => r.trigger ?? 'PULL';

/**
 * The sections of the editor. A section is only a heading the rules are grouped under: it carries no behaviour of its own, and a new section later adds only its own
 * fields and actions. A rule with no `section` belongs to the first.
 */
export const SECTION_KEYS = ['CONFIRMATION', 'WINBACK', 'DUPLICATES'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export const SECTION_AR: Readonly<Record<SectionKey, string>> = { CONFIRMATION: 'التأكيد', WINBACK: 'الاسترجاع والمرتجعات', DUPLICATES: 'المكرر' };
export const sectionOf = (r: { section?: SectionKey }): SectionKey => r.section ?? 'CONFIRMATION';

/** The triggers an action may be used under. */
export const actionTriggers = (def: Pick<ActionDef, 'triggers'>): readonly TriggerKey[] => def.triggers ?? ['PULL'];
/** The triggers a field may be asked under: the order's own facts and the time at intake and periodically; the agent, the queue and the team only when she pulls. */
export function fieldTriggers(def: Pick<FieldDef, 'key' | 'noun'>): readonly TriggerKey[] {
  if (def.key.startsWith('intake.')) return ['INTAKE'];
  return def.noun === 'ORDER' || def.noun === 'TIME' ? TRIGGER_KEYS : ['PULL'];
}

export const QUOTA_PERIODS = ['RUN', 'HOUR', 'DAY', 'AGENT', 'IN_HAND'] as const;
/**
 * M7 — a free period: «every N minutes» (`EVERY_<N>`, N a field the owner fills in the rule's QUOTA action as `everyMinutes`). The quota of a bucket then counts the pulls
 * of the last N minutes. The fixed five stay exactly as they were.
 */
export const EVERY_PERIOD = 'EVERY';
export const EVERY_MINUTES = { min: 1, max: 10_080 } as const;
export type QuotaPeriod = (typeof QUOTA_PERIODS)[number] | `EVERY_${number}`;
export const everyKey = (minutes: number): QuotaPeriod => `EVERY_${minutes}`;
/** N of an `EVERY_<N>` period; null for the fixed ones. */
export const everyMinutesOf = (period: string): number | null => {
  const n = period.startsWith('EVERY_') ? Number(period.slice(6)) : NaN;
  return Number.isInteger(n) && n >= EVERY_MINUTES.min ? n : null;
};

/** How the conflict checker reasons about an action: it SHAPES the pull (buckets, caps, order), it SWITCHES a rule or a plan, or it is an EFFECT somebody else carries out. */
export type ActionReason = 'SHAPES' | 'SWITCHES_RULE' | 'SWITCHES_PLAN' | 'EFFECT';

export interface ActionDef extends Staged {
  key: ActionKey;
  labelAr: string;
  reason: ActionReason;
  /** The triggers a rule holding this action may use. Omitted = «لما تضغط اسحب» only (every action that existed before the triggers). */
  triggers?: readonly TriggerKey[];
  /** The blend modes a rule holding this action may use. */
  blend: readonly BlendMode[];
  params: readonly ParamDef[];
  /** The action is a store-wide setting, not a word to a person: a rule that holds only such actions needs nobody assigned. */
  noAudience?: true;
}

const SHAPING: readonly BlendMode[] = ['REPLACE', 'ADD', 'RESTRICT', 'ORDER'];

/** The most lanes one cycle names, and the most orders a lane gives in its turn. */
/**
 * P3 — the feeds of a win-back basket. «قايمتها» is the list handed to HER, «اللي رجع» the win-backs somebody worked that came back, «البنك» the pool nobody holds. The pull has always
 * dealt them in this order; a rule (FEED) says which ones feed a girl now, and in which order — that is the breaker between her list and the bank.
 */
export const FEED_LANES = ['LIST', 'RETURNED', 'POOL'] as const;
export type FeedLane = (typeof FEED_LANES)[number];
/** The baskets a feed is for: the win-back and returns baskets (the shared baskets have no lists). */
export const FEED_BUCKETS = ['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'] as const;
/** The list policy's numbers: days until what nobody touched leaves a list, and full shifts of a list nobody touched until it moves to an active girl. */
export const LIST_POLICY_LIMITS = { expireDays: { min: 1, max: 90 }, idleShifts: { min: 1, max: 14 } } as const;

/** What the owner says to do with the order and its twins. The code only knows how to MAKE each plan (`duplicates/plan.ts`), never when. */
export const DUPLICATE_VERDICTS = ['KEEP_BEST_CANCEL_REST', 'KEEP_OLDEST', 'KEEP_ONE_CLEAR_VARIANT', 'CANCEL_NEW', 'CANCEL_CONTAINED', 'ASK_RAISE_QTY', 'KEEP_NEW'] as const;
export type DuplicateVerdict = (typeof DUPLICATE_VERDICTS)[number];
export const DUPLICATE_VERDICT_AR: Readonly<Record<DuplicateVerdict, string>> = {
  KEEP_BEST_CANCEL_REST: 'أبقي الأكبر كمية (والتعادل للأقدم) وألغي الباقي',
  KEEP_OLDEST: 'أبقي الأقدم وألغي الباقي',
  KEEP_ONE_CLEAR_VARIANT: 'أبقي واحد وامسح خياره (الموظفة بتسأل الزبون)',
  CANCEL_NEW: 'ألغي الجديد',
  CANCEL_CONTAINED: 'ألغي الطلب اللي بداخل التاني',
  ASK_RAISE_QTY: 'اسأل الموظفة اللي أكدت: بدك تزيد الكمية؟',
  KEEP_NEW: 'أبقي الجديد (بدون إلغاء)',
};
/** The window the twins are looked for in: absent = the same store-day; the owner may say «آخر N ساعة». */
export const DUPLICATE_WINDOW_HOURS = { min: 1, max: 168 } as const;

export const CYCLE_SLOTS_MAX = 8;
export const CYCLE_TAKE_MAX = 100;

export const ACTIONS = staged<ActionDef>('action', [
  {
    key: 'ALERT', reason: 'EFFECT', triggers: ['INTAKE', 'PERIODIC'],
    labelAr: 'نبّه',
    blend: ['ADD'],
    params: [
      { key: 'textAr', labelAr: 'نص التنبيه', kind: 'text', required: true, max: 200 },
      // P5a: «لمشرفي التأكيد بالمتجر» — who holds `confirmation.supervise` for the store AT THE MOMENT it is carried (never a list saved in the rule, which would go stale).
      { key: 'toSupervisors', labelAr: 'لمشرفي التأكيد بالمتجر', kind: 'bool', required: false },
    ],
  },
  {
    key: 'PULL', reason: 'SHAPES',
    labelAr: 'تسحب من',
    blend: SHAPING,
    params: [
      { key: 'buckets', labelAr: 'السلال', kind: 'buckets', required: true, max: BUCKET_KEYS.length },
      { key: 'stack', labelAr: 'الترتيب', kind: 'stack', required: false },
    ],
  },
  {
    key: 'QUOTA', reason: 'SHAPES',
    labelAr: 'حصة',
    blend: ['REPLACE', 'ADD', 'RESTRICT'],
    params: [
      { key: 'bucket', labelAr: 'السلة (فاضي = كلها)', kind: 'bucket', required: false },
      { key: 'per', labelAr: 'لكل', kind: 'enum', required: true, values: [...QUOTA_PERIODS, EVERY_PERIOD] },
      { key: 'limit', labelAr: 'العدد (أو بلا حد)', kind: 'quota', required: true, min: 0, max: 10_000 },
      { key: 'everyMinutes', labelAr: 'كل كم دقيقة (لما «لكل» = كل N دقيقة)', kind: 'int', required: false, min: EVERY_MINUTES.min, max: EVERY_MINUTES.max },
    ],
  },
  {
    key: 'CYCLE', reason: 'EFFECT',
    labelAr: 'دورة بين المسارات',
    blend: ['REPLACE'],
    params: [{ key: 'slots', labelAr: 'المسارات (كل مسار: اسمه، سلته، كم طلب بدوره، وشرطه)', kind: 'slots', required: true, max: CYCLE_SLOTS_MAX }],
  },
  {
    key: 'FEED', reason: 'EFFECT',
    labelAr: 'من وين بتتغذّى سلة الاسترجاع',
    blend: ['REPLACE'],
    params: [
      { key: 'bucket', labelAr: 'السلة', kind: 'bucket', required: true, values: FEED_BUCKETS },
      { key: 'lanes', labelAr: 'المصادر بالترتيب (قايمتها · اللي رجع · البنك)', kind: 'textList', required: true, max: FEED_LANES.length, values: FEED_LANES, valueLabelsAr: { LIST: 'قايمتها', RETURNED: 'اللي رجع', POOL: 'البنك' } },
    ],
  },
  {
    key: 'LIST_POLICY', reason: 'EFFECT', triggers: ['PERIODIC'], noAudience: true,
    labelAr: 'سياسة قوايم الاسترجاع',
    blend: ['ADD'],
    params: [
      { key: 'expireDays', labelAr: 'بعد كم يوم اللي ما انلمس بيرجع للبنك', kind: 'int', required: true, min: LIST_POLICY_LIMITS.expireDays.min, max: LIST_POLICY_LIMITS.expireDays.max },
      { key: 'idleShifts', labelAr: 'بعد كم شفت كامل قايمة ما انلمست بتنتقل لموظفة شغّالة', kind: 'int', required: true, min: LIST_POLICY_LIMITS.idleShifts.min, max: LIST_POLICY_LIMITS.idleShifts.max },
    ],
  },
  {
    key: 'DUPLICATE', reason: 'EFFECT', triggers: ['INTAKE'], noAudience: true,
    labelAr: 'قرار المكرر',
    blend: ['ADD'],
    params: [{ key: 'verdict', labelAr: 'القرار', kind: 'enum', required: true, values: DUPLICATE_VERDICTS }],
  },
  {
    key: 'DUPLICATE_WINDOW', reason: 'EFFECT', triggers: ['INTAKE'], noAudience: true,
    labelAr: 'مدة البحث عن المكرر',
    blend: ['ADD'],
    params: [{ key: 'hours', labelAr: 'آخر كم ساعة (فاضي = نفس يوم المتجر)', kind: 'int', required: false, min: DUPLICATE_WINDOW_HOURS.min, max: DUPLICATE_WINDOW_HOURS.max }],
  },
  {
    key: 'TWINS', reason: 'EFFECT',
    labelAr: 'توأم الطلب يلحق السحب',
    blend: ['REPLACE'],
    params: [{ key: 'on', labelAr: 'تشغيل', kind: 'bool', required: true }],
  },
  {
    key: 'POSTPONE', reason: 'EFFECT',
    labelAr: 'تأجيل السحب',
    blend: ['REPLACE'],
    params: [
      { key: 'bucket', labelAr: 'السلة', kind: 'bucket', required: true },
      { key: 'minutes', labelAr: 'كم دقيقة', kind: 'int', required: true, min: 1, max: 10_080 },
    ],
  },
  { key: 'NOTIFY', reason: 'EFFECT', labelAr: 'تنبيه', blend: ['ADD'], params: [{ key: 'textAr', labelAr: 'نص التنبيه', kind: 'text', required: true, max: 200 }] },
  {
    key: 'SWITCH_RULE', reason: 'SWITCHES_RULE',
    labelAr: 'شغّل/طفّي قاعدة',
    blend: ['REPLACE'],
    params: [
      { key: 'ruleId', labelAr: 'القاعدة', kind: 'id', required: true },
      { key: 'on', labelAr: 'تشغيل', kind: 'bool', required: true },
    ],
  },
  { key: 'SWITCH_PLAN', reason: 'SWITCHES_PLAN', labelAr: 'بدّل الخطة', blend: ['REPLACE'], params: [{ key: 'planId', labelAr: 'الخطة', kind: 'id', required: true }] },
]);

export function actionByKey(key: string): ActionDef | undefined {
  return ACTIONS.find((a) => a.key === key);
}

// ───────────────────────── events ─────────────────────────

export interface EventDef extends Staged {
  key: string;
  labelAr: string;
  /** An event with a number («لما الطابور يزيد عن N»). */
  threshold?: { labelAr: string; min: number; max: number };
  /** M5: the event is about colleagues the RULE names (`When.watch`): the girls, or the roles, the owner chooses when he writes it. */
  watch?: true;
}

export const EVENTS = staged<EventDef>('event', [
  { key: 'NEW_EMPTY', labelAr: 'لما يفضى الجديد' },
  { key: 'AGENT_DONE_QUOTA', labelAr: 'لما بنت تخلّص حصتها' },
  { key: 'QUEUE_OVER', labelAr: 'لما الطابور يزيد عن', threshold: { labelAr: 'عدد الطلبات', min: 1, max: 100_000 } },
  { key: 'SHIFT_START', labelAr: 'أول الدوام' },
  { key: 'SHIFT_END', labelAr: 'آخر الدوام' },
  { key: 'PEER_DONE_QUOTA', labelAr: 'لما وحدة من الزميلات المحدّدات تخلّص حصتها', watch: true },
]);

export function eventByKey(key: string): EventDef | undefined {
  return EVENTS.find((e) => e.key === key);
}

export const bucketByKey = (key: string): BucketDef | undefined => BUCKETS.find((b) => b.key === key);
export const operatorByKey = (key: string): OperatorDef | undefined => OPERATORS.find((o) => o.key === key);
