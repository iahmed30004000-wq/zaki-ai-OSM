import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { ENGINE_LIMITS } from '@/lib/confirmation-center/rules-engine/model';
import { compareRules, type Arm } from '@/lib/confirmation-center/rules-engine/analysis/compare';
import { READS_PER_MINUTE, openAnalysis, readCohort, truncatedAr } from '../read-analysis';
import { openReadDoor, refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * GET /api/settings/confirmation-center/rules-engine/analysis/compare?kind=rule|plan&a=&b=[&from=&to=] — «قارن قاعدتين أو خطتين» (RE5c), for the open store. READS ONLY (`rules_view`).
 * Two rule ids, or two plan ids (a plan = the union of its rules), over the same cohort and the same hours and weekdays: figures side by side with the difference and the formula under each;
 * a verdict sentence only when both samples are ≥ 30, otherwise «عيّنة صغيرة — ما في حكم». Counts and percents only — no customer field, no money; no model.
 */
const BAD_ID_AR = 'معرّف غلط — اختار قاعدتين (أو خطتين) من القائمة.';
const SAME_AR = 'اختار قاعدتين مختلفتين.';
const UNKNOWN_AR = 'واحدة من القاعدتين (أو الخطتين) مش موجودة بهالمتجر.';
const BAD_KIND_AR = 'النوع لازم يكون قاعدة أو خطة.';

export async function GET(req: Request) {
  try {
    const gate = await openReadDoor('analysis-compare', { reads: READS_PER_MINUTE });
    if (gate.refusal) return gate.refusal;
    const opened = openAnalysis(gate.open, req);
    if (opened.refusal) return opened.refusal;
    const { open, fromMs, toMs, ruleNames, plans } = opened;
    const url = new URL(req.url);
    const kind = url.searchParams.get('kind') ?? 'rule';
    const a = url.searchParams.get('a') ?? '';
    const b = url.searchParams.get('b') ?? '';
    if (kind !== 'rule' && kind !== 'plan') return refuse(400, 'BAD_KIND', BAD_KIND_AR);
    if (!ENGINE_LIMITS.idPattern.test(a) || !ENGINE_LIMITS.idPattern.test(b)) return refuse(400, 'BAD_ID', BAD_ID_AR);
    if (a === b) return refuse(400, 'SAME_ARM', SAME_AR);
    const arm = (id: string): Arm | null => {
      if (kind === 'rule') return ruleNames.has(id) ? { ruleIds: [id], labelAr: ruleNames.get(id) as string } : null;
      const plan = plans.get(id);
      return plan ? { ruleIds: plan.ruleIds, labelAr: plan.nameAr } : null;
    };
    const armA = arm(a);
    const armB = arm(b);
    if (!armA || !armB) return refuse(404, 'NO_ARM', UNKNOWN_AR);
    const cohort = await readCohort(open, fromMs, toMs);
    return NextResponse.json({
      storeId: open.ctx.storeId, kind, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(),
      comparison: compareRules(cohort.orders, armA, armB), truncated: cohort.truncated, truncatedAr: cohort.truncated ? truncatedAr : null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
