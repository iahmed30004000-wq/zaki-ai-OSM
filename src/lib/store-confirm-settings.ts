import { db } from './db';
import { updateCompanySettings } from './company-settings';
import { DEFAULT_REQUIRED, parseRequired, type RequiredField } from './required-before-confirm';
import { parseStoredAreaList, type ListedArea } from './area-list';

/**
 * WHERE A STORE'S «لازم قبل التأكيد» AND «قايمة المناطق» LIVE: `Company.settings.requiredBeforeConfirm` and `Company.settings.areaLists`, each a map keyed by the store's id.
 * No column and no migration (the settings document is the company's; `updateCompanySettings` changes one key under a row lock).
 *
 * A missing key, a broken document and a read that FAILS all answer today's behaviour — `DEFAULT_REQUIRED` and «no list» — so an error can only keep a door as strict as it
 * already was, never loosen or tighten it by accident.
 */

export const REQUIRED_SETTINGS_KEY = 'requiredBeforeConfirm';
export const AREA_LISTS_KEY = 'areaLists';

type ByStore<T> = Record<string, T>;

async function readSettings(companyId: string): Promise<Record<string, unknown>> {
  try {
    const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    return company?.settings ? (JSON.parse(company.settings) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The store's own saved value, or undefined when its owner never wrote one. */
function ownRequired(settings: Record<string, unknown>, storeId: string): unknown {
  const map = settings[REQUIRED_SETTINGS_KEY];
  return map && typeof map === 'object' ? (map as ByStore<unknown>)[storeId] : undefined;
}

export function requiredOf(settings: Record<string, unknown>, storeId: string): RequiredField[] {
  const own = ownRequired(settings, storeId);
  return own === undefined ? [...DEFAULT_REQUIRED] : parseRequired(own);
}

export function areaListOf(settings: Record<string, unknown>, storeId: string): ListedArea[] {
  const map = settings[AREA_LISTS_KEY];
  return parseStoredAreaList(map && typeof map === 'object' ? (map as ByStore<unknown>)[storeId] : undefined);
}

/** The fields this store wants before «أكّدت» (the default when it never wrote a list). */
export async function requiredForStore(companyId: string, storeId: string): Promise<RequiredField[]> {
  return requiredOf(await readSettings(companyId), storeId);
}

/** The list and whether the owner wrote it (read in one go for a door). */
export async function readStoreConfirm(companyId: string, storeId: string): Promise<{ required: RequiredField[]; explicit: boolean }> {
  const settings = await readSettings(companyId);
  return { required: requiredOf(settings, storeId), explicit: ownRequired(settings, storeId) !== undefined };
}

export async function areaListForStore(companyId: string, storeId: string): Promise<ListedArea[]> {
  return areaListOf(await readSettings(companyId), storeId);
}

export async function saveRequiredForStore(companyId: string, storeId: string, fields: RequiredField[]): Promise<RequiredField[]> {
  await updateCompanySettings<ByStore<RequiredField[]>>(companyId, REQUIRED_SETTINGS_KEY, (cur) => ({ ...(cur ?? {}), [storeId]: fields }));
  return fields;
}

/** An empty list removes the store's entry (back to «free text»). */
export async function saveAreaListForStore(companyId: string, storeId: string, entries: ListedArea[]): Promise<ListedArea[]> {
  await updateCompanySettings<ByStore<ListedArea[]>>(companyId, AREA_LISTS_KEY, (cur) => {
    const next = { ...(cur ?? {}) };
    if (entries.length === 0) delete next[storeId];
    else next[storeId] = entries;
    return Object.keys(next).length ? next : undefined;
  });
  return entries;
}
