// Builds the harness with esbuild and takes the RE4e screenshots into docs/agents/rules-editor/shots/re4e/ (1280 desktop + 390 phone).
// usage: node scripts/re4e-shots/capture.mjs
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = process.cwd();
const tmp = join(root, 'scripts/re4e-shots/.out');
mkdirSync(tmp, { recursive: true });
await build({ entryPoints: [join(root, 'scripts/re4e-shots/harness.tsx')], bundle: true, outfile: join(tmp, 'h.js'), format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, alias: { '@': join(root, 'src') }, logLevel: 'error' });
const css = readFileSync(join(root, 'src/components/confirmation/rules-editor/shell/rules-editor.css'), 'utf8');
const sys = readFileSync(join(root, 'src/app/(system)/system.css'), 'utf8');
writeFileSync(join(tmp, 'index.html'), `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${sys}\n${css}</style></head><body style="margin:0;background:#050F1F"><div id="root"></div><script src="h.js"></script></body></html>`);
const out = join(root, 'docs/agents/rules-editor/shots/re4e');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, w, q] of [['1280', 1280, ''], ['390', 390, '?phone=1']]) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`file://${join(tmp, 'index.html')}${q}`);
  await page.waitForSelector('[data-view="coverage-heatmap"]');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(name, 'page horizontal overflow px:', overflow);
  if (name === '1280') {
    await page.screenshot({ path: join(out, '1280-minimap-heatmap-zoom.jpg'), type: 'jpeg', quality: 70, fullPage: true });
    await page.getByRole('button', { name: /مساحة عمل/ }).click();
    await page.screenshot({ path: join(out, '1280-workspace-menu.jpg'), type: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: 1280, height: 360 } });
  } else {
    await page.screenshot({ path: join(out, '390-minimap-card.jpg'), type: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: 390, height: 320 } });
    await page.locator('[data-view="coverage-heatmap"]').screenshot({ path: join(out, '390-heatmap-card.jpg'), type: 'jpeg', quality: 70 });
  }
  await page.close();
}
await browser.close();
