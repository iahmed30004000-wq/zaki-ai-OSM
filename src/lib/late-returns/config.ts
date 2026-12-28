import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from '../company-settings';
import type { db } from '../db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «المرتجعات المتأخرة عند شركة الشحن» — THE SETTING OF ONE COURIER IN ONE STORE (board task 2, 28/12).
 *
 * Stored at `Company.settings.lateReturns = { v: 1, rules: { "<providerId>:<storeId>": LateReturnsRule } }`, like `statementRules`
 * and `scoreDigest`: no column, no migration, saved under the row lock (`updateCompanySettings`). Three modes:
 *
 *   · OFF (the default, and what anything missing or broken reads as) — exactly today: nothing is asked, nothing is sent;
 *   · TRIAL — the sheet is prepared (the courier is asked about each parcel) and shown on the returns screen; the job sends
 *     nothing. Only a person's «ابعت هلق» (confirmed, `whatsapp.send`) sends it — the rollout's test message to one number;
 *   · ON    — the sheet goes by itself, on the company's WhatsApp number, to the people named here.
 *
 * ON needs at least one person to send to and the name of an approved template (outside Meta's 24-hour window the template is the
 * only thing that may go); ON without them reads as OFF. A Syrian number (963) is refused at the save with its reason: Meta does
 * not deliver business messages to Syria.
 *
 * The run's own record — the courier's answers, what went to whom, how many times each parcel was sent — lives beside it under
 * `lateReturnsState` (`state.ts`), so a run never rewrites the setting a person saved.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const LATE_RETURNS_KEY = 'lateReturns';
export const LATE_RETURNS_CACHE_MS = 10_000;

export const MODES = ['OFF', 'TRIAL', 'ON'] as const;
export type Mode = (typeof MODES)[number];
export const MODE_AR: Record<Mode, string> = { OFF: 'مطفي', TRIAL: 'تجربة', ON: 'شغّال' };

export const DAYS_MIN = 1;
export const DAYS_MAX = 90;
export const HOUR_MIN = 6;
export const HOUR_MAX = 22;
export const EVERY_MAX = 30;
export const ALERT_MIN = 2;
export const ALERT_MAX = 20;
export const MESSAGE_MAX = 900;
export const RECIPIENTS_MAX = 5;
export const NAME_MAX = 60;

export interface Recipient {
  name: string;
  /** International digits, no «+», no leading zeros: 962790000000. */
  phone: string;
}

export interface LateReturnsRule {
  mode: Mode;
  /** A parcel enters the check after this many whole days back (default 10). */
  days: number;
  /** The local hour (the store's country) the sheet goes out. */
  hour: number;
  /** Every how many days (default 3). */
  everyDays: number;
  /** The same parcel sent this many times and still not back: a bell to the returns desk (default 3). */
  alertAfter: number;
  /** The text under the file inside the window; {name} {count} {days} are filled. */
  message: string;
  /** The approved template (header: a document; body: {{1}} the name, {{2}} the count, {{3}} the days). */
  templateName: string | null;
  templateLang: string;
  recipients: Recipient[];
}

export const DEFAULT_MESSAGE =
  'مرحبا {name}، مرفق كشف فيه {count} طرد راجع مرّ عليهم {days} أيام أو أكثر وما استلمناهم لهلق. خبرنا وينهم وأي يوم بيرجعوا.';

export const DEFAULT_RULE: LateReturnsRule = {
  mode: 'OFF',
  days: 10,
  hour: 11,
  everyDays: 3,
  alertAfter: 3,
  message: DEFAULT_MESSAGE,
  templateName: null,
  templateLang: 'ar',
  recipients: [],
};

/* ───────────────────────────── the words of a refusal ───────────────────────────── */

export const SYRIAN_NUMBER_AR = 'رقم سوري: ميتا ما بتوصّل رسائل الشركات لسوريا. حط رقم غير سوري للمستلم.';
export const BAD_NUMBER_AR = 'الرقم لازم يكون دولي كامل بلا صفر بالأول (مثلاً 962790000000)';
export const ON_NEEDS_AR = '«شغّال» بدّه مستلم واحد على الأقل واسم قالب معتمد من ميتا';
export const TEMPLATE_NAME_AR = 'اسم القالب: أحرف إنجليزية صغيرة وأرقام و _ بس، متل ما هو بميتا';
export const TEMPLATE_LANG_AR = 'لغة القالب متل ما هي بميتا (مثلاً ar أو en_US)';

/** The digits of a typed number: spaces, «+», dashes and a leading «00» go. Nothing else is guessed. */
export function cleanPhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let d = raw.trim().replace(/[\s\-+().]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  return /^\d+$/.test(d) ? d : '';
}

/** Null when the number may be saved; otherwise why not, in Arabic. */
export function phoneProblem(raw: unknown): string | null {
  const d = cleanPhone(raw);
  if (!d || d.startsWith('0') || d.length < 8 || d.length > 15) return BAD_NUMBER_AR;
  if (d.startsWith('963')) return SYRIAN_NUMBER_AR;
  return null;
}

export const TEMPLATE_NAME_RE = /^[a-z0-9_]{1,512}$/;
export const TEMPLATE_LANG_RE = /^[a-z]{2,3}(_[A-Z]{2})?$/;

const int = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;

function cleanRecipients(raw: unknown): Recipient[] {
  if (!Array.isArray(raw)) return [];
  const out: Recipient[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, NAME_MAX) : '';
    const phone = cleanPhone(o.phone);
    // A stored number that would be refused at the save is dropped at the read too: a Syrian number never gets a message.
    if (!name || phoneProblem(phone) || seen.has(phone)) continue;
    seen.add(phone);
    out.push({ name, phone });
    if (out.length === RECIPIENTS_MAX) break;
  }
  return out;
}

