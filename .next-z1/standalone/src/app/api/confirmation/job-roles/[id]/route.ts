import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { logAudit } from '@/lib/audit';
import { resolveAudience } from '@/lib/notification-audience';
import { DESK_KEYS } from '@/lib/desk-readiness';
import { forgetConfirmationRules } from '@/lib/employee-numbers';
import { readMembers, readRoleName, readShifts, rulesUsingRole } from '@/lib/confirmation-job-roles';

/**
 * PATCH /api/confirmation/job-roles/[id] — `confirmation.rules_edit` AND `users.view`, a role of the OPEN store.
 *
 *   { action: 'save', name, memberIds, shifts }  → the role as written: its name, ALL its holders and its WHOLE weekly
 *                                                  schedule, replaced in one transaction. A new holder or shift line
 *                                                  names somebody on the store's desk; whoever it already holds may stay.
 *   { action: 'stop' } / { action: 'start' }     → stopped, never deleted; refused while a running rule names it.
 * A rule follows the change at its next read — nothing is written on any rule.
 */

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requireRulesEdit();
    await requirePermission('users.view');
    if (!storeId) return refuse(400, 'STORE_REQUIRED', 'اختار متجر من فوق أول.');
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const action = body?.action;
    if (action !== 'save' && action !== 'stop' && action !== 'start') return refuse(400, 'UNKNOWN_ACTION', 'الطلب مش مفهوم.', { field: 'action' });

    const role = await db.confirmationJobRole.findFirst({
      where: { id, companyId, storeId },
      select: { id: true, name: true, isActive: true, members: { select: { userId: true } }, shifts: { select: { userId: true, weekday: true, hoursFrom: true, hoursTo: true } } },
    });
    if (!role) return refuse(404, 'ROLE_NOT_FOUND', 'ما لقينا هالدور بهالمتجر.');
    const before = {
      name: role.name,
      isActive: role.isActive,
      memberIds: role.members.map((m) => m.userId),
      shifts: role.shifts.map((s) => ({ weekday: s.weekday, from: s.hoursFrom, to: s.hoursTo, userId: s.userId })),
    };

    if (action !== 'save') {
      if (action === 'stop') {
        const used = await rulesUsingRole(companyId, id);
        if (used.length) return refuse(409, 'ROLE_IN_USE', `الدور مستعمل بقاعدة شغّالة (${used.map((n) => `«${n}»`).join('، ')}) — وقّف القاعدة أول.`);
      }
      const isActive = action === 'start';
      await db.confirmationJobRole.updateMany({ where: { id, companyId, storeId }, data: { isActive } });
      forgetConfirmationRules(companyId);
      await logAudit({ companyId, userId: user.id, action: isActive ? 'CONFIRMATION_JOB_ROLE_STARTED' : 'CONFIRMATION_JOB_ROLE_STOPPED', entity: 'ConfirmationJobRole', entityId: id, previousData: before, newData: { isActive } });
      return NextResponse.json({ id, isActive });
    }

    const name = readRoleName(body?.name);
    if (!name.ok) return refuse(400, name.code, name.errorAr, { field: name.field });
    const desk = await resolveAudience({ companyId, storeId, audience: { anyPermission: DESK_KEYS } });
    const onDesk = desk.map((p) => p.id);
    const members = readMembers(body?.memberIds, new Set([...onDesk, ...before.memberIds]));
    if (!members.ok) return refuse(400, members.code, members.errorAr, { field: members.field });
    const shifts = readShifts(body?.shifts, new Set([...onDesk, ...before.shifts.map((s) => s.userId)]));
    if (!shifts.ok) return refuse(400, shifts.code, shifts.errorAr, { field: shifts.field });
    const clash = await db.confirmationJobRole.findFirst({ where: { companyId, storeId, name: name.name, id: { not: id } }, select: { id: true } });
    if (clash) return refuse(409, 'ROLE_EXISTS', 'في دور بهالاسم بهالمتجر.', { field: 'name' });

    await db.$transaction(async (tx) => {
      await tx.confirmationJobRole.updateMany({ where: { id, companyId, storeId }, data: { name: name.name } });
      await tx.confirmationJobRoleMember.deleteMany({ where: { jobRoleId: id, companyId } });
      if (members.ids.length) await tx.confirmationJobRoleMember.createMany({ data: members.ids.map((userId) => ({ companyId, jobRoleId: id, userId })) });
      await tx.confirmationShift.deleteMany({ where: { jobRoleId: id, companyId } });
      if (shifts.shifts.length) {
        await tx.confirmationShift.createMany({
          data: shifts.shifts.map((s) => ({ companyId, jobRoleId: id, userId: s.userId, weekday: s.weekday, hoursFrom: s.from, hoursTo: s.to })),
        });
      }
    });
    forgetConfirmationRules(companyId);
    const after = { name: name.name, isActive: role.isActive, memberIds: members.ids, shifts: shifts.shifts };
    await logAudit({ companyId, userId: user.id, action: 'CONFIRMATION_JOB_ROLE_CHANGED', entity: 'ConfirmationJobRole', entityId: id, previousData: before, newData: after });
    return NextResponse.json({ id, ...after });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
