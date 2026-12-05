import type { EngineConflict, PendingChange } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { BLEND_MODES, BLEND_MODE_AR, type BlendMode, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import { reduceBuilder, type BuilderAction } from '../../simple/builder/model';
import { formOfRule, ruleOfForm, type TemplateOffer } from '../../simple/model';
import type { PanelId, PanelLayout, SelectionItem } from '../model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE DOCKED PANELS' MODEL (RE4d; pure TypeScript — no React, no DOM).
 *
 * Everything a panel does is ONE `EngineChange` handed to the editor's `apply`, which is the engine's own `applyChange`: the panels judge nothing, and a refusal is the engine's Arabic
 * sentence. A property edit is made by the simple model's FORM reducer (the builder's own), so the builder and the inspector change a rule in exactly the same way.
 * Ids, enums and rule names only; a person is shown by the label `People` gives (a name only when the viewer may read names).
 * ═══════════════════════════════════════════════════════════════════════
 */

export const PANEL_LABEL_AR: Readonly<Record<PanelId, string>> = {
  INSPECTOR: 'الخصائص',
  LAYERS: 'الطبقات',
  CONFLICTS: 'التعارضات',
  HISTORY: 'السجل',
  MINIMAP: 'الخريطة المصغّرة',
  HEATMAP: 'الخريطة الحرارية',
  LIBRARY: 'المكتبة',
};

export const BLEND_OPTIONS: readonly { value: BlendMode; labelAr: string }[] = BLEND_MODES.map((value) => ({ value, labelAr: BLEND_MODE_AR[value] }));

// ───────────────────────── layers ─────────────────────────

export interface LayerRow {
  /** Unique in the list: a rule that sits in two plans is two rows. */
  key: string;
  ruleId: string;
  nameAr: string;
  enabled: boolean;
  locked: boolean;
  blend: BlendMode;
  buckets: BucketKey[];
  /** The rule pulls (so it has an ordering to put aside). */
  hasPull: boolean;
  /** «بلا»: ordered by nothing. */
  none: boolean;
}
export interface LayerGroup {
  key: string;
  planId: string | null;
  titleAr: string;
  planEnabled: boolean | null;
  rows: LayerRow[];
}

export const NO_PLAN_AR = 'خارج الخطط';
export const ALL_RULES_AR = 'القواعد';

const pullOf = (rule: Rule) => rule.then.find((a) => a.action === 'PULL');

function rowOf(rule: Rule, key: string): LayerRow {
  const pull = pullOf(rule);
  const stack = pull?.stack as { none?: boolean } | undefined;
  return { key, ruleId: rule.id, nameAr: rule.nameAr, enabled: rule.enabled, locked: rule.locked, blend: rule.blend, buckets: [...((pull?.buckets as BucketKey[] | undefined) ?? [])], hasPull: !!pull, none: stack?.none === true };
}

/** Every rule as a layer row, grouped by plan in the plan's own order (the first listed is the strongest, so it is the top row); the rules in no plan come last. */
export function layerGroups(doc: EngineDocument): LayerGroup[] {
  const byId = new Map(doc.rules.map((r) => [r.id, r]));
  const planned = new Set(doc.plans.flatMap((p) => p.ruleIds));
  const groups: LayerGroup[] = doc.plans.map((p) => ({
    key: `plan:${p.id}`,
    planId: p.id,
    titleAr: p.nameAr,
    planEnabled: p.enabled,
    rows: p.ruleIds.flatMap((id) => (byId.has(id) ? [rowOf(byId.get(id) as Rule, `${p.id}:${id}`)] : [])),
  }));
  const loose = doc.rules.filter((r) => !planned.has(r.id)).map((r) => rowOf(r, `-:${r.id}`));
  if (loose.length > 0) groups.push({ key: 'plan:-', planId: null, titleAr: doc.plans.length > 0 ? NO_PLAN_AR : ALL_RULES_AR, planEnabled: null, rows: loose });
  return groups;
}

