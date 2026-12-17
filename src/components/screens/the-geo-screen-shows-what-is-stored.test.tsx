// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-46 (A-122) — «البلدان والمتاجر» SHOWS WHAT IS STORED.
 *
 *  · A refused «المنطقة الزمنية» / «بادئة البلد» used to stay in its box as if saved (the box kept `Asia/Aman` while the server kept
 *    `Asia/Amman`). Now the box goes back to the stored value, like the working-hours fields.
 *  · Two quick presses on «أيام العطلة» sent two lists built from the same old one: the second replaced the first. Now the day buttons
 *    are locked while a save is in flight, and the next press builds on what the server answered — both days end saved.
 */

const { api, user, live } = vi.hoisted(() => ({ api: vi.fn(), user: { current: null as unknown }, live: { load: null as null | (() => unknown) } }));

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/settings/geo',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: user.current }) }));
vi.mock('@/components/settings/StorefrontSettings', () => ({ StorefrontSettings: () => null }));
vi.mock('@/components/settings/StoreIdentityCard', () => ({ StoreIdentityCard: () => null }));
// The live refresh as a handle: the test decides when «another window's save» is read.
vi.mock('@/hooks/useLiveRefresh', async () => {
  const { useEffect } = await import('react');
  return {
    useLiveRefresh: (load: () => unknown) => {
      live.load = load;
      useEffect(() => {
        void load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
    },
  };
});

import { GeoSettingsScreen } from './GeoSettingsScreen';
import { ConfirmProvider } from '@/components/ui/Confirm';
import { ToastProvider } from '@/components/ui/Toast';

const manager = { id: 'u1', role: 'COMPANY_ADMIN', permissions: ['geo.view', 'geo.manage'] };

/** The stored country — what the server answers and what each PATCH changes. */
let country: Record<string, unknown>;
let calls: { url: string; method: string; body?: Record<string, unknown> }[];
/** A PATCH waits here until the test lets it answer, so two presses can overlap. */
let gate: { hold: boolean; waiting: (() => void)[] };
let refuseWith: Error | null;
/** When set, the reload of the countries fails (the PATCH itself went through). */
let listFails: boolean;

beforeEach(() => {
  vi.clearAllMocks();
  user.current = manager;
  calls = [];
  gate = { hold: false, waiting: [] };
  refuseWith = null;
  listFails = false;
  country = {
    id: 'c1', code: 'JO', name: 'الأردن', currencyCode: 'JOD', minorUnit: 3, workHoursStart: '09:00', workHoursEnd: '17:00',
    weekendDays: [5], timezone: 'Asia/Amman', orderPrefix: 'ORD', allowNegativeStock: false, isActive: true,
    stores: [], _count: { regions: 0, orders: 0 },
  };
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (method === 'PATCH') {
      if (gate.hold) await new Promise<void>((resolve) => gate.waiting.push(resolve));
      if (refuseWith) throw refuseWith;
      // The server applies the body to what it has NOW — so a list built from an old one replaces the newer one.
      country = { ...country, ...body };
      return { country };
    }
    if (url === '/api/geo/countries') {
      if (listFails) throw new Error('تعذر تحميل البلدان');
      return { countries: [country] };
    }
    if (url === '/api/geo/stores/usage') return { stores: {} };
    if (url === '/api/geo/countries/c1/regions') return { regions: [], usage: {} };
    throw new Error(`unexpected ${method} ${url}`);
  });
});
afterEach(() => cleanup());

const patches = () => calls.filter((c) => c.method === 'PATCH');

async function open() {
  render(
    <ToastProvider>
      <ConfirmProvider>
        <GeoSettingsScreen />
      </ConfirmProvider>
    </ToastProvider>
  );
  await screen.findByText('الأردن');
  fireEvent.click(screen.getByRole('button', { name: 'الإعدادات' }));
  await screen.findByLabelText('المنطقة الزمنية');
}

