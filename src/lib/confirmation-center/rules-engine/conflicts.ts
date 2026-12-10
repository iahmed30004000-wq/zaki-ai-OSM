import type { ConflictScope } from '../conflicts';
import { slotsOf, validateEngineDocument, type Assignment, type EngineDocument, type Plan, type Quota, type Rule, type Selection } from './model';
import { BUCKET_KEYS, EVERY_PERIOD, TRIGGER_AR, actionByKey, bucketByKey, everyKey, everyMinutesOf, fieldByKey, sortPieceByKey, triggerOf, type BucketKey, type OrderFacts, type QueueFacts } from './registry';
import { selectorsOfRule } from './peers';
import { readsTwin } from './duplicates/decide';
import { agentContextOf, evaluateGrid, minutesOf, shiftIntervals, NEUTRAL_QUEUE, type ConflictAgent, type ConflictBase, type ConflictDesk, type Segment } from './segments';
import { matches, momentOf, planRanksOf, precedenceTie, resolve, type RuleRun } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «في تعارض» FOR THE RULES ENGINE (RE1c; lib only — nothing calls it yet). Pure: no database, no clock (the instant is a parameter). The same conventions as
 * `../conflicts.ts`: every conflict is ONE Arabic sentence in the page's voice that names BOTH sides and says how to fix it; names come from the desk input, never
 * from code.
 *
 * It judges what is saved AND what is pending (and the unsaved form, which the guard puts in `pending`) against ALL the rest, as if the engine were on, over the
 * next 7 days — by asking THE resolver once per change-point segment (`segments.ts`), never by a second copy of its logic. ERROR = refuse to save; WARN = say it,
 * do not refuse. A rule that has already finished (its date has passed) is no longer a layer and is not judged — only a PENDING rule is refused for a past date.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const ENGINE_ERROR_CODES = [
  'INVALID_DOCUMENT',
  'CAPS_CONTRADICT',
  'WINDOW_OUTSIDE_SHIFT',
  'WINDOW_ON_REST_DAY',
  'ASSIGNEE_DISABLED',
  'SOURCE_RANKED_TWICE',
  'BUCKET_UNPULLED',
  'COVERAGE_GAP',
  'ONE_OFFS_OVERLAP',
  'SWITCH_SELF',
  'SWITCH_LOCKED_TARGET',
  'SWITCH_CONTRADICTION',
  'PAST_DATE',
  'OPEN_ENDED_OVERLAP',
  'CYCLE_TWO_AT_ONCE',
  'LIST_POLICY_TWICE',
  'DUPLICATE_WINDOW_TWICE',
  'DUPLICATE_WINDOW_READS_TWIN',
  'DUPLICATE_VERDICTS_CLASH',
] as const;
export const ENGINE_WARN_CODES = ['QUOTA_OVER_CAPACITY', 'QUOTA_NEVER_MET', 'COUNT_EXCEEDS_MATCHING', 'FILTER_EMPTY', 'RULE_BINDS_NOBODY', 'TRIGGER_NO_AUDIENCE', 'CYCLE_LANE_EMPTY'] as const;
export type EngineErrorCode = (typeof ENGINE_ERROR_CODES)[number];
export type EngineWarnCode = (typeof ENGINE_WARN_CODES)[number];
export type EngineConflictCode = EngineErrorCode | EngineWarnCode;
export type EngineConflictSection = 'rules' | 'plans' | 'coverage' | 'quota' | 'filters';

export interface EngineConflict {
  code: EngineConflictCode;
  severity: 'ERROR' | 'WARN';
  section: EngineConflictSection;
  scope: ConflictScope;
  scopeAr: string;
  messageAr: string;
  ruleIds: string[];
  agentIds: string[];
  /** Stable identity (code + rules + girls), so «was it already there before this change?» is a set lookup. */
  key: string;
  /** P1b: set when the change was refused only because it touches a PROTECTION and carried no confirmation — the screen asks, and sends the same change again with `confirmProtected`. */
  confirm?: { ruleIds: string[] };
}

/** What is in the form or scheduled but not yet in force: judged together with the saved document. A pending item with a saved item's id replaces it. */
export interface PendingChange {
  rules: Rule[];
  assignments: Assignment[];
  plans?: Plan[];
}
export interface CheckState {
  document: EngineDocument;
  pending?: PendingChange;
  /** Rules the change in hand touches (the guard fills it): judged like pending ones — for a past date, or a never-ending recurrence over another rule. */
  touched?: readonly string[];
  runs?: Readonly<Record<string, RuleRun>>;
}
/** Customer-free facts: the queue, and the orders' own ids/counts/times/values (`OrderFacts` holds no name, phone or address). */
export interface EngineFacts {
  queue?: QueueFacts;
  orders?: readonly OrderFacts[];
}

const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const DAY = 1440;
const clock = (m: number): string => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const spanAr = (f: number, t: number): string => `من ${clock(f)} لـ${clock(t)}`;
const dayAr = (weekday: number, date: string): string => `${DAYS_AR[weekday]} ${date}`;
const joinAr = (xs: string[]): string => xs.join(' و');
const q = (s: string): string => `«${s}»`;

const merge = <T extends { id: string }>(saved: readonly T[], pending: readonly T[] = []): T[] => {
  const ids = new Set(pending.map((p) => p.id));
  return [...saved.filter((s) => !ids.has(s.id)), ...pending];
};
export const mergePending = (state: CheckState): EngineDocument => ({
  ...state.document,
  rules: merge(state.document.rules, state.pending?.rules),
  assignments: merge(state.document.assignments, state.pending?.assignments),
  plans: merge(state.document.plans, state.pending?.plans),
});

// ───────────────────────── when a rule is on the clock ─────────────────────────

/** A live layer of the PULL: on, not locked, and a rule of «لما تضغط اسحب» — the rules of the other triggers shape no pull (they are judged by `triggerChecks`). */
const active = (r: Rule): boolean => r.enabled && !r.locked && triggerOf(r) === 'PULL';
const isSchedule = (r: Rule) => (r.when.kind === 'SCHEDULE' ? r.when.schedule : null);

/** A one-off that ENDED (persisted) is as good as absent: it blocks nothing and nothing blocks it — the same as a rule whose date has passed. */
function expired(r: Rule, today: string): boolean {
  const s = isSchedule(r);
  return r.endedAt !== undefined || (s?.kind === 'ONCE' && s.date < today) || (s?.kind === 'RANGE' && s.to < today) || (r.end?.at !== undefined && r.end.at < today);
}