export const switchChange = (ruleId: string, enabled: boolean): EngineChange => ({ kind: 'SWITCH_RULE', ruleId, enabled });
export const lockChange = (ruleId: string, locked: boolean): EngineChange => ({ kind: 'EDIT_RULE', ruleId, patch: { locked } });
export const blendChange = (ruleId: string, blend: BlendMode): EngineChange => ({ kind: 'EDIT_RULE', ruleId, patch: { blend } });

/** The plan with one of its rules moved: the engine's own `SET_PLAN`. `null` when nothing moves. */
export function planOrderChange(doc: EngineDocument, planId: string, from: number, to: number): EngineChange | null {
  const plan = doc.plans.find((p) => p.id === planId);
  if (!plan || from === to || from < 0 || to < 0 || from >= plan.ruleIds.length || to >= plan.ruleIds.length) return null;
  const ruleIds = [...plan.ruleIds];
  const [moved] = ruleIds.splice(from, 1);
  ruleIds.splice(to, 0, moved);
  return { kind: 'SET_PLAN', plan: { ...plan, ruleIds } };
}

// ───────────────────────── properties ─────────────────────────

/** A rule edited through the builder's own reducer (the form's actions, its filters and its quotas): the change is the keys the action really moved (`null` when it moved nothing). */
export function formChange(rule: Rule, action: BuilderAction): EngineChange | null {
  const next = ruleOfForm(reduceBuilder(formOfRule(rule), action));
  const patch: Record<string, unknown> = {};
  for (const key of ['nameAr', 'enabled', 'when', 'then', 'oneOff', 'end', 'startedAt', 'endedAt', 'endReason', 'filters', 'limits'] as const) if (JSON.stringify(next[key]) !== JSON.stringify(rule[key])) patch[key] = next[key];
  return Object.keys(patch).length === 0 ? null : { kind: 'EDIT_RULE', ruleId: rule.id, patch: patch as Partial<Omit<Rule, 'id'>> };
}

export type EndField = 'at' | 'durationMinutes' | 'count';
/** The one-off's end condition: one field set (or cleared with `undefined`); the others, and the «until» condition, are kept. */
export function endChange(rule: Rule, field: EndField, value: string | number | undefined): EngineChange {
  const end = { ...(rule.end ?? {}) } as Record<string, unknown>;
  if (value === undefined || value === '' || (typeof value === 'number' && !Number.isFinite(value))) delete end[field];
  else end[field] = value;
  return { kind: 'EDIT_RULE', ruleId: rule.id, patch: { end: Object.keys(end).length === 0 ? null : (end as Rule['end']) } };
}

/** The validity window of a rule that runs between two dates; any other timing has none. */
export function validityChange(rule: Rule, from: string, to: string): EngineChange | null {
  if (rule.when.kind !== 'SCHEDULE' || rule.when.schedule.kind !== 'RANGE') return null;
  return { kind: 'EDIT_RULE', ruleId: rule.id, patch: { when: { kind: 'SCHEDULE', schedule: { ...rule.when.schedule, from, to } } } };
}
export const validityOf = (rule: Rule): { from: string; to: string } | null => (rule.when.kind === 'SCHEDULE' && rule.when.schedule.kind === 'RANGE' ? { from: rule.when.schedule.from, to: rule.when.schedule.to } : null);

export type Who = { userId: string; roleId?: undefined } | { roleId: string; userId?: undefined };

/** The × on a person's chip. The last one leaving removes the assignment itself (the engine refuses an assignment with nobody in it) and the rule stays. */
export function removeWhoChange(doc: EngineDocument, pending: PendingChange | undefined, ruleId: string, who: Who): EngineChange | null {
  const now = doc.assignments.find((a) => a.ruleId === ruleId);
  if (!now) return null;
  const userIds = who.userId !== undefined ? now.userIds.filter((u) => u !== who.userId) : now.userIds;
  const roleIds = who.roleId !== undefined ? now.roleIds.filter((r) => r !== who.roleId) : now.roleIds;
  if (userIds.length === now.userIds.length && roleIds.length === now.roleIds.length) return null;
  if (userIds.length + roleIds.length > 0) return { kind: 'ASSIGN', ruleId, userIds, roleIds };
  return { kind: 'RESTORE', document: { ...doc, assignments: doc.assignments.filter((a) => a.ruleId !== ruleId) }, pending };
}

