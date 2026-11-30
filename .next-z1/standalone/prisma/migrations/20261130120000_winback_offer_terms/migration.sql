-- «استرجاع بعروض المنتج» (Confirmation Center, stage 6): what a win-back order made under the store's new win-back rules may be sold at.
-- ADDITIVE ONLY: one new NULLABLE column on orders. No existing column or row is changed or dropped, and NO ROW IS WRITTEN — every order
-- that exists keeps NULL and is worked, priced, confirmed and paid commission on exactly as before.
--   orders."winbackTerms"   {"v":1,"reason":<the lost order's cancel reason or null>,"returned":<bool>,"productId":<id>,
--                            "selected":{"offerId":<id>,"price":<number>,"at":<iso>,"byId":<id>} or null}. No price list is stored: the
--                            server prices every offer from the product's own offers and the store's discounts, each time it is asked.
-- Hand-written (AGENTS.md: never `migrate dev`, never a reset), idempotent (IF NOT EXISTS). Applied in production by
-- `prisma migrate deploy` when the container starts.
-- Rollback: rollback.sql beside this file — an older release runs correctly even WITHOUT it.

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "winbackTerms" JSONB;
