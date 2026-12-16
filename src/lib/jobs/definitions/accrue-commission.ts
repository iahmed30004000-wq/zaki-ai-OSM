import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { ORDER_AWAITING_COMMISSION, accrueForOrder } from '../../commission';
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
      const orders = await db.order.findMany({
        where: {
          companyId: store.companyId,
          storeId: store.id,
          shippingStatus: 'DELIVERED',
          // Still waiting for an entry (A-081 / RV2229): no standing entry at all, or one person's entry cancelled by «تراجع عن التسليم» and not
          // replaced yet — delivered again, it waits like any other. «No entry at all» skipped it for ever, and its profit line carried no commission.
          ...ORDER_AWAITING_COMMISSION,
          // Imported history (scripts/migration) was paid in the old system
          // and names nobody here, so it never accrues — and 10,391 such rows
          // would fill this 500-row batch every night, ahead of the real
          // deliveries still waiting for theirs.
          source: { not: 'Legacy import' },
        },
        select: { id: true },
        take: 500,
      });

      for (const order of orders) {
        let result;
        try {
          result = await db.$transaction((tx) =>
            accrueForOrder(tx, {
              companyId: store.companyId,
              orderId: order.id,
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
