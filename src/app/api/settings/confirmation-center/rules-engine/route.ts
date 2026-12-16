import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { nextWorkStart } from '@/lib/confirmation-rule-settings';
import { requireRulesEdit, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { ACTIONS, BUCKETS, EVENTS, FIELDS, OPERATORS, SORT_PIECES } from '@/lib/confirmation-center/rules-engine/registry';
import { EMPTY_ENGINE_DOCUMENT, ENGINE_LIMITS, validateEngineDocument, validatePlan, validateRule, type EngineDocument, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { applyChange, type EngineChange } from '@/lib/confirmation-center/rules-engine/guard';
import { oneOffChange } from '@/lib/confirmation-center/rules-engine/oneoff';
import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';
import { conflictsOfStored, readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import {
  EngineUnreadable,
  describeChange,
  endOneOffs,
  engineAt,
  readEngineDocument,
  revertEngine,
  saveEngine,
  savedSince,
  ownedKept,
  type EngineRead,
  type EngineSaveEnv,
  type EngineSaveResult,
  type EngineStoreDocument,
  type EngineWhen,
} from '@/lib/confirmation-center/rules-engine/storage';

/**
 * GET/PUT/POST /api/settings/confirmation-center/rules-engine — THE RULES ENGINE'S DOOR, FOR THE CURRENT STORE (RE2a1, Phase 2 item 1). Nothing pulls through the
 * engine yet (`wired` lists what really works: nothing today), so this door only keeps and judges the document the editor of Phase 3 will build; the store's own
 * switch is `…/rules-engine/switch`, and the document never moves it.
 *
 *  · GET  (`confirmation.rules_view`) → the document in force, the pending one with its `effectiveAt`, the kept versions, `enabled`, `nextWorkStart`, what
 *         contradicts the rules in each state (judged against the REAL desk), `wired`, and `canEdit`.
 *  · PUT  { change, when?, savedAt? } (`rules_view` + `rules_edit`) → `change` is the whole document (`RESTORE`) or one typed edit. It goes only through `saveEngine` →
 *         `applyChange`: an ERROR conflict is 409 `RULE_CONFLICTS` and nothing is written; an unreadable stored value is 409 `CENTER_UNREADABLE`.
 *         `savedAt` (D-11, option ب): the `savedAt` the editor READ (`null` = nothing was stored). When somebody saved since, the answer is 409 `SAVED_SINCE` and nothing is
 *         written — judged under the row lock of the write itself; the draft stays in her browser. Absent = as before (last save wins), for any caller that does not send it.
 *  · POST { action: 'check', change?, when? } → the same judgement, writing nothing.
 *  · POST { action: 'revert', version?, when?, savedAt? } → cancel the pending change, or bring a version back (judged again). Never moves the switch. `savedAt` as in PUT:
 *         the version numbers she pressed are those of her read, so after somebody else's save the revert is refused (409 `SAVED_SINCE`) rather than bring back another version.
 * The one-off's buttons (RE2f) are typed edits of the same PUT, acting at once: `EXTEND_ONEOFF` (مدّدها) · `END_ONEOFF` (خلّصها هلق — written in place by `endOneOffs`, like the ends job) ·
 * `KEEP_ONEOFF` (خليها دايمة) · `REUSE_ONEOFF` (an ended one → a fresh rule). Each refuses a wrong state in Arabic (400) and the three that save go through `applyChange` like any save.
 * One audit row per change (`RULES_ENGINE_CHANGED`): who, the store, and the change as Arabic sentences — a rule's own name, people by count, no customer field.
 * Names of staff in the conflicts' sentences follow the sibling door: only with `users.view`; otherwise «الموظفة رقم N».
 */

const READS_PER_WINDOW = 30;
const CHECKS_PER_WINDOW = 120;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const CONFLICTS_AR = 'في تعارض بالقواعد، فما انحفظ إشي. صلّح كل تعارض وجرّب.';
const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';
const STORE_AR = 'اختار متجر من فوق أول.';
/** The editor's draft was read in one store and the browser's store is another now (F-08): nothing is written, the draft stays with her. */
const STORE_MOVED_AR = 'المتجر تغيّر بنافذة تانية — هالمسودة انقرأت من متجر غير المتجر الحالي، فما انحفظ إشي. حمّل الصفحة من جديد.';
/** Somebody saved the rules after the editor read them (D-11, option ب): nothing is written, the draft stays with her. */
const SAVED_SINCE_AR = 'حدا حفظ القواعد بعد ما فتحت الصفحة، فما انحفظ إشي — مسودتك لسا عندك. راجع النسخ السابقة، وحمّل الصفحة من جديد لتشوف آخر حفظ.';
/** The same for «رجّع» / «الغي التعديل المعلّق»: the versions she pressed are those of her read. */
const VERSIONS_MOVED_AR = 'حدا حفظ القواعد بعد ما فتحت الصفحة، فالنسخ اللي قدامك تغيّرت وما انعمل إشي. حمّل الصفحة من جديد وجرّب.';

const refuse = (status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });

function limited(key: string, perWindow = READS_PER_WINDOW) {
  const limit = rateLimit(key, perWindow, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

// ───────────────────────── the bodies ─────────────────────────

const id = z.string().regex(ENGINE_LIMITS.idPattern);
const ids = z.array(id).max(ENGINE_LIMITS.idsMax);
const When = z.enum(['NOW', 'NEXT_WORK_START']);
const Version = z.number().int().min(0);
const Obj = z.record(z.string(), z.unknown());
/** The `savedAt` the editor read: an ISO instant, or null when nothing was stored. */
const ReadAt = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s))).nullable().optional();

/** The shapes only — what each piece MEANS is `validateRule` / `validatePlan` / `validateEngineDocument`, and the conflicts are the guard's. */
const ChangeShape = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('SAVE_RULE'), rule: z.unknown(), assignment: z.strictObject({ userIds: ids, roleIds: ids }).optional(), scheduled: z.boolean().optional() }),
  z.strictObject({ kind: z.literal('EDIT_RULE'), ruleId: id, patch: Obj }),
  z.strictObject({ kind: z.literal('REMOVE_RULE'), ruleId: id }),
  z.strictObject({ kind: z.literal('ASSIGN'), ruleId: id, userIds: ids, roleIds: ids }),
  z.strictObject({ kind: z.literal('SWITCH_RULE'), ruleId: id, enabled: z.boolean() }),
  z.strictObject({ kind: z.literal('SWITCH_PLAN'), planId: id }),
  z.strictObject({ kind: z.literal('SET_PLAN'), plan: z.unknown() }),
  z.strictObject({ kind: z.literal('REMOVE_PLAN'), planId: id }),
  z.strictObject({ kind: z.literal('RESTORE'), document: z.unknown() }),
  // The four buttons of a one-off («عابرة», RE2f): «مدّدها» · «خلّصها هلق» · «خليها دايمة» · «استعمليها تاني» (an ended one → a fresh rule).
  z.strictObject({ kind: z.literal('EXTEND_ONEOFF'), ruleId: id, byMinutes: z.number().optional(), toDate: z.string().optional(), byCount: z.number().optional() }),
  z.strictObject({ kind: z.literal('END_ONEOFF'), ruleId: id }),
  z.strictObject({ kind: z.literal('KEEP_ONEOFF'), ruleId: id }),
  z.strictObject({ kind: z.literal('REUSE_ONEOFF'), ruleId: id, newId: id, nameAr: z.string().optional(), end: z.unknown().optional() }),
]);
/** `confirmProtected`: the owner confirmed, in the dialog, a change that touches a PROTECTION (P1b). */
const PutBody = z.strictObject({ storeId: z.string().max(64).optional(), change: ChangeShape, when: When.optional(), confirmProtected: z.boolean().optional(), savedAt: ReadAt });
const CheckBody = z.strictObject({ storeId: z.string().max(64).optional(), action: z.literal('check'), change: ChangeShape.optional(), when: When.optional(), confirmProtected: z.boolean().optional() });
const RevertBody = z.strictObject({ storeId: z.string().max(64).optional(), action: z.literal('revert'), version: Version.optional(), when: When.optional(), confirmProtected: z.boolean().optional(), savedAt: ReadAt });

