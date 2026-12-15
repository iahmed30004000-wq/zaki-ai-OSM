import type { Prisma } from '@prisma/client';

/**
 * THE COUNTRY SWITCH OF THE MONEY SWAP — `erp.money.mode:<countryId>` (build plan «Phase 8», S29).
 *
 *   OFF     today: the order system's own wallets and expense door decide, nothing is announced (the default, and what anything unreadable means)
 *   SHADOW  today still decides and answers; the money fact is ALSO written to the outbox in the same transaction, for the ERP to compare
 *   ON      the ERP wallet is the only wallet: the expense row is saved and its event written to the outbox, and NO local wallet movement is made
 *
 * A country moves as a whole. Same shape and the same safe direction as `counter-mode.ts` (a switch that cannot be read must not start moving money): missing,
 * not JSON, not an object, an unknown word, a table that is not there, a database that cannot be read — all are OFF. Nothing is OFF-by-code except the default;
 * the owner turns it from «إعدادات النظام» (`switches.ts`), on the test copy first.
 */
export const MONEY_MODES = ['OFF', 'SHADOW', 'ON'] as const;
export type MoneyMode = (typeof MONEY_MODES)[number];

export const MONEY_MODE_PREFIX = 'erp.money.mode:';
export const moneyModeKey = (countryId: string) => `${MONEY_MODE_PREFIX}${countryId}`;

export type MoneyModeClient = Pick<Prisma.TransactionClient, 'systemSetting'>;

export function parseMoneyMode(raw: string | null | undefined): MoneyMode {
  if (!raw) return 'OFF';
  try {
    const v: unknown = JSON.parse(raw);
    const mode = typeof v === 'object' && v !== null ? (v as { mode?: unknown }).mode : undefined;
    return typeof mode === 'string' && (MONEY_MODES as readonly string[]).includes(mode) ? (mode as MoneyMode) : 'OFF';
  } catch {
    return 'OFF';
  }
}

/** The country's money mode. Never throws; anything else than a clear SHADOW or ON is OFF. */
export async function moneyModeOf(client: MoneyModeClient, countryId: string | null | undefined): Promise<MoneyMode> {
  if (!countryId) return 'OFF';
  try {
    const row = await client.systemSetting.findUnique({ where: { key: moneyModeKey(countryId) }, select: { value: true } });
    return parseMoneyMode(row?.value);
  } catch {
    return 'OFF';
  }
}

/** The words of the refusal of «شغّال» while the company's link is off — the door and the writer both say them. */
export const MONEY_ON_NEEDS_LINK = 'لازم تشغّل «الربط مع الإدارة العامة» أول — بدونه ما رح يوصل أي مصروف للإدارة العامة.';

/**
 * Set a country's money mode, under the settings lock, and answer the mode it was (read under the same lock, so two writers cannot both think they changed it).
 * The only writer. ON is refused HERE, whoever calls, while the company's link switch is off: with ON no local wallet is touched, so an expense that reached no outbox
 * would be money that left nowhere. (The expense door checks the link again on every save, because the link can be turned off after.)
 */
export async function setMoneyMode(companyId: string, countryId: string, mode: MoneyMode, actorId?: string | null): Promise<MoneyMode> {
  if (!(MONEY_MODES as readonly string[]).includes(mode)) throw new Error(`not a money mode: ${String(mode)}`);
  // loaded here, like `counter-mode.ts`: readers of the mode must not pull the settings store, and with it the database client, into every file that imports them
  if (mode === 'ON') {
    const [{ db }, { erpLinkSwitch }] = await Promise.all([import('../db'), import('./switch')]);
    if (!(await erpLinkSwitch(db, companyId))) throw new Error('LINK_OFF');
  }
  const { updateSystemSetting } = await import('../system-settings');
  let was: MoneyMode = 'OFF';
  await updateSystemSetting<{ mode: MoneyMode }>(
    moneyModeKey(countryId),
    (current) => {
      was = parseMoneyMode(current ? JSON.stringify(current) : null);
      return was === mode ? current : { mode }; // the same again: written back unchanged (the audit is what is skipped)
    },
    actorId ?? null
  );
  return was;
}
