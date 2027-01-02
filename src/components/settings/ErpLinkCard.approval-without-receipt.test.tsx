// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ErpLinkCard } from './ErpLinkCard';

/**
 * «اعتماد الكشف بلا إيصال» ON THE OWNER'S CARD (the owner's order of 2/1/2027): a section of its own, off by default, greyed with its reason while the link is off, and changed
 * only after the question — the same way every other switch of the card is.
 */
const VIEW = { link: true, approvalWithoutReceipt: false, countries: [{ id: 'k1', name: 'بلد أ', mode: 'OFF', onAllowed: false, onReason: 'x', moneyMode: 'SHADOW' }] };
let view: typeof VIEW = VIEW;
let puts: { body: any }[] = [];

beforeEach(() => {
  view = VIEW;
  puts = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      puts.push({ body });
      return { ok: true, status: 200, json: async () => ({ ...view, approvalWithoutReceipt: body.on }) };
    }
    return { ok: true, status: 200, json: async () => view };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const section = async () => within(await screen.findByRole('region', { name: 'اعتماد الكشف بلا إيصال' }).catch(async () => (await screen.findByLabelText('اعتماد الكشف بلا إيصال')) as HTMLElement));

describe('the section', () => {
  it('starts OFF, says what ON does, and asks before it writes — then sends kind «approvalNoReceipt»', async () => {
    render(<ErpLinkCard />);
    const s = await section();
    expect(s.getByText('مطفي')).toBeTruthy();
    fireEvent.click(s.getByRole('button', { name: 'شغّل' }));
    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByText(/بلا إيصال استلام وبلا ما تختار محفظة/)).toBeTruthy();
    expect(puts).toEqual([]);
    fireEvent.click(within(ask).getByRole('button', { name: 'أكّد التغيير' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].body).toEqual({ kind: 'approvalNoReceipt', on: true });
    await waitFor(() => expect(s.getByText('شغّال')).toBeTruthy());
  });

  it('«تراجع» writes nothing', async () => {
    render(<ErpLinkCard />);
    const s = await section();
    fireEvent.click(s.getByRole('button', { name: 'شغّل' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'تراجع' }));
    expect(puts).toEqual([]);
  });

  it('with the link OFF the button is grey and says «شغّل الربط أول» — nothing can be sent', async () => {
    view = { ...VIEW, link: false };
    render(<ErpLinkCard />);
    const s = await section();
    expect((s.getByRole('button', { name: 'شغّل' }) as HTMLButtonElement).disabled).toBe(true);
    expect(s.getByText('شغّل الربط أول.')).toBeTruthy();
  });
});
