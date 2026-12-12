// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

/** ج٦: the running-span card also draws the daily prize's ranking — leader first, who would take it marked, a place only for who is ranked. Nothing to draw → no card. */
const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));

import { PeriodProgress } from './PeriodProgress';

const standing = {
  ruleId: 'r1', ruleName: 'جائزة أعلى مؤكِّدة', value: 50000, currency: 'SYP', top: 1, measure: 'CONFIRMED_COUNT', tie: 'SPLIT', minOrders: 10,
  rows: [
    { userId: 'salwa', name: 'سلوى', count: 22, place: 1, prizes: 1 },
    { userId: 'rawda', name: 'روضة', count: 18, place: 2, prizes: 0 },
    { userId: 'new', name: 'جديدة', count: 4, place: null, prizes: 0 },
  ],
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the days ranking in the running card', () => {
  it('draws the table, the rule in its own words, and marks who would take the prize', async () => {
    apiJson.mockResolvedValue({ rows: [], note: '', prizes: [standing] });
    render(<PeriodProgress />);
    expect(await screen.findByText(/ترتيب اليوم · جائزة أعلى مؤكِّدة/)).toBeTruthy();
    expect(screen.getByText(/المرتبة الأولى بـ«عدد الطلبات المؤكَّدة»/)).toBeTruthy();
    expect(screen.getAllByText('الجائزة')).toHaveLength(1);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toContain('سلوى');
    expect(items[2]).toContain('—');
  });

  it('shows a split pool as shared', async () => {
    apiJson.mockResolvedValue({ rows: [], note: '', prizes: [{ ...standing, rows: [{ userId: 'a', name: 'أ', count: 22, place: 1, prizes: 0.5 }, { userId: 'b', name: 'ب', count: 22, place: 1, prizes: 0.5 }] }] });
    render(<PeriodProgress />);
    expect((await screen.findAllByText('تقتسم الجائزة')).length).toBe(2);
  });

  it('with no rows and no prize there is no card at all', async () => {
    apiJson.mockResolvedValue({ rows: [], note: '', prizes: [] });
    const { container } = render(<PeriodProgress />);
    await vi.waitFor(() => expect(apiJson).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe('');
  });
});
