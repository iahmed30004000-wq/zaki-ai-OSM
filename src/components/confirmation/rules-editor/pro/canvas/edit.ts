import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import type { Assignment, EngineDocument, Rule, Schedule, Window } from '@/lib/confirmation-center/rules-engine/model';
import { DAY_MINUTES, snapMinute } from '../geometry';
import { weekdayOfDate } from './text';
import type { Block, WeekLayout } from './world';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE EDITS A BLOCK CAN TAKE (RE4c2; pure — no React, no DOM, no clock, no judge). Every gesture, key, menu entry and task-bar button of the canvas is ONE `EditOp`; `planOp` turns it into the
 * engine's own `EngineChange`s (`EDIT_RULE` / `ASSIGN` / `SAVE_RULE` / `SWITCH_RULE`) or into ONE Arabic sentence saying why it cannot. Nothing here decides a conflict: the changes go to the
 * editor's `preview` / `applyMany`, which run the engine's `applyChange`. A block is a rule on a seat on a day: moving it in time edits the rule's window, moving it to another lane moves the
 * ASSIGNMENT (the rule is unchanged), dropping a copy on another day makes a new rule for that weekday.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const STEP = 30;
export const FINE_STEP = 5;

export const REFUSALS = {
  LOCKED: 'القاعدة مقفولة — فكّي القفل من «الطبقات» لتعدّليها.',
  EVENT: 'هالقاعدة بتشتغل على حدث مش على وقت — ما بتتحرك على اللوحة.',
  NO_WINDOW: 'هالقاعدة على اليوم كله — حددي لها وقت من الخصائص أول.',
  OVERNIGHT: 'هالقاعدة بتعدّي منتصف الليل — عدّليها من الخصائص.',
  NOT_WEEKLY: 'موعد هالقاعدة مش أسبوعي — ما بتنتسخ ولا بتنتقل ليوم تاني.',
  ONCE_ONLY: 'هالقاعدة مرة وحدة بوقت واحد — ما بتنقصّ ولا بتتمدّد.',
  BY_ROLE: 'القاعدة معيّنة لدور مش لموظفة بعينها — غيّري التعيين من الخصائص.',
  ALL_DAYS: 'القاعدة أصلاً على كل الأيام.',
  NOTHING_SELECTED: 'اختاري قاعدة أول بأداة الاختيار.',
  INSIDE: 'اكبسي جوّا القاعدة عند الوقت اللي بدك تقصّي عنده.',
  NO_RULE: 'القاعدة مش موجودة.',
} as const;

export type EditOp =
  /** Time and lane: the whole selection shifts by `delta` minutes; the anchor's seat becomes lane `toLane` (a multi-select moves in time only). */
  | { kind: 'MOVE'; anchor: Block; ruleIds: readonly string[]; delta: number; toLane: number }
  | { kind: 'RESIZE'; anchor: Block; edge: 'from' | 'to'; delta: number }
  /** A copy of the anchor's rule on lane `toLane`, day `toDay`, shifted by `delta` minutes (Alt-drop, the stamp). */
  | { kind: 'COPY_TO'; anchor: Block; toLane: number; toDay: number; delta: number }
  | { kind: 'DUPLICATE'; anchor: Block }
  | { kind: 'SPLIT'; anchor: Block; at: number }
  | { kind: 'ALL_DAYS'; anchor: Block }
  | { kind: 'MOVE_DAY'; anchor: Block; toDay: number }
  | { kind: 'SWITCH_OFF'; ruleIds: readonly string[] }
  | { kind: 'UNASSIGN'; anchor: Block; ruleIds: readonly string[] };

/** The editor's two doors (`useEngineEditor().applyMany` and `.preview`): the canvas, the task bar, the menu and the phone sheet change the rules through these and nothing else. */
export interface EditApi {
  apply: (changes: readonly EngineChange[]) => { ok: true } | { ok: false; sentence: string };
  preview: (changes: readonly EngineChange[]) => string | null;
  /** One step back / forward in the draft's history (Ctrl+Z, Ctrl+Shift+Z): before «احفظ» only; they write nothing to the door. */
  undo?: () => { ok: true } | { ok: false; sentence: string };
  redo?: () => { ok: true } | { ok: false; sentence: string };
}

