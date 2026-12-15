'use client';

import React, { Activity, useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/ui/PageShell';
import { Segmented } from '@/components/ui/Segmented';
import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import { AgentFlowCard } from '@/components/confirmation/rules/AgentFlowCard';
import { AutoCheckInCard } from '@/components/confirmation/rules/AutoCheckInCard';
import { RulesCenter } from '@/components/confirmation/rules/RulesCenter';
import { RuleSummaryBox } from '@/components/confirmation/rules/RuleSummaryBox';
import { routeLabel } from '@/lib/route-registry';
import { useCan } from '@/hooks/useCan';
import { needsKey } from './needs-key';
import { dragOrderControls } from '../simple/order/dragOrderControls';
import { proEditorWired } from './flags';
import { EDITOR_MODE_AR, modeOf, storedEditorMode, writeEditorMode, type EditorMode, type StoredMode } from './mode';
import type { ShellSlot } from './slots';
import { ProFrame } from './ProFrame';
import { StoreSettingsDrawer } from './StoreSettingsDrawer';
import { EditorRegions, type PhoneRegion } from './PhoneRegions';
import { useIsPhone } from '@/hooks/useIsPhone';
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

/** A body that has been on screen once her choice was SETTLED stays mounted (and only `hidden`) when it is not wanted, so what she typed in it is still there when she comes back (F-15b · A-040). Before the choice is settled the
 *  wanted body is drawn as it always was but not remembered, so a body she is about to leave is not kept. Never wanted = never mounted, so it asks no door. */
function useKept(wanted: boolean, settled: boolean): boolean {
  const [seen, setSeen] = useState(false);
  if (wanted && settled && !seen) setSeen(true);
  return wanted || seen;
}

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

export function RulesEditorShell({ lines, slots = {}, pro = null, proWired = proEditorWired, canEdit = null }: { lines: string[]; slots?: ShellSlots; pro?: React.ReactNode; proWired?: boolean; canEdit?: boolean | null }) {
  const [round, setRound] = useState(0);
  // «إعدادات المتجر العامة» in the pro mode: the store's cards are drawn ONCE (in the regions' tree) and this only shows or hides them.
  const [drawerOpen, setDrawerOpen] = useState(false);
  // What the browser remembers of her choice (read once the page is in the browser, never on the server) and what the rights say when she has not chosen (RE4f, `mode.ts`).
  const [stored, setStored] = useState<StoredMode>('NONE');
  const [read, setRead] = useState(false);

  useEffect(() => {
    try {
      setStored(storedEditorMode(window.localStorage, proWired));
    } catch {
      setStored('FAILED');
    }
    setRead(true);
  }, [proWired]);

  // Honest read mode (C08): a viewer without the key the reused card's door asks for gets one sentence instead of the card — asked by `useCan`, never by the server's 403.
  const seesUsers = useCan('users.view');
  const seesSettings = useCan('settings.view');
  const cardGates = {
    people: seesUsers ? undefined : needsKey('«عرض المستخدمين»', 'تشوفي مين مربوطة بالقواعد', 'people'),
    roles: seesUsers ? undefined : needsKey('«عرض المستخدمين»', 'تشوفي أدوار المتجر والمناوبات', 'roles'),
    winback: seesSettings ? undefined : needsKey('«عرض الإعدادات»', 'تشوفي قواعد الاسترجاع', 'winback'),
  };

  // A phone opens «بسيط» when she has not chosen (her stored choice still wins), and folds the stacked regions to one open at a time (`EditorRegions`); the desk and a browser without matchMedia are as they were.
  const phone = useIsPhone();
  const mode: EditorMode = read ? modeOf(stored, canEdit, proWired, phone) : 'simple';

  const choose = (next: EditorMode) => {
    setStored(next);
    try {
      writeEditorMode(window.localStorage, next, proWired);
    } catch {
      // The choice is simply not remembered.
    }
  };

  const { builderCard = null, library = null, summary = null, saveBar = null, banner = null, versions = null, performance = null, dryRun = null, analysis = null, start = null, duplicates = null } = slots;
  const proOn = proWired && mode === 'pro' && pro !== null;
  // The old page's own cards, once: the simple body draws them in line, the pro body keeps them one press away in «إعدادات المتجر العامة» — nothing of P01–P30 is lost in either mode.
  const storeCards = (
    <>
      <RuleSummaryBox lines={lines} />
      <AgentFlowCard />
      <AutoCheckInCard />
      <RulesCenter rulesRound={round} onRulesChanged={() => setRound((n) => n + 1)} orderControls={dragOrderControls} cardGates={cardGates} />
    </>
  );
  const slotSection = (name: string, label: string, body: React.ReactNode) => <section className="zre-slot" data-slot={name} aria-label={label}>{body}</section>;
  const restRegions = ([
    start && { id: 'start', label: 'ابدأ بسرعة', body: slotSection('start', 'ابدأ بسرعة', start) },
    duplicates && { id: 'duplicates', label: 'قواعد المكرر', body: slotSection('duplicates', 'قواعد المكرر', duplicates) },
    summary && { id: 'summary', label: 'الملخّص', body: slotSection('summary', 'الملخّص والجدول والفحص', summary) },
    dryRun && { id: 'dryRun', label: 'جرّب على أمس', body: slotSection('dryRun', 'جرّب على أمس', dryRun) },
    performance && { id: 'performance', label: 'الأداء', body: slotSection('performance', 'الأداء', performance) },
    analysis && { id: 'analysis', label: 'التحليل', body: slotSection('analysis', 'التحليل', analysis) },
    versions && { id: 'versions', label: 'النسخ السابقة', body: slotSection('versions', 'النسخ السابقة', versions) },
  ] as (PhoneRegion | null | undefined | false | '' | 0)[]).filter((r): r is PhoneRegion => Boolean(r));
  // On a phone the simple body is the builder, then ONE row of buttons and one region open under it (the library and the store's cards join the row); on the desk the same panels sit side by side and one under the other — ONE tree for
  // both, so a turned phone keeps what she typed (`EditorRegions`). The pro body keeps its canvas and folds the regions after it.
  const mainCards = <div className="zre-main space-y-4">{storeCards}</div>;
  // The choice is settled once the browser's memory is read and either she chose or the rights are known (`defaultEditorMode` waits for them).
  const settled = read && (stored !== 'NONE' || canEdit !== null || !proWired);
  // Every card is drawn ONCE, whatever the mode or the width, and a press only shows or hides it: the library and the builder are the simple body's, the canvas the pro body's, the store's cards belong to the simple body and to
  // the pro body's drawer, the rest to both. A card never wanted is never mounted (it asks no door); one that was wanted stays mounted, hidden, so what she typed in it is still there when she comes back.
  const libraryKept = useKept(!proOn, settled);
  const rulesKept = useKept(!proOn || drawerOpen, settled);
  const builderKept = useKept(!proOn, settled);
  const proKept = useKept(proOn, settled);
  const group: PhoneRegion[] = [
    ...(library && libraryKept ? [{ id: 'library', label: 'المكتبة', body: <aside className="zre-slot" data-slot="library" aria-label="المكتبة">{library}</aside> }] : []),
    ...(rulesKept ? [{ id: 'rules', label: 'قواعد المتجر', body: mainCards }] : []),
  ];
  // The row of buttons on a phone lists «قواعد المتجر» first, then the library, as it always did.
  const phoneGroup = group.length === 2 ? [group[1], group[0]] : group;
  const hiddenIds = proOn ? ['library', ...(drawerOpen ? [] : ['rules'])] : [];
  const pinnedIds = proOn ? ['rules'] : [];

  const page = (
    <PageShell title={routeLabel('/confirmation/rules')} description="كل قواعد التأكيد بمكان واحد." width={proOn ? 'full' : 'wide'} badge={<ModeIndicatorGate />}>
      <div className="space-y-4" dir="rtl" data-rules-editor>
        <div className="zre-bar">
          <ModeToggle mode={mode} proWired={proWired} onChange={choose} />
          <Link href={CLASSIC_HREF} className="zre-classic" data-classic-link>
            الصفحة القديمة
          </Link>
        </div>

        {banner && <div data-slot="banner">{banner}</div>}
        {builderCard && builderKept && (
          <Activity mode={proOn ? 'hidden' : 'visible'}>
            <section className="zre-slot" data-slot="builderCard" aria-label="بناء القاعدة" hidden={proOn}>{builderCard}</section>
          </Activity>
        )}
        {proKept && (
          <Activity mode={proOn ? 'visible' : 'hidden'}>
            <div data-editor-pro hidden={!proOn}>{pro}</div>
          </Activity>
        )}
        {proOn && <StoreSettingsDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />}
        <EditorRegions phone={phone} group={phone ? phoneGroup : group} regions={restRegions} initial={library ? 'library' : 'rules'} hasLibrary={!!library && !proOn} hiddenIds={hiddenIds} pinnedIds={pinnedIds} />
        {saveBar && <div className="zre-foot" data-slot="saveBar">{saveBar}</div>}
      </div>
    </PageShell>
  );
  // The pro mode sits in the workspace frame (a panel under the top bar, no page scroll); the simple mode is the page as it was (the frame is then a bare wrapper — the page is not remounted by the switch).
  return <ProFrame active={proOn}>{page}</ProFrame>;
}