/** The body's `savedAt` as the storage takes it: absent = not judged (as before). */
const readOf = (savedAt: string | null | undefined): EngineRead => (savedAt === undefined ? undefined : { savedAt });

/** A refused write → its 409, in Arabic. */
const refusedWrite = (result: Exclude<EngineSaveResult, { ok: true }>, savedSinceAr = SAVED_SINCE_AR) =>
  result.reason === 'CONFLICT'
    ? refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts: result.conflicts })
    : result.reason === 'SAVED_SINCE'
      ? refuse(409, 'SAVED_SINCE', savedSinceAr)
      : refuse(409, 'NO_SUCH_VERSION', 'ما في نسخة قبل هاي ترجعلها.');

type Refusal = { field: string; errorAr: string };
type Parsed<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

const BAD_BODY_AR = 'الطلب مش مفهوم — راجع شكل التعديل المطلوب.';
const firstIssue = (e: z.ZodError): Refusal => ({ field: e.issues[0]?.path.join('.') || 'body', errorAr: BAD_BODY_AR });

/** The body's `change` as the typed edit the guard takes — the rule, plan and document checked by the model's own validators. The latest document is read for an edit's patch. */
function changeOf(raw: z.infer<typeof ChangeShape>, latest: EngineDocument, clock: { now: Date; today: string }): Parsed<EngineChange> {
  const bad = (field: string, errorAr: string): Parsed<EngineChange> => ({ ok: false, refusal: { field, errorAr } });
  const known = (ruleId: string) => latest.rules.some((r) => r.id === ruleId);
  switch (raw.kind) {
    case 'SAVE_RULE': {
      const rule = validateRule(raw.rule);
      return rule.ok ? { ok: true, value: { kind: 'SAVE_RULE', rule: rule.value, assignment: raw.assignment, scheduled: raw.scheduled } } : bad(`change.rule.${rule.field}`, rule.errorAr);
    }
    case 'EDIT_RULE': {
      const was = latest.rules.find((r) => r.id === raw.ruleId);
      if (!was) return bad('change.ruleId', 'القاعدة مش موجودة.');
      if ('id' in raw.patch) return bad('change.patch.id', 'رقم القاعدة ما بينغيّر.');
      const merged = validateRule({ ...was, ...raw.patch });
      return merged.ok ? { ok: true, value: { kind: 'EDIT_RULE', ruleId: raw.ruleId, patch: raw.patch as Partial<Omit<Rule, 'id'>> } } : bad(`change.patch.${merged.field}`, merged.errorAr);
    }
    case 'REMOVE_RULE':
    case 'ASSIGN':
    case 'SWITCH_RULE':
      return known(raw.ruleId) ? { ok: true, value: raw } : bad('change.ruleId', 'القاعدة مش موجودة.');
    case 'SWITCH_PLAN':
      return latest.plans.some((p) => p.id === raw.planId) ? { ok: true, value: raw } : bad('change.planId', 'الخطة مش موجودة.');
    case 'REMOVE_PLAN':
      return latest.plans.some((p) => p.id === raw.planId) ? { ok: true, value: raw } : bad('change.planId', 'الخطة مش موجودة.');
    case 'SET_PLAN': {
      const plan = validatePlan(raw.plan);
      return plan.ok ? { ok: true, value: { kind: 'SET_PLAN', plan: plan.value } } : bad(`change.plan.${plan.field}`, plan.errorAr);
    }
    case 'RESTORE': {
      const document = validateEngineDocument(raw.document);
      return document.ok ? { ok: true, value: { kind: 'RESTORE', document: document.value } } : bad(`change.document.${document.field}`, document.errorAr);
    }
    case 'EXTEND_ONEOFF':
    case 'END_ONEOFF':
    case 'KEEP_ONEOFF':
    case 'REUSE_ONEOFF': {
      const made = oneOffChange(latest, raw, clock.now, clock.today);
      return made.ok ? { ok: true, value: made.value } : bad(made.field, made.errorAr);
    }
  }
}

