import type { Prisma } from '@prisma/client';
import { db } from '../db';
import { V1_CODE, V1Fault } from '../v1/door';
import { assertNoCustomer } from './pii-guard';
import { sequenceErpOutbox } from './sequencer';

/**
 * `GET /api/v1/erp/events?after=&limit=` — the outbox in `seq` order, a page at a time.
 *
 * `after` is the last `seq` the ERP has stored; the answer is the events above it, at most `limit`, plus `next_after` (where to ask next) and
 * `latest_seq` (where the outbox ends). The staged events are numbered first (`sequencer.ts`). Because `seq` has no holes (outbox.ts), «the next page starts at next_after» is all the ERP needs to know.
 */
export const EVENTS_PAGE_DEFAULT = 200;
export const EVENTS_PAGE_MAX = 500;

export type EventsReader = Pick<typeof db, 'erpOutbox' | 'erpOutboxSeq'>;

export function readAfter(raw: string | null): number {
  if (raw === null || raw === '') return 0;
  if (!/^\d{1,15}$/.test(raw)) throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, '`after` must be a whole number, 0 or more', { field: 'after' });
  return Number(raw);
}

export interface EventsPage {
  items: { seq: number; type: string; key: string; at: string; data: Prisma.JsonObject }[];
  next_after: number;
  latest_seq: number;
}

export async function readEventsPage(companyId: string, after: number, limit: number, reader: EventsReader = db, sequence: (companyId: string) => Promise<number> = sequenceErpOutbox): Promise<EventsPage> {
  // What writers staged and committed is numbered now (a poll with nothing staged costs one read). A failed pass changes nothing, so what is already numbered is
  // still served; only the error's name is logged.
  await sequence(companyId).catch((e) => console.error('erp outbox sequencing failed (non-fatal):', (e as Error)?.name || 'unknown'));
  const rows = await reader.erpOutbox.findMany({
    where: { companyId, seq: { gt: BigInt(after) } },
    orderBy: { seq: 'asc' },
    take: limit,
    select: { seq: true, type: true, key: true, payload: true, createdAt: true },
  });
  const counter = await reader.erpOutboxSeq.findUnique({ where: { companyId }, select: { lastSeq: true } });
  const items = rows.map((r) => ({
    seq: Number(r.seq),
    type: r.type,
    key: r.key,
    at: r.createdAt.toISOString(),
    data: (r.payload ?? {}) as Prisma.JsonObject,
  }));
  const page: EventsPage = {
    items,
    next_after: items.length ? items[items.length - 1].seq : after,
    latest_seq: Number(counter?.lastSeq ?? 0),
  };
  assertNoCustomer(page);
  return page;
}
