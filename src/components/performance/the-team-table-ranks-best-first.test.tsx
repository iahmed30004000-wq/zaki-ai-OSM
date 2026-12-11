// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { TeamPerformanceTable, rankRows, type RowScore, type TeamRow } from './TeamPerformanceTable';

/**
 * «أداء موظفي التأكيد» FROM THE BEST DOWN (the owner, 10/12: «بدي خانة أداء الموظفين تكون من الأفضل فوق للأسوأ تحت»).
 *
 * The table used to arrive highest CONFIRMATION RATE first — so an agent who took 109 orders at 71% sat above one who took 4957 at
 * 50%. It is now ordered by the score «سكور الموظفين» already computes (delivery, volume, issues, discount, speed, cross-sell),
 * over the same days the table answers. Somebody with no score (too small a sample) goes to the end, unnumbered: unmeasured is
 * not last. The columns stay the old ones, all of them (11/12: «التصنيفات خليها على القديم والترتيب الحالي جيد»).
 */

afterEach(cleanup);

const row = (id: string, name: string, confirmationRate: number | null, role = 'CONFIRMATION_AGENT'): TeamRow => ({
  id, name, role,
  claimed: 100, confirmed: 50, rejected: 20, noAnswer: 0, decided: 70, openNow: 0,
  confirmationRate, medianConfirmMinutes: 2, medianGapMinutes: 1, medianFirstActionMinutes: 0,
  attempts: 100, attemptsPerDecision: 1.4,
  daysPresent: 5, daysLate: 0, totalLateMinutes: 0, avgPresentMinutes: 400, daysWithoutWork: 0, daysLateEstimated: 0,
  deliveryRate: 60, inDelivery: 3, expectedDeliveryRate: 70,
});

const sc = (total: number | null, possible = 90, sample = 40): RowScore => ({ total, possible, sample, minSample: 10 });

/** The server's order: highest confirmation rate first. */
const ROWS = [row('r', 'Rama', 71), row('a', 'Abeer', 53), row('s', 'salwa', 50), row('n', 'Noura', null)];

const names = (container: HTMLElement) =>
  [...container.querySelectorAll('tbody tr')]
    .filter((tr) => tr.querySelectorAll('td').length > 1)
    .map((tr) => tr.querySelector('td')!.textContent!.replace(/[\d—]/g, '').trim());

describe('the order', () => {
  it('best score first — not the highest confirmation rate', () => {
    const scores = new Map([['r', sc(40)], ['a', sc(70)], ['s', sc(62)], ['n', sc(null, 90, 1)]]);
    const { container } = render(<TeamPerformanceTable rows={ROWS} totals={null} scores={scores} />);
    expect(names(container)).toEqual(['Abeer', 'salwa', 'Rama', 'Noura']);
  });

  it('a score is read as a share of what the person could earn, so a band nobody measured does not sink them', () => {
    // 60 of 70 (86%) is ahead of 70 of 100 (70%).
    const scores = new Map([['r', sc(70, 100)], ['a', sc(60, 70)]]);
    expect(rankRows(ROWS.slice(0, 2), scores).map((r) => r.id)).toEqual(['a', 'r']);
  });

  it('nobody with a score: the server’s order, untouched', () => {
    expect(rankRows(ROWS, undefined).map((r) => r.id)).toEqual(['r', 'a', 's', 'n']);
    expect(rankRows(ROWS, null).map((r) => r.id)).toEqual(['r', 'a', 's', 'n']);
  });

  it('the unmeasured are at the end with «—», not a place number', () => {
    const scores = new Map([['r', sc(40)], ['a', sc(70)], ['s', sc(null, 90, 4)]]);
    const { container } = render(<TeamPerformanceTable rows={ROWS} totals={null} scores={scores} />);
    const places = [...container.querySelectorAll('[data-place]')].map((e) => e.textContent);
    expect(places).toEqual(['1', '2', '—', '—']);
    expect(container.textContent).toContain('70 من 90');
    // Why there is no score, on the cell itself.
    expect(container.querySelector('td[title^="ما إلو سكور"]')?.getAttribute('title')).toBe('ما إلو سكور: أكّد 4 من 10 طلب لازمين ليُقاس');
  });

  it('each job ranked within itself — a supervisor is not ranked against the agents', () => {
    const rows = [row('a1', 'Ali', 50), row('sup', 'Sup', 90, 'CONFIRMATION_SUPERVISOR'), row('a2', 'Amal', 40)];
    const scores = new Map([['a1', sc(30)], ['a2', sc(80)], ['sup', sc(85)]]);
    const { container } = render(<TeamPerformanceTable rows={rows} totals={null} scores={scores} />);
    expect(names(container)).toEqual(['Amal', 'Ali', 'Sup']);
    expect([...container.querySelectorAll('[data-place]')].map((e) => e.textContent)).toEqual(['1', '2', '1']);
  });
});

describe('the old columns, the new order', () => {
  it('every column is there at once, as before — only «السكور» is added, beside the name (the owner, 11/12: «التصنيفات خليها على القديم»)', () => {
    const plain = render(<TeamPerformanceTable rows={ROWS} totals={null} />);
    const before = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(before).toContain('أكّد');
    expect(before).toContain('لا يرد');
    expect(before).toContain('زمن التأكيد');
    expect(before).toContain('أيام تأخير');
    plain.unmount();
    render(<TeamPerformanceTable rows={ROWS} totals={null} scores={new Map()} />);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([before[0], 'السكور', ...before.slice(1)]);
    // No columns switch: nothing is hidden behind a button.
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('without the score door there is no score column, and it says how it is ordered', () => {
    render(<TeamPerformanceTable rows={ROWS} totals={null} />);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).not.toContain('السكور');
    expect(screen.getByText('مرتّبين حسب نسبة التأكيد.')).toBeTruthy();
  });

  it('while the scores are on their way the column says so, and the order is the server’s', () => {
    const { container } = render(<TeamPerformanceTable rows={ROWS} totals={null} scores={null} />);
    expect(names(container)).toEqual(['Rama', 'Abeer', 'salwa', 'Noura']);
    expect(container.querySelectorAll('td[title="عم يتحمّل"]').length).toBe(4);
  });
});
