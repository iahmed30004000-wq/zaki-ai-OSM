'use client';

import dynamic from 'next/dynamic';
import React, { useEffect, useRef } from 'react';
import { RiLoader4Line } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { useToast } from '@/components/ui/Toast';
import { RulesEditorShell } from '../../shell/RulesEditorShell';
import { RuleBuilder } from '../builder';
import { DryRunCard, dryRunShows } from '../dryrun/DryRunCard';
import { DuplicatesCard, duplicatesShow } from '../duplicates';
import { DraftPreviewProvider } from '../dryrun/preview';
import { LibrarySelectionProvider, RuleLibrary } from '../library';
import { StartCard, useStart } from '../start';
import { EngineReadProvider, useEngineEditor } from '../state';
import { EngineSaveBar } from './EngineSaveBar';
import { PendingBanner } from './PendingBanner';
import { useUndoShortcuts } from './shortcuts';
import { VersionsPanel } from './VersionsPanel';

// The pro editor's own chunk: a viewer in the simple mode never fetches it.
const ProEditorMount = dynamic(() => import('../../pro/mount').then((m) => m.ProEditorMount), {
  loading: () => <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" />,
});

const TOAST_AR = { SAVED: 'انحفظ', REVERTED: 'رجعت النسخة', CANCELLED: 'انلغى التعديل المعلّق' } as const;
/** The versions panel is where «تراجع» happens: one press of «رجّع هالنسخة». */
export const VERSIONS_HREF = '#zre-versions';

/**
 * THE NEW EDITOR AS THE PAGE MOUNTS IT (RE3c1): ONE `useEngineEditor` for the whole editor, handed to the shell's mount points — the waiting-change banner on top, «النسخ السابقة» under the body,
 * the save bar at the foot. `pro` (RE4c) is the typed place of the pro editor, `null` until RE4f mounts it: the shell draws it only when `proEditorWired` and the saved mode is «محترف». Toasts are non-blocking and say what went through; a failed first load says so with a retry (nothing was written by a read).
 */
export function EngineEditorMount({ lines, summary = null, performance = null, analysis = null, selectedRuleId = null, pro = null }: { lines: string[]; summary?: React.ReactNode; performance?: React.ReactNode; analysis?: React.ReactNode; selectedRuleId?: string | null; pro?: React.ReactNode }) {
  const editor = useEngineEditor();
  const startState = useStart(editor);
  const toast = useToast();
  useUndoShortcuts(editor);
  // Leaving (a closed tab, a reload, another address) with an unsaved draft asks first (F-15b · A-040); with nothing to lose it never asks.
  useEffect(() => {
    if (!editor.dirty) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [editor.dirty]);

  const seen = useRef(0);
  const { stored, notice } = editor;
  useEffect(() => {
    if (!stored || stored.n === seen.current) return;
    seen.current = stored.n;
    toast.done(TOAST_AR[stored.kind], undefined, stored.kind === 'SAVED' ? { label: 'تراجع', href: VERSIONS_HREF } : undefined);
  }, [stored, toast]);
  useEffect(() => {
    if (notice) toast.warn(notice);
  }, [notice, toast]);

  const failed = editor.load.status === 'failed' ? editor.load.message : null;
  const { snapshot } = editor;
  // A slot is handed `null` while its content has nothing to draw: the shell never draws an empty region.
  const banner = failed ? <LoadFailed message={failed} onRetry={() => void editor.reload()} /> : snapshot?.pending ? <PendingBanner editor={editor} /> : null;
  const versions = snapshot && (snapshot.previous.length > 0 || snapshot.pending) ? <VersionsPanel editor={editor} /> : null;
  const saveBar = snapshot && editor.canEdit && (editor.dirty || editor.error) ? <EngineSaveBar editor={editor} /> : null;
  const dryRun = dryRunShows(editor.dirty, snapshot ?? null) && snapshot ? <DryRunCard draft={editor.draft} dirty={editor.dirty} snapshot={snapshot} /> : null;
  const library = editor.history ? <RuleLibrary editor={editor} /> : null;
  const start = startState.shows ? <StartCard editor={editor} start={startState} /> : null;
  const duplicates = duplicatesShow(editor) ? <DuplicatesCard editor={editor} /> : null;
  // What the editor read, for the cards beside it that write the same document (the experiment card, D-11): `undefined` until the first read.
  const readSavedAt = snapshot ? snapshot.savedAt : undefined;
  const engineRead = React.useMemo(() => ({ savedAt: readSavedAt, adopt: editor.adoptSavedAt }), [readSavedAt, editor.adoptSavedAt]);
  return (
    <EngineReadProvider value={engineRead}>
      <LibrarySelectionProvider>
        {/* The unsaved draft goes down to the live preview of «جدول اليوم» only while it differs from what is saved. */}
        <DraftPreviewProvider draft={editor.dirty ? editor.draft : null}>
          <RulesEditorShell lines={lines} slots={{ start, duplicates, banner, builderCard: snapshot && editor.canEdit ? <RuleBuilder editor={editor} selectedRuleId={selectedRuleId} /> : null, summary, dryRun, performance, analysis, versions, saveBar, library }} pro={pro ?? <ProEditorMount editor={editor} />} canEdit={snapshot ? editor.canEdit : null} />
        </DraftPreviewProvider>
      </LibrarySelectionProvider>
    </EngineReadProvider>
  );
}
