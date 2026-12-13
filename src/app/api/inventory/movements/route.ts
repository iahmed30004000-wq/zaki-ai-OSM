import { NextResponse } from 'next/server';
import { readLimit } from '@/lib/numeric-input';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { inStore } from '@/lib/store-filter';
import { typed } from '@/lib/text-search';
import { storeIsPlaced } from '@/lib/warehouse-intake';
import { HIDDEN_ON_ROAD_AR, transfersBlindTo } from '@/lib/stock-transfers';

/**
 * GET /api/inventory/movements — the stock ledger.
 *
 * Separate from /api/inventory, which answers "what is on hand". This
 * answers "how did it get that way", and is filtered and paged because a
 * ledger is read by hunting for one product or one day, not by scrolling.
 *
 * Movements are never edited: a wrong one is corrected by another movement
 * in the other direction, the same rule the wallet ledger follows.
 *
 * Scoped to the caller's store. It was not, and the column was there and
 * filled the whole time — the query simply said `{ companyId }`. On this
 * database that meant a clerk at المبارك ستور, which has five movements,
 * was shown all one hundred and thirty-five. A missing tenant filter never
 * throws; it returns more rows, which reads as working software.
 */
export async function GET(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('inventory.view');

    const q = new URL(req.url).searchParams;
    const productId = q.get('product')?.trim();
    const type = q.get('type')?.trim();
    const term = q.get('q')?.trim();
    const limit = readLimit(q, 100, 300);
    // THE CURSOR is (createdAt, id): two movements written in the same instant (a return writes a line per item in one transaction) must not be skipped or repeated at a page edge.
    // The screen builds it from the last line it holds (`<ISO time>|<id>`; the answer's shape is not changed). A bare ISO time (the old shape) is still read. A cursor that is no date is a refusal, not a 500.
    const [beforeAt, beforeId] = (q.get('before') ?? '').split('|');
    const beforeDate = beforeAt ? new Date(beforeAt) : null;
    if (beforeAt && (!/^\d{4}-\d{2}-\d{2}T/.test(beforeAt) || !beforeDate || Number.isNaN(beforeDate.getTime()))) return NextResponse.json({ error: 'مؤشّر الصفحة غير صالح' }, { status: 400 });

    /*
     * WHICH WAREHOUSE (the warehouse plan, W2c) — only for a store placed in warehouses. Its lines name the shelf they
     * moved (`InventoryMovement.warehouseId`); `?warehouse=<id>` keeps one warehouse's lines. A store that is not placed
     * has no such line: the parameter is not read and the answer is the very answer it was.
     */
    const placed = await storeIsPlaced(storeId);
    const warehouseId = placed ? q.get('warehouse')?.trim() || null : null;

    const where = {
      ...inStore(companyId, storeId),
      ...(warehouseId ? { warehouseId } : {}),
      ...(productId ? { productId } : {}),
      ...(type && type !== 'all' ? { type } : {}),
      ...(term
        ? {
            OR: [
              { product: { name: typed(term) } },
              { product: { sku: typed(term) } },
              { reason: typed(term) },
              { batch: { batchNumber: typed(term) } },
            ],
          }
        : {}),
      // After the search's own OR, so the two never share a key: «older than the cursor» is its own AND.
      ...(beforeDate
        ? {
            // A pure RANGE on the indexed column (`lte` is the index's start key — the scan begins at the cursor, not at the newest row) and a residual that trims only the lines
            // tied at that very instant: older than it, or the same instant with a smaller id. The same set as «(createdAt, id) < (t, id)», in a shape the planner can use.
            AND: beforeId
              ? [{ createdAt: { lte: beforeDate } }, { NOT: { createdAt: beforeDate, id: { gte: beforeId } } }]
              : [{ createdAt: { lt: beforeDate } }],
          }
        : {}),
    };

    const movements = await db.inventoryMovement.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true } },
        batch: { select: { batchNumber: true } },
        ...(placed ? { warehouse: { select: { name: true } } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });

    const actorIds = [...new Set(movements.map((m) => m.createdById).filter(Boolean))] as string[];
    const actors = actorIds.length
      ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
      : [];
    const nameOf = new Map(actors.map((a) => [a.id, a.name]));

    /*
     * 20/11 (W3b review): a transfer still on the road is counted BLIND by its receiver. Its `TRANSFER_OUT` line is kept,
     * but its figure and its reason (which names the destination) are told only to the sender until it is received or
     * cancelled (`stock-transfers.transfersBlindTo`). No such line in the page = no read, the answer it always was.
     */
    const blind = await transfersBlindTo(db, companyId, user.id, movements);
    const hidden = (m: { type: string; referenceId: string | null }) => m.type === 'TRANSFER_OUT' && !!m.referenceId && blind.has(m.referenceId);

    // Types present in this company, so the filter offers only real ones.
    // An OLDER page (a cursor) is appended to a screen that already holds the tallies and the warehouse list: they are not recomputed (two aggregates over the whole store's ledger per press).
    const types = beforeDate ? [] : await db.inventoryMovement.groupBy({
      by: ['type'],
      // The tallies under the list are the same ledger; counting the
      // company here would have put another store's numbers on the screen
      // even with the list itself correct.
      where: inStore(companyId, storeId),
      _count: { type: true },
    });

    return NextResponse.json({
      movements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        quantity: hidden(m) ? null : m.quantity,
        balanceAfter: m.balanceAfter,
        reason: hidden(m) ? HIDDEN_ON_ROAD_AR : m.reason,
        ...(hidden(m) ? { hiddenOnRoad: true } : {}),
        createdAt: m.createdAt,
        product: m.product,
        batchNumber: m.batch?.batchNumber ?? null,
        createdByName: m.createdById ? nameOf.get(m.createdById) ?? null : null,
        // Placed store only: the warehouse whose shelf moved, by name — null for a line of the whole store.
        ...(placed ? { warehouseName: (m as { warehouse?: { name: string } | null }).warehouse?.name ?? null } : {}),
      })),
      types: types.map((t) => ({ type: t.type, count: t._count.type })),
      hasMore: movements.length === limit,
      // Placed store only: the warehouses its lines name, for the filter.
      ...(placed && !beforeDate ? { warehouses: await warehousesNamed(companyId, storeId) } : {}),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/** The warehouses this store's ledger names, by name — one grouped read and one read of their names. */
async function warehousesNamed(companyId: string, storeId: string | null) {
  const named = await db.inventoryMovement.groupBy({
    by: ['warehouseId'],
    where: { ...inStore(companyId, storeId), warehouseId: { not: null } },
  });
  const ids = named.map((n) => n.warehouseId).filter((id): id is string => !!id);
  if (ids.length === 0) return [];
  return db.warehouse.findMany({ where: { companyId, id: { in: ids } }, orderBy: { name: 'asc' }, select: { id: true, name: true } });
}
