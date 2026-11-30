import { zonedParts } from '../business-calendar';
import type { ConfirmationRuleNumbers } from '../confirmation-rule-settings';
import { CONFIRMATION_RULE_KINDS, ruleAudience, validateConfirmationRuleRow, type ConfirmationRuleRow, type ValidRule } from '../confirmation-rules';
import { db } from '../db';
import { CHANNEL_KIND_AR } from '../order-channel-kinds';
import { withRoleBook } from '../store-roles';
import { hhmmToMinutes } from '../work-hours';
import { forcedSlots, type CenterAgent, type RoutingWindow } from './conflicts';
import { CENTER_RANGES, type CenterSettings, type NoAnswerPlan, type PlanAttempt } from './settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT THE RULES CENTRE SHOWS BESIDE THE RULES (stage 5). Read only: who is on duty today (the attendance marks and the job
 * roles' weekly schedule — the only shift source, #503), the «today» table of the forced hours, and today's live no-answer
 * schedule written as a plan so the owner starts from it rather than from an empty list. The engine that ACTS on any of it is
 * the pull's (stage 2); nothing here deals an order.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface DeskDay {
  /** Pressed «بداية الدوام» today (the store's day) and has not ended it since. */
  checkedIn: Set<string>;
  /** Today's lines of the weekly schedule, per person. */
  shifts: Map<string, { roleName: string; from: string; to: string }[]>;
  /** The running job roles each person holds in this store. */
  roles: Map<string, string[]>;
}

interface DayCountry {
  timezone: string;
}

const dayKey = (at: Date, timezone: string) => {
  const p = zonedParts(at, timezone);
  return `${p.year}-${p.month}-${p.day}`;
};

export async function readDeskDay(ask: { companyId: string; storeId: string; userIds: readonly string[]; country: DayCountry; now: Date }): Promise<DeskDay> {
  const out: DeskDay = { checkedIn: new Set(), shifts: new Map(), roles: new Map() };
  if (ask.userIds.length === 0) return out;
  const ids = [...ask.userIds];
  const [marks, jobRoles] = await Promise.all([
    db.attendanceMark.findMany({
      // A local day is never longer than this; the exact day is asked below.
      where: { companyId: ask.companyId, userId: { in: ids }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(ask.now.getTime() - 26 * 3_600_000), lte: ask.now } },
      orderBy: { at: 'asc' },
      select: { userId: true, kind: true, at: true },
    }),
    db.confirmationJobRole.findMany({
      where: { companyId: ask.companyId, storeId: ask.storeId, isActive: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: { name: true, members: { select: { userId: true } }, shifts: { select: { userId: true, weekday: true, hoursFrom: true, hoursTo: true } } },
    }),
  ]);
  const today = dayKey(ask.now, ask.country.timezone);
  const last = new Map<string, string>();
  for (const m of marks) if (dayKey(m.at, ask.country.timezone) === today) last.set(m.userId, m.kind);
  for (const [userId, kind] of last) if (kind === 'CHECK_IN') out.checkedIn.add(userId);
  const weekday = zonedParts(ask.now, ask.country.timezone).weekday;
  for (const role of jobRoles) {
    for (const m of role.members) out.roles.set(m.userId, [...(out.roles.get(m.userId) ?? []), role.name]);
    for (const s of role.shifts) {
      if (s.weekday !== weekday) continue;
      out.shifts.set(s.userId, [...(out.shifts.get(s.userId) ?? []), { roleName: role.name, from: s.hoursFrom, to: s.hoursTo }]);
    }
  }
  for (const list of out.shifts.values()) list.sort((a, b) => a.from.localeCompare(b.from));
  return out;
}

/* ── the special rules that name new orders ── */

/** The words of a routing rule's scope; the ids stay ids until named here. */
export interface RoutingNames {
  store: (id: string) => string | null;
  product: (id: string) => string | null;
}

const DAY_END = 24 * 60;

/**
 * THE HOUR WINDOWS IN WHICH ONE ROUTING RULE NAMES THE NEW ORDERS OF `storeId`, as the conflict check reads them — nothing
 * for a rule of another store, of retries only, stopped or ended. Its people are asked of the engine's own `ruleAudience` at
 * the window's start today (the schedule of the job roles decides who is left out then).
 */
