import { db } from '../db';
import { logAudit } from '../audit';
import { COUNTER_MODES, counterModeKey, parseMode, setCounterMode, type CounterMode } from './counter-mode';
import { openingCountDone, OPENING_COUNT_REASON } from './opening-count';
import { erpLinkSwitch, setErpLinkSwitch } from './switch';
import { APPROVAL_NO_RECEIPT_NEEDS_LINK, approvalWithoutReceiptSwitch, setApprovalWithoutReceipt } from './approval-without-receipt';
import { MONEY_MODES, MONEY_ON_NEEDS_LINK, moneyModeKey, parseMoneyMode, setMoneyMode, type MoneyMode } from './money-mode';
import { COUNTER_NOT_PREPARED, counterPreparedKey, parsePrepared, SHADOW_NEEDS_PREP_REASON } from './counter-prepared';

/**
 * THE TWO SWITCHES OF THE LINK TO «الإدارة العامة», SET FROM INSIDE THE SITE (owner's standing rule: no link or switch is ever set by a server command; the scripts stay for emergencies).
 *
 *   · `erp.link:<companyId>` — whether this company's order system writes its facts for the ERP (per company);
 *   · `erp.counter.mode:<countryId>` — whether a country's stock counter is OFF, watched beside the old logic (SHADOW), or deciding (ON);
 *   · `erp.money.mode:<countryId>` — whether a country's money (a store's expenses, for now) is OFF, announced beside the old books (SHADOW), or only in the ERP wallet (ON; S29).
 *
 * Every change is audited (who, what, from what to what — the «what it was» is read under the settings lock by the writer itself) and nothing here changes an order, a stock or a figure. ON is
 * refused until the country's opening count is done (`opening-count.ts`): the door refuses it, and `setCounterMode` refuses it again for any other caller. SHADOW from OFF is refused the same
 * way until the country's counters were prepared from the site («جهّز العدّاد», `counter-prep.ts`, STK-48); a country already in SHADOW/ON keeps working. A country is always a country OF THIS
 * COMPANY: another company's id is «not found», never changed. The money mode's ON is also refused while the company's link switch is off (`MONEY_ON_NEEDS_LINK`). (`logAudit` never throws: a failed audit write does not undo the change — the card does not promise otherwise.)
 */
export type SwitchError = { ok: false; status: number; code: string; error: string };

export interface SwitchesView {
  link: boolean;
  /** «اعتماد الكشف بلا إيصال» (the owner's order of 2/1/2027): off unless turned on; turning it ON is refused while the link is off. */
  approvalWithoutReceipt: boolean;
  countries: {
    id: string;
    name: string;
    mode: CounterMode;
    onAllowed: boolean;
    onReason: string | null;
    /** The money mode (S29): OFF unless the owner chose otherwise. */
    moneyMode: MoneyMode;
    moneyOnAllowed: boolean;
    moneyOnReason: string | null;
    /** «مراقبة» (SHADOW) may be chosen: the country was prepared («جهّز العدّاد»), or it is already SHADOW/ON (never locked out). */
    shadowAllowed: boolean;
    shadowReason: string | null;
    /** When the counters were prepared, and by whom (a name, never more); null = not yet. */
    prepared: { at: string; by: string | null } | null;
  }[];
}