function dateRange(r: Rule): [string, string] {
  const s = isSchedule(r);
  let lo = '0000-00-00';
  let hi = '9999-99-99';
  if (s?.kind === 'ONCE') lo = hi = s.date;
  if (s?.kind === 'RANGE') [lo, hi] = [s.from, s.to];
  if (r.end?.at !== undefined && r.end.at < hi) hi = r.end.at;
  return [lo, hi];
}

/** The weekdays a rule can fall on (all seven when it says none). */
function weekdaysOf(r: Rule): Set<number> {
  const all = new Set([0, 1, 2, 3, 4, 5, 6]);
  const s = isSchedule(r);
  if (!s) return all;
  const listed = s.kind === 'RECURRING' || s.kind === 'RANGE' ? (s.weekdays ?? []) : [];
  const named = listed.length > 0 ? new Set(listed) : all;
  if (s.kind === 'ONCE') return new Set([new Date(`${s.date}T00:00:00Z`).getUTCDay()]);
  if (s.kind === 'RANGE') {
    const [lo, hi] = dateRange(r);
    const span = (Date.parse(`${hi}T00:00:00Z`) - Date.parse(`${lo}T00:00:00Z`)) / 86_400_000;
    if (span < 6) return new Set([...Array(span + 1).keys()].map((i) => new Date(Date.parse(`${lo}T00:00:00Z`) + i * 86_400_000).getUTCDay()).filter((d) => named.has(d)));
  }
  return named;
}

/** The minutes of the day a rule is on, as intervals (a window through midnight is two). */
function spansOf(r: Rule): [number, number][] {
  const s = isSchedule(r);
  const w = s && 'window' in s ? s.window : undefined;
  const at = s && 'at' in s && s.at ? minutesOf(s.at) : 0;
  if (w) {
    const [f, t] = [Math.max(minutesOf(w.from), at), minutesOf(w.to)];
    const raw: [number, number][] = minutesOf(w.from) <= t ? [[f, t]] : [[f, DAY], [0, t]];
    return raw.filter(([a, b]) => b > a);
  }
  return [[at, DAY]];
}

const cut = (a: [number, number][], b: [number, number][]): number => a.reduce((n, [f1, t1]) => n + b.reduce((m, [f2, t2]) => m + Math.max(0, Math.min(t1, t2) - Math.max(f1, f2)), 0), 0);

/**
 * The minutes each CALENDAR weekday a rule is on. A window through midnight on a named day is that day's night: its evening is on the named day
 * and its small hours are on the day after (the same reading `scheduleFits` has).
 */
function spansByWeekday(r: Rule): Map<number, [number, number][]> {
  const s = isSchedule(r);
  const w = s && 'window' in s ? s.window : undefined;
  const out = new Map<number, [number, number][]>();
  const put = (d: number, spans: [number, number][]) => out.set(d, [...(out.get(d) ?? []), ...spans]);
  const night = w !== undefined && minutesOf(w.from) > minutesOf(w.to);
  for (const d of weekdaysOf(r)) {
    if (!night) put(d, spansOf(r));
    else {
      put(d, spansOf(r).filter(([, t]) => t === DAY));
      put((d + 1) % 7, spansOf(r).filter(([, t]) => t !== DAY));
    }
  }
  return out;
}

/** Can two rules be on at the same time? Two events only when they are the same event; an event and a clock are never judged to meet. */
function overlapTime(a: Rule, b: Rule): boolean {
  if (a.when.kind === 'EVENT' || b.when.kind === 'EVENT') return a.when.kind === 'EVENT' && b.when.kind === 'EVENT' && a.when.event === b.when.event && a.when.threshold === b.when.threshold;
  const [alo, ahi] = dateRange(a);
  const [blo, bhi] = dateRange(b);
  if (alo > bhi || blo > ahi) return false;
  const mine = spansByWeekday(a);
  const theirs = spansByWeekday(b);
  return [...mine].some(([d, spans]) => cut(spans, theirs.get(d) ?? []) > 0);
}

// ───────────────────────── the context every check shares ─────────────────────────

interface Ctx {
  doc: EngineDocument;
  desk: ConflictDesk;
  today: string;
  agentById: Map<string, ConflictAgent>;
  /** Everyone a rule reaches: named directly, or by a role she holds. */
  reach: Map<string, ConflictAgent[]>;
  direct: Map<string, ConflictAgent[]>;
  ruleById: Map<string, Rule>;
}

function contextOf(doc: EngineDocument, desk: ConflictDesk, today: string): Ctx {
  const agentById = new Map(desk.agents.map((a) => [a.id, a]));
  const reach = new Map<string, ConflictAgent[]>();
  const direct = new Map<string, ConflictAgent[]>();
  for (const r of doc.rules) {
    const mine = doc.assignments.filter((a) => a.ruleId === r.id);
    const named = [...new Set(mine.flatMap((a) => a.userIds))].flatMap((id) => agentById.get(id) ?? []);
    const byRole = desk.agents.filter((a) => mine.some((m) => m.roleIds.some((role) => a.jobRoleIds.includes(role))));
    direct.set(r.id, named);
    reach.set(r.id, [...new Map([...named, ...byRole].map((a) => [a.id, a])).values()]);
  }
  return { doc, desk, today, agentById, reach, direct, ruleById: new Map(doc.rules.map((r) => [r.id, r])) };
}

const R = (r: Rule): string => q(r.nameAr);

function make(code: EngineConflictCode, section: EngineConflictSection, messageAr: string, ruleIds: string[], agents: ConflictAgent[]): EngineConflict {
  const severity = (ENGINE_ERROR_CODES as readonly string[]).includes(code) ? 'ERROR' : 'WARN';
  const names = agents.map((a) => a.nameAr);
  const scope: ConflictScope = agents.length === 0 ? { kind: 'GENERAL' } : agents.length === 1 ? { kind: 'AGENT', agentId: agents[0].id } : { kind: 'AGENTS', agentIds: agents.map((a) => a.id) };
  const scopeAr = agents.length === 0 ? 'عامة' : agents.length === 1 ? `خاصة: ${names[0]}` : `بين ${joinAr(names)}`;
  const prefix = severity === 'ERROR' ? 'ما انحفظ: ' : 'تنبيه: ';
  const ids = [...new Set(ruleIds)].sort();
  const agentIds = agents.map((a) => a.id).sort();
  return { code, severity, section, scope, scopeAr, messageAr: `${prefix}${messageAr}`, ruleIds: ids, agentIds, key: `${code}|${ids.join(',')}|${agentIds.join(',')}` };
}

