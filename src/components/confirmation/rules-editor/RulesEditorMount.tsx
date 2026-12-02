'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';

/**
 * THE ONE PLACE THAT PICKS THE SCREEN OF `/confirmation/rules` BY THE STORE'S TWO SWITCHES (RE3a — «محرر القواعد», Phase 3).
 *
 *   both OFF (or absent, or nothing handed) → `legacy`, the old page exactly as it was handed in — this component draws nothing of its own then;
 *   `simple` ON → the simple editor; `pro` ON → the pro editor, and it wins when both are ON.
 *
 * The switches are read on the server (`rulesEditorOn`: fails closed, not cached) and arrive as a prop, so an unreadable store is the old page.
 *
 * BOTH EDITORS ARE LOADED WITH A DYNAMIC IMPORT, never with a static one (Q1, owner's decision 1/12): the editor's stylesheet is a chunk of its own, fetched only when a switch
 * is ON, and the first-load stylesheet — which has a ceiling that never rises — does not carry a byte of it. Nothing else in this folder may be imported statically from here.
 */
export type RulesEditorKind = 'OLD' | 'SIMPLE' | 'PRO';

export interface RulesEditorSwitches {
  simple?: boolean;
  pro?: boolean;
}

/** Only the boolean `true` switches anything on; `pro` is the stronger of the two. */
export function pickEditor(switches: RulesEditorSwitches | undefined): RulesEditorKind {
  if (switches?.pro === true) return 'PRO';
  if (switches?.simple === true) return 'SIMPLE';
  return 'OLD';
}

const Loading = () => <p>جاري التحميل…</p>;
const SimpleEditor = dynamic(() => import('./simple/SimpleEditor').then((m) => m.SimpleEditor), { loading: Loading });
const ProEditor = dynamic(() => import('./pro/ProEditor').then((m) => m.ProEditor), { loading: Loading });

export function RulesEditorMount({ switches, legacy }: { switches: RulesEditorSwitches | undefined; legacy: React.ReactNode }) {
  const kind = pickEditor(switches);
  if (kind === 'OLD') return <>{legacy}</>;
  return (
    <PageShell title={routeLabel('/confirmation/rules')} description="كل قواعد التأكيد بمكان واحد." width="wide" badge={<ModeIndicatorGate />}>
      {kind === 'PRO' ? <ProEditor /> : <SimpleEditor />}
    </PageShell>
  );
}