/** The audit line's `did`, by the kind of the change. */
const DID: Partial<Record<z.infer<typeof ChangeShape>['kind'], string>> = { EXTEND_ONEOFF: 'ONEOFF_EXTENDED', END_ONEOFF: 'ONEOFF_ENDED', KEEP_ONEOFF: 'ONEOFF_KEPT', REUSE_ONEOFF: 'ONEOFF_REUSED' };
const DID_PLAN_REMOVED = 'PLAN_REMOVED';
const ONE_OFF_KINDS: readonly string[] = Object.keys(DID);
const NOT_IN_FORCE_AR = 'القاعدة لسا ما اشتغلت (معلّقة لوقتها) — ما في شي تخلّصيه هلق. الغي التعديل المعلّق بدل هيك.';

// ───────────────────────── the answer ─────────────────────────

/** The registry entries that really work today (`WIRED`, each with its proof test) — the editor lists only these. */
const wiredEntries = (): string[] =>
  [
    ...FIELDS.map((e) => ['field', e] as const),
    ...BUCKETS.map((e) => ['bucket', e] as const),
    ...OPERATORS.map((e) => ['operator', e] as const),
    ...SORT_PIECES.map((e) => ['piece', e] as const),
    ...ACTIONS.map((e) => ['action', e] as const),
    ...EVENTS.map((e) => ['event', e] as const),
  ]
    .filter(([, e]) => e.status === 'WIRED')
    .map(([kind, e]) => `${kind}:${e.key}`);

