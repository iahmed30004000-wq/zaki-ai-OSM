-- Rollback of 20261211140000_stock_counters (S24). Nothing reads these tables or columns yet, so dropping them changes nothing an older release sees.
-- (If S25/S26 have written counter rows by then, take a copy of stock_counters and stock_counter_events first: the events are the only record of how a row got its figure.)
ALTER TABLE "order_add_ons"    DROP COLUMN IF EXISTS "reserved_warehouse_id";
ALTER TABLE "order_items"      DROP COLUMN IF EXISTS "reserved_warehouse_id";
ALTER TABLE "product_variants" DROP COLUMN IF EXISTS "erp_variant_id";
ALTER TABLE "products"         DROP COLUMN IF EXISTS "erp_item_id";
DROP TABLE IF EXISTS "store_warehouse_links";
DROP TRIGGER IF EXISTS stock_counter_events_no_delete ON "stock_counter_events";
DROP TRIGGER IF EXISTS stock_counter_events_no_update ON "stock_counter_events";
DROP TABLE IF EXISTS "stock_counter_events";
DROP FUNCTION IF EXISTS stock_counter_events_append_only();
DROP TABLE IF EXISTS "stock_counters";
