import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { cellSentence, confirmedHeatmap } from '@/lib/confirmation-center/rules-engine/analysis/heatmap';
import { READS_PER_MINUTE, openAnalysis, readCohort, truncatedAr } from '../read-analysis';
import { openReadDoor } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * GET /api/settings/confirmation-center/rules-engine/analysis/heatmap[?from=&to=] — «خريطة الحرارة» (RE5c): hour × weekday of confirmed %, for the open store, with the rule that dealt most
 * of each cell overlaid. READS ONLY (`rules_view`; a supervisor is answered): nothing is written, audited or cached. Each cell carries its numerator and denominator, «عيّنة صغيرة» under 30,
 * and its sentence; the grid carries the «قاعدة الاحتساب». Counts and percents only — no customer field, no money; no model.
 */
export async function GET(req: Request) {
  try {
    const gate = await openReadDoor('analysis-heatmap', { reads: READS_PER_MINUTE });
    if (gate.refusal) return gate.refusal;
    const opened = openAnalysis(gate.open, req);
    if (opened.refusal) return opened.refusal;
    const { open, fromMs, toMs, ruleNames } = opened;
    const cohort = await readCohort(open, fromMs, toMs);
    const heatmap = confirmedHeatmap(cohort.orders);
    const nameOf = (id: string) => ruleNames.get(id) ?? id;
    return NextResponse.json({
      storeId: open.ctx.storeId, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), timezone: open.ctx.country.timezone,
      heatmap: { ...heatmap, cells: heatmap.cells.map((c) => ({ ...c, sentenceAr: cellSentence(c, nameOf), topRuleNameAr: c.topRuleId === null ? null : nameOf(c.topRuleId), rules: c.rules.map((r) => ({ ...r, nameAr: nameOf(r.ruleId) })) })) },
      truncated: cohort.truncated, truncatedAr: cohort.truncated ? truncatedAr : null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