// ───────────────────────── rule-level checks (no clock needed) ─────────────────────────

function ownChecks(c: Ctx, r: Rule): EngineConflict[] {
  const out: EngineConflict[] = [];
  if (!active(r)) return out;
  const days = weekdaysOf(r);
  const spans = spansOf(r);
  for (const a of c.direct.get(r.id) ?? []) {
    if (a.disabled) out.push(make('ASSIGNEE_DISABLED', 'rules', `${a.nameAr} حسابها موقوف وقاعدتها ${R(r)} معيّنة إلها — فعّلي حسابها أو شيلي القاعدة عنها`, [r.id], [a]));
    if (r.when.kind !== 'SCHEDULE') continue;
    if (![...days].some((d) => !a.restDays.includes(d))) out.push(make('WINDOW_ON_REST_DAY', 'rules', `${a.nameAr} عندها ${R(r)} بأيام هي راحتها (${[...days].map((d) => DAYS_AR[d]).join('، ')}) — حرّكي القاعدة ليوم دوام أو غيّري راحتها`, [r.id], [a]));
    else if (cut(spans, shiftIntervals(a)) === 0) out.push(make('WINDOW_OUTSIDE_SHIFT', 'rules', `${a.nameAr} دوامها ${spanAr(a.workFrom, a.workTo)} و${R(r)} ${spans.map(([f, t]) => spanAr(f, t)).join(' و')} — برّا دوامها كلّه، حرّكي الوقت لجوّا الدوام`, [r.id], [a]));
  }
  // registry-driven: every `textList` parameter of a stack piece keeps its items apart (a source ranked twice, or ranked and left out at once).
  for (const action of r.then) {
    const def = actionByKey(action.action);
    for (const p of def?.params ?? []) {
      if (p.kind !== 'stack') continue;
      const stack = action[p.key] as { pieces: { piece: string; params: Record<string, unknown> }[] } | undefined;
      for (const piece of stack?.pieces ?? []) {
        for (const lp of sortPieceByKey(piece.piece)?.params ?? []) {
          const items = piece.params[lp.key];
          if (lp.kind !== 'textList' || !Array.isArray(items)) continue;
          const other = lp.exclusiveWith ? piece.params[lp.exclusiveWith] : undefined;
          const dup = items.find((x, i) => items.indexOf(x) !== i) ?? (Array.isArray(other) ? items.find((x) => other.includes(x)) : undefined);
          if (dup !== undefined) out.push(make('SOURCE_RANKED_TWICE', 'rules', `${R(r)} بترتّب المصدر ${q(String(dup))} مرتين (أو بترتّبه وبتستثنيه بنفس الوقت) — خلّيه مرة وحدة بالترتيب`, [r.id], []));
        }
      }
    }
  }
  // switches
  for (const action of r.then) {
    if (actionByKey(action.action)?.reason !== 'SWITCHES_RULE') continue;
    const target = c.ruleById.get(String(action.ruleId));
    if (target?.id === r.id) out.push(make('SWITCH_SELF', 'rules', `${R(r)} بتشغّل/بتطفّي نفسها — اختاري قاعدة ثانية للتبديل`, [r.id], []));
    else if (target?.locked || target?.protected) out.push(make('SWITCH_LOCKED_TARGET', 'rules', `${R(r)} بتبدّل ${R(target)} وهاي مقفولة — فكّي القفل أو اختاري قاعدة ثانية`, [r.id, target.id], []));
  }
  return out;
}

const sameAssignees = (c: Ctx, a: Rule, b: Rule): ConflictAgent[] => {
  const ids = new Set((c.reach.get(b.id) ?? []).map((x) => x.id));
  return (c.reach.get(a.id) ?? []).filter((x) => ids.has(x.id));
};

const bucketsOf = (r: Rule): BucketKey[] | null => {
  const names = r.then.flatMap((a) => (a.action === 'PULL' ? (a.buckets as BucketKey[]) : a.action === 'CYCLE' ? slotsOf(a).map((s) => s.bucket) : []));
  return names.length > 0 ? [...new Set(names)] : null;
};

function pairChecks(c: Ctx, rules: readonly Rule[], pendingIds: ReadonlySet<string>): EngineConflict[] {
  const out: EngineConflict[] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const [a, b] = [rules[i], rules[j]];
      const shared = sameAssignees(c, a, b);
      if (shared.length === 0 || !overlapTime(a, b)) continue;
      const together = joinAr(shared.map((x) => x.nameAr));
      if (a.oneOff && b.oneOff && filtersMayMeet(a.filters, b.filters)) {
        out.push(make('ONE_OFFS_OVERLAP', 'rules', `${together} عندها عابرتين بنفس الوقت ونفس النطاق: ${R(a)} و${R(b)} — خلّي وحدة منهم بعد الثانية`, [a.id, b.id], shared));
      }
      for (const [x, y] of [[a, b], [b, a]]) {
        for (const sa of x.then) {
          if (actionByKey(sa.action)?.reason !== 'SWITCHES_RULE') continue;
          const opposite = y.then.some((sb) => actionByKey(sb.action)?.reason === 'SWITCHES_RULE' && sb.ruleId === sa.ruleId && sb.on !== sa.on);
          if (opposite && x.id < y.id) out.push(make('SWITCH_CONTRADICTION', 'rules', `${together}: ${R(x)} و${R(y)} بيبدّلوا نفس القاعدة بعكس بعض بنفس الوقت — خلّي وحدة بس بتبدّلها`, [x.id, y.id], shared));
        }
      }
      for (const [open, other] of [[a, b], [b, a]]) {
        const rb = bucketsOf(open);
        const ob = bucketsOf(other);
        const isOpen = open.when.kind === 'SCHEDULE' && open.when.schedule.kind === 'RECURRING' && !open.end && !open.oneOff;
        if (pendingIds.has(open.id) && isOpen && open.blend === 'REPLACE' && other.blend === 'REPLACE' && rb && ob && rb.join() !== ob.join()) {
          out.push(make('OPEN_ENDED_OVERLAP', 'rules', `${together}: ${R(open)} بتتكرر بلا نهاية وبتبدّل السلال فوق ${R(other)} بنفس الوقت — حطي إلها نهاية أو غيّري وقتها`, [open.id, other.id], shared));
        }
      }
    }
  }
  return out;
}

