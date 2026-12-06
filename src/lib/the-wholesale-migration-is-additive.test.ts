import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * P7b — THE ONLY MIGRATION OF THE DUPLICATES WORK, read as text. It must stay what the owner approved: two NULLABLE columns on "customers", added with IF NOT EXISTS, no default, no index, no
 * UPDATE / DELETE / DROP / TRUNCATE / ALTER TYPE, and a rollback beside it. The schema must say the same two columns, and every existing row must read «not exempt» (NULL).
 */
const DIR = 'prisma/migrations/20261206120000_customer_duplicates_exempt';
const sql = readFileSync(`${DIR}/migration.sql`, 'utf8');
const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

describe('the migration', () => {
  it('adds exactly two nullable columns to customers, and nothing else', () => {
    const statements = code.split(';').map((s) => s.trim()).filter(Boolean);
    expect(statements).toEqual([
      'ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "duplicatesExemptAt" TIMESTAMP(3)',
      'ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "duplicatesExemptById" TEXT',
    ]);
  });

  it('writes no data, drops nothing, indexes nothing, defaults nothing', () => {
    expect(code).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE\s+(UNIQUE\s+)?INDEX|NOT NULL|DEFAULT)\b/i);
  });

  it('has a rollback beside it that removes the same two columns', () => {
    const rollback = readFileSync(`${DIR}/rollback.sql`, 'utf8');
    expect(rollback).toContain('DROP COLUMN IF EXISTS "duplicatesExemptAt"');
    expect(rollback).toContain('DROP COLUMN IF EXISTS "duplicatesExemptById"');
    expect(rollback).toContain("DELETE FROM \"_prisma_migrations\" WHERE \"migration_name\" = '20261206120000_customer_duplicates_exempt'");
  });

  it('the schema says the same: two optional fields, no default', () => {
    const schema = readFileSync('prisma/schema.prisma', 'utf8');
    expect(schema).toMatch(/duplicatesExemptAt\s+DateTime\?\s*\n/);
    expect(schema).toMatch(/duplicatesExemptById\s+String\?\s*\n/);
  });
});
