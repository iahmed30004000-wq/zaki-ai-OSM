import { db } from '../db';
import { V1_CODE, V1Fault } from '../v1/door';

/**
 * `GET /api/v1/erp/counters?warehouse_id=&after_key=&limit=` — one page of the stock counters, for the ERP's nightly reconciliation (02 §3.7).
 *
 * Ordered by (warehouse, item, variant); `after_key` is an opaque cursor naming the last row of the previous page; `next_after_key` is null on the last page.
 * `last_seq` is the `seq` of the row's last counter event, so the ERP can tell «بانتظار الإرسال» (it still has an op for that row in flight) from a difference.
 * Read-only, the company is the key's, and a row carries ids and numbers only.
 */
export const COUNTERS_PAGE_DEFAULT = 200;
export const COUNTERS_PAGE_MAX = 1000;

export type CountersReader = Pick<typeof db, 'stockCounter'>;

type Cursor = [warehouseId: string, itemKey: string, variantKey: string];

export const encodeCursor = (c: Cursor): string => Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');

export function decodeCursor(raw: string | null): Cursor | null {
  if (raw === null || raw === '') return null;
  const bad = () => new V1Fault(400, V1_CODE.VALIDATION_FAILED, '`after_key` is not a key this door gave', { field: 'after_key' });
  if (raw.length > 600 || !/^[A-Za-z0-9_-]+$/.test(raw)) throw bad();
  try {
    const v: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    // A NUL cannot be stored or compared by PostgreSQL text: refuse it here instead of letting the query fail as a 500.
    if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'string' && !x.includes('\u0000'))) return v as Cursor;
  } catch {
    /* fall through */
  }
  throw bad();
}

/** The `warehouse_id` filter: absent = all; present it must be a plain id (≤ 80 characters, no NUL) or the call is 400 — never silently widened to every warehouse. */
export function readWarehouseFilter(raw: string | null): string | null {
  if (raw === null || raw === '') return null;
  if (raw.length > 80 || raw.includes('\u0000')) throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, '`warehouse_id` is not a warehouse id', { field: 'warehouse_id' });
  return raw;
}

export interface CountersPage {
  items: { warehouse_id: string; item_key: string; variant_key: string; available: number; reserved: number; shipped: number; last_seq: number }[];
  next_after_key: string | null;
}

export async function readCountersPage(
  companyId: string,
  p: { warehouseId?: string | null; after: Cursor | null; limit: number },
  reader: CountersReader = db
): Promise<CountersPage> {
  const [w, i, v] = p.after ?? [];
  const rows = await reader.stockCounter.findMany({
    where: {
      companyId,
      ...(p.warehouseId ? { warehouseId: p.warehouseId } : {}),
      ...(p.after
        ? {
            OR: [
              { warehouseId: { gt: w } },
              { warehouseId: w, itemKey: { gt: i } },
              { warehouseId: w, itemKey: i, variantKey: { gt: v } },
            ],
          }
        : {}),
    },
    orderBy: [{ warehouseId: 'asc' }, { itemKey: 'asc' }, { variantKey: 'asc' }],
    take: p.limit + 1,
    select: { warehouseId: true, itemKey: true, variantKey: true, available: true, reserved: true, shipped: true, lastSeq: true },
  });
  const page = rows.slice(0, p.limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      warehouse_id: r.warehouseId,
      item_key: r.itemKey,
      variant_key: r.variantKey,
      available: r.available,
      reserved: r.reserved,
      shipped: r.shipped,
      last_seq: Number(r.lastSeq),
    })),
    next_after_key: rows.length > p.limit && last ? encodeCursor([last.warehouseId, last.itemKey, last.variantKey]) : null,
  };
}
