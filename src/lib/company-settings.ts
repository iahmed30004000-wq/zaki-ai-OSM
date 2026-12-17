import type { Prisma } from '@prisma/client';
import { db } from './db';

/**
 * CHANGE ONE KEY OF A COMPANY'S SETTINGS, AND NOTHING ELSE.
 *
 * Company.settings is one JSON document with several owners — the AI
 * settings, the message templates. Each used to read it, change its own
 * key and write the whole document back. Two saves at once meant the
 * second wrote back what the first had just changed: a template save
 * running beside a key removal put the removed AI key back.
 *
 * So the read and the write happen under a row lock (SELECT … FOR UPDATE):
 * the second save waits, reads the first one's result, and changes only its
 * own key on top of it.
 */
export async function updateCompanySettings<T>(
  companyId: string,
  key: string,
  change: (current: T | undefined) => T | undefined,
  /** Work that must stand or fall with this save (an outbox fact for the ERP, S29): runs in the SAME transaction, after the document is written. Absent = exactly as before. */
  inSameTransaction?: (tx: Prisma.TransactionClient, saved: T | undefined) => Promise<void>
): Promise<T | undefined> {
  const written = await updateCompanySettingKeys(
    companyId,
    [key],
    (current) => ({ [key]: change(current[key] as T | undefined) }),
    inSameTransaction ? (tx, saved) => inSameTransaction(tx, saved[key] as T | undefined) : undefined
  );
  return written[key] as T | undefined;
}

/**
 * THE SAME, FOR A FEW KEYS THAT MOVE TOGETHER (F-46: the message templates and their version) — one lock, one read, one write.
 * `change` sees only the named keys and answers each of them (undefined removes it); a key it does not name, or one it names that
 * is not in `keys`, is left as the row holds it. A throw inside `change` writes nothing.
 */
export async function updateCompanySettingKeys(
  companyId: string,
  keys: readonly string[],
  change: (current: Record<string, unknown>) => Record<string, unknown>,
  inSameTransaction?: (tx: Prisma.TransactionClient, saved: Record<string, unknown>) => Promise<void>
): Promise<Record<string, unknown>> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ settings: string | null }[]>`
      SELECT "settings" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
    let all: Record<string, unknown> = {};
    try {
      all = rows[0]?.settings ? JSON.parse(rows[0].settings) : {};
    } catch {
      // A broken document is replaced rather than left to break every save.
      all = {};
    }
    const next = change(Object.fromEntries(keys.map((k) => [k, all[k]])));
    const saved: Record<string, unknown> = {};
    for (const k of keys) {
      if (!(k in next)) continue;
      if (next[k] === undefined) delete all[k];
      else all[k] = next[k];
      saved[k] = next[k];
    }
    await tx.company.update({ where: { id: companyId }, data: { settings: JSON.stringify(all) } });
    if (inSameTransaction) await inSameTransaction(tx, saved);
    return saved;
  });
}
