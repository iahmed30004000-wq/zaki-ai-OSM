import type { Prisma } from '@prisma/client';
import { updateSystemSetting } from '../system-settings';

/**
 * THE LINK'S MASTER SWITCH — one row of `system_settings` per company, OFF unless it says otherwise.
 *
 * `erp.link:<companyId>` holds `{"on":true}` while the owner wants the order system to write facts for the «الإدارة العامة» app into its
 * outbox. Anything else is off: no row, a row that is not JSON, `{"on":"yes"}`, a table that is not there yet, a database that
 * cannot be read. «Unreadable = off» is the safe direction — a switch that cannot be read must not start writing.
 *
 * It is a per-company key and not a country switch: the country switches of the counter swap (`erp.counter.mode`, S24) come later and are a different thing.
 */
export const ERP_LINK_PREFIX = 'erp.link:';
export const erpLinkKey = (companyId: string) => `${ERP_LINK_PREFIX}${companyId}`;

/** What the switch needs of a database client — a transaction or the root client, whichever the caller holds. */
export type SwitchClient = Pick<Prisma.TransactionClient, 'systemSetting'>;

export function isOn(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === 'object' && v !== null && (v as { on?: unknown }).on === true;
  } catch {
    return false;
  }
}

/** Is the link on for this company? Never throws. */
export async function erpLinkSwitch(client: SwitchClient, companyId: string): Promise<boolean> {
  if (!companyId) return false;
  try {
    const row = await client.systemSetting.findUnique({ where: { key: erpLinkKey(companyId) }, select: { value: true } });
    return isOn(row?.value);
  } catch {
    return false;
  }
}

/** Turn it on or off, under the settings lock, and say who did. The only writer. */
export async function setErpLinkSwitch(companyId: string, on: boolean, actorId?: string | null): Promise<void> {
  await updateSystemSetting<{ on: boolean }>(erpLinkKey(companyId), () => ({ on }), actorId ?? null);
}