/** One stored rule; anything not understood takes its default, and a mode not understood is OFF. */
export function parseRule(raw: unknown): LateReturnsRule {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const message = typeof o.message === 'string' && o.message.trim() ? o.message.trim().slice(0, MESSAGE_MAX) : DEFAULT_MESSAGE;
  const templateName = typeof o.templateName === 'string' && TEMPLATE_NAME_RE.test(o.templateName.trim()) ? o.templateName.trim() : null;
  const templateLang = typeof o.templateLang === 'string' && TEMPLATE_LANG_RE.test(o.templateLang.trim()) ? o.templateLang.trim() : DEFAULT_RULE.templateLang;
  return {
    mode: (MODES as readonly unknown[]).includes(o.mode) ? (o.mode as Mode) : 'OFF',
    days: int(o.days, DAYS_MIN, DAYS_MAX, DEFAULT_RULE.days),
    hour: int(o.hour, HOUR_MIN, HOUR_MAX, DEFAULT_RULE.hour),
    everyDays: int(o.everyDays, 1, EVERY_MAX, DEFAULT_RULE.everyDays),
    alertAfter: int(o.alertAfter, ALERT_MIN, ALERT_MAX, DEFAULT_RULE.alertAfter),
    message,
    templateName,
    templateLang,
    recipients: cleanRecipients(o.recipients),
  };
}

/** The mode the system acts on: ON without a person or a template is incomplete, and incomplete is OFF. */
export function effectiveMode(rule: LateReturnsRule): Mode {
  if (rule.mode === 'ON' && (rule.recipients.length === 0 || !rule.templateName)) return 'OFF';
  return rule.mode;
}

export function parseRules(raw: unknown): Record<string, LateReturnsRule> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rules = (o.rules && typeof o.rules === 'object' ? o.rules : {}) as Record<string, unknown>;
  const out: Record<string, LateReturnsRule> = {};
  for (const [k, v] of Object.entries(rules)) {
    if (!/^[^:]+:[^:]+$/.test(k)) continue;
    out[k] = parseRule(v);
  }
  return out;
}

export const ruleKey = (providerId: string, storeId: string) => `${providerId}:${storeId}`;
export function splitKey(key: string): { providerId: string; storeId: string } | null {
  const m = /^([^:]+):([^:]+)$/.exec(key);
  return m ? { providerId: m[1], storeId: m[2] } : null;
}

/** The text under the file, with the three blanks filled. */
export function fillMessage(text: string, v: { name: string; count: number; days: number }): string {
  return text.split('{name}').join(v.name).split('{count}').join(String(v.count)).split('{days}').join(String(v.days));
}

/* ───────────────────────────── the reads and the save ───────────────────────────── */

const cache = new Map<string, { value: Record<string, LateReturnsRule>; at: number }>();

/** Every rule of the company — cached for a few seconds, and none on any failure (none = OFF everywhere). */
export async function lateReturnsRules(client: Client, companyId: string, nowMs: number = Date.now()): Promise<Record<string, LateReturnsRule>> {
  try {
    return await readRules(client, companyId, nowMs);
  } catch {
    // None = OFF everywhere; a failure is not remembered, the next read tries again.
    return {};
  }
}

async function readRules(client: Client, companyId: string, nowMs: number): Promise<Record<string, LateReturnsRule>> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < LATE_RETURNS_CACHE_MS) return hit.value;
  const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  const value = parseRules((company?.settings ? JSON.parse(company.settings) : {})[LATE_RETURNS_KEY]);
  cache.set(companyId, { value, at: nowMs });
  return value;
}

/** The rule of one courier in one store; the default (OFF) when there is none. */
export async function lateReturnsRuleFor(client: Client, p: { companyId: string; providerId: string; storeId: string }): Promise<LateReturnsRule> {
  return (await lateReturnsRules(client, p.companyId))[ruleKey(p.providerId, p.storeId)] ?? DEFAULT_RULE;
}

/**
 * IS THIS NUMBER ONE OF THE COURIERS' PEOPLE? — the order bot never answers them (`bot/engine.ts`), whatever the mode: their
 * reply waits in the inbox for a person. A failed read: no — the owner's rule «قراءة فشلت = مطفي», the bot exactly as today; the
 * failure is not remembered, so the next word reads again.
 */
export async function isLateReturnsRecipient(client: Client, companyId: string, phone: string | null | undefined): Promise<boolean> {
  const digits = cleanPhone(phone ?? '');
  if (!digits) return false;
  try {
    const rules = await readRules(client, companyId, Date.now());
    return Object.values(rules).some((r) => r.recipients.some((x) => x.phone === digits));
  } catch {
    return false;
  }
}

export function forgetLateReturnsRules(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** Save one courier's rule in one store. Returns the rule as stored, and what it was. */
export async function saveLateReturnsRule(
  companyId: string,
  key: string,
  rule: LateReturnsRule
): Promise<{ before: LateReturnsRule; after: LateReturnsRule }> {
  let before: LateReturnsRule = DEFAULT_RULE;
  const stored = await updateCompanySettings<{ v: 1; rules: Record<string, LateReturnsRule> }>(companyId, LATE_RETURNS_KEY, (current) => {
    const rules = parseRules(current);
    before = rules[key] ?? DEFAULT_RULE;
    rules[key] = parseRule(rule);
    return { v: 1, rules };
  });
  const rules = parseRules(stored);
  cache.set(companyId, { value: rules, at: Date.now() });
  return { before, after: rules[key] ?? DEFAULT_RULE };
}
