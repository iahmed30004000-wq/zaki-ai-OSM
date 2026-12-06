import type { Prisma } from '@prisma/client';
import type { db } from '../../db';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument, type Rule } from './model';
import { readEngineDocument, saveEngine, type EngineSaveEnv, type EngineSaveResult, type EngineScope } from './storage';
import { LIST_POLICY_DEFAULT } from './list-policy';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE DEFAULT RULES (P5a) — what the engine says when the owner has written nothing, as DATA the owner reads, edits and removes like any rule he wrote himself.
 *
 *   defaultRules()      → the rules (ordinary `Rule`s; no code path knows them by name)
 *   defaultDocument()   → the document that holds them: OFF, nobody assigned, no plan
 *   installDefaults()   → writes it to a store through the guard (`saveEngine` → `applyChange`, a `RESTORE`) as one NEW version, only for a store that has written nothing
 *   isDefaultVersion()  → «افتراضي»: the label a version carries when it IS the default set (computed from the document itself, so it can never be stale)
 *
 * Nothing here is switched on by itself: the installer runs when the owner opens the editor and asks, never on its own in production, and it never moves the engine switch — a store
 * that installed them and kept the engine OFF behaves exactly as today. With the engine ON the set changes NOTHING in the pull (it holds no rule that shapes it): the duplicates rules
 * are read «لما يدخل طلب» and the list policy is the old pair of numbers (`LIST_POLICY_DEFAULT`). The test `the-default-rules-give-todays-pull.test.ts` proves both.
 *
 * The duplicates table is the owner's table a–i of the brief, written as rules (the code knows no case): every alert goes to the store's confirmation supervisors (`toSupervisors`
 * — resolved by the permission when it is carried, so a new supervisor hears at once and a saved list never goes stale). The verdicts only DECIDE; the cancel itself is P7's.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const DEFAULT_RULE_PREFIX = 'default-';
/** The winback-lists job wakes every 15 minutes (`definitions-are-pinned`): a rule that says «كل 15 دقيقة» is looked at on every wake — the same as «no rule». */
const LIST_POLICY_EVERY_MINUTES = 15;

const ALWAYS: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
const twin = (field: string, value: string | readonly string[]) => ({ field: `intake.twin.${field}`, operator: Array.isArray(value) ? 'in' : 'is', value: Array.isArray(value) ? [...value] : value });
const SAME = [twin('lines', 'SAME'), twin('identity', 'SAME')];

const rule = (id: string, nameAr: string, section: NonNullable<Rule['section']>, over: Partial<Rule>): Rule => ({
  id: `${DEFAULT_RULE_PREFIX}${id}`, nameAr, enabled: true, locked: false, blend: 'ADD', when: ALWAYS, filters: null, then: [], limits: {}, end: null, oneOff: false, trigger: 'INTAKE', section, ...over,
});
const decide = (id: string, nameAr: string, conds: ReturnType<typeof twin>[], verdict: string, alert?: string): Rule =>
  rule(id, nameAr, 'DUPLICATES', { filters: { op: 'AND', items: conds }, then: [{ action: 'DUPLICATE', verdict }, ...(alert ? [{ action: 'ALERT', textAr: alert, toSupervisors: true }] : [])] });
const tell = (id: string, nameAr: string, conds: ReturnType<typeof twin>[], text: string): Rule =>
  rule(id, nameAr, 'DUPLICATES', { filters: { op: 'AND', items: conds }, then: [{ action: 'ALERT', textAr: text, toSupervisors: true }] });

