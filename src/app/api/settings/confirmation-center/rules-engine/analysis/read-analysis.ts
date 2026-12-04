import { db } from '@/lib/db';
import { LINE_CAP, readAllPulls, type DealtOrder } from '@/lib/confirmation-center/rules-engine/performance/read';
import { versionSpans } from '@/lib/confirmation-center/rules-engine/performance/windows';
import { refuse, type OpenReadDoor } from '../read-door';

/**
 * THE SHARED SIDE OF THE ANALYSIS DOORS (RE5c: `heatmap`, `compare`): the read door's guards (`rules_view`, a rate limit per person and door, a store, a readable document), a `from`/`to`
 * range (default the last 28 days, at most 92), the names of rules and plans out of every version of the stored document, and the ONE cohort read (`readAllPulls`, the reader the rule's
 * panel uses). Read only: nothing is written, audited or cached; no customer field and no money is read.
 */
/** The analysis doors read a whole cohort: fewer answers a minute than the light read doors. */
export const READS_PER_MINUTE = 20;
export const DEFAULT_DAYS = 28;
export const MAX_RANGE_DAYS = 92;
const DAY_MS = 86_400_000;
export const BAD_RANGE_AR = 'الفترة لازم تكون تاريخ صحيح، ونهايتها بعد بدايتها.';
export const truncatedAr = `الطلبات بالفترة كتيرة، فعرضنا آخر ${LINE_CAP.toLocaleString('en-US')} سحبة بس — الأقدم ما انحسب.`;

export type Opened = { refusal: Response } | { refusal: null; open: OpenReadDoor; fromMs: number; toMs: number; ruleNames: Map<string, string>; plans: Map<string, { nameAr: string; ruleIds: string[] }> };

/** The range, the names and the plans of an already opened read door (each route opens its own door, so the sweep sees who is asked). */
export function openAnalysis(open: OpenReadDoor, req: Request): Opened {
  const url = new URL(req.url);
  const nowMs = Date.now();
  const f = url.searchParams.get('from');
  const t = url.searchParams.get('to');
  const askedFrom = f === null || f === '' ? null : Date.parse(f);
  const askedTo = t === null || t === '' ? null : Date.parse(t);
  if ((askedFrom !== null && !Number.isFinite(askedFrom)) || (askedTo !== null && !Number.isFinite(askedTo))) return { refusal: refuse(400, 'BAD_RANGE', BAD_RANGE_AR) };
  const toMs = Math.min(askedTo ?? nowMs, nowMs);
  const fromMs = Math.max(askedFrom ?? toMs - DEFAULT_DAYS * DAY_MS, nowMs - MAX_RANGE_DAYS * DAY_MS);
  if (fromMs >= toMs) return { refusal: refuse(400, 'BAD_RANGE', BAD_RANGE_AR) };
  const ruleNames = new Map<string, string>();
  const plans = new Map<string, { nameAr: string; ruleIds: string[] }>();
  if (open.stored) {
    for (const { document } of versionSpans(open.stored)) {
      for (const r of document.rules) if (!ruleNames.has(r.id)) ruleNames.set(r.id, r.nameAr);
      for (const p of document.plans) if (!plans.has(p.id)) plans.set(p.id, { nameAr: p.nameAr, ruleIds: p.ruleIds });
    }
  }
  return { refusal: null, open, fromMs, toMs, ruleNames, plans };
}

export async function readCohort(open: OpenReadDoor, fromMs: number, toMs: number): Promise<{ orders: DealtOrder[]; truncated: boolean }> {
  return readAllPulls(db, { companyId: open.ctx.companyId, storeId: open.ctx.storeId, timezone: open.ctx.country.timezone }, { from: new Date(fromMs), to: new Date(toMs) });
}
