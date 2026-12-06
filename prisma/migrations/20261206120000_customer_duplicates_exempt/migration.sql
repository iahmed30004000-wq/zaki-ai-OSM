-- «زبون جملة»: the duplicates rule decides nothing about a customer the owner marked (the owner, P7b of the rules editor, 2026-12-06).
-- ADDITIVE: two new NULLABLE columns on "customers", no default, no NOT NULL, no index. Every existing row reads NULL = not exempt, so every door
-- and every report returns exactly what it returned before. No row is rewritten, no data is read, moved or deleted.
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Applied by `prisma migrate deploy` at start.
-- Rollback: rollback.sql beside this file — an older release ignores the columns.

ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "duplicatesExemptAt" TIMESTAMP(3);
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "duplicatesExemptById" TEXT;
