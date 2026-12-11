import { z } from 'zod';
import {
  BLEND_MODES,
  CYCLE_SLOTS_MAX,
  CYCLE_TAKE_MAX,
  EVERY_PERIOD,
  FEED_BUCKETS,
  FEED_LANES,
  PERIODIC_MINUTES,
  SECTION_KEYS,
  SORT_PIECES,
  TRIGGER_AR,
  TRIGGER_KEYS,
  actionByKey,
  actionTriggers,
  bucketByKey,
  eventByKey,
  fieldByKey,
  fieldTriggers,
  isPeerField,
  isRelativeDay,
  operatorByKey,
  relativeDaysBack,
  sortPieceByKey,
  type ActionDef,
  type BlendMode,
  type BucketKey,
  type FieldDef,
  type Operand,
  type SectionKey,
  type TriggerKey,
  type ParamDef,
  type Scalar,
  type SortPieceKey,
} from './registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RULES ENGINE'S DOCUMENT — the shape only (RE1a; INERT: nothing reads or writes it yet).
 *
 *   Rule       WHEN (schedule or event) + IF (a nested AND/OR over registry fields) + THEN (registry actions) + limits + end. It holds NO person.
 *   Assignment who takes a rule: user ids or role ids, separately — one rule, many girls; a girl who leaves takes nothing.
 *   Plan       rules stacked, each with its blend mode (`rule.blend`) and its on/lock.
 *
 * Every field, operator, action, piece, bucket and event is checked AGAINST the registry — there is no second list here. No customer field can be referenced,
 * because the registry has none. A refusal is ONE Arabic sentence and the field (the `Refused` pattern of settings-model.ts). Unknown keys are refused.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const ENGINE_LIMITS = { peersMax: 50, peerRolesMax: 20, nameMax: 80, idPattern: /^[A-Za-z0-9_-]{1,64}$/, depthMax: 4, itemsMax: 20, rulesMax: 200, plansMax: 50, assignmentsMax: 500, actionsMax: 10, valuesMax: 50, idsMax: 200, experimentsMax: 50 } as const;

export type Quota = number | 'UNLIMITED';

export interface Condition {
  field: string;
  operator: string;
  value: Operand;
  /** MAT-2 (M5): whom a colleague field is about — girls and/or roles the owner chose; present exactly on the `peer.*` fields. */
  of?: PeerOf;
}
export interface PeerOf {
  userIds: string[];
  roleIds: string[];
}
export interface Selection {
  op: 'AND' | 'OR';
  items: (Condition | Selection)[];
}

export interface Window {
  from: string;
  to: string;
}
export type Schedule =
  | { kind: 'ONCE'; date: string; at?: string }
  | { kind: 'RECURRING'; weekdays: number[]; window?: Window }
  | { kind: 'RANGE'; from: string; to: string; weekdays?: number[]; window?: Window }
  | { kind: 'RELATIVE'; unit: 'DAY' | 'WEEK'; offset: number; at?: string; window?: Window };
export type When = { kind: 'SCHEDULE'; schedule: Schedule } | { kind: 'EVENT'; event: string; threshold?: number; watch?: PeerOf };

export interface StackPiece {
  piece: SortPieceKey;
  on: boolean;
  params: Record<string, unknown>;
}
/** `none` is the explicit «بلا»: ordered by nothing, and it carries no pieces. */
export interface OrderingStack {
  none: boolean;
  pieces: StackPiece[];
}

export type Action = { action: string } & Record<string, unknown>;

export interface Limits {
  count?: number;
  perRun?: Quota;
  perHour?: Quota;
  perDay?: Quota;
  perAgent?: Quota;
  handAtOnce?: Quota;
  perBucket?: Partial<Record<BucketKey, Quota>>;
}
export interface End {
  at?: string;
  durationMinutes?: number;
  count?: number;
  until?: Selection;
}

/** Why a one-off («عابرة») ended: its date · its duration · its count · its condition · somebody pressed «خلّصها هلق». */
export const END_REASONS = ['AT', 'DURATION', 'COUNT', 'UNTIL', 'MANUAL'] as const;
export type EndReason = (typeof END_REASONS)[number];
export const END_REASON_AR: Record<EndReason, string> = {
  AT: 'وصل تاريخ النهاية',
  DURATION: 'خلصت المدة',
  COUNT: 'وصل العدد المحدد',
  UNTIL: 'تحقق شرط النهاية',
  MANUAL: 'انخلّصت يدوي',
};

export interface Rule {
  id: string;
  nameAr: string;
  enabled: boolean;
  locked: boolean;
  blend: BlendMode;
  when: When;
  filters: Selection | null;
  then: Action[];
  limits: Limits;
  end: End | null;
  oneOff: boolean;
  /**
   * P1, both OPTIONAL and additive (a rule saved before them is a PULL rule of the first section, and reads exactly as it did):
   *  `trigger` — what starts the rule: «لما تضغط اسحب» (default) · «لما يدخل طلب» · «كل فترة». `everyMinutes` goes with «كل فترة» and only with it.
   *  `section` — the heading the editor groups the rule under; it carries no behaviour.
   */
  trigger?: TriggerKey;
  everyMinutes?: number;
  section?: SectionKey;
  /**
   * P1b — a PROTECTION: a rule the owner declared in the editor and keeps behind a lock. It cannot be edited, switched off, re-assigned, removed or overwritten by a restore unless
   * the change carries the owner's confirmation (`confirmProtected`, after the dialog says what is being unlocked). It is never a one-off, sits in no plan, and no other rule
   * switches it. Optional and additive: a rule saved before it is not protected.
   */
  protected?: boolean;
  /**
   * RE2f, all three OPTIONAL and additive (a document saved before them reads exactly as it did — a one-off with none of them is RUNNING):
   *  `startedAt` — the instant the one-off came into force (the door stamps it on save); a duration counts from it.
   *  `endedAt` + `endReason` — a one-off that ENDED, persisted by the ends job or by «خلّصها هلق». The resolver treats it as ended for good, so it stays ended
   *  whatever the counts say later. The base needs no undoing: an ended layer is simply skipped.
   */
  startedAt?: string;
  endedAt?: string;
  endReason?: EndReason;
  /**
   * RE5a — the DATE the rule was saved (`YYYY-MM-DD`, in the store's own timezone): what a relative schedule («الأسبوع الجاي», «بعد N أيام») counts from. The door
   * (`applyChange`) stamps it on a rule whose schedule is relative; nothing else reads it, and a rule with no relative schedule never carries one.
   */
  savedOn?: string;
}
export interface Assignment {
  id: string;
  ruleId: string;
  userIds: string[];
  roleIds: string[];
}
export interface Plan {
  id: string;
  nameAr: string;
  enabled: boolean;
  ruleIds: string[];
}
export interface EngineDocument {
  version: 1;
  enabled: boolean;
  rules: Rule[];
  plans: Plan[];
  assignments: Assignment[];
  /**
   * THE WIN-BACK SWITCHES (RE2b…): each its own, default OFF, independent of `enabled`. A document saved before they existed has none, and reads as all OFF.
   * `pull` — «لما الطابور يفضى طلبات جديدة اوتوماتيكي ينزل طلبات استرجاع».
   * `rulesOn` (RE2c) — «قواعد الاسترجاع الجديدة بتشتغل»: the store's saved win-back rules act (auto-drop, offer pricing, card, final close). Absent = OFF.
   * `sharedPool` (RE2d) — «ما في قوايم شخصية»: the win-back orders the auto-drop raises go to the SHARED pool (the win-back pull's), not to a person's private list, and the 3-day expiry / full-shift move do not apply to them. Absent = OFF = today's private lists.
   * `release` (RE2e) — «نزول المتراكم تلقائي بوقت وعدد»: every local day, from `time`, the old cancellations waiting on «ملغاة سابقاً» are raised oldest-first, at most `max` a day. Absent = OFF.
   */
  winback?: WinbackSwitches;
  /**
   * THE NEW EDITOR'S SWITCH (RE3a) — `editor.enabled`: `/confirmation/rules` shows the new editor shell instead of the old page. A screen switch only: it changes no rule and no pull.
   * A document saved before it existed has none, and reads as OFF — the old page, byte for byte.
   */
  editor?: EditorSwitch;
  /**
   * THE EXPERIMENTS («تجربة», RE5c) — optional and additive: a document saved before it reads as none. An experiment is only a RECORD (what the owner asked, which generated rules carry it, its dates and its status);
   * what really alternates are the ordinary dated rules it names (`armRuleIds`), which go through the guard like any rule.
   */
  experiments?: Experiment[];
}