type DoorContext = Awaited<ReturnType<typeof readDoorContext>>;

function answer(ask: { storeId: string; doc: EngineStoreDocument | null; unreadable: boolean; context: DoorContext; now: Date; nextStart: Date }) {
  const { inForce, pending } = engineAt(ask.doc, ask.now.getTime());
  const judged = conflictsOfStored(ask.doc, ask.context, ask.now);
  return {
    rulesEngine: {
      storeId: ask.storeId,
      enabled: inForce.enabled,
      document: inForce,
      conflicts: judged.inForce,
      pending: pending && { document: pending.document, effectiveAt: pending.effectiveAt, byUserId: pending.byUserId, conflicts: judged.pending },
      previous: (ask.doc?.previous ?? []).map((p, version) => ({ version, document: p.rule, replacedAt: p.replacedAt, byUserId: p.byUserId })),
      savedAt: ask.doc?.savedAt ?? null,
      byUserId: ask.doc?.byUserId ?? null,
      unreadable: ask.unreadable,
      nextWorkStart: ask.nextStart.toISOString(),
      wired: wiredEntries(),
    },
  };
}

type Who = Awaited<ReturnType<typeof requireRulesView>>;
const seesNames = (who: Who) => can(who, 'users.view');

export async function GET(): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-rules-engine:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const now = new Date();
    const stored = await readEngineDocument(db, companyId, storeId);
    const context = await readDoorContext({ companyId, storeId, country, seesNames: seesNames(viewer), now });
    return NextResponse.json({ ...answer({ storeId, doc: stored.doc, unreadable: stored.unreadable, context, now, nextStart: nextWorkStart(now, country) }), canEdit: can(viewer, 'confirmation.rules_edit') });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/** The environment of one save: the desk read now, the country's next work start, and who saves. */
async function saveEnv(ask: { companyId: string; storeId: string; country: Awaited<ReturnType<typeof requireContext>>['country']; editor: Who; userId: string; now: Date }): Promise<EngineSaveEnv> {
  const context = await readDoorContext({ companyId: ask.companyId, storeId: ask.storeId, country: ask.country, seesNames: seesNames(ask.editor), now: ask.now });
  return { now: ask.now, nextWorkStart: nextWorkStart(ask.now, ask.country), byUserId: ask.userId, context };
}

const whenOf = (raw: EngineWhen | undefined, fallback: EngineWhen): EngineWhen => raw ?? fallback;

