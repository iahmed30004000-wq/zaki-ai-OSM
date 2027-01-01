import type { Prisma } from '@prisma/client';

/**
 * «العدّاد جاهز» — THE MARK THAT A COUNTRY'S STOCK COUNTERS HOLD TODAY'S SHELVES (STK-48), the gate in front of «مراقبة» (SHADOW).
 *
 * `erp.counter.prepared:<countryId>` is written ONCE by the owner's press «جهّز العدّاد» (`counter-prep.ts`), in the same transaction as the counter rows it wrote, the catch-up of
 * the orders that hold stock, and a compare that came back «zero differences». Until it exists a country may not go from OFF to SHADOW: with empty counters every shadow figure
 * would be wrong from the first order. The switch's door refuses it, and `setCounterMode` refuses it again for any other caller — the same shape as ON and the opening count.
 *
 * A country already in SHADOW or ON is never locked out by this mark (it was turned before the mark existed); OFF is always allowed. Turning a SHADOW/ON country back to OFF VOIDS
 * the mark (`voidedAt`, the row is kept for the record): from then on the counters stop following the shelves, so going back to SHADOW needs a new press. Light on purpose: `counter-mode.ts` loads it
 * on a switch, never on an order write. «Unreadable = not prepared» — the safe direction: it can only refuse SHADOW, never start a counter.
 */
export const COUNTER_PREPARED_PREFIX = 'erp.counter.prepared:';
export const counterPreparedKey = (countryId: string) => `${COUNTER_PREPARED_PREFIX}${countryId}`;

/** The thrown message of `setCounterMode` and the door's code. */
export const COUNTER_NOT_PREPARED = 'COUNTER_NOT_PREPARED';
export const SHADOW_NEEDS_PREP_REASON = 'ما بتنفتح قبل ما تضغط «جهّز العدّاد» لهالبلد وينجح: بلا الأرقام الأولى كل أرقام المراقبة بتطلع غلط من أول طلب.';

export interface PreparedMark {
  /** ISO time of the press */
  at: string;
  byId: string | null;
  /** the run label of the counter rows it wrote (`backfill:<run>:<row>`) */
  run: string;
  /** counter rows written · rows that were already there · those of them put right · orders written in their own name · orders holding stock · rows of the plan */
  written: number;
  alreadyThere: number;
  corrected: number;
  caughtUp: number;
  holding: number;
  rows: number;
  /** Every order's units are on the counters in the order's own name (`counter-orders.ts`). False for a country prepared before that: its earlier orders are one sum that no order moves, so the hourly catch-up leaves it alone. */
  byOrder: boolean;
}

export function parsePrepared(raw: string | null | undefined): PreparedMark | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PreparedMark> | null;
    if (!v || typeof v !== 'object' || typeof v.at !== 'string' || typeof v.run !== 'string' || !v.run) return null;
    if (typeof (v as { voidedAt?: unknown }).voidedAt === 'string') return null; // the country went back to OFF after it: its counters stopped following the shelves
    const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
    return { at: v.at, byId: typeof v.byId === 'string' ? v.byId : null, run: v.run, written: n(v.written), alreadyThere: n(v.alreadyThere), corrected: n(v.corrected), byOrder: v.byOrder === true, caughtUp: n(v.caughtUp), holding: n(v.holding), rows: n(v.rows) };
  } catch {
    return null;
  }
}

/** The country's mark, or null. Never throws. */
export async function counterPreparedOf(client: Pick<Prisma.TransactionClient, 'systemSetting'>, countryId: string): Promise<PreparedMark | null> {
  if (!countryId) return null;
  try {
    const row = await client.systemSetting.findUnique({ where: { key: counterPreparedKey(countryId) }, select: { value: true } });
    return parsePrepared(row?.value);
  } catch {
    return null;
  }
}