export const EXPERIMENT_STATUSES = ['RUNNING', 'ENDED', 'CANCELLED'] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number];
export const EXPERIMENT_DAYS = { min: 2, max: 28 } as const;
export interface Experiment {
  id: string;
  nameAr: string;
  /** The two rules the owner chose; the experiment never changes them. */
  ruleAId: string;
  ruleBId: string;
  /** The generated dated copies of each arm (one per day of the arm, as ordinary rules). */
  armRuleIds: { a: string[]; b: string[] };
  /** The store's local first day, `YYYY-MM-DD`; day 1 is A, day 2 is B, … */
  startDate: string;
  days: number;
  status: ExperimentStatus;
  /** When it stopped being RUNNING (ISO instant); absent while it runs. */
  endedAt?: string;
}

export interface EditorSwitch {
  enabled: boolean;
}

export interface WinbackSwitches {
  pull: boolean;
  rulesOn?: boolean;
  sharedPool?: boolean;
  release?: BacklogRelease;
}

/*
 * THE SHAPE BELOW IS NOT PART OF THE ENGINE'S DOCUMENT: it is saved in a key of its own (`../winback-desk-settings.ts`), so an older build reads this document as it
 * knows it. Only its validator sits here, with the others.
 */

/** While MORE than `newWaiting` truly-new orders wait, the win-back bucket deals nothing; it comes back by itself. */
export interface WinbackPause {
  enabled: boolean;
  newWaiting: number;
}
export const WINBACK_PAUSE_MAX = 500;

/** The automatic backlog release's setting (RE2e): `time` is the STORE's local clock, `HH:mm`; `max` is the most orders raised in one local day. */
export interface BacklogRelease {
  enabled: boolean;
  time: string;
  max: number;
  /** Which end of the backlog is raised first. Absent = `OLDEST`, as the release has always read it. */
  order?: ReleaseOrder;
}
export const RELEASE_ORDERS = ['OLDEST', 'NEWEST'] as const;
export type ReleaseOrder = (typeof RELEASE_ORDERS)[number];
export const RELEASE_MAX_LIMIT = 500;

export type Check<T> = { ok: true; value: T } | { ok: false; field: string; errorAr: string };

// ───────────────────────── refusal ─────────────────────────

class Refused extends Error {
  constructor(readonly field: string, readonly errorAr: string) {
    super(errorAr);
  }
}
const refuse = (field: string, errorAr: string): never => {
  throw new Refused(field, errorAr);
};

const PERSON_KEYS = ['who', 'userId', 'userIds', 'users', 'agent', 'agents', 'employee', 'employees', 'roleIds'];
const sub = (base: string, path: string): string => (base ? `${base}.${path}` : path);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const HAS_ARABIC = /[؀-ۿ]/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

// ───────────────────────── zod shapes (structure only; the registry decides the rest) ─────────────────────────

const id = z.string({ error: 'المعرّف لازم يكون نص' }).regex(ENGINE_LIMITS.idPattern, { error: 'المعرّف حروف وأرقام وشرطات فقط وبحد 64' });
const nameAr = z
  .string({ error: 'الاسم لازم يكون نص' })
  .trim()
  .min(1, { error: 'الاسم فاضي' })
  .max(ENGINE_LIMITS.nameMax, { error: `الاسم أطول من ${ENGINE_LIMITS.nameMax} حرف` });
const bool = (msg: string) => z.boolean({ error: msg });
const ids = (msg: string, max: number) => z.array(id, { error: msg }).max(max, { error: msg });

const ruleShape = z.strictObject(
  {
    id,
    nameAr,
    enabled: bool('التفعيل لازم يكون صح أو غلط'),
    locked: bool('القفل لازم يكون صح أو غلط'),
    blend: z.enum(BLEND_MODES, { error: 'طريقة الدمج مش معروفة' }),
    when: z.unknown(),
    filters: z.unknown(),
    then: z.array(z.unknown(), { error: 'الأفعال لازم تكون قائمة' }).min(1, { error: 'القاعدة لازم فيها فعل واحد على الأقل' }).max(ENGINE_LIMITS.actionsMax, { error: 'أفعال كتير بالقاعدة' }),
    limits: z.unknown(),
    end: z.unknown(),
    oneOff: bool('«عابرة» لازم تكون صح أو غلط'),
    trigger: z.unknown().optional(),
    everyMinutes: z.unknown().optional(),
    section: z.unknown().optional(),
    protected: z.unknown().optional(),
    startedAt: z.unknown().optional(),
    endedAt: z.unknown().optional(),
    endReason: z.unknown().optional(),
    savedOn: z.unknown().optional(),
  },
  { error: 'شكل القاعدة غلط' }
);
const assignmentShape = z.strictObject(
  { id, ruleId: id, userIds: ids('قائمة الموظفات غلط', ENGINE_LIMITS.idsMax), roleIds: ids('قائمة الأدوار غلط', 20) },
  { error: 'شكل التعيين غلط' }
);
const planShape = z.strictObject(
  { id, nameAr, enabled: bool('التفعيل لازم يكون صح أو غلط'), ruleIds: ids('قائمة قواعد الخطة غلط', ENGINE_LIMITS.rulesMax) },
  { error: 'شكل الخطة غلط' }
);
const releaseShape = z.strictObject(
  {
    enabled: bool('تشغيل نزول المتراكم لازم يكون صح أو غلط'),
    time: z.string({ error: 'وقت النزول لازم يكون نص بصيغة ساعة:دقيقة' }).regex(TIME, { error: 'وقت النزول لازم يكون بصيغة ساعة:دقيقة مثل 09:30' }),
    max: z
      .number({ error: 'عدد النزول اليومي لازم يكون رقم' })
      .int({ error: 'عدد النزول اليومي لازم يكون رقم صحيح' })
      .min(1, { error: 'عدد النزول اليومي لازم يكون 1 على الأقل' })
      .max(RELEASE_MAX_LIMIT, { error: `عدد النزول اليومي ما بيزيد عن ${RELEASE_MAX_LIMIT}` }),
    order: z.enum(RELEASE_ORDERS, { error: 'ترتيب النزول لازم يكون الأقدم أول أو الأحدث أول' }).optional(),
  },
  { error: 'شكل نزول المتراكم غلط' }
);
const whole = (what: string, max: number) =>
  z
    .number({ error: `${what} لازم يكون رقم` })
    .int({ error: `${what} لازم يكون رقم صحيح` })
    .min(1, { error: `${what} لازم يكون 1 على الأقل` })
    .max(max, { error: `${what} ما بيزيد عن ${max}` });
