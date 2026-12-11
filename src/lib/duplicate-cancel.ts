import type { Prisma } from '@prisma/client';

/**
 * THE MARK OF A CANCEL THE RULE WROTE — «مكرر من طلب #…» (P7).
 *
 * When the owner's duplicates rule cancels an order (`rules-engine/duplicates/carry-out.ts`), nobody refused it: no girl decided, no customer said no, no ad failed to sell.
 * The status-log note of that cancel starts with `DUPLICATE_CANCEL_MARK` — written in the SAME transaction as the cancel by `endOrder`, so the mark and the cancel are one fact — and every
 * reader that counts refusals (the scorecard, the team report, the end-of-day, «شغلي», the desk's numbers, the moderators' rates) or ads (the media buyer's feed) reads it through the
 * two fragments below and does not count it. A human's own «مكرر» refusal carries no mark and is counted exactly as before.
 */
export const DUPLICATE_CANCEL_MARK = 'قاعدة المكرر — ';

/** Why a conversion of an order the rule cancelled is never sent to the ad platform (the row is written, or stood down, as SKIPPED with this reason). */
export const DUPLICATE_NOT_SENT_AR = 'الطلب مكرر وانلغى بقاعدة المكرر — ما انرسل للإعلان';

/** For a `select` on `Order`: is there a status-log row carrying the mark? Key on the mark, never on the reason code (a person's own «مكرر» refusal has none). */
export const duplicateCancelMarkSelect = { where: { note: { startsWith: DUPLICATE_CANCEL_MARK } }, select: { id: true }, take: 1 } as const;

/** The status-log note of the rule's cancel: the mark and the number of the order that stays. A number only — never a name, a phone or an address. */
export const duplicateCancelNote = (keepOrderNumber: string): string => `${DUPLICATE_CANCEL_MARK}مكرر من طلب #${keepOrderNumber}`;

/** For a query on `OrderStatusLog`: the rows that are NOT the rule's cancel. (`NOT … startsWith` alone drops the rows with no note, so the null is said.) */
export const notDuplicateCancelLog: Prisma.OrderStatusLogWhereInput = { OR: [{ note: null }, { NOT: { note: { startsWith: DUPLICATE_CANCEL_MARK } } }] };

/** For a query on `Order`: the orders the rule did NOT cancel. */
export const notDuplicateCancelled: Prisma.OrderWhereInput = { statusLogs: { none: { note: { startsWith: DUPLICATE_CANCEL_MARK } } } };

