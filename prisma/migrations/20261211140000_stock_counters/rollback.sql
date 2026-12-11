-- Rollback of 20261211140000_stock_counters (S24). Nothing reads these tables or columns yet, so dropping them changes nothing an older release sees.
-- (If S25/S26 have written counter rows by then, take a copy of stock_counters and stock_counter_events first: the events are the only record of how a row got its figure.)
SET LOCAL lock_timeout = '3s';

-- Refuses to run once the counters hold anything: the events are the only record of how a row got its figure. Take a copy of stock_counters and
-- stock_counter_events, then `SET erp.allow_rollback = 'yes';` in the same session and run this file again.
DO $$
DECLARE
  t TEXT;
  c TEXT[];
  found BOOLEAN := FALSE;
BEGIN
  IF COALESCE(current_setting('erp.allow_rollback', true), '') = 'yes' THEN RETURN; END IF;
  FOREACH t IN ARRAY ARRAY['stock_counter_events', 'stock_counters', 'store_warehouse_links'] LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', t) INTO found;
      IF found THEN RAISE EXCEPTION 'stock counters hold data (%): copy them, then SET erp.allow_rollback = ''yes'' and run this again', t; END IF;
    END IF;
  END LOOP;
  FOREACH c SLICE 1 IN ARRAY ARRAY[ARRAY['order_items','reserved_warehouse_id'], ARRAY['order_add_ons','reserved_warehouse_id'], ARRAY['products','erp_item_id'], ARRAY['product_variants','erp_variant_id']] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = c[1] AND column_name = c[2]) THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE %I IS NOT NULL)', c[1], c[2]) INTO found;
      IF found THEN RAISE EXCEPTION 'column %.% holds data: copy it, then SET erp.allow_rollback = ''yes'' and run this again', c[1], c[2]; END IF;
    END IF;
  END LOOP;
END $$;
ALTER TABLE "order_add_ons"    DROP COLUMN IF EXISTS "reserved_warehouse_id";
ALTER TABLE "order_items"      DROP COLUMN IF EXISTS "reserved_warehouse_id";
ALTER TABLE "product_variants" DROP COLUMN IF EXISTS "erp_variant_id";
ALTER TABLE "products"         DROP COLUMN IF EXISTS "erp_item_id";
DROP TABLE IF EXISTS "store_warehouse_links";
DROP TRIGGER IF EXISTS stock_counter_events_no_truncate ON "stock_counter_events";
DROP TRIGGER IF EXISTS stock_counter_events_no_delete ON "stock_counter_events";
DROP TRIGGER IF EXISTS stock_counter_events_no_update ON "stock_counter_events";
DROP TABLE IF EXISTS "stock_counter_events";
DROP FUNCTION IF EXISTS stock_counter_events_append_only();
DROP TABLE IF EXISTS "stock_counters";
