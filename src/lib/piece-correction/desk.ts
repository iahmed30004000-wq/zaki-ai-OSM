import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';
import { lineUnitsBack } from '@/lib/returning-units';
import { activeVariants } from '@/lib/product-variants';
import { recordedPieces } from './pieces';
import { pieceModeOf, pieceSettings } from './rows';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * WHAT THE RETURNS DESK NEEDS TO INSPECT AN ORDER PIECE BY PIECE (7/12; 16/12 the desk also ASKS — for its figures only —
 * the colour of every product with more than one active combination, the switch or not — `deskAsksColour`): for each such line — the
 * units coming back, the combination each piece was recorded under (pre-filling the picker) and the combinations the desk
 * may choose among (ACTIVE ones only), and where the sound pieces will go. Only combination ids and labels: no customer, no money.
 * Orders with no such line are absent from the answer, so a list of any other order is exactly what it was.
 */
export interface DeskPieceLine {
  orderItemId: string;
  productName: string;
  /** Pieces expected back on this line. */
  units: number;
  /** The recorded combination of each piece (null = the order never said), paid first. */
  recorded: { variantId: string | null; label: string }[];
  /** The active combinations of the product — the picker's options. */
  combinations: { id: string; label: string }[];
  /** The name of the successor product, when the sound pieces will move there (the switch's alone). */
  successorName: string | null;
  /**
   * 16/12: the switch is ON — the pieces are SENT with the receipt, which refuses a count without them (as since 7/12), and a piece
   * the order never named starts on the first combination. False: a product with colours and the switch OFF — the colour is asked
   * for the desk's figures ONLY: never sent, the receipt is by count as it always was; a piece the order never named starts with no
   * colour, so the clerk picks it (no silent guess).
   */
  required: boolean;
}

/** What the desk reads of a product: the switch (ON with combinations, `pieceModeOf`), its successor, and how many ACTIVE combinations it has. */
export interface DeskColourSetting {
  on: boolean;
  successorId: string | null;
  colours: number;
}

/**
 * 16/12 (the owner): THE RETURNS DESK ASKS THE COLOUR OF EACH PIECE of a product with the switch ON (as since 7/12) — and, for its
 * figures only, of ANY product with more than one active combination. One combination or none: by count, as it always was.
 */
export const deskAsksColour = (p: DeskColourSetting | undefined): boolean => !!p && (p.on || p.colours > 1);

/**
 * The desk's read of the products named: the receipt's own `pieceSettings` (untouched), plus ONE read that counts every named
 * product's active combinations — what the switch alone never needed to know.
 */
export async function deskColourSettings(client: Tx, companyId: string, productIds: readonly string[]): Promise<Map<string, DeskColourSetting>> {
  const out = new Map<string, DeskColourSetting>();
  const ids = [...new Set(productIds)];
  if (ids.length === 0) return out;
  const settings = await pieceSettings(client, companyId, ids);
  const colours = new Map<string, number>();
  const rows = await client.productVariant.findMany({ where: { companyId, productId: { in: ids }, status: 'ACTIVE' }, select: { productId: true } });
  for (const r of rows) colours.set(r.productId, (colours.get(r.productId) ?? 0) + 1);
  for (const [id, setting] of settings) {
    out.set(id, { on: pieceModeOf(setting), successorId: setting.successorId, colours: colours.get(id) ?? 0 });
  }
  return out;
}

export async function deskPieceLines(
  client: Tx,
  p: {
    companyId: string;
    orders: readonly { id: string; items: readonly { id: string; productId: string; productName: string; quantity: number; freeQuantity: number; deliveredQty: number | null }[] }[];
  }
): Promise<Map<string, DeskPieceLine[]>> {
  const out = new Map<string, DeskPieceLine[]>();
  const settings = await deskColourSettings(client, p.companyId, p.orders.flatMap((o) => o.items.map((i) => i.productId)));
  const wanted = p.orders.filter((o) => o.items.some((i) => deskAsksColour(settings.get(i.productId)) && lineUnitsBack(i) > 0));
  if (wanted.length === 0) return out;

  const combos = new Map<string, { id: string; label: string }[]>();
  const successors = new Map<string, string | null>();
  for (const o of wanted) {
    const lines: DeskPieceLine[] = [];
    for (const i of o.items) {
      const setting = settings.get(i.productId);
      const units = lineUnitsBack(i);
      if (!deskAsksColour(setting) || units <= 0) continue;
      const on = !!setting?.on;
      if (!combos.has(i.productId)) {
        combos.set(i.productId, (await activeVariants(client, p.companyId, i.productId)).map((r) => ({ id: r.id, label: r.label })));
      }
      if (on && setting?.successorId && !successors.has(setting.successorId)) {
        successors.set(setting.successorId, (await client.product.findFirst({ where: { companyId: p.companyId, id: setting.successorId }, select: { name: true } }))?.name ?? null);
      }
      const rows = await client.orderItemVariant.findMany({
        where: { orderItemId: i.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { variantId: true, label: true, quantity: true, freeQuantity: true, priceDelta: true },
      });
      const recorded = recordedPieces(rows, { paid: i.quantity, gift: i.freeQuantity }).map((x) => ({ variantId: x.variantId, label: x.label }));
      lines.push({
        orderItemId: i.id,
        productName: i.productName,
        units,
        recorded: recorded.slice(0, units),
        combinations: combos.get(i.productId)!,
        successorName: on && setting?.successorId ? successors.get(setting.successorId) ?? null : null,
        required: on,
      });
    }
    if (lines.length > 0) out.set(o.id, lines);
  }
  return out;
}
