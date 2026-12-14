// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { nextEndingAfter, offersLiveAt, useLiveOffers } from './use-live-offers';

/**
 * AN ENDED OFFER LEAVES THE CACHED PAGE ON ITS OWN (F44-1).
 * The page is built once and nothing runs at the moment an offer ends; the browser hides it by `endsAt`.
 */

const NOW = Date.parse('2026-12-14T10:00:00Z');
const at = (min: number) => new Date(NOW + min * 60_000);

describe('which offers are running', () => {
  it('drops the ended, keeps the untimed, and an offer ending exactly now is over', () => {
    const offers = [{ id: 'a', endsAt: at(-1) }, { id: 'b', endsAt: null }, { id: 'c' }, { id: 'd', endsAt: at(5) }, { id: 'e', endsAt: at(0) }];
    expect(offersLiveAt(offers, NOW).map((o) => o.id)).toEqual(['b', 'c', 'd']);
  });
  it('gives the same array back when nothing has ended (a page with no timed offer is untouched)', () => {
    const offers = [{ id: 'a' }, { id: 'b', endsAt: at(5) }];
    expect(offersLiveAt(offers, NOW)).toBe(offers);
  });
  it('reads an ISO string as the server sends it, and ignores one that is not a date', () => {
    expect(offersLiveAt([{ id: 'a', endsAt: at(-1).toISOString() }, { id: 'b', endsAt: 'nonsense' }], NOW).map((o) => o.id)).toEqual(['b']);
  });
  it('names the soonest ending still ahead', () => {
    expect(nextEndingAfter([{ endsAt: at(-3) }, { endsAt: at(9) }, { endsAt: at(4) }, {}], NOW)).toBe(at(4).getTime());
    expect(nextEndingAfter([{}, { endsAt: at(-3) }], NOW)).toBeNull();
  });
});

function Probe({ offers }: { offers: { id: string; endsAt?: Date | null }[] }) {
  const live = useLiveOffers(offers);
  return <ul>{live.map((o) => <li key={o.id}>{o.id}</li>)}</ul>;
}

describe('the hook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('hides an offer that ended before the page was opened, as soon as it is on screen', () => {
    render(<Probe offers={[{ id: 'old', endsAt: at(-600) }, { id: 'now', endsAt: null }]} />);
    expect(screen.queryByText('old')).toBeNull();
    expect(screen.getByText('now')).toBeTruthy();
  });

  it('hides an offer at its moment while the page stays open', () => {
    render(<Probe offers={[{ id: 'soon', endsAt: at(2) }, { id: 'always', endsAt: null }]} />);
    expect(screen.getByText('soon')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(2 * 60_000 - 1000); });
    expect(screen.getByText('soon')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.queryByText('soon')).toBeNull();
    expect(screen.getByText('always')).toBeTruthy();
  });
});