const pauseShape = z.strictObject(
  { enabled: bool('تشغيل إيقاف الاسترجاع التلقائي لازم يكون صح أو غلط'), newWaiting: whole('عدد الجديد المستني', WINBACK_PAUSE_MAX) },
  { error: 'شكل إيقاف الاسترجاع التلقائي غلط' }
);
const documentShape = z.strictObject(
  {
    version: z.literal(1, { error: 'نسخة المستند مش معروفة' }),
    enabled: bool('تفعيل المحرك لازم يكون صح أو غلط'),
    rules: z.array(z.unknown(), { error: 'القواعد لازم تكون قائمة' }).max(ENGINE_LIMITS.rulesMax, { error: 'قواعد كتير' }),
    plans: z.array(z.unknown(), { error: 'الخطط لازم تكون قائمة' }).max(ENGINE_LIMITS.plansMax, { error: 'خطط كتير' }),
    assignments: z.array(z.unknown(), { error: 'التعيينات لازم تكون قائمة' }).max(ENGINE_LIMITS.assignmentsMax, { error: 'تعيينات كتير' }),
    editor: z.strictObject({ enabled: bool('تشغيل المحرر الجديد لازم يكون صح أو غلط') }, { error: 'شكل مفتاح المحرر الجديد غلط' }).optional(),
    experiments: z.array(z.unknown(), { error: 'التجارب لازم تكون قائمة' }).max(ENGINE_LIMITS.experimentsMax, { error: 'تجارب كتير' }).optional(),
    winback: z.strictObject({ pull: bool('تشغيل نزول الاسترجاع لازم يكون صح أو غلط'), rulesOn: bool('تشغيل قواعد الاسترجاع لازم يكون صح أو غلط').optional(), sharedPool: bool('تشغيل المخزن المشترك للاسترجاع لازم يكون صح أو غلط').optional(), release: releaseShape.optional() }, { error: 'شكل مفاتيح الاسترجاع غلط' }).optional(),
  },
  { error: 'شكل مستند المحرك غلط' }
);

/** The first zod issue as the answer: always Arabic, always one sentence. */
function structural<T>(schema: z.ZodType<T>, input: unknown, base: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = [base, ...issue.path.map(String)].filter(Boolean).join('.');
  if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys;
    const person = keys.find((k) => PERSON_KEYS.includes(k));
    return refuse(field, person ? 'القاعدة ما بتحمل أشخاص — بتنعيّن لموظفات بتعيين منفصل' : `الحقل «${keys[0]}» مش معروف هون`);
  }
  return refuse(field, HAS_ARABIC.test(issue.message) ? issue.message : `القيمة غلط عند «${field || base}»`);
}

// ───────────────────────── registry-driven checks ─────────────────────────

function readScalar(field: FieldDef, raw: unknown, at: string): Scalar {
  switch (field.type) {
    case 'bool':
      return typeof raw === 'boolean' ? raw : refuse(at, `«${field.labelAr}» بتاخد صح أو غلط`);
    case 'decimal':
      return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 100_000_000 && Math.round(raw * 1000) / 1000 === raw ? raw : refuse(at, `«${field.labelAr}» بتاخد رقم موجب بحد أقصى 3 خانات عشرية`);
    case 'number':
    case 'minutes':
    case 'weekday':
      return typeof raw === 'number' && Number.isInteger(raw) && Math.abs(raw) <= 10_000_000 ? raw : refuse(at, `«${field.labelAr}» بتاخد رقم صحيح`);
    case 'date':
      return isDate(raw) || isRelativeDay(raw) ? raw : refuse(at, `«${field.labelAr}» بتاخد تاريخ بشكل سنة-شهر-يوم، أو «اليوم» أو «اليوم − عدد أيام» (TODAY أو TODAY-3)`);
    case 'time':
      return typeof raw === 'string' && TIME.test(raw) ? raw : refuse(at, `«${field.labelAr}» بتاخد وقت بشكل ساعة:دقيقة`);
    default: {
      if (typeof raw !== 'string' || raw.length < 1 || raw.length > 120) return refuse(at, `«${field.labelAr}» بتاخد نص قصير`);
      if (field.values && !field.values.some((o) => o.value === raw)) return refuse(at, `القيمة مش من خيارات «${field.labelAr}»`);
      return raw;
    }
  }
}

function readOperand(field: FieldDef, operator: string, raw: unknown, at: string): Operand {
  const def = operatorByKey(operator);
  if (!def) return refuse(`${at}.operator`, `المعامل «${operator}» مش معروف`);
  if (!field.operators.includes(def.key)) return refuse(`${at}.operator`, `«${field.labelAr}» ما بتقبل «${def.labelAr}»`);
  if (def.shape === 'one') {
    if ((def.key === 'olderThan' || def.key === 'newerThan') && !isInt(raw, 0, 10_000_000)) return refuse(`${at}.value`, `«${def.labelAr}» بتاخد عدد دقائق من صفر وطالع`);
    return readScalar(field, raw, `${at}.value`);
  }
  if (!Array.isArray(raw)) return refuse(`${at}.value`, `«${def.labelAr}» بتاخد قائمة`);
  const list = raw.map((v) => readScalar(field, v, `${at}.value`));
  if (def.shape === 'pair') {
    if (list.length !== 2) return refuse(`${at}.value`, 'بين بتاخد رقمين بالضبط');
    // Two relative days compare by how far back they count (the further back is the earlier); two dates by the calendar; one of each depends on the day it is read, so it passes.
    const [a, b] = list;
    const earlier = isRelativeDay(a) && isRelativeDay(b) ? relativeDaysBack(a) >= relativeDaysBack(b) : isRelativeDay(a) || isRelativeDay(b) ? true : a <= b;
    return earlier ? list : refuse(`${at}.value`, 'بين: الأول لازم يكون أصغر من التاني');
  }
  return list.length >= 1 && list.length <= ENGINE_LIMITS.valuesMax ? list : refuse(`${at}.value`, `القائمة من 1 لـ${ENGINE_LIMITS.valuesMax} قيمة`);
}

