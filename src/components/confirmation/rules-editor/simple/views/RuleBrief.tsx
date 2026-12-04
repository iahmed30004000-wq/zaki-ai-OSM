import React, { useMemo } from 'react';
import { RiFileList3Line, RiLoader4Line } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import type { Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { DayTableHook } from './hooks';
import { NO_RULES_AR, briefSentence, rowAt } from './words';

/**
 * «القاعدة بالمختصر (بالمحرك)» (RE3f) — for each girl ONE sentence of what governs her now and which saved rule wins (`describeRule`). The answer is the resolver's own, read from the row of
 * «now» of the day table; no rule deciding says so. With no engine rule at all: «ما في قواعد محرك — الأساس هو اللي ماشي».
 */
export function RuleBrief({ table, rules, peopleNoteAr }: { table: DayTableHook; rules: readonly Rule[]; peopleNoteAr?: string | null }) {
  const byId = useMemo(() => new Map(rules.map((r) => [r.id, r])), [rules]);
  return (
    <section className="zre-v-card" data-view="rule-brief" aria-label="القاعدة بالمختصر بالمحرك">
      <h3 className="zre-v-title">
        <RiFileList3Line aria-hidden className="zre-v-icon" />
        القاعدة بالمختصر (بالمحرك)
      </h3>
      {rules.length === 0 ? (
        <p className="zre-v-empty" data-empty>{NO_RULES_AR}</p>
      ) : table.state === 'loading' ? (
        <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" role="status" />
      ) : table.state === 'failed' ? (
        <LoadFailed message={table.failure.messageAr} onRetry={table.reload} />
      ) : table.data.seats.length === 0 ? (
        <p className="zre-v-empty" data-empty>ما في موظفات على طاولة هالمتجر.</p>
      ) : (
        <>
          {peopleNoteAr && <p className="zre-v-note" data-people-note>{peopleNoteAr}</p>}
          <ul className="zre-v-list" data-brief-list>
            {table.data.seats.map((s) => {
              const i = rowAt(table.data.rows, table.data.nowMinute);
              return (
                <li key={s.id} data-seat={s.id}>
                  {briefSentence(s, i >= 0 ? s.cells[i] : undefined, byId)}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
