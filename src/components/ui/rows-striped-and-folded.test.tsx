// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { Rows } from './Rows';

/**
 * DEFINITION OF DONE — `Rows` CAN DRAW EACH ROW APART AND FOLD AN ANSWERED ONE (the owner, 13/12, the matching screen)
 *
 *  1. `striped`: a stronger line above every row and every other row on the surface token — on the desk's table and on the phone's cards.
 *  2. `collapse`: a row that returns a line is drawn as that ONE line (a button, `aria-expanded`), the whole row is not in the page;
 *     pressing the line opens the row (the line stays on top), pressing it again folds it; a row that returns nothing is whole.
 *  3. What she opened is kept by key while the list stays mounted: new rows swapped in place (a reload) do not shut it.
 *  4. Every row carries `data-row-key` — the handle the arrows use to scroll to a card.
 *  5. OFF by default: a list that asks for neither is drawn as it was (no row gets the new classes).
 */
afterEach(cleanup);

interface Row { id: string; no: string; answered: string | null }
const rows: Row[] = [
  { id: 'a', no: 'ORD-1', answered: null },
  { id: 'b', no: 'ORD-2', answered: 'اعتُمد رقم الشركة' },
  { id: 'c', no: 'ORD-3', answered: null },
  { id: 'd', no: 'ORD-4', answered: 'قيد المراجعة' },
];
const columns = [
  { key: 'no', label: 'الطلب', primary: true, render: (r: Row) => r.no },
  { key: 'body', label: 'التفاصيل', render: (r: Row) => `تفاصيل ${r.no}` },
];
const collapse = (r: Row) => (r.answered ? <span>{r.no} · {r.answered}</span> : null);
const deskRows = () => Array.from(document.querySelectorAll('table tbody tr'));

describe('striped', () => {
  it('draws a heavier line above each desk row and puts every other one on the surface token', () => {
    render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} striped />);
    const trs = deskRows();
    expect(trs).toHaveLength(4);
    for (const tr of trs) expect(tr.className).toContain('border-t-2');
    expect(trs.map((tr) => tr.className.includes('bg-[var(--sys-surface)]'))).toEqual([false, true, false, true]);
  });

  it('does the same for the phone’s cards, with more air between them', () => {
    render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} striped />);
    const list = document.querySelector('ul')!;
    expect(list.className).toContain('space-y-3');
    const cards = Array.from(list.children);
    expect(cards.map((c) => c.className.includes('bg-[var(--sys-surface)]'))).toEqual([false, true, false, true]);
    for (const c of cards) expect(c.className).toContain('border-2');
  });

  it('is off by default: no row of a list that did not ask carries a new class', () => {
    render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} />);
    for (const tr of deskRows()) expect(tr.className.trim()).toBe('');
    expect(document.querySelector('ul')!.className).toBe('space-y-2 md:hidden');
    expect(document.body.innerHTML).not.toContain('scroll-mt-24');
  });
});

describe('collapse', () => {
  it('an answered row is one line, an open row is whole', () => {
    render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    expect(screen.queryAllByText('تفاصيل ORD-2')).toHaveLength(0);
    expect(screen.queryAllByText('تفاصيل ORD-4')).toHaveLength(0);
    expect(screen.getAllByText('تفاصيل ORD-1').length).toBeGreaterThan(0);
    const lines = screen.getAllByRole('button', { name: /ORD-2 · اعتُمد رقم الشركة/ });
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0].getAttribute('aria-expanded')).toBe('false');
  });

  it('a tap opens the row under its line, a second tap folds it again', () => {
    render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    const line = () => screen.getAllByRole('button', { name: /ORD-2/ })[0];
    fireEvent.click(line());
    expect(screen.getAllByText('تفاصيل ORD-2').length).toBeGreaterThan(0);
    expect(line().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(line());
    expect(screen.queryAllByText('تفاصيل ORD-2')).toHaveLength(0);
  });

  it('what she opened stays open when the rows are swapped in place', () => {
    const { rerender } = render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    fireEvent.click(screen.getAllByRole('button', { name: /ORD-2/ })[0]);
    rerender(<Rows rows={rows.map((r) => ({ ...r }))} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    expect(screen.getAllByText('تفاصيل ORD-2').length).toBeGreaterThan(0);
  });

  it('a row answered by the reload folds by itself', () => {
    const { rerender } = render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    expect(screen.getAllByText('تفاصيل ORD-1').length).toBeGreaterThan(0);
    rerender(<Rows rows={rows.map((r) => (r.id === 'a' ? { ...r, answered: 'رقمنا هو المعتمد' } : r))} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    expect(screen.queryAllByText('تفاصيل ORD-1')).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: /ORD-1 · رقمنا هو المعتمد/ }).length).toBeGreaterThan(0);
  });

  it('every row, whole or folded, carries its key for the arrows', () => {
    render(<Rows rows={rows} keyOf={(r) => r.id} columns={columns} collapse={collapse} />);
    for (const id of ['a', 'b', 'c', 'd']) expect(document.querySelectorAll(`[data-row-key="${id}"]`).length).toBeGreaterThanOrEqual(2); // the desk's and the phone's
  });
});
