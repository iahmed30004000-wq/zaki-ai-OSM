/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PRO EDITOR'S VIEW STATE (RE4a; pure TypeScript — no React, no DOM, nothing reads it yet).
 *
 * What the screen is looking at, apart from the draft itself: the selection (rule / layer / assignment, several at once), the viewport (pan and zoom NUMBERS only —
 * the geometry belongs to RE4b), the focus mode, which panels are open and how big, and which layers are hidden. Plain serialisable data and pure reducers; ids and
 * engine nouns only, no customer field. A layer id is an opaque lane id handed over by the geometry; the model does not interpret it.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;
const PAN_LIMIT = 1_000_000;

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}
export const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };

export const PANEL_IDS = ['INSPECTOR', 'LAYERS', 'CONFLICTS', 'HISTORY', 'MINIMAP', 'HEATMAP', 'LIBRARY'] as const;
export type PanelId = (typeof PANEL_IDS)[number];
export const PANEL_SIZE = { min: 160, max: 640, default: 280 } as const;
export interface PanelLayout {
  id: PanelId;
  open: boolean;
  size: number;
}
/** The panels (in their order) and the last viewport: what a workspace saves and applies. */
export interface Layout {
  panels: PanelLayout[];
  viewport: Viewport;
}

export type SelectionItem = { kind: 'RULE'; id: string } | { kind: 'LAYER'; id: string } | { kind: 'ASSIGNMENT'; id: string };
export type FocusMode = { kind: 'NONE' } | { kind: 'RULE'; ruleId: string } | { kind: 'AGENT'; agentId: string };

export interface ViewState {
  /** In the order picked: the last one is the primary. No two are the same item. */
  selection: SelectionItem[];
  viewport: Viewport;
  focus: FocusMode;
  panels: PanelLayout[];
  hiddenLayers: string[];
}

export type ViewAction =
  | { type: 'SELECT'; item: SelectionItem; mode: 'REPLACE' | 'ADD' | 'TOGGLE' }
  | { type: 'SELECT_SET'; items: SelectionItem[] }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'PAN_BY'; dx: number; dy: number }
  /** Zoom by a factor; with an anchor (a screen point) that point stays where it is. */
  | { type: 'ZOOM_BY'; factor: number; anchor?: { x: number; y: number } }
  | { type: 'SET_VIEWPORT'; viewport: Viewport }
  | { type: 'RESET_VIEWPORT' }
  | { type: 'SET_FOCUS'; focus: FocusMode }
  | { type: 'SET_PANEL_OPEN'; panel: PanelId; open: boolean }
  | { type: 'TOGGLE_PANEL'; panel: PanelId }
  | { type: 'MOVE_PANEL'; panel: PanelId; toIndex: number }
  | { type: 'RESIZE_PANEL'; panel: PanelId; size: number }
  | { type: 'SET_LAYER_HIDDEN'; layer: string; hidden: boolean }
  | { type: 'APPLY_LAYOUT'; layout: Layout };

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Anything in, a usable viewport out: finite numbers inside the limits. */
export function sanitizeViewport(raw: unknown): Viewport {
  const v = isRecord(raw) ? raw : {};
  return {
    x: finite(v.x) ? clamp(v.x, -PAN_LIMIT, PAN_LIMIT) : 0,
    y: finite(v.y) ? clamp(v.y, -PAN_LIMIT, PAN_LIMIT) : 0,
    zoom: finite(v.zoom) ? clamp(v.zoom, ZOOM_MIN, ZOOM_MAX) : 1,
  };
}

const panelDefault = (id: PanelId): PanelLayout => ({ id, open: id === 'INSPECTOR' || id === 'LAYERS' || id === 'CONFLICTS', size: PANEL_SIZE.default });
const isPanelId = (x: unknown): x is PanelId => typeof x === 'string' && (PANEL_IDS as readonly string[]).includes(x);

/** Anything in, every panel exactly once out: the order given is kept, the unknown and the repeated are dropped, the missing are appended, sizes are clamped. */
export function sanitizePanels(raw: unknown): PanelLayout[] {
  const out: PanelLayout[] = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!isRecord(p) || !isPanelId(p.id) || out.some((q) => q.id === p.id)) continue;
    const base = panelDefault(p.id);
    out.push({ id: p.id, open: typeof p.open === 'boolean' ? p.open : base.open, size: finite(p.size) ? clamp(p.size, PANEL_SIZE.min, PANEL_SIZE.max) : base.size });
  }
  for (const id of PANEL_IDS) if (!out.some((q) => q.id === id)) out.push(panelDefault(id));
  return out;
}

