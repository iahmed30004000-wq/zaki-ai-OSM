import type { Prisma, PrismaClient } from '@prisma/client';
import { emitErpPoke } from '../apps/events';
import { assertNoCustomer } from './pii-guard';
import { sequenceErpOutbox } from './sequencer';
import { erpLinkSwitch } from './switch';

/**
 * THE TRANSACTIONAL OUTBOX — `recordErpEvent(tx, …)`.
 *
 * A fact the ERP must hear about is written HERE. A writer that holds a transaction passes it and the fact and its event stand or fall together
 * (the stock path of S24+). The three registry saves of S23 are single statements that commit first; they announce right after (`announce.ts`) in a small
 * transaction of their own, and an announcement lost to a crash in between is healed by the ERP's own registry pull. Only when the company's link switch is on (`switch.ts`); with it off nothing is
 * read from or written to the outbox tables at all.
 *
 * ── SEQ HAS NO HOLES, AND NO WRITER WAITS (S26a) ──
 * A writer only STAGES its event (`erp_outbox_pending`, one INSERT, no lock). `sequencer.ts` numbers the committed ones from the company's counter row in a short transaction
 * of its own, where the ERP asks (the events door) and before it is poked. A rolled-back writer never reaches the outbox, so no number is burned and the ERP — which stops at a hole
 * and never skips one on its own — never meets one. (Before S26a the number was taken inside the writer's transaction and the counter row was held until it committed: every
 * order transaction of a company that wrote an event queued behind the one before it.)
 *
 * Events given as `build` (the registry saves of S23: «read the thing back as it is now») still serialise their writers — by a per-company advisory lock held for that small
 * transaction only — so that the later announcement always carries the later state. Events given as `data` (the stock path) take no lock at all.
 *
 * A natural `key` repeated while the first is still staged is a unique violation and aborts the writer (as before); repeated after the first was numbered, the sequencer
 * drops it silently — the fact was already told.
 */

/**
 * A natural `key` that already exists raises a unique violation, which aborts the transaction it runs in (and hands its number back). Pass one only for a
 * fact that cannot repeat; the default key `oms:<type>:<seq>` never does.
 */
/** The registry facts S23 emits, from the three save doors. */
export const ERP_EVENT_TYPES_S23 = ['product.changed', 'store.changed', 'courier.changed'] as const;
/** The stock facts S24's writer (`stock-counter.ts`) emits for an order-system op. The rest of the contract's types arrive with S26–S31, each with its own writer (S29: the three below). */
export const ERP_EVENT_TYPES_S24 = ['stock.reserved', 'stock.released', 'stock.shipped', 'stock.unshipped', 'stock.delivered'] as const;
/** The money facts S29's writers emit: a store expense (`api/finance`) and its cancel, and a hand-written bench ad spend (`bench-book.ts`). Only for a country whose money mode (`money-mode.ts`) is SHADOW or ON. */
export const ERP_EVENT_TYPES_S29 = ['expense.recorded', 'expense.voided', 'ads.manual_spend'] as const;
/**
 * The statement and collection facts S30's writers emit (`statement-erp.ts`, the collect door), only for a country whose money mode is SHADOW or ON.
 * `statement.approved` (S30b) is staged in the approval's own transaction: its `receipts[].wallet_id` is the ERP wallet each receipt landed in (`statement_receipts.erp_wallet_id`).
 */
export const ERP_EVENT_TYPES_S30 = ['statement.matched', 'statement.order_corrected', 'collection.recorded', 'statement.approved'] as const;
/** The staff-payout fact S31's writers emit (`payout-money.ts`): a commission payout and a payslip. Only for a country whose money mode is SHADOW or ON. */
export const ERP_EVENT_TYPES_S31 = ['payout.requested'] as const;
export const ERP_EVENT_TYPES = [...ERP_EVENT_TYPES_S23, ...ERP_EVENT_TYPES_S24, ...ERP_EVENT_TYPES_S29, ...ERP_EVENT_TYPES_S30, ...ERP_EVENT_TYPES_S31] as const;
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
  /**
   * A natural key for a fact that must never be written twice; omitted → `oms:<type>:<seq>`. A function is asked AFTER `build` ran and is given what it built, so a key
   * can carry something only the build knows (S30: how many corrections of the same order were told before).
   */
  key?: string | ((data: Record<string, unknown>) => string);
  /**
   * A keyed fact another writer may be telling at the same moment (S30b: the approval and the announcer both tell `statement.matched`): a key already staged is not an error —
   * the insert is skipped and null is returned. Off by default: a duplicate key is a bug for every other writer and must stay loud.
   */
  tolerateDuplicate?: boolean;
}

/**
 * Stage one event. Returns the id of the staged row, or null when the link is off or there was nothing to say (and then nothing was written).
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
  let data = input.data;
  if (!data) {
    // Serialise the writers that read the thing back (per company, until the end of THIS transaction: a `build` event must not be recorded inside a long one,
    // and the callers that read inside a transaction only read): the later announcement then carries the later state.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`erp-outbox-build:${input.companyId}`}, 0))`;
    data = (await input.build!(tx as Prisma.TransactionClient)) ?? undefined;
    if (!data) return null; // nothing to say any more: nothing was staged, so there is no number to give back
  }
  assertNoCustomer(data);
  const key = typeof input.key === 'function' ? input.key(data) : (input.key ?? null);
  const rows = input.tolerateDuplicate
    ? await tx.$queryRaw<{ id: bigint }[]>`
        INSERT INTO "erp_outbox_pending" ("company_id", "type", "key", "payload")
        VALUES (${input.companyId}, ${input.type}, ${key}, ${JSON.stringify(data)}::jsonb)
        ON CONFLICT DO NOTHING
        RETURNING "id"`
    : await tx.$queryRaw<{ id: bigint }[]>`
        INSERT INTO "erp_outbox_pending" ("company_id", "type", "key", "payload")
        VALUES (${input.companyId}, ${input.type}, ${key}, ${JSON.stringify(data)}::jsonb)
        RETURNING "id"`;
  if (rows.length === 0) return null; // tolerated duplicate: somebody else told it
  return BigInt(rows[0].id); // the id of the STAGED row (not its seq, which the sequencer gives later); non-null means «written»
}

/**
 * Tell the ERP «في أحداث جديدة» — AFTER the transaction committed, never inside it, never able to fail the save.
 * Coalesced per installed app to one poke every two seconds; a lost poke costs at most the minute the ERP waits anyway.
 */
export async function pokeErp(companyId: string): Promise<number> {
  // `emitErpPoke` numbers what is staged first, but only when it is really going to poke (at most once per two seconds per install), since the poke
  // carries `latest_seq`. A poke skipped by the coalescing leaves the rows staged until the next one or the ERP's own pull (`GET events` numbers them first).
  return emitErpPoke(companyId, sequenceErpOutbox);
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
