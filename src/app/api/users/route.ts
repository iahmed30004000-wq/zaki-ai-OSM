import { NextResponse } from 'next/server';
import { readLimit, readPage } from '@/lib/numeric-input';
import { manageableUsersWhere } from '@/lib/manageable-user';
import { apiErrorResponse, forbiddenAr } from '@/lib/api-error';
import { z } from 'zod';
import { PASSWORD_MAX, checkPassword } from '@/lib/password-rules';
import { db } from '@/lib/db';
import { hashPassword, resolveSingleCompanyId } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ASSIGNABLE_ROLES, UserRole } from '@/types/auth';
import { requirePermission } from '@/lib/authorization';

import { isPrivilegedRoleName } from '@/lib/role-names';
import { canConferRole, roleRefOf } from '@/lib/user-permissions';
import { geoAccessError, replaceGeoAccess } from '@/lib/geo-access';
import { can } from '@/lib/authorization';
import { zodMessage } from '@/lib/zod-message';
import { commissionRateField } from '@/lib/user-commission-rate';
import { typed } from '@/lib/text-search';
import { newStaffTheme } from '@/lib/system-themes';

/** A-127 (F-47): the platform account belongs to no company and the platform holds more than one. */
const NO_SINGLE_COMPANY_AR =
  'حسابك لا يتبع شركة، وعلى المنصّة أكثر من شركة، فلا يُعرف في أيّ شركة يُنشأ الموظف. أنشئه من حساب مدير داخل تلك الشركة.';
const NO_COMPANY_AR = 'لا توجد شركة على المنصّة بعد، فلا مكان يُنشأ فيه الموظف. أنشئ الشركة أولاً.';

const createUserSchema = z.object({
  name: z.string().trim().min(3, 'الاسم يجب أن يكون 3 أحرف على الأقل').max(80),
  email: z.string().trim().toLowerCase().email('صيغة البريد الإلكتروني غير صحيحة'),
  password: z.string().max(PASSWORD_MAX).superRefine(checkPassword),
  role: z.enum(ASSIGNABLE_ROLES as [UserRole, ...UserRole[]]).default('MODERATOR'),
  roleId: z.string().uuid().optional(),
  phone: z.string().trim().max(25).optional(),
  // The rule for this column lives in `user-commission-rate.ts`, because
  // `POST /api/moderators` writes the same column and used to write it by a
  // rule of its own — an unvalidated `|| 5.0` that turned a typed zero into
  // five percent. One column, one rule, one file.
  commissionRate: commissionRateField,
  // Where this employee works. An account with no country reaches no screen
  // that needs a context, so the assignment belongs to the creation form and
  // not to a second trip through the geo-access editor.
  countryIds: z.array(z.string().uuid()).max(200).default([]),
  storeIds: z.array(z.string().uuid()).max(500).default([]),
});

