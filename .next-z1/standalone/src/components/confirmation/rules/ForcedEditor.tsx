'use client';

import React from 'react';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import type { CenterSettings, ForcedRotation } from '@/lib/confirmation-center/settings-model';
import type { TodayTable } from '@/lib/confirmation-center/rules-view';
import type { CenterView } from './types';
import { STATE_AR, clockOf } from './words';

export const NO_TABLE_ROWS = 'ما في ساعات تنعرض لليوم.';
export const BASIS_AR = { CHECKED_IN: 'حسب اللي سجّلوا بداية دوامهم اليوم.', DESK: 'ما حدا سجّل بداية دوامه لسا — الجدول على كل المكتب.' } as const;
export const ONE_ALONE = 'إذا وحدة لحالها بالدوام: «الجديد» أول، وبعدين سلّتها الإجبارية.';
export const SPECIAL_HOUR_HERE = 'ساعة خاصة لموظفة بتتحدّد من كرت دورها.';

const numberOf = (v: string) => (v.trim() === '' ? NaN : Number(v));
const shown = (n: number) => (Number.isNaN(n) ? '' : n);

const ROTATIONS = [
  { key: 'noAnswer', title: 'ساعة «لا رد» الإجبارية', start: '18:00' },
  { key: 'winback', title: 'ساعة الاسترجاع الإجبارية', start: '17:00' },
] as const;

export function ForcedEditor({ settings, view, table, onChange, canEdit }: { settings: CenterSettings; view: Pick<CenterView, 'ranges'>; table: TodayTable; onChange: (forced: CenterSettings['forced']) => void; canEdit: boolean }) {
  const R = view.ranges;
  const locked = !canEdit;
  return (
    <div className="space-y-3" data-forced>
      {ROTATIONS.map(({ key, title, start }) => {
        const rotation = settings.forced[key];
        const set = (next: ForcedRotation | null) => onChange({ ...settings.forced, [key]: next });
        const patch = (p: Partial<ForcedRotation>) => rotation && set({ ...rotation, ...p });
        return (
          <fieldset key={key} className="space-y-2 rounded-lg border border-[var(--sys-border)] p-3" data-rotation={key}>
            <legend className="px-1 text-sm font-medium text-[var(--sys-foreground)]">{title}</legend>
            <Checkbox label="شغّالة" checked={!!rotation} disabled={locked} onChange={(on) => set(on ? { start, slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false } : null)} />
            {rotation && (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input label="من أي ساعة" type="time" disabled={locked} value={rotation.start} onChange={(e) => patch({ start: e.target.value })} />
                  <Input label={`مدة الدور بالدقايق (${R.slotMinutes.min}–${R.slotMinutes.max})`} type="number" inputMode="numeric" disabled={locked} value={shown(rotation.slotMinutes)} onChange={(e) => patch({ slotMinutes: numberOf(e.target.value) })} />
                  <Input label={`كم وحدة مع بعض (${R.agentsAtOnce.min}–${R.agentsAtOnce.max})`} type="number" inputMode="numeric" disabled={locked} value={shown(rotation.agentsAtOnce)} onChange={(e) => patch({ agentsAtOnce: numberOf(e.target.value) })} />
                </div>
                <Checkbox label="«الجديد» بيقطعها" checked={rotation.newInterrupts} disabled={locked} onChange={(on) => patch({ newInterrupts: on })} />
              </>
            )}
          </fieldset>
        );
      })}
      <p className="text-note text-[var(--sys-muted-foreground)]">{`${SPECIAL_HOUR_HERE} ${ONE_ALONE}`}</p>
      <TodayHours table={table} />
    </div>
  );
}

/** «جدول اليوم», time × agent, as the server computed it — a list of hours so a phone never scrolls sideways. */
function TodayHours({ table }: { table: TodayTable }) {
  const nameOf = new Map(table.agents.map((a) => [a.id, a.name]));
  return (
    <section className="space-y-2" aria-label="جدول اليوم" data-today-table>
      <h3 className="text-sm font-semibold text-[var(--sys-heading)]">جدول اليوم</h3>
      <p className="text-note text-[var(--sys-muted-foreground)]">{BASIS_AR[table.basis]}</p>
      {table.rows.length === 0 ? (
        <p className="text-sm text-[var(--sys-muted-foreground)]">{NO_TABLE_ROWS}</p>
      ) : (
        <ul className="divide-y divide-[var(--sys-border)]">
          {table.rows.map((row) => (
            <li key={row.from} className="flex flex-col gap-1 py-2 sm:flex-row sm:gap-3" data-today-row={clockOf(row.from)}>
              <span className="shrink-0 text-sm font-medium tabular-nums text-[var(--sys-foreground)]" dir="ltr">
                {`${clockOf(row.from)}–${clockOf(row.to)}`}
              </span>
              <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                {row.cells.map((cell) => (
                  <li key={cell.agentId} className={`text-note ${cell.state === 'NO_ANSWER' || cell.state === 'WINBACK' ? 'font-bold text-[var(--sys-warning)]' : 'text-[var(--sys-muted-foreground)]'}`}>
                    {`${nameOf.get(cell.agentId) ?? ''}: ${STATE_AR[cell.state]}`}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
