import { describe, expect, it } from 'vitest';
import { INITIAL_VIEW, PANEL_IDS, PANEL_SIZE, reduceView } from '../../model/view-state';
import { rngOf } from '../../history/world.fixture';
import {
  DEFAULT_WORKSPACE_ID,
  WORKSPACES_STORAGE_KEY,
  WORKSPACES_VERSION,
  WORKSPACE_LIMITS,
  activeWorkspace,
  defaultBook,
  deleteWorkspace,
  nextWorkspaceId,
  parseWorkspaces,
  readWorkspaces,
  renameWorkspace,
  saveWorkspaceAs,
  switchWorkspace,
  updateWorkspace,
  writeWorkspaces,
  type WorkspaceBook,
  type WorkspaceStorage,
} from './workspaces';

/** The storage the UI will pass (localStorage) — a Map with the same three calls, which can also be made to fail. */
function memory(initial: Record<string, string> = {}, fail: 'get' | 'set' | null = null): WorkspaceStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => {
      if (fail === 'get') throw new Error('denied');
      return data.get(k) ?? null;
    },
    setItem: (k, v) => {
      if (fail === 'set') throw new Error('quota');
      data.set(k, v);
    },
  };
}
const layout = (open: string[], pan = 0) => {
  let v = INITIAL_VIEW;
  for (const id of PANEL_IDS) v = reduceView(v, { type: 'SET_PANEL_OPEN', panel: id, open: open.includes(id) });
  v = reduceView(v, { type: 'PAN_BY', dx: pan, dy: pan });
  return { panels: v.panels, viewport: v.viewport };
};

describe('the default workspace', () => {
  it('is one, named in Arabic, with every panel once and a clean viewport', () => {
    const b = defaultBook();
    expect(b.version).toBe(WORKSPACES_VERSION);
    expect(b.workspaces.map((w) => w.id)).toEqual([DEFAULT_WORKSPACE_ID]);
    expect(b.active).toBe(DEFAULT_WORKSPACE_ID);
    expect(activeWorkspace(b).nameAr).toMatch(/[؀-ۿ]/);
    expect(activeWorkspace(b).layout.panels.map((p) => p.id)).toEqual([...PANEL_IDS]);
  });
});

describe('persisted through an injected storage, versioned JSON', () => {
  it('nothing stored reads as the default, and says so', () => {
    const r = readWorkspaces(memory());
    expect(r.book).toEqual(defaultBook());
    expect(r.source).toBe('EMPTY');
  });

  it('what is written is read back exactly, under the one key', () => {
    const s = memory();
    const book = saveWorkspaceAs(defaultBook(), 'ws-1', 'مساحتي', layout(['INSPECTOR', 'HEATMAP'], 12));
    expect(writeWorkspaces(s, book)).toBe(true);
    expect([...s.data.keys()]).toEqual([WORKSPACES_STORAGE_KEY]);
    expect(JSON.parse(s.data.get(WORKSPACES_STORAGE_KEY) as string).version).toBe(WORKSPACES_VERSION);
    const r = readWorkspaces(s);
    expect(r.source).toBe('STORED');
    expect(r.book).toEqual(book);
  });

  it('a storage that refuses to read or to write never throws: the default, and false', () => {
    expect(readWorkspaces(memory({}, 'get')).source).toBe('UNREADABLE');
    expect(readWorkspaces(memory({}, 'get')).book).toEqual(defaultBook());
    expect(writeWorkspaces(memory({}, 'set'), defaultBook())).toBe(false);
  });

  it('corrupt, unknown-version and wrongly shaped payloads fall back to the default and never throw', () => {
    const payloads: [string, string][] = [
      ['{not json', 'CORRUPT'],
      ['null', 'CORRUPT'],
      ['42', 'CORRUPT'],
      ['[]', 'CORRUPT'],
      ['{}', 'UNKNOWN_VERSION'],
      [JSON.stringify({ version: 2, active: 'x', workspaces: [] }), 'UNKNOWN_VERSION'],
      [JSON.stringify({ version: '1', workspaces: [] }), 'UNKNOWN_VERSION'],
      [JSON.stringify({ version: 1, active: 'x', workspaces: 'no' }), 'CORRUPT'],
      [JSON.stringify({ version: 1, active: 'x', workspaces: [] }), 'CORRUPT'],
      [JSON.stringify({ version: 1, active: 'x', workspaces: [null, 3, { id: 5 }] }), 'CORRUPT'],
    ];
    for (const [raw, source] of payloads) {
      const r = readWorkspaces(memory({ [WORKSPACES_STORAGE_KEY]: raw }));
      expect(r.book, raw).toEqual(defaultBook());
      expect(r.source, raw).toBe(source);
    }
  });

  it('one bad workspace is dropped and the good ones stay; a missing active falls to the first; sizes and viewport are repaired', () => {
    const good = saveWorkspaceAs(defaultBook(), 'ws-1', 'جيدة', layout(['LAYERS'])).workspaces[1];
    const raw = {
      version: 1,
      active: 'gone',
      workspaces: [
        { id: 'bad', nameAr: 7 },
        good,
        { id: 'ws-2', nameAr: 'مكسورة الأحجام', layout: { panels: [{ id: 'INSPECTOR', open: true, size: 1e9 }, 'x'], viewport: { x: 'a', y: null, zoom: 1e6 } } },
        { ...good, id: 'ws-1', nameAr: 'نفس الرقم' },
      ],
    };
    const { book, source } = parseWorkspaces(raw);
    expect(source).toBe('STORED');
    expect(book.workspaces.map((w) => w.id)).toEqual(['ws-1', 'ws-2']);
    expect(book.active).toBe('ws-1');
    const w2 = book.workspaces[1];
    expect(w2.layout.panels).toHaveLength(PANEL_IDS.length);
    expect(w2.layout.panels[0].size).toBe(PANEL_SIZE.max);
    expect(Number.isFinite(w2.layout.viewport.x) && Number.isFinite(w2.layout.viewport.zoom)).toBe(true);
  });

  it('random garbage of every shape never throws and always gives a usable book', () => {
    const r = rngOf(31);
    const junk = (depth = 0): unknown => {
      const roll = r.int(depth > 2 ? 6 : 9);
      if (roll === 0) return null;
      if (roll === 1) return r.int(1000) - 500;
      if (roll === 2) return r.chance(0.5) ? 'x' : '';
      if (roll === 3) return r.chance(0.5);
      if (roll === 4) return NaN;
      if (roll === 5) return undefined;
      if (roll === 6) return Array.from({ length: r.int(4) }, () => junk(depth + 1));
      return Object.fromEntries(['version', 'active', 'workspaces', 'id', 'nameAr', 'layout', 'panels', 'viewport', 'size', 'open'].filter(() => r.chance(0.5)).map((k) => [k, k === 'version' && r.chance(0.6) ? 1 : junk(depth + 1)]));
    };
    for (let i = 0; i < 400; i++) {
      const { book } = parseWorkspaces(junk());
      expect(book.workspaces.length).toBeGreaterThanOrEqual(1);
      expect(book.workspaces.some((w) => w.id === book.active)).toBe(true);
      for (const w of book.workspaces) expect(w.layout.panels.map((p) => p.id).sort()).toEqual([...PANEL_IDS].sort());
    }
  });
});

