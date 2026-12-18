import type { Prisma } from '@prisma/client';
import type { db } from '@/lib/db';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * ONE PRESS IS ONE WRITE — for the two doors that move money out of a wallet and had no key of the press (A-078): «سجّل مصروفاً»
 * (`POST /api/finance`) and the hand movement (`POST /api/finance/wallets/:id/movements`).
 *
 * A press whose answer was lost (the client gives up after 15 s, a dropped mobile connection) is pressed again by the person, and the
 * second «حفظ» wrote a second expense and a second OUT movement. The partners' draws door already refuses a twin of the last moments
 * under a row lock (`partners/draws/route.ts`, `DUPLICATE_DRAW`); these two do the same, with the same window and the same kind of
 * sentence. NO NEW COLUMN: the twin is read from the rows the door writes itself (same company, wallet, person, title or party, kind
 * and amount, written in the last half minute and not cancelled), so nothing is stored and no migration is needed.
 *
 * What it does NOT do: it changes no figure, no rate and no other door; a refused press writes nothing. A legitimate second
 * identical entry is possible after the window, and the sentence says so.
 */
export const PRESS_TWIN_WINDOW_MS = 30_000;

/** The moment a twin must have been written after. */
export const pressTwinSince = (now: number = Date.now()): Date => new Date(now - PRESS_TWIN_WINDOW_MS);

/** The wallet row is held until the transaction ends: a second press at the same instant waits here, then sees the first. */
export async function holdWallet(tx: Tx, walletId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "wallets" WHERE "id" = ${walletId} FOR UPDATE`;
}

export const DUPLICATE_EXPENSE = {
  code: 'DUPLICATE_EXPENSE',
  error: 'سجّلت نفس المصروف (نفس العنوان والنوع والمبلغ والمحفظة) قبل لحظات — ما انسجّل مرتين. إذا كان مصروفاً تانياً بنفس الرقم، استنّى نص دقيقة وسجّله.',
} as const;

export const DUPLICATE_MOVEMENT = {
  code: 'DUPLICATE_MOVEMENT',
  error: 'سجّلت نفس الحركة (نفس الطرف والنوع والمبلغ على نفس المحفظة) قبل لحظات — ما انسجّلت مرتين. إذا كانت حركة تانية بنفس الرقم، استنّى نص دقيقة وسجّلها.',
} as const;

/** Thrown inside a transaction to roll it back with a 409 and its sentence. */
export class PressTwin extends Error {
  constructor(readonly refusal: { code: string; error: string }) {
    super(refusal.code);
  }
}
