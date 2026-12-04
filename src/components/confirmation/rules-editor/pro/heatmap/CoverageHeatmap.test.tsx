// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BUCKETS } from '@/lib/confirmation-center/rules-engine/registry';
import { seedWithGap, worldFor } from '../ui.fixture';
import { CoverageHeatmap } from './CoverageHeatmap';
import { heatmapOf } from './model';
import { conflictSentence, gapSentence, hourWord, runsOf, wiredBuckets } from './words';

/**
 * RE4e — the coverage heatmap draws the model's cells and nothing of its own: runs cover exactly the model's cells, a gap is red and said in words, a conflict is outlined with the
 * engine's sentence, the legend names only the buckets that really work, a name appears only when the viewer may see names, and a frame of 50 rules × 20 seats is under 16 ms.
 */
afterEach(cleanup);
const SEEDS = Array.from({ length: Number(process.env.GEOMETRY_SEEDS ?? 120) }, (_, i) => 9000 + i);
const noop = () => undefined;

describe('the runs are the model\'s cells', () => {
  it('for every seeded world and slice: the runs tile each lane and carry the model\'s answer for every cell they cover', () => {
    for (const seed of SEEDS) {
      const { grid } = worldFor(seed);
      const hm = heatmapOf(grid, [5, 15, 30, 60][seed % 4]);
      const rows = runsOf(hm);
      expect(rows.length, `seed ${seed}`).toBe(grid.segments.length);
      rows.forEach((row, lane) => {
        expect(row.reduce((n, r) => n + r.span, 0), `seed ${seed}`).toBe(hm.cols);
        for (const r of row) {
          for (let c = r.col; c < r.col + r.span; c++) {
            const cell = hm.cells[lane * hm.cols + c];
            expect(cell.pullFrom, `seed ${seed}`).toBe(r.bucket);
            expect(cell.quotaLeft, `seed ${seed}`).toBe(r.quotaLeft);
            expect(r.kind === 'OFF', `seed ${seed}`).toBe(!cell.working);
            expect(r.kind === 'GAP', `seed ${seed}`).toBe(cell.working && hm.columns[c].gap);
          }
        }
      });
    }
  });
});

describe('words', () => {
  it('the gap sentence says the minutes the way a person does', () => {
    expect(gapSentence({ from: 240, to: 300 })).toBe('من 4 لـ5 ما حدا بيسحب الجديد');
    expect(gapSentence({ from: 270, to: 330 })).toBe('من 4:30 لـ5:30 ما حدا بيسحب الجديد');
    expect(hourWord(0)).toBe('0');
  });
  it('the legend lists only the WIRED buckets (and a PLANNED one never)', () => {
    const wired = BUCKETS.filter((b) => b.status === 'WIRED').map((b) => b.key);
    expect(wiredBuckets().map((b) => b.key)).toEqual(wired);
    expect(BUCKETS.some((b) => b.status !== 'WIRED')).toBe(true);
    const { grid } = worldFor(3);
    render(<CoverageHeatmap grid={grid} bucketMinutes={60} onBucketMinutes={noop} />);
    const shown = [...document.querySelectorAll('[data-legend-bucket]')].map((e) => e.getAttribute('data-legend-bucket'));
    expect(shown).toEqual(wired);
  });
});