export type Plan = { ok: true; changes: EngineChange[] } | { ok: false; sentence: string };
export interface EditCtx {
  rules: ReadonlyMap<string, Rule>;
  document: EngineDocument;
  week: WeekLayout;
}

const refuse = (sentence: string): Plan => ({ ok: false, sentence });
const done = (changes: EngineChange[]): Plan => ({ ok: true, changes });

export const hhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutesOf = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clampTo = (m: number): number => Math.max(0, Math.min(DAY_MINUTES - 1, m));

const scheduleOf = (rule: Rule): Schedule | null => (rule.when.kind === 'SCHEDULE' ? rule.when.schedule : null);
const weekly = (s: Schedule | null): s is Extract<Schedule, { kind: 'RECURRING' | 'RANGE' }> => !!s && (s.kind === 'RECURRING' || s.kind === 'RANGE');
const weekdaysOf = (s: Extract<Schedule, { kind: 'RECURRING' | 'RANGE' }>): number[] => s.weekdays ?? [];

/** The span a block edits: the rule's own window (or, without one, what the block shows), and how to write a new one back. */
interface Span {
  from: number;
  to: number;
  write: (from: number, to: number) => EngineChange;
}
function spanOf(rule: Rule, block: Block, forResize: boolean): Span | { sentence: string } {
  const s = scheduleOf(rule);
  if (!s) return { sentence: REFUSALS.EVENT };
  const edit = (when: Schedule): EngineChange => ({ kind: 'EDIT_RULE', ruleId: rule.id, patch: { when: { kind: 'SCHEDULE', schedule: when } } });
  if (s.kind === 'ONCE') {
    if (forResize) return { sentence: REFUSALS.ONCE_ONLY };
    const from = s.at ? minutesOf(s.at) : block.from;
    return { from, to: from + (block.to - block.from), write: (f) => edit({ ...s, at: hhmm(clampTo(f)) }) };
  }
  const w = s.window;
  if (w && minutesOf(w.to) <= minutesOf(w.from)) return { sentence: REFUSALS.OVERNIGHT };
  if (!w && !forResize) return { sentence: REFUSALS.NO_WINDOW };
  const from = w ? minutesOf(w.from) : block.from;
  const to = w ? minutesOf(w.to) : block.to;
  const window = (f: number, t: number): Window => ({ from: hhmm(clampTo(f)), to: hhmm(clampTo(t)) });
  return { from, to, write: (f, t) => edit({ ...s, window: window(f, t) }) };
}

export const assignmentOf = (document: EngineDocument, ruleId: string): Assignment | undefined => document.assignments.find((a) => a.ruleId === ruleId);

/** The seat's place in the assignment: by her own id, or (only) through a role. */
function holdsBy(document: EngineDocument, ruleId: string, seatId: string): 'USER' | 'ROLE' {
  return assignmentOf(document, ruleId)?.userIds.includes(seatId) ? 'USER' : 'ROLE';
}

/** Move a rule's assignment from one seat to another (or, with no target, take the seat off it). The rule is unchanged; a seat that holds it through a role cannot be moved by hand. */
export function planReassign(document: EngineDocument, ruleId: string, fromSeat: string, toSeat: string | null): Plan {
  if (holdsBy(document, ruleId, fromSeat) === 'ROLE') return refuse(REFUSALS.BY_ROLE);
  const a = assignmentOf(document, ruleId) as Assignment;
  const userIds = [...new Set(a.userIds.flatMap((u) => (u === fromSeat ? (toSeat ? [toSeat] : []) : [u])))];
  return done([{ kind: 'ASSIGN', ruleId, userIds, roleIds: a.roleIds }]);
}

const freshId = (ctx: EditCtx, base: string): string => {
  const taken = new Set(ctx.document.rules.map((r) => r.id));
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
};

