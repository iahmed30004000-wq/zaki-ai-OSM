-- «ملاحظات داخلية» و«أنا بتابعها» بصندوق واتساب (طلب المالك 17/12).
--
-- إضافي بالكامل: جدول جديد للملاحظات الداخلية على المحادثة (بين الموظفين بس — ما بتنبعت لميتا ولا للبوت ولا لأي موديل؛ بتنضاف بس، لا
-- تعديل ولا حذف)، وعمود NULLABLE «من إمتى بتتابعها» على المحادثات (الفارغ = متل اليوم حرفياً: مين بتتابعها هو `assignedUserId` الموجود).
-- وعمود NULLABLE «آخر مرة انقرت» (`lastReadAt`): رسالة من الزبون خلال دقايق منه = محادثة شغّالة، وما بيرنّ عليها إشعار.
-- لا يُحذف شيء، ولا يُغيَّر نوع عمود، ولا UPDATE ولا DELETE على صف قائم.
--
-- ⚠️ ADD COLUMN على whatsapp_conversations بيحتاج قفل قصير على الجدول (الويبهوك بيكتب عليه). لو تعذّر القفل بـ٥ ثوانٍ (lock_timeout)
-- المعاملة بتنلغى وما بيتغيّر شي — بس prisma بيسجّل الهجرة فاشلة و`docker-entrypoint.sh` بيوقف الإقلاع (P3009) لحد ما حدا يشغّل:
--   npx prisma migrate resolve --rolled-back 20261217120000_whatsapp_notes_and_following
-- وبعدها Redeploy بوقت أهدأ.
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "whatsapp_conversation_notes" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "authorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "whatsapp_conversation_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "whatsapp_conversation_notes_conversationId_createdAt_idx"
  ON "whatsapp_conversation_notes" ("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "whatsapp_conversation_notes_companyId_idx"
  ON "whatsapp_conversation_notes" ("companyId");
CREATE INDEX IF NOT EXISTS "whatsapp_conversation_notes_authorId_idx"
  ON "whatsapp_conversation_notes" ("authorId");

DO $$ BEGIN
  ALTER TABLE "whatsapp_conversation_notes"
    ADD CONSTRAINT "whatsapp_conversation_notes_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "whatsapp_conversation_notes"
    ADD CONSTRAINT "whatsapp_conversation_notes_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "whatsapp_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "whatsapp_conversation_notes"
    ADD CONSTRAINT "whatsapp_conversation_notes_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "whatsapp_conversations" ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMP(3);
ALTER TABLE "whatsapp_conversations" ADD COLUMN IF NOT EXISTS "lastReadAt" TIMESTAMP(3);

RESET lock_timeout;
