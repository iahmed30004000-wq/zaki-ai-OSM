/**
 * THE STOCK BUCKETS REPORT ON REAL POSTGRESQL (stock «مشحون», PR-2) — runs `scripts/stock/buckets-report.test.ts` with its database tests switched on,
 * against the kit's scratch database.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`); the URL is handed to the test run through the child's environment (`childEnv`: the caller's own DATABASE_URL / DIRECT_URL and the other URL-ish variables never reach it), never printed.
 *      It also says it WANTS the database tests (`BUCKETS_REPORT_REQUIRE_DB=1`): if the suite's own gate ever refused the URL, the database tests would be skipped and vitest would still exit 0 — the suite fails instead.
 *   2. The tests build their own company, store, warehouse, product, colours, batch and seventeen orders (nothing the seed made is read as a fixture) and write only those rows; they delete none — the scratch database is thrown away with its container.
 *   3. They prove: the report's figures are the reader's, added up by hand over every state (booked · with the courier · coming back held · coming back consumed · delivered · the odd partly delivered parcel
 *      counted «راجع» only), every note finds exactly its order by number (STK-14 · STK-15 · no warehouse · delivered with no sale · returning · counted empty · on a sealed trolley with no stamp · colours ≠ batches),
 *      the transaction refuses a write, and no customer name/phone/address/city/note reaches the report.
 *   4. Exit code = the test run's (0 green, 1 a test failed); `--assert` is accepted for the workflow's sake and changes nothing — a failing test is always a failure.
 *
 *   node scripts/verify-on-postgres/stock-buckets-report.mjs [--assert]
 */
import { spawnSync } from 'node:child_process';
import { assertScratchUrl, childEnv, REPO, scratchUrl } from './lib.mjs';

const url = scratchUrl();
assertScratchUrl(url);
const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'scripts/stock'], {
  cwd: REPO,
  env: childEnv({ BUCKETS_REPORT_TEST_DATABASE_URL: url, BUCKETS_REPORT_REQUIRE_DB: '1' }),
  stdio: 'inherit',
  windowsHide: true,
});
process.exit(r.status ?? 1);