/** The registry says whether a selection can select nothing; two selections «may meet» unless one is empty or both pin the same fields to different things. */
const filtersMayMeet = (a: Selection | null, b: Selection | null): boolean => !a || !b || JSON.stringify(a) === JSON.stringify(b) || (!selectionEmpty(a) && !selectionEmpty(b));

// ───────────────────────── caps ─────────────────────────

function explicitCaps(r: Rule): Map<string, Quota> {
  const out = new Map<string, Quota>();
  const pulled = bucketsOf(r) ?? [...BUCKET_KEYS];
  const periods = [['perRun', 'RUN'], ['perHour', 'HOUR'], ['perDay', 'DAY'], ['perAgent', 'AGENT'], ['handAtOnce', 'IN_HAND']] as const;
  for (const [key, period] of periods) {
    const v = r.limits[key];
    if (v !== undefined) for (const b of pulled) out.set(`${b}|${period}`, v);
  }
  for (const [b, v] of Object.entries(r.limits.perBucket ?? {})) if (v !== undefined) out.set(`${b}|DAY`, v);
  for (const a of r.then) {
    if (a.action !== 'QUOTA') continue;
    for (const b of a.bucket ? [a.bucket as BucketKey] : pulled) out.set(`${b}|${a.per === EVERY_PERIOD ? everyKey(Number(a.everyMinutes)) : String(a.per)}`, a.limit as Quota);
  }
  return out;
}

/** Order-dependent pairs only: two ADDs (a sum) or two RESTRICTs (a minimum) give the same answer in either order, so they cannot contradict. */
function capsContradict(a: Rule, b: Rule): { bucket: BucketKey; period: string; x: Quota; y: Quota } | null {
  if (a.blend === b.blend && (a.blend === 'ADD' || a.blend === 'RESTRICT')) return null;
  const [ca, cb] = [explicitCaps(a), explicitCaps(b)];
  for (const [key, x] of ca) {
    const y = cb.get(key);
    if (y !== undefined && y !== x) {
      const [bucket, period] = key.split('|');
      return { bucket: bucket as BucketKey, period, x, y };
    }
  }
  return null;
}

const PERIOD_AR: Record<string, string> = { RUN: 'بالتشغيلة', HOUR: 'بالساعة', DAY: 'باليوم', AGENT: 'للموظفة', IN_HAND: 'بإيدها' };
const quotaAr = (v: Quota): string => (v === 'UNLIMITED' ? 'بلا حد' : String(v));

// ───────────────────────── segments: caps, coverage, bucket pulled by nobody ─────────────────────────

function gridChecks(c: Ctx, input: { base: ConflictBase; queue: QueueFacts; runs: CheckState['runs']; instant: Date }, rules: readonly Rule[]): EngineConflict[] {
  const out: EngineConflict[] = [];
  const segs = evaluateGrid({ document: c.doc, agents: c.desk.agents, base: input.base, queue: input.queue, runs: input.runs, instant: input.instant, timezone: c.desk.timezone });
  const { planRank } = planRanksOf(c.doc);
  const seen = new Set<string>();
  for (const s of segs) {
    if (!s.working) continue;
    const applied = s.resolved.why.filter((w) => w.code === 'APPLIED').flatMap((w) => c.ruleById.get(w.ruleId) ?? []);
    for (let i = 0; i < applied.length; i++) {
      for (let j = i + 1; j < applied.length; j++) {
        const [a, b] = [applied[i], applied[j]].sort((x, y) => (x.id < y.id ? -1 : 1));
        const key = `${s.agentId}|${a.id}|${b.id}`;
        if (seen.has(key) || !precedenceTie(a, planRank.get(a.id) ?? Infinity, b, planRank.get(b.id) ?? Infinity)) continue;
        const clash = capsContradict(a, b);
        if (!clash) continue;
        seen.add(key);
        const who = c.agentById.get(s.agentId);
        if (!who) continue;
        out.push(
          make(
            'CAPS_CONTRADICT',
            'rules',
            `${who.nameAr} عندها ${R(a)} و${R(b)} ${dayAr(s.weekday, s.date)} ${spanAr(s.from, s.to)} بنفس القوة وكل وحدة بتحدّد حصة ${q(bucketByKey(clash.bucket)?.labelAr ?? clash.bucket)} (${PERIOD_AR[clash.period] ?? clash.period}) برقم غير التاني (${quotaAr(clash.x)} و${quotaAr(clash.y)}) — رتّبيهم بالخطة أو فرّقي وقتهم`,
            [a.id, b.id],
            [who]
          )
        );
      }
    }
  }
  if (rules.length === 0) return out;

  // The base's own answer per girl: a gap that the base already has is not the engine's doing.
  const m0 = momentOf(input.instant, c.desk.timezone);
  const off = { ...c.doc, enabled: false };
  const baseOf = new Map(
    c.desk.agents.map((a) => [a.id, resolve({ document: off, base: input.base, queue: input.queue }, agentContextOf(a, true), m0)])
  );
  const byDay = new Map<number, Segment[]>();
  for (const s of segs) if (s.working) byDay.set(s.dayIndex, [...(byDay.get(s.dayIndex) ?? []), s]);
  const gaps = new Map<string, { s: Segment; to: number; blame: Set<string>; count: number }>();
  const watch: BucketKey[] = [...new Set<BucketKey>(['NEW', ...input.base.buckets])];
  for (const [day, list] of byDay) {
    const points = [...new Set(list.flatMap((s) => [s.from, s.to]))].sort((x, y) => x - y);
    for (let i = 0; i + 1 < points.length; i++) {
      const at = points[i];
      const here = list.filter((s) => s.from <= at && at < s.to);
      if (here.length === 0) continue;
      for (const b of watch) {
        const base = here.some((s) => baseOf.get(s.agentId)?.buckets.includes(b) && baseOf.get(s.agentId)?.quotaLeft[b] !== 0);
        const now = here.some((s) => s.resolved.buckets.includes(b) && (b !== 'NEW' || s.resolved.quotaLeft[b] !== 0));
        if (!base || now) continue;
        const key = b;
        const prev = gaps.get(key);
        const blame = new Set(here.flatMap((s) => s.resolved.why.filter((w) => w.code === 'APPLIED').map((w) => w.ruleId)));
        if (prev && prev.s.dayIndex === day && prev.to === at) prev.to = points[i + 1];
        else if (!prev) gaps.set(key, { s: { ...here[0], from: at, dayIndex: day }, to: points[i + 1], blame, count: 1 });
        else prev.count += 1;
      }
    }
  }
  for (const [b, g] of gaps) {
    const blamed = [...g.blame].flatMap((id) => c.ruleById.get(id) ?? []).slice(0, 2);
    const label = q(bucketByKey(b)?.labelAr ?? b);
    const who = blamed.length > 0 ? ` — ${joinAr(blamed.map(R))} هي اللي بتسكّرها` : '';
    const more = g.count > 1 ? ` (ومثلها ${g.count - 1} مرة بالأسبوع)` : '';
    const when = `${dayAr(g.s.weekday, g.s.date)} ${spanAr(g.s.from, g.to)}`;
    out.push(
      b === 'NEW'
        ? make('COVERAGE_GAP', 'coverage', `${when} بوقت دوام ما في ولا موظفة بتسحب ${label} وإلها حصة باقية${who}${more} — خلّي وحدة منهم على ${label} بهالوقت`, blamed.map((r) => r.id), [])
        : make('BUCKET_UNPULLED', 'coverage', `${when} بوقت دوام ما حدا بيسحب من ${label}${who}${more} — خلّي وحدة منهم تسحب منها بهالوقت`, blamed.map((r) => r.id), [])
    );
  }
  return out;
}

