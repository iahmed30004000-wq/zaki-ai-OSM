import type { EngineDocument, Rule } from '../model';
import type { EngineStoreDocument } from '../storage';
import type { Span } from './types';

/**
 * WHEN WAS A RULE ACTIVE (RE5b) — from the engine document's own versions, pure (no clock, no database: `nowMs` is a parameter).
 *
 * Every version the store keeps is a stretch of time: the one in force from `effectiveAt`, each older one until the moment it was replaced (`replacedAt`) and from the moment the
 * next-older one was. Inside such a stretch a rule is ACTIVE when the engine is on, the rule is on and not locked, someone is assigned to it, it is in no plan or in an enabled one — and,
 * for a one-off, only from `startedAt` until it ENDED (`endedAt`: a one-off that ended keeps its results, and stops being active at that instant, in every version). Its schedule, days and
 * conditions are NOT judged here: whether it dealt a given pull is what the pull's own history line says (`engine.rules`).
 *
 * The store keeps only the last versions, so the oldest one's start is unknown: it reaches back to the beginning of time and the caller clamps it to the range it asks for.
 */

export function ruleActiveIn(doc: EngineDocument, rule: Rule): boolean {
  if (!doc.enabled || !rule.enabled || rule.locked) return false;
  if (!doc.assignments.some((a) => a.ruleId === rule.id && (a.userIds.length > 0 || a.roleIds.length > 0))) return false;
  const plans = doc.plans.filter((p) => p.ruleIds.includes(rule.id));
  return plans.length === 0 || plans.some((p) => p.enabled);
}

/** The versions of the document as stretches, newest first. A pending version (not yet in force) has its start in the future; the caller clamps to `now`. */
export function versionSpans(doc: EngineStoreDocument): { document: EngineDocument; span: Span }[] {
  const out: { document: EngineDocument; span: Span }[] = [{ document: doc.current, span: { fromMs: Date.parse(doc.effectiveAt), toMs: Number.POSITIVE_INFINITY } }];
  doc.previous.forEach((p, i) => {
    const older = doc.previous[i + 1];
    out.push({ document: p.rule, span: { fromMs: older ? Date.parse(older.replacedAt) : Number.NEGATIVE_INFINITY, toMs: Date.parse(p.replacedAt) } });
  });
  return out;
}

const clip = (a: Span, b: Span): Span | null => {
  const fromMs = Math.max(a.fromMs, b.fromMs);
  const toMs = Math.min(a.toMs, b.toMs);
  return fromMs < toMs ? { fromMs, toMs } : null;
};

/** The stretches, oldest first and merged where they touch, in which `ruleId` was active, up to `nowMs`. Empty when it never was. */
export function activeWindows(doc: EngineStoreDocument | null, ruleId: string, nowMs: number): Span[] {
  if (!doc) return [];
  const found: Span[] = [];
  for (const { document, span } of versionSpans(doc)) {
    const rule = document.rules.find((r) => r.id === ruleId);
    if (!rule || !ruleActiveIn(document, rule)) continue;
    const life: Span = {
      fromMs: rule.oneOff && rule.startedAt ? Date.parse(rule.startedAt) : Number.NEGATIVE_INFINITY,
      toMs: rule.oneOff && rule.endedAt ? Date.parse(rule.endedAt) : Number.POSITIVE_INFINITY,
    };
    const inside = clip(clip(span, life) ?? { fromMs: 1, toMs: 0 }, { fromMs: Number.NEGATIVE_INFINITY, toMs: nowMs });
    if (inside) found.push(inside);
  }
  found.sort((a, b) => a.fromMs - b.fromMs);
  const merged: Span[] = [];
  for (const w of found) {
    const last = merged[merged.length - 1];
    if (last && w.fromMs <= last.toMs) last.toMs = Math.max(last.toMs, w.toMs);
    else merged.push({ ...w });
  }
  return merged;
}

export interface RuleLife {
  ruleId: string;
  /** It has been active at some moment the store still remembers. */
  everActive: boolean;
  /** Active at `nowMs`. */
  activeNow: boolean;
  /** A one-off that ended (it keeps its results). */
  ended: boolean;
}

/** For every rule of the document in force or an older version: whether it was ever active. Sorted by id so the answer never depends on the order the rules are stored in. */
export function ruleLives(doc: EngineStoreDocument | null, nowMs: number): RuleLife[] {
  if (!doc) return [];
  const ids = new Set<string>();
  for (const { document } of versionSpans(doc)) for (const r of document.rules) ids.add(r.id);
  const inForce = doc.current.rules;
  return [...ids]
    .sort()
    .map((ruleId) => {
      const windows = activeWindows(doc, ruleId, nowMs);
      return { ruleId, everActive: windows.length > 0, activeNow: windows.some((w) => w.toMs >= nowMs), ended: inForce.some((r) => r.id === ruleId && r.oneOff && r.endedAt !== undefined) };
    });
}
