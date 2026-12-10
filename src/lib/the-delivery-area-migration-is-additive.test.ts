import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * CARD V2, PART 5 — THE ONLY MIGRATION OF THE WORK, read as text. It must stay what the coordinator approves: two NULLABLE columns on "orders", added with IF NOT EXISTS, no default,
 * no index, no UPDATE / DELETE / DROP / TRUNCATE / ALTER TYPE (so no backfill: an old order keeps a null area), and a rollback beside it.
 */
const DIR = 'prisma/migrations/20261209120000_order_delivery_area';
const sql = readFileSync(`${DIR}/migration.sql`, 'utf8');
const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

describe('the migration', () => {
  it('adds exactly two nullable columns to orders, and nothing else', () => {
    const statements = code.split(';').map((s) => s.trim()).filter(Boolean);
    expect(statements).toEqual([
      'ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryArea" TEXT',
      'ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryAreaRef" TEXT',
    ]);
  });

  it('writes no data (no backfill), drops nothing, indexes nothing, defaults nothing', () => {
    expect(code).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE\s+(UNIQUE\s+)?INDEX|NOT NULL|DEFAULT)\b/i);
  });

  it('has a rollback beside it that removes the same two columns', () => {
    const rollback = readFileSync(`${DIR}/rollback.sql`, 'utf8');
    expect(rollback).toContain('DROP COLUMN IF EXISTS "deliveryAreaRef"');
    expect(rollback).toContain('DROP COLUMN IF EXISTS "deliveryArea"');
    expect(rollback).toContain("DELETE FROM \"_prisma_migrations\" WHERE \"migration_name\" = '20261209120000_order_delivery_area'");
  });

  it('the schema says the same: two optional fields on Order, no default', () => {
    const schema = readFileSync('prisma/schema.prisma', 'utf8');
    expect(schema).toMatch(/deliveryArea\s+String\?\s*\n/);
    expect(schema).toMatch(/deliveryAreaRef\s+String\?\s*\n/);
  });
});
