import type { PrismaClient } from '@prisma/client';
import { COUNTER_MODE_PREFIX, parseMode } from './counter-mode';
import { diffAgainstCounters, planBackfill, readBackfillFacts, type Difference } from './backfill';

/**
 * THE WATCH OVER THE COUNTERS (step S26c) — what the two jobs `erp-sequence` and `compare-counters` ask. Pure reads, plus the words of the two alerts; the jobs own the clock.
 *
 *   · the countries whose switch `erp.counter.mode:<countryId>` is SHADOW or ON (OFF, unreadable and absent are not watched — a country that never started has nothing to compare);
 *   · `compareShadowCountry`: the plan recomputed from today's shelves (the backfill's own arithmetic, `planBackfill`) against the counters, for ONE country, in a READ ONLY
 *     repeatable-read transaction — it cannot write even by mistake, and it sees one moment;
 *   · `stuckStaged`: the companies whose staged outbox rows (`erp_outbox_pending`) have waited longer than a limit — the sequencer is not running, or something it cannot number.
 *
 * Nothing here names a country, a store or a person; the figures and the limits arrive as arguments and the owner's alert is only a count and a pointer.
 */

type Client = Pick<PrismaClient, '$queryRaw' | '$transaction'>;

export interface WatchedCountry {
  countryId: string;
  companyId: string;
  mode: 'SHADOW' | 'ON';
}

/** Every country whose counter switch is SHADOW or ON, with its company. One read; a row that cannot be parsed is OFF. */
export async function watchedCountries(client: Pick<PrismaClient, '$queryRaw'>): Promise<WatchedCountry[]> {
  const rows = await client.$queryRaw<{ country_id: string; company_id: string; value: string | null }[]>`
    SELECT c."id" AS country_id, c."companyId" AS company_id, ss."value" AS value
    FROM "countries" c
    JOIN "system_settings" ss ON ss."key" = ${COUNTER_MODE_PREFIX} || c."id"`;
  const out: WatchedCountry[] = [];
  for (const r of rows) {
    const mode = parseMode(r.value);
    if (mode === 'SHADOW' || mode === 'ON') out.push({ countryId: r.country_id, companyId: r.company_id, mode });
  }
  return out.sort((a, b) => (a.countryId < b.countryId ? -1 : 1));
}

export const READ_ONLY_REPEATABLE = 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY';

export interface CountryComparison {
  countryId: string;
  companyId: string;
  /** Rows that differ, are missing or are unexpected — only rows of THIS country's warehouses. */
  differences: Difference[];
  /** Problems the plan itself found in today's shelves (an unlinked product…): the comparison is not clean while any is open. */
  problems: number;
}

/** The rows of the counters compared with today's shelves, for one country. Read only. Never throws on a difference — it returns them. */
export async function compareShadowCountry(client: Pick<PrismaClient, '$transaction'>, scope: { companyId: string; countryId: string }): Promise<CountryComparison> {
  return client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(READ_ONLY_REPEATABLE);
      const plan = planBackfill(await readBackfillFacts(tx, scope));
      const all = await diffAgainstCounters(tx, scope.companyId, plan);
      // the counters are read for the whole company: keep the rows of this country's warehouses only (another country may be OFF and hold none, or have its own watch)
      const mine = new Set((await tx.warehouse.findMany({ where: { companyId: scope.companyId, countryId: scope.countryId }, select: { id: true } })).map((w) => w.id));
      return { countryId: scope.countryId, companyId: scope.companyId, differences: all.filter((d) => mine.has(d.warehouseId)), problems: plan.problems.length };
    },
    { timeout: 10 * 60_000, maxWait: 30_000 },
  );
}

/** Companies whose OLDEST staged outbox row has waited at least `olderThanMs`, with how many rows wait. */
export async function stuckStaged(client: Pick<PrismaClient, '$queryRaw'>, olderThanMs: number, now: Date): Promise<{ companyId: string; waiting: number; oldestMs: number }[]> {
  const before = new Date(now.getTime() - olderThanMs);
  const rows = await client.$queryRaw<{ company_id: string; waiting: bigint; oldest: Date }[]>`
    SELECT "company_id", COUNT(*) AS waiting, MIN("created_at") AS oldest
    FROM "erp_outbox_pending"
    GROUP BY "company_id"
    HAVING MIN("created_at") <= ${before}`;
  return rows.map((r) => ({ companyId: r.company_id, waiting: Number(r.waiting), oldestMs: now.getTime() - new Date(r.oldest).getTime() }));
}

/** The words of the two alerts (Arabic, plain). Counts only: no row, no name, no figure of a person. */
export const WATCH_WORDS = {
  differencesTitle: 'عدّادات المخزون مختلفة عن الرفوف',
  differencesMessage: (n: number) => `في ${n} صف من عدّادات المخزون ما بيطابق الرفوف. افتح مطابقة المخزون بنظام الإدارة العامة.`,
  stuckTitle: 'أحداث المخزون عالقة قبل ما توصل للإدارة العامة',
  stuckMessage: (n: number, minutes: number) => `${n} حدث مخزون عالق من ${minutes} دقيقة. بلّغ المسؤول التقني.`,
} as const;
