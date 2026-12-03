-- Rollback for 20261202120000_whatsapp_number_per_country. Run ONLY after the previous release is redeployed (the code that
-- reads these columns no longer live). Idempotent. What is lost: which country each number serves, the per-number bot
-- switch and words, and which numbers carry their own sealed token. A number added on the settings screen (its own token)
-- stays as a row but the old release reads its token from «الربط» / the environment — disconnect it first if that is wrong.
-- Conversations and messages are not touched.
ALTER TABLE "whatsapp_connections" DROP CONSTRAINT IF EXISTS "whatsapp_connections_countryId_fkey";
DROP INDEX IF EXISTS "whatsapp_connections_companyId_countryId_idx";
ALTER TABLE "whatsapp_connections" DROP COLUMN IF EXISTS "botPersona";
ALTER TABLE "whatsapp_connections" DROP COLUMN IF EXISTS "botEnabled";
ALTER TABLE "whatsapp_connections" DROP COLUMN IF EXISTS "credentialsSource";
ALTER TABLE "whatsapp_connections" DROP COLUMN IF EXISTS "countryId";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202120000_whatsapp_number_per_country';
