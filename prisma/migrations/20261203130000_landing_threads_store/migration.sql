-- «كل متجر يشوف رسائل اللاندينج تبعه» (the owner, 3/12/2026): the landing chat inbox now shows each store its own threads.
-- A thread already knows its store when a store key opened it. The threads opened before — by a key of a whole country or
-- of the company — have none, so they are given the store of what they are about: their order's, else their product's.
-- DATA ONLY, and only where it is missing: "storeId" / "countryId" IS NULL. No column, no index, no thread or message is
-- added or removed; a thread that already has a store keeps it. A thread with neither an order nor a product of a store
-- stays without one and is shown only to whoever sees every store (src/lib/inbox/landing-threads.ts `scopeWhere`).
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent: a second run finds nothing to fill.
-- Rollback: rollback.sql beside this file.

-- 1. The order's store.
UPDATE "landing_chat_threads" AS t
SET "storeId" = o."storeId"
FROM "orders" AS o
WHERE t."storeId" IS NULL
  AND t."orderId" = o."id"
  AND o."companyId" = t."companyId"
  AND o."storeId" IS NOT NULL;

-- 2. Else the product's store.
UPDATE "landing_chat_threads" AS t
SET "storeId" = p."store_id"
FROM "products" AS p
WHERE t."storeId" IS NULL
  AND t."productId" = p."id"
  AND p."companyId" = t."companyId"
  AND p."store_id" IS NOT NULL;

-- 3. A thread with a store is of that store's country: so a store key (which reads its country's threads of its store,
--    src/lib/v1/landing-chat-inbox.ts `chatUpdates`) still hands Zaki pages the staff's answers in these older threads.
UPDATE "landing_chat_threads" AS t
SET "countryId" = s."countryId"
FROM "stores" AS s
WHERE t."countryId" IS NULL
  AND t."storeId" = s."id"
  AND s."companyId" = t."companyId";
