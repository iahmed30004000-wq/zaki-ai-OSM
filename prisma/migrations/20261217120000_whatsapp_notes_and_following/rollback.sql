-- Rollback of 20261217120000_whatsapp_notes_and_following: removes exactly what it added — the internal notes table (its indexes and
-- foreign keys go with it) and the «since when» and «last read» columns of the conversations. Who follows a conversation (`assignedUserId`) is untouched.
-- ⚠️ The notes written since are lost with the table: export them first if they are wanted (`SELECT * FROM "whatsapp_conversation_notes"`).
-- Afterwards: `prisma migrate resolve --rolled-back 20261217120000_whatsapp_notes_and_following`, and the code of before this branch.
SET lock_timeout = '5s';
DROP INDEX IF EXISTS "whatsapp_conversation_notes_authorId_idx";
DROP TABLE IF EXISTS "whatsapp_conversation_notes";
ALTER TABLE "whatsapp_conversations" DROP COLUMN IF EXISTS "lastReadAt";
ALTER TABLE "whatsapp_conversations" DROP COLUMN IF EXISTS "assignedAt";
RESET lock_timeout;
