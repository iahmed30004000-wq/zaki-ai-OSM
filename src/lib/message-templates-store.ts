/**
 * WHERE THE COMPANY'S MESSAGE TEMPLATES ARE READ AND SAVED — the server half of message-templates.ts.
 *
 * message-templates.ts is read by browser screens (the call and WhatsApp buttons on «طلباتي»); these
 * functions touch the database, and while they lived there every such screen downloaded src/lib/db.ts and the
 * Prisma browser runtime with it — so every new table grew the agent's desk (19/11: the warehouses tipped it
 * past its ceiling). Same code, moved; the settings door is the only caller.
 *
 * F-46 (A-119): THE LIST CARRIES A VERSION. It is saved whole, so two windows that opened it used to undo each
 * other in silence: B's list, read before A added a template, replaced A's. The list itself stays where and how it
 * always was — `messageTemplates`, a bare array, so an older build still reads the store's own templates — and its
 * version sits BESIDE it, in `messageTemplatesVersion: { savedAt, byUserId }`. No old list is kept.
 *
 *  · The reader hands out the version with the list (null while the version key does not exist).
 *  · A save names the version it was built on and is refused (`StaleTemplates`, nothing written) when the stored
 *    one differs. Both keys are read and written under ONE row lock.
 *  · Before the first versioned save there is no version key: a save that names none is accepted, ONCE — it writes
 *    the version key, and from then on a save must name it. The door depends ONLY on whether the version key
 *    exists; what the list looks like never reopens it.
 *  · Each save's version is strictly later than the one it replaces, so two saves in one millisecond cannot share it.
 */
import { updateCompanySettingKeys } from './company-settings';
import { db } from './db';
import { DEFAULT_TEMPLATES, normalizeTemplate, type MessageTemplate, type RawTemplate } from './message-templates';

export const MESSAGE_TEMPLATES_KEY = 'messageTemplates';
export const MESSAGE_TEMPLATES_VERSION_KEY = 'messageTemplatesVersion';

/** The version key as it is stored. */
export interface TemplatesVersion {
  savedAt: string;
  byUserId: string | null;
}

/**
 * What a version key that cannot be read answers as its version. It still EXISTS, so the no-version door stays shut; and
 * the reader hands this word out, so a window that read it can save — and that save writes a readable version again.
 */
export const UNREADABLE_VERSION = 'unreadable';

/** What the settings door reads: the list and the version a save must name (null = no version key yet). */
export interface StoredTemplates {
  templates: MessageTemplate[];
  version: string | null;
}

/** Said to the second window (409 `STALE_VERSION`): what happened, that nothing of hers is lost, and what to do. */
export const STALE_TEMPLATES_AR =
  'حدا تاني حفظ القوالب من وقت ما فتحتها، فما انحفظ شي من تعديلك. مسودتك لسا قدامك: جيب آخر نسخة وراجعها، وبعدين احفظ.';

/** The save was built on a list that is no longer the stored one. Nothing was written. */
export class StaleTemplates extends Error {
  constructor(readonly version: string | null) {
    super('STALE_TEMPLATES');
    this.name = 'StaleTemplates';
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isMoment = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(new Date(v).getTime());

/** The stored list as main has always read it: a non-empty array, normalised on the way out; anything else is the defaults. An item that is not a template is skipped. */
export function readTemplateList(raw: unknown): MessageTemplate[] {
  if (!Array.isArray(raw)) return DEFAULT_TEMPLATES;
  const out: MessageTemplate[] = [];
  for (const t of raw) {
    if (!isObject(t) || typeof t.id !== 'string' || typeof t.body !== 'string') continue;
    out.push(normalizeTemplate({ ...(t as Omit<RawTemplate, 'id' | 'body'>), id: t.id, body: t.body }));
  }
  return out.length > 0 ? out : DEFAULT_TEMPLATES;
}

/** The version a save must name: null only when the version key does not exist. */
export function readTemplatesVersion(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  return isObject(raw) && isMoment(raw.savedAt) ? raw.savedAt : UNREADABLE_VERSION;
}

export async function storedTemplatesFor(companyId: string): Promise<StoredTemplates> {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  let all: Record<string, unknown>;
  try {
    all = company?.settings ? JSON.parse(company.settings) : {};
  } catch {
    /* a broken settings blob must not take the tracking screen down */
    return { templates: DEFAULT_TEMPLATES, version: null };
  }
  return { templates: readTemplateList(all?.[MESSAGE_TEMPLATES_KEY]), version: readTemplatesVersion(all?.[MESSAGE_TEMPLATES_VERSION_KEY]) };
}

/**
 * THE TWO KEYS AFTER A SAVE of `templates` built on `version`, decided on the stored version key (the door calls it under the
 * row lock). Throws `StaleTemplates` when `version` is not the stored one.
 */
export function templatesAfterSave(
  storedVersion: unknown,
  change: { templates: MessageTemplate[]; version: string | null; byUserId: string | null },
  nowMs: number
): { templates: MessageTemplate[]; version: TemplatesVersion } {
  const current = readTemplatesVersion(storedVersion);
  if ((change.version ?? null) !== current) throw new StaleTemplates(current);
  const lastMs = current && current !== UNREADABLE_VERSION ? new Date(current).getTime() : Number.NEGATIVE_INFINITY;
  const at = Math.max(nowMs, lastMs + 1);
  return { templates: change.templates, version: { savedAt: new Date(at).toISOString(), byUserId: change.byUserId } };
}

export async function saveTemplates(
  companyId: string,
  templates: MessageTemplate[],
  built: { version: string | null; byUserId: string | null }
): Promise<StoredTemplates> {
  // Only these two keys, under a row lock — never the whole document from a read that another save may already have
  // overtaken. A stale save throws inside the lock, so the transaction writes nothing.
  const saved = await updateCompanySettingKeys(companyId, [MESSAGE_TEMPLATES_KEY, MESSAGE_TEMPLATES_VERSION_KEY], (stored) => {
    const next = templatesAfterSave(stored[MESSAGE_TEMPLATES_VERSION_KEY], { templates, version: built.version, byUserId: built.byUserId }, Date.now());
    return { [MESSAGE_TEMPLATES_KEY]: next.templates, [MESSAGE_TEMPLATES_VERSION_KEY]: next.version };
  });
  return { templates, version: (saved[MESSAGE_TEMPLATES_VERSION_KEY] as TemplatesVersion).savedAt };
}