export function routingWindowsOf(rule: ValidRule, ask: { storeId: string; now: Date; timezone: string; names: RoutingNames }): RoutingWindow[] {
  if (rule.kind !== 'ROUTING' || !rule.isActive || (rule.storeId !== null && rule.storeId !== ask.storeId)) return [];
  if (rule.phase !== null && rule.phase !== 'NEW') return [];
  if (rule.effectiveTo && rule.effectiveTo.getTime() <= ask.now.getTime()) return [];
  const from = rule.hoursFrom === null ? 0 : hhmmToMinutes(rule.hoursFrom);
  const to = rule.hoursTo === null ? DAY_END : hhmmToMinutes(rule.hoursTo);
  if (from === null || to === null) return [];
  const pieces: [number, number][] = from < to ? [[from, to]] : [[from, DAY_END], [0, to]];
  const scope = [
    rule.storeId ? `بمتجر ${ask.names.store(rule.storeId) ?? ''}`.trim() : 'بكل المتاجر',
    rule.productId ? `لمنتج ${ask.names.product(rule.productId) ?? ''}`.trim() : null,
    rule.channelKind ? `من مصدر ${CHANNEL_KIND_AR[rule.channelKind] ?? rule.channelKind}` : null,
  ].filter(Boolean).join('، ');
  const p = zonedParts(ask.now, ask.timezone);
  const midnight = ask.now.getTime() - (p.hour * 60 + p.minute) * 60_000;
  return pieces
    .filter(([a, b]) => a < b)
    .map(([a, b]) => {
      const audience = ruleAudience(rule, new Date(midnight + a * 60_000), ask.timezone);
      return { ruleName: rule.name, scopeWordsAr: scope, from: a, to: b, people: audience.people, excluded: [...audience.excluded] };
    });
}

/** Names for the scope words, this company's only. */
export async function routingNames(companyId: string, productIds: readonly string[]): Promise<RoutingNames> {
  const [stores, products] = await Promise.all([
    db.store.findMany({ where: { companyId }, select: { id: true, name: true } }),
    productIds.length ? db.product.findMany({ where: { companyId, id: { in: [...productIds] } }, select: { id: true, name: true } }) : [],
  ]);
  const storeOf = new Map(stores.map((s) => [s.id, s.name]));
  const productOf = new Map(products.map((x) => [x.id, x.name]));
  return { store: (id) => storeOf.get(id) ?? null, product: (id) => productOf.get(id) ?? null };
}

/**
 * Every routing window of the store's running rules. THROWS on a failed read: a save must not pass because the rules it has
 * to be judged against could not be read.
 */
export async function readRoutingWindows(ask: { companyId: string; storeId: string; now: Date; timezone: string }): Promise<RoutingWindow[]> {
  const rows = await db.confirmationRule.findMany({
    where: { companyId: ask.companyId, kind: { in: [...CONFIRMATION_RULE_KINDS] }, isActive: true, OR: [{ storeId: null }, { storeId: ask.storeId }] },
    take: 200,
    select: {
      id: true, companyId: true, storeId: true, name: true, kind: true, userIds: true, productId: true, channelKind: true, phase: true,
      hoursFrom: true, hoursTo: true, effectiveFrom: true, effectiveTo: true, isActive: true, payload: true, createdAt: true,
      jobRoleIds: true, excludeShiftRoleIds: true,
    },
  });
  const routing = rows.filter((row) => row.kind === 'ROUTING');
  if (routing.length === 0) return [];
  const valid = (await withRoleBook(db, ask.companyId, routing as unknown as ConfirmationRuleRow[])).flatMap((row) => {
    const checked = validateConfirmationRuleRow(row);
    return checked.ok ? [checked.rule] : [];
  });
  if (valid.length === 0) return [];
  const names = await routingNames(ask.companyId, valid.flatMap((r) => (r.productId ? [r.productId] : [])));
  return valid.flatMap((rule) => routingWindowsOf(rule, { ...ask, names }));
}

/* ── since when the mode in force ── */

const MODE_ACTIONS = ['CONFIRMATION_MODE_SWITCHED', 'CONFIRMATION_CENTER_CHANGED', 'CONFIRMATION_CENTER_REVERTED'];

/** When the mode now in force began, from the store's audit rows; null = never switched (or not readable). */
export async function readModeSince(companyId: string, storeId: string, mode: string, now: Date): Promise<string | null> {
  const rows = await db.auditLog.findMany({
    where: { companyId, entity: 'Store', entityId: storeId, action: { in: MODE_ACTIONS } },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { newData: true, createdAt: true },
  });
  for (const row of rows) {
    let data: { modeFrom?: unknown; modeTo?: unknown; effectiveAt?: unknown } = {};
    try {
      data = JSON.parse(row.newData ?? '{}') ?? {};
    } catch {
      continue;
    }
    if (data.modeTo !== mode || data.modeFrom === data.modeTo) continue;
    const at = typeof data.effectiveAt === 'string' ? new Date(data.effectiveAt) : row.createdAt;
    if (at.getTime() <= now.getTime()) return at.toISOString();
  }
  return null;
}

