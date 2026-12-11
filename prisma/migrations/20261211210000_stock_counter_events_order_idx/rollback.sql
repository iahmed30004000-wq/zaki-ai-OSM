-- Rollback of 20261211210000_stock_counter_events_order_idx (S26c-2): drops only the index. The ledger's rows are untouched; the shadow's shelf reads get slower, not wrong.
SET LOCAL lock_timeout = '3s';
DROP INDEX IF EXISTS "stock_counter_events_order_idx";
