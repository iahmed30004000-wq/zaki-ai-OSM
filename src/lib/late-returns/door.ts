import { db } from '../db';
import { courierScope } from '../couriers/scope';
import { lateReturnsRuleFor, ruleKey } from './config';
import { FRESH_SCAN_MS, sendSheet, sheetCandidates, type Ctx, type SendOutcome } from './run';
import { patchState, readState } from './state';
import { buildSheet } from './sheet';

/**
 * WHAT THE RETURNS SCREEN'S BUTTONS DO — «افحص هلق», «ابعت هلق», «نزّل الكشف» — for one courier of THIS store (the session's
 * store, never a body's). The doors ask the permissions; this finds the courier and its setting, and refuses in Arabic.
 */

export type DoorRefusal = { ok: false; status: number; error: string };

const NOT_FOUND_AR = 'شركة الشحن مش من شركات هالمتجر';
const OFF_AR = 'المرتجعات المتأخرة مطفية لهالشركة — شغّلها من «شركات الشحن»';
const NO_SCAN_AR = 'ما في فحص جاهز من آخر 24 ساعة — اضغط «افحص هلق» واستنى كم دقيقة';
const NO_RECIPIENTS_AR = 'ما في مستلمين بالإعداد';

async function contextFor(companyId: string, storeId: string, providerId: string, now: Date): Promise<{ ok: true; ctx: Ctx } | DoorRefusal> {
  const [courier, store] = await Promise.all([
    db.deliveryProvider.findFirst({
      where: { id: providerId, isActive: true, ...courierScope(companyId, storeId) },
      select: { id: true, name: true, code: true, apiEnabled: true, adapterCode: true, apiConfig: true, apiCredentials: true },
    }),
    db.store.findFirst({ where: { id: storeId, companyId }, select: { id: true, country: { select: { timezone: true } } } }),
  ]);
  if (!courier || !store) return { ok: false, status: 404, error: NOT_FOUND_AR };
  const rule = await lateReturnsRuleFor(db, { companyId, providerId, storeId });
  return {
    ok: true,
    ctx: { companyId, key: ruleKey(providerId, storeId), storeId, rule, courier, timezone: store.country?.timezone || 'Asia/Damascus', now },
  };
}

/** «افحص هلق» — the next wake of the job (within ten minutes) starts a new check. Any mode but OFF. */
export async function requestScan(p: { companyId: string; storeId: string; providerId: string; now: Date }): Promise<{ ok: true } | DoorRefusal> {
  const found = await contextFor(p.companyId, p.storeId, p.providerId, p.now);
  if (!found.ok) return found;
  if (found.ctx.rule.mode === 'OFF') return { ok: false, status: 409, error: OFF_AR };
  await patchState(p.companyId, found.ctx.key, (s) => ({ next: { ...s, scanRequested: true } }));
  return { ok: true };
}

/**
 * «ابعت هلق» — the sheet of the last finished check (24 hours at most) to each person not yet sent to today. TRIAL may press it
 * too: that is how the first test message reaches the owner's own number. OFF never sends.
 */
export async function sendNow(p: { companyId: string; storeId: string; providerId: string; userId: string; now: Date }): Promise<{ ok: true; result: SendOutcome } | DoorRefusal> {
  const found = await contextFor(p.companyId, p.storeId, p.providerId, p.now);
  if (!found.ok) return found;
  const { ctx } = found;
  if (ctx.rule.mode === 'OFF') return { ok: false, status: 409, error: OFF_AR };
  if (ctx.rule.recipients.length === 0) return { ok: false, status: 409, error: NO_RECIPIENTS_AR };
  const scan = (await readState(p.companyId, ctx.key)).scan;
  if (!scan?.doneAt || p.now.getTime() - Date.parse(scan.doneAt) > FRESH_SCAN_MS) return { ok: false, status: 409, error: NO_SCAN_AR };
  const result = await sendSheet(ctx, scan, p.userId);
  return { ok: true, result };
}

/** «نزّل الكشف» — the same file the courier would receive, built now from the last check. */
export async function downloadSheet(p: { companyId: string; storeId: string; providerId: string; now: Date }): Promise<{ ok: true; bytes: Buffer; fileName: string } | DoorRefusal> {
  const found = await contextFor(p.companyId, p.storeId, p.providerId, p.now);
  if (!found.ok) return found;
  const { ctx } = found;
  if (ctx.rule.mode === 'OFF') return { ok: false, status: 409, error: OFF_AR };
  const scan = (await readState(p.companyId, ctx.key)).scan;
  if (!scan?.doneAt) return { ok: false, status: 409, error: NO_SCAN_AR };
  const rows = await sheetCandidates(ctx, scan);
  const sheet = buildSheet(rows, ctx.now, ctx.timezone);
  return { ok: true, bytes: sheet.bytes, fileName: sheet.fileName };
}
