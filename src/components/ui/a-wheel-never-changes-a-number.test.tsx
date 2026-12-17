// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { dashboardFiles, stripComments } from '@/lib/guard-source';
import { Input, blurOnWheel } from './Input';
import { blurOnWheel as fromTheLeanModule } from '@/lib/blur-on-wheel';

/**
 * A WHEEL OVER A FOCUSED NUMBER BOX DOES NOT CHANGE THE NUMBER (A-135, audit F-49).
 *
 * A browser steps a FOCUSED `type="number"` box by one on every wheel notch while the pointer is on it. A treasurer types 250,
 * rolls the wheel to scroll a long dialog, nothing scrolls, and 249 is saved — nothing on the screen marks it. The audit ran it
 * in Chrome: focused 250 → 249; with the box let go of on the wheel, 250 stays. jsdom does not step a number box, so what is
 * held here is the guard itself: the box lets go of the focus on the wheel, and no number box is drawn without it.
 */

afterEach(cleanup);

describe('the kit’s number box', () => {
  it('lets go of the focus on the wheel, so the wheel scrolls the page instead of stepping the figure', () => {
    render(<Input label="المبلغ" type="number" defaultValue="250" />);
    const box = screen.getByLabelText('المبلغ') as HTMLInputElement;
    box.focus();
    expect(document.activeElement).toBe(box);
    fireEvent.wheel(box, { deltaY: 100 });
    expect(document.activeElement, 'العجلة فوق خانة رقم مركّز عليها بتغيّر الرقم').not.toBe(box);
    expect(box.value).toBe('250');
  });

  it('and the caller’s own wheel handler still runs', () => {
    const own = vi.fn();
    render(<Input label="المبلغ" type="number" onWheel={own} />);
    const box = screen.getByLabelText('المبلغ');
    box.focus();
    fireEvent.wheel(box, { deltaY: 100 });
    expect(own).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(box);
  });

  it('NEGATIVE: a text box keeps her focus — the wheel changes nothing there, and taking it away would only lose her place', () => {
    render(<Input label="الاسم" type="text" />);
    const box = screen.getByLabelText('الاسم');
    box.focus();
    fireEvent.wheel(box, { deltaY: 100 });
    expect(document.activeElement).toBe(box);
  });
});

describe('the guard weighs only itself', () => {
  it('lives in a module with no imports, and the kit re-exports that same function', async () => {
    expect(blurOnWheel).toBe(fromTheLeanModule);
    const { readFileSync } = await import('node:fs');
    const src = stripComments(readFileSync('src/lib/blur-on-wheel.ts', 'utf8'));
    expect(src, 'وحدة حارس العجلة صار فيها استيراد — بتكبّر الصفحات اللي إلها سقف').not.toMatch(/^\s*import\b/m);
  });
});

describe('a number box written by hand', () => {
  it('lets go the same way with `onWheel={blurOnWheel}`, and an unfocused one is left alone', () => {
    render(
      <>
        <input aria-label="الكمية" type="number" defaultValue="3" onWheel={blurOnWheel} />
        <input aria-label="غيرها" type="text" />
      </>
    );
    const box = screen.getByLabelText('الكمية');
    const other = screen.getByLabelText('غيرها');
    other.focus();
    fireEvent.wheel(box, { deltaY: 100 });
    expect(document.activeElement, 'خانة مش مركّز عليها شالت التركيز من خانة تانية').toBe(other);
    box.focus();
    fireEvent.wheel(box, { deltaY: 100 });
    expect(document.activeElement).not.toBe(box);
  });
});

/**
 * THE GUARD. Every `type="number"` box in the dashboard is either the kit's `Input` (which carries the guard above) or a
 * hand-written `<input>` that carries `onWheel={blurOnWheel}`. A component that draws its own number box from a `type` it is
 * given is named here with the hand-written box that holds the guard.
 *
 * Left out, and said so: the storefront's and the landing editor's files are another agent's work (AGENTS.md «Who owns what»);
 * their number boxes (`storefront/CartView.tsx` · `landing-editor/AfterOrderPanel.tsx`) are a backlog row, not this guard's.
 */
const OTHER_OWNER = ['/components/storefront/', '/components/landing-editor/', '/components/landing/', '/components/store/'];
/** Components that take `type` and draw a guarded `<input>` themselves: where, and the tag. */
const GUARDED_WRAPPERS: Record<string, string[]> = {
  '/src/components/confirmation/rules-editor/pro/panels/PropertiesPanel.tsx': ['Field'],
};

/**
 * The opening tag that holds the attribute at `at`: from its `<` to its `>` (braces counted, so `=>` inside is not the end).
 *
 * Text, not a parser — its limits, said: the tag's start is the last `<` before the attribute, so a `<` inside an earlier
 * attribute of the same tag (a comparison `a < b` in an inline handler) would be taken for it; a `>` inside a quoted string
 * attribute ends the tag early; and a box whose `type` is computed (`type={kind}`) is not seen at all — a component that draws
 * one is named in `GUARDED_WRAPPERS`. None of these shapes is in the tree today; the count below (`seen`) would drop if the
 * walk stopped finding the boxes it is about.
 */
function tagAround(src: string, at: number): { name: string; text: string } {
  const start = src.lastIndexOf('<', at);
  let depth = 0;
  let end = start;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) {
      end = i;
      break;
    }
  }
  return { name: /^<([A-Za-z.]+)/.exec(src.slice(start))?.[1] ?? '', text: src.slice(start, end + 1) };
}

describe('no number box is drawn without the guard', () => {
  it('every `type="number"` box outside the kit is the kit’s Input, or a hand-written box with `onWheel={blurOnWheel}`', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const f of dashboardFiles()) {
      if (f.rel.startsWith('/src/components/ui/') || OTHER_OWNER.some((o) => f.rel.includes(o))) continue;
      const src = stripComments(f.src);
      for (const m of src.matchAll(/type=(?:"number"|\{\s*'number'\s*\}|\{\s*"number"\s*\})/g)) {
        seen++;
        const tag = tagAround(src, m.index);
        const line = src.slice(0, m.index).split('\n').length;
        if (tag.name === 'Input') continue;
        if (tag.name === 'input' && tag.text.includes('onWheel={blurOnWheel}')) continue;
        if (GUARDED_WRAPPERS[f.rel]?.includes(tag.name)) continue;
        bad.push(`${f.rel}:${line} <${tag.name}>`);
      }
    }
    // The walk found the boxes it is about (the audit counted 124; a guard that reads nothing proves nothing).
    expect(seen).toBeGreaterThan(100);
    expect(bad, `خانات رقم بلا حارس العجلة:\n${bad.join('\n')}`).toEqual([]);
  });

  it('and each named wrapper still draws its box with the guard', () => {
    for (const [rel, tags] of Object.entries(GUARDED_WRAPPERS)) {
      const file = dashboardFiles().find((f) => f.rel === rel);
      expect(file, `${rel} راح`).toBeTruthy();
      const src = stripComments(file!.src);
      for (const name of tags) {
        const body = src.slice(src.search(new RegExp(`function ${name}\\b`)));
        const box = /<input\b[^]*?\/>/.exec(body)?.[0] ?? '';
        expect(box, `${rel} › ${name}`).toContain('onWheel={blurOnWheel}');
      }
    }
  });
});
