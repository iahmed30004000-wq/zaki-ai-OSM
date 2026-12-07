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
  it('PH1 — the dock tabs are ONE row that scrolls by finger, each tab its full size, the icon beside its word (no grid of squeezed cells)', () => {
    const tabs = rule(phone, '.zre-dock-narrow .zre-dock-tabs,\\s*.zre-phone-tabs');
    expect(tabs).toMatch(/display:\s*flex/);
    expect(tabs).toMatch(/flex-wrap:\s*nowrap/);
    expect(tabs).toMatch(/overflow-x:\s*auto/);
    expect(tabs).not.toMatch(/grid/);
    const tab = rule(phone, '.zre-dock-narrow .zre-dock-tab,\\s*.zre-phone-tab');
    expect(tab).toMatch(/flex:\s*none/);
    expect(tab).toMatch(/flex-direction:\s*row/);
    expect(tab).toMatch(/min-width:\s*max-content/);
    expect(tab).toMatch(/white-space:\s*nowrap/);
    expect(tab).toMatch(/font-size:\s*1rem/);
    expect(tab).not.toMatch(/flex-direction:\s*column/);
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
