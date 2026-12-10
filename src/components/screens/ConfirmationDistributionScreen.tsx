'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiJson } from '@/lib/api-client';
import { routeLabel } from '@/lib/route-registry';
import { PageShell } from '@/components/ui/PageShell';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { useIsPhone } from '@/hooks/useIsPhone';
import { ModeBar } from '@/components/confirmation/distribution/mode/ModeBar';
import { useDistributionMode } from '@/components/confirmation/distribution/mode/useDistributionMode';
import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import { QueueHealthLink } from '@/components/confirmation/distribution/QueueHealthLink';
import { AgentsStrip } from '@/components/confirmation/distribution/strip/AgentsStrip';
import type { StripResponse } from '@/components/confirmation/distribution/strip/types';
import { DistributionOrdersList } from '@/components/confirmation/distribution/list/DistributionOrdersList';
import { OrderJourney, type JourneyAgent } from '@/components/confirmation/distribution/journey/OrderJourney';
import { DistributionBoard } from '@/components/confirmation/distribution/board/DistributionBoard';
import { SupervisorAssign } from '@/components/confirmation/distribution/manual/SupervisorAssign';
import { AiDistributionPanel } from '@/components/confirmation/ai/AiDistributionPanel';
import { QueueHealthBoard } from '@/components/screens/QueueHealthBoard';
import { ConfirmationFollowUpScreen } from '@/components/screens/ConfirmationFollowUpScreen';
import { isDistributionView, type DistributionView } from '@/lib/distribution-access';

/**
 * /confirmation/distribution — «التوزيع» (spec 2.5 A, 2.11): the supervisor's and the owner's control room, assembled from the parts that
 * each own their own door: the mode bar, the agents strip, the orders list (its expanded row holds the order journey), the board, the
 * manual-assign card (MANUAL, «المشرف بيوزّع») and the AI card (AI). RULES draws no extra panel. «البنات بيختاروا» is the agent's, on «شغلي»,
 * so no card here either.
 *
 * This file only arranges them: it reads the mode to choose between two cards and the agents to hand the journey its transfer list.
 *
 * PART 6 — THE SUPERVISOR BOARD. Three views (`?view=`), one frame:
 *   · `stages` (default; `/confirmation/queue` leads here): the mode bar, the seven counters (one tap each filters the list), the girls strip, the list. A row is the order's
 *     badge, number, product and the holder's name — read-only; its expansion is the journey, where the supervisor's own actions live, under their own keys.
 *   · `deferred` (`/confirmation/follow-up` leads here): the postponed orders, with «إلى الطابور» and the other buttons of «المتابعة», unchanged.
 *   · `winback` (`/confirmation/follow-up?tab=winback`): «ملغاة سابقاً» and its manual hand-out, unchanged.
 * The two lists are the follow-up screen's own components and doors, drawn `embedded`; nothing in them moved.
 */
type View = 'list' | 'board';

/**
 * قائمة / لوحة. On the desk it is its own full-width row under the strip; on a phone that row would push the first order out of the first
 * screen (spec 2.11, gate 10), so there it is the two small buttons on the header line, beside the name. Drawn once either way.
 */
function ViewToggle({ view, onChange, phone }: { view: View; onChange: (v: View) => void; phone: boolean }) {
  const cls = phone ? 'min-h-11' : 'min-h-11 flex-1';
  return (
    <div className="flex gap-2" role="group" aria-label="طريقة العرض">
      <Button variant={view === 'list' ? 'primary' : 'secondary'} className={cls} aria-pressed={view === 'list'} onClick={() => onChange('list')}>قائمة</Button>
      <Button variant={view === 'board' ? 'primary' : 'secondary'} className={cls} aria-pressed={view === 'board'} onClick={() => onChange('board')}>لوحة</Button>
    </div>
  );
}

const VIEW_LABELS: Record<DistributionView, string> = { stages: 'المراحل', deferred: 'مؤجلة', winback: 'ملغاة سابقاً' };

export function ConfirmationDistributionScreen() {
  const { state: mode } = useDistributionMode();
  const asked = useSearchParams()?.get('view');
  const [tab, setTab] = useState<DistributionView>(isDistributionView(asked) ? asked : 'stages');
  const [health, setHealth] = useState(false);
  const changeView = useCallback((next: DistributionView) => {
    setTab(next);
    // The address says where she is, so a refresh or a pasted link comes back to the same view — without a navigation of its own.
    if (typeof window !== 'undefined') window.history.replaceState(null, '', `${window.location.pathname}?view=${next}`);
  }, []);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [view, setView] = useState<View>('list');
  const [round, setRound] = useState(0);
  const [agents, setAgents] = useState<JourneyAgent[]>([]);
  const phone = useIsPhone();
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    apiJson<StripResponse>('/api/confirmation/distribution/agents')
      .then((r) => { if (live) setAgents(r.agents.filter((a) => a.onDuty).map((a) => ({ id: a.id, name: a.name }))); })
      .catch(() => { if (live) setAgents([]); });
    return () => { live = false; };
  }, [round]);

  return (
    <PageShell title={routeLabel('/confirmation/distribution')} width="wide" badge={<>{phone && tab === 'stages' && <ViewToggle view={view} onChange={setView} phone />}<ModeIndicatorGate /></>}>
      <div className={`${phone ? 'space-y-2' : 'space-y-4'} min-w-0`} dir="rtl">
        <ModeBar />
        {mode?.mode === 'AI' && <AiDistributionPanel />}
        {mode?.mode === 'MANUAL' && mode.manualSubMode === 'SUPERVISOR_ASSIGNS' && <SupervisorAssign onChanged={refresh} />}
        <Tabs tabs={(['stages', 'deferred', 'winback'] as const).map((k) => ({ key: k, label: VIEW_LABELS[k] }))} value={tab} onChange={(k) => changeView(k as DistributionView)} />
        {tab === 'stages' ? (
          <>
            {!phone && <ViewToggle view={view} onChange={setView} phone={false} />}
            {view === 'list' ? (
              <DistributionOrdersList
                key={round}
                counters
                agentId={agentId}
                afterCounters={
                  <>
                    <AgentsStrip onSelectAgent={setAgentId} selectedAgentId={agentId} />
                    <QueueHealthLink open={health} onToggle={() => setHealth((v) => !v)} />
                    {health && <QueueHealthBoard />}
                  </>
                }
                renderExpanded={(row) => <OrderJourney orderId={row.id} agents={agents} onChanged={refresh} />}
              />
            ) : (
              <>
                <AgentsStrip onSelectAgent={setAgentId} selectedAgentId={agentId} />
                <QueueHealthLink open={health} onToggle={() => setHealth((v) => !v)} />
                {health && <QueueHealthBoard />}
                <DistributionBoard onMoved={refresh} />
              </>
            )}
          </>
        ) : (
          <ConfirmationFollowUpScreen embedded tab={tab === 'winback' ? 'winback' : 'postponed'} />
        )}
      </div>
    </PageShell>
  );
}
