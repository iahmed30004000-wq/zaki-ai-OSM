import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { TEAM_METRIC, TEAM_PERCENT, teamPercentProblem } from '@/lib/commission-team';

/**
 * POST /api/settings/commission/team/rule — «المشرفة تأخذ ٢٠٪ مما حصّلته بناتها» (ج٤ of the commission plan).
 *
 * A rule of its own type (`TEAM_PERCENT`), written here and nowhere else: the ordinary rule door's types are the three a person's own pay has, and a team rule
 * must never be readable as one of them. It is ended through the ordinary door (`PATCH /api/settings/commission`), like every rule — never edited in place.
 */

const schema = z.object({
  supervisorId: z.string().uuid(),
  /** The percent of each entry her people earned. Pre-filled 20 by the editor — never assumed here. */
  percent: z.number(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('commission.manage');

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const { supervisorId, percent, effectiveFrom } = parsed.data;

    const problem = teamPercentProblem(percent);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const from = new Date(`${effectiveFrom}T00:00:00.000Z`);
    if (Number.isNaN(from.getTime()) || from.toISOString().slice(0, 10) !== effectiveFrom) {
      return NextResponse.json({ error: 'تاريخ البداية غير صحيح' }, { status: 400 });
    }

    const supervisor = await db.user.findFirst({ where: { id: supervisorId, companyId, status: 'ACTIVE' }, select: { id: true, name: true } });
    if (!supervisor) return NextResponse.json({ error: 'المشرفة غير موجودة أو غير فعّالة' }, { status: 404 });

    // One percent per supervisor at a time: two rules in force would each take their percent of the same entries.
    const clash = await db.commissionRule.findFirst({
      where: {
        companyId, storeId, type: TEAM_PERCENT, appliesToUserId: supervisorId, isActive: true,
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: from } }],
      },
      select: { id: true },
    });
    if (clash) {
      return NextResponse.json({ error: 'لهذه المشرفة نسبة سارية — أنهِ العمل بها أولاً ثم اكتب الجديدة' }, { status: 409 });
    }

    const rule = await db.commissionRule.create({
      data: {
        companyId,
        // From the session, never the body.
        storeId,
        name: `نسبة المشرفة ${supervisor.name}`,
        appliesToUserId: supervisor.id,
        basis: 'ORDER_DELIVERED',
        type: TEAM_PERCENT,
        value: percent,
        metric: TEAM_METRIC,
        // Never read: a team rule is shared per entry (commission-team.ts), not by span. PER_ORDER keeps it out of every span query.
        period: 'PER_ORDER',
        effectiveFrom: from,
        createdById: user.id,
      },
    });
    await logAudit({
      companyId, userId: user.id, action: 'COMMISSION_TEAM_RULE_CREATED',
      entity: 'CommissionRule', entityId: rule.id, newData: { supervisorId, percent, effectiveFrom },
    });
    return NextResponse.json({ rule: { ...rule, value: Number(rule.value) } }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