function readCondition(raw: Record<string, unknown>, at: string): Condition {
  const extra = Object.keys(raw).find((k) => !['field', 'operator', 'value', 'of'].includes(k));
  if (extra) refuse(at, `الحقل «${extra}» مش معروف بالشرط`);
  const field = typeof raw.field === 'string' ? fieldByKey(raw.field) : undefined;
  if (!field) return refuse(`${at}.field`, 'الحقل مش موجود بالسجل — الشروط بس على حقول معروفة وما فيها بيانات زبون');
  const operator = typeof raw.operator === 'string' ? raw.operator : '';
  const value = readOperand(field, operator, raw.value, at);
  if (!isPeerField(field)) return raw.of === undefined ? { field: field.key, operator, value } : refuse(`${at}.of`, `«${field.labelAr}» ما بتاخد زميلات — بس حقول الزميلات`);
  return { field: field.key, operator, value, of: readPeers(raw.of, `${at}.of`, field.labelAr) };
}

/** Whom a rule watches: from 1 colleague or role up to the limits; ids only, no name. */
function readPeers(raw: unknown, at: string, what: string): PeerOf {
  const bad = () => refuse(at, `«${what}» لازم تحدّدي فيها موظفة أو دور على الأقل (حتى ${ENGINE_LIMITS.peersMax} موظفة و${ENGINE_LIMITS.peerRolesMax} أدوار)`);
  if (!isObject(raw) || Object.keys(raw).some((k) => k !== 'userIds' && k !== 'roleIds')) return bad();
  const list = (v: unknown, max: number): string[] | null =>
    Array.isArray(v) && v.length <= max && new Set(v).size === v.length && v.every((id) => typeof id === 'string' && ENGINE_LIMITS.idPattern.test(id)) ? (v as string[]) : null;
  const userIds = raw.userIds === undefined ? [] : list(raw.userIds, ENGINE_LIMITS.peersMax);
  const roleIds = raw.roleIds === undefined ? [] : list(raw.roleIds, ENGINE_LIMITS.peerRolesMax);
  if (!userIds || !roleIds || userIds.length + roleIds.length === 0) return bad();
  return { userIds, roleIds };
}

function readSelection(raw: unknown, at: string, depth = 1): Selection {
  if (!isObject(raw)) return refuse(at, 'الشرط لازم يكون مجموعة (وكل أو أي)');
  if (depth > ENGINE_LIMITS.depthMax) return refuse(at, `الشروط المتداخلة أكتر من ${ENGINE_LIMITS.depthMax} مستويات`);
  if (Object.keys(raw).some((k) => k !== 'op' && k !== 'items')) return refuse(at, 'مجموعة الشروط فيها حقل غريب');
  if (raw.op !== 'AND' && raw.op !== 'OR') return refuse(`${at}.op`, 'المجموعة لازم تكون «وكل» أو «أي»');
  if (!Array.isArray(raw.items) || raw.items.length < 1 || raw.items.length > ENGINE_LIMITS.itemsMax) return refuse(`${at}.items`, `المجموعة من 1 لـ${ENGINE_LIMITS.itemsMax} شرط`);
  const items = raw.items.map((item, i) => {
    const here = `${at}.items.${i}`;
    if (!isObject(item)) return refuse(here, 'الشرط غلط الشكل');
    return 'op' in item ? readSelection(item, here, depth + 1) : readCondition(item, here);
  });
  return { op: raw.op, items };
}

function readWindow(raw: unknown, at: string): Window {
  if (!isObject(raw) || !TIME.test(String(raw.from)) || !TIME.test(String(raw.to)) || Object.keys(raw).length !== 2) return refuse(at, 'النافذة الزمنية: من وإلى بشكل ساعة:دقيقة');
  return { from: raw.from as string, to: raw.to as string };
}

function readWeekdays(raw: unknown, at: string): number[] {
  if (!Array.isArray(raw) || raw.length > 7 || !raw.every((d) => isInt(d, 0, 6)) || new Set(raw).size !== raw.length) return refuse(at, 'الأيام: أرقام من 0 لـ6 بلا تكرار');
  return raw as number[];
}

function readSchedule(raw: unknown, at: string): Schedule {
  if (!isObject(raw)) return refuse(at, 'الجدول غلط الشكل');
  const allowed: Record<string, readonly string[]> = {
    ONCE: ['kind', 'date', 'at'],
    RECURRING: ['kind', 'weekdays', 'window'],
    RANGE: ['kind', 'from', 'to', 'weekdays', 'window'],
    RELATIVE: ['kind', 'unit', 'offset', 'at', 'window'],
  };
  const keys = typeof raw.kind === 'string' ? allowed[raw.kind] : undefined;
  if (!keys) return refuse(`${at}.kind`, 'نوع الجدول لازم يكون مرة وحدة أو متكرر أو فترة أو نسبي');
  const extra = Object.keys(raw).find((k) => !keys.includes(k));
  if (extra) return refuse(at, `الحقل «${extra}» مش معروف بالجدول`);
  const time = (key: string): string | undefined => (raw[key] === undefined ? undefined : TIME.test(String(raw[key])) ? (raw[key] as string) : refuse(`${at}.${key}`, 'الساعة بشكل ساعة:دقيقة'));
  const window = raw.window === undefined ? undefined : readWindow(raw.window, `${at}.window`);
  switch (raw.kind) {
    case 'ONCE':
      return { kind: 'ONCE', date: isDate(raw.date) ? raw.date : refuse(`${at}.date`, 'التاريخ بشكل سنة-شهر-يوم'), ...(time('at') && { at: time('at') }) };
    case 'RECURRING':
      return { kind: 'RECURRING', weekdays: readWeekdays(raw.weekdays, `${at}.weekdays`), ...(window && { window }) };
    case 'RANGE': {
      if (!isDate(raw.from) || !isDate(raw.to)) return refuse(at, 'الفترة: من وإلى بشكل سنة-شهر-يوم');
      if (raw.from > raw.to) return refuse(at, 'بداية الفترة بعد نهايتها');
      return { kind: 'RANGE', from: raw.from, to: raw.to, ...(raw.weekdays !== undefined && { weekdays: readWeekdays(raw.weekdays, `${at}.weekdays`) }), ...(window && { window }) };
    }
    default: {
      if (raw.unit !== 'DAY' && raw.unit !== 'WEEK') return refuse(`${at}.unit`, 'الوحدة يوم أو أسبوع');
      if (!isInt(raw.offset, 0, 52)) return refuse(`${at}.offset`, 'البعد من 0 لـ52');
      return { kind: 'RELATIVE', unit: raw.unit, offset: raw.offset, ...(time('at') && { at: time('at') }), ...(window && { window }) };
    }
  }
}

