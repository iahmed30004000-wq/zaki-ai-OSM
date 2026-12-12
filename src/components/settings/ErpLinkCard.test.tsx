// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { ErpLinkCard } from './ErpLinkCard';

/**
 * THE OWNER'S TWO SWITCHES ON «إعدادات النظام» (S26c-5): drawn for the owner only; every change asks first, in plain words; «شغّال» is shut with its reason and cannot be clicked.
 */
const VIEW = {
  link: false,
  countries: [
    { id: 'k1', name: 'بلد أ', mode: 'OFF', onAllowed: false, onReason: 'ما بينفتح قبل ما يخلص الجرد الافتتاحي لمخازن هالبلد ويتعتمد.' },
    { id: 'k2', name: 'بلد ب', mode: 'SHADOW', onAllowed: false, onReason: 'ما بينفتح قبل ما يخلص الجرد الافتتاحي لمخازن هالبلد ويتعتمد.' },
  ],
};
let door = 200;
let puts: { url: string; body: any }[] = [];
let putAnswer: { status: number; body: unknown } | null = null;

beforeEach(() => {
  door = 200;
  puts = [];
  putAnswer = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      puts.push({ url, body: JSON.parse(String(init.body)) });
      const a = putAnswer ?? { status: 200, body: { ...VIEW, link: true } };
      return { ok: a.status < 300, status: a.status, json: async () => a.body };
    }
    return { ok: door === 200, status: door, json: async () => (door === 200 ? VIEW : { error: 'x' }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the card', () => {
  it('draws nothing when the door says no (not the owner)', async () => {
    door = 403;
    const { container } = render(<ErpLinkCard />);
    await act(async () => { await Promise.resolve(); });
    expect(container.textContent).toBe('');
  });

  it('«شغّال» is greyed with its reason written under the country, and a click does nothing', async () => {
    render(<ErpLinkCard />);
    await screen.findByText('بلد أ');
    for (const b of screen.getAllByRole('button', { name: 'شغّال' })) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(screen.getAllByText(/الجرد الافتتاحي/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(puts).toEqual([]);
  });

  it('a country’s mode asks first (with what it does), writes only on «أكّد التغيير», and «تراجع» writes nothing', async () => {
    render(<ErpLinkCard />);
    await screen.findByText('بلد أ');
    fireEvent.click(screen.getAllByRole('button', { name: 'مراقبة' })[0]);
    const ask = await screen.findByRole('alertdialog');
    expect(ask.textContent).toContain('النظام القديم بيضل هو اللي بيقرّر');
    expect(puts).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(puts).toEqual([]);

    fireEvent.click(screen.getAllByRole('button', { name: 'مراقبة' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'أكّد التغيير' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({ url: '/api/settings/erp-link', body: { kind: 'country', countryId: 'k1', mode: 'SHADOW' } });
  });

  it('the link: «شغّل الربط» → asks → «أكّد التغيير» sends {kind:link,on:true}', async () => {
    render(<ErpLinkCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'شغّل الربط' }));
    expect((await screen.findByRole('alertdialog')).textContent).toContain('ما بيغيّر أي طلب ولا مخزون ولا مبلغ');
    fireEvent.click(screen.getByRole('button', { name: 'أكّد التغيير' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].body).toEqual({ kind: 'link', on: true });
    await screen.findByText('انحفظ التغيير.');
    expect(screen.getByText('الربط شغّال')).toBeTruthy();
  });

  it('a refusal of the door is said as it is, and the question stays open', async () => {
    putAnswer = { status: 409, body: { error: '«شغّال» ما بينفتح قبل ما يخلص الجرد الافتتاحي.', code: 'OPENING_COUNT_PENDING' } };
    render(<ErpLinkCard />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'مراقبة' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'أكّد التغيير' }));
    await screen.findByText(/الجرد الافتتاحي\./);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });

  it('the question opens under the control that was pressed, and warns when the order is wrong', async () => {
    render(<ErpLinkCard />);
    await screen.findByText('بلد أ');
    fireEvent.click(screen.getAllByRole('button', { name: 'مراقبة' })[0]);
    const ask = await screen.findByRole('alertdialog');
    expect(ask.closest('li')?.textContent).toContain('بلد أ'); // inside that country's row
    expect(ask.textContent).toContain('الربط مطفي هسا'); // «مراقبة» while the link is off
  });

  it('only «أكّد التغيير» is the filled button; the current mode is marked, not filled', async () => {
    render(<ErpLinkCard />);
    await screen.findByText('بلد أ');
    const now = screen.getAllByRole('button', { name: 'مطفي' })[0];
    expect(now.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getAllByRole('button', { name: 'مراقبة' })[0]);
    await screen.findByRole('alertdialog');
    const filled = screen.getAllByRole('button').filter((b) => b.className.includes('bg-[var(--sys-primary)]'));
    expect(filled.map((b) => b.textContent)).toEqual(['أكّد التغيير']);
  });
});