// ───────────────────────── filters that select nothing (the registry's domains) ─────────────────────────

interface Bound {
  lo: number;
  loX: boolean;
  hi: number;
  hiX: boolean;
}
const isCond = (i: Selection['items'][number]): i is Extract<Selection['items'][number], { field: string }> => 'field' in i;

function boundOf(field: string, operator: string, value: unknown): Bound | null {
  const f = fieldByKey(field);
  if (!f || f.reason.domain !== 'range') return null;
  const b: Bound = { lo: f.reason.min ?? -Infinity, loX: false, hi: f.reason.max ?? Infinity, hiX: false };
  const n = typeof value === 'number' ? value : NaN;
  switch (operator) {
    case 'gt':
    case 'olderThan':
      return { ...b, lo: Math.max(b.lo, n), loX: true };
    case 'gte':
      return { ...b, lo: Math.max(b.lo, n) };
    case 'lt':
    case 'newerThan':
      return { ...b, hi: Math.min(b.hi, n), hiX: true };
    case 'lte':
      return { ...b, hi: Math.min(b.hi, n) };
    case 'is':
      return { ...b, lo: Math.max(b.lo, n), hi: Math.min(b.hi, n) };
    case 'between':
      return Array.isArray(value) ? { ...b, lo: Math.max(b.lo, Number(value[0])), hi: Math.min(b.hi, Number(value[1])) } : null;
    default:
      return null;
  }
}
const boundEmpty = (b: Bound): boolean => b.lo > b.hi || (b.lo === b.hi && (b.loX || b.hiX));

/** True when the selection cannot select any order: a range outside the field's domain, two ranges of one field that do not meet, or one field pinned to two values. */
export function selectionEmpty(sel: Selection): boolean {
  const empties = sel.items.map((i) => {
    if (!isCond(i)) return selectionEmpty(i);
    const b = boundOf(i.field, i.operator, i.value);
    return !!b && boundEmpty(b);
  });
  if (sel.op === 'OR') return empties.every(Boolean);
  if (empties.some(Boolean)) return true;
  const per = new Map<string, Bound>();
  const pinned = new Map<string, unknown>();
  for (const i of sel.items) {
    if (!isCond(i)) continue;
    const b = boundOf(i.field, i.operator, i.value);
    const p = per.get(i.field);
    if (b) per.set(i.field, p ? { lo: Math.max(p.lo, b.lo), loX: p.loX || b.loX, hi: Math.min(p.hi, b.hi), hiX: p.hiX || b.hiX } : b);
    if (i.operator === 'is' && pinned.has(i.field) && pinned.get(i.field) !== i.value) return true;
    if (i.operator === 'is') pinned.set(i.field, i.value);
  }
  return [...per.values()].some(boundEmpty);
}

/**
 * MAT-1: a condition on a fact the baskets the rule pulls from do not carry («دقائق من الإلغاء» on the new basket — a live order was never cancelled) can never hold:
 * the filter selects nothing. Said in plain Arabic, naming the field and the baskets, instead of leaving a rule that silently pulls nothing.
 */
function unavailableFacts(r: Rule): string[] {
  const pulled = bucketsOf(r);
  if (!r.filters || !pulled || pulled.length === 0) return [];
  const sentences: string[] = [];
  for (const cond of mustHold(r.filters)) {
    const field = fieldByKey(cond.field);
    if (!field?.availableIn || pulled.some((b) => field.availableIn?.includes(b))) continue;
    const where = field.availableIn.map((b) => bucketByKey(b)?.labelAr ?? b).join(' و');
    const from = pulled.map((b) => bucketByKey(b)?.labelAr ?? b).join(' و');
    sentences.push(`شرط ${R(r)} بيسأل عن «${field.labelAr}» وهاي المعلومة غير متاحة بسلال «${from}» (موجودة بس بـ«${where}») — الشرط ما رح يطابق ولا طلب`);
  }
  return sentences;
}

const onlyOrderFields = (s: Selection): boolean => s.items.every((i) => (isCond(i) ? fieldByKey(i.field)?.noun === 'ORDER' : onlyOrderFields(i)));

// ───────────────────────── «طازج» (M13) ─────────────────────────

/** The conditions every one of which must hold: an AND's items, nested ANDs flattened. An OR says nothing sure, so it gives none. */
const mustHold = (sel: Selection): Extract<Selection['items'][number], { field: string }>[] =>
  sel.op === 'OR' ? [] : sel.items.flatMap((i) => (isCond(i) ? [i] : mustHold(i)));

