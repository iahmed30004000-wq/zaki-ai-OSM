import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { nextWorkStart } from '@/lib/confirmation-rule-settings';
import { requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { EMPTY_ENGINE_DOCUMENT, ENGINE_LIMITS, type Experiment } from '@/lib/confirmation-center/rules-engine/model';
import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';
import { readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import { EngineUnreadable, describeChange, engineAt, readEngineDocument, saveExperiment, savedSince, type EngineRead, type EngineSaveEnv } from '@/lib/confirmation-center/rules-engine/storage';
import { judgeExperiment, lastDayOf, planExperiment } from '@/lib/confirmation-center/rules-engine/analysis/experiment';
import { openReadDoor, refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';
import { readCohort } from '@/app/api/settings/confirmation-center/rules-engine/analysis/read-analysis';

/**
 * GET/POST /api/settings/confirmation-center/rules-engine/experiments — «تجربة» (RE5c): alternate two rules on alternate days for N days, and name the winner when the sample is enough.
 *
 *  · GET  (`confirmation.rules_view`; a supervisor sees results) → the store's experiments with their verdict (`judgeExperiment`: after the last day AND ≥ 30 orders per arm, else «لسا ما كمّلت عيّنة كافية»).
 *         READS only (the one cohort read the analysis uses); no customer field and no money.
 *  · POST { action: 'start', nameAr, ruleAId, ruleBId, startDate, days, id? } (`rules_edit`) → plans N dated copies of the two rules (day 1 A, day 2 B …) and saves them with the record in ONE judgement by the guard:
 *         a conflict is 409 `RULE_CONFLICTS` and nothing is written. The engine must be ON (otherwise nothing would alternate).
 *  · POST { action: 'cancel', id } (`rules_edit`) → the generated rules are switched OFF (never deleted) and the record says CANCELLED. Never refused by a conflict: it only returns the base.
 *  · Both take an optional `savedAt` (D-11, option ب): the `savedAt` the editor's page read. When somebody saved the rules since, the answer is 409 `SAVED_SINCE` and nothing is written (judged
 *         again under the row lock of the write); on success the answer carries the new `savedAt`, which the editor takes as its own — so her own experiment never refuses her next «احفظ».
 *         Absent = as before.
 * One audit row each: `RULES_ENGINE_EXPERIMENT_STARTED` / `RULES_ENGINE_EXPERIMENT_CANCELLED` (the experiment's own name and the changes as sentences — no customer field). The end is written by the ends job.
 */
const WINDOW_MS = 60_000;
const WRITES_PER_WINDOW = 20;
const TOO_MANY_AR = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const STORE_AR = 'اختار متجر من فوق أول.';
const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';
const BAD_BODY_AR = 'الطلب مش مفهوم — راجع شكل التجربة المطلوبة.';
const CONFLICTS_AR = 'في تعارض بالقواعد، فما انحفظ إشي. صلّح كل تعارض وجرّب.';
const ENGINE_OFF_AR = 'المحرك الجديد مطفي — شغّليه أول، وإلا ما في إشي بيتناوب.';
const NO_EXPERIMENT_AR = 'ما في تجربة بهالمعرّف.';
const NOT_RUNNING_AR = 'هاي التجربة مو شغّالة — ما في شي تلغيه.';
const SAVED_SINCE_AR = 'حدا حفظ القواعد بعد ما فتحت الصفحة، فما انعمل إشي بالتجربة. حمّل الصفحة من جديد وجرّب.';
const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 92;

const id = z.string().regex(ENGINE_LIMITS.idPattern);
/** The `savedAt` the editor's page read: an ISO instant, or null when nothing was stored. */
const ReadAt = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s))).nullable().optional();
const StartBody = z.strictObject({ action: z.literal('start'), nameAr: z.string().max(200), ruleAId: id, ruleBId: id, startDate: z.string().max(10), days: z.number(), id: id.optional(), savedAt: ReadAt });
const CancelBody = z.strictObject({ action: z.literal('cancel'), id, savedAt: ReadAt });
const readOf = (savedAt: string | null | undefined): EngineRead => (savedAt === undefined ? undefined : { savedAt });

