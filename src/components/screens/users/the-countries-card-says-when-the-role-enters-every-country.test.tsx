// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «البلدان والمتاجر» SAYS WHEN IT CHANGES NOTHING (A-132, F-47 — D-43 «أ»).
 *
 * Whoever holds «إدارة البلدان والمتاجر» (`geo.manage`) enters every country (`seesAllCountries`). An admin narrowed a
 * manager to «الأردن», the card saved and showed one country — and she still entered Syria. The door now reads the
 * employee's own effective keys and says `entersEveryCountry`; for such a person the card says «هذا الموظف يدخل كل
 * البلدان», its boxes are shut and no save is offered. For anybody else it is exactly what it was.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({ access: {} as Record<string, unknown>, calls: [] as string[] }));

import { UserGeoAccessSection } from './UserAccessSections';

const COUNTRIES = [
  { id: 'c1', name: 'سوريا', stores: [{ id: 's1', name: 'متجر الشام' }] },
  { id: 'c2', name: 'الأردن', stores: [] },
];

beforeEach(() => {
  h.calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { method?: string }) => {
      h.calls.push(`${init?.method ?? 'GET'} ${url}`);
      const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
      if (url === '/api/geo/countries') return ok({ countries: COUNTRIES });
      return ok(h.access);
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const boxes = () => screen.getAllByRole('checkbox') as HTMLInputElement[];

describe('the countries card', () => {
  it('a holder of geo.manage: the sentence, every box shut, and no save — even for an admin who may edit', async () => {
    h.access = { countryIds: ['c2'], storeIds: [], entersEveryCountry: true };
    render(<UserGeoAccessSection userId="u7" canEdit />);
    await screen.findByText(/هذا الموظف يدخل كل البلدان/);
    expect(screen.getByText(/يُطبَّق إذا شلت الصلاحية/)).toBeTruthy();
    expect(boxes().length).toBe(3);
    // the saved choice is still shown, read-only: الأردن ticked
    expect((screen.getByRole('checkbox', { name: /^الأردن/ }) as HTMLInputElement).checked).toBe(true);
    expect(boxes().every((b) => b.disabled)).toBe(true);
    expect(screen.queryByRole('button', { name: /احفظ الوصول/ })).toBeNull();
    expect(h.calls.filter((c) => !c.startsWith('GET'))).toEqual([]);
  });

  it('NEGATIVE: an employee without it — the boxes open and the save is offered, as before; no sentence', async () => {
    h.access = { countryIds: ['c2'], storeIds: [], entersEveryCountry: false };
    render(<UserGeoAccessSection userId="u7" canEdit />);
    await screen.findByRole('checkbox', { name: /^سوريا/ });
    expect(screen.queryByText(/هذا الموظف يدخل كل البلدان/)).toBeNull();
    expect(boxes().every((b) => !b.disabled)).toBe(true);
    expect(screen.getByRole('button', { name: /احفظ الوصول/ })).toBeTruthy();
  });
});
