// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RowMenu } from './RowMenu';

/**
 * «متابعة الشحن على الموبايل… لما اضغط ثلاث نقاط المفروض تظهر كاملة» (the owner, 09/12, with a screenshot).
 *
 * On a phone's card the «⋮» button is at the card's LEFT edge (the last thing in an RTL row). The list used to hang from the
 * button's right edge and ran off the screen to the left, cutting «استلم جزءاً» and «تحويل» to «استـ» and «تحـ».
 */
const W = 375;
const H = 812;
const LIST_W = 160;
const LIST_H = 130;

let rect = { left: 0, right: 0, top: 0, bottom: 0 };
const saved: Record<string, PropertyDescriptor | undefined> = {};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: W });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: H });
  saved.w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  saved.h = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() { return (this as HTMLElement).getAttribute('role') === 'menu' ? LIST_W : 0; },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() { return (this as HTMLElement).getAttribute('role') === 'menu' ? LIST_H : 0; },
  });
});

afterEach(() => {
  cleanup();
  if (saved.w) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', saved.w);
  if (saved.h) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', saved.h);
});

function openAt(r: typeof rect) {
  rect = r;
  render(
    <RowMenu>
      <button type="button">استلم جزءاً</button>
      <button type="button">تحويل</button>
      <button type="button">ملاحظة</button>
    </RowMenu>,
  );
  const button = screen.getByRole('button', { name: 'المزيد' });
  (button.parentElement as HTMLElement).getBoundingClientRect = () => ({ ...rect, width: rect.right - rect.left, height: rect.bottom - rect.top, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
  fireEvent.click(button);
  const menu = screen.getByRole('menu', { hidden: true });
  const right = parseFloat(menu.style.right);
  const top = parseFloat(menu.style.top);
  return { menu, right, top, left: W - right - LIST_W };
}

describe('the «⋮» list on a phone', () => {
  it('the button at the card’s left edge: the whole list is on the screen', () => {
    const { left, right, menu } = openAt({ left: 24, right: 64, top: 400, bottom: 440 });
    expect(left, 'الليستة طالعة برّا الشاشة من الشمال').toBeGreaterThanOrEqual(8);
    expect(right).toBeGreaterThanOrEqual(8);
    expect(menu.style.visibility).not.toBe('hidden');
    expect(menu.style.position).toBe('fixed');
  });

  it('the button at the row’s end on a wide screen: the list still opens under it, inward, as before', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    rect = { left: 1180, right: 1220, top: 300, bottom: 340 };
    render(<RowMenu><button type="button">تحويل</button></RowMenu>);
    const button = screen.getByRole('button', { name: 'المزيد' });
    (button.parentElement as HTMLElement).getBoundingClientRect = () => ({ ...rect, width: 40, height: 40, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
    fireEvent.click(button);
    const menu = screen.getByRole('menu', { hidden: true });
    expect(parseFloat(menu.style.right)).toBe(1280 - 1220);
    expect(parseFloat(menu.style.top)).toBe(344);
  });

  it('no room under the button (the last card): it opens upward instead of off the bottom', () => {
    const { top } = openAt({ left: 24, right: 64, top: 760, bottom: 800 });
    expect(top + LIST_H, 'الليستة طالعة من تحت').toBeLessThanOrEqual(H - 8);
    expect(top).toBe(760 - 4 - LIST_H);
  });

  it('and never wider than the screen', () => {
    const { menu } = openAt({ left: 24, right: 64, top: 400, bottom: 440 });
    expect(menu.style.maxWidth).toBe('calc(100vw - 16px)');
  });
});
