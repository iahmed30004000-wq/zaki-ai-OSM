import { sanitizePanels } from '../model/view-state';
import { PANEL_IDS, layoutOf, type Layout, type PanelId, type ViewAction, type ViewState } from '../model';
import { WORKSPACES_STORAGE_KEY, readWorkspaces, type Workspace, type WorkspaceBook, type WorkspaceSource, type WorkspaceStorage } from './model';

/**
 * THE WORKSPACES' PIECES THAT ARE NOT THE MODEL (RE4e; pure). The three built-in layouts as REAL layouts (which panels are open, in what order, how big, and where the view starts),
 * the first-run book that holds them, what a workspace asks the model to do (`applyWorkspace`), and the per-user key the browser's storage is read and written under.
 */
const layout = (open: Partial<Record<PanelId, number>>, order: readonly PanelId[], zoom: number): Layout => ({
  panels: sanitizePanels(order.map((id) => ({ id, open: id in open, size: open[id] }))),
  viewport: { x: 0, y: 0, zoom },
});
const rest = (first: readonly PanelId[]): PanelId[] => [...first, ...PANEL_IDS.filter((p) => !first.includes(p))];

export const BUILTIN_WORKSPACES: readonly Workspace[] = [
  { id: 'default', nameAr: 'افتراضي', layout: layout({ INSPECTOR: 280, LAYERS: 280, CONFLICTS: 280 }, rest(['INSPECTOR', 'LAYERS', 'CONFLICTS']), 1) },
  { id: 'week', nameAr: 'تخطيط الأسبوع', layout: layout({ MINIMAP: 200, LAYERS: 240, INSPECTOR: 240 }, rest(['MINIMAP', 'LAYERS', 'INSPECTOR']), 0.5) },
  { id: 'conflicts', nameAr: 'مراجعة التعارضات', layout: layout({ CONFLICTS: 360, HEATMAP: 320, INSPECTOR: 240 }, rest(['CONFLICTS', 'HEATMAP', 'INSPECTOR']), 1) },
];

/** What a person with nothing saved gets: the three built-in layouts, «افتراضي» active. */
export const builtinBook = (): WorkspaceBook => ({ version: 1, active: 'default', workspaces: BUILTIN_WORKSPACES.map((w) => ({ ...w, layout: { panels: w.layout.panels.map((p) => ({ ...p })), viewport: { ...w.layout.viewport } } })) });

/** The model's reader, except that a person with nothing readable gets the built-ins and not the lone default. Never throws. */
export function loadBook(storage: WorkspaceStorage): { book: WorkspaceBook; source: WorkspaceSource } {
  const r = readWorkspaces(storage);
  return r.source === 'STORED' ? r : { book: builtinBook(), source: r.source };
}

/** A workspace asks the model for exactly one thing: its layout. The dock reduces these with `reduceView`. */
export const applyWorkspace = (w: Workspace): ViewAction[] => [{ type: 'APPLY_LAYOUT', layout: w.layout }];
/** What «تحديث» / «حفظ كـ» keep: the live panels and viewport. */
export const captureLayout = (view: ViewState): Layout => layoutOf(view);

/** The same storage under a key of one person's own, so two people on one browser do not share a layout. */
export function storageForUser(storage: WorkspaceStorage, userId: string): WorkspaceStorage {
  const key = `${WORKSPACES_STORAGE_KEY}.${userId}`;
  return { getItem: (k) => storage.getItem(k === WORKSPACES_STORAGE_KEY ? key : k), setItem: (k, v) => storage.setItem(k === WORKSPACES_STORAGE_KEY ? key : k, v) };
}