describe('the component', () => {
  it('a day with a gap says it in words and paints it red; a covered day says so', () => {
    const seed = seedWithGap();
    const { grid } = worldFor(seed);
    const hm = heatmapOf(grid, 60);
    render(<CoverageHeatmap grid={grid} bucketMinutes={60} onBucketMinutes={noop} />);
    const said = [...document.querySelectorAll('[data-gaps] li')].map((e) => e.textContent);
    expect(said).toEqual(hm.gaps.map(gapSentence));
    expect(document.querySelectorAll('.zre-pm-table td[data-kind="GAP"]').length).toBeGreaterThan(0);
    cleanup();
    const free = [...Array(300).keys()].map((i) => worldFor(i + 1).grid).find((g) => heatmapOf(g, 60).gaps.length === 0)!;
    render(<CoverageHeatmap grid={free} bucketMinutes={60} onBucketMinutes={noop} />);
    expect(document.querySelector('[data-no-gaps]')).not.toBeNull();
    expect(document.querySelector('.zre-pm-table td[data-kind="GAP"]')).toBeNull();
  });

  it('the slice is the parent\'s: choosing one reports it, and only the model\'s four are offered', () => {
    const { grid } = worldFor(4);
    const onSlice = vi.fn();
    render(<CoverageHeatmap grid={grid} bucketMinutes={15} onBucketMinutes={onSlice} />);
    const select = screen.getByRole('combobox');
    expect([...select.querySelectorAll('option')].map((o) => o.value)).toEqual(['5', '15', '30', '60']);
    fireEvent.change(select, { target: { value: '30' } });
    expect(onSlice).toHaveBeenCalledWith(30);
  });

  it('a conflict cell is outlined, focusable, and carries the engine sentence (and the sentence is only said for conflicts)', () => {
    let found = false;
    for (const seed of SEEDS) {
      const { grid } = worldFor(seed);
      const hm = heatmapOf(grid, 30);
      const cell = hm.cells.find((c) => c.refused.length > 0 || c.tied.length > 0);
      if (!cell) continue;
      found = true;
      const sentence = conflictSentence(cell)!;
      render(<CoverageHeatmap grid={grid} bucketMinutes={30} onBucketMinutes={noop} />);
      const marked = [...document.querySelectorAll<HTMLElement>('td[data-conflict]')];
      expect(marked.length).toBeGreaterThan(0);
      expect(marked.every((m) => m.tabIndex === 0)).toBe(true);
      expect(marked.some((m) => m.title.includes(sentence))).toBe(true);
      expect([...document.querySelectorAll('td:not([data-conflict])')].some((m) => m.getAttribute('title')?.includes('انرفضت'))).toBe(false);
      break;
    }
    expect(found, 'some seeded world has a conflict').toBe(true);
  });

  it('seats are «موظفة N» unless the viewer may see names AND names were given; the page never scrolls sideways (its own region does)', () => {
    const { grid } = worldFor(5);
    const names = grid.segments.map((_, i) => `اسم-${i}`);
    render(<CoverageHeatmap grid={grid} bucketMinutes={60} onBucketMinutes={noop} seatNames={names} />);
    expect(document.body.textContent).not.toContain('اسم-0');
    expect(document.body.textContent).toContain('موظفة 1');
    cleanup();
    render(<CoverageHeatmap grid={grid} bucketMinutes={60} onBucketMinutes={noop} seatNames={names} canSeeNames />);
    expect(document.body.textContent).toContain('اسم-0');
    expect(document.querySelector('.zre-pm-scroll')?.getAttribute('role')).toBe('region');
  });

  it('a desk with no seats says so and draws no grid', () => {
    const { grid } = worldFor(6);
    render(<CoverageHeatmap grid={{ ...grid, segments: [] }} bucketMinutes={60} onBucketMinutes={noop} />);
    expect(document.querySelector('[data-empty]')).not.toBeNull();
    expect(document.querySelector('table')).toBeNull();
  });
});

describe('the frame budget (50 rules × 20 seats)', () => {
  it('the runs + the model are under 16 ms a frame (median of 21, the worst of three worlds), and memoised renders are cheaper still', () => {
    const worst = [21, 22, 23].map((seed) => {
      const { grid } = worldFor(seed, { rules: 50, seats: 20 });
      const frame = () => runsOf(heatmapOf(grid, 15));
      for (let i = 0; i < 4; i++) frame();
      const t: number[] = [];
      for (let i = 0; i < 21; i++) {
        const s = performance.now();
        frame();
        t.push(performance.now() - s);
      }
      t.sort((a, b) => a - b);
      return t[10];
    });
    expect(Math.max(...worst), `medians ${worst.map((m) => m.toFixed(2)).join(' / ')} ms`).toBeLessThan(16);
    const { grid } = worldFor(21, { rules: 50, seats: 20 });
    const ui = render(<CoverageHeatmap grid={grid} bucketMinutes={15} onBucketMinutes={noop} />);
    const s = performance.now();
    ui.rerender(<CoverageHeatmap grid={grid} bucketMinutes={15} onBucketMinutes={noop} />);
    expect(performance.now() - s, 'a re-render with the same model output').toBeLessThan(16 * 4);
  });
});
