-- «الأدوار والمناوبات» of the confirmation desk (the owner, 29/11): rules are for a job at a store, not for names.
-- ADDITIVE ONLY: two new NULLABLE columns on confirmation_rules and three new, EMPTY tables. No existing column or row
-- is changed or dropped, and NO ROW IS WRITTEN — the owner's two named rules are moved to roles afterwards from the
-- rules page, and keep their names beside the roles.
--   confirmation_rules.job_role_ids             the job roles a rule is for (JSON array of ids); null = as before.
--   confirmation_rules.exclude_shift_role_ids   leave out whoever is on a shift of these roles at that moment.
--   confirmation_job_roles                      a job at one store («تأكيد»، «مرتجعات»، «مشرفة»). Stopped, never deleted.
--   confirmation_job_role_members               who holds it now.
--   confirmation_shifts                         the weekly schedule: role, weekday (0 = Sunday), hours, person.
-- Hand-written from `prisma migrate diff` (AGENTS.md: never `migrate dev`, never a reset), idempotent
-- (IF NOT EXISTS / duplicate_object). Applied in production by `prisma migrate deploy` when the container starts.
-- Rollback: rollback.sql beside this file — an older release runs correctly even WITHOUT it.

ALTER TABLE "confirmation_rules" ADD COLUMN IF NOT EXISTS "job_role_ids" JSONB;
ALTER TABLE "confirmation_rules" ADD COLUMN IF NOT EXISTS "exclude_shift_role_ids" JSONB;

CREATE TABLE IF NOT EXISTS "confirmation_job_roles" (
  "id"            TEXT         NOT NULL,
  "company_id"    TEXT         NOT NULL,
  "store_id"      TEXT         NOT NULL,
  "name"          TEXT         NOT NULL,
  "is_active"     BOOLEAN      NOT NULL DEFAULT true,
  "created_by_id" TEXT         NOT NULL,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "confirmation_job_roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "confirmation_job_role_members" (
  "id"          TEXT         NOT NULL,
  "company_id"  TEXT         NOT NULL,
  "job_role_id" TEXT         NOT NULL,
  "user_id"     TEXT         NOT NULL,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "confirmation_job_role_members_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "confirmation_shifts" (
  "id"          TEXT         NOT NULL,
  "company_id"  TEXT         NOT NULL,
  "job_role_id" TEXT         NOT NULL,
  "user_id"     TEXT         NOT NULL,
  "weekday"     INTEGER      NOT NULL,
  "hours_from"  TEXT         NOT NULL,
  "hours_to"    TEXT         NOT NULL,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "confirmation_shifts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "confirmation_job_roles_company_id_store_id_idx" ON "confirmation_job_roles" ("company_id", "store_id");
CREATE UNIQUE INDEX IF NOT EXISTS "confirmation_job_roles_store_id_name_key" ON "confirmation_job_roles" ("store_id", "name");
CREATE INDEX IF NOT EXISTS "confirmation_job_role_members_company_id_idx" ON "confirmation_job_role_members" ("company_id");
CREATE UNIQUE INDEX IF NOT EXISTS "confirmation_job_role_members_job_role_id_user_id_key" ON "confirmation_job_role_members" ("job_role_id", "user_id");
CREATE INDEX IF NOT EXISTS "confirmation_shifts_company_id_idx" ON "confirmation_shifts" ("company_id");
CREATE INDEX IF NOT EXISTS "confirmation_shifts_job_role_id_idx" ON "confirmation_shifts" ("job_role_id");

DO $$ BEGIN
  ALTER TABLE "confirmation_job_roles" ADD CONSTRAINT "confirmation_job_roles_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "confirmation_job_role_members" ADD CONSTRAINT "confirmation_job_role_members_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "confirmation_job_role_members" ADD CONSTRAINT "confirmation_job_role_members_job_role_id_fkey"
    FOREIGN KEY ("job_role_id") REFERENCES "confirmation_job_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "confirmation_shifts" ADD CONSTRAINT "confirmation_shifts_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "confirmation_shifts" ADD CONSTRAINT "confirmation_shifts_job_role_id_fkey"
    FOREIGN KEY ("job_role_id") REFERENCES "confirmation_job_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
