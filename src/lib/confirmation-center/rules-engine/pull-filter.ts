import type { Prisma } from '@prisma/client';
import { zonedParts, zonedTimeToInstant } from '../../business-calendar';
import type { Condition, Selection } from './model';
import { daysBefore, resolveOperand } from './registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RESOLVER'S ORDER FILTER AS A DATABASE FILTER (RE2a2). Lib only, pure: no clock (the instant is a parameter), no database.
 *
 * It answers a SUPERSET, never less: every order that `matches()` (the registry's own operators over the order's facts) also passes this filter. The pull reads the
 * superset from the database — a bounded window — and then asks `matches()` itself, so the answer is the registry's, and a condition this file cannot put in a query
 * (a count of attempts, the promised time, a field of another kind) narrows nothing here and is judged in memory. Nothing here reads a customer.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Where = Prisma.OrderWhereInput;

const COLUMNS = { 'order.source': 'source', 'order.product': 'productId', 'order.offer': 'offerId', 'order.region': 'regionId', 'order.status': 'confirmationStatus', 'order.cancelReason': 'rejectionReason' } as const;
type Column = (typeof COLUMNS)[keyof typeof COLUMNS];

const col = (column: Column, cond: unknown): Where => ({ [column]: cond }) as Where;
const list = (v: Condition['value']): (string | number | boolean)[] | null => (Array.isArray(v) ? [...v] : null);

/** `is not` and `not in` are TRUE for an empty value in the registry, so the column's NULL stays in. */
function scalar(column: Column, c: Condition): Where | null {
  const many = list(c.value);
  switch (c.operator) {
    case 'is':
      return many ? null : col(column, c.value);
    case 'isNot':
      return many ? null : { OR: [col(column, null), col(column, { not: c.value })] };
    case 'in':
      return many ? col(column, { in: many }) : null;
    case 'notIn':
      return many ? { OR: [col(column, null), col(column, { notIn: many })] } : null;
    default:
      return null;
  }
}

/** A numeric column: the ordering operators only (an empty value never passes them, as in SQL). */
function numeric(column: 'totalAmount', c: Condition): Where | null {
  const v = c.value;
  const n = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const at = (op: 'gt' | 'gte' | 'lt' | 'lte', x: number): Where => ({ [column]: { [op]: x } }) as Where;
  switch (c.operator) {
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return n(v) ? at(c.operator, v) : null;
    case 'between':
      return Array.isArray(v) && v.length === 2 && n(v[0]) && n(v[1]) ? { AND: [at('gte', v[0]), at('lte', v[1])] } : null;
    default:
      return null;
  }
}

/** The age is `floor(minutes since creation)`, so each bound moves by a whole minute: `age > N` is `createdAt <= now − (N+1)` minutes. */
function age(c: Condition, now: Date): Where | null {
  const ago = (minutes: number): Date => new Date(now.getTime() - minutes * 60_000);
  const v = c.value;
  const n = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const from = (x: number): Where => ({ createdAt: { lte: ago(x) } }); // age ≥ x
  const upTo = (x: number): Where => ({ createdAt: { gt: ago(x) } }); // age < x
  switch (c.operator) {
    case 'gt':
    case 'olderThan':
      return n(v) ? from(v + 1) : null;
    case 'gte':
      return n(v) ? from(v) : null;
    case 'lt':
    case 'newerThan':
      return n(v) ? upTo(v) : null;
    case 'lte':
      return n(v) ? upTo(v + 1) : null;
    case 'between':
      return Array.isArray(v) && v.length === 2 && n(v[0]) && n(v[1]) ? { AND: [from(v[0]), upTo(v[1] + 1)] } : null;
    default:
      return null;
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The creation DAY in the store's timezone (MAT-1) as a range of `createdAt`: the day starts at the store's midnight, so «is D» is `[start(D), start(D+1))`. The relative
 * operand («اليوم − N») is made a date from the store's day of `now` first. Equality lists and «is not» narrow nothing (judged in memory by the registry's operators).
 */
function createdOn(c: Condition, now: Date, timezone: string | undefined): Where | null {
  if (!timezone) return null;
  const p = zonedParts(now, timezone);
  const today = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  const operand = resolveOperand(c.value, today);
  const start = (day: string): Date => {
    const [y, m, d] = day.split('-').map(Number);
    return zonedTimeToInstant(timezone, y, m, d, 0, 0);
  };
  const one = (x: unknown): x is string => typeof x === 'string' && DAY.test(x);
  const next = (day: string): string => daysBefore(day, -1);
  switch (c.operator) {
    case 'is':
      return one(operand) ? { createdAt: { gte: start(operand), lt: start(next(operand)) } } : null;
    case 'gt':
      return one(operand) ? { createdAt: { gte: start(next(operand)) } } : null;
    case 'gte':
      return one(operand) ? { createdAt: { gte: start(operand) } } : null;
    case 'lt':
      return one(operand) ? { createdAt: { lt: start(operand) } } : null;
    case 'lte':
      return one(operand) ? { createdAt: { lt: start(next(operand)) } } : null;
    case 'between':
      return Array.isArray(operand) && operand.length === 2 && one(operand[0]) && one(operand[1]) ? { createdAt: { gte: start(operand[0]), lt: start(next(operand[1])) } } : null;
    default:
      return null;
  }
}

function channel(c: Condition): Where | null {
  const many = list(c.value);
  if (c.operator === 'is' && !many && typeof c.value === 'string') return { channel: { kind: c.value } };
  if (c.operator === 'in' && many) return { channel: { kind: { in: many as string[] } } };
  return null;
}

function condition(c: Condition, now: Date, timezone: string | undefined): Where | null {
  if (c.field in COLUMNS) return scalar(COLUMNS[c.field as keyof typeof COLUMNS], c);
  switch (c.field) {
    case 'order.value':
      return numeric('totalAmount', c);
    case 'order.age':
      return age(c, now);
    case 'order.channelKind':
      return channel(c);
    case 'order.createdOn':
      return createdOn(c, now, timezone);
    default:
      return null;
  }
}

const isCondition = (item: Condition | Selection): item is Condition => 'field' in item;

/** The filter's superset as a query; `null` = it narrows nothing. */
export function relaxedWhere(selection: Selection, now: Date, timezone?: string): Where | null {
  const parts = selection.items.map((i) => (isCondition(i) ? condition(i, now, timezone) : relaxedWhere(i, now, timezone)));
  if (selection.op === 'AND') {
    const kept = parts.filter((p): p is Where => p !== null);
    return kept.length === 0 ? null : kept.length === 1 ? kept[0] : { AND: kept };
  }
  // One OR branch that narrows nothing makes the whole OR narrow nothing.
  return parts.length === 0 || parts.some((p) => p === null) ? null : { OR: parts as Where[] };
}
