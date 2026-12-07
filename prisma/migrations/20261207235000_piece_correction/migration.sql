-- «تصحيح الألوان والمرتجع بالقطعة» (the owner, 7/12) — ADDITIVE ONLY, for the YUVA hoodie but written for any product.
--   · products.piece_correction          BOOLEAN NOT NULL DEFAULT false   — the per-product switch; false on EVERY existing row.
--   · products.successor_product_id      TEXT NULL                        — where a returned order's pieces land (null = the same product).
--   · stores.real_colours_before         TIMESTAMP(3) NULL                — «الألوان الحقيقية» cut-off; null = the button is hidden.
--   · order_piece_corrections            — the audit of every recorded colour that changed (who/when/order/from→to per piece).
--   · piece_change_requests              — a girl's request to change one piece's colour after the yes (NOT an order_change_requests row).
-- Every existing row reads «off / empty», so every door and report returns exactly what it returned before. No row is rewritten,
-- moved or deleted. Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent.
--
-- GRANTS: the three new keys (products.piece_correction · orders.real_colours · orders.piece_decide) go to the COMPANY_ADMIN role
-- ONLY — the system template and any company copy named COMPANY_ADMIN — in the role itself and in its «إرجاع للافتراضي» baseline.
-- No other role, no person. Every row written has an id starting with 'pc7-', which is how rollback.sql finds them.
-- INSERT … ON CONFLICT DO NOTHING; no BEGIN / COMMIT on purpose (a rehearsal inside a transaction must really roll back).

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "piece_correction" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "successor_product_id" TEXT;
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "real_colours_before" TIMESTAMP(3);

DO $$ BEGIN
  ALTER TABLE "products" ADD CONSTRAINT "products_successor_product_id_fkey"
    FOREIGN KEY ("successor_product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "order_piece_corrections" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "pieceNo" INTEGER NOT NULL,
    "fromVariantId" TEXT,
    "fromLabel" TEXT,
    "toVariantId" TEXT,
    "toLabel" TEXT,
    "source" TEXT NOT NULL,
    "requestId" TEXT,
    "createdById" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_piece_corrections_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "order_piece_corrections_companyId_orderId_createdAt_idx"
  ON "order_piece_corrections"("companyId", "orderId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "order_piece_corrections" ADD CONSTRAINT "order_piece_corrections_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "piece_change_requests" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "pieceNo" INTEGER NOT NULL,
    "fromVariantId" TEXT,
    "toVariantId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "piece_change_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "piece_change_requests_companyId_status_createdAt_idx"
  ON "piece_change_requests"("companyId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "piece_change_requests_orderId_idx" ON "piece_change_requests"("orderId");
-- At most ONE pending request per piece (a second one is a 409 in the door; this is the net under it).
CREATE UNIQUE INDEX IF NOT EXISTS "piece_change_requests_one_pending_per_piece"
  ON "piece_change_requests"("orderItemId", "pieceNo") WHERE "status" = 'PENDING';
DO $$ BEGIN
  ALTER TABLE "piece_change_requests" ADD CONSTRAINT "piece_change_requests_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The grants: COMPANY_ADMIN only.
INSERT INTO "role_permissions" ("id", "roleId", "permission", "scope", "scopeIds")
SELECT 'pc7-' || gen_random_uuid()::text, r."id", k.key, 'ALL_COMPANY', NULL
FROM "roles" r
CROSS JOIN (VALUES ('products.piece_correction'), ('orders.real_colours'), ('orders.piece_decide')) AS k(key)
WHERE r."name" = 'COMPANY_ADMIN'
ON CONFLICT ("roleId", "permission") DO NOTHING;

INSERT INTO "role_permission_defaults" ("id", "roleId", "permission", "scope", "scopeIds")
SELECT 'pc7-' || gen_random_uuid()::text, r."id", k.key, 'ALL_COMPANY', NULL
FROM "roles" r
CROSS JOIN (VALUES ('products.piece_correction'), ('orders.real_colours'), ('orders.piece_decide')) AS k(key)
WHERE r."name" = 'COMPANY_ADMIN'
ON CONFLICT ("roleId", "permission") DO NOTHING;
