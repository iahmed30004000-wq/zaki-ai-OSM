-- The confirmation centre's AI mode (stage 7): the decision log — every suggestion with its order, agent, discount and
-- reason, what became of it, and every ask that got no answer.
-- ADDITIVE ONLY: one new, EMPTY table. No existing table, column or row is touched, and NO ROW IS WRITTEN. The mode ships
-- OFF: nothing writes here until a store's distribution mode is switched to AI.
-- Hand-written from `prisma migrate diff` (AGENTS.md: never `migrate dev`, never a reset), idempotent (IF NOT EXISTS).
-- Applied in production by `prisma migrate deploy` when the container starts.
-- Rollback: rollback.sql beside this file — an older release runs correctly even WITHOUT it.

CREATE TABLE IF NOT EXISTS "ai_distribution_decisions" (
  "id"            TEXT         NOT NULL,
  "company_id"    TEXT         NOT NULL,
  "store_id"      TEXT         NOT NULL,
  "batch_id"      TEXT         NOT NULL,
  "order_id"      TEXT,
  "agent_id"      TEXT,
  "bucket"        TEXT,
  "at_minute"     INTEGER,
  "discount"      JSONB,
  "reason"        TEXT,
  "status"        TEXT         NOT NULL,
  "refusal_code"  TEXT,
  "provider"      TEXT,
  "model"         TEXT,
  "created_by_id" TEXT         NOT NULL,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_by_id" TEXT,
  "decided_at"    TIMESTAMP(3),
  CONSTRAINT "ai_distribution_decisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ai_distribution_decisions_company_id_store_id_created_at_idx" ON "ai_distribution_decisions" ("company_id", "store_id", "created_at");
CREATE INDEX IF NOT EXISTS "ai_distribution_decisions_company_id_store_id_status_idx" ON "ai_distribution_decisions" ("company_id", "store_id", "status");
