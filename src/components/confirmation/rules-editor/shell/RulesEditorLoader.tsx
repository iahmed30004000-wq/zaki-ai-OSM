'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { RiLoader4Line } from '@remixicon/react';
import { AnalysisCards } from '../simple/analysis';
import { PerformanceCard } from '../simple/performance';
import { EngineViews } from '../simple/views/EngineViews';

/**
 * THE LAZY DOOR OF THE NEW EDITOR (RE3a): the page draws THIS, and this imports the editor's mount — the state, the save bar and the shell (and with it the editor's own stylesheet) only when it is drawn — so a route that never opens the
 * editor never fetches its chunk, and the old page does not carry it either. A client component on purpose: `next/dynamic` code-splits from here, not from a server component.
 */
const EngineEditorMount = dynamic(() => import('../simple/versions/EngineEditorMount').then((m) => m.EngineEditorMount), {
  loading: () => <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" />,
});

export function RulesEditorLoader({ lines }: { lines: string[] }) {
  return <EngineEditorMount lines={lines} summary={<EngineViews />} performance={<PerformanceCard />} analysis={<AnalysisCards />} />;
}
