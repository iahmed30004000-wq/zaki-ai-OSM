import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { forcedHourConflictsOf } from '@/lib/confirmation-center/routing-check';
import { logAudit } from '@/lib/audit';
import { nextWorkStart } from '@/lib/confirmation-rule-settings';
import { CONFIRMATION_RULE_KINDS, overlapRefusal, validateConfirmationRuleRow, type ConfirmationRuleRow } from '@/lib/confirmation-rules';
import { forgetConfirmationRules } from '@/lib/employee-numbers';
import { activeRowsFresh, activeRowsWithRoles, endAfter, lockRulesOf, previewAtTheDoor, startOf } from '@/lib/confirmation-own-rules';
import { ROLE_NOT_OF_STORE_AR, rolesBelongToStore } from '@/lib/confirmation-job-roles';
import { withRoleBook } from '@/lib/store-roles';

/**
 * PATCH /api/confirmation/rules/[id] — STOP, RENAME, OR CHANGE THE DATES of one of the owner's rules (request Q4c, 21/11). `confirmation.rules_edit` (decision R4).
 *
 *   { action: 'stop' }                                  → `isActive: false`. The row stays — there is no delete, and nothing here deletes.
 *   { action: 'rename', name }                          → the new name, checked by the table's validator.
 *   { action: 'dates', days, start? }                   → the end becomes `days` after the start (empty = until stopped); `start` («هلق» / «من بداية الدوام
 *                                                         الجاي») only while the rule has not begun. Checked again against the other active rules.
 * A stopped rule changes no more (a new one is written instead). One audit row per change, with the before and the after; the rules cache of this process is
 * forgotten at once.
 *
 *   { action: 'roles', jobRoleIds, excludeShiftRoleIds, preview? } → «حوّل لأدوار» (the owner, 29/11: no rule tied to a name). `users.view` too. ONLY the two role
 *                                                         columns are written: the names stay on the row, unread while a job role is named, so an older release binds
 *                                                         exactly whom it bound. Allowed on a stopped rule (it changes nothing that runs). `preview: true` writes
 *                                                         nothing and answers whom the rule would reach NOW. Both lists empty → back to the names, only while there are names.
 */

const ACTIONS = ['stop', 'rename', 'dates', 'roles'] as const;
const AUDIT: Record<(typeof ACTIONS)[number], string> = {
  stop: 'CONFIRMATION_OWN_RULE_STOPPED',
  rename: 'CONFIRMATION_OWN_RULE_RENAMED',
  dates: 'CONFIRMATION_OWN_RULE_DATES_CHANGED',
  roles: 'CONFIRMATION_OWN_RULE_ROLES_CHANGED',
};

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

type Ctx = Awaited<ReturnType<typeof requireContext>>;

const FORCED_CONFLICT_AR = 'القاعدة بتتعارض مع الساعات الإجبارية بإعدادات المتجر، فما انحفظ إشي.';

