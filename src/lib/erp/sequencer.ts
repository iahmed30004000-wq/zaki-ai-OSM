import type { Prisma } from '@prisma/client';
import { db } from '../db';

/**
 * THE SEQUENCER — turns staged events into numbered ones (step S26a, backlog ERP-S24-8).
 *
 * A writer of an event (`outbox.ts › recordErpEvent`) only INSERTS it into `erp_outbox_pending` and never waits for anybody. This function — called where the ERP
 * asks (`GET /api/v1/erp/events`) and just before it is poked — moves what has COMMITTED into `erp_outbox`, in staging order, giving each the next number of the
 * company's counter row, in one short transaction of its own:
 *
 *   1. lock the company's counter row (`erp_outbox_seq`) — the only lock, held for the few milliseconds of this transaction, never for a writer's;
 *   2. take up to `SEQUENCER_BATCH` committed staged rows (rows of a transaction that has not committed are invisible, and a rolled-back one never appears: no number
 *      is ever burned, so `seq` has no holes — the ERP stops at a hole on purpose);
 *   3. drop a staged event whose natural key is already in the outbox (the same fact announced twice), keeping the first of a repeated key inside the batch;
 *   4. number the rest base + 1, base + 2 … in staging order, the default key `oms:<type>:<seq>` for those without one, and move them into `erp_outbox`;
 *   5. write the new counter figure.
 *
 * NOTHING WAITS. The counter row is taken with `FOR UPDATE SKIP LOCKED`: a caller that finds it held returns 0 at once (whoever holds it is doing the work, and
 * loops until a pass finds nothing, so it picks up what the skipped caller committed). A row that slips through that gap is numbered by the next call — the next
 * events page or poke; the ERP also pulls every minute. `lock_timeout` / `statement_timeout` stay as ceilings for everything else (the inserts).
 *
 * ORDER. `seq` follows the staging `id`, i.e. the order in which events were written, among the rows committed at the moment of the pass. Two transactions that change
 * the same counter row are serialised by that row's lock and write their events after taking it, so their events keep their order; an event of a long transaction may
 * get a number after an event of a later, shorter one that touched other things — which the ERP, reading by `seq` and keyed by fact, does not mind.
 */

export const SEQUENCER_BATCH = 1000;
export const SEQUENCER_LOCK_TIMEOUT = '3s';
export const SEQUENCER_STATEMENT_TIMEOUT = '8s';
/** One call stops starting new passes after this long (a cold backlog is drained by the next calls, never by one request for minutes). */
export const SEQUENCER_BUDGET_MS = 8_000;
const MAX_PASSES = 50;

type Root = Pick<typeof db, '$transaction' | '$queryRaw'>;

/** How many staged events were numbered by this call (0 when there was nothing, or someone else was doing it). Never throws on a lost race. */
export async function sequenceErpOutbox(companyId: string, client: Root = db, max = SEQUENCER_BATCH): Promise<number> {
  let total = 0;
  const until = Date.now() + SEQUENCER_BUDGET_MS;
  // Until a pass finds nothing to number (a full batch may have been partly dropped as repeats, so «fewer than max» does not mean «done»).
  for (let i = 0; i < MAX_PASSES && Date.now() < until; i++) {
    const n = await onePass(companyId, client, max);
    if (n === 0) return total;
    total += n;
  }
  return total;
}

async function onePass(companyId: string, client: Root, max: number): Promise<number> {
  // One cheap read first: with the link off, or nothing staged, a poll costs this and nothing else.
  const staged = await client.$queryRaw<{ n: number }[]>`SELECT 1 AS n FROM "erp_outbox_pending" WHERE "company_id" = ${companyId} LIMIT 1`;
  if (staged.length === 0) return 0;
  try {
    return await client.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.$executeRaw`SELECT set_config('lock_timeout', ${SEQUENCER_LOCK_TIMEOUT}, true), set_config('statement_timeout', ${SEQUENCER_STATEMENT_TIMEOUT}, true)`;
        const take = () => tx.$queryRaw<{ last_seq: bigint }[]>`SELECT "last_seq" FROM "erp_outbox_seq" WHERE "company_id" = ${companyId} FOR UPDATE SKIP LOCKED`;
        let [counter] = await take();
        if (!counter) {
          // either the company has no counter row yet, or another pass holds it
          await tx.$executeRaw`INSERT INTO "erp_outbox_seq" ("company_id", "last_seq") VALUES (${companyId}, 0) ON CONFLICT ("company_id") DO NOTHING`;
          [counter] = await take();
          if (!counter) return 0; // held by another pass: it is doing the work
        }
        const base = BigInt(counter.last_seq);
        const moved = await tx.$queryRaw<{ seq: bigint }[]>`
          WITH taken AS (
            DELETE FROM "erp_outbox_pending" p
            USING (SELECT "id" FROM "erp_outbox_pending" WHERE "company_id" = ${companyId} ORDER BY "id" LIMIT ${max}) s
            WHERE p."id" = s."id"
            RETURNING p."id", p."type", p."key", p."payload", p."created_at"
          ), fresh AS (
            SELECT t.*, ROW_NUMBER() OVER (PARTITION BY t."key" ORDER BY t."id") AS nth
            FROM taken t
            WHERE t."key" IS NULL OR NOT EXISTS (SELECT 1 FROM "erp_outbox" o WHERE o."company_id" = ${companyId} AND o."key" = t."key")
          ), numbered AS (
            SELECT f.*, ${base}::bigint + ROW_NUMBER() OVER (ORDER BY f."id") AS seq FROM fresh f WHERE f."key" IS NULL OR f.nth = 1
          )
          INSERT INTO "erp_outbox" ("company_id", "seq", "type", "key", "payload", "created_at")
          SELECT ${companyId}, n.seq, n."type", COALESCE(n."key", 'oms:' || n."type" || ':' || n.seq), n."payload", n."created_at" FROM numbered n ORDER BY n.seq
          RETURNING "seq"`;
        if (moved.length > 0) {
          const last = moved.reduce((m, r) => (BigInt(r.seq) > m ? BigInt(r.seq) : m), base);
          await tx.$executeRaw`UPDATE "erp_outbox_seq" SET "last_seq" = ${last} WHERE "company_id" = ${companyId}`;
        }
        return moved.length;
      },
      { timeout: 10_000, maxWait: 5_000 }
    );
  } catch (e) {
    // 55P03 lock_not_available, 40P01 deadlock_detected, 40001 serialization_failure: a lost race, another pass is doing these rows.
    const code = sqlState(e);
    if (code === '55P03' || code === '40P01' || code === '40001' || /lock timeout|could not obtain lock/i.test(String((e as { message?: string })?.message ?? ''))) return 0;
    // Only the name and the SQLSTATE travel: a database error can echo the key or the payload in its DETAIL, and the doors log what they catch.
    throw new Error(`erp outbox sequencing failed (${(e as Error)?.name || 'unknown'} ${code || '-'})`);
  }
}

function sqlState(e: unknown): string {
  const x = e as { code?: unknown; meta?: { code?: unknown } } | null;
  const meta = typeof x?.meta?.code === 'string' ? x.meta.code : '';
  const own = typeof x?.code === 'string' ? x.code : '';
  return /^[0-9A-Z]{5}$/.test(meta) ? meta : /^[0-9A-Z]{5}$/.test(own) && !/^P\d{4}$/.test(own) ? own : '';
}