function readWhen(raw: unknown, at: string): When {
  if (!isObject(raw)) return refuse(at, 'متى بتشتغل: لازم جدول أو حدث');
  if (raw.kind === 'SCHEDULE' && Object.keys(raw).every((k) => k === 'kind' || k === 'schedule')) return { kind: 'SCHEDULE', schedule: readSchedule(raw.schedule, `${at}.schedule`) };
  if (raw.kind !== 'EVENT' || Object.keys(raw).some((k) => !['kind', 'event', 'threshold', 'watch'].includes(k))) return refuse(at, 'متى بتشتغل: جدول أو حدث بس');
  const event = typeof raw.event === 'string' ? eventByKey(raw.event) : undefined;
  if (!event) return refuse(`${at}.event`, 'الحدث مش موجود بالسجل');
  if (!event.watch && raw.watch !== undefined) return refuse(`${at}.watch`, `«${event.labelAr}» ما بتاخد زميلات`);
  const watch = event.watch ? readPeers(raw.watch, `${at}.watch`, event.labelAr) : undefined;
  if (!event.threshold) return raw.threshold === undefined ? { kind: 'EVENT', event: event.key, ...(watch && { watch }) } : refuse(`${at}.threshold`, `«${event.labelAr}» ما بتاخد رقم`);
  const t = event.threshold;
  return isInt(raw.threshold, t.min, t.max) ? { kind: 'EVENT', event: event.key, threshold: raw.threshold } : refuse(`${at}.threshold`, `«${event.labelAr}» بتاخد رقم من ${t.min} لـ${t.max}`);
}

function readQuota(raw: unknown, at: string): Quota {
  return raw === 'UNLIMITED' || isInt(raw, 0, 10_000) ? (raw as Quota) : refuse(at, 'الحصة رقم من 0 لـ10000 أو «بلا حد»');
}

function readLimits(raw: unknown, at: string): Limits {
  if (!isObject(raw)) return refuse(at, 'الحدود لازم تكون كائن (ممكن فاضي)');
  const quotaKeys = ['perRun', 'perHour', 'perDay', 'perAgent', 'handAtOnce'] as const;
  const extra = Object.keys(raw).find((k) => ![...quotaKeys, 'count', 'perBucket'].includes(k));
  if (extra) return refuse(at, `الحد «${extra}» مش معروف`);
  const out: Limits = {};
  if (raw.count !== undefined) out.count = isInt(raw.count, 1, 1_000_000) ? raw.count : refuse(`${at}.count`, 'العدد من 1 لمليون');
  for (const k of quotaKeys) if (raw[k] !== undefined) out[k] = readQuota(raw[k], `${at}.${k}`);
  if (raw.perBucket !== undefined) {
    if (!isObject(raw.perBucket)) return refuse(`${at}.perBucket`, 'حصص السلال لازم تكون كائن');
    const perBucket: Partial<Record<BucketKey, Quota>> = {};
    for (const [bucket, q] of Object.entries(raw.perBucket)) {
      if (!bucketByKey(bucket)) return refuse(`${at}.perBucket`, `السلة «${bucket}» مش موجودة بالسجل`);
      perBucket[bucket as BucketKey] = readQuota(q, `${at}.perBucket.${bucket}`);
    }
    out.perBucket = perBucket;
  }
  return out;
}

function readEnd(raw: unknown, at: string): End {
  if (!isObject(raw)) return refuse(at, 'النهاية لازم تكون كائن');
  const extra = Object.keys(raw).find((k) => !['at', 'durationMinutes', 'count', 'until'].includes(k));
  if (extra) return refuse(at, `الحقل «${extra}» مش معروف بالنهاية`);
  if (Object.keys(raw).length === 0) return refuse(at, 'النهاية فاضية — اختاري تاريخ أو مدة أو عدد أو شرط');
  const out: End = {};
  if (raw.at !== undefined) out.at = isDate(raw.at) ? raw.at : refuse(`${at}.at`, 'تاريخ النهاية بشكل سنة-شهر-يوم');
  if (raw.durationMinutes !== undefined) out.durationMinutes = isInt(raw.durationMinutes, 1, 525_600) ? raw.durationMinutes : refuse(`${at}.durationMinutes`, 'المدة من دقيقة لسنة');
  if (raw.count !== undefined) out.count = isInt(raw.count, 1, 1_000_000) ? raw.count : refuse(`${at}.count`, 'العدد من 1 لمليون');
  if (raw.until !== undefined) out.until = readSelection(raw.until, `${at}.until`);
  return out;
}

// ── actions ──

function readParam(def: ParamDef, raw: unknown, at: string): unknown {
  const bad = (what: string) => refuse(at, `«${def.labelAr}» ${what}`);
  switch (def.kind) {
    case 'int':
      return isInt(raw, def.min ?? 0, def.max ?? 1_000_000) ? raw : bad(`رقم من ${def.min ?? 0} لـ${def.max ?? 1_000_000}`);
    case 'quota':
      return readQuota(raw, at);
    case 'bool':
      return typeof raw === 'boolean' ? raw : bad('بتاخد صح أو غلط');
    case 'text':
      return typeof raw === 'string' && raw.trim().length >= 1 && raw.length <= (def.max ?? 200) ? raw : bad('نص قصير مش فاضي');
    case 'id':
      return typeof raw === 'string' && ENGINE_LIMITS.idPattern.test(raw) ? raw : bad('معرّف صحيح');
    case 'time':
      return typeof raw === 'string' && TIME.test(raw) ? raw : bad('ساعة:دقيقة');
    case 'bucket':
      return typeof raw === 'string' && bucketByKey(raw) ? raw : bad('سلة من السجل');
    case 'buckets':
      return Array.isArray(raw) && raw.length >= 1 && raw.length <= (def.max ?? 7) && new Set(raw).size === raw.length && raw.every((b) => typeof b === 'string' && bucketByKey(b)) ? raw : bad('قائمة سلال من السجل بلا تكرار');
    case 'enum':
      return typeof raw === 'string' && def.values?.includes(raw) ? raw : bad('قيمة من الخيارات');
    case 'textList':
      return Array.isArray(raw) && raw.length <= (def.max ?? 50) && new Set(raw).size === raw.length && raw.every((s) => typeof s === 'string' && s.length >= 1 && s.length <= 120) ? raw : bad('قائمة نصوص قصيرة بلا تكرار');
    case 'ranges':
      return readRanges(raw, at, def);
    case 'stack':
      return readStack(raw, at);
    case 'slots':
      return readSlots(raw, at, def);
  }
}

/** One lane of a cycle (P2): the owner's own name for it, the basket it is dealt from, how many orders it gives in its turn, and the condition that makes an order belong to it. */
export interface CycleSlot {
  nameAr: string;
  bucket: BucketKey;
  take: number;
  filter?: Selection;
}

