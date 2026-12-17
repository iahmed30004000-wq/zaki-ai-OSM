import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { createNotification } from '../../notification';
import { resolveAudience } from '../../notification-audience';
import { dayIn } from '../../real-date';
import { activeStores } from './shared';

/**
 * HOW FAR BACK THE MORNING READ LOOKS (F-45, A-118) — a new named number.
 *
 * An order postponed and never decided keeps its old date for ever, so the
 * read had no floor and no order: once a store held 200 such orders (all
 * announced long ago) they filled the `take: 200` every morning and the order
 * due today was never read. Now the read is newest-due first, paged to the
 * end, and stops this many days back: a date older than that was announced
 * when it came due (or, after a week of a parked job, is in «المتابعة» for a
 * person to read, not news for the bell).
 */
export const POSTPONED_LOOKBACK_DAYS = 7;

/**
 * UNTIL WHEN A ROW IN THE OLD WORDING (THE UTC DAY) COUNTS AS «ALREADY TOLD» (F-45, A-118).
 *
 * Before F-45 the sentence carried the UTC day; now it carries the store's. An order told in the old wording must not be told again
 * because the wording changed — but only rows the OLD code wrote can be in the old wording. A row written after the change in the new
 * wording can read like the old wording of ANOTHER date (told for 12/12 10:00, then postponed again to 13/12 01:00 store time, whose
 * UTC day is the 12th), and counting it would leave the new date unannounced. So the old wording counts only for rows written before
 * this moment, set after the change goes live. A deploy later than this date: move it, or one order postponed to 00:00–03:00 store
 * time may be told twice once.
 */
export const LEGACY_WORDING_UNTIL = new Date('2027-01-15T00:00:00.000Z');

/** One page of the read: the size the read always had. */
const PAGE = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Postponed orders coming due, surfaced before the date rather than after.
 *
 * To the agent holding the order and this store's confirmation supervisors
 * — the two people the postponed screen shows it to — and linked to that
 * screen. (The old link, /orders?highlight=…, was read by nothing.)
 *
 * Idempotent per order AND date: the message carries both, so an order
 * postponed again to a new date is announced again, and one already
 * announced for this date is not. Legacy rows (no store) count too, so the
 * first run after the per-recipient change does not repeat what was
 * already said.
 */
export const surfacePostponed: JobDefinition = {
  name: 'surface-postponed',
  everySeconds: 86_400,
  // First thing, so a postponed order is on somebody's desk when they
  // sit down rather than discovered at four in the afternoon.
  at: '08:00',
  description: 'تنبيه بالطلبات المؤجَّلة التي حان موعدها',
  async run({ now }): Promise<JobResult> {
    const horizon = new Date(now.getTime() + 2 * DAY_MS);
    const floor = new Date(now.getTime() - POSTPONED_LOOKBACK_DAYS * DAY_MS);
    let notified = 0;

    for (const store of await activeStores()) {
      // A-118: newest-due first, every page to the last — never «the first 200 the table happens to give».
      const due: { id: string; orderNumber: string; postponedUntil: Date | null; claimedById: string | null }[] = [];
      for (let cursor: string | undefined; ; ) {
        const page = await db.order.findMany({
          where: {
            companyId: store.companyId,
            storeId: store.id,
            confirmationStatus: 'POSTPONED',
            postponedUntil: { not: null, gte: floor, lte: horizon },
          },
          orderBy: [{ postponedUntil: 'desc' }, { id: 'desc' }],
          select: { id: true, orderNumber: true, postponedUntil: true, claimedById: true },
          take: PAGE,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        due.push(...page);
        if (page.length < PAGE) break;
        cursor = page[page.length - 1].id;
      }

      if (due.length === 0) continue;
      // The store's own calendar day for the sentence (A-118): 01:00 on the 12th in the store is the 12th, not the UTC 11th.
      let timezone = store.country?.timezone || 'UTC';
      try {
        dayIn(now, timezone);
      } catch {
        // A zone name the runtime does not know (RangeError) must not stop the morning for every store after this one.
        timezone = 'UTC';
      }

      // Everyone this store's announcements go to, resolved ONCE for the
      // store — supervisors, and every agent holding one of these orders —
      // rather than the full audience lookup again for each of up to two
      // hundred orders.
      const people = await resolveAudience({
        companyId: store.companyId,
        storeId: store.id,
        audience: { userIds: due.map((o) => o.claimedById) },
      });
      const supervisors = await resolveAudience({
        companyId: store.companyId,
        storeId: store.id,
        audience: { permission: 'confirmation.supervise' },
      });
      const byId = new Map(people.map((u) => [u.id, u]));

      for (const order of due) {
        if (!order.postponedUntil) continue;
        const message = `الطلب ${order.orderNumber} مؤجَّل حتى ${dayIn(order.postponedUntil, timezone)}`;
        // The sentence as it was written before A-118 (the UTC day). Where the two days differ, an order told
        // under the old wording is still «already told» — the change of wording must not announce it twice.
        const legacy = `الطلب ${order.orderNumber} مؤجَّل حتى ${order.postponedUntil.toISOString().slice(0, 10)}`;
        // Only a PERSONAL row counts as "already told". A row from before
        // stage 17 is history nobody but a supervisor can see, and counting
        // it would leave the agent holding the order never told at all.
        let already = false;
        for (const said of legacy === message ? [message] : [message, legacy]) {
          const row = await db.notification.findFirst({
            where: {
              companyId: store.companyId,
              type: 'POSTPONED_DUE',
              message: said,
              userId: { not: null },
              storeId: store.id,
              // The old wording counts only where the old code wrote it (see LEGACY_WORDING_UNTIL).
              ...(said === message ? {} : { createdAt: { lt: LEGACY_WORDING_UNTIL } }),
            },
            select: { id: true },
          });
          if (row) {
            already = true;
            break;
          }
        }
        if (already) continue;

        const holder = order.claimedById ? byId.get(order.claimedById) : undefined;
        const told = await createNotification({
          companyId: store.companyId,
          storeId: store.id,
          audience: {},
          recipients: holder ? [...supervisors, holder] : supervisors,
          title: 'طلب مؤجَّل حان موعده',
          message,
          type: 'POSTPONED_DUE',
          // The supervisor's «المتابعة»; an agent's postponed orders are a tab of «طلباتي».
          link: ['/confirmation/follow-up', '/confirmation/mine?tab=postponed'],
        });
        if (told) notified++;
      }
    }

    return { processed: notified, detail: notified ? `${notified} طلباً مؤجَّلاً حان موعده` : 'لا مؤجَّلات مستحقة' };
  },
};
