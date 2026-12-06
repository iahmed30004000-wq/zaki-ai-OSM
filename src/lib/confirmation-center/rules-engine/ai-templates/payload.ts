import { BLEND_MODE_AR, BLEND_MODES, BUCKETS, FIELDS, OPERATORS, SORT_PIECES, type Operator } from '../registry';
import type { RulesFacts } from './facts';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EVERYTHING THE RULE-WRITING MODEL EVER SEES, BUILT IN ONE PLACE (P5b). Pure.
 *
 * The owner's rule (2026-12-06): the model that suggests rules reads the store's AGGREGATED numbers and nothing else — no name, no phone, no address, no order, no agent, no product, no
 * source, no money, no free text of anybody's. It gets two things: `facts` (counts per bucket, hour and weekday — `facts.ts`) and `vocabulary` (what a rule may say, READ FROM THE REGISTRY, so a
 * piece that is only PLANNED is never offered). Nothing is spread from a row: `the-ai-rule-suggestions-send-no-customer.test.ts` walks every key and every string of the built value.
 *
 * Which registry entries the model may use is the owner's exposure policy, not a case: the order's own codes and times (never value, product, offer, source, region), the fixed buckets, and the pieces that
 * take no list of the store's own sources or amounts.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The order facts a suggestion may filter on: codes, counts and minutes. No value (money), no product / offer / source / region (the store's own lists). */
export const AI_FIELD_KEYS = ['order.bucket', 'order.status', 'order.age', 'order.attempts', 'order.lastOutcome', 'order.isFresh', 'order.sinceLastCall', 'order.postponements'] as const;
/** The ordering pieces a suggestion may use: none takes a list of sources or amounts. */
export const AI_PIECE_KEYS = ['OLDEST', 'NEWEST', 'TIME_WINDOW', 'FRESH_UNDER', 'PROMISED_TIME'] as const;

export interface RulesVocabulary {
  blends: { key: string; labelAr: string }[];
  buckets: { key: string; labelAr: string }[];
  fields: { key: string; labelAr: string; type: string; operators: Operator[]; values?: { value: string; labelAr: string }[] }[];
  operators: { key: string; labelAr: string }[];
  pieces: { key: string; labelAr: string; params: { key: string; kind: string }[] }[];
}

/** What a rule may say, from the registry: only WIRED entries, only the ones the policy above names. */
export function rulesVocabulary(): RulesVocabulary {
  const fields = FIELDS.filter((f) => f.status === 'WIRED' && (AI_FIELD_KEYS as readonly string[]).includes(f.key));
  const used = new Set(fields.flatMap((f) => f.operators));
  return {
    blends: BLEND_MODES.map((key) => ({ key, labelAr: BLEND_MODE_AR[key] })),
    buckets: BUCKETS.filter((b) => b.status === 'WIRED').map((b) => ({ key: b.key, labelAr: b.labelAr })),
    fields: fields.map((f) => ({ key: f.key, labelAr: f.labelAr, type: f.type, operators: [...f.operators], ...(f.values && { values: f.values.map((v) => ({ value: v.value, labelAr: v.labelAr })) }) })),
    operators: OPERATORS.filter((o) => o.status === 'WIRED' && used.has(o.key)).map((o) => ({ key: o.key, labelAr: o.labelAr })),
    pieces: SORT_PIECES.filter((p) => p.status === 'WIRED' && (AI_PIECE_KEYS as readonly string[]).includes(p.key)).map((p) => ({ key: p.key, labelAr: p.labelAr, params: p.params.map((x) => ({ key: x.key, kind: x.kind })) })),
  };
}

export interface RulesPayload {
  facts: RulesFacts;
  vocabulary: RulesVocabulary;
  /** How many rules the store already has — a number, never their names (an owner's rule name is free text). */
  existingRules: number;
  /** The most suggestions the store's owner wants back (his number, «أرقام اللعبة»): the prompt says «up to this many», the server cuts at it again. */
  maxSuggestions: number;
}

export function buildRulesPayload(facts: RulesFacts, existingRules: number, maxSuggestions: number): RulesPayload {
  return {
    facts,
    vocabulary: rulesVocabulary(),
    existingRules: Number.isFinite(existingRules) ? Math.min(1000, Math.max(0, Math.floor(existingRules))) : 0,
    maxSuggestions: Math.max(1, Math.floor(maxSuggestions)),
  };
}
