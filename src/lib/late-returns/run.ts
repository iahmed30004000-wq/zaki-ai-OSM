import { db } from '../db';
import { adapterFor, type ProviderLike } from '../couriers';
import { isAnOutage, outageReason } from '../couriers/outage';
import type { CourierEvent } from '../couriers/types';
import { zonedParts } from '../business-calendar';
import { createNotification } from '../notification';
import { logAudit } from '../audit';
import { sendFileToContact } from '../whatsapp/send';
import { effectiveMode, fillMessage, type LateReturnsRule } from './config';
import { bucketOf, platformOf } from './classify';
import { lateCandidates, type Candidate } from './candidates';
import { buildSheet, dayKeyOf, SHEET_MIME } from './sheet';
import { BUCKETS, claimRecipient, markRecipient, patchState, readState, type Bucket, type LateReturnsState, type Scan, type SentTo } from './state';

/**
 * ONE COURIER IN ONE STORE, ONE WAKE OF THE JOB — and the send itself, which «ابعت هلق» calls too.
 *
 *   1. The day's turn is due every `everyDays` days from the last one. From an hour before the setting's hour the check starts:
 *      the late parcels are read and the courier is asked about each, SCAN_BATCH parcels a wake, through the adapter's own
 *      `fetchEvents` (its own pacing, the same door the two-minute sweep uses), so the sweep is held up by seconds, not minutes.
 *      The answers are kept (`state.ts`) until the send.
 *   2. The courier not answering at all (the first chunk is an outage, `couriers/outage.ts`) asks again OUTAGE_RETRY_MS later
 *      the same day, and sends nothing meanwhile. A parcel it did not answer about is counted alone and never sent.
 *   3. From the hour, with every parcel asked: a TRIAL ends here (the screen shows the sheet); ON sends it — nothing when it is
 *      empty — to each person once (`claimRecipient`), and counts each parcel's sheets for the bell after `alertAfter`.
 *
 * It changes no order, receives no return, touches no stock and no money. Its writes are its own record, the WhatsApp message
 * rows of what it sent, an audit line and a bell.
 */

export const SCAN_BATCH = 40;
const CHUNK = 10;
export const OUTAGE_RETRY_MS = 30 * 60_000;
/** A send that reached nobody is tried again after this, the same day. */
export const SEND_RETRY_MS = 30 * 60_000;
/**
 * WHAT ONE WAKE OF THE JOB MAY SPEND ASKING COURIERS, ALL COURIERS TOGETHER.
 *
 * The worker runs its jobs one after another: every second this job spends on a courier's API is a second the two-minute
 * status sweep waits. So a wake asks at most WAKE_CALLS parcels and stops at WAKE_MS, between chunks, whatever is left; the
 * answers so far are kept and the rest wait for the next wake. Two chunks in a row that are all errors stop it too (a courier
 * timing out call by call would otherwise hold the loop ten seconds a parcel).
 */
export const WAKE_CALLS = 20;
export const WAKE_MS = 15_000;
/** The check starts this many hours before the hour, so the sheet is ready when it is due (18 wakes × 20 = 360 parcels). */
export const PREP_LEAD_HOURS = 3;
/** «ابعت هلق» sends a check finished within this; an older one is asked again first («افحص هلق»). */
export const FRESH_SCAN_MS = 24 * 3_600_000;
export const SEND_AUDIT = 'late_returns.sheet.send';

export interface Courier extends ProviderLike {
  id: string;
  name: string;
  code: string;
}

export interface Ctx {
  companyId: string;
  key: string;
  storeId: string;
  rule: LateReturnsRule;
  courier: Courier;
  timezone: string;
  now: Date;
  /** The wake's allowance, shared by every courier of the wake (the job makes one). Absent: one batch's worth. */
  budget?: Budget;
}

export interface Budget {
  calls: number;
  /** A wall-clock instant (ms) after which no new chunk is asked. */
  until: number;
  clock?: () => number;
}

export const wakeBudget = (clock: () => number = Date.now): Budget => ({ calls: WAKE_CALLS, until: clock() + WAKE_MS, clock });

export type StepOutcome = 'OFF' | 'NOT_DUE' | 'ASKED' | 'OUTAGE' | 'WAITING' | 'SHOWN' | 'SENT' | 'EMPTY' | 'NOT_SENT';

