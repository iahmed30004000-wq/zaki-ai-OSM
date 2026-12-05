import { V1_CODE, V1Fault } from './door';
import { isoWithOffset } from './shape';
import { readStoreFacts, readOrdersAndDelivery, readRegistry } from './command-orders';
import { readConfirmationDaily } from './command-people';
import { readFinance, readOps, readStock } from './command-money';

/**
 * THE SNAPSHOT ZAKI COMMAND READS — `GET /api/v1/command/snapshot?from=YYYY-MM-DD&to=YYYY-MM-DD`.
 *
 * Zaki Command (مركز القيادة) is a sibling system that reads the aggregates of every Zaki system and decides nothing here. This is
 * the OMS's whole answer to it: one read-only envelope, `{ system, version, generated_at, range, data }`, and nothing more.
 *
 * ── WHAT IT NEVER CARRIES ──
 *
 * No customer name, phone or address, no order id or number, no user name or id: counts, money, days and opaque references only.
 * `agent_ref` is a hash of a staff id, never a name. The readers select columns by name and none of them selects a customer, a
 * person or an order id; `the-command-door.test.ts` walks the answer for any key that could be one.
 *
 * ── AND IT DEFINES NOTHING OF ITS OWN ──
 *
 * Every figure is the one an OMS screen already prints, read through the same shared definition (`order-state.ts`'s statuses,
 * `delivered-revenue.ts`'s revenue, `expense-scope.ts`'s expenses, `walletBalance`, the tracking list's lateness, the returns desk's
 * «not received yet»). The mapping from each block to its screen is in `docs/ops/COMMAND-DOOR.md`. What the OMS does not record is
 * returned as what exists (an empty list, a `null`) and said there — never filled in.
 *
 * ── BOUNDED ──
 *
 * `from` and `to` are required, both real days, `to` not before `from`, and at most {@link COMMAND_MAX_DAYS} days between them
 * (both ends counted). A range is the store's own days, cut in the clock of each store's country.
 */

export const COMMAND_MAX_DAYS = 100;

const DAY_MS = 86_400_000;

const fault = (message: string, field: string, extra: Record<string, unknown> = {}) =>
  new V1Fault(400, V1_CODE.VALIDATION_FAILED, message, { field, ...extra });

/** `YYYY-MM-DD` that is a real calendar day. The day is returned as written, because the stores' clocks cut it, not this function. */
function readDay(raw: string | null, field: string): string {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw fault(`${field} must be a date written YYYY-MM-DD`, field);
  const at = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== raw) throw fault(`${field} is not a real day`, field);
  return raw;
}

export interface CommandRange {
  from: string;
  to: string;
}

/** The range asked for, or the refusal that names the field. */
export function readCommandRange(fromRaw: string | null, toRaw: string | null): CommandRange {
  const from = readDay(fromRaw, 'from');
  const to = readDay(toRaw, 'to');
  const span = (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS;
  if (span < 0) throw fault('to is before from', 'to');
  if (span + 1 > COMMAND_MAX_DAYS) {
    throw fault(`The range may span at most ${COMMAND_MAX_DAYS} days`, 'to', { max_days: COMMAND_MAX_DAYS });
  }
  return { from, to };
}

/** The envelope's literal head. A new field at this level would be v2 — the same rule the app events keep. */
export const COMMAND_SYSTEM = 'oms';
export const COMMAND_VERSION = 'v1';

/**
 * THE ANSWER. The company is the token's — it is handed in, never read from the request — and the clock is a parameter so a test
 * can fix it.
 */
export async function readCommandSnapshot(scope: { companyId: string; range: CommandRange; now: Date }) {
  const { companyId, range, now } = scope;

  const stores = await readStoreFacts(companyId);
  const [registry, orders, confirmation, finance, stock, ops] = await Promise.all([
    readRegistry(companyId, stores),
    readOrdersAndDelivery(companyId, stores, range),
    readConfirmationDaily(companyId, stores, range),
    readFinance(companyId, stores, range, now),
    readStock(companyId, stores, now),
    readOps(companyId, now),
  ]);

  return {
    system: COMMAND_SYSTEM,
    version: COMMAND_VERSION,
    generated_at: isoWithOffset(now, 'UTC'),
    range: { from: range.from, to: range.to },
    data: {
      registry,
      orders_daily: orders.ordersDaily,
      confirmation_daily: confirmation,
      delivery: orders.delivery,
      finance,
      stock,
      ops,
    },
  };
}
