'use client';

import React from 'react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { useEditorLibrary } from '../../data/hooks';
import { CheckAgent } from './CheckAgent';
import { RuleBrief } from './RuleBrief';
import { TodayTable } from './TodayTable';
import { useDayTable, type DayTableHook } from './hooks';

/**
 * THE THREE READ-SIDE VIEWS OF THE ENGINE (RE3f), mounted in the shell's `summary` slot. They describe what the PULL does under the engine, so they are drawn only when the editor's switch is
 * ON (the shell is) AND `rulesEngine.enabled` is ON (the library door says it): with the engine OFF — or while that is not yet known — nothing is drawn, because nothing here would be true (A0c).
 * One read of the day table feeds the table and the brief; the check asks only when she presses.
 */
export function EngineViews() {
  const library = useEditorLibrary();
  // Asked from here (this component stays mounted) and only once both switches are known to be ON — the table is never requested for a store whose engine is off.
  const on = library.state === 'ready' && library.data.engine.enabled && library.data.editor.enabled;
  const table = useDayTable(on);
  if (library.state === 'loading') return null;
  if (library.state === 'failed') return library.failure.kind === 'EDITOR_OFF' ? null : <LoadFailed message={library.failure.messageAr} onRetry={library.reload} />;
  if (!on) return null;
  return <Views table={table} rules={library.data.rules} peopleNoteAr={library.data.access.peopleNoteAr} />;
}

function Views({ table, rules, peopleNoteAr }: { table: DayTableHook; rules: Parameters<typeof RuleBrief>[0]['rules']; peopleNoteAr: string | null }) {
  return (
    <div className="zre-v-grid" data-engine-views>
      <RuleBrief table={table} rules={rules} peopleNoteAr={peopleNoteAr} />
      <CheckAgent seats={table.state === 'ready' ? table.data.seats : []} peopleNoteAr={peopleNoteAr} />
      <TodayTable table={table} peopleNoteAr={peopleNoteAr} />
    </div>
  );
}
