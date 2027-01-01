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

/**
 * THE GATE — «is ANY country in SHADOW?», remembered by the process for a few seconds.
 *
 * Every order write that could touch a counter (reserve, release, label, delivery, return) first asks which country the order is in and what that country's switch says: 3 statements,
 * paid by every order in every country, to learn «OFF». With the whole company OFF (today, and the default) the answer to the cheaper question «does any country shadow?» is «no» for
 * everybody, so it is asked once per `GATE_TTL_MS` per process and every order write after it pays nothing. A switch turned from the settings screen forgets the answer at once in that
 * process (`forgetShadowGate`); another instance learns it within the TTL — the price of a country going SHADOW (or back to OFF) a few seconds «late». In tests the gate is off (TTL 0:
 * every call asks, as before) unless a test turns it on with `setShadowGateTtl`.
 */
export const GATE_TTL_MS = 5_000;
let gateTtl = process.env.NODE_ENV === 'test' ? 0 : GATE_TTL_MS;
let gate: { at: number; on: boolean } | null = null;
let generation = 0; // bumped when the answer is forgotten: an answer read BEFORE that must not be remembered AFTER it
export function setShadowGateTtl(ms: number): void {
  gateTtl = Math.max(0, Math.floor(ms));
  gate = null;
  generation++;
}
export const shadowGateTtl = (): number => gateTtl;
/** The remembered answer, or null when there is none (the gate is off, or the answer is older than the TTL). */
export function shadowGateAnswer(now = Date.now()): boolean | null {
  return gateTtl > 0 && gate !== null && now - gate.at < gateTtl ? gate.on : null;
}
/** What `rememberShadowGate` needs to know a forget did not happen while the settings were being read: take it BEFORE the read. */
export const shadowGateGeneration = (): number => generation;
export function rememberShadowGate(on: boolean, readAt: number = generation, now = Date.now()): void {
  if (gateTtl > 0 && readAt === generation) gate = { at: now, on };
}
export function forgetShadowGate(): void {
  gate = null;
  generation++;
}

/**
 * Set a country's mode, under the settings lock, and say who did; answers the mode it was (read under the same lock, so two writers cannot both think they changed it).
 * The only writer: the owner's settings screen (`switches.ts`, S26c-5) and the emergency script call it. ON is refused HERE, whoever calls, until the country's opening count is done
 * (`opening-count.ts`). This process forgets the gate at once; every other process learns within `GATE_TTL_MS` — so a baseline or a compare after a flip is taken at least two TTLs later
 * (BACKLOG ERP-S26c-10). (When S27 gives ON a behaviour of its own, the gate and `shadowOrdersOf` must count ON too.)
 */
export async function setCounterMode(countryId: string, mode: CounterMode, actorId?: string | null): Promise<CounterMode> {
  if (!(COUNTER_MODES as readonly string[]).includes(mode)) throw new Error(`not a counter mode: ${String(mode)}`);
  // loaded here: the reservers read the mode (`shadow.ts`) and must not pull the settings store, and with it the database client, into every file that imports them
  if (mode === 'ON' && !(await (await import('./opening-count')).openingCountDone(countryId))) throw new Error('OPENING_COUNT_PENDING');
  // SHADOW from OFF is refused HERE too, whoever calls, until «جهّز العدّاد» has filled the country's counters (`counter-prepared.ts`, STK-48). A country already in SHADOW or ON is not
  // locked out: the check is made on the mode read UNDER the settings lock, so two writers cannot slip past it.
  let prepared = true;
  if (mode === 'SHADOW') {
    const [{ counterPreparedOf }, { db }] = await Promise.all([import('./counter-prepared'), import('../db')]);
    prepared = (await counterPreparedOf(db, countryId)) !== null;
  }
  const { updateSystemSetting } = await import('../system-settings');
  let was: CounterMode = 'OFF';
  await updateSystemSetting<{ mode: CounterMode }>(
    counterModeKey(countryId),
    (current) => {
      was = parseMode(current ? JSON.stringify(current) : null);
      if (mode === 'SHADOW' && was === 'OFF' && !prepared) throw new Error('COUNTER_NOT_PREPARED'); // throws inside the lock's transaction: nothing is written
      return was === mode ? current : { mode }; // the same again: written back unchanged (the audit is what is skipped)
    },
    actorId ?? null
  );
  forgetShadowGate(); // this process learns it now; the others within the TTL
  if (mode === 'OFF' && was !== 'OFF') {
    // back to OFF: the counters stop following the shelves, so the «prepared» mark no longer holds — voided (kept for the record), a later SHADOW needs a new press
    const { counterPreparedKey } = await import('./counter-prepared');
    await updateSystemSetting<Record<string, unknown>>(counterPreparedKey(countryId), (current) => (current && !current.voidedAt ? { ...current, voidedAt: new Date().toISOString() } : current), actorId ?? null);
    // nobody watches the country now, so its clean days end
    await (await import('./counter-watch')).endCounterWatch(countryId, actorId);
  }
  return was;
}