/** A comparison that is true only for a count of one or more. */
function needsSome(operator: string, value: unknown): boolean {
  const n = typeof value === 'number' ? value : Array.isArray(value) ? Number(value[0]) : NaN;
  if (!Number.isFinite(n)) return false;
  return operator === 'gt' ? n >= 0 : operator === 'gte' || operator === 'is' ? n >= 1 : operator === 'between' ? n >= 1 : false;
}

/**
 * «طازج» = NEW and never pulled (`fresh-order.ts`), so only the «الجديد» basket can hold a fresh order. A rule that insists on one where there can be none
 * selects nothing; it is said in the rule's own words, with the basket named.
 */
function freshNeverMatches(r: Rule): string | null {
  if (!r.filters) return null;
  const pulled = bucketsOf(r);
  for (const c of mustHold(r.filters)) {
    if (c.field === 'order.isFresh' && c.operator === 'is' && c.value === true && pulled && !pulled.includes('NEW')) {
      return `${R(r)} بتشترط «طلب طازج» وهي بتسحب من ${joinAr(pulled.map((b) => q(bucketByKey(b)?.labelAr ?? b)))} بس — الطازج ما بيكون إلا بسلة «الجديد»، فشرطها ما بيطابق ولا طلب. ضيفي «الجديد» للسلال أو شيلي الشرط`;
    }
    const m = /^bucket\.([A-Z_]+)\.freshCount$/.exec(c.field);
    if (m && m[1] !== 'NEW' && needsSome(c.operator, c.value)) {
      return `${R(r)} بتشترط وجود طازج بسلة ${q(bucketByKey(m[1] as BucketKey)?.labelAr ?? m[1])} — هاي السلة ما فيها طازج أبداً (الطازج بس بسلة «الجديد»)، فشرطها ما بيتحقق. اختاري سلة «الجديد»`;
    }
  }
  return null;
}

// ───────────────────────── warnings ─────────────────────────

function warnings(c: Ctx, rules: readonly Rule[], base: ConflictBase, facts: EngineFacts | undefined): EngineConflict[] {
  const out: EngineConflict[] = [];
  const pace = base.pullsPerHour;
  for (const r of rules) {
    const who = (c.reach.get(r.id) ?? []).filter((a) => !a.disabled);
    if (who.length === 0) out.push(make('RULE_BINDS_NOBODY', 'rules', `${R(r)} ما بتخصّ ولا موظفة شغّالة — عيّنيها لموظفة أو دور فيه موظفات`, [r.id], []));
    if (r.filters && selectionEmpty(r.filters)) out.push(make('FILTER_EMPTY', 'filters', `شرط ${R(r)} ما بيختار ولا طلب أبداً (النطاقات ما بتلتقي) — عدّلي الأرقام`, [r.id], []));
    for (const sentence of unavailableFacts(r)) out.push(make('FILTER_EMPTY', 'filters', sentence, [r.id], []));
    const freshSaid = freshNeverMatches(r);
    if (freshSaid) out.push(make('FILTER_EMPTY', 'filters', freshSaid, [r.id], []));
    if (pace !== undefined) {
      const caps = [...explicitCaps(r)].map(([k, v]) => [k.split('|')[1], v] as const);
      const spans = spansOf(r);
      for (const a of who) {
        const shiftMin = shiftIntervals(a).reduce((n, [f, t]) => n + t - f, 0);
        const capacity = Math.floor((shiftMin / 60) * pace);
        const windowCapacity = Math.floor((cut(spans, shiftIntervals(a)) / 60) * pace);
        const seen = new Set<string>();
        for (const [period, v] of caps) {
          if (typeof v !== 'number' || seen.has(period)) continue;
          seen.add(period);
          const every = everyMinutesOf(period);
          if (every !== null && v > (pace * every) / 60) out.push(make('QUOTA_NEVER_MET', 'quota', `حصة ${R(r)} ${v} كل ${every} دقيقة ومعدّل السحب عنّا ${pace} بالساعة (${Math.floor((pace * every) / 60)} بهالفترة) — ${a.nameAr} ما رح توصلها`, [r.id], [a]));
          else if (period === 'HOUR' ? v > pace : false) out.push(make('QUOTA_NEVER_MET', 'quota', `حصة ${R(r)} ${v} بالساعة ومعدّل السحب عنّا ${pace} بالساعة — ${a.nameAr} ما رح توصلها`, [r.id], [a]));
          else if ((period === 'DAY' || period === 'AGENT') && v > capacity) out.push(make('QUOTA_OVER_CAPACITY', 'quota', `حصة ${R(r)} ${v} و${a.nameAr} دوامها ${Math.round(shiftMin / 60)} ساعات بسعة ${capacity} طلب بس (${pace} بالساعة) — نزّلي الحصة أو طوّلي الدوام`, [r.id], [a]));
          else if ((period === 'DAY' || period === 'AGENT' || period === 'RUN') && v > windowCapacity) out.push(make('QUOTA_NEVER_MET', 'quota', `حصة ${R(r)} ${v} بس وقت القاعدة جوّا دوام ${a.nameAr} بيكفّي ${windowCapacity} طلب بس — وسّعي الوقت أو نزّلي الحصة`, [r.id], [a]));
        }
      }
    }
    out.push(...peerChecks(c, r));
    if (r.limits.count !== undefined && facts?.orders && (!r.filters || onlyOrderFields(r.filters))) {
      const pulled = bucketsOf(r);
      const matching = facts.orders.filter((o) => (!pulled || pulled.includes(o.bucket)) && (!r.filters || matches(r.filters, { order: o }))).length;
      if (r.limits.count > matching) out.push(make('COUNT_EXCEEDS_MATCHING', 'quota', `${R(r)} عددها ${r.limits.count} وبالطابور هلق ${matching} طلب بس بيطابق شرطها — العدد أكبر من المتوفر`, [r.id], []));
    }
  }
  return out;
}

/** Does a rule hold a number she can run out of: a quota, a limit per period or per bucket? */
const hasLimit = (r: Rule): boolean =>
  (['perRun', 'perHour', 'perDay', 'perAgent', 'handAtOnce'] as const).some((k) => typeof r.limits[k] === 'number') ||
  Object.values(r.limits.perBucket ?? {}).some((v) => typeof v === 'number') ||
  r.then.some((a) => a.action === 'QUOTA' && typeof a.limit === 'number');

