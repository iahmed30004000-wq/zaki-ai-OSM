/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const held = new Set<string>();
let modeState: { mode: string; manualSubMode: string } = { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS' };

vi.mock('@/context/AppContext', () => ({ useApp: () => ({ currentUser: { id: 'u' } }) }));
vi.mock('@/lib/can', () => ({ userCan: (_u: unknown, k: string) => held.has(k) }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(async () => ({ agents: [{ id: 'a1', name: 'Agent A', onDuty: true }] })) }));
vi.mock('@/components/confirmation/distribution/mode/useDistributionMode', () => ({ useDistributionMode: () => ({ state: modeState }) }));
vi.mock('@/components/confirmation/distribution/mode/ModeIndicator', () => ({ ModeIndicator: () => <i data-testid="indicator" /> }));
vi.mock('@/components/confirmation/distribution/mode/ModeBar', () => ({ ModeBar: () => <i data-testid="mode-bar" /> }));
vi.mock('@/components/confirmation/distribution/strip/AgentsStrip', () => ({ AgentsStrip: () => <i data-testid="strip" /> }));
vi.mock('@/components/confirmation/distribution/list/DistributionOrdersList', () => ({
  DistributionOrdersList: ({ renderExpanded, afterCounters }: { renderExpanded: (r: { id: string }) => React.ReactNode; afterCounters?: React.ReactNode }) => <div data-testid="list">{afterCounters}{renderExpanded({ id: 'o1' })}</div>,
}));
vi.mock('@/components/confirmation/distribution/journey/OrderJourney', () => ({ OrderJourney: () => <i data-testid="journey" /> }));
vi.mock('@/components/confirmation/distribution/board/DistributionBoard', () => ({ DistributionBoard: () => <i data-testid="board" /> }));
vi.mock('@/components/confirmation/distribution/manual/SupervisorAssign', () => ({ SupervisorAssign: () => <i data-testid="assign" /> }));
vi.mock('@/components/confirmation/ai/AiDistributionPanel', () => ({ AiDistributionPanel: () => <i data-testid="ai" /> }));

import { ConfirmationDistributionScreen } from './ConfirmationDistributionScreen';
import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';

afterEach(cleanup);
beforeEach(() => {
  held.clear();
  modeState = { mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS' };
});

describe('«التوزيع» assembles its parts', () => {
  it('draws the mode bar', () => { render(<ConfirmationDistributionScreen />); expect(screen.getByTestId('mode-bar')).toBeTruthy(); });
  it('draws the agents strip', () => { render(<ConfirmationDistributionScreen />); expect(screen.getByTestId('strip')).toBeTruthy(); });
  it('draws the orders list', () => { render(<ConfirmationDistributionScreen />); expect(screen.getByTestId('list')).toBeTruthy(); });
  it('puts the order journey in the expanded slot', () => { render(<ConfirmationDistributionScreen />); expect(screen.getByTestId('journey')).toBeTruthy(); });
  it('draws the board when asked', async () => {
    render(<ConfirmationDistributionScreen />);
    screen.getByText('لوحة').click();
    expect(await screen.findByTestId('board')).toBeTruthy();
  });
  it('RULES draws no extra panel', () => {
    render(<ConfirmationDistributionScreen />);
    expect(screen.queryByTestId('assign')).toBeNull();
    expect(screen.queryByTestId('ai')).toBeNull();
  });
  it('MANUAL «المشرف بيوزّع» draws the assign card', () => {
    modeState = { mode: 'MANUAL', manualSubMode: 'SUPERVISOR_ASSIGNS' };
    render(<ConfirmationDistributionScreen />);
    expect(screen.getByTestId('assign')).toBeTruthy();
  });
  it('MANUAL «البنات بيختاروا» draws no panel here', () => {
    modeState = { mode: 'MANUAL', manualSubMode: 'AGENTS_PICK' };
    render(<ConfirmationDistributionScreen />);
    expect(screen.queryByTestId('assign')).toBeNull();
  });
  it('AI draws the AI card', () => {
    modeState = { mode: 'AI', manualSubMode: 'SUPERVISOR_ASSIGNS' };
    render(<ConfirmationDistributionScreen />);
    expect(screen.getByTestId('ai')).toBeTruthy();
  });
});

describe('the «شغّال هلّق» badge', () => {
  it('shows for a supervisor', () => {
    held.add('confirmation.supervise'); held.add('team.monitor');
    render(<ModeIndicatorGate />);
    expect(screen.getByTestId('indicator')).toBeTruthy();
  });
  it('shows for whoever reads the rules', () => {
    held.add('confirmation.rules_view');
    render(<ModeIndicatorGate />);
    expect(screen.getByTestId('indicator')).toBeTruthy();
  });
  it('is not drawn for a confirmation agent', () => {
    held.add('confirmation.work'); held.add('confirmation.pull');
    render(<ModeIndicatorGate />);
    expect(screen.queryByTestId('indicator')).toBeNull();
  });
});
