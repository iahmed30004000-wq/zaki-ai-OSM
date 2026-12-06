import type { Prisma } from '@prisma/client';
import { createNotification } from '../../notification';
import { resolveAudience } from '../../notification-audience';
import { GAME_NUMBER_DEFAULTS } from '../../game-numbers';
import { readGameNumbers } from '../../game-numbers-store';
import type { BucketKey } from './registry';
import type { Effect } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE EFFECTS THE PULL CARRIES OUT (RE5b): «تأجيل السحب» · «تنبيه». None writes an order: the first is a hold on what the pull deals to HER, the second a
 * notice in her own bell through the notification piece the centre already uses.
 *
 *  • POSTPONE (bucket, minutes) — the bucket is not dealt to her for those minutes after HER last pull from it (read from the claim-history lines the pull already
 *    writes: no new column, no order change). The strongest layer that fits has the last word on a bucket (effects arrive weakest first). A hold older than the
 *    start of her day does not carry over (the lines are read for today).
 *  • NOTIFY (text) — one notice to her alone, the text the rule carries and nothing else (no order, no customer), once per rule-text per day, and at most
 *    `NOTIFY_DAILY_CAP` of these per day: a rule that fits on every pull does not fill her bell.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const NOTIFY_TITLE = 'تنبيه من قواعد المركز';
/** The old constant, now the DEFAULT of the owner's `notifyDailyCap` («أرقام اللعبة»); the pull reads the owner's number, the proof test reads this one. */
export const NOTIFY_DAILY_CAP = GAME_NUMBER_DEFAULTS.notifyDailyCap;

/** The buckets held back from her now: a POSTPONE that fits, and her last pull from that bucket is still inside its minutes. */
export function heldBuckets(effects: readonly Effect[], lastPullMs: Partial<Record<BucketKey, number>>, nowMs: number): Set<BucketKey> {
  const minutes = new Map<BucketKey, number>();
  for (const e of effects) if (e.action.action === 'POSTPONE') minutes.set(String(e.action.bucket) as BucketKey, Number(e.action.minutes));
  const held = new Set<BucketKey>();
  for (const [bucket, m] of minutes) {
    const last = lastPullMs[bucket];
    if (last !== undefined && nowMs < last + m * 60_000) held.add(bucket);
  }
  return held;
}

/** The notices her layers ask for now, one per text, in the order of the layers. */
export function noticesOf(effects: readonly Effect[]): string[] {
  return [...new Set(effects.filter((e) => e.action.action === 'NOTIFY').map((e) => String(e.action.textAr)))];
}

type Reader = { notification: { findMany: (args: Prisma.NotificationFindManyArgs) => Promise<{ message: string }[]> } };

/**
 * Tells her what her layers ask, once a day each. The count and the dedupe are read from her own notification rows of the day; the writer never throws
 * (`createNotification`), so a failed notice never fails a pull.
 */
export async function carryNotices(tx: unknown, ask: { companyId: string; storeId: string; userId: string; dayStart: Date }, effects: readonly Effect[]): Promise<number> {
  const texts = noticesOf(effects);
  if (texts.length === 0) return 0;
  const today = await (tx as Reader).notification.findMany({
    where: { companyId: ask.companyId, userId: ask.userId, storeId: ask.storeId, type: 'SYSTEM_ALERT', title: NOTIFY_TITLE, createdAt: { gte: ask.dayStart } },
    select: { message: true },
  });
  const sent = new Set(today.map((n) => n.message));
  // «أرقام اللعبة»: the owner's daily cap (the cached reader; the default is the old 5).
  const cap = (await readGameNumbers(tx as Parameters<typeof readGameNumbers>[0], ask.companyId)).notifyDailyCap;
  let room = cap - today.length;
  let told = 0;
  for (const text of texts) {
    if (room <= 0) break;
    if (sent.has(text)) continue;
    await createNotification({ companyId: ask.companyId, storeId: ask.storeId, audience: { userIds: [ask.userId] }, title: NOTIFY_TITLE, message: text, type: 'SYSTEM_ALERT' });
    room--;
    told++;
  }
  return told;
}

export const ALERT_TITLE = 'تنبيه من قواعد المركز';

/** Who holds `confirmation.supervise` for the store now. A failed read tells nobody extra and never fails the door (the named people are still told). */
const supervisorsOf = async (ask: { companyId: string; storeId: string }): Promise<string[]> => {
  try {
    return (await resolveAudience({ companyId: ask.companyId, storeId: ask.storeId, audience: { permission: 'confirmation.supervise' } })).map((u) => u.id);
  } catch {
    return [];
  }
};

/**
 * P1 — «نبّه» (ALERT) of a rule that starts «لما يدخل طلب» or «كل فترة»: the rule's own text to the people the rule was assigned to, once per person per text per day. It carries
 * no order and no customer: only the rule's text. The writer never throws (`createNotification`), so a failed notice never fails the door that called it.
 */
export async function carryAlerts(
  tx: unknown,
  ask: { companyId: string; storeId: string; dayStart: Date },
  given: readonly { text: string; userIds: readonly string[]; supervisors?: boolean }[]
): Promise<number> {
  const supervisors = given.some((a) => a.supervisors) ? await supervisorsOf(ask) : [];
  const alerts = given.map((a) => ({ text: a.text, userIds: a.supervisors ? [...new Set([...a.userIds, ...supervisors])] : a.userIds }));
  if (alerts.length === 0) return 0;
  const people = [...new Set(alerts.flatMap((a) => a.userIds))];
  if (people.length === 0) return 0;
  const today = await (tx as { notification: { findMany: (args: Prisma.NotificationFindManyArgs) => Promise<{ message: string; userId: string }[]> } }).notification.findMany({
    where: { companyId: ask.companyId, storeId: ask.storeId, userId: { in: people }, type: 'SYSTEM_ALERT', title: ALERT_TITLE, createdAt: { gte: ask.dayStart } },
    select: { message: true, userId: true },
  });
  const sent = new Set(today.map((n) => `${n.userId}\u0000${n.message}`));
  let told = 0;
  for (const alert of alerts) {
    const fresh = alert.userIds.filter((u) => !sent.has(`${u}\u0000${alert.text}`));
    if (fresh.length === 0) continue;
    await createNotification({ companyId: ask.companyId, storeId: ask.storeId, audience: { userIds: fresh }, title: ALERT_TITLE, message: alert.text, type: 'SYSTEM_ALERT' });
    told += fresh.length;
  }
  return told;
}
