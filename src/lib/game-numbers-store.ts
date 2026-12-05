import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import type { db } from './db';
import { GAME_NUMBER_DEFAULTS, GAME_NUMBERS_SETTINGS_KEY, gameNumbersFrom, type GameNumbers, type GameNumberKey } from './game-numbers';

type Client = Prisma.TransactionClient | typeof db;

/**
 * THE ONE READER OF «أرقام اللعبة» (`game-numbers.ts`): the owner's numbers of this company, cached half a minute (the pull asks on every press), the defaults on any
 * failure or any key that is not exactly valid. Nothing stored = the defaults, byte for byte.
 */
const CACHE_MS = 30_000;
const cache = new Map<string, { value: GameNumbers; at: number }>();

export async function readGameNumbers(client: Client, companyId: string, nowMs: number = Date.now()): Promise<GameNumbers> {
  const hit = cache.get(companyId);
  if (hit && nowMs - hit.at >= 0 && nowMs - hit.at < CACHE_MS) return hit.value;
  let value: GameNumbers = GAME_NUMBER_DEFAULTS;
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    value = gameNumbersFrom((company?.settings ? JSON.parse(company.settings) : {})[GAME_NUMBERS_SETTINGS_KEY]);
  } catch {
    value = GAME_NUMBER_DEFAULTS;
  }
  cache.set(companyId, { value, at: nowMs });
  return value;
}

/** One number of this company — for a caller that needs a single one. */
export async function readGameNumber(client: Client, companyId: string, key: GameNumberKey): Promise<number> {
  return (await readGameNumbers(client, companyId))[key];
}

/** Forget the cache of a company (a test, or the door right after a save). */
export function forgetGameNumbers(companyId: string): void {
  cache.delete(companyId);
}

/** Store the changed keys (a VALID document the caller checked); an empty one removes the key. The next read sees it at once. Answers the numbers in force. */
export async function saveGameNumbers(companyId: string, changed: Partial<Record<GameNumberKey, number>>): Promise<GameNumbers> {
  const stored = await updateCompanySettings<unknown>(companyId, GAME_NUMBERS_SETTINGS_KEY, () => (Object.keys(changed).length > 0 ? changed : undefined));
  const value = gameNumbersFrom(stored);
  cache.set(companyId, { value, at: Date.now() });
  return value;
}
