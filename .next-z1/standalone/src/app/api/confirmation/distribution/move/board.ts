import { zonedParts } from '@/lib/business-calendar';
import { db } from '@/lib/db';
import { OPEN_CONFIRMATION } from '@/lib/confirmation-queue';
import { readDeskAgents, type DeskCountry } from '@/lib/confirmation-center/desk-context';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';

/**
 * THE BOARD OF «التوزيع» (stage 4, section 2.5 A4) — what the columns hold. Reading only.
 *
 * Columns = the queue + one per agent who is ON DUTY NOW. «On duty» is the engine's own meaning (`checkedInToday` in `center-pull.ts`, which
 * is locked to another row and not exported): she pressed «بداية الدوام» today in the store's day and has not ended it since — the real
 * attendance, never a sample. The desk is `readDeskAgents` (who can pull, in turn order).
 *
 * A card is the order's number and its status — no customer name, phone or address ever leaves this file.
 */

export const CARDS_PER_COLUMN = 30;
const POOL = 400;

export interface BoardCard {
  id: string;
  orderNumber: string;
  status: string;
}

export interface BoardColumn {
  /** null = the queue. */
  agentId: string | null;
  name: string;
  /** Orders in the column, which may be more than the cards drawn. */
  total: number;
  cards: BoardCard[];
}

export interface Board {
  mode: 'MANUAL' | 'RULES' | 'AI';
  columns: BoardColumn[];
  /** Orders held by somebody of the desk who is not on duty — they have no column, and are said, not hidden. */
  heldOffDuty: number;
}

/** Those of the desk whose LAST mark today is a check-in, in the desk's turn order. */
export async function onDutyNow<A extends { id: string }>(desk: readonly A[], companyId: string, timezone: string, now: Date): Promise<A[]> {
  if (desk.length === 0) return [];
  const marks = await db.attendanceMark.findMany({
    where: { companyId, userId: { in: desk.map((a) => a.id) }, kind: { in: ['CHECK_IN', 'CHECK_OUT'] }, at: { gte: new Date(now.getTime() - 26 * 3_600_000), lte: now } },
    orderBy: { at: 'asc' },
    select: { userId: true, kind: true, at: true },
  });
  const day = (at: Date) => {
    const p = zonedParts(at, timezone);
    return `${p.year}-${p.month}-${p.day}`;
  };
  const today = day(now);
  const last = new Map<string, string>();
  for (const mark of marks) if (day(mark.at) === today) last.set(mark.userId, mark.kind);
  return desk.filter((a) => last.get(a.id) === 'CHECK_IN');
}

/** The store's active distribution mode — what decides whether a manual move is an override. */
export async function modeOf(companyId: string, storeId: string, now: Date): Promise<Board['mode']> {
  const { doc } = await readStoreCenter(db, companyId, storeId);
  return centerAt(doc, now.getTime()).rule.mode;
}

export async function readBoard(ask: { companyId: string; storeId: string; country: DeskCountry; now: Date }): Promise<Board> {
  const { companyId, storeId, country, now } = ask;
  const desk = await readDeskAgents(companyId, storeId, country);
  const [mode, duty] = await Promise.all([modeOf(companyId, storeId, now), onDutyNow(desk, companyId, country.timezone, now)]);

  const open = { companyId, storeId, confirmationStatus: { in: OPEN_CONFIRMATION } };
  const deskIds = desk.map((a) => a.id);
  const [rows, totals] = await Promise.all([
    db.order.findMany({
      where: { ...open, OR: [{ claimedById: null }, { claimedById: { in: deskIds } }] },
      orderBy: { createdAt: 'asc' },
      take: POOL,
      select: { id: true, orderNumber: true, confirmationStatus: true, claimedById: true },
    }),
    db.order.groupBy({ by: ['claimedById'], where: { ...open, OR: [{ claimedById: null }, { claimedById: { in: deskIds } }] }, _count: { _all: true } }),
  ]);

  const totalOf = new Map<string | null, number>(totals.map((t) => [t.claimedById ?? null, t._count._all]));
  const column = (agentId: string | null, name: string): BoardColumn => ({
    agentId,
    name,
    total: totalOf.get(agentId) ?? 0,
    cards: rows
      .filter((r) => (r.claimedById ?? null) === agentId)
      .slice(0, CARDS_PER_COLUMN)
      .map((r) => ({ id: r.id, orderNumber: r.orderNumber, status: r.confirmationStatus })),
  });

  const onDutyIds = new Set(duty.map((a) => a.id));
  const heldOffDuty = desk.filter((a) => !onDutyIds.has(a.id)).reduce((sum, a) => sum + (totalOf.get(a.id) ?? 0), 0);
  return { mode, columns: [column(null, 'الطابور'), ...duty.map((a) => column(a.id, a.name))], heldOffDuty };
}
