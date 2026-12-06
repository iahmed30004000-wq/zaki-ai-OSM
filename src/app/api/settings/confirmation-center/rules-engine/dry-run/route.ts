import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { apiErrorResponse } from '@/lib/api-error';
import { cadenceWorkWindow } from '@/lib/no-answer-cadence';
import { readDeskAgents } from '@/lib/confirmation-center/desk-context';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { validateEngineDocument, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { engineAt } from '@/lib/confirmation-center/rules-engine/storage';
import { baseStateOf } from '@/lib/confirmation-center/rules-engine/today';
import { DryRunStopped, dryRun, readYesterday, type DryRunResult } from '@/lib/confirmation-center/rules-engine/dryrun';
import { duplicatesDryRun } from '@/lib/confirmation-center/rules-engine/duplicates/yesterday';
import { DRY_BUCKETS } from '@/lib/confirmation-center/rules-engine/dryrun/world';
import { EMPTY_DAY_AR, LIMITS_AR, NOTHING_TO_COMPARE_AR, SMALL_SAMPLE_AR, TIMEOUT_AR, TRUNCATED_AR, headlineAr } from '@/lib/confirmation-center/rules-engine/dryrun/words';
import { openReadDoor, refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * POST /api/settings/confirmation-center/rules-engine/dry-run {draft?, day?: 'YESTERDAY'} — «جرّب على أمس» (RE5a1): yesterday's real orders and the girls' real shifts and pull instants, replayed under the
 * document IN FORCE and under the document as edited (`draft`, which was NOT saved) — or the pending one when no draft is sent. Every simulated pull is the resolver's and the comparator's own
 * (`dryrun/simulate.ts`); the method's limits are returned in words with the numbers.
 *
 * READ ONLY: nothing is saved, audited or cached, so `confirmation.rules_view` is all it asks. It is the heavy one — at most SIX answers a minute per person, a time budget with its own Arabic sentence,
 * and the reader is bounded (it says when it cut). No order id, name, phone or address leaves it: the answer is counts, minutes and bucket keys per seat; a seat is an opaque id and her turn number, and her
 * name only with `users.view`.
 */
export const RUNS_PER_MINUTE = 6;
export const TIME_BUDGET_MS = 8_000;
const BAD_BODY_AR = 'الطلب مش مفهوم — ابعت التعديل اللي ما انحفظ أو اتركه فاضي.';
const BAD_DAY_AR = 'التجربة بتشتغل على «أمس» بس.';
const BAD_DRAFT_AR = 'التعديل اللي ما انحفظ مش مفهوم — ما قدرنا نجرّب.';
const DRAFT_LIMIT_BYTES = 400_000;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const sideOf = (r: DryRunResult['a']) => ({ pulled: r.pulled, dry: r.dry, uncoveredHours: r.uncoveredHours, nothing: r.nothing, wait: r.wait });
const busy = (r: DryRunResult, i: number): boolean => {
  const h = [r.a.hours[i], r.b.hours[i]];
  return h.some((x) => Object.keys(x.byAgent).length > 0 || x.waitedOver > 0 || x.uncovered.length > 0 || DRY_BUCKETS.some((k) => x.dry[k] > 0));
};

export async function POST(req: Request) {
  try {
    const gate = await openReadDoor('dry-run', { reads: RUNS_PER_MINUTE });
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, seesNames } = gate.open;
    const { companyId, storeId, country } = ctx;

    const text = await req.text().catch(() => '');
    if (text.length > DRAFT_LIMIT_BYTES) return refuse(413, 'DRAFT_TOO_BIG', BAD_DRAFT_AR);
    let body: unknown = {};
    try {
      body = text.trim() === '' ? {} : JSON.parse(text);
    } catch {
      return refuse(400, 'BAD_BODY', BAD_BODY_AR);
    }
    if (!isObject(body)) return refuse(400, 'BAD_BODY', BAD_BODY_AR);
    if (body.day !== undefined && body.day !== 'YESTERDAY') return refuse(400, 'BAD_DAY', BAD_DAY_AR);

    const now = new Date();
    const at = engineAt(stored, now.getTime());
    let edited: EngineDocument;
    let comparedWith: 'DRAFT' | 'PENDING';
    if (body.draft !== undefined) {
      const checked = validateEngineDocument(body.draft);
      if (!checked.ok) return refuse(400, 'BAD_DRAFT', BAD_DRAFT_AR);
      edited = checked.value;
      comparedWith = 'DRAFT';
    } else if (at.pending) {
      edited = at.pending.document;
      comparedWith = 'PENDING';
    } else {
      return refuse(409, 'NOTHING_TO_COMPARE', NOTHING_TO_COMPARE_AR);
    }

    const people = await readDeskAgents(companyId, storeId, country);
    const saved = centerAt((await readStoreCenter(db, companyId, storeId)).doc, now.getTime()).rule;
    const hours = cadenceWorkWindow(country.workHoursStart, country.workHoursEnd);
    const baseAt = (agentId: string, minute: number) => baseStateOf(saved, people, null, { puller: people.find((p) => p.id === agentId) ?? people[0], minute });
    const world = await readYesterday(db, {
      companyId, storeId, userIds: people.map((p) => p.id), now, baseAt,
      country: { timezone: country.timezone, workHoursStart: hours.start, workHoursEnd: hours.end, weekendDays: country.weekendDays },
    });
    // «المكرر»: yesterday's orders read under both documents — counts only, nothing cancelled or told. Null when neither document holds a duplicates rule.
    const duplicates = await duplicatesDryRun(db, { companyId, storeId, now, timezone: country.timezone, a: at.inForce, b: edited });
    if (world.orders.length === 0 || world.pulls.length === 0) return NextResponse.json({ storeId, day: world.day, comparedWith, empty: true, emptyAr: EMPTY_DAY_AR, limitsAr: LIMITS_AR, duplicates });

    const deadline = Date.now() + TIME_BUDGET_MS;
    let result: DryRunResult;
    try {
      result = dryRun(world, at.inForce, edited, undefined, () => Date.now() > deadline);
    } catch (error) {
      if (error instanceof DryRunStopped) return refuse(504, 'DRY_RUN_TIMEOUT', TIMEOUT_AR);
      throw error;
    }

    const seats = people.map((p, i) => ({ id: p.id, turn: i + 1, nameAr: seesNames ? p.name : null }));
    const nameOf = (id: string): string => {
      const seat = seats.find((s) => s.id === id);
      return seat ? (seat.nameAr ?? `الموظفة رقم ${seat.turn} بالدور`) : 'موظفة';
    };
    const truncated = result.truncated.orders || result.truncated.pulls;
    return NextResponse.json({
      storeId, day: result.day, comparedWith, empty: false, thresholdMin: result.thresholdMin, orders: result.orders, pulls: result.pulls, differs: result.differs,
      smallSample: result.smallSample, smallSampleAr: result.smallSample ? SMALL_SAMPLE_AR : null, truncated, truncatedAr: truncated ? TRUNCATED_AR(result.truncated) : null,
      headlines: result.headlines, sentencesAr: result.headlines.map((h) => headlineAr(h, nameOf)), limitsAr: LIMITS_AR, seats,
      a: sideOf(result.a), b: sideOf(result.b),
      hours: result.a.hours.map((h, i) => ({ hour: i, a: h, b: result.b.hours[i] })).filter((_, i) => busy(result, i)),
      duplicates,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
