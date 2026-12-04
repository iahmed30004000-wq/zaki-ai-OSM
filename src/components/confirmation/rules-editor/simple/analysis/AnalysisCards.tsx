'use client';

import React from 'react';
import { useEditorLibrary } from '../../data/hooks';
import { CompareCard } from './CompareCard';
import { ExperimentCard } from './ExperimentCard';
import { HeatmapCard } from './HeatmapCard';
import { usePerformanceRulesOf } from './picks';

/**
 * «التحليل» (RE5c) — the three analysis cards (heatmap · compare · experiment) in the shell's `analysis` slot. Drawn ONLY when the editor's switch and the engine's are ON (the same gate as the performance
 * card): otherwise nothing is drawn and no analysis request is made. Each card draws nothing while it has nothing true to say (no pulls · fewer than two rules · no experiment and no right to start one).
 */
export function AnalysisCards() {
  const library = useEditorLibrary();
  const on = library.state === 'ready' && library.data.engine.enabled && library.data.editor.enabled;
  const picks = usePerformanceRulesOf(on, library.state === 'ready' ? library.data.plans : []);
  if (!on) return null;
  return (
    <div className="zre-a-stack" data-view="analysis">
      <HeatmapCard on={on} />
      {picks.ready && <CompareCard rules={picks.rules} plans={picks.plans} />}
      <ExperimentCard on={on} />
    </div>
  );
}
