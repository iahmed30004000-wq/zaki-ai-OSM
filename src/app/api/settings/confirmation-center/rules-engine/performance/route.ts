import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { apiErrorResponse } from '@/lib/api-error';
import { readDeskAgents } from '@/lib/confirmation-center/desk-context';
import { ENGINE_LIMITS } from '@/lib/confirmation-center/rules-engine/model';
import { ruleMetrics, defaultLabelOf } from '@/lib/confirmation-center/rules-engine/performance/metrics';
import { LINE_CAP, readRuleResults } from '@/lib/confirmation-center/rules-engine/performance/read';
import { activeWindows, ruleLives, versionSpans } from '@/lib/confirmation-center/rules-engine/performance/windows';
import { openReadDoor, refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * GET /api/settings/confirmation-center/rules-engine/performance[?ruleId=&from=&to=] — «أداء القاعدة» (RE5b), for the open store. READS ONLY: nothing is written, audited or cached.
 *
 *  · no `ruleId` → which rules the panel may speak about: `rules: [{ ruleId, nameAr, everActive, activeNow, ended }]` — from the stored document alone, no order read.
 *  · `ruleId` → that rule's figures (`ruleMetrics`) over `from`..`to` (default: since it first was active, at most 92 days back, until now): six figures each with its «قاعدة الاحتساب» and its
 *    baseline, and the breakdowns by girl · hour · weekday · source · product. A rule that was never active answers `everActive: false` and no figures.
 *
 * Counts, percents and minutes only. No customer field is read (see `performance/read.ts`) and no money — no amount, price or total — is read or sent. A girl is her opaque id; her name only with
 * `users.view`, otherwise «الموظفة رقم N بالدور» like the sibling doors. When the reader stopped at its cap the answer says so in a sentence.
 */
const MAX_RANGE_DAYS = 92;
const DAY_MS = 86_400_000;
/** The baseline looks this many weeks before the period: the same girls' pulls in the same hours of the same weekdays when the rule was not dealing. */
const BASELINE_WEEKS = 4;
const BAD_RULE_AR = 'معرّف القاعدة غلط.';
const NO_RULE_AR = 'ما في قاعدة بهالمعرّف بهالمتجر.';
const BAD_RANGE_AR = 'الفترة لازم تكون تاريخ صحيح، ونهايتها بعد بدايتها.';
const FORMER_AGENT_AR = 'موظفة سابقة';
const NO_PRODUCT_AR = 'بلا منتج';
const truncatedAr = `الطلبات بالفترة كتيرة، فعرضنا آخر ${LINE_CAP.toLocaleString('en-US')} سحبة بس — الأقدم ما انحسب.`;

export async function GET(req: Request) {
  try {
    const gate = await openReadDoor('performance');
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, seesNames } = gate.open;
    const { companyId, storeId, country } = ctx;
    const url = new URL(req.url);
    const now = new Date();
    const nowMs = now.getTime();

    const nameOfRule = new Map<string, string>();
    if (stored) for (const { document } of versionSpans(stored)) for (const r of document.rules) if (!nameOfRule.has(r.id)) nameOfRule.set(r.id, r.nameAr);

    const ruleId = url.searchParams.get('ruleId');
    if (ruleId === null || ruleId === '') {
      return NextResponse.json({ storeId, rules: ruleLives(stored, nowMs).map((l) => ({ ...l, nameAr: nameOfRule.get(l.ruleId) ?? l.ruleId })) });
    }
    if (!ENGINE_LIMITS.idPattern.test(ruleId)) return refuse(400, 'BAD_RULE', BAD_RULE_AR);
    const fromParam = url.searchParams.get('from');
    const toParam = url.searchParams.get('to');
    const askedFrom = fromParam === null ? null : Date.parse(fromParam);
    const askedTo = toParam === null ? null : Date.parse(toParam);
    if ((askedFrom !== null && !Number.isFinite(askedFrom)) || (askedTo !== null && !Number.isFinite(askedTo))) return refuse(400, 'BAD_RANGE', BAD_RANGE_AR);
    if (!nameOfRule.has(ruleId)) return refuse(404, 'NO_RULE', NO_RULE_AR);

    const windows = activeWindows(stored, ruleId, nowMs);
    const life = ruleLives(stored, nowMs).find((l) => l.ruleId === ruleId);
    const base = { storeId, ruleId, nameAr: nameOfRule.get(ruleId) as string, everActive: windows.length > 0, activeNow: life?.activeNow ?? false, ended: life?.ended ?? false };
    if (windows.length === 0) return NextResponse.json({ ...base, from: null, to: null, windows: [], metrics: null, truncated: false, truncatedAr: null, namesHidden: !seesNames });

    const floor = nowMs - MAX_RANGE_DAYS * DAY_MS;
    const toMs = Math.min(askedTo ?? nowMs, nowMs);
    const fromMs = Math.max(askedFrom ?? Math.max(windows[0].fromMs, floor), floor);
    if (fromMs >= toMs) return refuse(400, 'BAD_RANGE', BAD_RANGE_AR);

    const results = await readRuleResults(db, { companyId, storeId, timezone: country.timezone }, { ruleId, from: new Date(fromMs), to: new Date(toMs), baselineFrom: new Date(fromMs - BASELINE_WEEKS * 7 * DAY_MS), windows });

    const desk = await readDeskAgents(companyId, storeId, country);
    const agentLabel = new Map(desk.map((a, i) => [a.id, seesNames ? a.name : `الموظفة رقم ${i + 1} بالدور`]));
    // Girls who are no longer on the desk: «موظفة سابقة 1», «2»… in the order of their ids, so two of them are never one label.
    const former = [...new Set(results.cohort.map((o) => o.agentId))].filter((id) => !agentLabel.has(id)).sort();
    const productIds = [...new Set(results.cohort.flatMap((o) => (o.productId ? [o.productId] : [])))];
    const products = productIds.length === 0 ? [] : await db.product.findMany({ where: { id: { in: productIds }, companyId }, select: { id: true, name: true } });
    const productLabel = new Map(products.map((p) => [p.id, p.name]));
    const metrics = ruleMetrics(results.cohort, results.baseline, (dimension, key) => {
      if (dimension === 'agent') return agentLabel.get(key) ?? (former.length > 1 ? `${FORMER_AGENT_AR} ${former.indexOf(key) + 1}` : FORMER_AGENT_AR);
      if (dimension === 'product') return key === '—' ? NO_PRODUCT_AR : (productLabel.get(key) ?? key);
      return defaultLabelOf(dimension, key);
    });
    return NextResponse.json({
      ...base, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(),
      windows: windows.map((w) => ({ from: Number.isFinite(w.fromMs) ? new Date(w.fromMs).toISOString() : null, to: new Date(Math.min(w.toMs, nowMs)).toISOString() })),
      metrics, truncated: results.truncated, truncatedAr: results.truncated ? truncatedAr : null, namesHidden: !seesNames,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
