import { sanitizePanels, sanitizeViewport, type Layout } from '../../model/view-state';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PRO EDITOR'S WORKSPACES (RE4a; pure TypeScript, nothing reads it yet): saved layouts — which panels are open, in what order and how big, and the last
 * viewport — as ONE versioned JSON document kept through an injected `WorkspaceStorage` (the screen passes `localStorage` later). No migration, no database,
 * no server: it is the browser's own preference.
 *
 * Reading never throws and never trusts: a storage that refuses, a payload that is not JSON, not an object, or of a version this build does not know falls back to
 * the default workspace (and says which, in `source`); a payload of this version with some workspaces broken keeps the good ones and repairs the sizes. The next
 * write replaces whatever was there (there is no migration to keep a newer build's payload). The document holds ids, panel names and numbers — nothing else.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const WORKSPACES_STORAGE_KEY = 'zaki.rulesEditor.pro.workspaces';
export const WORKSPACES_VERSION = 1;
export const DEFAULT_WORKSPACE_ID = 'default';
export const WORKSPACE_LIMITS = { max: 12, nameMax: 40, idPattern: /^[A-Za-z0-9_-]{1,64}$/ } as const;

export interface Workspace {
  id: string;
  nameAr: string;
  layout: Layout;
}
export interface WorkspaceBook {
  version: typeof WORKSPACES_VERSION;
  active: string;
  workspaces: Workspace[];
}
/** The part of `Storage` this needs. */
export interface WorkspaceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export type WorkspaceSource = 'STORED' | 'EMPTY' | 'CORRUPT' | 'UNKNOWN_VERSION' | 'UNREADABLE';

export const defaultBook = (): WorkspaceBook => ({
  version: WORKSPACES_VERSION,
  active: DEFAULT_WORKSPACE_ID,
  workspaces: [{ id: DEFAULT_WORKSPACE_ID, nameAr: 'الافتراضية', layout: { panels: sanitizePanels([]), viewport: sanitizeViewport(null) } }],
});

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const cleanName = (raw: unknown): string => (typeof raw === 'string' ? [...raw.trim()].slice(0, WORKSPACE_LIMITS.nameMax).join('').trim() : '');
const cleanLayout = (raw: unknown): Layout => {
  const l = isRecord(raw) ? raw : {};
  return { panels: sanitizePanels(l.panels), viewport: sanitizeViewport(l.viewport) };
};
const validId = (id: unknown): id is string => typeof id === 'string' && WORKSPACE_LIMITS.idPattern.test(id);

/** Anything in, a usable book out. */
export function parseWorkspaces(raw: unknown): { book: WorkspaceBook; source: Exclude<WorkspaceSource, 'EMPTY' | 'UNREADABLE'> } {
  if (!isRecord(raw)) return { book: defaultBook(), source: 'CORRUPT' };
  if (raw.version !== WORKSPACES_VERSION) return { book: defaultBook(), source: 'UNKNOWN_VERSION' };
  const workspaces: Workspace[] = [];
  for (const w of Array.isArray(raw.workspaces) ? raw.workspaces : []) {
    if (!isRecord(w) || !validId(w.id) || workspaces.some((x) => x.id === w.id) || workspaces.length >= WORKSPACE_LIMITS.max) continue;
    const nameAr = cleanName(w.nameAr);
    if (nameAr) workspaces.push({ id: w.id, nameAr, layout: cleanLayout(w.layout) });
  }
  if (workspaces.length === 0) return { book: defaultBook(), source: 'CORRUPT' };
  const active = typeof raw.active === 'string' && workspaces.some((w) => w.id === raw.active) ? raw.active : workspaces[0].id;
  return { book: { version: WORKSPACES_VERSION, active, workspaces }, source: 'STORED' };
}

export function readWorkspaces(storage: WorkspaceStorage): { book: WorkspaceBook; source: WorkspaceSource } {
  let text: string | null;
  try {
    text = storage.getItem(WORKSPACES_STORAGE_KEY);
  } catch {
    return { book: defaultBook(), source: 'UNREADABLE' };
  }
  if (text === null) return { book: defaultBook(), source: 'EMPTY' };
  try {
    return parseWorkspaces(JSON.parse(text));
  } catch {
    return { book: defaultBook(), source: 'CORRUPT' };
  }
}

/** False when the storage refused (full, private mode): the layout simply is not remembered. */
export function writeWorkspaces(storage: WorkspaceStorage, book: WorkspaceBook): boolean {
  try {
    storage.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

export const activeWorkspace = (book: WorkspaceBook): Workspace => book.workspaces.find((w) => w.id === book.active) ?? book.workspaces[0];

/** The first `ws-N` not taken — deterministic, so the same book always gets the same next id. */
export function nextWorkspaceId(book: WorkspaceBook): string {
  const taken = new Set(book.workspaces.map((w) => w.id));
  let n = 1;
  while (taken.has(`ws-${n}`)) n += 1;
  return `ws-${n}`;
}

/** Saves a layout under an id: a new workspace (made the active one), or the same id replaced in place. A blank name, a bad id or a full book changes nothing. */
export function saveWorkspaceAs(book: WorkspaceBook, id: string, nameAr: string, layout: Layout): WorkspaceBook {
  const name = cleanName(nameAr);
  const exists = book.workspaces.some((w) => w.id === id);
  if (!validId(id) || !name || (!exists && book.workspaces.length >= WORKSPACE_LIMITS.max)) return book;
  const next: Workspace = { id, nameAr: name, layout: cleanLayout(layout) };
  return { ...book, active: id, workspaces: exists ? book.workspaces.map((w) => (w.id === id ? next : w)) : [...book.workspaces, next] };
}

export function updateWorkspace(book: WorkspaceBook, id: string, layout: Layout): WorkspaceBook {
  return book.workspaces.some((w) => w.id === id) ? { ...book, workspaces: book.workspaces.map((w) => (w.id === id ? { ...w, layout: cleanLayout(layout) } : w)) } : book;
}

export function renameWorkspace(book: WorkspaceBook, id: string, nameAr: string): WorkspaceBook {
  const name = cleanName(nameAr);
  return name && book.workspaces.some((w) => w.id === id) ? { ...book, workspaces: book.workspaces.map((w) => (w.id === id ? { ...w, nameAr: name } : w)) } : book;
}

export const switchWorkspace = (book: WorkspaceBook, id: string): WorkspaceBook => (id !== book.active && book.workspaces.some((w) => w.id === id) ? { ...book, active: id } : book);

/** Deletes one; the last one cannot be deleted, and deleting the active one makes the first left active. */
export function deleteWorkspace(book: WorkspaceBook, id: string): WorkspaceBook {
  if (book.workspaces.length <= 1 || !book.workspaces.some((w) => w.id === id)) return book;
  const workspaces = book.workspaces.filter((w) => w.id !== id);
  return { ...book, workspaces, active: book.active === id ? workspaces[0].id : book.active };
}
