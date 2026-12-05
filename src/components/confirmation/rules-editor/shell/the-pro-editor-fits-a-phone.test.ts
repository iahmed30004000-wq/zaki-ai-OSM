import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * MP1 — THE PRO EDITOR ON A PHONE (390). Pinned from the stylesheet (layout only; the before/after shots are in docs/mobile-pro/):
 * the four panel tabs share one row with no scrollbar · the section pills wrap instead of scrolling out of sight · the editor fills the window · and the desktop rules of the same selectors are untouched.
 */
const css = readFileSync(join(process.cwd(), 'src/components/confirmation/rules-editor/shell/rules-editor.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const phone = css.slice(css.indexOf('@media (max-width: 767px)'));
const rule = (scope: string, selector: string) => scope.match(new RegExp(`${selector.replace(/[.[\]()^'>]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

describe('the pro editor fits a phone', () => {
  it('the dock tabs are one row of equal cells, not a scroller', () => {
    const tabs = rule(phone, '.zre-dock-narrow .zre-dock-tabs');
    expect(tabs).toMatch(/display:\s*grid/);
    expect(tabs).toMatch(/minmax\(0,\s*1fr\)/);
    expect(tabs).toMatch(/overflow:\s*visible/);
    expect(rule(phone, '.zre-dock-narrow .zre-dock-tab')).toMatch(/min-width:\s*0/);
  });
  it('the section pills wrap on the pro screen', () => {
    expect(phone).toMatch(/body:has\(\[data-pro-editor\]\) nav\[aria-label\^='أقسام'\] > ul\s*\{[^}]*flex-wrap:\s*wrap/);
  });
  it('the editor takes the height the window leaves and the tabs stay above the bottom bar', () => {
    expect(rule(phone, '.zre-pro-mount')).toMatch(/min-block-size:\s*calc\(100dvh/);
    expect(phone).toMatch(/\.zre-pro-panels\s*\{[^}]*position:\s*sticky[^}]*--sys-mobile-nav-h/);
  });
  it('NEGATIVE: the desktop rules are not changed by the phone block', () => {
    const desktop = css.slice(0, css.indexOf('@media (max-width: 767px)'));
    expect(rule(desktop, '.zre-dock-tabs')).toMatch(/overflow-x:\s*auto/);
    expect(rule(desktop, '.zre-pro-panels')).toMatch(/flex:\s*0 0 clamp\(16rem, 22%, 22rem\)/);
  });
});
