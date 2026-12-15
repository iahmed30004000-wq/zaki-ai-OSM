import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** S30b — the receipt-wallet migration is additive, idempotent and its rollback is guarded (applied only to a throw-away database, never a reset). */
const dir = join(process.cwd(), 'prisma/migrations/20261215110000_statement_receipt_erp_wallet');
const up = readFileSync(join(dir, 'migration.sql'), 'utf8').replace(/^--.*$/gm, '');
const down = readFileSync(join(dir, 'rollback.sql'), 'utf8').replace(/^--.*$/gm, '');

describe('statement_receipts.erp_wallet_id migration', () => {
  it('adds one nullable column, relaxes walletId, and drops or rewrites nothing', () => {
    expect(up).toMatch(/ADD COLUMN IF NOT EXISTS "erp_wallet_id" TEXT;/);
    expect(up).toMatch(/ALTER COLUMN "walletId" DROP NOT NULL/);
    expect(up).not.toMatch(/\b(DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM|UPDATE)\b/i);
  });
  it('adds the one-wallet CHECK as NOT VALID then validates it, re-runnable', () => {
    const drop = up.indexOf('DROP CONSTRAINT IF EXISTS "statement_receipts_a_wallet_check"');
    const add = up.indexOf('ADD CONSTRAINT "statement_receipts_a_wallet_check" CHECK ("walletId" IS NOT NULL OR "erp_wallet_id" IS NOT NULL) NOT VALID');
    const validate = up.indexOf('VALIDATE CONSTRAINT "statement_receipts_a_wallet_check"');
    expect(drop).toBeGreaterThan(-1);
    expect(add).toBeGreaterThan(drop);
    expect(validate).toBeGreaterThan(add);
  });
  it('the rollback refuses on a null wallet first, then drops the check, restores NOT NULL, then drops the column', () => {
    const guard = down.indexOf('RAISE EXCEPTION');
    const check = down.indexOf('DROP CONSTRAINT IF EXISTS "statement_receipts_a_wallet_check"');
    const notNull = down.indexOf('SET NOT NULL');
    const col = down.indexOf('DROP COLUMN IF EXISTS "erp_wallet_id"');
    expect(guard).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(guard);
    expect(notNull).toBeGreaterThan(check);
    expect(col).toBeGreaterThan(notNull);
  });
});
