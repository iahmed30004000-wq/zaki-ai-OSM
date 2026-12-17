/**
 * WHERE THE COMPANY'S MESSAGE TEMPLATES ARE READ AND SAVED — the server half of message-templates.ts.
 *
 * message-templates.ts is read by browser screens (the call and WhatsApp buttons on «طلباتي»); these two
 * functions touch the database, and while they lived there every such screen downloaded src/lib/db.ts and the
 * Prisma browser runtime with it — so every new table grew the agent's desk (19/11: the warehouses tipped it
 * past its ceiling). Same code, moved; the settings door is the only caller.
 *
 * F-46 (A-119): THE LIST CARRIES A VERSION. It is saved whole, so two windows that opened it used to undo each
 * other in silence: B's list, read before A added a template, replaced A's. The key is now the same document
 * «أرقام القاعدة» and the confirmation centre keep (`versioned-settings.ts`):
 *
 *   { v: 1, current: MessageTemplate[], effectiveAt, savedAt, byUserId, previous: [...] }
 *
 * Its `savedAt` is the version. The reader hands it out with the list; a save names the version it was built on
 * and is refused (`StaleTemplates`, nothing written) when the stored one moved. A list stored before this change
 * (a bare array) has no version: a save that names none is accepted, ONCE — it writes the first document, and
 * from then on a save must name the version. A template has no start moment, so `effectiveAt` is the save's own
 * moment and the reader always reads `current`. The list a save replaced is kept in `previous` (the newest
 * `KEEP_TEMPLATE_VERSIONS`), so a lost list can still be found by hand.
 */
import { updateCompanySettings } from './company-settings';
import { db } from './db';
import { DEFAULT_TEMPLATES, normalizeTemplate, type MessageTemplate, type RawTemplate } from './message-templates';
import { parseVersionedDocument, versionedAfterSave, type VersionedDocument } from './versioned-settings';

export const MESSAGE_TEMPLATES_KEY = 'messageTemplates';

/**
 * How many replaced lists the document keeps. Fewer than `KEEP_VERSIONS`: the whole list is copied each time, and the
 * company's settings are read on many screens — three are enough to find a list somebody overwrote.
 */
export const KEEP_TEMPLATE_VERSIONS = 3;

export type TemplatesDocument = VersionedDocument<MessageTemplate[]>;

/** What the settings door reads: the list and the version a save must name (null = not versioned yet). */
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

/** A stored list, or null when it is not one (an item without an id or a body makes the whole list unreadable). */
function readList(raw: unknown): MessageTemplate[] | null {
  if (!Array.isArray(raw)) return null;
  const out: MessageTemplate[] = [];
  for (const t of raw) {
    if (!isObject(t) || typeof t.id !== 'string' || typeof t.body !== 'string') return null;
    out.push(normalizeTemplate({ ...(t as Omit<RawTemplate, 'id' | 'body'>), id: t.id, body: t.body }));
  }
  return out;
}

/** The value stored under the key, as the door reads it. An empty list reads as the defaults, as it always has. */
export function readStoredTemplates(raw: unknown): StoredTemplates & { doc: TemplatesDocument | null } {
  const doc = parseVersionedDocument(raw, readList);
  if (doc) return { templates: doc.current.length > 0 ? doc.current : DEFAULT_TEMPLATES, version: doc.savedAt, doc };
  // Before F-46 the key held the bare list, normalised on the way out.
  const legacy = Array.isArray(raw) ? readList(raw) : null;
  return { templates: legacy && legacy.length > 0 ? legacy : DEFAULT_TEMPLATES, version: null, doc: null };
}

export async function storedTemplatesFor(companyId: string): Promise<StoredTemplates> {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  try {
    const { templates, version } = readStoredTemplates((company?.settings ? JSON.parse(company.settings) : {})[MESSAGE_TEMPLATES_KEY]);
    return { templates, version };
  } catch {
    /* a broken settings blob must not take the tracking screen down */
    return { templates: DEFAULT_TEMPLATES, version: null };
  }
}

/**
 * THE DOCUMENT AFTER A SAVE of `templates`, built on `version`, decided on the value stored at that moment (the door
 * calls it under the row lock). Throws `StaleTemplates` when `version` is not the stored one — a missing version is
 * the stored one only while nothing versioned was ever saved. The new version is strictly later than the old one, so
 * two saves in one millisecond cannot share it.
 */
export function templatesAfterSave(
  raw: unknown,
  change: { templates: MessageTemplate[]; version: string | null; byUserId: string | null },
  nowMs: number
): TemplatesDocument {
  const stored = readStoredTemplates(raw);
  if ((change.version ?? null) !== stored.version) throw new StaleTemplates(stored.version);
  const at = stored.doc ? Math.max(nowMs, new Date(stored.doc.savedAt).getTime() + 1) : nowMs;
  // The first document keeps what was in force before it (the bare list, or the defaults) as its oldest version.
  const next = versionedAfterSave(stored.doc, { rule: change.templates, effectiveAt: new Date(at), byUserId: change.byUserId }, at, stored.templates);
  return { ...next, previous: next.previous.slice(0, KEEP_TEMPLATE_VERSIONS) };
}

export async function saveTemplates(
  companyId: string,
  templates: MessageTemplate[],
  built: { version: string | null; byUserId: string | null }
): Promise<StoredTemplates> {
  // Only this key, under a row lock — never the whole document from a read
  // that another save may already have overtaken. A stale save throws inside
  // the lock, so the transaction writes nothing.
  const doc = await updateCompanySettings<unknown>(companyId, MESSAGE_TEMPLATES_KEY, (raw) =>
    templatesAfterSave(raw, { templates, version: built.version, byUserId: built.byUserId }, Date.now())
  );
  return { templates, version: (doc as TemplatesDocument).savedAt };
}
