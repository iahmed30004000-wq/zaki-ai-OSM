import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from '../company-settings';
import type { db } from '../db';
import { parseVersionedDocument, versionAt, type VersionedDocument } from '../versioned-settings';
import { CENTER_SETTINGS_TODAY, validateCenterSettings, withAgentFlow, type AgentFlow, type CenterMode, type CenterSettings, type ManualSubMode } from './settings-model';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHERE A STORE'S CENTRE SETTINGS LIVE: `Company.settings.confirmationCenter = { v: 1, stores: { [storeId]: <versioned document> } }`.
 *
 * No table and no migration — the home of every other rule of the desk, one key per feature, written under the settings row lock. A KEY OF ITS OWN and not inside
 * `confirmationRule`: that document is rebuilt from its known fields on every save, so a store kept inside it would be erased by the next save of the company's
 * numbers — by this build after a mistake, or by an older build after a rollback. An older build never writes this key, and keeps it as it is.
 *
 * A store with nothing stored is today (`CENTER_SETTINGS_TODAY`). A value this build cannot read WHOLE is not today: it is reported as unreadable and is never
 * written over — it may be a newer build's. Saving one store leaves every other store's stored value byte for byte.
 *
 * NOT CACHED, ON PURPOSE: only the rules door reads it. The pull will be given a cache when it reads it (stage 2).
 * ═══════════════════════════════════════════════════════════════════════
 */

export const CONFIRMATION_CENTER_SETTINGS_KEY = 'confirmationCenter';

export type CenterDocument = VersionedDocument<CenterSettings>;

export interface StoredCenter {
  doc: CenterDocument | null;
  /** Something is stored for this store and this build cannot read it. */
  unreadable: boolean;
}

export class CenterUnreadable extends Error {
  constructor() {
    super('confirmation centre: the stored value is not readable by this build');
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const readSettings = (value: unknown): CenterSettings | null => {
  const checked = validateCenterSettings(value);
  return checked.ok ? checked.settings : null;
};

/** The stored value of the whole key → one store's document. */
export function storeCenterOf(raw: unknown, storeId: string): StoredCenter {
  if (raw === undefined || raw === null) return { doc: null, unreadable: false };
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.stores)) return { doc: null, unreadable: true };
  if (!Object.prototype.hasOwnProperty.call(raw.stores, storeId)) return { doc: null, unreadable: false };
  const doc = parseVersionedDocument(raw.stores[storeId], readSettings);
  return { doc, unreadable: doc === null };
}

/** The settings in force for this store at `nowMs`, and the change waiting for its moment. */
export function centerAt(doc: CenterDocument | null, nowMs: number) {
  return versionAt(doc, nowMs, CENTER_SETTINGS_TODAY);
}

/**
 * THE STORE'S DOCUMENT WITH ITS AGENT FLOW SET — at once, and in EVERY version it keeps (current, pending and the old ones), so
 * the flow in force cannot be moved by a pending change reaching its moment or by «رجّع». It is not a rules save: no version is
 * added, and who saved the rules and when stay as they were (the audit row holds who switched). A store with no document gets
 * one only to be turned on.
 */
export function documentWithAgentFlow(doc: CenterDocument | null, flow: AgentFlow, nowMs: number, byUserId: string): CenterDocument {
  if (!doc) {
    const now = new Date(nowMs).toISOString();
    return { v: 1, current: withAgentFlow(CENTER_SETTINGS_TODAY, flow), effectiveAt: now, savedAt: now, byUserId, previous: [] };
  }
  return { ...doc, current: withAgentFlow(doc.current, flow), previous: doc.previous.map((p) => ({ ...p, rule: withAgentFlow(p.rule, flow) })) };
}

export async function readStoreCenter(client: Client, companyId: string, storeId: string): Promise<StoredCenter> {
  const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  let all: Record<string, unknown> = {};
  try {
    all = company?.settings ? JSON.parse(company.settings) : {};
  } catch {
    return { doc: null, unreadable: true };
  }
  return storeCenterOf(all[CONFIRMATION_CENTER_SETTINGS_KEY], storeId);
}

/**
 * Change one store's document under the row lock: `next` gets it AS STORED NOW and answers the new one, or null to write nothing. Throws `CenterUnreadable`
 * rather than write over a value it cannot read.
 */
export async function changeStoreCenter(
  companyId: string,
  storeId: string,
  next: (stored: CenterDocument | null) => CenterDocument | null
): Promise<{ written: boolean; doc: CenterDocument | null }> {
  let written = false;
  const stored = await updateCompanySettings<unknown>(companyId, CONFIRMATION_CENTER_SETTINGS_KEY, (raw) => {
    const out = changedKey(raw, storeId, next);
    written = out.written;
    return out.raw;
  });
  return { written, doc: storeCenterOf(stored, storeId).doc };
}

/** One store's change on the stored value of the whole key — the one rule both writers below go through. */
function changedKey(raw: unknown, storeId: string, next: (stored: CenterDocument | null) => CenterDocument | null): { written: boolean; raw: unknown } {
  const current = storeCenterOf(raw, storeId);
  if (current.unreadable) throw new CenterUnreadable();
  const out = next(current.doc);
  if (!out) return { written: false, raw };
  const stores = isObject(raw) && isObject(raw.stores) ? raw.stores : {};
  return { written: true, raw: { v: 1, stores: { ...stores, [storeId]: out } } };
}

/**
 * THE SAME CHANGE INSIDE THE CALLER'S TRANSACTION, for a save that must write something else with it or not at all (the
 * turns and their rules, saved with the settings from the rules centre). Takes the company's settings row lock first, as
 * `updateCompanySettings` does, so the two writers queue behind each other. A settings document that is not JSON is refused
 * (`CenterUnreadable`) rather than replaced.
 */
export async function changeStoreCenterIn(
  tx: Prisma.TransactionClient,
  companyId: string,
  storeId: string,
  next: (stored: CenterDocument | null) => CenterDocument | null
): Promise<{ written: boolean; doc: CenterDocument | null }> {
  const rows = await tx.$queryRaw<{ settings: string | null }[]>`
    SELECT "settings" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
  let all: Record<string, unknown> = {};
  try {
    all = rows[0]?.settings ? JSON.parse(rows[0].settings) : {};
  } catch {
    throw new CenterUnreadable();
  }
  const out = changedKey(all[CONFIRMATION_CENTER_SETTINGS_KEY], storeId, next);
  if (out.written) {
    all[CONFIRMATION_CENTER_SETTINGS_KEY] = out.raw;
    await tx.company.update({ where: { id: companyId }, data: { settings: JSON.stringify(all) } });
  }
  return { written: out.written, doc: storeCenterOf(out.raw, storeId).doc };
}
