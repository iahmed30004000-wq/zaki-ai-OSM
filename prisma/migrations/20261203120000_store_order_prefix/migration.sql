-- «كل متجر بيعدّ طلباته»: an order prefix per STORE. Until now the prefix was the country's, and both countries said
-- «ORD», so every store of the company shared one counter (ORD-2026-10034).
-- ADDITIVE: one new nullable column on "stores", filled for the stores that exist, and a unique index. No order row is
-- touched: every order keeps the number it was given (old orders stay «ORD-…» on their own store).
-- Each existing store gets its country's code and its place among that country's stores, oldest first: SY1, SY2, JO1…
-- A new number with a new prefix starts at 0001 (src/lib/order-ref.ts continues from the highest of that prefix).
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Applied by `prisma migrate deploy` at start.
-- Rollback: rollback.sql beside this file — an older release ignores the column and counts on «ORD» as before.

ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "orderPrefix" TEXT;

UPDATE "stores" AS s
SET "orderPrefix" = n.prefix
FROM (
  SELECT st."id",
         UPPER(REGEXP_REPLACE(c."code", '[^A-Za-z0-9]', '', 'g'))
           || ROW_NUMBER() OVER (PARTITION BY st."companyId", st."countryId" ORDER BY st."createdAt", st."id") AS prefix
  FROM "stores" st
  JOIN "countries" c ON c."id" = st."countryId"
) AS n
WHERE s."id" = n."id" AND s."orderPrefix" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "stores_companyId_orderPrefix_key" ON "stores"("companyId", "orderPrefix");