/** The lanes of a cycle, as the owner wrote them. A lane's condition reads the ORDER only (the pull reads it from the window), and no two lanes carry the same name. */
function readSlots(raw: unknown, at: string, def: ParamDef): CycleSlot[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > (def.max ?? CYCLE_SLOTS_MAX)) return refuse(at, `«${def.labelAr}» من 1 لـ${def.max ?? CYCLE_SLOTS_MAX} مسار`);
  const seen = new Set<string>();
  return raw.map((item, i): CycleSlot => {
    const here = `${at}.${i}`;
    if (!isObject(item)) return refuse(here, 'المسار غلط الشكل');
    const extra = Object.keys(item).find((k) => !['nameAr', 'bucket', 'take', 'filter'].includes(k));
    if (extra) return refuse(here, `الحقل «${extra}» مش معروف بالمسار`);
    const nameAr = typeof item.nameAr === 'string' ? item.nameAr.trim() : '';
    if (nameAr.length < 1 || nameAr.length > 60) return refuse(`${here}.nameAr`, 'اسم المسار نص قصير مش فاضي');
    if (seen.has(nameAr)) return refuse(`${here}.nameAr`, `اسم المسار «${nameAr}» مكرّر بنفس الدورة`);
    seen.add(nameAr);
    if (typeof item.bucket !== 'string' || !bucketByKey(item.bucket)) return refuse(`${here}.bucket`, `سلة المسار «${nameAr}» لازم تكون من السجل`);
    if (!isInt(item.take, 1, CYCLE_TAKE_MAX)) return refuse(`${here}.take`, `عدد طلبات المسار «${nameAr}» من 1 لـ${CYCLE_TAKE_MAX}`);
    const slot: CycleSlot = { nameAr, bucket: item.bucket as BucketKey, take: item.take };
    if (item.filter !== undefined && item.filter !== null) {
      const filter = readSelection(item.filter, `${here}.filter`);
      for (const c of conditionsOf(filter)) {
        if (fieldByKey(c.field)?.noun !== 'ORDER') refuse(`${here}.filter`, `شرط المسار «${nameAr}» بيقرا الطلب نفسه بس — «${fieldByKey(c.field)?.labelAr ?? c.field}» مش من الطلب`);
      }
      slot.filter = filter;
    }
    return slot;
  });
}

/** The lanes of a CYCLE action (already read by the document's validator). */
export const slotsOf = (action: Record<string, unknown>): CycleSlot[] => (Array.isArray(action.slots) ? (action.slots as CycleSlot[]) : []);

function readRanges(raw: unknown, at: string, def: ParamDef): { from: number; to: number }[] {
  const fine = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100_000_000 && Math.round(n * 1000) / 1000 === n;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > (def.max ?? 20)) return refuse(at, `«${def.labelAr}» من 1 لـ${def.max ?? 20} نطاق`);
  return raw.map((r) => (isObject(r) && Object.keys(r).length === 2 && fine(r.from) && fine(r.to) && r.from <= r.to ? { from: r.from, to: r.to } : refuse(at, 'النطاق: من وإلى أرقام موجبة، والأول ما بيكبر التاني')));
}

function readParams(defs: readonly ParamDef[], raw: Record<string, unknown>, at: string, skip: readonly string[]): Record<string, unknown> {
  const extra = Object.keys(raw).find((k) => !skip.includes(k) && !defs.some((d) => d.key === k));
  if (extra) refuse(at, `الحقل «${extra}» مش معروف هون`);
  const out: Record<string, unknown> = {};
  for (const def of defs) {
    if (raw[def.key] === undefined) {
      if (def.required) refuse(`${at}.${def.key}`, `«${def.labelAr}» ناقص`);
      continue;
    }
    out[def.key] = readParam(def, raw[def.key], `${at}.${def.key}`);
  }
  return out;
}

function readStack(raw: unknown, at: string): OrderingStack {
  if (!isObject(raw) || Object.keys(raw).some((k) => k !== 'none' && k !== 'pieces')) return refuse(at, 'الترتيب لازم يكون «بلا» أو قائمة قطع');
  if (typeof raw.none !== 'boolean' || !Array.isArray(raw.pieces) || raw.pieces.length > SORT_PIECES.length) return refuse(at, 'الترتيب: بلا (صح/غلط) وقائمة قطع');
  if (raw.none && raw.pieces.length > 0) return refuse(at, '«بلا» ما بتجتمع مع قطع ترتيب');
  const seen = new Set<string>();
  const pieces = raw.pieces.map((p, i): StackPiece => {
    const here = `${at}.pieces.${i}`;
    if (!isObject(p)) return refuse(here, 'قطعة الترتيب غلط الشكل');
    const def = typeof p.piece === 'string' ? sortPieceByKey(p.piece) : undefined;
    if (!def) return refuse(`${here}.piece`, 'قطعة الترتيب مش موجودة بالسجل');
    if (seen.has(def.key)) return refuse(here, `«${def.labelAr}» مكرّرة بالترتيب`);
    seen.add(def.key);
    if (typeof p.on !== 'boolean') return refuse(`${here}.on`, `تفعيل «${def.labelAr}» لازم يكون صح أو غلط`);
    const params = isObject(p.params) ? p.params : refuse(`${here}.params`, `إعدادات «${def.labelAr}» لازم تكون كائن`);
    // «الطازج أول» lost its own minutes (the owner's one fresh age, `fresh-order.ts`): a rule saved before still carries them, and they are dropped, never refused.
    const own = def.key === 'FRESH_UNDER' ? Object.fromEntries(Object.entries(params).filter(([k]) => k !== 'minutes')) : params;
    return { piece: def.key, on: p.on, params: readParams(def.params, own, `${here}.params`, []) };
  });
  return { none: raw.none, pieces };
}

function readAction(raw: unknown, at: string, blend: BlendMode): Action {
  if (!isObject(raw)) return refuse(at, 'الفعل غلط الشكل');
  const def: ActionDef | undefined = typeof raw.action === 'string' ? actionByKey(raw.action) : undefined;
  if (!def) return refuse(`${at}.action`, 'الفعل مش موجود بالسجل');
  if (!def.blend.includes(blend)) return refuse(`${at}.action`, `«${def.labelAr}» ما بيمشي مع طريقة الدمج هاي`);
  const params = readParams(def.params, raw, at, ['action']);
  if (def.key === 'PULL') checkPullPieces(params, at);
  if (def.key === 'FEED') {
    if (!(FEED_BUCKETS as readonly string[]).includes(String(params.bucket))) refuse(`${at}.bucket`, 'المصادر بتنحدد لسلال الاسترجاع والمرتجعات بس');
    const lanes = params.lanes as string[];
    if (lanes.length < 1 || lanes.some((l) => !(FEED_LANES as readonly string[]).includes(l))) refuse(`${at}.lanes`, 'المصدر لازم يكون «قايمتها» أو «اللي رجع» أو «البنك»، وواحد على الأقل');
  }
  if (def.key === 'QUOTA') {
    if (params.per === EVERY_PERIOD && params.everyMinutes === undefined) refuse(`${at}.everyMinutes`, 'الحصة «كل N دقيقة» لازم تحدّدي فيها كم دقيقة');
    if (params.per !== EVERY_PERIOD && params.everyMinutes !== undefined) refuse(`${at}.everyMinutes`, 'عدد الدقائق بس مع «كل N دقيقة»');
  }
  return { action: def.key, ...params };
}

/** A piece the bucket does not support is refused: `sortKeys` of each bucket is the registry's say. */
function checkPullPieces(params: Record<string, unknown>, at: string): void {
  const stack = params.stack as OrderingStack | undefined;
  for (const bucket of (params.buckets as BucketKey[]) ?? []) {
    const allowed = bucketByKey(bucket)?.sortKeys ?? [];
    const bad = stack?.pieces.find((p) => !allowed.includes(p.piece));
    if (bad) refuse(`${at}.stack`, `«${sortPieceByKey(bad.piece)?.labelAr}» ما بتنفع على «${bucketByKey(bucket)?.labelAr}»`);
  }
}

