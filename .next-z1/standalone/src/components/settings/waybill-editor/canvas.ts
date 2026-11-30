import type { Component, Editor, EditorConfig } from 'grapesjs/dist/grapes.mjs';
import type { Px } from './editor-state';

/**
 * THE DRAG AND RESIZE SURFACE — GrapesJS, and nothing more of it.
 *
 * GrapesJS holds one absolutely placed box per part and moves and resizes them. It is told nothing about the label: what
 * is inside each box is markup the renderer drew from made-up orders, set on the box's element; and nothing GrapesJS
 * exports is ever saved or printed — only the four numbers of a box come back (`onMove`).
 *
 * IT ASKS NOBODY FOR ANYTHING AND SAYS NOTHING IN ENGLISH. Telemetry off, its Font Awesome sheet off (`cssIcons`), no
 * remote style or script in the canvas, no storage, no upload; no panel, toolbar, badge, device list, keyboard map or
 * text editor of its own — the controls are the dialog's. Its own stylesheet is served by this application from
 * `public/vendor` (a copy of the installed package's, held identical by a test) and only while the editor is open.
 *
 * Loaded on demand: `grapesjs` is imported here, inside `mountCanvas`, and nowhere else.
 */

export const GRAPES_CSS_HREF = '/vendor/grapesjs-0.23.9/grapes.min.css';

export interface CanvasBox extends Px {
  uid: string;
  /** The renderer's markup for the inside of the box, already escaped. */
  html: string;
  /** A courier's part. */
  locked: boolean;
  /** Overlapping, or its words do not fit. */
  bad: boolean;
}

export interface CanvasSpec {
  width: number;
  height: number;
  /** The stylesheet of the paper inside the canvas. */
  css: string;
  boxes: CanvasBox[];
  selected: string | null;
}

export interface CanvasEvents {
  onMove: (uid: string, px: Px) => void;
  onSelect: (uid: string) => void;
}

export interface Canvas {
  draw: (spec: CanvasSpec) => void;
  destroy: () => void;
}

const BOX = 'wbe-box';
/** How far a pressed box is pulled before it moves. */
const PULL_PX = 3;

/** The surface's own marks inside the canvas: none of them is on paper. */
const EDITOR_CSS = `
  html, body { margin: 0; padding: 0; background: #fff; overflow: hidden; }
  [data-wb] { box-sizing: border-box; cursor: move; outline: 1px dashed #777; outline-offset: -1px; overflow: hidden; user-select: none; }
  [data-wb] * { pointer-events: none; }
  [data-wb][data-locked="1"] { outline: 1.5px solid #1d4ed8; }
  [data-wb][data-bad="1"] { outline: 2.5px solid #b91c1c; background: rgba(185, 28, 28, 0.08); }
`;

/** Our few rules over GrapesJS's own sheet: the canvas takes the whole box it is given, with no room kept for panels. */
const SHELL_CSS = `
  .wbe-shell .gjs-cv-canvas { top: 0; left: 0; width: 100%; height: 100%; background: #fff; }
  .wbe-shell .gjs-editor { background: #fff; }
`;

export const CANVAS_CONFIG: Omit<EditorConfig, 'container'> = {
  height: '100%',
  width: '100%',
  fromElement: false,
  telemetry: false,
  cssIcons: '',
  noticeOnUnload: false,
  storageManager: false,
  undoManager: false,
  panels: { defaults: [] },
  keymaps: { defaults: {} },
  // The few words the library puts in the page even with its panels gone, said in Arabic.
  i18n: {
    detectLocale: false,
    locale: 'ar',
    localeFallback: 'ar',
    messages: { ar: { canvas: { frameTitle: 'مساحة التصميم' }, domComponents: { names: { '': 'قطعة', wrapper: 'الورقة', text: 'نص' } } } },
  },
  assetManager: { upload: false, assets: [] },
  blockManager: { blocks: [] },
  deviceManager: { devices: [] },
  richTextEditor: { actions: [] },
  canvas: { styles: [], scripts: [], allowExternalDrop: false },
  showDevices: false,
  showToolbar: false,
  showOffsets: false,
  multipleSelection: false,
  nativeDnD: false,
  jsInHtml: false,
  dragMode: 'absolute',
  log: [],
};

function stylesheet(): () => void {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = GRAPES_CSS_HREF;
  const own = document.createElement('style');
  own.textContent = SHELL_CSS;
  document.head.append(link, own);
  return () => {
    link.remove();
    own.remove();
  };
}

