-- «عرض مخفي»: a rescue bundle («2 + 1 مجاناً») the replies bot may offer only by naming it (the owner, 2026-12-04).
-- ADDITIVE: one new NOT NULL column with a default of false on "offers". Every existing offer reads false, so every door
-- returns exactly what it returned before. No row is rewritten beyond the default, and no index is added (the column is
-- read inside the existing per-product lookups).
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Applied by `prisma migrate deploy` at start.
-- Rollback: rollback.sql beside this file — an older release ignores the column.

ALTER TABLE "offers" ADD COLUMN IF NOT EXISTS "hidden" BOOLEAN NOT NULL DEFAULT false;