export function defaultRules(): Rule[] {
  return [
    decide('dup-a', 'مكرر: كلهم مفتوحين ونفس الشي — أبقي الأفضل وألغي الباقي', [twin('stage', 'OPEN'), ...SAME, twin('variant', 'SAME'), twin('offer', 'SAME')], 'KEEP_BEST_CANCEL_REST'),
    decide('dup-b1', 'مكرر: طلب مؤكد قبله والجديد مش أكبر — ألغي الجديد', [twin('stage', 'CONFIRMED'), twin('quantity', 'NEW_NOT_LARGER'), twin('identity', 'SAME')], 'CANCEL_NEW'),
    decide('dup-b2', 'مكرر: طلب مؤكد قبله والجديد أكبر — اسأل اللي أكدته', [twin('stage', 'CONFIRMED'), twin('quantity', 'NEW_LARGER'), twin('identity', 'SAME')], 'ASK_RAISE_QTY'),
    decide('dup-c', 'مكرر: عنده طلب مؤكد بالطريق — أبقي الجديد ونبّه المشرفين', [twin('stage', 'SHIPPED'), twin('identity', 'SAME')], 'KEEP_NEW', 'عنده طلب مؤكد بالطريق'),
    decide('dup-e', 'مكرر: نفس المنتج بخيارين — أبقي طلب واحد واسأل الزبون', [twin('stage', 'OPEN'), ...SAME, twin('variant', 'DIFFERENT')], 'KEEP_ONE_CLEAR_VARIANT', 'الزبون اختار خيارين، اسأليه'),
    decide('dup-f1', 'مكرر: طلب جوّا طلب — ألغي اللي جوّا', [twin('stage', 'OPEN'), twin('lines', ['NEW_INSIDE', 'NEW_CONTAINS']), twin('identity', 'SAME')], 'CANCEL_CONTAINED'),
    tell('dup-f2', 'مكرر: طلبين بيتقاطعوا جزئياً — نبّه المشرفين', [twin('lines', 'PARTIAL')], 'طلبين بيتقاطعوا جزئياً'),
    decide('dup-g', 'مكرر: السعر مختلف — أبقي الأقدم ونبّه المشرفين', [twin('stage', 'OPEN'), ...SAME, twin('variant', 'SAME'), twin('offer', 'DIFFERENT')], 'KEEP_OLDEST', 'السعر مختلف بين الطلبين'),
    tell('dup-h', 'مكرر: نفس الرقم باسم أو عنوان مختلف — نبّه المشرفين', [twin('identity', 'DIFFERENT')], 'نفس الرقم باسم أو عنوان مختلف'),
    rule('list-policy', 'سياسة قوايم الاسترجاع', 'WINBACK', {
      trigger: 'PERIODIC', everyMinutes: LIST_POLICY_EVERY_MINUTES,
      then: [{ action: 'LIST_POLICY', expireDays: LIST_POLICY_DEFAULT.expireDays, idleShifts: LIST_POLICY_DEFAULT.idleShifts }],
    }),
  ];
}

/** The default set as a document: OFF (the switch is the owner's), nobody assigned (the alerts find their people by the permission), no plan. */
export const defaultDocument = (): EngineDocument => ({ ...EMPTY_ENGINE_DOCUMENT, rules: defaultRules(), plans: [], assignments: [] });

/** «افتراضي» — the version is the default set, exactly. A single edit of any rule makes it the owner's own, so the label never lies. */
export function isDefaultVersion(doc: EngineDocument): boolean {
  return doc.plans.length === 0 && doc.assignments.length === 0 && canonical(doc.rules) === canonical(defaultRules());
}

/** The same text for the same data whatever order the keys were stored in (a document read back from the settings text keeps its values, not its key order). */
function canonical(value: unknown): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
  return JSON.stringify(sorted(value));
}

export type InstallDefaultsResult = { installed: true; save: Extract<EngineSaveResult, { ok: true }> } | { installed: false; reason: 'HAS_RULES' | 'UNREADABLE' | 'REFUSED'; save?: EngineSaveResult };

/**
 * Writes the default set to a store that has written NOTHING (no rule, no plan, no assignment — a store whose only document is a switch, or none at all). A store that has anything is left as
 * it is: «HAS_RULES», nothing written. The change is a `RESTORE` through the guard, so a conflict refuses it and writes nothing; every switch the store has (engine, editor, win-back) is kept as it
 * is, and the new version is a version like any other — «رجّع» brings the old state back. Calling it twice installs once.
 */
export async function installDefaults(client: Client, scope: EngineScope, env: EngineSaveEnv): Promise<InstallDefaultsResult> {
  const stored = await readEngineDocument(client, scope.companyId, scope.storeId);
  if (stored.unreadable) return { installed: false, reason: 'UNREADABLE' };
  const latest = stored.doc?.current ?? EMPTY_ENGINE_DOCUMENT;
  if (latest.rules.length > 0 || latest.plans.length > 0 || latest.assignments.length > 0) return { installed: false, reason: 'HAS_RULES' };
  const set = defaultDocument();
  const save = await saveEngine(client, scope, { kind: 'RESTORE', document: { ...latest, rules: set.rules, plans: set.plans, assignments: set.assignments } }, 'NOW', env);
  return save.ok ? { installed: true, save } : { installed: false, reason: 'REFUSED', save };
}
