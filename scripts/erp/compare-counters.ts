/**
 * COMPARE THE COUNTERS WITH TODAY'S SHELVES (step S24) — the acceptance gate of the backfill.
 *
 *   node --import tsx scripts/erp/compare-counters.ts --company <id> [--country <id>]
 *
 * Recomputes what the counters SHOULD hold from today's shelves (the same plan the backfill uses) and prints every row that is missing, different or unexpected.
 * Exit code 0 = zero differences and no open problem; 1 = something to explain; 2 = it could not run. READ-ONLY by the database itself
 * (`SET TRANSACTION … READ ONLY`): it cannot write even by mistake.
 *
 * Right after the backfill the answer is «zero». Later, while the order system still decides (SHADOW), a difference is expected only where an order moved since the
 * backfill and its shadow writer (S26) has not caught it; every other difference is the finding this script exists for.
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { diffAgainstCounters, planBackfill, readBackfillFacts } from '../../src/lib/erp/backfill';
import { describeDifference, describePlan } from '../../src/lib/erp/backfill-report';
import { hostOf } from './backfill-counters';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

export const READ_ONLY_START = 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const companyId = arg('company');
  if (!companyId) throw new Error('--company <id> is required');
  console.log(`قاعدة البيانات: ${hostOf(process.env.DATABASE_URL)} — الشركة ${companyId}`);
  const client = new PrismaClient();
  try {
    const { plan, diffs } = await client.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(READ_ONLY_START);
        const plan = planBackfill(await readBackfillFacts(tx, { companyId, countryId: arg('country') }));
        return { plan, diffs: await diffAgainstCounters(tx, companyId, plan) };
      },
      { timeout: 10 * 60_000, maxWait: 30_000 }
    );
    for (const line of describePlan(plan)) console.log(line);
    for (const d of diffs) console.log(describeDifference(d));
    console.log(diffs.length === 0 ? 'صفر فروقات.' : `${diffs.length} فرق.`);
    process.exitCode = diffs.length === 0 && plan.problems.length === 0 ? 0 : 1;
  } finally {
    await client.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(2);
  });
}
