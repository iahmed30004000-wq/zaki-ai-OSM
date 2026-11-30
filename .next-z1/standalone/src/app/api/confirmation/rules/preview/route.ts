import { NextResponse } from 'next/server';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { requirePermission } from '@/lib/authorization';
import { requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
import { nextWorkStart } from '@/lib/confirmation-rule-settings';
import { overlapRefusal } from '@/lib/confirmation-rules';
import { activeRowsWithRoles, candidateFromBody, previewAtTheDoor } from '@/lib/confirmation-own-rules';
import { ROLE_NOT_OF_STORE_AR, rolesBelongToStore } from '@/lib/confirmation-job-roles';
import { withRoleBook } from '@/lib/store-roles';

/**
 * POST /api/confirmation/rules/preview — «مين بتمسك ومين لا، وليش» BEFORE a rule is saved (request Q4c, 21/11).
 *
 * The same body as a save (`POST /api/confirmation/rules`), read and checked the same way, and answered with the preview the save would compute — the desk's people
 * built from their effective grants (`resolveAudience` → `computeEffectiveGrants` → `can` → `deskReadiness`), never a role template — plus, when another active
 * rule would refuse the save, its sentence (`overlap`). Writes nothing.
 *
 * WHO ASKS: `confirmation.rules_view` AND `users.view` — the keys of «مين مربوطة», whose people it names.
 */

const READS_PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requireRulesView();
    await requirePermission('users.view');
    const limit = rateLimit(`own-rules-preview:${user.id}`, READS_PER_WINDOW, WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
    }
    if (!storeId) return NextResponse.json({ error: 'اختار متجر من فوق أول.', errorAr: 'اختار متجر من فوق أول.', code: 'STORE_REQUIRED' }, { status: 400 });

    const body = await req.json().catch(() => null);
    const now = Date.now();
    const candidate = candidateFromBody(body, { companyId, userId: user.id, nowMs: now, nextWorkStart: nextWorkStart(new Date(now), country) });
    if (!candidate.ok) {
      return NextResponse.json({ error: candidate.errorAr, errorAr: candidate.errorAr, code: candidate.code, field: candidate.field }, { status: 400 });
    }
    const [rule] = await withRoleBook(db, companyId, [candidate.rule]);
    if (!(await rolesBelongToStore(companyId, rule.storeId ?? '', [...(rule.jobRoleIds ?? []), ...(rule.excludeShiftRoleIds ?? [])]))) {
      return NextResponse.json({ error: ROLE_NOT_OF_STORE_AR, errorAr: ROLE_NOT_OF_STORE_AR, code: 'RULE_PEOPLE', field: 'jobRoleIds' }, { status: 400 });
    }
    const others = await activeRowsWithRoles(db, companyId);
    const overlap = overlapRefusal(rule, others);
    const preview = await previewAtTheDoor(db, { companyId, storeId, country, rule, nowMs: now, others });
    return NextResponse.json({
      preview,
      overlap: overlap ? { errorAr: overlap.errorAr, otherRuleId: overlap.otherRuleId } : null,
      effectiveFrom: candidate.rule.effectiveFrom.toISOString(),
      effectiveTo: candidate.rule.effectiveTo?.toISOString() ?? null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