/** A new rule from `rule` (a copy never inherits the lock or the one-off's start/end stamps). */
const cloneOf = (ctx: EditCtx, rule: Rule, nameAr: string, when: Rule['when'] = rule.when): Rule => {
  const copy: Rule = { ...rule, id: freshId(ctx, rule.id), nameAr, locked: false, when };
  delete copy.startedAt;
  delete copy.endedAt;
  delete copy.endReason;
  return copy;
};
const COPY_AR = ' (نسخة)';

function copyTo(ctx: EditCtx, anchor: Block, toLane: number, toDay: number, delta: number): Plan {
  const rule = ctx.rules.get(anchor.ruleId);
  if (!rule) return refuse(REFUSALS.NO_RULE);
  const s = scheduleOf(rule);
  if (!weekly(s)) return refuse(s ? REFUSALS.NOT_WEEKLY : REFUSALS.EVENT);
  const span = spanOf(rule, anchor, true);
  if ('sentence' in span) return refuse(span.sentence);
  const seat = ctx.week.lanes[toLane];
  const day = ctx.week.days[toDay];
  if (!seat || !day) return refuse(REFUSALS.NO_RULE);
  const from = clampTo(Math.min(span.from + delta, DAY_MINUTES - 1 - (span.to - span.from)));
  const to = clampTo(from + (span.to - span.from));
  const when: Rule['when'] = { kind: 'SCHEDULE', schedule: { ...s, weekdays: [weekdayOfDate(day.date)], window: { from: hhmm(from), to: hhmm(to) } } };
  return done([{ kind: 'SAVE_RULE', rule: cloneOf(ctx, rule, `${rule.nameAr}${COPY_AR}`, when), assignment: { userIds: [seat.seatId], roleIds: [] } }]);
}

function split(ctx: EditCtx, anchor: Block, at: number): Plan {
  const rule = ctx.rules.get(anchor.ruleId);
  if (!rule) return refuse(REFUSALS.NO_RULE);
  const span = spanOf(rule, anchor, true);
  if ('sentence' in span) return refuse(span.sentence);
  if (!(at > span.from && at < span.to)) return refuse(REFUSALS.INSIDE);
  const first = span.write(span.from, at);
  const second = span.write(at, span.to);
  if (first.kind !== 'EDIT_RULE' || second.kind !== 'EDIT_RULE') return refuse(REFUSALS.ONCE_ONLY);
  const a = assignmentOf(ctx.document, rule.id);
  const tail = cloneOf(ctx, rule, `${rule.nameAr} (2)`, second.patch.when);
  return done([
    { kind: 'EDIT_RULE', ruleId: rule.id, patch: { nameAr: `${rule.nameAr} (1)`, when: first.patch.when } },
    { kind: 'SAVE_RULE', rule: tail, ...(a && { assignment: { userIds: a.userIds, roleIds: a.roleIds } }) },
  ]);
}

const editable = (ctx: EditCtx, ids: readonly string[]): Rule[] | string => {
  const found: Rule[] = [];
  for (const id of ids) {
    const r = ctx.rules.get(id);
    if (!r) return REFUSALS.NO_RULE;
    if (r.locked) return REFUSALS.LOCKED;
    found.push(r);
  }
  return found;
};

