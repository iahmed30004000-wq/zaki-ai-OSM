-- «رابط التأكيد» (2/12): a signed one-tap confirmation page per order, for the countries Meta does not deliver business
-- WhatsApp to (+963). The agent sends the link from her OWN WhatsApp; the customer answers with one tap.
-- ADDITIVE ONLY: four new NULLABLE columns. No existing column or row is changed or dropped, and NO ROW IS WRITTEN — every
-- order that exists keeps NULL (its link was never answered) and every customer keeps NULL (never proved by a tap).
--   orders."confirm_link_answer"       CONFIRMED | CONFIRM_HELD | CHANGE | NOT_MINE — written once, by a conditional write.
--   orders."confirm_link_answered_at"  when.
--   orders."confirm_link_note"         what the customer wrote under «بدي عدّل», or why a yes waits for a person.
--   customers."phoneWorkingAt"         «الرقم شغّال»: the last tap that proved the number reaches a person.
-- No token column: the link is DERIVED (an HMAC over the order id and its expiry, keyed on APP_ENCRYPTION_KEY), as the
-- rating link's is (`review-link.ts`).
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent (IF NOT EXISTS). Applied in production by
-- `prisma migrate deploy` when the container starts.
-- Rollback: rollback.sql beside this file — an older release runs correctly even WITHOUT it.

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "confirm_link_answer" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "confirm_link_answered_at" TIMESTAMP(3);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "confirm_link_note" TEXT;
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "phoneWorkingAt" TIMESTAMP(3);
