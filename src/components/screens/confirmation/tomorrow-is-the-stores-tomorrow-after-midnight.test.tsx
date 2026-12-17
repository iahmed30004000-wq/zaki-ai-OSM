// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * F-33 · A-115 — «بكرة» IS THE STORE'S TOMORROW AFTER MIDNIGHT (a fixed clock at 22:30Z = 01:30 in Amman, 11/12).
 *
 * The desk's postpone dialog, its inline «بكرة», and the shipment's «غداً» took their day from `toISOString()`: at 01:30 store time
 * that is still the 10th, so «بكرة» was the 11th — TODAY — and the picker let yesterday be picked. Each now asks `store-day.ts`
 * through the shell's `useStoreDayZone()`:
 *   · inside a shell whose «يوم التقارير بتوقيت المتجر» is ON (`StoreDayProvider zone="Asia/Amman"`): the store's days;
 *   · with it OFF (the provider hands null — and outside any shell): exactly the old UTC dates, byte for byte.
 * The expense date's default (`FinanceProfitScreen`) and the closing's «اليوم» read the same `todayKey`, pinned at the bottom. The
 * commission month stays the UTC month even ON (its ledger files by `periodOf`, UTC — BACKLOG AU-F33-9).
 */

vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: [], loading: false }) }));
vi.mock('@/hooks/useRegions', () => ({ useRegions: () => ({ regions: [], countryName: '', currency: null }) }));

import { PostponeDialog } from './ActionDialogs';
import { InlineSchedule } from './shughli/InlineChoices';
import { DelayShipmentDialog } from '@/components/ops/DelayShipmentDialog';
import { StoreDayProvider } from '@/context/StoreDay';
import { dayKeyAfter, monthKey, todayKey } from '@/lib/store-day';

const AT = new Date('2026-12-10T22:30:00.000Z'); // 01:30 on 11/12 in Amman

const inShell = (zone: string | null, node: React.ReactNode) => render(<StoreDayProvider zone={zone}>{node}</StoreDayProvider>);
const dateBox = (name: string | RegExp = /تاريخ المعاودة|إلى متى/) => {
  const box = (screen.queryByLabelText(name) ?? document.querySelector('input[type="date"]')) as HTMLInputElement;
  expect(box, 'the date box').toBeTruthy();
  return box;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AT);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the switch ON — the store’s days', () => {
  it('the postpone dialog opens on the store’s tomorrow, and today (not yesterday) is the earliest day', () => {
    inShell('Asia/Amman', <PostponeDialog open orderNumber="JO-1" postponeCount={0} onClose={() => {}} onSubmit={() => {}} />);
    const box = document.querySelector('input[type="date"]') as HTMLInputElement;
    expect(box.value).toBe('2026-12-12');
    expect(box.min).toBe('2026-12-11');
  });

  it('the inline «بكرة» on «شغلي» is the store’s tomorrow', () => {
    inShell('Asia/Amman', <InlineSchedule kind="postpone" postponeCount={0} planOn={false} noAnswerLock={null} busy={false} onSubmit={() => {}} />);
    const box = dateBox('تاريخ المعاودة');
    expect(box.value).toBe('2026-12-12');
    expect(box.min).toBe('2026-12-11');
    expect(screen.getByRole('button', { name: 'بكرة' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('the shipment’s «غداً» holds it until the store’s tomorrow', () => {
    inShell('Asia/Amman', <DelayShipmentDialog orderNumber="JO-1" busy={false} onClose={() => {}} onChoose={() => {}} />);
    const box = document.querySelector('input[type="date"]') as HTMLInputElement;
    expect(box.value).toBe('2026-12-12');
    expect(box.min).toBe('2026-12-11');
  });

  it('the expense date, the closing and the month helper are the store’s day and month', () => {
    expect(todayKey(AT, 'Asia/Amman')).toBe('2026-12-11');
    // 00:30 on the 1st in Amman: the store's month has turned, the server's has not
    const first = new Date('2026-11-30T21:30:00.000Z');
    expect(todayKey(first, 'Asia/Amman')).toBe('2026-12-01');
    expect(monthKey(first, 'Asia/Amman')).toBe('2026-12');
    expect(dayKeyAfter(new Date('2026-12-31T22:30:00.000Z'), 1, 'Asia/Amman')).toBe('2027-01-02');
  });
});

describe('a browser whose `Intl` does not know the zone', () => {
  it('falls back to the old UTC date instead of breaking the screen', () => {
    expect(todayKey(AT, 'Not/AZone')).toBe(AT.toISOString().slice(0, 10));
    expect(dayKeyAfter(AT, 1, 'Not/AZone')).toBe(new Date(AT.getTime() + 86_400_000).toISOString().slice(0, 10));
    expect(monthKey(AT, 'Not/AZone')).toBe(AT.toISOString().slice(0, 7));
    inShell('Not/AZone', <PostponeDialog open orderNumber="JO-1" postponeCount={0} onClose={() => {}} onSubmit={() => {}} />);
    expect((document.querySelector('input[type="date"]') as HTMLInputElement).value).toBe('2026-12-11');
  });
});

describe('the switch OFF — the old UTC dates, byte for byte', () => {
  it('the postpone dialog is main’s', () => {
    inShell(null, <PostponeDialog open orderNumber="JO-1" postponeCount={0} onClose={() => {}} onSubmit={() => {}} />);
    const box = document.querySelector('input[type="date"]') as HTMLInputElement;
    expect(box.value).toBe(new Date(AT.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
    expect(box.min).toBe(AT.toISOString().slice(0, 10));
  });

  it('the inline «بكرة» and the shipment’s «غداً» are main’s — and so with no shell at all', () => {
    render(<InlineSchedule kind="postpone" postponeCount={0} planOn={false} noAnswerLock={null} busy={false} onSubmit={() => {}} />);
    expect(dateBox('تاريخ المعاودة').value).toBe('2026-12-11');
    cleanup();
    inShell(null, <DelayShipmentDialog orderNumber="JO-1" busy={false} onClose={() => {}} onChoose={() => {}} />);
    expect((document.querySelector('input[type="date"]') as HTMLInputElement).value).toBe('2026-12-11');
  });

  it('the helpers are the old expressions exactly', () => {
    for (const at of [AT, new Date('2026-11-30T21:30:00.000Z'), new Date('2026-12-31T23:59:59.999Z')]) {
      expect(todayKey(at, null)).toBe(at.toISOString().slice(0, 10));
      expect(todayKey(at, null)).toBe(new Date(at).toISOString().split('T')[0]);
      expect(monthKey(at, null)).toBe(at.toISOString().slice(0, 7));
      for (const n of [1, 2, 3, 7]) expect(dayKeyAfter(at, n, null)).toBe(new Date(at.getTime() + n * 86_400_000).toISOString().slice(0, 10));
    }
  });
});
