import { planOp, type EditCtx, type EditOp } from '../canvas/edit';
import { weekdayOfDate, dayText, seatLabel } from '../canvas/text';
import type { Block } from '../canvas/world';

/**
 * THE REAL ACTIONS OF A BLOCK (RE4c2; pure): the one list the task bar and the right-click menu both read. An action is listed ONLY when it can work on this block right now (`planOp` says it has a plan) —
 * a button that could only refuse is not drawn (A0c). `PROPERTIES` is not an edit: it selects the rule so the docked panels show it. The engine's own verdict (a conflict) still comes at the press.
 */
export type ActionId = 'ALL_DAYS' | 'SWITCH_OFF' | 'SWITCH_SEAT' | 'PROPERTIES' | 'DUPLICATE' | 'MOVE_DAY' | 'UNASSIGN';
export interface ActionDef {
  id: ActionId;
  labelAr: string;
  /** The edit it makes; absent for `PROPERTIES`, and for the two that first ask where (`SWITCH_SEAT`, `MOVE_DAY`). */
  op?: EditOp;
}

const can = (ctx: EditCtx, op: EditOp): boolean => planOp(ctx, op).ok;

export function taskBarActions(ctx: EditCtx, anchor: Block, ruleIds: readonly string[]): ActionDef[] {
  const out: ActionDef[] = [];
  const one = ruleIds.length === 1;
  const all: EditOp = { kind: 'ALL_DAYS', anchor };
  if (one && can(ctx, all)) out.push({ id: 'ALL_DAYS', labelAr: 'انسخ لكل الأيام', op: all });
  const off: EditOp = { kind: 'SWITCH_OFF', ruleIds };
  const offPlan = planOp(ctx, off);
  if (offPlan.ok && offPlan.changes.length > 0) out.push({ id: 'SWITCH_OFF', labelAr: one ? 'طفّيها' : 'طفّيهم', op: off });
  if (one && seatChoices(ctx, anchor).length > 0 && can(ctx, { kind: 'MOVE', anchor, ruleIds, delta: 0, toLane: seatChoices(ctx, anchor)[0] })) out.push({ id: 'SWITCH_SEAT', labelAr: 'بدّل البنت' });
  if (one) out.push({ id: 'PROPERTIES', labelAr: 'افتح الخصائص' });
  return out;
}

export function menuActions(ctx: EditCtx, anchor: Block, ruleIds: readonly string[]): ActionDef[] {
  const out: ActionDef[] = [];
  const one = ruleIds.length === 1;
  const dup: EditOp = { kind: 'DUPLICATE', anchor };
  if (one && can(ctx, dup)) out.push({ id: 'DUPLICATE', labelAr: 'كرّرها', op: dup });
  if (one && dayChoices(ctx, anchor).length > 0 && can(ctx, { kind: 'MOVE_DAY', anchor, toDay: dayChoices(ctx, anchor)[0] })) out.push({ id: 'MOVE_DAY', labelAr: 'انقلها ليوم…' });
  const off: EditOp = { kind: 'SWITCH_OFF', ruleIds };
  const offPlan = planOp(ctx, off);
  if (offPlan.ok && offPlan.changes.length > 0) out.push({ id: 'SWITCH_OFF', labelAr: one ? 'طفّيها' : 'طفّيهم', op: off });
  const un: EditOp = { kind: 'UNASSIGN', anchor, ruleIds };
  const unPlan = planOp(ctx, un);
  if (unPlan.ok && unPlan.changes.length > 0) out.push({ id: 'UNASSIGN', labelAr: 'شيلي التعيين', op: un });
  if (one) out.push({ id: 'PROPERTIES', labelAr: 'افتح بالخصائص' });
  return out;
}

/** The lanes a block may be handed to: every other lane whose seat is not switched off. */
export const seatChoices = (ctx: EditCtx, anchor: Block): number[] => ctx.week.lanes.filter((l) => l.index !== anchor.lane && !l.disabled).map((l) => l.index);
/** The days of the view a block may be moved to: every other day. */
export const dayChoices = (ctx: EditCtx, anchor: Block): number[] => ctx.week.days.filter((d) => d.index !== anchor.day).map((d) => d.index);

export const seatChoiceLabel = (ctx: EditCtx, lane: number, names?: Readonly<Record<string, string>>): string => {
  const l = ctx.week.lanes[lane];
  return seatLabel(l.seatId, l.seatNo, names);
};
export const dayChoiceLabel = (ctx: EditCtx, day: number): string => {
  const d = ctx.week.days[day];
  return dayText(d.date, weekdayOfDate(d.date));
};
