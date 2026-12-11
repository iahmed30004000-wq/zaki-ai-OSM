-- Rollback of 20261211120000_erp_outbox: drops the two new tables. Nothing else refers to them.
DROP TABLE IF EXISTS "erp_outbox";
DROP TABLE IF EXISTS "erp_outbox_seq";