const edit = (input: HTMLInputElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

describe('a refused text box goes back to what is stored', () => {
  it('a refused timezone: the server sentence is shown and the box shows the stored zone again', async () => {
    refuseWith = new Error('منطقة زمنية غير صالحة');
    await open();
    const tz = screen.getByLabelText('المنطقة الزمنية') as HTMLInputElement;
    edit(tz, 'Asia/Aman');
    expect(await screen.findByText('منطقة زمنية غير صالحة')).toBeTruthy();
    await waitFor(() => expect(tz.value).toBe('Asia/Amman'));
    expect(patches()).toHaveLength(1);
  });

  it('a refused country prefix goes back the same way', async () => {
    refuseWith = new Error('البادئة مش صالحة');
    await open();
    const prefix = screen.getByLabelText(/بادئة البلد/) as HTMLInputElement;
    edit(prefix, 'X Y');
    expect(await screen.findByText('البادئة مش صالحة')).toBeTruthy();
    await waitFor(() => expect(prefix.value).toBe('ORD'));
  });

  it('«sy» typed over a stored «SY»: nothing to save, and the box shows «SY»', async () => {
    country = { ...country, orderPrefix: 'SY' };
    await open();
    const prefix = screen.getByLabelText(/بادئة البلد/) as HTMLInputElement;
    edit(prefix, 'sy');
    await waitFor(() => expect(prefix.value).toBe('SY'));
    expect(patches()).toHaveLength(0);
  });

  it('a refusal puts back the LATEST stored value, not the one there when the box was left', async () => {
    await open();
    const tz = screen.getByLabelText('المنطقة الزمنية') as HTMLInputElement;
    gate.hold = true;
    refuseWith = new Error('منطقة زمنية غير صالحة');
    edit(tz, 'Asia/Aman');
    await waitFor(() => expect(patches()).toHaveLength(1));
    // Meanwhile another window saved a new zone, and this screen read it (a live refresh).
    country = { ...country, timezone: 'Asia/Damascus' };
    await act(async () => {
      await live.load?.();
    });
    await act(async () => {
      gate.waiting.splice(0).forEach((go) => go());
    });
    await waitFor(() => expect(tz.value).toBe('Asia/Damascus'));
  });

  it('an accepted prefix shows the stored spelling (upper case), not what was typed', async () => {
    await open();
    const prefix = screen.getByLabelText(/بادئة البلد/) as HTMLInputElement;
    edit(prefix, 'jo');
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0].body).toEqual({ orderPrefix: 'JO' });
    await waitFor(() => expect(prefix.value).toBe('JO'));
  });
});

describe('«أيام العطلة»: two quick presses', () => {
  it('the second press waits for the first: both days end saved', async () => {
    await open();
    gate.hold = true;
    fireEvent.click(screen.getByRole('button', { name: 'السبت' }));
    await waitFor(() => expect(patches()).toHaveLength(1));
    // While the first is in flight the day buttons are locked: a second press sends nothing.
    const sunday = screen.getByRole('button', { name: 'الأحد' }) as HTMLButtonElement;
    expect(sunday.disabled).toBe(true);
    fireEvent.click(sunday);
    expect(patches()).toHaveLength(1);

    gate.hold = false;
    await act(async () => {
      gate.waiting.splice(0).forEach((go) => go());
    });
    await waitFor(() => expect((screen.getByRole('button', { name: 'الأحد' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'الأحد' }));
    await waitFor(() => expect(patches()).toHaveLength(2));
    // The second list is built on the first one's answer.
    await waitFor(() => expect([...(country.weekendDays as number[])].sort()).toEqual([0, 5, 6].sort()));
    expect((patches()[1].body?.weekendDays as number[]).slice().sort()).toEqual([0, 5, 6].sort());
  });

  it('a reload that fails after a saved press does not lose the day: the next press builds on the PATCH answer', async () => {
    await open();
    listFails = true;
    fireEvent.click(screen.getByRole('button', { name: 'السبت' }));
    await waitFor(() => expect(patches()).toHaveLength(1));
    await waitFor(() => expect((screen.getByRole('button', { name: 'السبت' }) as HTMLButtonElement).getAttribute('aria-pressed')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: 'الأحد' }));
    await waitFor(() => expect(patches()).toHaveLength(2));
    expect((patches()[1].body?.weekendDays as number[]).slice().sort()).toEqual([0, 5, 6].sort());
    await waitFor(() => expect([...(country.weekendDays as number[])].sort()).toEqual([0, 5, 6].sort()));
  });
});
