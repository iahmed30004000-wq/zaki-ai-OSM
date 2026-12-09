-- «المنطقة» on the order: where inside the governorate the parcel goes (the owner, card v2 Part 5, 2026-12-09).
-- ADDITIVE: two new NULLABLE columns on "orders", no default, no NOT NULL, no index. Every existing row reads NULL = no area chosen,
-- so every door, report and export returns exactly what it returned before. No row is rewritten, no data is read, moved or deleted. No backfill.
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Applied by `prisma migrate deploy` at start.
-- Rollback: rollback.sql beside this file — an older release ignores the columns.

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryArea" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryAreaRef" TEXT;
