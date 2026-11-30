import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CANVAS_CONFIG, GRAPES_CSS_HREF } from './canvas';

/**
 * GRAPESJS IN THIS APPLICATION: told to ask nobody for anything, fetched only when the editor opens, and its stylesheet
 * is the installed package's own, served by us.
 */

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const lf = (s: string) => s.replace(/\r\n/g, '\n').trimEnd();

describe('the library is told to call nobody and to bring nothing of its own', () => {
  it('no telemetry, no icon sheet from a CDN, no storage, no upload, no remote canvas file', () => {
    expect(CANVAS_CONFIG.telemetry).toBe(false);
    expect(CANVAS_CONFIG.cssIcons).toBe('');
    expect(CANVAS_CONFIG.storageManager).toBe(false);
    expect(CANVAS_CONFIG.assetManager).toEqual({ upload: false, assets: [] });
    expect(CANVAS_CONFIG.canvas).toEqual({ styles: [], scripts: [], allowExternalDrop: false });
    expect(JSON.stringify(CANVAS_CONFIG)).not.toMatch(/https?:|\/\//);
  });

  it('no panel, toolbar, device list, keyboard map or text editor of its own', () => {
    expect(CANVAS_CONFIG.panels).toEqual({ defaults: [] });
    expect(CANVAS_CONFIG.showToolbar).toBe(false);
    expect(CANVAS_CONFIG.showDevices).toBe(false);
    expect(CANVAS_CONFIG.keymaps).toEqual({ defaults: {} });
    expect(CANVAS_CONFIG.richTextEditor).toEqual({ actions: [] });
    expect(CANVAS_CONFIG.i18n).toMatchObject({ detectLocale: false, locale: 'ar', localeFallback: 'ar' });
    expect(read('src/components/settings/waybill-editor/canvas.ts')).toContain('editor.RichTextEditor.getToolbarEl()?.replaceChildren()');
  });

  it('every setting we pass is one the library declares: a misspelt one would be silently ignored', () => {
    const declared = read('node_modules/grapesjs/dist/index.d.ts').replace(/\r\n/g, '\n');
    const from = declared.indexOf('export interface EditorConfig {');
    expect(from).toBeGreaterThan(-1);
    const block = declared.slice(from, declared.indexOf('\n}', from));
    const unknown = Object.keys(CANVAS_CONFIG).filter((key) => !new RegExp(`^\\s+${key}\\??:`, 'm').test(block));
    expect(unknown).toEqual([]);
    expect(Object.keys(CANVAS_CONFIG).length).toBeGreaterThan(20);
  });

  it('the defaults being switched off are still the library’s: a version that renames them fails here', () => {
    const source = read('node_modules/grapesjs/dist/grapes.mjs');
    expect(source).toContain('telemetry: true');
    expect(source).toContain("cssIcons: 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/4.7.0/css/font-awesome.min.css'");
    expect(source).toContain('config.cssIcons && appendStyles(config.cssIcons');
    expect(source).toContain('if (model.getConfig().telemetry)');
  });
});

describe('its stylesheet', () => {
  it('is our own copy of the installed version, byte for byte but for line ends, with its licence beside it', () => {
    const version = JSON.parse(read('node_modules/grapesjs/package.json')).version;
    expect(version).toBe('0.23.9');
    expect(JSON.parse(read('package.json')).dependencies.grapesjs).toBe('0.23.9');
    expect(GRAPES_CSS_HREF).toBe(`/vendor/grapesjs-${version}/grapes.min.css`);
    expect(lf(read(`public${GRAPES_CSS_HREF}`))).toBe(lf(read('node_modules/grapesjs/dist/css/grapes.min.css')));
    expect(lf(read(`public/vendor/grapesjs-${version}/LICENSE`))).toBe(lf(read('node_modules/grapesjs/LICENSE')));
  });

  it('asks for no file of anybody', () => {
    const css = read(`public${GRAPES_CSS_HREF}`);
    expect(css).not.toMatch(/@import|@font-face|https?:/);
    expect([...css.matchAll(/url\(\s*["']?([^"')]{0,12})/g)].filter((m) => !m[1].startsWith('data:'))).toEqual([]);
  });
});

describe('it is fetched only when the editor opens', { timeout: 120_000 }, () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !name.includes('.test.')) files.push(p);
    }
  };
  walk(join(root, 'src'));
  const sources = new Map(files.map((f) => [relative(root, f).split('\\').join('/'), readFileSync(f, 'utf8')]));
  const importers = (re: RegExp) => [...sources].filter(([, src]) => re.test(src)).map(([f]) => f);

  it('one file imports the library, and only inside a call (its types aside)', () => {
    expect(importers(/from 'grapesjs|import\('grapesjs|import 'grapesjs/)).toEqual(['src/components/settings/waybill-editor/canvas.ts']);
    const canvas = read('src/components/settings/waybill-editor/canvas.ts');
    expect([...canvas.matchAll(/^import (?!type ).*'grapesjs/gm)]).toEqual([]);
    expect(canvas).toContain("await import('grapesjs/dist/grapes.mjs')");
  });

  it('by the very file the bare name resolves to, and without the compiler reading the package’s own types', () => {
    expect(JSON.parse(read('node_modules/grapesjs/package.json')).exports['.'].import).toBe('./dist/grapes.mjs');
    // Those types, with the three packages of types behind them, do not fit the memory the type check is given.
    expect(importers(/(from |import\()'grapesjs'/)).toEqual([]);
  });

  it('the card reaches the editor through a dynamic import alone', () => {
    expect(importers(/from '[^']*waybill-editor\//)).toEqual([]);
    expect(importers(/import\('\.\/waybill-editor\/WaybillEditor'\)/)).toEqual(['src/components/settings/WaybillPrintCard.tsx']);
  });
});
