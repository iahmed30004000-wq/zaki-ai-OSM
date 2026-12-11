'use client';

import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import React, { useState } from 'react';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';
import { AgentFlowCard } from '@/components/confirmation/rules/AgentFlowCard';
import { AutoCheckInCard } from '@/components/confirmation/rules/AutoCheckInCard';
import { RulesCenter } from '@/components/confirmation/rules/RulesCenter';
import { RULE_REPLACED_LINE as REPLACED_LINE, RuleSummaryBox } from '@/components/confirmation/rules/RuleSummaryBox';

/**
 * «قواعد مركز التأكيد» — THE ONE PAGE OF THE CONFIRMATION RULES (the owner's plan of 17/11, request C1), SINCE STAGE 5 THE
 * RULES CENTRE: the box that says the rule in one reading, the switch of the girls' new flow, and under them two columns —
 * the girls with their own rules, and the general rules as folded cards with a one-line summary each (`RulesCenter`).
 *
 * NOTHING OF THE LONG PAGE BEFORE IT LEFT: every card is drawn once, unchanged as a component (each still reads and writes
 * its own door and asks its own key), inside a folded card of the centre.
 *
 * `lines` is the box's text, written on the server from the constants and the switches the engine reads (`confirmation-rule-summary.ts`) — this screen decides nothing and types no number.
 */
/** The one line that says where the two old cards went (request C2) — it lives with the box now (`RuleSummaryBox`), and is the same line here. */
export const RULE_REPLACED_LINE = REPLACED_LINE;

export function ConfirmationRulesScreen({ lines }: { lines: string[] }) {
  const [round, setRound] = useState(0);
  return (
    <PageShell title={routeLabel('/confirmation/rules')} description="كل قواعد التأكيد بمكان واحد." width="wide" badge={<ModeIndicatorGate />}>
      <div className="space-y-4" dir="rtl">
        <RuleSummaryBox lines={lines} />

        {/* The girls' new flow of this store, and its one-press «إطفاء» (30/11). It draws nothing for whoever may not see the rules. */}
        <AgentFlowCard />
        <AutoCheckInCard />

        <RulesCenter rulesRound={round} onRulesChanged={() => setRound((n) => n + 1)} />
      </div>
    </PageShell>
  );
}
