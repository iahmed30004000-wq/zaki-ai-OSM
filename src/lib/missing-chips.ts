import { addressIsValid, REQUIRED_FIELDS, type RequiredField } from './required-before-confirm';

/**
 * THE CHIPS OF A CARD — what is done and what is missing, from the facts the desk already sends (card v2, Part 5). PURE.
 *
 * Only the fields on the store's list; a chip is DONE (green, not a button, «<field>: <short value>») or MISSING (amber, a button, «ناقص: <field>»).
 * The address chip never prints the address; the pieces chip is not drawn for an order with no variant product.
 */
export interface ChipOrder {
  /** Present only when the call gate binds her (`callLogged` of the desk); otherwise the order's own attempts say it. */
  callLogged?: boolean;
  _count?: { contactAttempts?: number };
  regionId?: string | null;
  region?: { name: string } | null;
  deliveryArea?: string | null;
  deliveryAddress?: string | null;
  customer: { address?: string | null };
  variantRequired?: string | null;
  items: { variantSummary?: string | null }[];
}

export interface Chip {
  field: RequiredField;
  done: boolean;
  /** The short value of a DONE chip (none for the call and the address). */
  value: string | null;
}

export function chipsOf(required: readonly RequiredField[], order: ChipOrder): Chip[] {
  const out: Chip[] = [];
  for (const field of REQUIRED_FIELDS) {
    if (!required.includes(field)) continue;
    switch (field) {
      case 'CALL':
        out.push({ field, done: order.callLogged ?? (order._count?.contactAttempts ?? 0) > 0, value: null });
        break;
      case 'GOVERNORATE':
        out.push({ field, done: !!order.regionId, value: order.region?.name ?? null });
        break;
      case 'AREA':
        out.push({ field, done: (order.deliveryArea ?? '').trim() !== '', value: order.deliveryArea?.trim() || null });
        break;
      case 'ADDRESS':
        out.push({ field, done: addressIsValid(order.deliveryAddress ?? order.customer.address), value: null });
        break;
      case 'PIECES': {
        const summaries = order.items.map((i) => i.variantSummary?.trim()).filter((s): s is string => !!s);
        if (!order.variantRequired && summaries.length === 0) break; // a product without variants has no pieces chip
        out.push({ field, done: !order.variantRequired, value: summaries.length ? summaries.join(' · ').replace(/،\s*/g, ' · ') : null });
        break;
      }
    }
  }
  return out;
}

/** The missing fields, in the card's order — the button's words and the chips' amber ones. */
export function missingChips(chips: readonly Chip[]): RequiredField[] {
  return chips.filter((c) => !c.done).map((c) => c.field);
}

/** What a card of a store that asked for fields shows: its chips and what is still missing — null for a card the store did not set up (it is drawn as it always was). */
export function requiredStateOf(order: ChipOrder & { required?: readonly RequiredField[] }): { chips: Chip[]; missing: RequiredField[] } | null {
  if (!order.required) return null;
  const chips = chipsOf(order.required, order);
  return { chips, missing: missingChips(chips) };
}
