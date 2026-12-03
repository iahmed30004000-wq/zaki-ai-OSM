-- A WhatsApp Cloud API number per country (the owner, 02/12: Syria and Jordan fully separate).
-- ADDITIVE ONLY: four new nullable/defaulted columns on "whatsapp_connections", one index, one foreign key. No row is
-- rewritten: every existing connection gets countryId NULL (the company default — it keeps serving every country, exactly
-- as today, until the owner binds it), credentialsSource 'SETTINGS' (its token is still read from «الربط» / the
-- environment, as today), botEnabled NULL (the company's bot switch, as today) and botPersona NULL.
-- Existing conversations and messages keep their connectionId: nothing moves.
-- Hand-written from `prisma migrate diff` (AGENTS.md: never `migrate dev`, never a reset), idempotent (IF NOT EXISTS).
-- Rollback: rollback.sql beside this file — an older release runs correctly even WITHOUT it.
ALTER TABLE "whatsapp_connections" ADD COLUMN IF NOT EXISTS "countryId" TEXT;
ALTER TABLE "whatsapp_connections" ADD COLUMN IF NOT EXISTS "credentialsSource" TEXT NOT NULL DEFAULT 'SETTINGS';
ALTER TABLE "whatsapp_connections" ADD COLUMN IF NOT EXISTS "botEnabled" BOOLEAN;
ALTER TABLE "whatsapp_connections" ADD COLUMN IF NOT EXISTS "botPersona" TEXT;
CREATE INDEX IF NOT EXISTS "whatsapp_connections_companyId_countryId_idx" ON "whatsapp_connections"("companyId", "countryId");
DO $$ BEGIN
  ALTER TABLE "whatsapp_connections" ADD CONSTRAINT "whatsapp_connections_countryId_fkey"
    FOREIGN KEY ("countryId") REFERENCES "countries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
