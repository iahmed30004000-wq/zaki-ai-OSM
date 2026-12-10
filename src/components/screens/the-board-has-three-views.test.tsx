// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «التوزيع» is the supervisor board with three views (Part 6)
 *
 *  1. `?view=` picks the view on arrival: stages (default) · deferred · winback; an unknown word is the default.
 *  2. Stages: the mode bar, then the list with its counters, the girls strip INSIDE the list slot under the counters, the «صحة الطابور» line as a switch.
 *  3. Deferred and winback draw the follow-up screen `embedded` with the matching tab — the same components, no second copy.
 *  4. Changing the view rewrites the address (`?view=`) without a navigation.
 *  5. The board has no horizontal scroll of its own: the tabs and the counters wrap or fit.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { view, follow } = vi.hoisted(() => ({ view: { value: null as string | null }, follow: vi.fn() }));
vi.mock('next/navigation', () => ({ useSearchParams: () => ({ get: (k: string) => (k === 'view' ? view.value : null) }) }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => false }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: { id: 'u' } }) }));
vi.mock('@/lib/can', () => ({ userCan: () => true }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(async () => ({ agents: [] })) }));
vi.mock('@/components/confirmation/distribution/mode/useDistributionMode', () => ({ useDistributionMode: () => ({ state: { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS' } }) }));
vi.mock('@/components/confirmation/distribution/mode/ModeIndicator', () => ({ ModeIndicator: () => null }));
vi.mock('@/components/confirmation/distribution/mode/ModeBar', () => ({ ModeBar: () => <i data-testid="mode-bar" /> }));
vi.mock('@/components/confirmation/distribution/strip/AgentsStrip', () => ({ AgentsStrip: () => <i data-testid="strip" /> }));
vi.mock('@/components/confirmation/distribution/QueueHealthLink', () => ({
  QueueHealthLink: ({ onToggle, open }: { onToggle?: () => void; open?: boolean }) => <button type="button" data-testid="health-line" aria-expanded={open} onClick={onToggle}>صحة الطابور</button>,
}));
vi.mock('@/components/screens/QueueHealthBoard', () => ({ QueueHealthBoard: () => <i data-testid="health-board" /> }));
vi.mock('@/components/confirmation/distribution/list/DistributionOrdersList', () => ({
  DistributionOrdersList: ({ counters, afterCounters }: { counters?: boolean; afterCounters?: React.ReactNode }) => (
    <div data-testid="list" data-counters={String(!!counters)}>
      <i data-testid="counters" />
      {afterCounters}
    </div>
  ),
}));
vi.mock('@/components/confirmation/distribution/journey/OrderJourney', () => ({ OrderJourney: () => null }));
vi.mock('@/components/confirmation/distribution/board/DistributionBoard', () => ({ DistributionBoard: () => <i data-testid="board" /> }));
vi.mock('@/components/confirmation/distribution/manual/SupervisorAssign', () => ({ SupervisorAssign: () => null }));
vi.mock('@/components/confirmation/ai/AiDistributionPanel', () => ({ AiDistributionPanel: () => null }));
vi.mock('@/components/screens/ConfirmationFollowUpScreen', () => ({
  ConfirmationFollowUpScreen: (p: { embedded?: boolean; tab?: string }) => {
    follow(p);
    return <i data-testid="follow-up" data-tab={p.tab} />;
  },
}));

import { ConfirmationDistributionScreen } from './ConfirmationDistributionScreen';

beforeEach(() => {
  view.value = null;
  follow.mockClear();
  window.history.replaceState(null, '', '/confirmation/distribution');
});
afterEach(cleanup);

describe('the board’s views', () => {
  it('opens on the stages view: counters list, the strip under them, no follow-up', () => {
    render(<ConfirmationDistributionScreen />);
    expect(screen.getByTestId('list').getAttribute('data-counters')).toBe('true');
    const list = screen.getByTestId('list');
    expect(list.contains(screen.getByTestId('strip'))).toBe(true);
    expect(screen.queryByTestId('follow-up')).toBeNull();
    expect(screen.getByTestId('mode-bar')).toBeTruthy();
  });

  it.each([
    ['deferred', 'postponed'],
    ['winback', 'winback'],
  ])('?view=%s draws the follow-up lists embedded, on the %s tab, and not the stages', (asked, tab) => {
    view.value = asked;
    render(<ConfirmationDistributionScreen />);
    expect(screen.getByTestId('follow-up').getAttribute('data-tab')).toBe(tab);
    expect(follow).toHaveBeenCalledWith(expect.objectContaining({ embedded: true }));
    expect(screen.queryByTestId('list')).toBeNull();
    // the mode bar stays on every view: the board's top is the same wherever she is
    expect(screen.getByTestId('mode-bar')).toBeTruthy();
  });

  it('an unknown ?view= is the stages view', () => {
    view.value = 'nonsense';
    render(<ConfirmationDistributionScreen />);
    expect(screen.getByTestId('list')).toBeTruthy();
  });

  it('pressing a view rewrites the address and swaps the content', () => {
    render(<ConfirmationDistributionScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'مؤجلة' }));
    expect(window.location.search).toBe('?view=deferred');
    expect(screen.getByTestId('follow-up').getAttribute('data-tab')).toBe('postponed');
    fireEvent.click(screen.getByRole('tab', { name: 'ملغاة سابقاً' }));
    expect(window.location.search).toBe('?view=winback');
    fireEvent.click(screen.getByRole('tab', { name: 'المراحل' }));
    expect(window.location.search).toBe('?view=stages');
    expect(screen.getByTestId('list')).toBeTruthy();
  });

  it('«صحة الطابور» is a switch that opens the board in place', () => {
    render(<ConfirmationDistributionScreen />);
    expect(screen.queryByTestId('health-board')).toBeNull();
    fireEvent.click(screen.getByTestId('health-line'));
    expect(screen.getByTestId('health-board')).toBeTruthy();
    fireEvent.click(screen.getByTestId('health-line'));
    expect(screen.queryByTestId('health-board')).toBeNull();
  });

  it('the list/board switch still works and keeps the strip', () => {
    render(<ConfirmationDistributionScreen />);
    fireEvent.click(screen.getByText('لوحة'));
    expect(screen.getByTestId('board')).toBeTruthy();
    expect(screen.getByTestId('strip')).toBeTruthy();
  });
});
