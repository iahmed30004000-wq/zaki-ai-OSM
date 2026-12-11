-- «الإدارة العامة» (ERP) link, step S24: the stock counter tables (02-architecture §3.2). USED BY NOTHING YET: no order door, no screen and no job
-- reads or writes them; the writer `src/lib/stock-counter.ts › applyCounterOp` is built and tested here and is first called in S25/S26.
-- ADDITIVE: three NEW tables and four NEW nullable columns. Nothing existing is altered, moved, rewritten or deleted; no backfill runs in this
-- migration (the backfill is `scripts/erp/backfill-counters.ts`, dry run by default, run by hand on the test copy first).
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Rollback: rollback.sql beside this file — an older release ignores all of it.

-- A busy table must never freeze the order screens while this waits for its lock: fail after 3 s and be run again.
SET LOCAL lock_timeout = '3s';

-- ── One row per warehouse × item × variant ──────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "stock_counters" (
  "id"           TEXT NOT NULL,
  "company_id"   TEXT NOT NULL,
  "warehouse_id" TEXT NOT NULL,
  "item_key"     TEXT NOT NULL,
  "variant_key"  TEXT NOT NULL DEFAULT '',
  -- may be negative only where the country allows negative stock (the reducer decides; the database does not guess)
  "available"    INTEGER NOT NULL DEFAULT 0,
  "reserved"     INTEGER NOT NULL DEFAULT 0,
  "shipped"      INTEGER NOT NULL DEFAULT 0,
  -- the `seq` of the last event written for this row (what `GET /api/v1/erp/counters` calls last_seq)
  "last_seq"     BIGINT NOT NULL DEFAULT 0,
  "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_counters_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_counters_reserved_not_negative" CHECK ("reserved" >= 0),
  CONSTRAINT "stock_counters_shipped_not_negative" CHECK ("shipped" >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS "stock_counters_row_key" ON "stock_counters" ("company_id", "warehouse_id", "item_key", "variant_key");
-- hot rows (every op updates one): leave room in the page so the update can stay in it
ALTER TABLE "stock_counters" SET (fillfactor = 70, autovacuum_vacuum_scale_factor = 0.02);

-- ── The ledger of the rows above: append-only; the sum of a row's deltas IS the row ─────────────────────────────────
CREATE TABLE IF NOT EXISTS "stock_counter_events" (
  "seq"             BIGSERIAL NOT NULL,
  "company_id"      TEXT NOT NULL,
  "warehouse_id"    TEXT NOT NULL,
  "item_key"        TEXT NOT NULL,
  "variant_key"     TEXT NOT NULL DEFAULT '',
  "op"              TEXT NOT NULL,
  "qty"             INTEGER NOT NULL,
  -- what the row moved by (signed) and what it was after: the sum of the deltas of one row reproduces the row, the last "after" equals it
  "d_available"     INTEGER NOT NULL,
  "d_reserved"      INTEGER NOT NULL,
  "d_shipped"       INTEGER NOT NULL,
  "available_after" INTEGER NOT NULL,
  "reserved_after"  INTEGER NOT NULL,
  "shipped_after"   INTEGER NOT NULL,
  "order_id"        TEXT,
  "order_item_id"   TEXT,
  "source"          TEXT NOT NULL,
  -- DELIVER of a parcel that never got a waybill fell back to `reserved`/`available`: a person looks at it
  "review"          BOOLEAN NOT NULL DEFAULT FALSE,
  "key"             TEXT NOT NULL,
  "created_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_counter_events_pkey" PRIMARY KEY ("seq"),
  CONSTRAINT "stock_counter_events_op_known" CHECK ("op" IN ('RECEIPT','ISSUE','CORRECT','RESERVE','RELEASE','SHIP','UNSHIP','DELIVER','RETURN_SOUND','RETURN_LOST')),
  CONSTRAINT "stock_counter_events_source_known" CHECK ("source" IN ('OMS','ERP','BACKFILL')),
  CONSTRAINT "stock_counter_events_after_not_negative" CHECK ("reserved_after" >= 0 AND "shipped_after" >= 0)
);
-- the idempotency key is unique PER COMPANY (like erp_outbox): one company can neither collide with nor probe another's keys
CREATE UNIQUE INDEX IF NOT EXISTS "stock_counter_events_company_id_key_key" ON "stock_counter_events" ("company_id", "key");
CREATE INDEX IF NOT EXISTS "stock_counter_events_row_idx" ON "stock_counter_events" ("company_id", "warehouse_id", "item_key", "variant_key", "seq");
CREATE INDEX IF NOT EXISTS "stock_counter_events_order_idx" ON "stock_counter_events" ("order_id") WHERE "order_id" IS NOT NULL;

CREATE OR REPLACE FUNCTION stock_counter_events_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'stock_counter_events is append-only: % is not allowed on this table', TG_OP USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS stock_counter_events_no_update ON "stock_counter_events";
CREATE TRIGGER stock_counter_events_no_update BEFORE UPDATE ON "stock_counter_events" FOR EACH ROW EXECUTE FUNCTION stock_counter_events_append_only();
DROP TRIGGER IF EXISTS stock_counter_events_no_delete ON "stock_counter_events";
CREATE TRIGGER stock_counter_events_no_delete BEFORE DELETE ON "stock_counter_events" FOR EACH ROW EXECUTE FUNCTION stock_counter_events_append_only();
DROP TRIGGER IF EXISTS stock_counter_events_no_truncate ON "stock_counter_events";
CREATE TRIGGER stock_counter_events_no_truncate BEFORE TRUNCATE ON "stock_counter_events" FOR EACH STATEMENT EXECUTE FUNCTION stock_counter_events_append_only();

-- ── Which warehouses supply a store, in what order (written only by the ERP's door, S25) ──────────────────────────────
CREATE TABLE IF NOT EXISTS "store_warehouse_links" (
  "company_id"   TEXT NOT NULL,
  "store_id"     TEXT NOT NULL,
  "warehouse_id" TEXT NOT NULL,
  "priority"     INTEGER NOT NULL,
  "is_active"    BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT "store_warehouse_links_pkey" PRIMARY KEY ("store_id", "warehouse_id"),
  CONSTRAINT "store_warehouse_links_priority_positive" CHECK ("priority" >= 1)
);
CREATE INDEX IF NOT EXISTS "store_warehouse_links_warehouse_id_idx" ON "store_warehouse_links" ("warehouse_id");
CREATE INDEX IF NOT EXISTS "store_warehouse_links_company_id_idx" ON "store_warehouse_links" ("company_id");

-- ── Four nullable columns (null = not linked / not reserved on a counter yet; every existing row stays exactly as it is) ──
ALTER TABLE "products"           ADD COLUMN IF NOT EXISTS "erp_item_id" TEXT;
ALTER TABLE "product_variants"   ADD COLUMN IF NOT EXISTS "erp_variant_id" TEXT;
ALTER TABLE "order_items"        ADD COLUMN IF NOT EXISTS "reserved_warehouse_id" TEXT;
ALTER TABLE "order_add_ons"      ADD COLUMN IF NOT EXISTS "reserved_warehouse_id" TEXT;