export const INITIAL_VIEW: ViewState = { selection: [], viewport: DEFAULT_VIEWPORT, focus: { kind: 'NONE' }, panels: sanitizePanels([]), hiddenLayers: [] };

export const itemKey = (i: SelectionItem): string => `${i.kind}:${i.id}`;
export const primaryOf = (v: ViewState): SelectionItem | null => v.selection[v.selection.length - 1] ?? null;
export const layoutOf = (v: ViewState): Layout => ({ panels: v.panels, viewport: v.viewport });

const unique = (items: readonly SelectionItem[]): SelectionItem[] => {
  const seen = new Set<string>();
  return items.filter((i) => !seen.has(itemKey(i)) && seen.add(itemKey(i)));
};
const mapPanel = (panels: PanelLayout[], id: PanelId, f: (p: PanelLayout) => PanelLayout): PanelLayout[] => panels.map((p) => (p.id === id ? f(p) : p));

export function reduceView(view: ViewState, action: ViewAction): ViewState {
  switch (action.type) {
    case 'SELECT': {
      const key = itemKey(action.item);
      const rest = view.selection.filter((i) => itemKey(i) !== key);
      const was = rest.length !== view.selection.length;
      if (action.mode === 'REPLACE') return { ...view, selection: [action.item] };
      if (action.mode === 'TOGGLE' && was) return { ...view, selection: rest };
      return { ...view, selection: [...rest, action.item] };
    }
    case 'SELECT_SET':
      return { ...view, selection: unique(action.items) };
    case 'CLEAR_SELECTION':
      return view.selection.length === 0 ? view : { ...view, selection: [] };
    case 'PAN_BY': {
      const { x, y, zoom } = view.viewport;
      return { ...view, viewport: sanitizeViewport({ x: x + (finite(action.dx) ? action.dx : 0), y: y + (finite(action.dy) ? action.dy : 0), zoom }) };
    }
    case 'ZOOM_BY': {
      if (!finite(action.factor) || action.factor <= 0) return view;
      const { x, y, zoom } = view.viewport;
      const next = clamp(zoom * action.factor, ZOOM_MIN, ZOOM_MAX);
      const a = action.anchor;
      if (!a || !finite(a.x) || !finite(a.y)) return { ...view, viewport: { x, y, zoom: next } };
      const ratio = next / zoom;
      return { ...view, viewport: sanitizeViewport({ x: a.x - (a.x - x) * ratio, y: a.y - (a.y - y) * ratio, zoom: next }) };
    }
    case 'SET_VIEWPORT':
      return { ...view, viewport: sanitizeViewport(action.viewport) };
    case 'RESET_VIEWPORT':
      return { ...view, viewport: DEFAULT_VIEWPORT };
    case 'SET_FOCUS':
      return { ...view, focus: action.focus };
    case 'SET_PANEL_OPEN':
      return { ...view, panels: mapPanel(view.panels, action.panel, (p) => ({ ...p, open: action.open })) };
    case 'TOGGLE_PANEL':
      return { ...view, panels: mapPanel(view.panels, action.panel, (p) => ({ ...p, open: !p.open })) };
    case 'MOVE_PANEL': {
      const moving = view.panels.find((p) => p.id === action.panel);
      if (!moving || !finite(action.toIndex)) return view;
      const rest = view.panels.filter((p) => p.id !== action.panel);
      const at = clamp(Math.trunc(action.toIndex), 0, rest.length);
      return { ...view, panels: [...rest.slice(0, at), moving, ...rest.slice(at)] };
    }
    case 'RESIZE_PANEL':
      return finite(action.size) ? { ...view, panels: mapPanel(view.panels, action.panel, (p) => ({ ...p, size: clamp(action.size, PANEL_SIZE.min, PANEL_SIZE.max) })) } : view;
    case 'SET_LAYER_HIDDEN': {
      const rest = view.hiddenLayers.filter((l) => l !== action.layer);
      return { ...view, hiddenLayers: action.hidden ? [...rest, action.layer].sort() : rest };
    }
    case 'APPLY_LAYOUT':
      return { ...view, panels: sanitizePanels(action.layout.panels), viewport: sanitizeViewport(action.layout.viewport) };
  }
}