/** POST /api/users — admin creates a user directly (with a real role, ACTIVE) */
export async function POST(req: Request) {
  try {
    const admin = await requirePermission('users.create');
    const parsed = createUserSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const { name, email, password, role, roleId, phone, commissionRate } = parsed.data;
    const countryIds = [...new Set(parsed.data.countryIds)];
    const storeIds = [...new Set(parsed.data.storeIds)];

    // Only SUPER_ADMIN may create another SUPER_ADMIN
    if (role === 'SUPER_ADMIN' && admin.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'فقط المدير الأعلى يمكنه إنشاء مدير أعلى' }, { status: 403 });
    }

    // Permission Engine: explicit roleId takes precedence over the legacy role
    // string. Tenant rule: system roles (companyId null) or same-company roles.
    let targetRoleId: string | null = null;
    let targetRoleName: string = role === 'PENDING_USER' ? 'MODERATOR' : role;
    // The role's own published look, if the owner set one — read so a new
    // hire of that role still opens on it (see `newStaffTheme`).
    let targetRoleTheme: string | null = null;
    if (roleId) {
      const targetRole = await db.role.findUnique({ where: { id: roleId } });
      if (!targetRole) {
        return NextResponse.json({ error: 'الدور المحدد غير موجود' }, { status: 404 });
      }
      if (targetRole.companyId !== null && targetRole.companyId !== admin.companyId) {
        return NextResponse.json({ error: 'غير مسموح بإسناد دور من شركة أخرى' }, { status: 403 });
      }
if (isPrivilegedRoleName(targetRole.name) && admin.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'فقط المدير الأعلى يمكنه إسناد دور المدير الأعلى' }, { status: 403 });
      }
      // Conferral policy: creating an ACTIVE user with a role confers the full
      // canonical matrix — the creator must hold every key/scope it carries.
      const conferral = await canConferRole(admin, { id: targetRole.id, name: targetRole.name });
      if (!conferral.ok) {
        return NextResponse.json({ error: conferral.error }, { status: conferral.status });
      }
      targetRoleId = targetRole.id;
      targetRoleName = targetRole.name;
      targetRoleTheme = targetRole.systemTheme ?? null;
    } else if (admin.role !== 'SUPER_ADMIN') {
      // Legacy role-string path: the account is saved with no roleId, so the
      // engine gives it the SYSTEM template of that name — and the conferral
      // is checked against that template, not the in-code matrix. The matrix
      // is EMPTY for CONFIRMATION_SUPERVISOR and WAREHOUSE, so the check
      // passed with nothing to check while the template handed out win-back
      // discounts, change requests and every order (roleRefOf).
      const conferral = await canConferRole(admin, await roleRefOf({ role: targetRoleName }));
      if (!conferral.ok) {
        return NextResponse.json({ error: conferral.error }, { status: conferral.status });
      }
    }

    // Handing out countries and stores is the geo manager's call, the same
    // rule the geo-access editor enforces — creating the account is not a way
    // around it.
    if ((countryIds.length || storeIds.length) && !can(admin, 'geo.manage')) {
      return NextResponse.json({ error: 'Forbidden: missing required permission geo.manage', errorAr: forbiddenAr('Forbidden: missing required permission geo.manage') }, { status: 403 });
    }

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: 'هذا البريد الإلكتروني مسجل مسبقاً' }, { status: 409 });
    }

    // SINGLE-COMPANY CRM: resolve the tenant server-side — a SUPER_ADMIN actor
    // without a company context still creates employees inside the one active
    // company. Never NULL, never client-controlled.
    //
    // A-127 (F-47): when that rule cannot answer — two companies and an account of none, or no company at all — the
    // refusal is a sentence, not a 500. Any other failure is thrown on as before.
    let resolvedCompanyId: string;
    try {
      resolvedCompanyId = admin.companyId ?? (await resolveSingleCompanyId());
    } catch (e) {
      const said = e instanceof Error ? e.message : '';
      if (/^Multiple companies exist/.test(said)) {
        return NextResponse.json(
          { error: NO_SINGLE_COMPANY_AR, errorAr: NO_SINGLE_COMPANY_AR, code: 'COMPANY_AMBIGUOUS' },
          { status: 409 }
        );
      }
      if (/^No company configured/.test(said)) {
        return NextResponse.json({ error: NO_COMPANY_AR, errorAr: NO_COMPANY_AR, code: 'NO_COMPANY' }, { status: 409 });
      }
      throw e;
    }

    const geoInvalid = await geoAccessError(resolvedCompanyId, countryIds, storeIds);
    if (geoInvalid) return NextResponse.json({ error: geoInvalid }, { status: 400 });

    // Hashing is deliberately slow — it happens before the transaction opens.
    const passwordHash = await hashPassword(password);

    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          companyId: resolvedCompanyId,
          name,
          email,
          phone: phone || null,
          passwordHash,
          role: targetRoleName,
          roleId: targetRoleId,
          status: 'ACTIVE',
          assignedById: admin.id,
          assignedAt: new Date(),
          /*
           * «ليل» is the first look a NEW member of staff opens on — the
           * owner's Phase 3 brief — unless the role they are given already
           * carries a published look of its own, in which case the column
           * stays empty and the role's base answers exactly as before.
           * Written explicitly so whoever picks another theme from the
           * picker simply overwrites it; the column itself already existed,
           * so no migration rides along. `newStaffTheme` holds the rule.
           */
          systemTheme: newStaffTheme(targetRoleTheme),
          // No fallback: the schema's own `.default(0)` already turned
          // «nothing typed» into zero, so a `?? 0` here could never fire.
          commissionRate,
          lastLoginAt: null,
        },
        select: { id: true, name: true, email: true, role: true, status: true },
      });
      // Same transaction as the account: an employee never exists for a
      // moment with a role but no place to use it.
      await replaceGeoAccess(tx as never, created.id, countryIds, storeIds);
      return created;
    });

    await logAudit({
      companyId: resolvedCompanyId,
      userId: admin.id,
      action: 'USER_CREATED_BY_ADMIN',
      entity: 'User',
      entityId: user.id,
      newData: {
        name: user.name,
        email: user.email,
        role: user.role,
        createdBy: admin.name,
        countryIds,
        storeIds,
      },
    });

    return NextResponse.json({ success: true, user });
  } catch (error: unknown) {
    if ((error as { code?: string })?.code === 'P2002') {
      return NextResponse.json({ error: 'هذا البريد الإلكتروني مسجل مسبقاً' }, { status: 409 });
    }
    return apiErrorResponse(error);
  }
}

export async function GET(req: Request) {
  try {
    const viewer = await requirePermission('users.view');
    const { companyId } = viewer;
    const { searchParams } = new URL(req.url);

    const search = searchParams.get('q')?.trim();
    const role = searchParams.get('role')?.trim();
    const status = searchParams.get('status')?.trim();
    const dateFrom = searchParams.get('from');
    const dateTo = searchParams.get('to');
    const page = readPage(searchParams);
    const limit = readLimit(searchParams, 25, 200);

    // The one rule, in its list shape — see manageable-user.ts. Written by
    // hand here it leaned on Prisma dropping an undefined key to let a
    // platform admin through, which is a fact about the query builder
    // standing in for a decision about tenancy.
    const whereClause: any = { ...manageableUsersWhere(viewer) };

    if (search) {
      whereClause.AND = [
        {
          OR: [
            { name: typed(search) },
            { email: typed(search) },
          ],
        },
      ];
    }
    if (role && role !== 'all') whereClause.role = role;
    if (status && status !== 'all') whereClause.status = status;
    if (dateFrom || dateTo) {
      whereClause.createdAt = {};
      if (dateFrom) whereClause.createdAt.gte = new Date(dateFrom);
      if (dateTo) whereClause.createdAt.lte = new Date(dateTo + 'T23:59:59.999Z');
    }

    const [total, users] = await Promise.all([
      db.user.count({ where: whereClause }),
      db.user.findMany({
        where: whereClause,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          avatar: true,
          phone: true,
          createdAt: true,
          lastLoginAt: true,
          assignedById: true,
          assignedAt: true,
          assignedBy: { select: { name: true } },
          company: { select: { name: true } },
          /*
           * WHETHER THE SECOND FACTOR IS SET UP — the DATE, never the
           * secret. `totpSecretEnc` is encrypted where it sits and leaves
           * the database for nobody; what the owner needs from a list is
           * «done» or «not yet», and this timestamp is exactly that.
           */
          totpEnabledAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return NextResponse.json({
      users,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error: any) {
    return apiErrorResponse(error);
  }
}