// ───────────────────────── validators ─────────────────────────

function readRule(input: unknown, at: string): Rule {
  const r = structural(ruleShape, input, at);
  const rule: Rule = {
    id: r.id,
    nameAr: r.nameAr,
    enabled: r.enabled,
    locked: r.locked,
    blend: r.blend,
    when: readWhen(r.when, sub(at, 'when')),
    filters: r.filters === null ? null : readSelection(r.filters, sub(at, 'filters')),
    then: r.then.map((a, i) => readAction(a, sub(at, `then.${i}`), r.blend)),
    limits: readLimits(r.limits, sub(at, 'limits')),
    end: r.end === null ? null : readEnd(r.end, sub(at, 'end')),
    oneOff: r.oneOff,
  };
  if (rule.oneOff && !rule.end) refuse(sub(at, 'end'), 'القاعدة العابرة لازم إلها نهاية (تاريخ أو مدة أو عدد أو شرط)');
  readTrigger(rule, r, at);
  readLife(rule, r, at);
  if (r.protected !== undefined) rule.protected = typeof r.protected === 'boolean' ? r.protected : refuse(sub(at, 'protected'), 'الحماية لازم تكون صح أو غلط');
  if (rule.protected && rule.oneOff) refuse(sub(at, 'oneOff'), 'الحماية ما بتكون «عابرة»');
  if (r.savedOn !== undefined) rule.savedOn = isDate(r.savedOn) ? r.savedOn : refuse(sub(at, 'savedOn'), 'تاريخ حفظ القاعدة غلط');
  return rule;
}

/**
 * The trigger, the interval of a periodic rule and the section, written onto the rule only when given. A trigger other than «لما تضغط اسحب» carries only the actions
 * that are for it, reads only the facts that exist at that moment, is a «يضيف» (a layer of the pull needs a pull), and is not an event («when» is a time window then).
 */
function readTrigger(rule: Rule, raw: { trigger?: unknown; everyMinutes?: unknown; section?: unknown }, at: string): void {
  if (raw.section !== undefined) rule.section = SECTION_KEYS.find((k) => k === raw.section) ?? refuse(sub(at, 'section'), 'القسم مش معروف');
  if (raw.trigger !== undefined) rule.trigger = TRIGGER_KEYS.find((k) => k === raw.trigger) ?? refuse(sub(at, 'trigger'), 'متى بتشتغل (المشغّل) مش معروف');
  const trigger: TriggerKey = rule.trigger ?? 'PULL';
  if (trigger === 'PERIODIC') {
    const n = raw.everyMinutes;
    if (!isInt(n, PERIODIC_MINUTES.min, PERIODIC_MINUTES.max)) refuse(sub(at, 'everyMinutes'), `«${TRIGGER_AR.PERIODIC}»: كل كم دقيقة، من ${PERIODIC_MINUTES.min} لـ${PERIODIC_MINUTES.max}`);
    rule.everyMinutes = n as number;
  } else if (raw.everyMinutes !== undefined) refuse(sub(at, 'everyMinutes'), 'عدد الدقائق بس مع «كل فترة»');
  if (trigger === 'PULL') {
    for (const [i, a] of rule.then.entries()) {
      const def = actionByKey(a.action);
      if (def && !actionTriggers(def).includes('PULL')) refuse(sub(at, `then.${i}.action`), `«${def.labelAr}» مش لـ«${TRIGGER_AR.PULL}»`);
    }
    for (const c of conditionsOf(rule.filters)) {
      const def = fieldByKey(c.field);
      if (def && !fieldTriggers(def).includes('PULL')) refuse(sub(at, 'filters'), `«${def.labelAr}» ما بتنقرأ بـ«${TRIGGER_AR.PULL}»`);
    }
    return;
  }
  if (rule.when.kind !== 'SCHEDULE') refuse(sub(at, 'when'), `«${TRIGGER_AR[trigger]}»: بتشتغل بجدول أو نافذة وقت، مش بحدث`);
  if (rule.blend !== 'ADD') refuse(sub(at, 'blend'), `«${TRIGGER_AR[trigger]}»: بس «يضيف» — ما بتشكّل السحب`);
  for (const [i, a] of rule.then.entries()) {
    const def = actionByKey(a.action);
    if (def && !actionTriggers(def).includes(trigger)) refuse(sub(at, `then.${i}.action`), `«${def.labelAr}» مش لـ«${TRIGGER_AR[trigger]}»`);
  }
  for (const c of conditionsOf(rule.filters)) {
    const def = fieldByKey(c.field);
    if (def && !fieldTriggers(def).includes(trigger)) refuse(sub(at, 'filters'), `«${def.labelAr}» ما بتنقرأ بـ«${TRIGGER_AR[trigger]}»`);
  }
}

const conditionsOf = (s: Selection | null): Condition[] => (s === null ? [] : s.items.flatMap((i) => ('items' in i ? conditionsOf(i) : [i])));

const isInstant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;

/** The life of a one-off (`startedAt`, `endedAt`, `endReason`): only on a one-off, and an end always has its reason. Written onto the rule only when given. */
function readLife(rule: Rule, raw: { startedAt?: unknown; endedAt?: unknown; endReason?: unknown }, at: string): void {
  if (raw.startedAt !== undefined) rule.startedAt = isInstant(raw.startedAt) ? raw.startedAt : refuse(sub(at, 'startedAt'), 'وقت بداية القاعدة العابرة غلط');
  if (raw.endedAt !== undefined) rule.endedAt = isInstant(raw.endedAt) ? raw.endedAt : refuse(sub(at, 'endedAt'), 'وقت انتهاء القاعدة العابرة غلط');
  if (raw.endReason !== undefined) rule.endReason = END_REASONS.find((k) => k === raw.endReason) ?? refuse(sub(at, 'endReason'), 'سبب الانتهاء مش معروف');
  const given = rule.startedAt !== undefined || rule.endedAt !== undefined || rule.endReason !== undefined;
  if (given && !rule.oneOff) refuse(sub(at, 'oneOff'), 'بداية القاعدة ونهايتها بتنكتب بس على القاعدة العابرة');
  if ((rule.endedAt === undefined) !== (rule.endReason === undefined)) refuse(sub(at, 'endReason'), 'القاعدة المنتهية لازم إلها وقت وسبب انتهاء مع بعض');
}

const readAssignment = (input: unknown, at: string): Assignment => {
  const a = structural(assignmentShape, input, at);
  if (a.userIds.length + a.roleIds.length === 0) refuse(at, 'التعيين لازم يحدد موظفة أو دور على الأقل');
  return a;
};
const readPlan = (input: unknown, at: string): Plan => structural(planShape, input, at);

function wrap<T>(read: () => T): Check<T> {
  try {
    return { ok: true, value: read() };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, field: error.field, errorAr: error.errorAr };
    throw error;
  }
}

