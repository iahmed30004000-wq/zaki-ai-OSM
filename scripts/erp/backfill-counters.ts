/**
 * THE BACKFILL OF THE STOCK COUNTERS (step S24) — today's shelves written as counter rows, once.
 *
 *   node --import tsx scripts/erp/backfill-counters.ts --company <id> [--country <id>]                 DRY RUN (the default): prints what it would write
 *   node --import tsx scripts/erp/backfill-counters.ts --company <id> [--country <id>] --apply --yes --yes-db <database name> [--run <label>]
 *
 * It writes ONLY the counter rows that do not exist yet (`stock_counters`, `stock_counter_events`), through the one writer; it never touches an order, a batch,
 * a product or a setting, and it tells the ERP nothing (no outbox row). A row that already exists is never changed — a second run writes nothing — and
 * `compare-counters` shows any row that differs from what today's shelves say.
 *
 * Preconditions are checked and PRINTED; any problem stops `--apply` (the dry run exits 1 and lists them): every store of the scope placed in warehouses, every product that
 * has units or open orders linked to an ERP item (done in S25), units that name no warehouse have the store's old-stock home to go to.
 *
 * One transaction (REPEATABLE READ): the facts are one instant and the writes are all or nothing. Run it on the TEST COPY first (S22's runbook), when nobody is selling.
 * The database it will touch is printed first (the host only, never the password) — read it, and type its name as `--yes-db` to write.
 */
import { pathToFileURL } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import { applyBackfill, planBackfill, readBackfillFacts } from '../../src/lib/erp/backfill';
import { describePlan } from '../../src/lib/erp/backfill-report';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

export function hostOf(url: string | undefined): string {
  try {
    const u = new URL(url ?? '');
    return `${u.hostname}${u.port ? `:${u.port}` : ''}/${decodeURIComponent(u.pathname.slice(1))}`;
  } catch {
    return '(unreadable DATABASE_URL)';
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const companyId = arg('company');
  if (!companyId || companyId.startsWith('--')) throw new Error('--company <id> is required');
  const country = arg('country');
  if (country?.startsWith('--')) throw new Error('--country needs an id');
  const apply = flag('apply');
  if (apply && !flag('yes')) throw new Error('--apply needs --yes (read the database printed below first)');
  // Writing needs the database's own name, typed: a flag alone is too easy to repeat from a shell history.
  const dbName = hostOf(process.env.DATABASE_URL).split('/').pop();
  if (apply && arg('yes-db') !== dbName) throw new Error(`--apply needs --yes-db ${dbName ? '<the database name printed below>' : ''}: type the name of the database you mean to write to`);
  const run = arg('run') ?? new Date().toISOString().replace(/[:.]/g, '-');
  console.log(`قاعدة البيانات: ${hostOf(process.env.DATABASE_URL)}`);
  console.log(`${apply ? 'كتابة' : 'تجربة بدون كتابة'} — الشركة ${companyId}${country ? ` · البلد ${country}` : ''}`);
  const client = new PrismaClient();
  try {
    const result = await client.$transaction(
      async (tx) => {
        // A dry run is read-only by the database itself (the first statement of the transaction); every figure below is one instant (REPEATABLE READ).
        if (!apply) await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        const facts = await readBackfillFacts(tx, { companyId, countryId: country });
        const plan = planBackfill(facts);
        for (const line of describePlan(plan)) console.log(line);
        if (plan.problems.length > 0) return { plan, report: null };
        if (!apply) return { plan, report: null };
        const report = await applyBackfill(tx, companyId, run, plan);
        return { plan, report };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 10 * 60_000, maxWait: 30_000 }
    );
    if (result.plan.problems.length > 0) {
      console.log(apply ? 'ما انكتب شي: في مشاكل فوق.' : 'تجربة: في مشاكل لازم تنحل قبل الكتابة.');
      process.exitCode = 1;
    } else if (result.report) {
      console.log(`انكتب ${result.report.written} صف · موجود من قبل ${result.report.alreadyThere} (مختلف عن الحساب: ${result.report.differing}) — شغّل compare-counters للتأكد.`);
    } else {
      console.log('تجربة بدون كتابة: كل شي تمام. أضف --apply --yes للكتابة.');
    }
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