/** Whole days from one local day to another (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const at = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((at(to) - at(from)) / 86_400_000);
}

export function turnDue(rule: LateReturnsRule, state: LateReturnsState, today: string): boolean {
  return !state.lastRunDay || daysBetween(state.lastRunDay, today) >= rule.everyDays;
}

const allAnswered = (scan: Scan): Set<string> => new Set(BUCKETS.flatMap((b) => scan.answers[b] ?? []));

const newScan = (day: string, now: Date, manual: boolean): Scan => ({
  day,
  manual,
  startedAt: now.toISOString(),
  doneAt: null,
  answers: {},
  noBarcode: 0,
  outageAt: null,
  outage: null,
});

export async function stepOne(ctx: Ctx): Promise<StepOutcome> {
  const mode = effectiveMode(ctx.rule);
  if (mode === 'OFF') return 'OFF';
  const today = dayKeyOf(ctx.now, ctx.timezone);
  const hour = zonedParts(ctx.now, ctx.timezone).hour;
  let state = await readState(ctx.companyId, ctx.key);
  const due = turnDue(ctx.rule, state, today);
  const prep = due && hour >= ctx.rule.hour - PREP_LEAD_HOURS;

  // A check is started by a press («افحص هلق»), or by the day's turn when none of today's exists yet.
  if (state.scanRequested || (prep && state.scan?.day !== today)) {
    const manual = state.scanRequested;
    state = (
      await patchState(ctx.companyId, ctx.key, (s) => ({ next: { ...s, scanRequested: false, scan: newScan(today, ctx.now, manual) } }))
    ).state;
  }

  const scan = state.scan;
  if (scan && !scan.doneAt) {
    // A day's check that did not finish by midnight is left: the next turn starts its own. A press's check is finished whenever.
    if (scan.day !== today && !scan.manual) return 'NOT_DUE';
    if (scan.outageAt && ctx.now.getTime() - Date.parse(scan.outageAt) < OUTAGE_RETRY_MS) return 'WAITING';
    return askBatch(ctx, scan);
  }
  if (!due || hour < ctx.rule.hour || !scan || scan.day !== today || !scan.doneAt) return 'NOT_DUE';

  if (mode === 'TRIAL') {
    await patchState(ctx.companyId, ctx.key, (s) => ({ next: { ...s, lastRunDay: today } }));
    return 'SHOWN';
  }
  // Nobody reached today (WhatsApp down, Meta refused): tried again after the gap, the same day — never two messages a person.
  const last = state.send;
  if (last?.day === today && last.recipients.length > 0 && last.recipients.every((r) => r.status === 'FAILED') && ctx.now.getTime() - Date.parse(last.at) < SEND_RETRY_MS) {
    return 'WAITING';
  }
  const sent = await sendSheet(ctx, scan, null);
  // The turn is done once the sheet went to somebody, or there was nothing to send; a send that reached nobody is tried again.
  if (sent.outcome !== 'NOT_SENT') await patchState(ctx.companyId, ctx.key, (s) => ({ next: { ...s, lastRunDay: today } }));
  return sent.outcome;
}

/** Ask the courier about the next batch of the check's parcels, and keep its answers. */
async function askBatch(ctx: Ctx, scan: Scan): Promise<StepOutcome> {
  const { candidates, noBarcode } = await lateCandidates(db, {
    companyId: ctx.companyId,
    storeId: ctx.storeId,
    providerId: ctx.courier.id,
    days: ctx.rule.days,
    now: ctx.now,
  });
  const asked = allAnswered(scan);
  const waiting = candidates.filter((c) => !asked.has(c.id));
  const budget = ctx.budget ?? { calls: SCAN_BATCH, until: Number.POSITIVE_INFINITY };
  const clock = budget.clock ?? Date.now;
  const batch = waiting.slice(0, Math.min(SCAN_BATCH, Math.max(0, budget.calls)));
  if (waiting.length > 0 && batch.length === 0) return 'WAITING';

  const answers: Partial<Record<Bucket, string[]>> = {};
  let askedNow = 0;
  if (batch.length > 0) {
    const adapter = adapterFor(ctx.courier);
    if (!adapter.automated) return markOutage(ctx, scan, 'الشركة ما إلها ربط يقدر يسألها');
    const events: CourierEvent[] = [];
    let deadChunks = 0;
    for (let i = 0; i < batch.length; i += CHUNK) {
      if (i > 0 && (clock() >= budget.until || deadChunks >= 2)) break;
      const part = batch.slice(i, i + CHUNK);
      const chunk = await adapter.fetchEvents(part.map((c) => c.trackingNumber));
      budget.calls -= part.length;
      if (i === 0 && isAnOutage(chunk)) return markOutage(ctx, scan, outageReason(chunk));
      deadChunks = chunk.length > 0 && chunk.every((e) => e.rawStatus === 'ERROR') ? deadChunks + 1 : 0;
      events.push(...chunk);
      askedNow = i + part.length;
    }
    const byBarcode = new Map(events.map((e) => [e.trackingNumber.trim(), e]));
    const platform = platformOf(ctx.courier);
    for (const c of batch.slice(0, askedNow)) (answers[bucketOf(platform, byBarcode.get(c.trackingNumber))] ??= []).push(c.id);
  }
  const finish = askedNow >= waiting.length;

  await patchState(ctx.companyId, ctx.key, (s) => {
    // A press started a new check meanwhile: these answers belong to the old one.
    if (!s.scan || s.scan.startedAt !== scan.startedAt) return { next: null };
    const merged: Partial<Record<Bucket, string[]>> = { ...s.scan.answers };
    for (const b of BUCKETS) if (answers[b]) merged[b] = [...new Set([...(merged[b] ?? []), ...answers[b]!])];
    return {
      next: { ...s, scan: { ...s.scan, answers: merged, noBarcode, outageAt: null, outage: null, doneAt: finish ? ctx.now.toISOString() : null } },
    };
  });
  return 'ASKED';
}

