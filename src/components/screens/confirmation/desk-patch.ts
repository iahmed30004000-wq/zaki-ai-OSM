/**
 * THE PRESS ON ONE ORDER PATCHES THAT ORDER'S CARD; IT DOES NOT READ THE WHOLE DESK AGAIN (F-48 / A-028).
 *
 * `GET /api/confirmation/mine?only=<id>` answers with that one order's card read in full, and — decided by the server, over every held
 * order — where each held order sits: `partial = { id, work: [ids], noAnswer: [ids] }`, in the order the full answer would list them, and
 * the whole desk's `due` banner. This puts the one card into the desk the screen already holds and takes the layout from the server. It
 * decides nothing about a tab and orders nothing.
 *
 * WHEN THE SCREEN'S DESK AND THE SERVER'S LAYOUT DISAGREE about any OTHER order (one came, left or changed tab since the last full read —
 * a call fell due, a colleague released it) the patch refuses (`null`) and the screen reads the desk in full, as it always did. So a stale
 * card is never drawn in a tab it no longer belongs to.
 */
export interface DeskLayout {
  id: string;
  work: string[];
  noAnswer: string[];
  /** Whether a call is owed on each held order NOW (the server's verdict) — a card drawn «not due» that is due now is stale. */
  due?: Record<string, boolean>;
}

interface Held {
  id: string;
  dueNow?: boolean;
}

export function patchOneOrder<C extends Held, D extends { work: C[]; noAnswer: C[] }>(
  held: D | null,
  answer: (D & { partial?: DeskLayout }) | null
): D | null {
  const layout = answer?.partial;
  if (!held || !answer || !layout) return null;

  const cards = new Map<string, C>();
  const heldTab = new Map<string, 'work' | 'noAnswer'>();
  for (const c of held.work) (cards.set(c.id, c), heldTab.set(c.id, 'work'));
  for (const c of held.noAnswer) (cards.set(c.id, c), heldTab.set(c.id, 'noAnswer'));

  // The one card, read in full (it sits in whichever tab the server put it in).
  const fresh = [...answer.work, ...answer.noAnswer].find((c) => c.id === layout.id) ?? null;
  const placed = new Map<string, 'work' | 'noAnswer'>();
  for (const id of layout.work) placed.set(id, 'work');
  for (const id of layout.noAnswer) placed.set(id, 'noAnswer');

  // A layout lists each order once.
  if (placed.size !== layout.work.length + layout.noAnswer.length) return null;
  // The one order: in the layout ⇔ its card came. Anything else is an answer this cannot read.
  if (placed.has(layout.id) !== (fresh !== null)) return null;
  // Every other order: the same tab it was drawn in, and none missing either way.
  for (const [id, tab] of placed) if (id !== layout.id && heldTab.get(id) !== tab) return null;
  for (const id of heldTab.keys()) if (id !== layout.id && !placed.has(id)) return null;

  // A card whose «a call is owed» flag differs from the server's verdict is stale (a date arrived since the last read): the desk is read in full.
  if (layout.due) for (const [id, due] of Object.entries(layout.due)) if (id !== layout.id && cards.has(id) && Boolean(cards.get(id)!.dueNow) !== due) return null;

  const pick = (ids: string[]): C[] => ids.map((id) => (id === layout.id ? fresh! : cards.get(id)!));
  const { partial: _partial, ...rest } = answer;
  void _partial;
  return { ...(rest as unknown as D), work: pick(layout.work), noAnswer: pick(layout.noAnswer) };
}
