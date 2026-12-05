import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { apiErrorResponse } from '@/lib/api-error';
import { cadenceWorkWindow } from '@/lib/no-answer-cadence';
import { readReturnsMode } from '@/lib/confirmation-queue';
import { readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import { countersOf, queueOf, readsOf, runsOf } from '@/lib/confirmation-center/rules-engine/pull';
import { readConfirmationRule } from '@/lib/confirmation-rule-settings';
import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';
import { minutesOf } from '@/lib/confirmation-center/rules-engine/segments';
import { validateEngineDocument, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { engineAt } from '@/lib/confirmation-center/rules-engine/storage';
import { dayStartOf } from '@/components/confirmation/rules-editor/pro/geometry/day-grid';
import { buildDayTable } from '@/components/confirmation/rules-editor/simple/views/day-table';
import { openReadDoor, refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * GET /api/settings/confirmation-center/rules-engine/day-table?day=YYYY-MM-DD[&pending=1] — «جدول اليوم (بالمحرك)» (RE3f), for the open store: per seat (an opaque id and her turn number; the
 * name only with `users.view`) the stretches of that day with what THE resolver answers there — the buckets in order, the quota left and the caps in numbers, the rules that won in words.
 *
 * Built from the engine document IN FORCE (`pending=1`: the pending one), the real desk (`readEngineDesk` through `readDoorContext`) and the real queue facts, by the very segment machinery the
 * conflict check uses (`views.ts` → `agentSegments` → `resolve()`); there is no second copy of the engine here. `day` defaults to today in the store's timezone and may be up to 31 days
 * either side. Reads only: nothing is written, audited or cached, and no order, name of a customer, phone or address is read or sent.
 */
const MAX_DAYS_AWAY = 31;
const BAD_DAY_AR = 'اليوم لازم يكون تاريخ صحيح بشكل 2026-12-03 وضمن شهر من اليوم.';
const NO_PENDING_AR = 'ما في تعديل معلّق لهالمتجر.';

const BAD_DRAFT_AR = 'التعديل اللي ما انحفظ مش مفهوم — ما قدرنا نعمل معاينة.';
const DRAFT_LIMIT_BYTES = 400_000;

export async function GET(req: Request) {
  try {
    return await serve(req, 'READ', await openReadDoor('day-table'));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * POST …/day-table {draft, day?} — THE LIVE PREVIEW (RE5a1): the very same table, built from the document the editor holds and has NOT saved. It writes nothing (no save, no audit, no cache), so `rules_view`
 * is all it needs; the draft is judged by `validateEngineDocument` like any document, and a document that does not read is refused, never guessed. Same rate limit as the table itself.
 */
export async function POST(req: Request) {
  try {
    return await serve(req, 'DRAFT', await openReadDoor('day-table'));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/** The draft of a POST body, judged like any document. Read AFTER the door's guards, so a body is never parsed for someone who may not read. */
async function draftOf(req: Request): Promise<{ document: EngineDocument; day: string | null } | { refusal: Response }> {
  const text = await req.text().catch(() => '');
  if (text.length > DRAFT_LIMIT_BYTES) return { refusal: refuse(413, 'DRAFT_TOO_BIG', BAD_DRAFT_AR) };
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const asked = body && typeof body === 'object' && !Array.isArray(body) ? (body as { draft?: unknown; day?: unknown }) : null;
  if (!asked || asked.draft === undefined) return { refusal: refuse(400, 'DRAFT_REQUIRED', BAD_DRAFT_AR) };
  const checked = validateEngineDocument(asked.draft);
  if (!checked.ok) return { refusal: refuse(400, 'BAD_DRAFT', BAD_DRAFT_AR) };
  return { document: checked.value, day: typeof asked.day === 'string' ? asked.day : null };
}

async function serve(req: Request, mode: 'READ' | 'DRAFT', gate: Awaited<ReturnType<typeof openReadDoor>>) {
  try {
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, canEdit, seesNames } = gate.open;
    const { companyId, storeId, country } = ctx;
    const url = new URL(req.url);
    const drafted = mode === 'DRAFT' ? await draftOf(req) : null;
    if (drafted && 'refusal' in drafted) return drafted.refusal;
    const previewed = drafted;
    const wantsPending = !previewed && url.searchParams.get('pending') === '1';

    const now = new Date();
    const at = engineAt(stored, now.getTime());
    if (wantsPending && !at.pending) return refuse(404, 'NO_PENDING', NO_PENDING_AR);
    const document = previewed ? previewed.document : wantsPending && at.pending ? at.pending.document : at.inForce;

    const today = momentOf(now, country.timezone).date;
    const asked = (previewed ? previewed.day : url.searchParams.get('day')) ?? today;
    const askedMs = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? Date.parse(`${asked}T00:00:00Z`) : Number.NaN;
    const valid = Number.isFinite(askedMs) && new Date(askedMs).toISOString().slice(0, 10) === asked;
    const away = valid ? Math.round((askedMs - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : Number.POSITIVE_INFINITY;
    if (!valid || Math.abs(away) > MAX_DAYS_AWAY) return refuse(400, 'BAD_DAY', BAD_DAY_AR);
    const dayStartMs = dayStartOf(asked, country.timezone);

    const context = await readDoorContext({ companyId, storeId, country, seesNames, now });
    const scope = { companyId, storeId };
    const calendar = () => ({ workHoursStart: country.workHoursStart as string, workHoursEnd: country.workHoursEnd as string, weekendDays: country.weekendDays ?? [], timezone: country.timezone });
    const returns = (await readReturnsMode(db, companyId, { now, calendar })) ?? undefined;
    const fresh = readsOf(document).fresh ? (await readConfirmationRule(db, companyId, now.getTime())).freshMinutes : undefined;
    const queue = await queueOf(db, { scope, now, returns }, { counts: true, oldest: true, fresh });
    const runs = await runsOf(db, document, { companyId, storeId, now });
    const hours = cadenceWorkWindow(country.workHoursStart, country.workHoursEnd);

    // What each girl has already pulled today: the quota LEFT is real for today, and only for today (another day starts from nothing).
    const counters: Record<string, Awaited<ReturnType<typeof countersOf>>['counters']> = {};
    if (asked === today) {
      for (const seat of context.desk.agents) counters[seat.id] = (await countersOf(db, { companyId, storeId, userId: seat.id, now, timezone: country.timezone, runFromMs: seat.attendance.firstInAtMs })).counters;
    }
    const table = buildDayTable({
      document, seats: context.desk.agents, names: seesNames ? new Map(context.desk.agents.map((a) => [a.id, a.nameAr])) : null, base: context.base, queue, runs, counters,
      day: asked, dayStartMs, storeHours: { from: minutesOf(hours.start), to: minutesOf(hours.end) },
    });
    return NextResponse.json({ storeId, engine: { enabled: document.enabled }, pending: wantsPending, preview: previewed !== null, canEdit, nowMinute: asked === today ? momentOf(now, country.timezone).minute : null, ...table });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
