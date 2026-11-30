import type { Prisma } from '@prisma/client';
import type { db } from './db';
import { zonedParts } from './business-calendar';
import { hhmmToMinutes } from './work-hours';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «الأدوار والمناوبات» OF THE CONFIRMATION DESK — a rule is for a JOB at a store, never for a person by name (the owner, 29/11).
 *
 * A job role («تأكيد»، «مرتجعات»، «مشرفة») belongs to one store; the people who hold it are its members; the weekly
 * schedule says, per weekday and hours of the store's day, who works the shift of a role. It is NOT a permission role: it
 * grants nothing and opens no screen and no store.
 *
 * A rule may be FOR job roles (`jobRoleIds`) and may LEAVE OUT whoever is on a shift of some roles at the moment asked
 * (`excludeShiftRoleIds`). This file answers, at one moment, who that is. It is asked inside the rules engine itself
 * (`confirmation-rules.ts`, `routing-rules.ts`), so every door that already reads the rules follows roles and shifts —
 * no door keeps a list of people of its own.
 *
 * ── THE NAMES ARE THE LEGACY FORM ──
 * A rule with job roles does not read its stored names. They stay on the row, so an older release binds exactly whom it
 * bound before. A rule with no job role reads its names as it always did.
 *
 * ── A ROLE NOBODY HOLDS ──
 * It answers «nobody», never «everyone», and the rule stays valid: a routing rule's orders then wait their fallback and
 * go to whoever can pull (`routing-rules.ts`), and an employee-numbers rule binds nobody. The same when the roles could
 * not be read.
 *
 * The functions below are pure; `readRoleBook` is the one read. Nothing here writes, touches money or an order.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Client = Prisma.TransactionClient | typeof db;

/** One line of the weekly schedule. `weekday` 0 = Sunday; `from` after `to` runs through midnight into the next day. */
export interface ShiftSlot {
  roleId: string;
  userId: string;
  weekday: number;
  from: string;
  to: string;
}

/** The job roles of one company as the engine reads them. A stopped role is not in it: it holds nobody. */
export interface RoleBook {
  /** role id → the ids of the people who hold it. */
  members: ReadonlyMap<string, readonly string[]>;
  slots: readonly ShiftSlot[];
  /** role id → its Arabic name. */
  names: ReadonlyMap<string, string>;
}

export const EMPTY_ROLE_BOOK: RoleBook = Object.freeze({ members: new Map(), slots: Object.freeze([]) as readonly ShiftSlot[], names: new Map() });

/** The people who hold any of these roles, each once. */
export function membersOf(book: RoleBook | null | undefined, roleIds: readonly string[]): string[] {
  const out = new Set<string>();
  for (const id of roleIds) for (const u of book?.members.get(id) ?? []) out.add(u);
  return [...out];
}

/**
 * Is `slot` running at the weekday and minute of the store's day? The start is inside, the end is not («14:00–19:00»
 * covers 14:00 and not 19:00). A slot whose end is before its start belongs to the day it starts and runs into the next.
 */
export function slotCovers(slot: Pick<ShiftSlot, 'weekday' | 'from' | 'to'>, weekday: number, minute: number): boolean {
  const a = hhmmToMinutes(slot.from);
  const b = hhmmToMinutes(slot.to);
  if (a === null || b === null || a === b) return false;
  if (a < b) return weekday === slot.weekday && minute >= a && minute < b;
  return (weekday === slot.weekday && minute >= a) || (weekday === (slot.weekday + 1) % 7 && minute < b);
}

/**
 * Who is on a shift of any of these roles at `now`, in the store's timezone. A timezone that cannot be read (or none)
 * answers nobody: a schedule that cannot say whether it is running leaves nobody out.
 */
export function onShiftAt(book: RoleBook | null | undefined, roleIds: readonly string[], now: Date, timezone: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!book || roleIds.length === 0 || !timezone) return out;
  let weekday: number;
  let minute: number;
  try {
    const p = zonedParts(now, timezone);
    weekday = p.weekday;
    minute = p.hour * 60 + p.minute;
  } catch {
    return out;
  }
  const wanted = new Set(roleIds);
  for (const s of book.slots) if (wanted.has(s.roleId) && slotCovers(s, weekday, minute)) out.add(s.userId);
  return out;
}

/** Everyone a rule of these roles could ever be about: the holders of its roles and whoever has a shift it excludes. */
export function everyoneInRoles(book: RoleBook | null | undefined, forRoles: readonly string[], excludeRoles: readonly string[]): string[] {
  const out = new Set(membersOf(book, forRoles));
  const excluded = new Set(excludeRoles);
  for (const s of book?.slots ?? []) if (excluded.has(s.roleId)) out.add(s.userId);
  return [...out];
}

/** More than any desk writes by hand; the read is bounded all the same. */
const MAX_ROLES = 200;

/** The company's running job roles with their holders and their weekly schedule. Throws on a failed read. */
export async function readRoleBook(client: Client, companyId: string): Promise<RoleBook> {
  const roles = await client.confirmationJobRole.findMany({
    where: { companyId, isActive: true },
    take: MAX_ROLES,
    select: {
      id: true,
      name: true,
      members: { select: { userId: true } },
      shifts: { select: { userId: true, weekday: true, hoursFrom: true, hoursTo: true } },
    },
  });
  return {
    names: new Map(roles.map((r) => [r.id, r.name])),
    members: new Map(roles.map((r) => [r.id, r.members.map((m) => m.userId)])),
    slots: roles.flatMap((r) => r.shifts.map((s) => ({ roleId: r.id, userId: s.userId, weekday: s.weekday, from: s.hoursFrom, to: s.hoursTo }))),
  };
}

const idList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : []);

/** Does a stored row name a job role, for or against? */
export function usesRoles(row: { jobRoleIds?: unknown; excludeShiftRoleIds?: unknown }): boolean {
  return idList(row.jobRoleIds).length > 0 || idList(row.excludeShiftRoleIds).length > 0;
}

/**
 * The rows with the company's role book on each row that names a role — the ONE step between the stored rules and the
 * engine. No row names a role → the same array, and no statement. A failed read puts the EMPTY book on those rows (they
 * are about nobody), never leaves them reading their legacy names.
 */
export async function withRoleBook<T extends { jobRoleIds?: unknown; excludeShiftRoleIds?: unknown }>(
  client: Client,
  companyId: string,
  rows: readonly T[]
): Promise<readonly (T & { roleBook?: RoleBook })[]> {
  if (!rows.some(usesRoles)) return rows;
  let book: RoleBook;
  try {
    book = await readRoleBook(client, companyId);
  } catch {
    book = EMPTY_ROLE_BOOK;
  }
  return rows.map((r) => (usesRoles(r) ? { ...r, roleBook: book } : r));
}
