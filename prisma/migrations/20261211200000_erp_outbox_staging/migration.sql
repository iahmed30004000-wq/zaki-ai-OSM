-- «الإدارة العامة» (ERP) link, step S26a: a STAGING table for outbox events, so that a writer no longer holds the company's counter row until it commits.
-- ADDITIVE: one NEW table. Nothing existing is altered, moved, rewritten or deleted; `erp_outbox` and `erp_outbox_seq` keep their shape and their meaning.
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Rollback: rollback.sql beside this file.
--
-- WHY (backlog ERP-S24-8, the performance review of S24): with the number taken inside the writer's transaction (S23), every writer of events of one
-- company queued behind the one before it until that one COMMITTED — the whole order transaction, not the event. On the stock path (S26) that is a convoy.
-- Now a writer only INSERTS its event here (no lock, one statement); `src/lib/erp/sequencer.ts` moves the committed rows into `erp_outbox` in one short
-- transaction of its own, taking `seq` from the same company counter row — so `seq` is still per company, still has no holes (a rolled-back writer never
-- reaches the sequencer, so no number is burned) and the ERP still stops at nothing. The sequencer runs where the ERP asks (the events door, the poke).
-- Seq order is the order in which the sequencer found the rows committed, by their staging `id`: two transactions that touch the same counter row are
-- serialised by that row's lock, so their events keep their order; unrelated ones may swap, which the ERP does not mind.

SET LOCAL lock_timeout = '3s';

CREATE TABLE IF NOT EXISTS "erp_outbox_pending" (
  "id"         BIGSERIAL NOT NULL,
  "company_id" TEXT NOT NULL,
  "type"       TEXT NOT NULL,
  -- NULL = «give it the default key `oms:<type>:<seq>`» when it gets its number; a natural key is unique per company even here
  "key"        TEXT,
  "payload"    JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "erp_outbox_pending_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "erp_outbox_pending_company_id_id_idx" ON "erp_outbox_pending" ("company_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "erp_outbox_pending_company_id_key_key" ON "erp_outbox_pending" ("company_id", "key") WHERE "key" IS NOT NULL;

-- A queue table: rows live for milliseconds, then are deleted. The default autovacuum (20% of the rows) would let dead rows pile at the head of the
-- (company_id, id) index, which is exactly where the sequencer reads. Same precedent as `stock_counters`. Idempotent.
ALTER TABLE "erp_outbox_pending" SET (autovacuum_vacuum_scale_factor = 0, autovacuum_vacuum_threshold = 1000, autovacuum_vacuum_cost_delay = 2, autovacuum_analyze_scale_factor = 0.02);
