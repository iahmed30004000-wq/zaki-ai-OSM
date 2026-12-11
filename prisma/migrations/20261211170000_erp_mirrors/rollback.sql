-- Rollback of 20261211170000_erp_mirrors (S25). Nothing reads these tables or columns yet, so dropping them changes nothing an older release sees.
SET LOCAL lock_timeout = '3s';

-- Refuses to run once a mirror holds anything: the ERP wrote it and the order system has no other copy. Copy the tables, then
-- `SET erp.allow_rollback = 'yes';` in the same session and run this file again.
DO $$
DECLARE
  t TEXT;
  c TEXT[];
  found BOOLEAN := FALSE;
BEGIN
  IF COALESCE(current_setting('erp.allow_rollback', true), '') = 'yes' THEN RETURN; END IF;
  FOREACH t IN ARRAY ARRAY['erp_wallet_stores', 'erp_wallets', 'erp_expense_types'] LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', t) INTO found;
      IF found THEN RAISE EXCEPTION 'a mirror holds data (%): copy it, then SET erp.allow_rollback = ''yes'' and run this again', t; END IF;
    END IF;
  END LOOP;
  FOREACH c SLICE 1 IN ARRAY ARRAY[ARRAY['countries','erp_managed_at'], ARRAY['warehouses','erp_managed_at']] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = c[1] AND column_name = c[2]) THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE %I IS NOT NULL)', c[1], c[2]) INTO found;
      IF found THEN RAISE EXCEPTION 'column %.% holds data: copy it, then SET erp.allow_rollback = ''yes'' and run this again', c[1], c[2]; END IF;
    END IF;
  END LOOP;
END $$;
ALTER TABLE "warehouses" DROP COLUMN IF EXISTS "erp_managed_at";
ALTER TABLE "countries"  DROP COLUMN IF EXISTS "erp_managed_at";
DROP TABLE IF EXISTS "erp_expense_types";
DROP TABLE IF EXISTS "erp_wallet_stores";
DROP TABLE IF EXISTS "erp_wallets";