export async function mountCanvas(container: HTMLElement, events: CanvasEvents): Promise<Canvas> {
  // The module file by its path: see `grapesjs-surface.d.ts`.
  const { default: grapesjs } = await import('grapesjs/dist/grapes.mjs');
  const unstyle = stylesheet();
  // An element of this mount's own: a mount abandoned half way must not empty its successor's.
  const home = document.createElement('div');
  home.style.height = '100%';
  container.appendChild(home);
  const editor: Editor = grapesjs.init({ ...CANVAS_CONFIG, container: home });

  const content = new Map<string, string>();
  const parts = new Map<string, Component>();
  const fill = (el: HTMLElement | undefined, uid: string) => {
    const html = content.get(uid) ?? '';
    // Set only when it changes: the same markup set twice would flash the box under a drag.
    if (el && el.dataset.drawn !== html) {
      el.innerHTML = html;
      el.dataset.drawn = html;
    }
  };

  editor.Components.addType(BOX, {
    model: {
      defaults: {
        tagName: 'div',
        draggable: true,
        droppable: false,
        // Removing, copying and hiding are the dialog's, which knows which parts may never go.
        removable: false,
        copyable: false,
        badgable: false,
        editable: false,
        layerable: false,
        toolbar: [],
        resizable: { tl: true, tc: true, tr: true, cl: true, cr: true, bl: true, bc: true, br: true, minDim: 6, currentUnit: false, unitWidth: 'px', unitHeight: 'px' },
      },
    },
    view: {
      onRender({ el, model }) {
        fill(el as HTMLElement, String(model.getAttributes()['data-wb'] ?? ''));
      },
    },
  });

  await new Promise<void>((resolve) => editor.onReady(() => resolve()));
  editor.Keymaps.removeAll();
  // A hidden second canvas the library keeps carries its English title whatever the language: none of them says it.
  for (const frame of home.querySelectorAll('iframe')) frame.title = 'مساحة التصميم';
  // Its text editor is never opened (no box is editable); its hidden buttons, with their English hints, are taken out.
  editor.RichTextEditor.getToolbarEl()?.replaceChildren();
  editor.getWrapper()?.set({ selectable: false, hoverable: false, badgable: false, droppable: false, highlightable: false });

  let sheet: HTMLStyleElement | null = null;
  let last: CanvasSpec | null = null;
  let alive = true;

  const uidOf = (cmp: Component | undefined) => String(cmp?.getAttributes()['data-wb'] ?? '');
  const report = (cmp: Component | undefined) => {
    const uid = uidOf(cmp);
    if (!uid || !cmp) return;
    // Read after GrapesJS has written the final place.
    setTimeout(() => {
      if (!alive) return;
      const s = cmp.getStyle() as Record<string, string>;
      events.onMove(uid, { left: parseFloat(s.left), top: parseFloat(s.top), width: parseFloat(s.width), height: parseFloat(s.height) });
    });
  };

  editor.on('component:drag:end', (data: { target?: Component }) => report(data?.target));
  editor.on('component:resize:end', (data: { component?: Component }) => report(data?.component));
  editor.on('component:selected', (cmp: Component) => {
    const uid = uidOf(cmp);
    if (uid && uid !== last?.selected) events.onSelect(uid);
  });

  /**
   * A press on a box picks it; pulling it a few pixels moves it — there is no handle to find first. A click alone moves
   * nothing: starting the drag on the press let the library snap a box onto its neighbour without anybody dragging.
   */
  let waiting: (() => void) | null = null;
  const press = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    const el = (ev.target as HTMLElement | null)?.closest?.('[data-wb]');
    const cmp = el ? parts.get(el.getAttribute('data-wb') ?? '') : undefined;
    const doc = (ev.target as Node | null)?.ownerDocument;
    if (!cmp || !doc) return;
    editor.select(cmp);
    waiting?.();
    const pulled = (at: PointerEvent) => {
      if (Math.hypot(at.clientX - ev.clientX, at.clientY - ev.clientY) < PULL_PX) return;
      stop();
      editor.runCommand('tlb-move', { target: cmp, event: ev });
    };
    const stop = () => {
      doc.removeEventListener('pointermove', pulled);
      doc.removeEventListener('pointerup', stop);
      waiting = null;
    };
    waiting = stop;
    doc.addEventListener('pointermove', pulled);
    doc.addEventListener('pointerup', stop);
  };

  let bound: Document | null = null;
  const bind = () => {
    const doc = editor.Canvas.getDocument();
    if (!doc?.head || doc === bound) return;
    bound = doc;
    doc.addEventListener('pointerdown', press);
    sheet = doc.createElement('style');
    doc.head.appendChild(sheet);
    if (last) draw(last);
  };
  editor.on('canvas:frame:load:body', bind);

  function draw(spec: CanvasSpec) {
    if (!alive) return;
    last = spec;
    if (sheet) sheet.textContent = `${spec.css}\n${EDITOR_CSS}`;
    const wrapper = editor.getWrapper();
    if (!wrapper) return;
    wrapper.setStyle({ position: 'relative', width: `${spec.width}px`, height: `${spec.height}px`, 'min-height': `${spec.height}px`, margin: '0', 'background-color': '#fff' });

    const wanted = new Set(spec.boxes.map((b) => b.uid));
    for (const [uid, cmp] of parts) {
      if (wanted.has(uid)) continue;
      if (editor.getSelected() === cmp) editor.select();
      cmp.remove();
      parts.delete(uid);
      content.delete(uid);
    }
    for (const box of spec.boxes) {
      content.set(box.uid, box.html);
      const style = { position: 'absolute', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` };
      const attributes = { 'data-wb': box.uid, 'data-locked': box.locked ? '1' : '0', 'data-bad': box.bad ? '1' : '0' };
      let cmp = parts.get(box.uid);
      if (!cmp) {
        [cmp] = wrapper.append({ type: BOX, attributes, style }) as Component[];
        parts.set(box.uid, cmp);
      } else {
        cmp.setStyle(style);
        cmp.addAttributes(attributes);
      }
      fill(cmp.getEl() as HTMLElement | undefined, box.uid);
    }
    const chosen = spec.selected ? parts.get(spec.selected) : undefined;
    if (chosen && editor.getSelected() !== chosen) editor.select(chosen);
    if (!chosen && editor.getSelected()) editor.select();
    editor.refresh();
  }

  bind();

  return {
    draw: (spec) => {
      bind();
      draw(spec);
    },
    destroy: () => {
      alive = false;
      waiting?.();
      bound?.removeEventListener('pointerdown', press);
      editor.destroy();
      home.remove();
      unstyle();
    },
  };
}
