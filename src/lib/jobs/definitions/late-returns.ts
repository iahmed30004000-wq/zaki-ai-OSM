import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { effectiveMode, LATE_RETURNS_KEY, parseRules, splitKey } from '../../late-returns/config';
import { courierScope } from '../../couriers/scope';
import { stepOne, wakeBudget, type StepOutcome } from '../../late-returns/run';

/**
 * «المرتجعات المتأخرة عند شركة الشحن» (board task 2) — every ten minutes, for each courier in each store whose setting is not OFF:
 * ask the courier about the late parcels in batches, and from the setting's hour show (TRIAL) or send (ON) the sheet
 * (`src/lib/late-returns/`). The hour is the setting's, in the store's country, so no clock time on the job itself.
 *
 * OFF everywhere until somebody switches a courier on. One courier's failure never stops the others.
 */
export const lateReturnsJob: JobDefinition = {
  name: 'late-returns',
  everySeconds: 600,
  description: 'كشف المرتجعات المتأخرة لشركات الشحن على الواتساب (لكل شركة بكل متجر، مطفي لحد ما ينشغّل)',
  async run({ now }): Promise<JobResult> {
    // Only the companies that ever saved the key: nearly every wake of nearly every company finds nothing.
    const companies = await db.company.findMany({
      where: { settings: { contains: `"${LATE_RETURNS_KEY}"`, mode: 'insensitive' } },
      select: { id: true, settings: true },
    });
    const tally: Partial<Record<StepOutcome | 'FAILED', number>> = {};
    // ONE allowance for every courier of this wake: the jobs run one after another, so the sweep waits for whatever this spends.
    const budget = wakeBudget();
    for (const c of companies) {
      let rules;
      try {
        rules = parseRules(JSON.parse(c.settings ?? '{}')[LATE_RETURNS_KEY]);
      } catch {
        continue; // a broken document is OFF
      }
      for (const [key, rule] of Object.entries(rules)) {
        if (effectiveMode(rule) === 'OFF') continue;
        const ids = splitKey(key);
        if (!ids) continue;
        try {
          const [courier, store] = await Promise.all([
            db.deliveryProvider.findFirst({
              // The courier as THIS store uses it: one moved to another store since the save asks and sends nothing here.
              where: { id: ids.providerId, isActive: true, ...courierScope(c.id, ids.storeId) },
              select: { id: true, name: true, code: true, apiEnabled: true, adapterCode: true, apiConfig: true, apiCredentials: true },
            }),
            db.store.findFirst({ where: { id: ids.storeId, companyId: c.id }, select: { id: true, country: { select: { timezone: true } } } }),
          ]);
          if (!courier || !store) continue;
          const outcome = await stepOne({
            companyId: c.id,
            key,
            storeId: store.id,
            rule,
            courier,
            timezone: store.country?.timezone || 'Asia/Damascus',
            now,
            budget,
          });
          tally[outcome] = (tally[outcome] ?? 0) + 1;
        } catch (e) {
          // The courier and the error's name: never a number, a token or a body.
          console.error('late-returns: a courier failed:', ids.providerId, (e as { code?: unknown })?.code ?? (e as Error)?.name ?? 'error');
          tally.FAILED = (tally.FAILED ?? 0) + 1;
        }
      }
    }
    const words: Partial<Record<StepOutcome | 'FAILED', string>> = {
      ASKED: 'انسألت الشركة',
      OUTAGE: 'الشركة ما ردّت',
      SHOWN: 'كشف تجربة جاهز',
      SENT: 'انبعت',
      EMPTY: 'كشف فاضي',
      NOT_SENT: 'ما انبعت',
      FAILED: 'تعذّر',
    };
    const said = Object.entries(words)
      .filter(([k]) => tally[k as StepOutcome])
      .map(([k, w]) => `${tally[k as StepOutcome]} ${w}`);
    return { processed: (tally.SENT ?? 0) + (tally.SHOWN ?? 0), detail: said.join(' · ') || 'لا شي مستحق' };
  },
};
