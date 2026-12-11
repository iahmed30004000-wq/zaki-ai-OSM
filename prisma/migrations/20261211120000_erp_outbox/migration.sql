-- «الإدارة العامة» (ERP) link, step S23: the transactional outbox the ERP reads (`GET /api/v1/erp/events`).
-- ADDITIVE: two NEW tables, nothing existing is altered, read, moved or deleted. No backfill. Nothing writes to them until the owner
-- turns the company's `erp.link:<companyId>` setting on (src/lib/erp/switch.ts, off by default).
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent. Rollback: rollback.sql beside this file — an older release ignores the tables.
--
-- WHY SEQ IS NOT A BIGSERIAL (the one change from the plan's data line): a sequence value burned by a rolled-back transaction is a
-- hole that never fills, and the ERP stops at a hole on purpose (it never skips on its own). So each company has ONE counter row,
-- `erp_outbox_seq`; an event takes `last_seq + 1` under that row's lock, in the caller's transaction. A rollback gives the number
-- back, and the lock makes commit order = seq order: the ERP can never see seq 6 before seq 5 exists.

CREATE TABLE IF NOT EXISTS "erp_outbox_seq" (
  "company_id" TEXT NOT NULL,
  "last_seq"   BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT "erp_outbox_seq_pkey" PRIMARY KEY ("company_id")
);

CREATE TABLE IF NOT EXISTS "erp_outbox" (
  "company_id" TEXT NOT NULL,
  "seq"        BIGINT NOT NULL,
  "type"       TEXT NOT NULL,
  "key"        TEXT NOT NULL,
  "payload"    JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "erp_outbox_pkey" PRIMARY KEY ("company_id", "seq"),
  CONSTRAINT "erp_outbox_seq_positive" CHECK ("seq" >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS "erp_outbox_company_id_key_key" ON "erp_outbox" ("company_id", "key");
