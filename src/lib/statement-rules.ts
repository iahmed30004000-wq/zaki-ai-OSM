import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import { roundMinor } from './money';
import type { db } from './db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «الكشف يحل السطور الواضحة لحاله» (item ج, the owner 27/12) — THE RULES OF ONE COURIER IN ONE STORE.
 *
 * Stored at `Company.settings.statementRules = { v: 1, rules: { "<providerId>:<storeId>": StatementRule } }`: no column, no
 * migration, saved under a row lock (`updateCompanySettings`). Every number ships EMPTY, and an empty number is exactly today:
 *
 *   · allowUpTo   — a shortfall on a delivered line up to this is answered «اعتُمد رقم الشركة» by itself, reason «ضمن السماح»;
 *   · ackUpTo     — a shortfall above `allowUpTo` and up to this waits for ONE press «أقرّ» (several lines at once allowed);
 *                   above it, «اعتُمد رقم الشركة» takes a written explanation, line by line (the bulk door refuses it);
 *   · returnFeeUpTo — a «راجع» line below zero, up to this, against an order of ours that is RETURNED, is its return fee, by itself;
 *   · oldNumber   — the shape of an old number (`#` a digit, `?` any one character, anything else itself): a line with no order
 *                   whose number has that shape is parked «قيد المراجعة» by itself, as the press «ركّن كل السطور بلا طلب» would.
 *
 * The figures are in the statement's own currency. A broken document, a read that FAILS, and a value this build does not
 * understand are all empty — a rule on money never turns itself on by an error. A courier with no rule (one not linked, «أبو طلال»)
 * is exactly as it is today.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const STATEMENT_RULES_KEY = 'statementRules';
export const STATEMENT_RULES_CACHE_MS = 10_000;
/** The largest figure a rule may hold — a typo of an extra zero stays a typo. */
export const RULE_FIGURE_MAX = 100_000;
export const OLD_NUMBER_MAX = 40;

export interface StatementRule {
  allowUpTo: number | null;
  ackUpTo: number | null;
  returnFeeUpTo: number | null;
  oldNumber: string | null;
}

export const NO_RULE: StatementRule = { allowUpTo: null, ackUpTo: null, returnFeeUpTo: null, oldNumber: null };

/** The qualifiers an automatic answer carries beside `resolution` (`SettlementMatch.resolutionKind`). */
export const RULE_KINDS = {
  /** «اعتُمد رقم الشركة» by itself: a shortfall within `allowUpTo`. */
  ALLOWED: 'WITHIN_ALLOWANCE',
  /** «اعتُمد رقم الشركة» by the owner's one press «أقرّ»: a shortfall within `ackUpTo`. */
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  /** «اعتُمد رقم الشركة» by itself: a return fee within `returnFeeUpTo`. */
  RETURN_FEE: 'RETURN_FEE_BY_RULE',
  /** «قيد المراجعة» by itself: a line with no order whose number has the old shape. */
  PARKED: 'PARKED_BY_RULE',
} as const;

/** The answers whose shortfall the company carries by the rule itself: nobody is charged and nobody is asked «من يتحمّل الفرق؟». */
export const ON_THE_COMPANY_KINDS: readonly string[] = [RULE_KINDS.ALLOWED, RULE_KINDS.ACKNOWLEDGED];

/** The sentences written as the reason. Each one passes `explanationOf`, so the close carries it out as any explained answer. */
export const RULE_NOTES_AR = {
  ALLOWED: 'ضمن السماح',
  ACKNOWLEDGED: 'إقرار: النقص ضمن حد الإقرار',
  RETURN_FEE: 'رسم رجوع ضمن الحد',
  PARKED: 'ركن تلقائي: رقم بصيغة قديمة',
} as const;

export type Tier = 'ALLOW' | 'ACK' | 'EXPLAIN';

/** The «أقرّ» door's refusal of a row outside the middle tier. */
export const NOT_IN_ACK_TIER_AR = 'ليس نقصاً ضمن حد الإقرار في قاعدة هذه الشركة';
/** The bulk door's refusal of «اعتُمد رقم الشركة» on a shortfall above the «أقرّ» tier: line by line, with its own explanation. */
export const ABOVE_ACK_TIER_AR = 'النقص فوق حد الإقرار — بتفسير مكتوب سطر سطر';

const figure = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= RULE_FIGURE_MAX ? v : null;

