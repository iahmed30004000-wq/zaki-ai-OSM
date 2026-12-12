/**
 * أب سيل — THE PIECES RAISED ON A LINE THAT CAME WITH FEWER (pure; no database, no clock).
 *
 * A line that arrives from the landing page, the API or the import carries a quantity: that is what the page sold, and it earns nobody anything. When a confirmation
 * girl raises it on the call — one piece became three — the two she added are hers. Two columns on the line say it (`OrderItem.entryQuantity`, `raisedById`); nothing
 * else about the line changes.
 *
 * WHAT IS COUNTED (`upsellUnits`): the DELIVERED quantity above the entry quantity, never below zero —
 *   · 1 → 3, delivered .............. 2   · 1 → 3 → 2, delivered ...... 1 (a lowering takes it back)
 *   · 3 → 3 (it came with 3) ........ 0   · 1 → 3, returned ........... 0 (only what reached the customer counts; the metric reads delivered orders only)
 *   · a line with no entry quantity .. 0   (written before this existed, or never edited since it came: nothing is paid retroactively).
 * The money is the rule's own (its value and currency); no figure lives here.
 *
 * WHEN THE COLUMNS ARE WRITTEN (`stampLine`): by the edit door, line by line, when it carries a kept line over (an approved edit):
 *   · the entry quantity is the line's own stored quantity at its FIRST edit if it is an INTAKE line (the quantity it held then is the one it arrived with); after
 *     that it is carried untouched;
 *   · whoever RAISES it above the stored quantity is written as `raisedById` (the girl who asked, not the supervisor who approved); a lowering or an equal
 *     quantity keeps who it was;
 *   · a line moved to another product starts again (its «arrived with» was another product's), and a line that is not an INTAKE line has no entry quantity — what a
 *     girl ADDS is the cross-sell's, not this.
 */

export interface UpsellLine {
  quantity: number;
  entryQuantity: number | null;
  /** What the customer took, when the door has said so (null until then). Gifts are not in `quantity`, so it is capped by it. */
  deliveredQty: number | null;
}

/** The pieces of one line that are hers: the delivered paid quantity above the one the line arrived with. */
export function upsellUnits(line: UpsellLine): number {
  if (line.entryQuantity == null) return 0;
  const delivered = line.deliveredQty == null ? line.quantity : Math.min(line.quantity, line.deliveredQty);
  return Math.max(0, delivered - line.entryQuantity);
}

export interface StoredForStamp {
  productId: string;
  quantity: number;
  addedStage: string | null;
  entryQuantity: number | null;
  raisedById: string | null;
}

/** The two columns of a kept line after an edit (see the header). */
export function stampLine(
  stored: StoredForStamp | undefined,
  next: { productId: string; quantity: number },
  raisedBy: string
): { entryQuantity: number | null; raisedById: string | null } {
  if (!stored || stored.addedStage !== 'INTAKE' || stored.productId !== next.productId) return { entryQuantity: null, raisedById: null };
  const entryQuantity = stored.entryQuantity ?? stored.quantity;
  const raised = next.quantity > stored.quantity;
  return { entryQuantity, raisedById: raised ? raisedBy : stored.raisedById };
}

/**
 * A DIRECT lines save (the whole list sent, no approved request) rewrites every line and stamps it as the editor's (`addedStage` EDIT — the cross-sell's way). What a girl
 * earned on a line earlier must not be wiped by somebody else's later save, so the two columns are CARRIED from the stored line of the same product when the quantity did not go up.
 * A raise in a direct save credits nobody (the rewritten line is already the editor's for the cross-sell, and paying the same pieces twice is not on).
 */
export function carryStamp(
  stored: Pick<StoredForStamp, 'productId' | 'quantity' | 'entryQuantity' | 'raisedById'> | undefined,
  next: { productId: string; quantity: number }
): { entryQuantity: number | null; raisedById: string | null } {
  if (!stored || stored.entryQuantity == null || stored.productId !== next.productId || next.quantity > stored.quantity) return { entryQuantity: null, raisedById: null };
  return { entryQuantity: stored.entryQuantity, raisedById: stored.raisedById };
}
