import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { nextBatchNumber, numberWasTaken, retryOnTakenNumber, suffixOf } from './batch-number';

/** F-16 · A-043 — a batch number never comes from a count of rows. */
const finder = (numbers: string[]) => ({ shippingBatch: { findMany: async ({ where }: { where: { batchNumber: { startsWith: string } } }) => numbers.filter((n) => n.startsWith(where.batchNumber.startsWith)).map((batchNumber) => ({ batchNumber })) } });
const taken = () => new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

describe('nextBatchNumber', () => {
  it('is the highest suffix of the year plus one, whatever was deleted', async () => {
    expect(await nextBatchNumber(finder(['BATCH-2026-0001', 'BATCH-2026-0003']), 'c1', 'BATCH', 4, 2026)).toBe('BATCH-2026-0004'); // 0002 was deleted: not reused, no collision
  });
  it('the first batch of a new year starts again at 1', async () => {
    expect(await nextBatchNumber(finder(['BATCH-2025-0041']), 'c1', 'BATCH', 4, 2026)).toBe('BATCH-2026-0001');
  });
  it('an empty table starts at 1', async () => {
    expect(await nextBatchNumber(finder([]), 'c1', 'SB', 5, 2026)).toBe('SB-2026-00001');
  });
  it('past the padding the numbers are still compared as numbers (10000 > 9999)', async () => {
    expect(await nextBatchNumber(finder(['BATCH-2026-9999', 'BATCH-2026-10000']), 'c1', 'BATCH', 4, 2026)).toBe('BATCH-2026-10001');
  });
  it('another prefix and a number that is not a suffix are not counted', async () => {
    expect(await nextBatchNumber(finder(['SB-2026-00009', 'BATCH-2026-0002-x', 'BATCH-2026-0002']), 'c1', 'BATCH', 4, 2026)).toBe('BATCH-2026-0003');
  });
  it('suffixOf reads only `-<digits>` after the head', () => {
    expect(suffixOf('BATCH-2026-0007', 'BATCH-2026-')).toBe(7);
    expect(suffixOf('BATCH-2026-0007a', 'BATCH-2026-')).toBeNull();
    expect(suffixOf('SB-2026-0007', 'BATCH-2026-')).toBeNull();
  });
});

describe('retryOnTakenNumber', () => {
  it('runs again when the number was taken, and returns the second answer', async () => {
    let calls = 0;
    const out = await retryOnTakenNumber(async () => {
      calls += 1;
      if (calls === 1) throw taken();
      return 'ok';
    });
    expect([out, calls]).toEqual(['ok', 2]);
  });
  it('gives up after five tries, and never retries another error', async () => {
    let calls = 0;
    await expect(retryOnTakenNumber(async () => { calls += 1; throw taken(); })).rejects.toBeTruthy();
    expect(calls).toBe(5);
    let other = 0;
    await expect(retryOnTakenNumber(async () => { other += 1; throw new Error('boom'); })).rejects.toThrow('boom');
    expect(other).toBe(1);
    expect(numberWasTaken(new Error('x'))).toBe(false);
  });
});
