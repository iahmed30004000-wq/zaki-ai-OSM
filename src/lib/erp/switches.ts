import { db } from '../db';
import { logAudit } from '../audit';
import { COUNTER_MODES, counterModeKey, parseMode, setCounterMode, type CounterMode } from './counter-mode';
import { openingCountDone, OPENING_COUNT_REASON } from './opening-count';
import { erpLinkSwitch, setErpLinkSwitch } from './switch';

/**
 * THE TWO SWITCHES OF THE LINK TO «الإدارة العامة», SET FROM INSIDE THE SITE (owner's standing rule: no link or switch is ever set by a server command; the scripts stay for emergencies).
 *
 *   · `erp.link:<companyId>` — whether this company's order system writes its facts for the ERP (per company);
 *   · `erp.counter.mode:<countryId>` — whether a country's stock counter is OFF, watched beside the old logic (SHADOW), or deciding (ON).
 *
 * Every change is audited (who, what, from what to what — the «what it was» is read under the settings lock by the writer itself) and nothing here changes an order, a stock or a figure. ON is
 * refused until the country's opening count is done (`opening-count.ts`): the door refuses it, and `setCounterMode` refuses it again for any other caller. A country is always a country OF THIS
 * COMPANY: another company's id is «not found», never changed. (`logAudit` never throws: a failed audit write does not undo the change — the card does not promise otherwise.)
 */
export type SwitchError = { ok: false; status: number; code: string; error: string };

export interface SwitchesView {
  link: boolean;
  countries: { id: string; name: string; mode: CounterMode; onAllowed: boolean; onReason: string | null }[];
}

export async function readSwitches(companyId: string): Promise<SwitchesView> {
  const countries = await db.country.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const rows = countries.length
    ? await db.systemSetting.findMany({ where: { key: { in: countries.map((c) => counterModeKey(c.id)) } }, select: { key: true, value: true } })
    : [];
  const modeOf = new Map(rows.map((r) => [r.key, parseMode(r.value)]));
  const out: SwitchesView['countries'] = [];
  for (const c of countries) {
    const done = await openingCountDone(c.id);
    out.push({ id: c.id, name: c.name, mode: modeOf.get(counterModeKey(c.id)) ?? 'OFF', onAllowed: done, onReason: done ? null : OPENING_COUNT_REASON });
  }
  return { link: await erpLinkSwitch(db, companyId), countries: out };
}

export async function changeLink(companyId: string, actorId: string, on: boolean): Promise<{ ok: true; view: SwitchesView } | SwitchError> {
  const was = await setErpLinkSwitch(companyId, on, actorId);
  if (was !== on) await logAudit({ companyId, userId: actorId, action: 'ERP_LINK_SWITCH', entity: 'Company', entityId: companyId, previousData: { on: was }, newData: { on } });
  return { ok: true, view: await readSwitches(companyId) };
}

export async function changeCountryMode(companyId: string, actorId: string, countryId: string, mode: string): Promise<{ ok: true; view: SwitchesView } | SwitchError> {
  if (!(COUNTER_MODES as readonly string[]).includes(mode)) return { ok: false, status: 400, code: 'BAD_MODE', error: 'وضع غير معروف.' };
  const country = await db.country.findFirst({ where: { id: countryId, companyId }, select: { id: true } });
  if (!country) return { ok: false, status: 404, code: 'NOT_FOUND', error: 'ما لقينا هالبلد.' };
  if (mode === 'ON' && !(await openingCountDone(countryId))) return { ok: false, status: 409, code: 'OPENING_COUNT_PENDING', error: `«شغّال» ${OPENING_COUNT_REASON}` };
  const was = await setCounterMode(countryId, mode as CounterMode, actorId);
  if (was !== mode) await logAudit({ companyId, userId: actorId, action: 'ERP_COUNTER_MODE', entity: 'Country', entityId: countryId, previousData: { mode: was }, newData: { mode } });
  return { ok: true, view: await readSwitches(companyId) };
}