/** A shape as this build understands it: 1–40 characters, digits, Latin letters, `#`, `?`, `-`, `/`; anything else is no shape. */
export function cleanOldNumber(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  // At least one # or ?, and at least one character that is not ? — a shape of «?» alone would park every line of that length.
  return s.length > 0 && s.length <= OLD_NUMBER_MAX && /^[0-9A-Za-z#?\-/]+$/.test(s) && /[#?]/.test(s) && /[^?]/.test(s) ? s : null;
}

/** One stored rule; anything not understood is empty. `ackUpTo` not above `allowUpTo` is dropped (the tier would be empty). */
export function parseRule(raw: unknown): StatementRule {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const allowUpTo = figure(o.allowUpTo);
  let ackUpTo = figure(o.ackUpTo);
  if (ackUpTo !== null && allowUpTo !== null && ackUpTo <= allowUpTo) ackUpTo = null;
  return { allowUpTo, ackUpTo, returnFeeUpTo: figure(o.returnFeeUpTo), oldNumber: cleanOldNumber(o.oldNumber) };
}

export function isEmptyRule(r: StatementRule): boolean {
  return r.allowUpTo === null && r.ackUpTo === null && r.returnFeeUpTo === null && r.oldNumber === null;
}

export function parseRules(raw: unknown): Record<string, StatementRule> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rules = (o.rules && typeof o.rules === 'object' ? o.rules : {}) as Record<string, unknown>;
  const out: Record<string, StatementRule> = {};
  for (const [k, v] of Object.entries(rules)) {
    if (!/^[^:]+:[^:]+$/.test(k)) continue;
    const r = parseRule(v);
    if (!isEmptyRule(r)) out[k] = r;
  }
  return out;
}

export const ruleKey = (providerId: string, storeId: string) => `${providerId}:${storeId}`;

/**
 * THE TIER OF A SHORTFALL — `null` when the rule says nothing about shortfalls (both numbers empty: today).
 *
 *   ≤ allowUpTo → ALLOW · ≤ ackUpTo → ACK · above → EXPLAIN. The comparison is in the currency's minor unit, so 2.00 is within 2.
 */
export function tierOf(rule: StatementRule, shortfall: number, minorUnit: number): Tier | null {
  if (rule.allowUpTo === null && rule.ackUpTo === null) return null;
  if (!(shortfall > 0)) return null;
  const s = roundMinor(shortfall, minorUnit);
  if (rule.allowUpTo !== null && s <= roundMinor(rule.allowUpTo, minorUnit)) return 'ALLOW';
  if (rule.ackUpTo !== null && s <= roundMinor(rule.ackUpTo, minorUnit)) return 'ACK';
  return 'EXPLAIN';
}

/** A return fee within the rule's figure: true only with a figure set and a fee above zero not above it. */
export function feeWithin(rule: StatementRule, fee: number | null, minorUnit: number): boolean {
  if (rule.returnFeeUpTo === null || fee === null || !(fee > 0)) return false;
  return roundMinor(fee, minorUnit) <= roundMinor(rule.returnFeeUpTo, minorUnit);
}

/** Does this number have the old shape? Read character by character — never a pattern the owner's text could make slow. */
export function hasOldShape(shape: string | null, value: string | null | undefined): boolean {
  if (!shape || !value) return false;
  const v = value.trim();
  if (v.length !== shape.length) return false;
  for (let i = 0; i < shape.length; i++) {
    const s = shape[i];
    const c = v[i];
    if (s === '?') continue;
    if (s === '#') {
      if (c < '0' || c > '9') return false;
      continue;
    }
    if (s.toLowerCase() !== c.toLowerCase()) return false;
  }
  return true;
}

/* ───────────────────────────── the reads and the save ───────────────────────────── */

const cache = new Map<string, { value: Record<string, StatementRule>; at: number }>();

/** Every rule of the company — cached for a few seconds, and empty on any failure. */
export async function statementRules(client: Client, companyId: string, nowMs: number = Date.now()): Promise<Record<string, StatementRule>> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at < STATEMENT_RULES_CACHE_MS) return hit.value;
  let value: Record<string, StatementRule> = {};
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    value = parseRules((company?.settings ? JSON.parse(company.settings) : {})[STATEMENT_RULES_KEY]);
  } catch {
    value = {};
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

/** The rule of one courier in one store; `NO_RULE` when there is none (or no courier). */
export async function statementRuleFor(
  client: Client,
  p: { companyId: string; providerId: string | null | undefined; storeId: string }
): Promise<StatementRule> {
  if (!p.providerId) return NO_RULE;
  return (await statementRules(client, p.companyId))[ruleKey(p.providerId, p.storeId)] ?? NO_RULE;
}

export function forgetStatementRules(companyId?: string): void {
  if (companyId) cache.delete(companyId);
  else cache.clear();
}

/** Save one courier's rule in one store (an empty rule removes the entry). Returns the rule as stored, and what it was. */
export async function saveStatementRule(
  companyId: string,
  key: string,
  rule: StatementRule
): Promise<{ before: StatementRule; after: StatementRule }> {
  let before: StatementRule = NO_RULE;
  const stored = await updateCompanySettings<{ v: 1; rules: Record<string, StatementRule> }>(companyId, STATEMENT_RULES_KEY, (current) => {
    const rules = parseRules(current);
    before = rules[key] ?? NO_RULE;
    const next = parseRule(rule);
    if (isEmptyRule(next)) delete rules[key];
    else rules[key] = next;
    return { v: 1, rules };
  });
  const rules = parseRules(stored);
  cache.set(companyId, { value: rules, at: Date.now() });
  return { before, after: rules[key] ?? NO_RULE };
}
