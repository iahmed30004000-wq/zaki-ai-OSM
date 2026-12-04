// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ProFrame } from './ProFrame';

/**
 * RL-A — A3: the pro editor is a workspace under the top bar: no page scroll, the editor takes the height the window leaves — measured, with no fixed number of pixels — and the stylesheet that draws it is whole
 * (the old one lost the tail of a block, so every RE4e rule after it was nested under `.zre-tb` and never applied: a black minimap, an unstyled zoom bar).
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-zre-ws');
});

const tablet = (matches: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));

describe('the workspace frame', () => {
  it('from a tablet up: the frame is the workspace, the page is locked, and the editor\'s height is the frame\'s height minus where the editor starts', () => {
    tablet(true);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(560);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.hasAttribute('data-editor-pro') ? 130 : 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });
    const { container, unmount } = render(
      <ProFrame active>
        <div data-editor-pro />
      </ProFrame>,
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).toBe('zre-ws');
    expect(document.documentElement.hasAttribute('data-zre-ws')).toBe(true);
    expect(frame.style.getPropertyValue('--zre-pro-h')).toBe('430px');
    unmount();
    expect(document.documentElement.hasAttribute('data-zre-ws')).toBe(false);
  });
  it('NEGATIVE: on a phone, or when the pro mode is not on, the frame is a bare wrapper — no class, no lock, no measured height', () => {
    tablet(false);
    const phone = render(
      <ProFrame active>
        <div data-editor-pro />
      </ProFrame>,
    );
    expect(document.documentElement.hasAttribute('data-zre-ws')).toBe(false);
    expect((phone.container.firstElementChild as HTMLElement).style.getPropertyValue('--zre-pro-h')).toBe('');
    cleanup();
    tablet(true);
    const off = render(<ProFrame active={false}>x</ProFrame>);
    expect((off.container.firstElementChild as HTMLElement).className).toBe('');
    expect(document.documentElement.hasAttribute('data-zre-ws')).toBe(false);
  });
});

describe('the editor stylesheet is whole and draws the frame', () => {
  const raw = readFileSync(join(process.cwd(), 'src/components/confirmation/rules-editor/shell/rules-editor.css'), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

  it('every rule is closed before the next one starts: no block nests another (a lost `}` made RE4e\'s rules dead)', () => {
    let depth = 0;
    let atRules = 0;
    for (const line of css.split('\n')) {
      if (/^@media|^@supports|^@keyframes/.test(line)) atRules++;
      // a style rule at depth 1 outside an at-rule is a nested one
      if (depth >= 1 && atRules === 0 && /^\.[\w-]/.test(line)) throw new Error(`nested rule: ${line}`);
      for (const ch of line) {
        if (ch === '{') depth++;
        if (ch === '}') {
          depth--;
          if (depth === 0) atRules = 0;
        }
        expect(depth).toBeGreaterThanOrEqual(0);
      }
    }
    expect(depth).toBe(0);
  });
  it('the minimap and the zoom field are styled at the top level', () => {
    expect(css).toMatch(/\n\.zre-pm-bar\s*\{/);
    expect(css).toMatch(/\n\.zre-pm-zoom,/);
    expect(css).not.toMatch(/:is\(\.zre-tb/);
  });
  it('the frame: pinned under the header (its published height), beside the side menu, the page locked, the editor as tall as measured', () => {
    expect(css).toMatch(/\.zre-ws\s*\{[^}]*position:\s*fixed;[^}]*inset-block:\s*var\(--sys-header-h, 0px\) 0;[^}]*inset-inline:\s*var\(--shell-nav, 0px\) 0;[^}]*overflow:\s*auto/);
    expect(css).toMatch(/html\[data-zre-ws\],\s*html\[data-zre-ws\] body\s*\{[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/\.zre-ws \[data-editor-pro\]\s*\{[^}]*block-size:\s*var\(--zre-pro-h, auto\)/);
    expect(css).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.zre-ws/);
  });
});
