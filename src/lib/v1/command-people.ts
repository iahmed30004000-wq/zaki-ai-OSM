import crypto from 'crypto';
import { db } from '../db';
import { localDay } from '../eod-report';
import { DELIVERED_SHIPPING } from '../order-state';
import { realStores, windowOf, type StoreFacts } from './command-orders';
import { V1_CODE, V1Fault } from './door';

/**
 * THE CONFIRMATION TEAM'S DAY — what Zaki Command reads of the people, and not one of their names.
 *
 * ── THE SAME TWO COUNTS THE TEAM LEADER'S END-OF-DAY REPORT PRINTS ──
 *
 * `systemNumbers` (`eod-report.ts`) counts, for one day of one store and for each agent: the orders she CLAIMED (a claim row of
 * that day, once per order) and the orders she CONFIRMED (her LAST confirmation decision on each order, that day). This reads the
 * same two tables with the same two rules over a whole range and cuts each row into the store's own day — so a day's row here is
 * the figure that report holds for that agent, that store and that day (`the-command-door.test.ts` runs both over one book).
 *
 *   pulled                  `claims`    — distinct orders she claimed that day
 *   confirmed               `confirmed` — orders whose last decision of hers that day was «confirmed»
 *   delivered_of_confirmed  of those confirmed, how many are delivered now (whole or in part — `DELIVERED_SHIPPING`)
 *
 * ── AN AGENT IS A HASH ──
 *
 * `agent_ref` is a one-way hash of the staff id and the company: stable, so Command can follow an agent from day to day, and
 * meaningless anywhere else. No name, no e-mail, no id. The staff id is a random UUID, so the hash cannot be walked back to it.
 * `role` is the account's own role word (`CONFIRMATION_AGENT`, `MODERATOR` …), a closed list, never free text.
 */

/** A claim or a decision table that grows past this in one store and range is refused, never cut short. */
const ROW_CAP = 100_000;

/** The opaque reference of a staff member. Never the id, never a name. */
export function agentRef(companyId: string, userId: string): string {
  return 'ag_' + crypto.createHash('sha256').update(`zaki-command:v1:${companyId}:${userId}`, 'utf8').digest('hex').slice(0, 16);
}

interface Row {
  date: string;
  store: string;
  userId: string;
  pulled: Set<string>;
  confirmed: number;
  deliveredOfConfirmed: number;
}

export async function readConfirmationDaily(companyId: string, stores: StoreFacts[], range: { from: string; to: string }) {
  const rows = new Map<string, Row>();
  const at = (date: string, store: string, userId: string): Row => {
    const key = `${date}|${store}|${userId}`;
    let r = rows.get(key);
    if (!r) {
      r = { date, store, userId, pulled: new Set(), confirmed: 0, deliveredOfConfirmed: 0 };
      rows.set(key, r);
    }
    return r;
  };

  for (const store of realStores(stores)) {
    const win = windowOf(store, range);
    const inRange = { gte: win.start, lt: win.end };
    const [claims, decisions] = await Promise.all([
      db.orderClaimHistory.findMany({
        where: { companyId, action: 'CLAIMED', createdAt: inRange, order: { storeId: store.id } },
        select: { userId: true, orderId: true, createdAt: true },
        take: ROW_CAP + 1,
      }),
      db.orderStatusLog.findMany({
        where: {
          companyId,
          statusType: 'CONFIRMATION',
          newValue: { in: ['CONFIRMED', 'REJECTED'] },
          createdAt: inRange,
          order: { storeId: store.id },
        },
        // The order's id is read to find an agent's LAST decision on it and is never sent on.
        select: { changedById: true, orderId: true, newValue: true, createdAt: true, order: { select: { shippingStatus: true } } },
        orderBy: { createdAt: 'asc' },
        take: ROW_CAP + 1,
      }),
    ]);
    if (claims.length > ROW_CAP || decisions.length > ROW_CAP) {
      throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, 'The range holds more confirmation work than one call may carry; ask a shorter range', {
        field: 'to',
        store: store.id,
      });
    }

    for (const c of claims) at(localDay(c.createdAt, store.timezone), store.id, c.userId).pulled.add(c.orderId);

    // The LAST decision of each (day, agent, order) stands — the rows came oldest first, so the last write wins.
    const last = new Map<string, (typeof decisions)[number]>();
    for (const d of decisions) last.set(`${localDay(d.createdAt, store.timezone)}|${d.changedById}|${d.orderId}`, d);
    for (const [key, d] of last) {
      if (d.newValue !== 'CONFIRMED') continue;
      const r = at(key.slice(0, 10), store.id, d.changedById);
      r.confirmed += 1;
      if ((DELIVERED_SHIPPING as readonly string[]).includes(d.order.shippingStatus)) r.deliveredOfConfirmed += 1;
    }
  }

  const ids = [...new Set([...rows.values()].map((r) => r.userId))];
  const users = ids.length ? await db.user.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, role: true } }) : [];
  const roleOf = new Map(users.map((u) => [u.id, u.role]));

  return [...rows.values()]
    .filter((r) => r.pulled.size > 0 || r.confirmed > 0)
    .map((r) => ({
      date: r.date,
      store: r.store,
      role: roleOf.get(r.userId) ?? 'UNKNOWN',
      agent_ref: agentRef(companyId, r.userId),
      pulled: r.pulled.size,
      confirmed: r.confirmed,
      delivered_of_confirmed: r.deliveredOfConfirmed,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.store.localeCompare(b.store) || a.agent_ref.localeCompare(b.agent_ref));
}