async function audit(ask: { companyId: string; userId: string; storeId: string; before: EngineDocument | null; after: EngineStoreDocument; when: EngineWhen; did: string; version?: number }) {
  const was = ask.before ?? EMPTY_ENGINE_DOCUMENT;
  await logAudit({
    companyId: ask.companyId, userId: ask.userId, action: 'RULES_ENGINE_CHANGED', entity: 'Store', entityId: ask.storeId,
    previousData: { enabled: was.enabled, rules: was.rules.length, plans: was.plans.length },
    newData: { did: ask.did, version: ask.version ?? null, changes: describeChange(ask.before, ask.after.current), when: ask.when, effectiveAt: ask.after.effectiveAt, rules: ask.after.current.rules.length, plans: ask.after.current.plans.length },
  });
}

async function respond(ask: { storeId: string; doc: EngineStoreDocument; context: DoorContext; now: Date; country: Awaited<ReturnType<typeof requireContext>>['country']; warnings?: unknown[] }) {
  return NextResponse.json({ ...answer({ storeId: ask.storeId, doc: ask.doc, unreadable: false, context: ask.context, now: ask.now, nextStart: nextWorkStart(ask.now, ask.country) }), warnings: ask.warnings ?? [] });
}

export async function PUT(req: Request): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    const slow = limited(`confirmation-rules-engine-save:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const body = PutBody.safeParse(await req.json().catch(() => null));
    if (!body.success) return refuse(400, 'INVALID_RULES_ENGINE_CHANGE', BAD_BODY_AR, { field: firstIssue(body.error).field });
    if (body.data.storeId && body.data.storeId !== storeId) return refuse(409, 'STORE_MOVED', STORE_MOVED_AR);
    const stored = await readEngineDocument(db, companyId, storeId);
    if (stored.unreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    const read = readOf(body.data.savedAt);
    // Said early for every kind (the one-off's «خلّصها هلق» writes in place, not through `saveEngine`); the save itself judges it again under its row lock.
    if (savedSince(stored.doc, read)) return refuse(409, 'SAVED_SINCE', SAVED_SINCE_AR);
    const latest = stored.doc?.current ?? EMPTY_ENGINE_DOCUMENT;
    const now = new Date();
    const change = changeOf(body.data.change, latest, { now, today: momentOf(now, country.timezone).date });
    if (!change.ok) return refuse(400, 'INVALID_RULES_ENGINE_CHANGE', change.refusal.errorAr, { field: change.refusal.field });

    const oneOff = ONE_OFF_KINDS.includes(body.data.change.kind);
    // A one-off's buttons act at once; any other edit waits for the next work start unless it says «هلق».
    const when = whenOf(body.data.when, oneOff ? 'NOW' : 'NEXT_WORK_START');
    const env = await saveEnv({ companyId, storeId, country, editor, userId: user.id, now });
    if (body.data.change.kind === 'END_ONEOFF') {
      // «خلّصها هلق»: the end is written where the ends job writes it — in place, in every version, no version added — and the base is back at the very next pull.
      const result = await endOneOffs(db, { companyId, storeId }, [{ ruleId: body.data.change.ruleId, reason: 'MANUAL' }], { now, context: env.context });
      if (result.refused.length > 0) return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts: result.refused });
      if (result.ended.length === 0) return refuse(409, 'ONEOFF_NOT_IN_FORCE', NOT_IN_FORCE_AR);
      const after = await readEngineDocument(db, companyId, storeId);
      if (!after.doc) return refuse(409, 'ONEOFF_NOT_IN_FORCE', NOT_IN_FORCE_AR);
      await audit({ companyId, userId: user.id, storeId, before: stored.doc?.current ?? null, after: after.doc, when: 'NOW', did: 'ONEOFF_ENDED' });
      return respond({ storeId, doc: after.doc, context: env.context, now, country });
    }
    const saved = await saveEngine(db, { companyId, storeId }, body.data.confirmProtected ? { ...change.value, confirmProtected: true } : change.value, when, env, read);
    if (!saved.ok) return refusedWrite(saved);
    await audit({ companyId, userId: user.id, storeId, before: stored.doc?.current ?? null, after: saved.doc, when, did: body.data.change.kind === 'REMOVE_PLAN' ? DID_PLAN_REMOVED : (DID[body.data.change.kind] ?? 'SAVED') });
    return respond({ storeId, doc: saved.doc, context: env.context, now, country, warnings: saved.warnings });
  } catch (error) {
    if (error instanceof EngineUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    const raw: unknown = await req.json().catch(() => null);
    const action = raw && typeof raw === 'object' ? (raw as { action?: unknown }).action : undefined;
    if (action !== 'check' && action !== 'revert') return refuse(400, 'UNKNOWN_ACTION', 'الطلب لازم يكون «رجّع» أو «افحص» بس.');
    const slow = limited(action === 'check' ? `confirmation-rules-engine-check:${user.id}` : `confirmation-rules-engine-save:${user.id}`, action === 'check' ? CHECKS_PER_WINDOW : READS_PER_WINDOW);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);
    const claimed = (raw as { storeId?: unknown }).storeId;
    if (typeof claimed === 'string' && claimed && claimed !== storeId) return refuse(409, 'STORE_MOVED', STORE_MOVED_AR);

    const stored = await readEngineDocument(db, companyId, storeId);
    if (stored.unreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    const now = new Date();
    const env = await saveEnv({ companyId, storeId, country, editor, userId: user.id, now });

    if (action === 'check') return await check(raw, { stored, env, now, storeId });

    const body = RevertBody.safeParse(raw);
    if (!body.success) return refuse(400, 'INVALID_REVERT', 'رقم النسخة لازم يكون رقم صحيح من القائمة.', { field: firstIssue(body.error).field });
    const when = whenOf(body.data.when, 'NOW');
    const was = engineAt(stored.doc, now.getTime());
    const cancelling = body.data.version === undefined && was.pending !== null;
    const result = await revertEngine(db, { companyId, storeId }, { version: body.data.version, when, confirmProtected: body.data.confirmProtected }, env, readOf(body.data.savedAt));
    if (!result.ok) return refusedWrite(result, VERSIONS_MOVED_AR);
    await audit({ companyId, userId: user.id, storeId, before: stored.doc?.current ?? null, after: result.doc, when, did: cancelling ? 'CANCELLED' : 'REVERTED', version: body.data.version ?? 0 });
    return respond({ storeId, doc: result.doc, context: env.context, now, country, warnings: result.warnings });
  } catch (error) {
    if (error instanceof EngineUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}

/** POST { action: 'check' } — what a save of this change would be told (nothing written). With no change: what is wrong with the stored rules now. */
async function check(raw: unknown, ask: { stored: Awaited<ReturnType<typeof readEngineDocument>>; env: EngineSaveEnv; now: Date; storeId: string }) {
  const body = CheckBody.safeParse(raw);
  if (!body.success) return refuse(400, 'INVALID_RULES_ENGINE_CHANGE', BAD_BODY_AR, { field: firstIssue(body.error).field });
  const stored = ask.stored.doc;
  if (!body.data.change) {
    const judged = conflictsOfStored(stored, ask.env.context, ask.now);
    return NextResponse.json({ conflicts: judged.inForce.filter((c) => c.severity === 'ERROR'), warnings: judged.inForce.filter((c) => c.severity === 'WARN'), pending: judged.pending });
  }
  const latest = stored?.current ?? EMPTY_ENGINE_DOCUMENT;
  const change = changeOf(body.data.change, latest, { now: ask.now, today: momentOf(ask.now, ask.env.context.desk.timezone).date });
  if (!change.ok) return refuse(400, 'INVALID_RULES_ENGINE_CHANGE', change.refusal.errorAr, { field: change.refusal.field });
  const when = whenOf(body.data.when, ONE_OFF_KINDS.includes(body.data.change.kind) ? 'NOW' : 'NEXT_WORK_START');
  const instant = when === 'NEXT_WORK_START' && ask.env.nextWorkStart.getTime() > ask.now.getTime() ? ask.env.nextWorkStart : ask.now;
  const result = applyChange({ document: latest, context: { ...ask.env.context, instant } }, ownedKept(body.data.confirmProtected ? { ...change.value, confirmProtected: true } : change.value, latest));
  return NextResponse.json(result.ok ? { conflicts: [], warnings: result.warnings } : { conflicts: result.conflicts, warnings: [] });
}