/** «حوّل لأدوار» — see the header. Writes the two role columns and nothing else. */
async function moveToRoles(ask: { row: ConfirmationRuleRow; body: Record<string, unknown>; userId: string; companyId: string; storeId: Ctx['storeId']; country: Ctx['country'] }) {
  const { row, body, userId, companyId, storeId, country } = ask;
  const list = (v: unknown) => (Array.isArray(v) && v.length > 0 ? v : null);
  const next: ConfirmationRuleRow = { ...row, jobRoleIds: list(body.jobRoleIds), excludeShiftRoleIds: list(body.excludeShiftRoleIds) };
  // Taking the roles off a rule written for roles only would leave it about everyone, or about nobody it can say.
  const noNames = row.kind === 'ROUTING' ? !(row.payload as { toUserIds?: unknown[] } | null)?.toUserIds?.length : Array.isArray(row.userIds) && row.userIds.length === 0;
  if (!next.jobRoleIds && !next.excludeShiftRoleIds && noNames) {
    return refuse(409, 'RULE_NO_NAMES', 'هالقاعدة انكتبت لأدوار بس — ما إلها أسماء ترجع إلها. وقّفها إذا ما بدك ياها.', { field: 'jobRoleIds' });
  }
  const checked = validateConfirmationRuleRow(next);
  if (!checked.ok) return refuse(400, checked.code, checked.errorAr, { field: checked.field });
  const [rule] = await withRoleBook(db, companyId, [checked.rule]);
  const roleIds = [...(rule.jobRoleIds ?? []), ...(rule.excludeShiftRoleIds ?? [])];
  if (!(await rolesBelongToStore(companyId, row.storeId ?? '', roleIds))) return refuse(400, 'RULE_PEOPLE', ROLE_NOT_OF_STORE_AR, { field: 'jobRoleIds' });
  const others = await activeRowsWithRoles(db, companyId);
  const preview = await previewAtTheDoor(db, { companyId, storeId: row.storeId ?? storeId ?? '', country, rule, nowMs: Date.now(), others: others.filter((o) => o.id !== row.id) });
  if (body.preview === true) return NextResponse.json({ preview });
  // New people may leave a routing rule's new orders only to people the forced hours keep away from «الجديد» (stage 5).
  const uncovered = row.isActive ? await forcedHourConflictsOf({ companyId, storeId: row.storeId ?? storeId ?? '', country, rule, nowMs: Date.now(), seesNames: true }) : [];
  if (uncovered.length > 0) return refuse(409, 'RULE_CONFLICTS', FORCED_CONFLICT_AR, { conflicts: uncovered, field: 'jobRoleIds' });

  const written = await db.$transaction(async (tx) => {
    await lockRulesOf(tx, companyId);
    if (row.isActive) {
      const overlap = overlapRefusal(rule, await activeRowsWithRoles(tx, companyId));
      if (overlap) return { overlap };
    }
    const done = await tx.confirmationRule.updateMany({
      where: { id: row.id, companyId },
      data: { jobRoleIds: rule.jobRoleIds ?? Prisma.DbNull, excludeShiftRoleIds: rule.excludeShiftRoleIds ?? Prisma.DbNull },
    });
    return { count: done.count };
  });
  if (written.overlap) return refuse(409, written.overlap.code, written.overlap.errorAr, { field: 'jobRoleIds', otherRuleId: written.overlap.otherRuleId });
  forgetConfirmationRules(companyId);
  const pickRoles = (r: { jobRoleIds?: unknown; excludeShiftRoleIds?: unknown }) => ({ jobRoleIds: r.jobRoleIds ?? null, excludeShiftRoleIds: r.excludeShiftRoleIds ?? null });
  await logAudit({ companyId, userId, action: AUDIT.roles, entity: 'ConfirmationRule', entityId: row.id, previousData: pickRoles(row), newData: pickRoles(rule) });
  return NextResponse.json({ id: row.id, ...pickRoles(rule), preview });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requireRulesEdit();
    const { id } = await params;

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const action = body?.action;
    if (!(ACTIONS as readonly unknown[]).includes(action)) return refuse(400, 'UNKNOWN_ACTION', 'الطلب لازم يكون «وقّف» أو «غيّر الاسم» أو «غيّر المدة» أو «حوّل لأدوار».', { field: 'action' });

    const stored = await db.confirmationRule.findFirst({
      where: { id, companyId, kind: { in: [...CONFIRMATION_RULE_KINDS] } },
      select: {
        id: true, companyId: true, storeId: true, name: true, kind: true, userIds: true, productId: true, channelKind: true, phase: true,
        hoursFrom: true, hoursTo: true, effectiveFrom: true, effectiveTo: true, isActive: true, payload: true, createdAt: true,
        jobRoleIds: true, excludeShiftRoleIds: true,
      },
    });
    if (!stored) return refuse(404, 'RULE_NOT_FOUND', 'ما لقينا هالقاعدة.');
    const row = stored as ConfirmationRuleRow;
    if (action === 'roles') {
      await requirePermission('users.view');
      return moveToRoles({ row, body: body ?? {}, userId: user.id, companyId, storeId, country });
    }
    if (!row.isActive) return refuse(409, 'RULE_STOPPED', 'هالقاعدة موقوفة — ما بتتعدّل. اكتب قاعدة جديدة بدالها.');

    const now = Date.now();
    let next: ConfirmationRuleRow;
    if (action === 'stop') {
      next = { ...row, isActive: false };
    } else if (action === 'rename') {
      next = { ...row, name: typeof body?.name === 'string' ? body.name : '' };
    } else {
      let from = row.effectiveFrom;
      if (body?.start !== undefined) {
        if (row.effectiveFrom.getTime() <= now) return refuse(409, 'RULE_STARTED', 'القاعدة بلّشت — بدايتها ما بتتغيّر، بس مدتها.', { field: 'start' });
        const start = startOf(body.start, now, nextWorkStart(new Date(now), country));
        if (!start.ok) return refuse(400, start.code, start.errorAr, { field: start.field });
        from = start.from;
      }
      const end = endAfter(from, body?.days);
      if (!end.ok) return refuse(400, end.code, end.errorAr, { field: end.field });
      if (end.to && end.to.getTime() <= now) return refuse(400, 'RULE_DATES', 'هالمدة بتخلص قبل هلق — إذا بدك توقّفها استعمل «وقّفها».', { field: 'days' });
      next = { ...row, effectiveFrom: from, effectiveTo: end.to };
    }

    if (action !== 'stop') {
      const checked = validateConfirmationRuleRow(next);
      if (!checked.ok) return refuse(400, checked.code, checked.errorAr, { field: checked.field });
      next = { ...next, name: checked.rule.name };
    }
    const candidate = action === 'dates' ? validateConfirmationRuleRow(next) : null;
    if (candidate?.ok) {
      const uncovered = await forcedHourConflictsOf({ companyId, storeId: row.storeId ?? storeId ?? '', country, rule: candidate.rule, nowMs: now, seesNames: false });
      if (uncovered.length > 0) return refuse(409, 'RULE_CONFLICTS', FORCED_CONFLICT_AR, { conflicts: uncovered, field: 'days' });
    }

    // New dates are judged against the other rules under the company's rules lock, and written in the same transaction (a save beside it cannot slip between).
    // Written only while it is still active: a stop that raced another stop changes nothing twice.
    const final = next;
    const outcome = await db.$transaction(async (tx) => {
      if (candidate?.ok) {
        await lockRulesOf(tx, companyId);
        const overlap = overlapRefusal(candidate.rule, await activeRowsFresh(tx, companyId));
        if (overlap) return { overlap };
      }
      const done = await tx.confirmationRule.updateMany({
        where: { id, companyId, isActive: true },
        data: { isActive: final.isActive, name: final.name, effectiveFrom: final.effectiveFrom, effectiveTo: final.effectiveTo },
      });
      return { count: done.count };
    });
    if (outcome.overlap) return refuse(409, outcome.overlap.code, outcome.overlap.errorAr, { field: 'days', otherRuleId: outcome.overlap.otherRuleId });
    const written = { count: outcome.count ?? 0 };
    if (written.count === 0) return refuse(409, 'RULE_STOPPED', 'هالقاعدة انوقفت هلق من حدا تاني.');
    forgetConfirmationRules(companyId);

    const pick = (r: ConfirmationRuleRow) => ({ name: r.name, isActive: r.isActive, effectiveFrom: r.effectiveFrom.toISOString(), effectiveTo: r.effectiveTo?.toISOString() ?? null });
    await logAudit({ companyId, userId: user.id, action: AUDIT[action as (typeof ACTIONS)[number]], entity: 'ConfirmationRule', entityId: id, previousData: pick(row), newData: pick(next) });
    return NextResponse.json({ id, ...pick(next) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
