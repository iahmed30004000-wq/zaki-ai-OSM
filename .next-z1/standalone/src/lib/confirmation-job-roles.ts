import { activeRuleRoleUse } from './confirmation-own-rules';
import { db } from './db';
import { hhmmToMinutes } from './work-hours';

/**
 * THE JOB ROLES OF A STORE AND THEIR WEEKLY SCHEDULE, AS THE RULES PAGE WRITES THEM (`/api/confirmation/job-roles`).
 *
 * A role grants nothing: it opens no screen, no store and no key. It only says who a rule is about (`store-roles.ts`).
 * So the people it may hold are the store's confirmation desk as it is now — a new holder or a new shift line must name
 * somebody on it; whoever the role already holds may stay (a save must not fail because a colleague was stopped).
 * A role is stopped, never deleted, and not while a running rule names it.
 */

export const ROLE_NAME_MAX = 40;
export const ROLE_MEMBERS_MAX = 50;
export const ROLE_SHIFTS_MAX = 100;
export const ROLES_PER_STORE_MAX = 30;

export const WEEKDAYS_AR = Object.freeze(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']);

export interface ShiftLine {
  weekday: number;
  from: string;
  to: string;
  userId: string;
}

export type RoleRefusal = { ok: false; code: string; field: string; errorAr: string };
const refuse = (code: string, field: string, errorAr: string): RoleRefusal => ({ ok: false, code, field, errorAr });

export function readRoleName(raw: unknown): { ok: true; name: string } | RoleRefusal {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (name.length === 0 || name.length > ROLE_NAME_MAX) return refuse('ROLE_NAME', 'name', `اسم الدور لازم يكون من حرف لـ${ROLE_NAME_MAX} حرف.`);
  return { ok: true, name };
}

/** The holders as a save sends them. `allowed` = the store's desk now, plus whoever the role already holds. */
export function readMembers(raw: unknown, allowed: ReadonlySet<string>): { ok: true; ids: string[] } | RoleRefusal {
  if (!Array.isArray(raw) || raw.length > ROLE_MEMBERS_MAX || !raw.every((u) => typeof u === 'string' && u.length > 0)) {
    return refuse('ROLE_MEMBERS', 'memberIds', `قايمة أصحاب الدور مش مفهومة (أكتر شي ${ROLE_MEMBERS_MAX}).`);
  }
  const ids = [...new Set(raw as string[])];
  if (!ids.every((u) => allowed.has(u))) return refuse('ROLE_MEMBERS', 'memberIds', 'في حدا بالقايمة مش على مكتب التأكيد بهالمتجر.');
  return { ok: true, ids };
}

/** The weekly schedule as a save sends it — the whole of it. */
export function readShifts(raw: unknown, allowed: ReadonlySet<string>): { ok: true; shifts: ShiftLine[] } | RoleRefusal {
  if (!Array.isArray(raw) || raw.length > ROLE_SHIFTS_MAX) return refuse('ROLE_SHIFTS', 'shifts', `جدول المناوبات مش مفهوم (أكتر شي ${ROLE_SHIFTS_MAX} سطر).`);
  const shifts: ShiftLine[] = [];
  const seen = new Set<string>();
  for (const line of raw as Record<string, unknown>[]) {
    const weekday = line?.weekday;
    const from = line?.from;
    const to = line?.to;
    const userId = line?.userId;
    if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return refuse('ROLE_SHIFTS', 'shifts', 'اختار يوم المناوبة.');
    const a = typeof from === 'string' ? hhmmToMinutes(from) : null;
    const b = typeof to === 'string' ? hhmmToMinutes(to) : null;
    if (a === null || b === null || a === b) return refuse('ROLE_SHIFTS', 'shifts', 'ساعات المناوبة بتنكتب من وإلى (متل 14:00 و19:00) ولازم يختلفوا.');
    if (typeof userId !== 'string' || !allowed.has(userId)) return refuse('ROLE_SHIFTS', 'shifts', 'اختار مين بيمسك المناوبة من مكتب التأكيد بهالمتجر.');
    const key = `${weekday}|${from}|${to}|${userId}`;
    if (seen.has(key)) return refuse('ROLE_SHIFTS', 'shifts', 'في سطر مناوبة مكرّر.');
    seen.add(key);
    shifts.push({ weekday, from: from as string, to: to as string, userId });
  }
  return { ok: true, shifts };
}

/** The names of the running rules that are for (or leave out the shift of) a role — a role in use is not stopped. */
export async function rulesUsingRole(companyId: string, roleId: string): Promise<string[]> {
  const rows = await activeRuleRoleUse(db, companyId);
  const has = (v: unknown) => Array.isArray(v) && v.includes(roleId);
  return rows.filter((r) => has(r.jobRoleIds) || has(r.excludeShiftRoleIds)).map((r) => r.name);
}

/** Are all these ids running job roles of this store? */
export async function rolesBelongToStore(companyId: string, storeId: string, ids: readonly string[]): Promise<boolean> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return true;
  const found = await db.confirmationJobRole.findMany({ where: { id: { in: wanted }, companyId, storeId, isActive: true }, select: { id: true } });
  return found.length === wanted.length;
}

export const ROLE_NOT_OF_STORE_AR = 'في دور بالقاعدة مش من أدوار هالمتجر، أو موقوف.';