export interface People {
  /** The viewer holds `users.view`. Without it no name and no job-role name is shown. */
  canReadNames: boolean;
  users: ReadonlyMap<string, { nameAr: string | null; seat: number | null }>;
  roles: ReadonlyMap<string, string>;
}
export const NO_PEOPLE: People = { canReadNames: false, users: new Map(), roles: new Map() };

export function userLabel(people: People | undefined, id: string): string {
  const p = people?.users.get(id);
  if (people?.canReadNames && p?.nameAr) return p.nameAr;
  return p?.seat ? `الموظفة رقم ${p.seat}` : 'موظفة';
}
export const roleLabel = (people: People | undefined, id: string): string => (people?.canReadNames ? (people.roles.get(id) ?? 'دور') : 'دور');

export type Focus = { kind: 'RULE'; rule: Rule } | { kind: 'SEAT'; seatId: string } | { kind: 'NONE' };

/** What the properties panel is about: the LAST item picked. An assignment is its rule; a layer is a seat (the layer id is the seat's id). */
export function focusOf(doc: EngineDocument, selection: readonly SelectionItem[]): Focus {
  const item = selection[selection.length - 1];
  if (!item) return { kind: 'NONE' };
  if (item.kind === 'LAYER') return { kind: 'SEAT', seatId: item.id };
  const ruleId = item.kind === 'RULE' ? item.id : doc.assignments.find((a) => a.id === item.id)?.ruleId;
  const rule = doc.rules.find((r) => r.id === ruleId);
  return rule ? { kind: 'RULE', rule } : { kind: 'NONE' };
}

/** The rules a seat takes directly (by her id). */
export const rulesOfSeat = (doc: EngineDocument, seatId: string): Rule[] => doc.rules.filter((r) => doc.assignments.some((a) => a.ruleId === r.id && a.userIds.includes(seatId)));

/** A template put on the page: a fresh id the document does not have, and the engine's own `SAVE_RULE`. */
export function templateChange(doc: EngineDocument, offer: TemplateOffer): EngineChange {
  const taken = new Set(doc.rules.map((r) => r.id));
  let n = 1;
  while (taken.has(`${offer.key.toLowerCase().replace(/_/g, '-')}-${n}`)) n += 1;
  return { kind: 'SAVE_RULE', rule: { ...offer.rule, id: `${offer.key.toLowerCase().replace(/_/g, '-')}-${n}` } };
}

// ───────────────────────── conflicts ─────────────────────────

/** The culprit a click selects: the first rule it names, else the first seat. */
export function conflictTarget(c: Pick<EngineConflict, 'ruleIds' | 'agentIds'>): SelectionItem | null {
  if (c.ruleIds[0]) return { kind: 'RULE', id: c.ruleIds[0] };
  if (c.agentIds[0]) return { kind: 'LAYER', id: c.agentIds[0] };
  return null;
}

// ───────────────────────── the dock ─────────────────────────

/**
 * A panel dragged among the ones that are drawn (open and given): the model's `MOVE_PANEL` for it. The panels that are not drawn keep their places, and the drawn ones take the places the
 * drawn ones held, in their new order.
 */
export function movePanelAmongDrawn(panels: readonly PanelLayout[], drawn: readonly PanelId[], from: number, to: number): { panel: PanelId; toIndex: number } | null {
  if (from === to || from < 0 || to < 0 || from >= drawn.length || to >= drawn.length) return null;
  const order = [...drawn];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  let next = 0;
  const whole = panels.map((p) => (drawn.includes(p.id) ? order[next++] : p.id));
  return { panel: moved, toIndex: whole.indexOf(moved) };
}
