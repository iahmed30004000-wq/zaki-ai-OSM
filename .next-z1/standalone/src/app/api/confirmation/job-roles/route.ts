import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { can, requirePermission } from '@/lib/authorization';
import { requireRulesView, requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { rateLimit } from '@/lib/rate-limit';
import { logAudit } from '@/lib/audit';
import { resolveAudience } from '@/lib/notification-audience';
import { DESK_KEYS } from '@/lib/desk-readiness';
import { forgetConfirmationRules } from '@/lib/employee-numbers';
import { ROLES_PER_STORE_MAX, WEEKDAYS_AR, readRoleName } from '@/lib/confirmation-job-roles';
import { onShiftAt } from '@/lib/store-roles';
import { activeRuleRoleUse } from '@/lib/confirmation-own-rules';

/**
 * GET/POST /api/confirmation/job-roles — «أدوار المتجر والمناوبات» on the rules page, for the open store.
 *
 *  · GET (`confirmation.rules_view` AND `users.view` — the keys of «مين مربوطة», since it names people) → the store's job roles, each
 *    with its holders, its weekly schedule, who is on its shift NOW (the store's clock) and the running rules that name
 *    it; the store's confirmation desk (whom a role may hold); the weekdays; whether the viewer may edit.
 *  · POST (`confirmation.rules_edit` — the rules page's edit key — AND `users.view`) `{ name }` → a new, empty role.
 * A role grants nothing (`store-roles.ts`). There is no DELETE: a role is stopped from `…/[id]`.
 */

const REQUESTS_PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

export async function GET() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const viewer = await requireRulesView();
    await requirePermission('users.view');
    const limit = rateLimit(`job-roles:${user.id}`, REQUESTS_PER_WINDOW, WINDOW_MS);
    if (!limit.allowed) return refuse(429, 'RATE_LIMITED', TOO_MANY);
    if (!storeId) return refuse(400, 'STORE_REQUIRED', 'اختار متجر من فوق أول.');

    const [roles, desk, rules] = await Promise.all([
      db.confirmationJobRole.findMany({
        where: { companyId, storeId },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
        take: 100,
        select: {
          id: true,
          name: true,
          isActive: true,
          members: { select: { userId: true } },
          shifts: { select: { userId: true, weekday: true, hoursFrom: true, hoursTo: true }, orderBy: [{ weekday: 'asc' }, { hoursFrom: 'asc' }] },
        },
      }),
      resolveAudience({ companyId, storeId, audience: { anyPermission: DESK_KEYS } }),
      activeRuleRoleUse(db, companyId),
    ]);
    const ids = [...new Set(roles.flatMap((r) => [...r.members.map((m) => m.userId), ...r.shifts.map((s) => s.userId)]))];
    const users = ids.length ? await db.user.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, name: true } }) : [];
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    const person = (id: string) => ({ id, name: nameOf.get(id) ?? 'موظفة محذوفة' });
    const book = {
      names: new Map(roles.map((r) => [r.id, r.name])),
      members: new Map(roles.map((r) => [r.id, r.members.map((m) => m.userId)])),
      slots: roles.flatMap((r) => r.shifts.map((s) => ({ roleId: r.id, userId: s.userId, weekday: s.weekday, from: s.hoursFrom, to: s.hoursTo }))),
    };
    const now = new Date();
    const names = (v: unknown, id: string) => Array.isArray(v) && v.includes(id);

    return NextResponse.json({
      roles: roles.map((r) => ({
        id: r.id,
        name: r.name,
        isActive: r.isActive,
        members: r.members.map((m) => person(m.userId)),
        shifts: r.shifts.map((s) => ({ weekday: s.weekday, from: s.hoursFrom, to: s.hoursTo, userId: s.userId, userName: person(s.userId).name })),
        onShiftNow: r.isActive ? [...onShiftAt(book, [r.id], now, country.timezone)].map(person) : [],
        usedBy: rules.filter((x) => names(x.jobRoleIds, r.id) || names(x.excludeShiftRoleIds, r.id)).map((x) => x.name),
      })),
      people: desk.map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name, 'ar')),
      weekdays: WEEKDAYS_AR,
      storeId,
      canEdit: can(viewer, 'confirmation.rules_edit'),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requireRulesEdit();
    await requirePermission('users.view');
    const limit = rateLimit(`job-roles-save:${user.id}`, REQUESTS_PER_WINDOW, WINDOW_MS);
    if (!limit.allowed) return refuse(429, 'RATE_LIMITED', TOO_MANY);
    if (!storeId) return refuse(400, 'STORE_REQUIRED', 'اختار متجر من فوق أول.');

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const name = readRoleName(body?.name);
    if (!name.ok) return refuse(400, name.code, name.errorAr, { field: name.field });

    const existing = await db.confirmationJobRole.findMany({ where: { companyId, storeId }, select: { name: true } });
    if (existing.some((r) => r.name === name.name)) return refuse(409, 'ROLE_EXISTS', 'في دور بهالاسم بهالمتجر.', { field: 'name' });
    if (existing.length >= ROLES_PER_STORE_MAX) return refuse(409, 'ROLE_LIMIT', `أكتر شي ${ROLES_PER_STORE_MAX} دور بالمتجر.`);

    const created = await db.confirmationJobRole.create({ data: { companyId, storeId, name: name.name, createdById: user.id }, select: { id: true } });
    forgetConfirmationRules(companyId);
    await logAudit({ companyId, userId: user.id, action: 'CONFIRMATION_JOB_ROLE_CREATED', entity: 'ConfirmationJobRole', entityId: created.id, newData: { storeId, name: name.name } });
    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