/* ── the «today» table ── */

export type TodayState = 'NEW' | 'NO_ANSWER' | 'WINBACK' | 'OFF';

export interface TodayRow {
  from: number;
  to: number;
  cells: { agentId: string; state: TodayState }[];
}

export interface TodayTable {
  /** `CHECKED_IN` = those who started their day; `DESK` = nobody has yet, so the whole desk is shown as a plan. */
  basis: 'CHECKED_IN' | 'DESK';
  agents: { id: string; name: string }[];
  rows: TodayRow[];
}

/**
 * THE «TODAY» TABLE (time × agent) of the forced hours, from the same `forcedSlots` the conflict check reads. The rotation is
 * of those on duty today, in turn order; with nobody checked in yet it is the whole desk. One person on duty is never forced
 * away from «الجديد» — the pull's solo rule — so her forced cell still shows her bucket (she takes new first).
 */
export function todayTable(settings: Pick<CenterSettings, 'forced'>, desk: readonly CenterAgent[], checkedIn: ReadonlySet<string>): TodayTable {
  const present = desk.filter((a) => checkedIn.has(a.id));
  const basis: TodayTable['basis'] = present.length > 0 ? 'CHECKED_IN' : 'DESK';
  const agents = present.length > 0 ? present : [...desk];
  const slots = {
    NO_ANSWER: forcedSlots(settings.forced.noAnswer, agents, 'noAnswer'),
    WINBACK: forcedSlots(settings.forced.winback, agents, 'winback'),
  };
  const all = [...slots.NO_ANSWER, ...slots.WINBACK];
  const edges = [...new Set([...all.flatMap((s) => [s.from, s.to]), ...agents.flatMap((a) => [a.workFrom, a.workTo])])].sort((a, b) => a - b);
  const rows: TodayRow[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const from = edges[i];
    const to = edges[i + 1];
    const covers = (s: { from: number; to: number }) => s.from <= from && s.to >= to;
    const cells = agents.map((a) => {
      const state: TodayState =
        slots.NO_ANSWER.some((s) => s.agentId === a.id && covers(s)) ? 'NO_ANSWER'
        : slots.WINBACK.some((s) => s.agentId === a.id && covers(s)) ? 'WINBACK'
        : a.workFrom <= from && a.workTo >= to ? 'NEW'
        : 'OFF';
      return { agentId: a.id, state };
    });
    if (cells.every((c) => c.state === 'OFF')) continue;
    // Two neighbouring spans that say the same of everybody are one row.
    const last = rows[rows.length - 1];
    if (last && last.to === from && last.cells.every((c, j) => c.state === cells[j].state)) last.to = to;
    else rows.push({ from, to, cells });
  }
  return { basis, agents: agents.map((a) => ({ id: a.id, name: a.name })), rows };
}

/**
 * TODAY'S SCHEDULE («أرقام القاعدة» steps) WRITTEN AS A PLAN — where the plan builder starts. «بعد كذا دقيقة» stays; a morning or
 * evening anchor becomes that clock, a morning one on the next day; everybody is «أي موظفة», as today. The anchors' «مش قبل كذا
 * ساعة» and «على كم يوم» have no place in a plan, so this is a starting point the owner reads, never a silent conversion: the
 * store keeps today's schedule until he saves a plan.
 */
export function planFromRule(rule: ConfirmationRuleNumbers): NoAnswerPlan {
  let day = 1;
  const attempts: PlanAttempt[] = rule.steps.slice(0, CENTER_RANGES.planAttempts.max).map((step) => {
    if (step.kind === 'after') return { day, when: { kind: 'AFTER', minutes: step.minutes }, who: 'ANY' };
    const time = step.anchor === 'morning' ? rule.morning : rule.evening;
    if (step.anchor === 'morning') day = Math.min(day + 1, CENTER_RANGES.planDay.max);
    return { day, when: { kind: 'AT', time: hhmmToMinutes(time) === null ? '12:00' : time }, who: 'ANY' };
  });
  return { minGapMinutes: 0, attempts };
}
