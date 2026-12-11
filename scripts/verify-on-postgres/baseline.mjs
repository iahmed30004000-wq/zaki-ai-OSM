/**
 * THE ERP BASELINE ON REAL POSTGRESQL (step S21) — runs `scripts/erp/baseline.test.ts` with its database tests switched on, against the kit's scratch database.
 *
 * DEFINITION OF DONE:
 *   1. Runs only against the scratch database (`scratchUrl` + `assertScratchUrl`); the URL is handed to the test run through the child's environment, never printed.
 *   2. The tests build their own company, store, batch, order and wallet (nothing the seed made is read as a fixture) and write only those rows; the scratch database is thrown away anyway.
 *   3. They prove: the stock totals equal the inventory screen's sums, units with the courier are counted, the baseline's transaction refuses a write, a sale written between two snapshots is explained,
 *      a batch edited by hand is «غير مفسَّر», and no customer name/phone/address/city reaches a file.
 *   4. Exit code = the test run's (0 green, 1 a test failed); `--assert` is accepted for the workflow's sake and changes nothing — a failing test is always a failure.
 *
 *   node scripts/verify-on-postgres/baseline.mjs [--assert]
 */
import { spawnSync } from 'node:child_process';
import { assertScratchUrl, REPO, scratchUrl } from './lib.mjs';

const url = scratchUrl();
assertScratchUrl(url);
const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'scripts/erp'], {
  cwd: REPO,
  env: { ...process.env, BASELINE_TEST_DATABASE_URL: url },
  stdio: 'inherit',
  windowsHide: true,
});
process.exit(r.status ?? 1);
