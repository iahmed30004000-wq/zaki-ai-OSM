'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/ui/PageShell';
import { Segmented } from '@/components/ui/Segmented';
import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import { AgentFlowCard } from '@/components/confirmation/rules/AgentFlowCard';
import { RulesCenter } from '@/components/confirmation/rules/RulesCenter';
import { RuleSummaryBox } from '@/components/confirmation/rules/RuleSummaryBox';
import { routeLabel } from '@/lib/route-registry';
import { dragOrderControls } from '../simple/order/dragOrderControls';
import { proEditorWired } from './flags';
import { EDITOR_MODE_AR, readEditorMode, writeEditorMode, type EditorMode } from './mode';
import type { ShellSlot } from './slots';
import './rules-editor.css';

/** Where «الصفحة القديمة» goes: the same address, the old layout (the page honours `?classic=1`). */
export const CLASSIC_HREF = '/confirmation/rules?classic=1';

/**
 * THE NEW RULES EDITOR'S FRAME (RE3a) — what `/confirmation/rules` draws when the store's «المحرر الجديد (تجريبي)» switch is ON (`editor.enabled`). Same address, same menu entry, same
 * permissions as the old page; it is not a copy of it: it HOSTS the old page's own components — the box «القاعدة بالمختصر», the girls' flow card and `RulesCenter` (its cards, its
 * save bar, its doors) — so every control of the parity checklist P01–P30 is here from day one and nothing is drawn that does not change production.
 *
 * ABOUT THE «محترف» CHOICE: it is drawn ONLY when `proEditorWired` (flags.ts) is true, and until then the mode is «بسيط» alone. The choice is remembered per user in the browser (`mode.ts`).
 *
 * THE THREE ORDERINGS (RE3p2): the shell gives `RulesCenter` the drag versions (`orderControls`) — the pull order, the order of the cycle and the no-answer plan's attempts are moved by
 * drag and by Alt+↑/↓, with no arrow button. The old page (`ConfirmationRulesScreen`, `?classic=1`) passes nothing and keeps its arrow buttons.
 *
 * THE MOUNT POINTS (`slots.ts`): `builderCard`, `library`, `summary`, `saveBar`, `banner`, `versions` — typed props, `null` by default, NOT drawn while empty; the next pieces of the editor are built into them.
 * `pro` takes the place of the body in the pro mode, and only when the pro editor is wired.
 */
export type ShellSlots = Partial<Record<ShellSlot, React.ReactNode>>;

function ModeToggle({ mode, proWired, onChange }: { mode: EditorMode; proWired: boolean; onChange: (m: EditorMode) => void }) {
  // One choice is a label, not a control: the two-way switch exists only when there is a second way.
  if (!proWired) return <span className="zre-mode" data-editor-mode="simple">{EDITOR_MODE_AR.simple}</span>;
  return (
    <Segmented
      aria-label="وضع المحرر"
      value={mode}
      onChange={(v) => onChange(v === 'pro' ? 'pro' : 'simple')}
      options={[
        { value: 'simple', label: EDITOR_MODE_AR.simple },
        { value: 'pro', label: EDITOR_MODE_AR.pro },
      ]}
    />
  );
}

export function RulesEditorShell({ lines, slots = {}, pro = null, proWired = proEditorWired }: { lines: string[]; slots?: ShellSlots; pro?: React.ReactNode; proWired?: boolean }) {
  const [round, setRound] = useState(0);
  const [mode, setMode] = useState<EditorMode>('simple');

  useEffect(() => {
    try {
      setMode(readEditorMode(window.localStorage, proWired));
    } catch {
      setMode('simple');
    }
  }, [proWired]);

  const choose = (next: EditorMode) => {
    setMode(next);
    try {
      writeEditorMode(window.localStorage, next, proWired);
    } catch {
      // The choice is simply not remembered.
    }
  };

  const { builderCard = null, library = null, summary = null, saveBar = null, banner = null, versions = null, performance = null, dryRun = null } = slots;
  const proOn = proWired && mode === 'pro' && pro !== null;

  return (
    <PageShell title={routeLabel('/confirmation/rules')} description="كل قواعد التأكيد بمكان واحد." width="wide" badge={<ModeIndicatorGate />}>
      <div className="space-y-4" dir="rtl" data-rules-editor>
        <div className="zre-bar">
          <ModeToggle mode={mode} proWired={proWired} onChange={choose} />
          <Link href={CLASSIC_HREF} className="zre-classic" data-classic-link>
            الصفحة القديمة
          </Link>
        </div>

        {banner && <div data-slot="banner">{banner}</div>}
        {proOn ? (
          <div data-editor-pro>{pro}</div>
        ) : (
          <>
            {builderCard && <section className="zre-slot" data-slot="builderCard" aria-label="بناء القاعدة">{builderCard}</section>}
            <div className="zre-body" data-has-library={library ? '' : undefined}>
              {library && <aside className="zre-slot" data-slot="library" aria-label="المكتبة">{library}</aside>}
              <div className="zre-main space-y-4">
                <RuleSummaryBox lines={lines} />
                <AgentFlowCard />
                <RulesCenter rulesRound={round} onRulesChanged={() => setRound((n) => n + 1)} orderControls={dragOrderControls} />
              </div>
            </div>
            {summary && <section className="zre-slot" data-slot="summary" aria-label="الملخّص والجدول والفحص">{summary}</section>}
            {dryRun && <section className="zre-slot" data-slot="dryRun" aria-label="جرّب على أمس">{dryRun}</section>}
            {performance && <section className="zre-slot" data-slot="performance" aria-label="الأداء">{performance}</section>}
            {versions && <section className="zre-slot" data-slot="versions" aria-label="النسخ السابقة">{versions}</section>}
          </>
        )}
        {saveBar && <div className="zre-foot" data-slot="saveBar">{saveBar}</div>}
      </div>
    </PageShell>
  );
}
