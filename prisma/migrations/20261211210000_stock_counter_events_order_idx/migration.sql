-- «الإدارة العامة» (ERP), step S26c-2: an index on `stock_counter_events (order_id)`, so that «what did the counters do for THIS order» (the shelf's SHIP/UNSHIP in SHADOW, the returns
-- desk to come) is an index read and not a scan of the whole append-only ledger.
-- ADDITIVE: one NEW index on a table that holds rows only for countries in SHADOW (none yet). Nothing is altered, moved, rewritten or deleted.
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Rollback: rollback.sql beside this file.
SET LOCAL lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS "stock_counter_events_order_idx" ON "stock_counter_events" ("order_id", "order_item_id");
