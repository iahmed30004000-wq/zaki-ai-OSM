// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-48 / A-020 — THE ORDER WINDOW READS THE GOVERNORATES ONCE, NOT ONCE PER CARD.
 *
 * One opening of the order window fired `/api/geo/regions` four times (the customer card, the decisions' dialogs, the governorate field…):
 * every card called `useRegions`, and every call is a read. The window now reads once (`RegionsProvider`, when it opens) and the cards
 * under it share the answer; outside a window nothing changed (each form still reads for itself); a shut window reads nothing, and the
 * next opening reads afresh (a country may have changed).
 * ═══════════════════════════════════════════════════════════════════════
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));

import { useRegions } from './useRegions';
import { RegionsProvider } from './RegionsProvider';

function Card({ name }: { name: string }) {
  const { regions, countryName } = useRegions();
  return <p data-testid={name}>{countryName}:{regions.map((r) => r.name).join(',')}</p>;
}

const answer = (country: string, names: string[]) => ({
  country: { name: country, currencyCode: 'JOD', minorUnit: 3 },
  regions: names.map((n, i) => ({ id: `r${i}`, name: n })),
});

beforeEach(() => {
  apiJson.mockReset().mockResolvedValue(answer('الأردن', ['عمّان', 'إربد']));
});
afterEach(cleanup);

describe('the window', () => {
  it('four cards under the window read the governorates ONCE, and all four show them', async () => {
    await act(async () => {
      render(
        <RegionsProvider>
          <Card name="a" /> <Card name="b" /> <Card name="c" /> <Card name="d" />
        </RegionsProvider>
      );
    });
    expect(apiJson).toHaveBeenCalledTimes(1);
    expect(apiJson).toHaveBeenCalledWith('/api/geo/regions');
    for (const id of ['a', 'b', 'c', 'd']) expect(screen.getByTestId(id).textContent).toBe('الأردن:عمّان,إربد');
  });

  it('a shut window reads nothing; its opening reads once; the next opening reads afresh', async () => {
    const view = (open: boolean) => (
      <RegionsProvider enabled={open}>
        <Card name="a" />
        <Card name="b" />
      </RegionsProvider>
    );
    const { rerender } = render(view(false));
    await act(async () => undefined);
    expect(apiJson).not.toHaveBeenCalled();
    await act(async () => rerender(view(true)));
    expect(apiJson).toHaveBeenCalledTimes(1);
    await act(async () => rerender(view(false)));
    apiJson.mockResolvedValue(answer('سوريا', ['دمشق']));
    // the next opening: the previous country's list is GONE while the new read is on its way (and stays gone if it fails)
    let release: (v: unknown) => void = () => undefined;
    apiJson.mockImplementation(() => new Promise((r) => (release = r)));
    await act(async () => rerender(view(true)));
    expect(apiJson).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('a').textContent).toBe(':');
    await act(async () => release(answer('سوريا', ['دمشق'])));
    expect(screen.getByTestId('a').textContent).toBe('سوريا:دمشق');
  });

  it('a failed read leaves no list of the previous opening', async () => {
    const view = (open: boolean) => (
      <RegionsProvider enabled={open}>
        <Card name="a" />
      </RegionsProvider>
    );
    const { rerender } = render(view(true));
    await act(async () => undefined);
    expect(screen.getByTestId('a').textContent).toBe('الأردن:عمّان,إربد');
    await act(async () => rerender(view(false)));
    apiJson.mockRejectedValue(new Error('down'));
    await act(async () => rerender(view(true)));
    expect(screen.getByTestId('a').textContent).toBe(':');
  });

  it('outside a window nothing changed: each form reads for itself', async () => {
    await act(async () => {
      render(
        <>
          <Card name="a" />
          <Card name="b" />
        </>
      );
    });
    expect(apiJson).toHaveBeenCalledTimes(2);
  });

  it('the order window mounts the provider around everything it draws, open only while the window is', () => {
    const src = readFileSync('src/components/orders/OrderDetailModal.tsx', 'utf8');
    expect(src).toMatch(/<RegionsProvider enabled=\{props\.isOpen\}>\s*<OrderDetailWindow \{\.\.\.props\} \/>/);
  });
});
