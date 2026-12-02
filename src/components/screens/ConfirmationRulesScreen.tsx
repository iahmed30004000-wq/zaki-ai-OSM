'use client';

import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import React, { useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';
import { AgentFlowCard } from '@/components/confirmation/rules/AgentFlowCard';
import { RulesCenter } from '@/components/confirmation/rules/RulesCenter';
import { RulesEditorMount, type RulesEditorSwitches } from '@/components/confirmation/rules-editor';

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
/** The one line that says where the two old cards went (request C2). */
export const RULE_REPLACED_LINE = 'القاعدة الوحدة اللي فوق بدّلت «نظام الجولات» و«الطلب يرجع للطابور فوراً» — انشالوا من هون وما بيتغيّروا بعد هلّق.';

/**
 * `editor` (RE3a) is the store's two editor switches, read on the server. Absent or both OFF = this page, exactly as it was: `RulesEditorMount` hands back what it is given.
 * A switch ON replaces the whole body with the editor (`rules-editor/`), loaded lazily.
 */
export function ConfirmationRulesScreen({ lines, editor }: { lines: string[]; editor?: RulesEditorSwitches }) {
  const [round, setRound] = useState(0);
  const legacy = (
    <PageShell title={routeLabel('/confirmation/rules')} description="كل قواعد التأكيد بمكان واحد." width="wide" badge={<ModeIndicatorGate />}>
      <div className="space-y-4" dir="rtl">
        <Card>
          <CardHeader title="القاعدة بالمختصر" subtitle="هيك بيصير بالطلب اللي ما بيرد، بأرقام الإعدادات الحالية. للقراءة بس." />
          <CardContent>
            <ul className="space-y-1.5 ps-5 text-sm leading-relaxed text-[var(--sys-foreground)]" data-rule-summary>
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="mt-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]" data-rule-replaced>
              {RULE_REPLACED_LINE}
            </p>
          </CardContent>
        </Card>

        {/* The girls' new flow of this store, and its one-press «إطفاء» (30/11). It draws nothing for whoever may not see the rules. */}
        <AgentFlowCard />

        <RulesCenter rulesRound={round} onRulesChanged={() => setRound((n) => n + 1)} />
      </div>
    </PageShell>
  );
  return <RulesEditorMount switches={editor} legacy={legacy} />;
}
