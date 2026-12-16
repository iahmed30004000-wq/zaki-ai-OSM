-- Rollback of 20261216120000_commission_entry_order_live_key: puts the old full unique index on (orderId, userId, status) back and removes the partial one
-- and the plain (orderId, userId, status) index (the old unique index serves those reads again). Indexes only: no row is written, changed or deleted.
--
-- ⚠️ The old index has no room for what the new code writes after an undo and a real second delivery: a second ACCRUED/PAYABLE/PAID entry for the
-- same order and person (the new one, beside its reversed original) or a second REVERSED row (a second undo). THE GUARD AT THE TOP STOPS THE WHOLE
-- SCRIPT FIRST, before anything is dropped, while any such pair exists — so the database is never left without either index.
-- When it stops: delete no money. Leave both rows as they are and ask the owner (the original and its negative net to 0; the new entry is the real one).
-- Afterwards: `prisma migrate resolve --rolled-back 20261216120000_commission_entry_order_live_key`, and the code of before this branch.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM (
    SELECT 1 FROM "commission_entries" WHERE "orderId" IS NOT NULL GROUP BY "orderId", "userId", "status" HAVING count(*) > 1
  ) AS twice;
  IF n > 0 THEN
    RAISE EXCEPTION 'A-081 rollback refused: % (order, person, status) group(s) hold more than one commission entry (a re-delivery after an undo, or a second undo). Nothing was changed.', n;
  END IF;
END $$;

SET lock_timeout = '5s';

CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_orderId_userId_status_key"
  ON "commission_entries" ("orderId", "userId", "status");

DROP INDEX IF EXISTS "commission_entries_order_live_key";
DROP INDEX IF EXISTS "commission_entries_orderId_userId_status_idx";

RESET lock_timeout;
