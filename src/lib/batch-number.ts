/**
 * A BATCH NUMBER NEVER COMES FROM A COUNT OF ROWS (audit F-16 · A-043).
 *
 * `BATCH-<year>-<count + 1>` named the next batch after the NUMBER of the company's batches. After «احذف الدفعة» the count is one short, the name built is the name of a batch that still exists,
 * and the table's own rule (`@@unique([companyId, batchNumber])`) refused it — for ever, for every press that needed a new batch. Now: the highest suffix of THIS prefix and THIS year, plus one.
 * Two presses at the same moment can still read the same highest; the second one's insert is refused by the unique index (`P2002`) and the caller runs again (`retryOnTakenNumber`).
 * A deleted batch's number is not reused unless it was the last one (the sequence only ever goes up from what exists).
 */

type Finder = {
  shippingBatch: { findMany: (args: { where: { companyId: string; batchNumber: { startsWith: string } }; select: { batchNumber: true } }) => Promise<{ batchNumber: string }[]> };
};

/** `BATCH-2026-0007` → 7; anything that does not end in `-<digits>` after the prefix is not a number of this sequence. */
export function suffixOf(batchNumber: string, head: string): number | null {
  if (!batchNumber.startsWith(head)) return null;
  const rest = batchNumber.slice(head.length);
  return /^\d+$/.test(rest) ? Number(rest) : null;
}

export async function nextBatchNumber(client: Finder, companyId: string, prefix: string, width: number, year: number = new Date().getFullYear()): Promise<string> {
  const head = `${prefix}-${year}-`;
  const rows = await client.shippingBatch.findMany({ where: { companyId, batchNumber: { startsWith: head } }, select: { batchNumber: true } });
  let highest = 0;
  for (const r of rows) {
    const n = suffixOf(r.batchNumber, head);
    if (n !== null && n > highest) highest = n;
  }
  return `${head}${String(highest + 1).padStart(width, '0')}`;
}

/** Another press took the number between our read and our insert. */
export const numberWasTaken = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === 'P2002';

/** Runs `attempt` again (a new read, a new number) while the number is taken, at most `tries` times in all. */
export async function retryOnTakenNumber<T>(attempt: (n: number) => Promise<T>, tries = 5): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await attempt(n);
    } catch (e) {
      if (!numberWasTaken(e) || n >= tries - 1) throw e;
    }
  }
}
