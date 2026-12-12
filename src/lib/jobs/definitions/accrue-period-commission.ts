import { SPANS, accrueForCycles, accrueForPeriod, lastClosedSpan } from '../../commission-period';
import { accrueForTeams } from '../../commission-team';
import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { SKIP_AR, activeStores } from './shared';

/**
 * Commission that only a closed span can answer.
 *
 * "150 confirmed in a day" is not a fact about any one order, so it cannot
 * be accrued at delivery like the rest. This runs after each span has
 * closed and writes one entry per person per rule, carrying the span it
 * covers and what was counted in it.
 *
 * It always works on the span that has ENDED, never the running one: a
 * figure that the next order changes is not a record of anything. Running
 * twice is safe — the database holds one entry per person, rule and span.
 */
export const accruePeriodCommission: JobDefinition = {
  name: 'accrue-period-commission',
  everySeconds: 3_600,
  description: 'احتساب عمولات الشرائح للفترات المنتهية',
  async run(): Promise<JobResult> {
    let created = 0;
    let amount = 0;
    const skipped: Record<string, number> = {};
    const now = new Date();

    /*
     * NOT A BENCH STORE (B2, 18/11 — `test-store.ts`). A period rule can count CONFIRMATIONS («150 مؤكَّد باليوم»), and a
     * bench order is confirmed and then goes nowhere: paying for it is paying for a test. Every other accrual waits for
     * DELIVERED (`accrueForOrder`), which a bench order never reaches, so this is the one place commission could be
     * earned on one. The figure of a real store is untouched: the rule, the count and the sum are the same functions.
     */
    for (const store of (await activeStores()).filter((s) => !s.isTest)) {
      for (const span of SPANS) {
        const { start, end } = lastClosedSpan(span, now);
        const result = await db.$transaction((tx) =>
          accrueForPeriod(tx, {
            companyId: store.companyId,
            storeId: store.id,
            span,
            start,
            end,
            minorUnit: store.country.minorUnit,
            currencyCode: store.country.currencyCode,
          }),
          // The daily prize ranks a whole role one person at a time: more than Prisma's default 5 seconds on a big team (the team job below says the same).
          { timeout: 60_000, maxWait: 10_000 }
        );
        created += result.created;
        amount += result.amount;
        for (const [why, n] of Object.entries(result.skipped)) skipped[why] = (skipped[why] ?? 0) + n;
      }
      // «كل N يوم» (ج٢): each rule has its own span, found in the store's calendar and paid once it has matured.
      const cycles = await db.$transaction((tx) =>
        accrueForCycles(tx, {
          companyId: store.companyId,
          storeId: store.id,
          timeZone: store.country.timezone,
          now,
          minorUnit: store.country.minorUnit,
          currencyCode: store.country.currencyCode,
        })
      );
      created += cycles.created;
      amount += cycles.amount;
      for (const [why, n] of Object.entries(cycles.skipped)) skipped[why] = (skipped[why] ?? 0) + n;

      // نسبة المشرف (ج٤): AFTER the members' own entries of this run, so a share is written in the run that wrote what it is a percent of.
      const teams = await db.$transaction(
        (tx) =>
          accrueForTeams(tx, {
            companyId: store.companyId,
            storeId: store.id,
            timeZone: store.country.timezone,
            now,
            minorUnit: store.country.minorUnit,
            currencyCode: store.country.currencyCode,
          }),
        // A first backlog is many shares: Prisma's own 5 seconds would roll it back every hour without ever making progress.
        { timeout: 60_000, maxWait: 10_000 }
      );
      created += teams.created;
      amount += teams.amount;
      if (teams.reversed) skipped.TEAM_SHARE_REVERSED = (skipped.TEAM_SHARE_REVERSED ?? 0) + teams.reversed;
    }

    const reasons = Object.entries(skipped)
      .map(([reason, count]) => `${count} ${SKIP_AR[reason] ?? reason}`)
      .join(' · ');

    return {
      processed: created,
      detail: created
        ? `احتُسبت ${created} عمولة فترة بمجموع ${amount.toFixed(2)}${reasons ? ` · ${reasons}` : ''}`
        : reasons || 'لا قواعد فترات مستحقة',
    };
  },
};