/** MAT-2 (M5): a rule that watches colleagues must name girls the desk has, and an event «a colleague finished her quota» needs at least one of them to HAVE a quota. */
function peerChecks(c: Ctx, r: Rule): EngineConflict[] {
  const out: EngineConflict[] = [];
  const selectors = selectorsOfRule(r);
  if (selectors.length === 0) return out;
  const known = new Set(c.desk.agents.map((a) => a.id));
  const unknown = [...new Set(selectors.flatMap((s) => s.userIds))].filter((id) => !known.has(id));
  const roleless = [...new Set(selectors.flatMap((s) => s.roleIds))].filter((role) => !c.desk.agents.some((a) => a.jobRoleIds.includes(role)));
  if (unknown.length > 0 || roleless.length > 0) out.push(make('FILTER_EMPTY', 'filters', `${R(r)} بتراقب ${unknown.length > 0 ? `${unknown.length} موظفة مش عالمكتب` : ''}${unknown.length > 0 && roleless.length > 0 ? ' و' : ''}${roleless.length > 0 ? `${roleless.length} دور ما فيه ولا موظفة` : ''} — صحّحي الاختيار`, [r.id], []));
  if (r.when.kind === 'EVENT' && r.when.watch) {
    const watch = r.when.watch;
    const watched = c.desk.agents.filter((a) => !a.disabled && (watch.userIds.includes(a.id) || a.jobRoleIds.some((role) => watch.roleIds.includes(role))));
    const limited = watched.some((a) => c.doc.rules.some((x) => active(x) && hasLimit(x) && (c.reach.get(x.id) ?? []).some((who) => who.id === a.id)));
    if (watched.length > 0 && !limited) out.push(make('QUOTA_NEVER_MET', 'quota', `${R(r)} بتنطلق لما وحدة من الزميلات المحدّدات تخلّص حصتها، بس ولا وحدة منهن إلها حصة — ما رح تنطلق أبداً`, [r.id], []));
  }
  return out;
}

// ───────────────────────── «نقل بين السلال» (RE5b-3) ─────────────────────────

// ───────────────────────── the other triggers (P1) ─────────────────────────

/**
 * A rule of «لما يدخل طلب» or «كل فترة» tells whoever it is assigned to (its audience): with nobody assigned, or with nobody working among them, it speaks to no one. Said as a
 * warning, like `RULE_BINDS_NOBODY` for a pull rule. Whatever the rule's conditions read is checked by the document door (`readTrigger`), so only the audience is left here.
 */
function triggerChecks(c: Ctx, rules: readonly Rule[]): EngineConflict[] {
  const out: EngineConflict[] = [];
  for (const r of rules) {
    if (!r.enabled || r.locked || triggerOf(r) === 'PULL') continue;
    // A store-wide setting (the list policy) speaks to nobody, so it needs nobody assigned.
    // Same for the verdict of the duplicates; an ALERT «لمشرفي التأكيد» finds its people by the permission, so it needs nobody assigned either.
    if (r.then.every((a) => actionByKey(a.action)?.noAudience || (a.action === 'ALERT' && a.toSupervisors === true))) continue;
    const given = c.doc.assignments.filter((a) => a.ruleId === r.id);
    const heard = given.some((a) => a.userIds.some((id) => c.desk.agents.some((x) => x.id === id && !x.disabled)) || a.roleIds.some((role) => c.desk.agents.some((x) => !x.disabled && x.jobRoleIds.includes(role))));
    if (!heard) out.push(make('TRIGGER_NO_AUDIENCE', 'rules', `${R(r)} («${TRIGGER_AR[triggerOf(r)]}») ما بتوصل لحدا — عيّنيها لموظفة أو دور فيه موظفات`, [r.id], []));
  }
  return out;
}

/**
 * P2 — the cycle's own checks. A lane whose condition can never hold (its ranges do not meet, or it asks about something its basket does not carry) gives nothing, so the cycle
 * passes it over every time: said as a warning, naming the lane. Two cycles of the same strength that reach the same girl at the same time cannot both deal — only the id would
 * choose between them — so that is refused, like two one-offs over the same scope.
 */
function cycleChecks(c: Ctx, rules: readonly Rule[]): EngineConflict[] {
  const out: EngineConflict[] = [];
  const cycles = rules.filter((r) => r.then.some((a) => a.action === 'CYCLE'));
  for (const r of cycles) {
    for (const action of r.then.filter((a) => a.action === 'CYCLE')) {
      for (const slot of slotsOf(action)) {
        if (!slot.filter) continue;
        const bucketAr = bucketByKey(slot.bucket)?.labelAr ?? slot.bucket;
        if (selectionEmpty(slot.filter)) out.push(make('CYCLE_LANE_EMPTY', 'filters', `المسار «${slot.nameAr}» بـ${R(r)}: شرطه ما بيختار ولا طلب أبداً (النطاقات ما بتلتقي) — الدورة رح تتخطّاه كل مرة`, [r.id], []));
        for (const cond of mustHold(slot.filter)) {
          const field = fieldByKey(cond.field);
          if (field?.availableIn && !field.availableIn.includes(slot.bucket)) out.push(make('CYCLE_LANE_EMPTY', 'filters', `المسار «${slot.nameAr}» بـ${R(r)} بيسأل عن «${field.labelAr}» وهاي المعلومة غير متاحة بسلة «${bucketAr}» — الدورة رح تتخطّاه كل مرة`, [r.id], []));
        }
      }
    }
  }
  const ranks = planRanksOf(c.doc);
  for (let i = 0; i < cycles.length; i++) {
    for (let j = i + 1; j < cycles.length; j++) {
      const [a, b] = [cycles[i], cycles[j]];
      const shared = sameAssignees(c, a, b);
      if (shared.length === 0 || !overlapTime(a, b)) continue;
      if (!precedenceTie(a, ranks.planRank.get(a.id) ?? Infinity, b, ranks.planRank.get(b.id) ?? Infinity)) continue;
      out.push(make('CYCLE_TWO_AT_ONCE', 'rules', `${joinAr(shared.map((x) => x.nameAr))} عندها دورتين بنفس القوة بنفس الوقت: ${R(a)} و${R(b)} — خلّي وحدة أقوى (بالخطة أو بشرط أكتر) أو بوقت ثاني`, [a.id, b.id], shared));
    }
  }
  return out;
}