async function markOutage(ctx: Ctx, scan: Scan, why: string): Promise<StepOutcome> {
  await patchState(ctx.companyId, ctx.key, (s) =>
    !s.scan || s.scan.startedAt !== scan.startedAt ? { next: null } : { next: { ...s, scan: { ...s.scan, outageAt: ctx.now.toISOString(), outage: why } } }
  );
  return 'OUTAGE';
}

/** The parcels of the sheet now: answered «still with the courier», and still late and not received. */
export async function sheetCandidates(ctx: Omit<Ctx, 'key'>, scan: Scan): Promise<Candidate[]> {
  const atCourier = new Set(scan.answers.AT_COURIER ?? []);
  if (atCourier.size === 0) return [];
  const { candidates } = await lateCandidates(db, {
    companyId: ctx.companyId,
    storeId: ctx.storeId,
    providerId: ctx.courier.id,
    days: ctx.rule.days,
    now: ctx.now,
  });
  return candidates.filter((c) => atCourier.has(c.id));
}

export interface SendOutcome {
  outcome: 'SENT' | 'EMPTY' | 'NOT_SENT';
  count: number;
  recipients: SentTo[];
}

/**
 * THE SEND — to each person of the setting once a day. Inside Meta's 24-hour window (the person wrote to the company's number in
 * the last day) a plain file with the text; outside it, the approved template with the file in its header. Nothing when the
 * sheet is empty. `byUserId`: who pressed «ابعت هلق»; null for the job.
 */
