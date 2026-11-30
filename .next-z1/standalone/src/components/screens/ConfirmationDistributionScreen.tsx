'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { routeLabel } from '@/lib/route-registry';
import { PageShell } from '@/components/ui/PageShell';
import { Button } from '@/components/ui/Button';
import { ModeBar } from '@/components/confirmation/distribution/mode/ModeBar';
import { useDistributionMode } from '@/components/confirmation/distribution/mode/useDistributionMode';
import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import { AgentsStrip } from '@/components/confirmation/distribution/strip/AgentsStrip';
import type { StripResponse } from '@/components/confirmation/distribution/strip/types';
import { DistributionOrdersList } from '@/components/confirmation/distribution/list/DistributionOrdersList';
import { OrderJourney, type JourneyAgent } from '@/components/confirmation/distribution/journey/OrderJourney';
import { DistributionBoard } from '@/components/confirmation/distribution/board/DistributionBoard';
import { SupervisorAssign } from '@/components/confirmation/distribution/manual/SupervisorAssign';
import { AiDistributionPanel } from '@/components/confirmation/ai/AiDistributionPanel';

/**
 * /confirmation/distribution — «التوزيع» (spec 2.5 A, 2.11): the supervisor's and the owner's control room, assembled from the parts that
 * each own their own door: the mode bar, the agents strip, the orders list (its expanded row holds the order journey), the board, the
 * manual-assign card (MANUAL, «المشرف بيوزّع») and the AI card (AI). RULES draws no extra panel. «البنات بيختاروا» is the agent's, on «شغلي»,
 * so no card here either.
 *
 * This file only arranges them: it reads the mode to choose between two cards and the agents to hand the journey its transfer list.
 */
type View = 'list' | 'board';

export function ConfirmationDistributionScreen() {
  const { state: mode } = useDistributionMode();
  const [agentId, setAgentId] = useState<string | null>(null);
  const [view, setView] = useState<View>('list');
  const [round, setRound] = useState(0);
  const [agents, setAgents] = useState<JourneyAgent[]>([]);
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    apiJson<StripResponse>('/api/confirmation/distribution/agents')
      .then((r) => { if (live) setAgents(r.agents.filter((a) => a.onDuty).map((a) => ({ id: a.id, name: a.name }))); })
      .catch(() => { if (live) setAgents([]); });
    return () => { live = false; };
  }, [round]);

  return (
    <PageShell title={routeLabel('/confirmation/distribution')} width="wide" badge={<ModeIndicatorGate />}>
      <div className="space-y-4 min-w-0" dir="rtl">
        <ModeBar />
        {mode?.mode === 'AI' && <AiDistributionPanel />}
        {mode?.mode === 'MANUAL' && mode.manualSubMode === 'SUPERVISOR_ASSIGNS' && <SupervisorAssign onChanged={refresh} />}
        <AgentsStrip onSelectAgent={setAgentId} selectedAgentId={agentId} />
        <div className="flex gap-2" role="group" aria-label="طريقة العرض">
          <Button variant={view === 'list' ? 'primary' : 'secondary'} className="min-h-11 flex-1" aria-pressed={view === 'list'} onClick={() => setView('list')}>قائمة</Button>
          <Button variant={view === 'board' ? 'primary' : 'secondary'} className="min-h-11 flex-1" aria-pressed={view === 'board'} onClick={() => setView('board')}>لوحة</Button>
        </div>
        {view === 'list' ? (
          <DistributionOrdersList
            key={round}
            agentId={agentId}
            renderExpanded={(row) => <OrderJourney orderId={row.id} agents={agents} onChanged={refresh} />}
          />
        ) : (
          <DistributionBoard onMoved={refresh} />
        )}
      </div>
    </PageShell>
  );
}
