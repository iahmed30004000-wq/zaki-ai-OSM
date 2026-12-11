import type { Prisma } from '@prisma/client';

/**
 * THE COUNTRY SWITCH OF THE COUNTER SWAP — `erp.counter.mode:<countryId>` (02 §3, build plan «Phase 7»).
 *
 *   OFF     today: the batches decide, nothing is written to the counters (the default, and what anything unreadable means)
 *   SHADOW  today still decides; the counters and the events are written beside it (S26)
 *   ON      the counter decides (S27)
 *
 * A country moves as a whole, because a counter is shared by every store that draws on its warehouses. S24 only READS the switch (nothing writes a counter yet) and
 * offers the one writer for the day a step needs it; turning it is the owner's act on the test copy first, on live only on launch day.
 * «Unreadable = OFF», the same safe direction as `switch.ts`: a switch that cannot be read must not start writing counters.
 */
export const COUNTER_MODES = ['OFF', 'SHADOW', 'ON'] as const;
export type CounterMode = (typeof COUNTER_MODES)[number];

export const COUNTER_MODE_PREFIX = 'erp.counter.mode:';
export const counterModeKey = (countryId: string) => `${COUNTER_MODE_PREFIX}${countryId}`;

export type ModeClient = Pick<Prisma.TransactionClient, 'systemSetting'>;

export function parseMode(raw: string | null | undefined): CounterMode {
  if (!raw) return 'OFF';
  try {
    const v: unknown = JSON.parse(raw);
    const mode = typeof v === 'object' && v !== null ? (v as { mode?: unknown }).mode : undefined;
    return typeof mode === 'string' && (COUNTER_MODES as readonly string[]).includes(mode) ? (mode as CounterMode) : 'OFF';
  } catch {
    return 'OFF';
  }
}

/** The country's mode. Never throws; anything else than a clear SHADOW or ON is OFF. */
export async function counterModeOf(client: ModeClient, countryId: string): Promise<CounterMode> {
  if (!countryId) return 'OFF';
  try {
    const row = await client.systemSetting.findUnique({ where: { key: counterModeKey(countryId) }, select: { value: true } });
    return parseMode(row?.value);
  } catch {
    return 'OFF';
  }
}

/** Set a country's mode, under the settings lock, and say who did. The only writer — and nothing calls it yet. */
export async function setCounterMode(countryId: string, mode: CounterMode, actorId?: string | null): Promise<void> {
  if (!(COUNTER_MODES as readonly string[]).includes(mode)) throw new Error(`not a counter mode: ${String(mode)}`);
  // loaded here: the reservers read the mode (`shadow.ts`) and must not pull the settings store, and with it the database client, into every file that imports them
  const { updateSystemSetting } = await import('../system-settings');
  await updateSystemSetting<{ mode: CounterMode }>(counterModeKey(countryId), () => ({ mode }), actorId ?? null);
}