/** The backlog release's setting as the switch door receives it (Arabic refusal, same shape as the document's). */
export const validateBacklogRelease = (input: unknown): Check<BacklogRelease> => wrap(() => structural(releaseShape, input, 'winbackRelease'));
export const validateWinbackPause = (input: unknown): Check<WinbackPause> => wrap(() => structural(pauseShape, input, 'winbackPause'));
export const validateRule = (input: unknown): Check<Rule> => wrap(() => readRule(input, ''));
export const validateAssignment = (input: unknown): Check<Assignment> => wrap(() => readAssignment(input, ''));
export const validatePlan = (input: unknown): Check<Plan> => wrap(() => readPlan(input, ''));

function unique(items: readonly { id: string }[], field: string): void {
  const seen = new Set<string>();
  for (const [i, item] of items.entries()) {
    if (seen.has(item.id)) refuse(`${field}.${i}.id`, 'المعرّف مكرّر');
    seen.add(item.id);
  }
}

const idList = (what: string) => z.array(z.string().regex(ENGINE_LIMITS.idPattern, { error: `${what}: معرّف غلط` }), { error: `${what} لازم تكون قائمة` }).max(EXPERIMENT_DAYS.max, { error: `${what}: كتير` });
const experimentShape = z.strictObject(
  {
    id: z.string({ error: 'معرّف التجربة لازم يكون نص' }).regex(ENGINE_LIMITS.idPattern, { error: 'معرّف التجربة غلط' }),
    nameAr: z.string({ error: 'اسم التجربة لازم يكون نص' }).trim().min(1, { error: 'اسم التجربة مطلوب' }).max(ENGINE_LIMITS.nameMax, { error: `اسم التجربة ما بيزيد عن ${ENGINE_LIMITS.nameMax} حرف` }),
    ruleAId: z.string({ error: 'القاعدة الأولى مطلوبة' }).regex(ENGINE_LIMITS.idPattern, { error: 'معرّف القاعدة الأولى غلط' }),
    ruleBId: z.string({ error: 'القاعدة الثانية مطلوبة' }).regex(ENGINE_LIMITS.idPattern, { error: 'معرّف القاعدة الثانية غلط' }),
    armRuleIds: z.strictObject({ a: idList('قواعد الطرف الأول'), b: idList('قواعد الطرف الثاني') }, { error: 'شكل قواعد التجربة غلط' }),
    startDate: z.string({ error: 'تاريخ بداية التجربة مطلوب' }),
    days: z.number({ error: 'عدد أيام التجربة لازم يكون رقم' }).int({ error: 'عدد الأيام لازم يكون رقم صحيح' }).min(EXPERIMENT_DAYS.min, { error: `التجربة ${EXPERIMENT_DAYS.min} أيام على الأقل` }).max(EXPERIMENT_DAYS.max, { error: `التجربة ما بتزيد عن ${EXPERIMENT_DAYS.max} يوم` }),
    status: z.enum(EXPERIMENT_STATUSES, { error: 'حالة التجربة غلط' }),
    endedAt: z.string({ error: 'وقت انتهاء التجربة غلط' }).refine((v) => Number.isFinite(Date.parse(v)), { error: 'وقت انتهاء التجربة غلط' }).optional(),
  },
  { error: 'شكل التجربة غلط' }
);

function readExperiment(input: unknown, at: string): Experiment {
  const e = structural(experimentShape, input, at);
  if (!isDate(e.startDate)) refuse(`${at}.startDate`, 'تاريخ البداية بشكل سنة-شهر-يوم');
  if (e.ruleAId === e.ruleBId) refuse(`${at}.ruleBId`, 'التجربة بين قاعدتين مختلفتين');
  return { id: e.id, nameAr: e.nameAr, ruleAId: e.ruleAId, ruleBId: e.ruleBId, armRuleIds: { a: [...e.armRuleIds.a], b: [...e.armRuleIds.b] }, startDate: e.startDate, days: e.days, status: e.status, ...(e.endedAt === undefined ? {} : { endedAt: e.endedAt }) };
}

function readDocument(input: unknown): EngineDocument {
  const d = structural(documentShape, input, '');
  const rules = d.rules.map((r, i) => readRule(r, `rules.${i}`));
  const plans = d.plans.map((p, i) => readPlan(p, `plans.${i}`));
  const assignments = d.assignments.map((a, i) => readAssignment(a, `assignments.${i}`));
  unique(rules, 'rules');
  unique(plans, 'plans');
  unique(assignments, 'assignments');
  const experiments = (d.experiments ?? []).map((x, i) => readExperiment(x, `experiments.${i}`));
  unique(experiments, 'experiments');
  const ruleIds = new Set(rules.map((r) => r.id));
  const planIds = new Set(plans.map((p) => p.id));
  for (const [i, p] of plans.entries()) if (p.ruleIds.some((r) => !ruleIds.has(r))) refuse(`plans.${i}.ruleIds`, 'الخطة فيها قاعدة مش موجودة');
  for (const [i, x] of experiments.entries()) if ([...x.armRuleIds.a, ...x.armRuleIds.b].some((r) => !ruleIds.has(r))) refuse(`experiments.${i}.armRuleIds`, 'التجربة فيها قاعدة مش موجودة');
  for (const [i, a] of assignments.entries()) if (!ruleIds.has(a.ruleId)) refuse(`assignments.${i}.ruleId`, 'التعيين لقاعدة مش موجودة');
  const protectedIds = new Set(rules.filter((r) => r.protected).map((r) => r.id));
  for (const [i, p] of plans.entries()) if (p.ruleIds.some((r) => protectedIds.has(r))) refuse(`plans.${i}.ruleIds`, 'الحماية ما بتنحط بخطة — الخطة ممكن تطفيها بدون تأكيد');
  for (const [i, r] of rules.entries()) {
    for (const [j, a] of r.then.entries()) {
      if (a.action === 'SWITCH_RULE' && protectedIds.has(String(a.ruleId))) refuse(`rules.${i}.then.${j}.ruleId`, 'الحماية ما بتتبدّل من قاعدة ثانية — بس المالك بتأكيد');
      if (a.action === 'SWITCH_RULE' && !ruleIds.has(String(a.ruleId))) refuse(`rules.${i}.then.${j}.ruleId`, 'الفعل بيشغّل/بيطفّي قاعدة مش موجودة');
      if (a.action === 'SWITCH_PLAN' && !planIds.has(String(a.planId))) refuse(`rules.${i}.then.${j}.planId`, 'الفعل بيبدّل لخطة مش موجودة');
    }
  }
  return { version: 1, enabled: d.enabled, rules, plans, assignments, ...(d.experiments === undefined ? {} : { experiments }), ...(d.editor ? { editor: { enabled: d.editor.enabled } } : {}), ...(d.winback ? { winback: { pull: d.winback.pull, ...(d.winback.rulesOn === undefined ? {} : { rulesOn: d.winback.rulesOn }), ...(d.winback.sharedPool === undefined ? {} : { sharedPool: d.winback.sharedPool }), ...(d.winback.release === undefined ? {} : { release: d.winback.release }) } } : {}) };
}

export const validateEngineDocument = (input: unknown): Check<EngineDocument> => wrap(() => readDocument(input));

/** The empty document: engine off, nothing stored — «as today». */
export const EMPTY_ENGINE_DOCUMENT: EngineDocument = { version: 1, enabled: false, rules: [], plans: [], assignments: [] };
