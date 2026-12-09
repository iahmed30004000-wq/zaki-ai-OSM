import { updateCompanySettings } from './company-settings';
import { db } from './db';
import { MODERATOR_SOURCE, REPLIES_SYSTEM_SOURCE } from './wrong-number-words';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «رقم خاطئ» — WHERE THE ORDER GOES, BY WHERE IT CAME FROM (the owner, item D).
 *
 * A wrong number is not a no-answer. Two ends, and the order's SOURCE picks one:
 *
 *   ISSUE  — the order came from a moderator or from the replies system (someone who can fix the number): it goes back to its owner and is marked
 *            «رقم غلط — بانتظار التصحيح» (an OPEN `OrderIssue` row, `entry-issue.ts` — no screen reads it any more, 9/12), it leaves the hand and the
 *            pull, the moderator (or the supervisors) are told, and the ordinary order edit that changes the phone closes the mark and puts it
 *            back to the pull as a new order.
 *   REJECT — any other source (landing, store, manual, API…): nobody to hand it back to, so the order is REJECTED with the reason
 *            `WRONG_NUMBER` through `endOrder`, like any rejection.
 *
 * WHICH SOURCES GO TO ISSUES is the owner's list, `Company.settings.wrongNumberSources` (no column, no migration), written under the row lock.
 * An entry is either the word `MODERATOR` (the order has a moderator who entered it — the issues door's own test) or a source name as the order
 * stores it (`Order.source`, compared without case or outer spaces). The default is the moderator and the replies system (`AIresponse`).
 * A missing, broken or unreadable value is the default; a source nobody listed — and an order with no source — is «other» and is rejected.
 *
 * NOTHING HERE TOUCHES MONEY, A PRICE, OR ORDER CREATION.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const WRONG_NUMBER_SOURCES_KEY = 'wrongNumberSources';
export { MODERATOR_SOURCE, REPLIES_SYSTEM_SOURCE };
export const DEFAULT_WRONG_NUMBER_SOURCES: readonly string[] = Object.freeze([MODERATOR_SOURCE, REPLIES_SYSTEM_SOURCE]);
export const MAX_WRONG_NUMBER_SOURCES = 20;
export const MAX_SOURCE_LENGTH = 60;

/** The rule as one sentence the owner reads on the settings screen. */
export const WRONG_NUMBER_RULE_AR =
  'لما الموظفة تسجّل «رقم خاطئ»: الطلب من المصادر المعلّمة تحت بيتعلّم «رقم غلط — بانتظار التصحيح» («صحّح الرقم وبيرجع جديد للسحب»)، وأي مصدر تاني بيتّرفض بسبب «رقم خاطئ» وبينسكر.';

export const WRONG_NUMBER_REJECTION_NOTE_AR = 'رقم خاطئ — سجّلته الموظفة بعد الاتصال';
export const WRONG_NUMBER_ISSUE_NOTE_AR = 'رقم غلط — بانتظار التصحيح: يُصحَّح الرقم ثم يعود الطلب جديداً للسحب';
/** The confirmation states a wrong number may be recorded from — the open ones `NO_ANSWER` was reachable from. */
export const OPEN_FOR_WRONG_NUMBER: readonly string[] = ['NEW', 'IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED'];

export type WrongNumberEnd = 'ISSUE' | 'REJECT';

const norm = (s: string) => s.trim().toLowerCase();

export type WrongNumberValidation = { ok: true; sources: string[] } | { ok: false; errorAr: string };

/** The whole list or nothing: an array of names, each 1..60 characters, at most 20, no repeats (case aside). */
export function validateWrongNumberSources(input: unknown): WrongNumberValidation {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>).sources : undefined;
  if (!Array.isArray(raw)) return { ok: false, errorAr: 'ابعت قائمة المصادر كاملة.' };
  if (raw.length > MAX_WRONG_NUMBER_SOURCES) {
    return { ok: false, errorAr: `القائمة أطول من اللازم — بحد أقصى ${MAX_WRONG_NUMBER_SOURCES} مصدر.` };
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') return { ok: false, errorAr: 'كل مصدر لازم يكون اسم نصّي.' };
    const name = item.trim();
    if (name.length < 1 || name.length > MAX_SOURCE_LENGTH) {
      return { ok: false, errorAr: `اسم المصدر لازم يكون من حرف لـ${MAX_SOURCE_LENGTH} حرف.` };
    }
    if (seen.has(norm(name))) continue;
    seen.add(norm(name));
    out.push(name === MODERATOR_SOURCE || norm(name) === norm(MODERATOR_SOURCE) ? MODERATOR_SOURCE : name);
  }
  return { ok: true, sources: out };
}

/** A stored value as this build reads it: anything that is not a valid list is the default. */
export function parseWrongNumberSources(raw: unknown): string[] {
  const checked = validateWrongNumberSources({ sources: raw });
  return checked.ok ? checked.sources : [...DEFAULT_WRONG_NUMBER_SOURCES];
}

export function wrongNumberEnd(order: { source?: string | null; moderatorId?: string | null }, sources: readonly string[]): WrongNumberEnd {
  const listed = new Set(sources.map(norm));
  if (order.moderatorId && listed.has(norm(MODERATOR_SOURCE))) return 'ISSUE';
  const name = typeof order.source === 'string' ? norm(order.source) : '';
  return name && listed.has(name) ? 'ISSUE' : 'REJECT';
}

export async function wrongNumberSources(companyId: string): Promise<string[]> {
  try {
    const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const all = company?.settings ? JSON.parse(company.settings) : {};
    return parseWrongNumberSources(all?.[WRONG_NUMBER_SOURCES_KEY]);
  } catch {
    return [...DEFAULT_WRONG_NUMBER_SOURCES];
  }
}

export async function saveWrongNumberSources(companyId: string, sources: string[]): Promise<string[]> {
  await updateCompanySettings<string[]>(companyId, WRONG_NUMBER_SOURCES_KEY, () => sources);
  return sources;
}
