/**
 * THE STATEMENT'S OWN HEADER, for the fact the ERP is told at its approval (the owner's order of 2/1/2027): its number and its claimed total (the «amount due»).
 * One read of the STATEMENT row — never an order, a customer or a line; the file `statement-erp.ts` that tells the ERP is held to that by a test that reads its
 * source, so this small read lives beside it, not in it.
 */
import type { Prisma } from '@prisma/client';
import type { db } from './db';

type Tx = Prisma.TransactionClient | typeof db;

export async function readStatementHeader(
  client: Pick<Tx, 'courierStatement'>,
  companyId: string,
  statementId: string
): Promise<{ reference: string; claimedTotal: { toString(): string } | number } | null> {
  const row = await client.courierStatement.findFirst({ where: { id: statementId, companyId }, select: { reference: true, totalAmount: true } });
  return row ? { reference: row.reference, claimedTotal: row.totalAmount } : null;
}