export async function sendSheet(ctx: Ctx, scan: Scan, byUserId: string | null): Promise<SendOutcome> {
  const rows = await sheetCandidates(ctx, scan);
  if (rows.length === 0) return { outcome: 'EMPTY', count: 0, recipients: [] };
  const today = dayKeyOf(ctx.now, ctx.timezone);
  const sheet = buildSheet(rows, ctx.now, ctx.timezone);
  let mediaId: string | null = null;
  const results: SentTo[] = [];

  for (const r of ctx.rule.recipients) {
    const claimed = await claimRecipient(ctx.companyId, ctx.key, { day: today, now: ctx.now, byUserId, count: sheet.count, name: r.name, phone: r.phone });
    if (!claimed) continue;
    let mark: Omit<SentTo, 'name' | 'phone'>;
    try {
      const res = await sendFileToContact(
        ctx.companyId,
        r,
        { bytes: sheet.bytes, mimeType: SHEET_MIME, fileName: sheet.fileName, mediaId },
        {
          caption: fillMessage(ctx.rule.message, { name: r.name, count: sheet.count, days: ctx.rule.days }),
          template: ctx.rule.templateName
            ? { name: ctx.rule.templateName, lang: ctx.rule.templateLang, bodyValues: [r.name, String(sheet.count), String(ctx.rule.days)] }
            : null,
          auditAction: SEND_AUDIT,
          now: ctx.now,
        }
      );
      if (res.mediaId) mediaId = res.mediaId;
      mark = res.ok ? { status: 'SENT', kind: res.kind, wamid: res.wamid } : { status: 'FAILED', error: res.code };
    } catch (e) {
      // The error's name only: never a number, a token or a body.
      mark = { status: 'FAILED', error: (e as Error)?.name?.slice(0, 40) || 'ERROR' };
    }
    await markRecipient(ctx.companyId, ctx.key, today, r.phone, mark);
    results.push({ name: r.name, phone: r.phone, ...mark });
  }

  // Everybody had today's already (a press before the job, or the other way round): nothing was sent now, nothing to log or count.
  if (results.length === 0) return { outcome: 'SENT', count: sheet.count, recipients: [] };

  const ok = results.some((r) => r.status === 'SENT');
  await logAudit({
    companyId: ctx.companyId,
    userId: byUserId,
    action: 'LATE_RETURNS_SENT',
    entity: 'DeliveryProvider',
    entityId: ctx.courier.id,
    // Names and outcomes only — no number of a person, and nothing of a customer.
    newData: { storeId: ctx.storeId, count: sheet.count, recipients: results.map((r) => ({ name: r.name, status: r.status, kind: r.kind ?? null, error: r.error ?? null })) },
  }).catch(() => undefined);

  if (ok) await countAndAlert(ctx, rows, scan, today);
  return { outcome: ok ? 'SENT' : 'NOT_SENT', count: sheet.count, recipients: results };
}

/** One more sheet for each parcel on it; a parcel that reaches `alertAfter` rings the returns desk's bell once, by its number. */
async function countAndAlert(ctx: Ctx, rows: Candidate[], scan: Scan, today: string): Promise<void> {
  const onSheet = new Set(rows.map((r) => r.id));
  // A parcel keeps its count while it is still in the check under any answer (a courier that did not answer once, or said
  // something else once, does not start it from zero); it is forgotten once it left the check — received, or no longer late.
  const stillLate = new Set([...onSheet, ...allAnswered(scan)]);
  const { out: reached } = await patchState<string[]>(ctx.companyId, ctx.key, (s) => {
    if (s.countedDay === today) return { next: null, out: [] };
    const counts: Record<string, number> = {};
    for (const [id, n] of Object.entries(s.counts)) if (stillLate.has(id)) counts[id] = n;
    for (const id of onSheet) counts[id] = (counts[id] ?? 0) + 1;
    const alerted = s.alerted.filter((id) => stillLate.has(id));
    const fresh = [...onSheet].filter((id) => counts[id] >= ctx.rule.alertAfter && !alerted.includes(id));
    return { next: { ...s, counts, alerted: [...alerted, ...fresh], countedDay: today }, out: fresh };
  });
  if (!reached || reached.length === 0) return;
  const numbers = rows.filter((r) => reached.includes(r.id)).map((r) => r.orderNumber);
  const shown = numbers.slice(0, 15).join('، ') + (numbers.length > 15 ? '، …' : '');
  await createNotification({
    companyId: ctx.companyId,
    storeId: ctx.storeId,
    audience: { permission: 'ops.returns' },
    // A general alert, as the sweep's «شحنة مفقودة» is: RETURNS_NOT_RECEIVED is the 09:00 reminder's, which says once a day per
    // store — a row of that type written first would silence it.
    type: 'SYSTEM_ALERT',
    title: 'مرتجعات انبعتت للشركة كذا مرة وما رجعت',
    message: `${numbers.length} طرد عند ${ctx.courier.name} انبعت بكشف المتأخر ${ctx.rule.alertAfter} مرات وما رجع: ${shown}`,
    link: '/ops/returns',
  }).catch(() => undefined);
}