/**
 * P3 — the list policy is ONE setting per store: two enabled rules that carry different numbers (or two at all, with different ones) cannot both be the owner's word, and the
 * job would have to guess. Said as an error naming both, so the save is locked until one of them is switched off or made equal.
 */
function policyChecks(rules: readonly Rule[]): EngineConflict[] {
  const out: EngineConflict[] = [];
  const holders = rules.filter((r) => r.enabled && !r.locked && triggerOf(r) === 'PERIODIC' && r.then.some((a) => a.action === 'LIST_POLICY'));
  const numbers = (r: Rule) => JSON.stringify(r.then.filter((a) => a.action === 'LIST_POLICY').map((a) => [a.expireDays, a.idleShifts]));
  for (let i = 0; i < holders.length; i++) {
    for (let j = i + 1; j < holders.length; j++) {
      const [a, b] = [holders[i], holders[j]];
      if (numbers(a) !== numbers(b)) out.push(make('LIST_POLICY_TWICE', 'rules', `${R(a)} و${R(b)} كل وحدة بتحدّد سياسة قوايم الاسترجاع بأرقام مختلفة — طفّي وحدة منهم أو خلّي أرقامهم نفس بعض`, [a.id, b.id], []));
    }
  }
  return out;
}

/**
 * P4 — the duplicates rules. The window is ONE setting per store (two enabled rules with different hours cannot both be the owner's word); it is read BEFORE the twins are found, so a
 * rule that sets it by what the twins look like could never fire; and two rules that hold exactly the same conditions yet give different verdicts would always both fire — only the id would choose.
 */
function duplicatesChecks(rules: readonly Rule[]): EngineConflict[] {
  const out: EngineConflict[] = [];
  const live = rules.filter((r) => r.enabled && !r.locked && triggerOf(r) === 'INTAKE');
  const windows = live.filter((r) => r.then.some((a) => a.action === 'DUPLICATE_WINDOW'));
  const hours = (r: Rule) => JSON.stringify(r.then.filter((a) => a.action === 'DUPLICATE_WINDOW').map((a) => a.hours ?? null));
  for (const r of windows) {
    if (readsTwin(r.filters)) out.push(make('DUPLICATE_WINDOW_READS_TWIN', 'rules', `${R(r)} بتحدّد مدة البحث عن المكرر بشرط على الطلب السابق، بس المدة بتنقرا قبل ما نلاقي الطلب السابق — شيل الشرط`, [r.id], []));
  }
  for (let i = 0; i < windows.length; i++) {
    for (let j = i + 1; j < windows.length; j++) {
      const [a, b] = [windows[i], windows[j]];
      if (hours(a) !== hours(b)) out.push(make('DUPLICATE_WINDOW_TWICE', 'rules', `${R(a)} و${R(b)} كل وحدة بتحدّد مدة بحث مختلفة عن المكرر — طفّي وحدة منهم أو خلّي مدتهم نفس بعض`, [a.id, b.id], []));
    }
  }
  const deciders = live.filter((r) => r.then.some((a) => a.action === 'DUPLICATE'));
  const verdicts = (r: Rule) => JSON.stringify(r.then.filter((a) => a.action === 'DUPLICATE').map((a) => a.verdict));
  const sameWhen = (r: Rule) => JSON.stringify([r.filters, r.when]);
  for (let i = 0; i < deciders.length; i++) {
    for (let j = i + 1; j < deciders.length; j++) {
      const [a, b] = [deciders[i], deciders[j]];
      if (sameWhen(a) === sameWhen(b) && verdicts(a) !== verdicts(b)) out.push(make('DUPLICATE_VERDICTS_CLASH', 'rules', `${R(a)} و${R(b)} نفس الشرط ونفس الوقت بس كل وحدة بتعطي قرار مختلف للمكرر — غيّر الشرط أو طفّي وحدة`, [a.id, b.id], []));
    }
  }
  return out;
}

// ───────────────────────── the judge ─────────────────────────

/**
 * ALL the conflicts of a state, ERRORs first. `state` = saved + pending; the unsaved form goes in `pending`. `facts` is optional: the queue (default: one new order,
 * so «لما يفضى الجديد» does not fire) and the orders' own facts, for the count warning. The 7-day horizon starts at `instant`.
 */
export function findEngineConflicts(state: CheckState, desk: ConflictDesk, base: ConflictBase, facts: EngineFacts | undefined, instant: Date): EngineConflict[] {
  const merged = mergePending(state);
  const checked = validateEngineDocument(merged);
  if (!checked.ok) return [make('INVALID_DOCUMENT', 'rules', `${checked.errorAr}`, [], [])];
  const today = momentOf(instant, desk.timezone).date;
  const pendingIds = new Set([...(state.pending?.rules ?? []).map((r) => r.id), ...(state.touched ?? [])]);
  const out: EngineConflict[] = [];
  for (const r of merged.rules) {
    if (!pendingIds.has(r.id)) continue;
    const s = isSchedule(r);
    const past = s?.kind === 'ONCE' ? s.date : s?.kind === 'RANGE' ? s.to : r.end?.at;
    if (r.enabled && r.endedAt === undefined && past !== undefined && expired(r, today)) out.push(make('PAST_DATE', 'rules', `${R(r)} تاريخها (${past}) فات — اختاري تاريخ من اليوم وطالع`, [r.id], []));
  }
  const live = merged.rules.filter((r) => !expired(r, today));
  const liveIds = new Set(live.map((r) => r.id));
  const doc: EngineDocument = { ...merged, enabled: true, rules: live, assignments: merged.assignments.filter((a) => liveIds.has(a.ruleId)) };
  const c = contextOf(doc, desk, today);
  const on = live.filter(active);
  for (const r of on) out.push(...ownChecks(c, r));
  out.push(...pairChecks(c, on, pendingIds));
  out.push(...gridChecks(c, { base, queue: facts?.queue ?? NEUTRAL_QUEUE, runs: state.runs, instant }, on));
  out.push(...warnings(c, on, base, facts));
  out.push(...triggerChecks(c, live));
  out.push(...cycleChecks(c, on));
  out.push(...policyChecks(live));
  out.push(...duplicatesChecks(live));
  const unique = new Map(out.map((x) => [x.key, x]));
  return [...unique.values()].sort((a, b) => Number(b.severity === 'ERROR') - Number(a.severity === 'ERROR'));
}
