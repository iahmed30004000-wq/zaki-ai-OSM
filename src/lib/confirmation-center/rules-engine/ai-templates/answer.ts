import { validateRule, type Rule, type Selection } from '../model';
import { BLEND_MODES, BUCKETS, type BlendMode } from '../registry';
import { AI_FIELD_KEYS, AI_PIECE_KEYS } from './payload';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT THE RULE-WRITING MODEL SAID, READ STRICTLY (P5b). Pure: no model, no database, no clock (the id stamp is a parameter).
 *
 * The model does not write a `Rule`. It fills a small fixed form — a name, a reason, a blend, buckets, an optional condition, an optional ordering, optional numbers, an optional hour window —
 * and THIS file builds the ordinary `Rule` from it and puts it through the model's own `validateRule`. So a suggestion can only be what a rule can already be: PULL only, no assignment (the owner
 * chooses who), never a lock, a protection, a one-off, an end, a trigger other than the pull, and never a field or a piece outside the exposure policy (`payload.ts`). Anything that is not exactly
 * this form is dropped, and the number dropped is returned: «the model said 5, 3 were rules».
 * ═══════════════════════════════════════════════════════════════════════
 */

const MAX_ANSWER_CHARS = 30_000;
const MAX_REASON = 400;
const MAX_NAME = 80;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface Suggestion {
  rule: Rule;
  reasonAr: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim().length >= 1 && v.length <= max ? v.trim() : null);

/** A condition tree in which every leaf names a field the policy allows. The model's own validator judges the rest (operator, value, shape). */
function onlyAllowedFields(s: unknown, depth = 0): s is Selection {
  if (!isObject(s) || depth > 3 || !Array.isArray(s.items) || s.items.length > 12) return false;
  return s.items.every((i) => (isObject(i) && 'items' in i ? onlyAllowedFields(i, depth + 1) : isObject(i) && typeof i.field === 'string' && (AI_FIELD_KEYS as readonly string[]).includes(i.field) && !('of' in i)));
}

function windowOf(raw: unknown): Rule['when'] | null | undefined {
  if (raw === null || raw === undefined) return { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
  if (!isObject(raw)) return undefined;
  const { from, to, weekdays } = raw;
  const days = weekdays === undefined || weekdays === null ? [] : weekdays;
  if (typeof from !== 'string' || typeof to !== 'string' || !TIME.test(from) || !TIME.test(to)) return undefined;
  if (!Array.isArray(days) || days.length > 7 || !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return undefined;
  return { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [...new Set(days as number[])].sort(), window: { from, to } } };
}

function limitsOf(raw: unknown): Rule['limits'] | undefined {
  if (raw === null || raw === undefined) return {};
  if (!isObject(raw)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'count' || k === 'perDay' || k === 'perHour' || k === 'perAgent') {
      if (!Number.isInteger(v)) return undefined;
      out[k] = v;
    } else if (k === 'perBucket') {
      if (!isObject(v)) return undefined;
      const buckets = BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key as string);
      for (const [b, q] of Object.entries(v)) if (!buckets.includes(b) || !(Number.isInteger(q) || q === 'UNLIMITED')) return undefined;
      out.perBucket = v;
    } else return undefined;
  }
  return out as Rule['limits'];
}

function stackOf(raw: unknown): { none: boolean; pieces: { piece: string; on: boolean; params: Record<string, unknown> }[] } | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 5) return undefined;
  const pieces: { piece: string; on: boolean; params: Record<string, unknown> }[] = [];
  for (const p of raw) {
    if (!isObject(p) || typeof p.piece !== 'string' || !(AI_PIECE_KEYS as readonly string[]).includes(p.piece)) return undefined;
    const { piece, ...params } = p;
    pieces.push({ piece, on: true, params });
  }
  return { none: false, pieces };
}

/** One suggestion, whole or not at all. */
export function suggestionOf(raw: unknown, id: string): Suggestion | null {
  if (!isObject(raw)) return null;
  const nameAr = text(raw.nameAr, MAX_NAME);
  const reasonAr = text(raw.reasonAr, MAX_REASON);
  const blend = raw.blend as BlendMode;
  if (!nameAr || !reasonAr || !BLEND_MODES.includes(blend)) return null;
  const wired = BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key as string);
  if (!Array.isArray(raw.buckets) || raw.buckets.length < 1 || !raw.buckets.every((b) => typeof b === 'string' && wired.includes(b))) return null;
  const when = windowOf(raw.window);
  const limits = limitsOf(raw.limits);
  const stack = stackOf(raw.pieces);
  if (when === undefined || when === null || limits === undefined || stack === undefined) return null;
  const filters = raw.filters === null || raw.filters === undefined ? null : onlyAllowedFields(raw.filters) ? (raw.filters as Selection) : undefined;
  if (filters === undefined) return null;
  const rule: Rule = {
    id, nameAr, enabled: true, locked: false, blend, when, filters, limits, end: null, oneOff: false,
    then: [{ action: 'PULL', buckets: [...(raw.buckets as string[])], ...(stack && { stack }) }],
  };
  const checked = validateRule(rule);
  return checked.ok ? { rule: checked.value, reasonAr } : null;
}

/** `{ "suggestions": [ … ] }`, with or without a code fence. Null = not an answer. `dropped` = how many of what the model gave were not rules. */
/** `max` is the owner's («أرقام اللعبة» · `aiSuggestMax`): the most suggestions read from one answer. */
export function parseRulesAnswer(answer: string, stamp: string, max: number): { suggestions: Suggestion[]; dropped: number } | null {
  if (typeof answer !== 'string' || answer.length > MAX_ANSWER_CHARS) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.suggestions) || parsed.suggestions.length > 20) return null;
  const given = parsed.suggestions.slice(0, max * 2);
  const suggestions: Suggestion[] = [];
  given.forEach((raw, i) => {
    const s = suggestionOf(raw, `ai-${stamp}-${i + 1}`);
    if (s && suggestions.length < max) suggestions.push(s);
  });
  // A list in which nothing could be read is not «the model suggested nothing».
  if (parsed.suggestions.length > 0 && suggestions.length === 0) return null;
  return { suggestions, dropped: parsed.suggestions.length - suggestions.length };
}