describe('the book of workspaces', () => {
  const two = (): WorkspaceBook => saveWorkspaceAs(defaultBook(), 'ws-1', 'للمراجعة', layout(['CONFLICTS'], 4));

  it('saves a layout as a new workspace and makes it the active one; the last viewport comes with it', () => {
    const b = two();
    expect(b.active).toBe('ws-1');
    expect(b.workspaces.map((w) => w.id)).toEqual([DEFAULT_WORKSPACE_ID, 'ws-1']);
    expect(activeWorkspace(b).layout.viewport).toEqual({ x: 4, y: 4, zoom: 1 });
    expect(activeWorkspace(b).layout.panels.find((p) => p.id === 'CONFLICTS')?.open).toBe(true);
  });

  it('updates the layout of one, renames, switches, and deletes — and never ends up with none', () => {
    let b = updateWorkspace(two(), 'ws-1', layout(['MINIMAP'], 9));
    expect(b.workspaces[1].layout.viewport.x).toBe(9);
    b = renameWorkspace(b, 'ws-1', '  مساحة جديدة  ');
    expect(b.workspaces[1].nameAr).toBe('مساحة جديدة');
    expect(renameWorkspace(b, 'ws-1', '   ')).toBe(b);
    expect(switchWorkspace(b, DEFAULT_WORKSPACE_ID).active).toBe(DEFAULT_WORKSPACE_ID);
    expect(switchWorkspace(b, 'ghost')).toBe(b);
    b = deleteWorkspace(b, 'ws-1');
    expect(b.workspaces.map((w) => w.id)).toEqual([DEFAULT_WORKSPACE_ID]);
    expect(b.active).toBe(DEFAULT_WORKSPACE_ID);
    expect(deleteWorkspace(b, DEFAULT_WORKSPACE_ID)).toBe(b);
  });

  it('saving under an existing id replaces that workspace; names are cut and the count is capped', () => {
    let b = saveWorkspaceAs(two(), 'ws-1', 'x'.repeat(500), layout([]));
    expect(b.workspaces).toHaveLength(2);
    expect([...b.workspaces[1].nameAr].length).toBeLessThanOrEqual(WORKSPACE_LIMITS.nameMax);
    for (let i = 0; i < WORKSPACE_LIMITS.max + 5; i++) b = saveWorkspaceAs(b, nextWorkspaceId(b), `م${i}`, layout([]));
    expect(b.workspaces.length).toBe(WORKSPACE_LIMITS.max);
    expect(new Set(b.workspaces.map((w) => w.id)).size).toBe(b.workspaces.length);
  });

  it('next ids are deterministic and unused', () => {
    expect(nextWorkspaceId(defaultBook())).toBe('ws-1');
    expect(nextWorkspaceId(two())).toBe('ws-2');
  });

  it('is plain JSON all the way (no function, no undefined) and holds nothing but ids, panel names and numbers', () => {
    const b = two();
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
    const keys = new Set<string>();
    const walk = (x: unknown) => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object') {
        for (const [k, v] of Object.entries(x)) {
          keys.add(k);
          walk(v);
        }
      }
    };
    walk(b);
    expect([...keys].sort()).toEqual(['active', 'id', 'layout', 'nameAr', 'open', 'panels', 'size', 'version', 'viewport', 'workspaces', 'x', 'y', 'zoom'].sort());
  });
});