export async function GET() {
  try {
    const gate = await openReadDoor('experiments', { reads: 20 });
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, canEdit } = gate.open;
    const now = new Date();
    const today = momentOf(now, ctx.country.timezone).date;
    const inForce = engineAt(stored, now.getTime()).inForce;
    const experiments = inForce.experiments ?? [];
    const names = new Map(inForce.rules.map((r) => [r.id, r.nameAr]));
    const rules = inForce.rules.filter((r) => !r.id.startsWith('exp-')).map((r) => ({ ruleId: r.id, nameAr: r.nameAr }));
    if (experiments.length === 0) return NextResponse.json({ storeId: ctx.storeId, today, canEdit, engineEnabled: inForce.enabled, rules, experiments: [], truncated: false });
    const firstMs = Math.min(...experiments.map((e) => Date.parse(`${e.startDate}T00:00:00Z`)));
    const fromMs = Math.max(firstMs - DAY_MS, now.getTime() - MAX_RANGE_DAYS * DAY_MS);
    const cohort = await readCohort(gate.open, fromMs, now.getTime());
    return NextResponse.json({
      storeId: ctx.storeId, today, canEdit, engineEnabled: inForce.enabled, rules, truncated: cohort.truncated,
      experiments: experiments.map((e) => ({ ...e, lastDay: lastDayOf(e), ruleANameAr: names.get(e.ruleAId) ?? e.ruleAId, ruleBNameAr: names.get(e.ruleBId) ?? e.ruleBId, verdict: judgeExperiment(e, cohort.orders, today, (r) => names.get(r) ?? r) })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

const newId = (): string => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requireRulesEdit();
    const limit = rateLimit(`confirmation-rules-engine-experiments-save:${user.id}`, WRITES_PER_WINDOW, WINDOW_MS);
    if (!limit.allowed) return NextResponse.json({ error: TOO_MANY_AR, errorAr: TOO_MANY_AR, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const raw: unknown = await req.json().catch(() => null);
    const action = raw && typeof raw === 'object' ? (raw as { action?: unknown }).action : undefined;
    if (action !== 'start' && action !== 'cancel') return refuse(400, 'UNKNOWN_ACTION', 'الطلب لازم يكون «ابدأ» أو «الغي» بس.');
    const stored = await readEngineDocument(db, companyId, storeId);
    if (stored.unreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    const now = new Date();
    const latest = stored.doc?.current ?? EMPTY_ENGINE_DOCUMENT;
    const today = momentOf(now, country.timezone).date;

    let experiment: Experiment | undefined;
    let did: 'STARTED' | 'CANCELLED';
    let change;
    let env: EngineSaveEnv;
    let read: EngineRead;
    if (action === 'start') {
      const body = StartBody.safeParse(raw);
      if (!body.success) return refuse(400, 'INVALID_EXPERIMENT', BAD_BODY_AR);
      read = readOf(body.data.savedAt);
      if (savedSince(stored.doc, read)) return refuse(409, 'SAVED_SINCE', SAVED_SINCE_AR);
      if (!latest.enabled) return refuse(409, 'ENGINE_OFF', ENGINE_OFF_AR);
      const context = await readDoorContext({ companyId, storeId, country, seesNames: false, now });
      // The weekdays on which an assigned girl rests get no copy (the guard refuses a rule on a rest day); the base works them.
      const people = latest.assignments.filter((a) => a.ruleId === body.data.ruleAId || a.ruleId === body.data.ruleBId);
      const users = new Set(people.flatMap((a) => a.userIds));
      const roles = new Set(people.flatMap((a) => a.roleIds));
      const off = [...new Set(context.desk.agents.filter((g) => users.has(g.id) || g.jobRoleIds.some((r) => roles.has(r))).flatMap((g) => g.restDays))];
      const planned = planExperiment(latest, { id: body.data.id ?? newId(), nameAr: body.data.nameAr, ruleAId: body.data.ruleAId, ruleBId: body.data.ruleBId, startDate: body.data.startDate, days: body.data.days }, today, off);
      if (!planned.ok) return refuse(400, 'INVALID_EXPERIMENT', planned.errorAr);
      experiment = planned.value.experiment;
      change = planned.value.change;
      env = { now, nextWorkStart: nextWorkStart(now, country), byUserId: user.id, context };
      did = 'STARTED';
    } else {
      const body = CancelBody.safeParse(raw);
      if (!body.success) return refuse(400, 'INVALID_EXPERIMENT', BAD_BODY_AR);
      read = readOf(body.data.savedAt);
      if (savedSince(stored.doc, read)) return refuse(409, 'SAVED_SINCE', SAVED_SINCE_AR);
      const found = (latest.experiments ?? []).find((e) => e.id === body.data.id);
      if (!found) return refuse(404, 'NO_EXPERIMENT', NO_EXPERIMENT_AR);
      if (found.status !== 'RUNNING') return refuse(409, 'NOT_RUNNING', NOT_RUNNING_AR);
      experiment = found;
      env = { now, nextWorkStart: nextWorkStart(now, country), byUserId: user.id, context: await readDoorContext({ companyId, storeId, country, seesNames: false, now }) };
      change = { kind: 'STOP_EXPERIMENT' as const, experimentId: found.id, status: 'CANCELLED' as const, at: now.toISOString() };
      did = 'CANCELLED';
    }

    const saved = await saveExperiment(db, { companyId, storeId }, change, env, read);
    if (!saved.ok) {
      if (saved.reason === 'SAVED_SINCE') return refuse(409, 'SAVED_SINCE', SAVED_SINCE_AR);
      return saved.reason === 'CONFLICT' ? NextResponse.json({ error: CONFLICTS_AR, errorAr: CONFLICTS_AR, code: 'RULE_CONFLICTS', conflicts: saved.conflicts }, { status: 409 }) : refuse(409, 'NO_SUCH_VERSION', 'ما انحفظ إشي.');
    }
    await logAudit({
      companyId, userId: user.id, action: did === 'STARTED' ? 'RULES_ENGINE_EXPERIMENT_STARTED' : 'RULES_ENGINE_EXPERIMENT_CANCELLED', entity: 'Store', entityId: storeId,
      previousData: { experiment: experiment.nameAr },
      newData: { experiment: experiment.nameAr, days: experiment.days, startDate: experiment.startDate, changes: describeChange(stored.doc?.current ?? null, saved.doc.current) },
    });
    const after = engineAt(saved.doc, now.getTime()).inForce;
    return NextResponse.json({ experiment: (after.experiments ?? []).find((e) => e.id === experiment.id) ?? experiment, warnings: saved.warnings, savedAt: saved.doc.savedAt });
  } catch (error) {
    if (error instanceof EngineUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
