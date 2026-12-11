-- Rollback of 20261211200000_erp_outbox_staging (S26a). Refuses to drop the table while events are staged: they are facts the ERP has not been told yet.
-- Run the sequencer first (`GET /api/v1/erp/events` as the ERP, or wait for the next poke), or `SET erp.allow_rollback = 'yes';` to drop them knowingly.
-- The check and the DROP are ONE statement: a refusal can never be followed by the drop, however the file is run.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $$
DECLARE found BOOLEAN := FALSE;
BEGIN
  IF to_regclass('erp_outbox_pending') IS NOT NULL THEN
    IF COALESCE(current_setting('erp.allow_rollback', true), '') <> 'yes' THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM erp_outbox_pending)' INTO found;
      IF found THEN RAISE EXCEPTION 'events are staged and not yet sequenced: let the ERP read them first, or SET erp.allow_rollback = ''yes'' and run this again'; END IF;
    END IF;
    EXECUTE 'DROP TABLE "erp_outbox_pending"';
  END IF;
END $$;
COMMIT;