export function planOp(ctx: EditCtx, op: EditOp): Plan {
  const ids = op.kind === 'SWITCH_OFF' || op.kind === 'MOVE' || op.kind === 'UNASSIGN' ? op.ruleIds : [op.anchor.ruleId];
  const rules = editable(ctx, ids);
  if (typeof rules === 'string') return refuse(rules);
  switch (op.kind) {
    case 'MOVE': {
      const changes: EngineChange[] = [];
      for (const rule of rules) {
        if (op.delta === 0) break;
        const span = spanOf(rule, rule.id === op.anchor.ruleId ? op.anchor : (ctx.week.blocks.find((b) => b.ruleId === rule.id) ?? op.anchor), false);
        if ('sentence' in span) return refuse(span.sentence);
        const len = span.to - span.from;
        const from = Math.max(0, Math.min(DAY_MINUTES - 1 - len, span.from + op.delta));
        if (from !== span.from) changes.push(span.write(from, from + len));
      }
      const seat = ctx.week.lanes[op.toLane];
      if (seat && seat.index !== op.anchor.lane && rules.length >= 1) {
        const moved = planReassign(ctx.document, op.anchor.ruleId, ctx.week.lanes[op.anchor.lane].seatId, seat.seatId);
        if (!moved.ok) return moved;
        changes.push(...moved.changes);
      }
      return done(changes);
    }
    case 'RESIZE': {
      const span = spanOf(rules[0], op.anchor, true);
      if ('sentence' in span) return refuse(span.sentence);
      if (op.edge === 'from') {
        const from = Math.max(0, Math.min(span.to - FINE_STEP, span.from + op.delta));
        return done(from === span.from ? [] : [span.write(from, span.to)]);
      }
      const to = Math.min(DAY_MINUTES - 1, Math.max(span.from + FINE_STEP, span.to + op.delta));
      return done(to === span.to ? [] : [span.write(span.from, to)]);
    }
    case 'COPY_TO':
      return copyTo(ctx, op.anchor, op.toLane, op.toDay, op.delta);
    case 'DUPLICATE': {
      const rule = rules[0];
      const a = assignmentOf(ctx.document, rule.id);
      return done([{ kind: 'SAVE_RULE', rule: cloneOf(ctx, rule, `${rule.nameAr}${COPY_AR}`), ...(a && { assignment: { userIds: a.userIds, roleIds: a.roleIds } }) }]);
    }
    case 'SPLIT':
      return split(ctx, op.anchor, op.at);
    case 'ALL_DAYS': {
      const s = scheduleOf(rules[0]);
      if (!weekly(s)) return refuse(s ? REFUSALS.NOT_WEEKLY : REFUSALS.EVENT);
      if (weekdaysOf(s).length === 0) return refuse(REFUSALS.ALL_DAYS);
      return done([{ kind: 'EDIT_RULE', ruleId: rules[0].id, patch: { when: { kind: 'SCHEDULE', schedule: { ...s, weekdays: [] } } } }]);
    }
    case 'MOVE_DAY': {
      const s = scheduleOf(rules[0]);
      if (!weekly(s)) return refuse(s ? REFUSALS.NOT_WEEKLY : REFUSALS.EVENT);
      const from = weekdayOfDate(ctx.week.days[op.anchor.day].date);
      const to = weekdayOfDate(ctx.week.days[op.toDay].date);
      const now = weekdaysOf(s).length === 0 ? [0, 1, 2, 3, 4, 5, 6] : weekdaysOf(s);
      const weekdays = [...new Set([...now.filter((d) => d !== from), to])].sort((a, b) => a - b);
      return done([{ kind: 'EDIT_RULE', ruleId: rules[0].id, patch: { when: { kind: 'SCHEDULE', schedule: { ...s, weekdays } } } }]);
    }
    case 'SWITCH_OFF':
      return done(rules.filter((r) => r.enabled).map((r): EngineChange => ({ kind: 'SWITCH_RULE', ruleId: r.id, enabled: false })));
    case 'UNASSIGN': {
      const seatId = ctx.week.lanes[op.anchor.lane].seatId;
      const changes: EngineChange[] = [];
      for (const r of rules) {
        if (!assignmentOf(ctx.document, r.id)?.userIds.includes(seatId) && !(r.id === op.anchor.ruleId)) continue; // a member that is not on this lane is left alone
        const one = planReassign(ctx.document, r.id, seatId, null);
        if (!one.ok) return one;
        changes.push(...one.changes);
      }
      return done(changes);
    }
  }
}

/** Snap a dragged distance so the EDGE or START it moves lands on the grid (`from` is the minute that edge starts at). */
export const snapDelta = (from: number, raw: number, step: number): number => snapMinute(from + raw, step) - from;
