import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { storeDayStart, storeToday } from '@/lib/commission-team';

/** A write that lost a race to the database's own unique index (two people saving at once). */
const isRace = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';

/**
 * Who is under whom for the supervisor's percent (ج٤ of the commission plan) — dated, append-only.
 *
 *   GET    /api/settings/commission/team    the store's supervisions and its supervisor-percent rules
 *   POST   /api/settings/commission/team    put people under a supervisor from a day
 *   PATCH  /api/settings/commission/team    end one on a day (its last day, inclusive)
 *
 * A row is never edited or deleted: ending it sets its end, so an entry written while a person was under her is judged by the table as it stood then.
 * The store and the company come from the session, never the body.
 */

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const assignSchema = z.object({
  supervisorId: z.string().uuid(),
  memberIds: z.array(z.string().uuid()).min(1).max(100),
  from: ymd,
});
const endSchema = z.object({ supervisionId: z.string().uuid(), endsOn: ymd });

export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('commission.view');

    const rows = await db.commissionSupervision.findMany({
      where: { companyId, storeId },
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
    const ids = [...new Set(rows.flatMap((r) => [r.supervisorId, r.memberId]))];
    const users = ids.length ? await db.user.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, name: true } }) : [];
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    // Who can be picked — offered only to a person who may write the table, and only the three fields a picker needs.
    const people = can(user, 'commission.manage')
      ? await db.user.findMany({ where: { companyId, status: 'ACTIVE' }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' }, take: 300 })
      : [];
    const now = new Date();
    return NextResponse.json({
      /** The store's own today, so the editor and the door agree on the day. */
      today: storeToday(country.timezone),
      people,
      supervisions: rows.map((r) => ({
        id: r.id,
        supervisorId: r.supervisorId,
        supervisorName: nameOf.get(r.supervisorId) ?? null,
        memberId: r.memberId,
        memberName: nameOf.get(r.memberId) ?? null,
        validFrom: r.validFrom,
        validTo: r.validTo,
        open: r.validFrom <= now && (!r.validTo || r.validTo > now),
      })),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('commission.manage');

    const parsed = assignSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    const { supervisorId, from } = parsed.data;
    const memberIds = [...new Set(parsed.data.memberIds)];

    if (memberIds.includes(supervisorId)) {
      return NextResponse.json({ error: 'المشرفة لا تكون تحت إشراف نفسها' }, { status: 400 });
    }
    const start = storeDayStart(country.timezone, from);
    if (!start) return NextResponse.json({ error: 'تاريخ البداية غير صحيح' }, { status: 400 });
    // Never backwards: a share is taken of every entry written from the start on, paid ones included — a back-dated start would pay a settled ledger again.
    if (from < storeToday(country.timezone)) return NextResponse.json({ error: 'الإشراف يبدأ من اليوم أو بعده — ما بيرجع للخلف' }, { status: 400 });
    // Nobody writes their own percent: the one who decides what is paid is not the one who is paid it.
    if (supervisorId === user.id) return NextResponse.json({ error: 'ما بتكتب نسبة مشرف لنفسك — اطلب من مالك آخر' }, { status: 403 });

    // All of them are this company's, and working: a person who left earns nothing to take a percent of.
    const people = await db.user.findMany({
      where: { id: { in: [supervisorId, ...memberIds] }, companyId, status: 'ACTIVE' },
      select: { id: true, name: true },
    });
    if (people.length !== memberIds.length + 1) {
      return NextResponse.json({ error: 'المشرفة أو أحد أعضاء الفريق غير موجود أو غير فعّال' }, { status: 404 });
    }

    // ONE supervisor per person at a time: two would each take their percent of the same entry — the same money paid twice.
    const taken = await db.commissionSupervision.findMany({
      where: { companyId, storeId, memberId: { in: memberIds }, OR: [{ validTo: null }, { validTo: { gt: start } }] },
      select: { memberId: true },
    });
    if (taken.length > 0) {
      const names = people.filter((p) => taken.some((t) => t.memberId === p.id)).map((p) => p.name).join('، ');
      return NextResponse.json({ error: `تحت إشراف مشرفة أخرى من هذا التاريخ: ${names} — أنهِ الإشراف الأول أولاً` }, { status: 409 });
    }

    // A supervisor under somebody, or a member who is herself a supervisor, would take a percent of a percent (and two of them, of each other): one level only.
    const chain = await db.commissionSupervision.count({
      where: { companyId, storeId, OR: [{ validTo: null }, { validTo: { gt: start } }], AND: [{ OR: [{ memberId: supervisorId }, { supervisorId: { in: memberIds } }] }] },
    });
    if (chain > 0) {
      return NextResponse.json({ error: 'مستوى إشراف واحد: المشرفة ما بتكون عضواً عند غيرها، والعضو ما بيكون مشرفاً' }, { status: 409 });
    }

    let created;
    try {
      created = await db.$transaction(
        memberIds.map((memberId) =>
          db.commissionSupervision.create({ data: { companyId, storeId, supervisorId, memberId, validFrom: start, createdById: user.id } })
        )
      );
    } catch (e) {
      // The database holds «one open supervision per member» itself: the check above reads, and a read is a photograph.
      if (isRace(e)) return NextResponse.json({ error: 'حدث تعديل متزامن على هذا الفريق — أعد المحاولة' }, { status: 409 });
      throw e;
    }
    await logAudit({
      companyId, userId: user.id, action: 'COMMISSION_SUPERVISION_CREATED',
      entity: 'CommissionSupervision', entityId: created[0].id, newData: { supervisorId, memberIds, from },
    });
    return NextResponse.json({ created: created.length }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('commission.manage');

    const parsed = endSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });

    const row = await db.commissionSupervision.findFirst({ where: { id: parsed.data.supervisionId, companyId, storeId } });
    if (!row) return NextResponse.json({ error: 'الإشراف غير موجود' }, { status: 404 });
    if (row.validTo) return NextResponse.json({ error: 'هذا الإشراف منتهٍ أصلاً' }, { status: 409 });

    // «Until this day, inclusive»: the end kept is the start of the day after.
    const end = storeDayStart(country.timezone, parsed.data.endsOn, 1);
    if (!end) return NextResponse.json({ error: 'تاريخ الانتهاء غير صحيح' }, { status: 400 });
    if (end <= row.validFrom) return NextResponse.json({ error: 'الانتهاء قبل بداية الإشراف' }, { status: 400 });

    // Conditional on still being open: two people ending it at once end it once.
    const ended = await db.commissionSupervision.updateMany({ where: { id: row.id, validTo: null }, data: { validTo: end } });
    if (ended.count === 0) return NextResponse.json({ error: 'هذا الإشراف منتهٍ أصلاً' }, { status: 409 });

    await logAudit({
      companyId, userId: user.id, action: 'COMMISSION_SUPERVISION_ENDED',
      entity: 'CommissionSupervision', entityId: row.id, previousData: { validTo: null }, newData: { endsOn: parsed.data.endsOn },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
