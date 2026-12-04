import type { Prisma } from '@prisma/client';
import { createNotification } from '../../notification';
import { SHARED, type BucketKey } from './registry';
import type { Effect } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE EFFECTS THE PULL CARRIES OUT (RE5b): «تأجيل السحب» · «تنبيه» · «نقل بين السلال». None writes an order: the first is a hold on what the pull deals to HER, the second a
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
export const NOTIFY_DAILY_CAP = 5;

/**
 * MOVE (from, to) — «نقل بين السلال» (RE5b-2): the orders of `from` are dealt to her in `to`'s slot, under `to`'s filter and ordering; `from` is not walked on its own.
 * Read once (the strongest layer that fits has the last word — effects arrive weakest first — so it never chains), and only between two shared buckets she is ALREADY
 * dealt: a move cannot open a bucket her layers did not give her, and it writes nothing to any order. Anything else is no move.
 */
export function moveOf(effects: readonly Effect[], buckets: readonly BucketKey[]): { from: BucketKey; to: BucketKey } | null {
  const last = effects.filter((e) => e.action.action === 'MOVE').at(-1);
  if (!last) return null;
  const from = String(last.action.from) as BucketKey;
  const to = String(last.action.to) as BucketKey;
  const shared = (b: BucketKey) => (SHARED as readonly string[]).includes(b) && buckets.includes(b);
  return from !== to && shared(from) && shared(to) ? { from, to } : null;
}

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
  let room = NOTIFY_DAILY_CAP - today.length;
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
