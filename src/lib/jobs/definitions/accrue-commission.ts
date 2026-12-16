import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { accrueForOrder } from '../../commission';
import { awaitingCommission, newTally } from '../../commission-candidates';
import { SKIP_AR, activeStores } from './shared';

/** A unique index refused the row: Prisma says P2002, PostgreSQL 23505. */
function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === 'P2002' || code === '23505';
}

/**
 * Commission is earned on delivery. Until this ran on a schedule it only
 * accrued when somebody pressed a button, which meant a month could close
 * with nothing calculated.
 */
export const accrueCommission: JobDefinition = {
  name: 'accrue-commission',
  everySeconds: 86_400,
  // After the day's deliveries have settled, not at whatever hour the
  // server last restarted at.
  at: '23:00',
  description: 'احتساب عمولات الطلبات المسلَّمة',
  async run(): Promise<JobResult> {
    let created = 0;
    const skipped: Record<string, number> = {};

    for (const store of await activeStores()) {
      // F-07 (A-068): every page of the store's waiting orders (`awaitingFor` — delivered, still waiting for an entry, never imported history),
      // to the last — an order no rule pays costs a row of a page, never a transaction, and never hides the orders behind it.
      const tally = newTally();
      for await (const orderId of awaitingCommission(store, tally)) {
        let result;
        try {
          result = await db.$transaction((tx) =>
            accrueForOrder(tx, {
              companyId: store.companyId,
              orderId,
              minorUnit: store.country.minorUnit,
            })
          );
        } catch (e) {
          // The per-order key refused it (A-081): the button, or a second run, wrote this order's entry between our read and our write. That order is
          // accrued — by the other one — and its transaction rolled back whole; the night goes on for every other order and store.
          if (!isUniqueViolation(e)) throw e;
          result = { created: 0, skipped: 'ALREADY_ACCRUED' as const };
        }
        created += result.created;
        if (result.skipped) skipped[result.skipped] = (skipped[result.skipped] ?? 0) + 1;
      }
      // The orders the screen left out, those delivered before the earliest rule, or the whole waiting set of a store with no rule: still said.
      if (tally.noRule > 0) skipped.NO_RULE = (skipped.NO_RULE ?? 0) + tally.noRule;
    }

    // Say WHY nothing accrued. "No commissions" reads like a quiet day; "112
    // orders have no rule covering them" is someone forgetting to write one.
    const reasons = Object.entries(skipped)
      .map(([reason, count]) => `${count} ${SKIP_AR[reason] ?? reason}`)
      .join(' · ');

    return {
      processed: created,
      detail: created
        ? `احتُسبت ${created} عمولة${reasons ? ` · ${reasons}` : ''}`
        : reasons || 'لا طلبات مسلَّمة بانتظار الاحتساب',
    };
  },
};
