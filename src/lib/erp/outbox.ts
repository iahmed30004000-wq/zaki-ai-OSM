import type { Prisma, PrismaClient } from '@prisma/client';
import { emitErpPoke } from '../apps/events';
import { assertNoCustomer } from './pii-guard';
import { erpLinkSwitch } from './switch';

/**
 * THE TRANSACTIONAL OUTBOX — `recordErpEvent(tx, …)`.
 *
 * A fact the ERP must hear about is written HERE. A writer that holds a transaction passes it and the fact and its event stand or fall together
 * (the stock path of S24+). The three registry saves of S23 are single statements that commit first; they announce right after (`announce.ts`) in a small
 * transaction of their own, and an announcement lost to a crash in between is healed by the ERP's own registry pull. Only when the company's link switch is on (`switch.ts`); with it off nothing is
 * read from or written to the outbox tables at all.
 *
 * ── SEQ HAS NO HOLES ──
 * `seq` is taken from the company's counter row (`erp_outbox_seq`) with one atomic upsert, which locks that row until the caller's transaction
 * ends. Two consequences, both wanted: a rollback hands the number back (the ERP stops at a hole and never skips one on its own, so a burned
 * number would stop it for good), and commit order is seq order (seq 6 can never be visible before seq 5). The price is that two writers of events
 * for one company queue behind each other until the first commits; the writers of this step are three rare saves, and S24 revisits it with the stock path.
 */

/**
 * A natural `key` that already exists raises a unique violation, which aborts the transaction it runs in (and hands its number back). Pass one only for a
 * fact that cannot repeat; the default key `oms:<type>:<seq>` never does.
 */
/** The registry facts S23 emits, from the three save doors. */
export const ERP_EVENT_TYPES_S23 = ['product.changed', 'store.changed', 'courier.changed'] as const;
/** The stock facts S24's writer (`stock-counter.ts`) emits for an order-system op. The rest of the contract's types arrive with S26–S31, each with its own writer. */
export const ERP_EVENT_TYPES_S24 = ['stock.reserved', 'stock.released', 'stock.shipped', 'stock.unshipped', 'stock.delivered'] as const;
export const ERP_EVENT_TYPES = [...ERP_EVENT_TYPES_S23, ...ERP_EVENT_TYPES_S24] as const;
export type ErpEventType = (typeof ERP_EVENT_TYPES)[number];

export function isErpEventType(v: string): v is ErpEventType {
  return (ERP_EVENT_TYPES as readonly string[]).includes(v);
}

export type OutboxClient = Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw' | 'systemSetting'>;
type RootClient = OutboxClient & Pick<PrismaClient, '$transaction'>;

function isRoot(c: OutboxClient): c is RootClient {
  return typeof (c as Partial<RootClient>).$transaction === 'function';
}

export interface RecordInput {
  companyId: string;
  type: ErpEventType;
  /** The `data` of the event, as its schema `contracts/oms-erp.v1/schemas/event.<type>.json` says. */
  data?: Record<string, unknown>;
  /**
   * Or build it AFTER the counter row is locked, from the same transaction: two saves of one thing at once then record in the order they commit, and
   * the later event always carries the later state. Returns null when there is nothing to say any more (the thing was deleted meanwhile): the number is given back.
   */
  build?: (tx: Prisma.TransactionClient) => Promise<Record<string, unknown> | null>;
  /** A natural key for a fact that must never be written twice; omitted → `oms:<type>:<seq>`. */
  key?: string;
}

/**
 * Write one event. Returns its `seq`, or null when the link is off (and then nothing was written).
 * Given the root client it opens its own transaction (so the number and the row cannot be separated); given a transaction it joins it.
 */
export async function recordErpEvent(client: OutboxClient, input: RecordInput): Promise<bigint | null> {
  if (!isErpEventType(input.type)) throw new Error(`not an event of this step: ${String(input.type)}`);
  if ((input.data === undefined) === (input.build === undefined)) throw new Error('give either data or build');
  if (input.data) assertNoCustomer(input.data);
  if (!(await erpLinkSwitch(client, input.companyId))) return null;
  if (isRoot(client)) return client.$transaction((tx) => write(tx, input));
  return write(client, input);
}

async function write(tx: OutboxClient, input: RecordInput): Promise<bigint | null> {
  const [row] = await tx.$queryRaw<{ last_seq: bigint }[]>`
    INSERT INTO "erp_outbox_seq" ("company_id", "last_seq") VALUES (${input.companyId}, 1)
    ON CONFLICT ("company_id") DO UPDATE SET "last_seq" = "erp_outbox_seq"."last_seq" + 1
    RETURNING "last_seq"`;
  const seq = BigInt(row.last_seq);
  const data = input.data ?? (await input.build!(tx as Prisma.TransactionClient));
  if (!data) {
    // Nothing to say: give the number back — this transaction holds the counter row, so no one has taken the next one.
    await tx.$executeRaw`UPDATE "erp_outbox_seq" SET "last_seq" = "last_seq" - 1 WHERE "company_id" = ${input.companyId}`;
    return null;
  }
  assertNoCustomer(data);
  const key = input.key ?? `oms:${input.type}:${seq}`;
  await tx.$executeRaw`
    INSERT INTO "erp_outbox" ("company_id", "seq", "type", "key", "payload")
    VALUES (${input.companyId}, ${seq}, ${input.type}, ${key}, ${JSON.stringify(data)}::jsonb)`;
  return seq;
}

/**
 * Tell the ERP «في أحداث جديدة» — AFTER the transaction committed, never inside it, never able to fail the save.
 * Coalesced per installed app to one poke every two seconds; a lost poke costs at most the minute the ERP waits anyway.
 */
export async function pokeErp(companyId: string): Promise<number> {
  return emitErpPoke(companyId);
}

/** The usual way to announce a changed registry fact from a plain save door: record (own transaction), then poke. Never throws. */
export async function recordAndPoke(client: RootClient, input: RecordInput): Promise<void> {
  try {
    const seq = await recordErpEvent(client, input);
    if (seq !== null) await pokeErp(input.companyId);
  } catch (e) {
    // Announcing must not undo what was saved. A name only: the payload is never logged.
    console.error('erp outbox failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}