export async function readSwitches(companyId: string): Promise<SwitchesView> {
  const countries = await db.country.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const rows = countries.length
    ? await db.systemSetting.findMany({
        where: { key: { in: countries.flatMap((c) => [counterModeKey(c.id), moneyModeKey(c.id), counterPreparedKey(c.id)]) } },
        select: { key: true, value: true },
      })
    : [];
  const modeOf = new Map(rows.map((r) => [r.key, parseMode(r.value)]));
  const moneyOf = new Map(rows.map((r) => [r.key, parseMoneyMode(r.value)]));
  const preparedOf = new Map(rows.map((r) => [r.key, parsePrepared(r.value)]));
  const byIds = [...new Set([...preparedOf.values()].map((m) => m?.byId).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (byIds.length) {
    try {
      for (const u of await db.user.findMany({ where: { id: { in: byIds } }, select: { id: true, name: true } })) names.set(u.id, u.name);
    } catch {
      // a name is a courtesy: without it the card shows only the date
    }
  }
  const link = await erpLinkSwitch(db, companyId);
  const approvalWithoutReceipt = await approvalWithoutReceiptSwitch(db, companyId);
  const out: SwitchesView['countries'] = [];
  for (const c of countries) {
    const done = await openingCountDone(c.id);
    const mode = modeOf.get(counterModeKey(c.id)) ?? 'OFF';
    const mark = preparedOf.get(counterPreparedKey(c.id)) ?? null;
    const shadowAllowed = mode !== 'OFF' || mark !== null;
    out.push({
      id: c.id,
      name: c.name,
      mode,
      onAllowed: done,
      onReason: done ? null : OPENING_COUNT_REASON,
      moneyMode: moneyOf.get(moneyModeKey(c.id)) ?? 'OFF',
      moneyOnAllowed: link,
      moneyOnReason: link ? null : MONEY_ON_NEEDS_LINK,
      shadowAllowed,
      shadowReason: shadowAllowed ? null : SHADOW_NEEDS_PREP_REASON,
      prepared: mark ? { at: mark.at, by: (mark.byId && names.get(mark.byId)) || null } : null,
    });
  }
  return { link, approvalWithoutReceipt, countries: out };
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
  const notPrepared: SwitchError = { ok: false, status: 409, code: COUNTER_NOT_PREPARED, error: `«مراقبة» ${SHADOW_NEEDS_PREP_REASON}` };
  if (mode === 'SHADOW') {
    // the door's own answer; `setCounterMode` asks again under the settings lock for any other caller
    const [now, mark] = await Promise.all([
      db.systemSetting.findUnique({ where: { key: counterModeKey(countryId) }, select: { value: true } }),
      db.systemSetting.findUnique({ where: { key: counterPreparedKey(countryId) }, select: { value: true } }),
    ]);
    if (parseMode(now?.value) === 'OFF' && !parsePrepared(mark?.value)) return notPrepared;
  }
  let was: CounterMode;
  try {
    was = await setCounterMode(countryId, mode as CounterMode, actorId);
  } catch (e) {
    if ((e as Error)?.message === COUNTER_NOT_PREPARED) return notPrepared;
    throw e;
  }
  if (was !== mode) await logAudit({ companyId, userId: actorId, action: 'ERP_COUNTER_MODE', entity: 'Country', entityId: countryId, previousData: { mode: was }, newData: { mode } });
  return { ok: true, view: await readSwitches(companyId) };
}

/** The money mode of a country (S29). ON is refused with a plain sentence while the company's link is off; every real change is audited (`ERP_MONEY_MODE`). */
export async function changeMoneyMode(companyId: string, actorId: string, countryId: string, mode: string): Promise<{ ok: true; view: SwitchesView } | SwitchError> {
  if (!(MONEY_MODES as readonly string[]).includes(mode)) return { ok: false, status: 400, code: 'BAD_MODE', error: 'وضع غير معروف.' };
  const country = await db.country.findFirst({ where: { id: countryId, companyId }, select: { id: true } });
  if (!country) return { ok: false, status: 404, code: 'NOT_FOUND', error: 'ما لقينا هالبلد.' };
  if (mode === 'ON' && !(await erpLinkSwitch(db, companyId))) return { ok: false, status: 409, code: 'LINK_OFF', error: MONEY_ON_NEEDS_LINK };
  let was: MoneyMode;
  try {
    was = await setMoneyMode(companyId, countryId, mode as MoneyMode, actorId);
  } catch (e) {
    if ((e as Error)?.message === 'LINK_OFF') return { ok: false, status: 409, code: 'LINK_OFF', error: MONEY_ON_NEEDS_LINK };
    throw e;
  }
  if (was !== mode) await logAudit({ companyId, userId: actorId, action: 'ERP_MONEY_MODE', entity: 'Country', entityId: countryId, previousData: { mode: was }, newData: { mode } });
  return { ok: true, view: await readSwitches(companyId) };
}

/** «اعتماد الكشف بلا إيصال» — the company's switch. ON is refused (409, LINK_OFF) while the link is off; every real change is audited (`ERP_APPROVAL_NO_RECEIPT_SWITCH`). Nothing is written to any statement by it. */
export async function changeApprovalWithoutReceipt(companyId: string, actorId: string, on: boolean): Promise<{ ok: true; view: SwitchesView } | SwitchError> {
  if (on && !(await erpLinkSwitch(db, companyId))) return { ok: false, status: 409, code: 'LINK_OFF', error: APPROVAL_NO_RECEIPT_NEEDS_LINK };
  const was = await setApprovalWithoutReceipt(companyId, on, actorId);
  if (was !== on) await logAudit({ companyId, userId: actorId, action: 'ERP_APPROVAL_NO_RECEIPT_SWITCH', entity: 'Company', entityId: companyId, previousData: { on: was }, newData: { on } });
  return { ok: true, view: await readSwitches(companyId) };
}
