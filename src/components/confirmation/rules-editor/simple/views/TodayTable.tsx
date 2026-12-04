import React from 'react';
import { RiLoader4Line, RiTimeLine } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import type { DayTableHook } from './hooks';
import { cellView, rangeLabel, rowAt, seatLabel } from './words';

/**
 * «جدول اليوم (بالمحرك)» (RE3f) — time rows × girls. Each cell is the resolver's own answer for that girl in that stretch of the day (the door `…/rules-engine/day-table` builds it with the
 * same segment machinery the conflict check uses): the first bucket she pulls from, the quota left, and a one-off wears «عابرة · باقي …». A stretch where nobody on the desk can pull, inside
 * the store's hours, is a gap and is shown red. The table scrolls inside its own container, so the page itself never scrolls sideways.
 */
export function TodayTable({ table, peopleNoteAr }: { table: DayTableHook; peopleNoteAr?: string | null }) {
  return (
    <section className="zre-v-card" data-view="today-table" aria-label="جدول اليوم بالمحرك">
      <h3 className="zre-v-title">
        <RiTimeLine aria-hidden className="zre-v-icon" />
        جدول اليوم (بالمحرك)
        {table.state === 'ready' && table.data.preview && <span className="zre-v-preview" data-preview-tag>معاينة — لسا ما انحفظ</span>}
      </h3>
      <Body table={table} peopleNoteAr={peopleNoteAr} />
    </section>
  );
}

function Body({ table, peopleNoteAr }: { table: DayTableHook; peopleNoteAr?: string | null }) {
  if (table.state === 'loading') return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" role="status" />;
  if (table.state === 'failed') return <LoadFailed message={table.failure.messageAr} onRetry={table.reload} />;
  const { seats, rows, gaps, nowMinute } = table.data;
  if (seats.length === 0) return <p className="zre-v-empty" data-empty>ما في موظفات على طاولة هالمتجر — ما في شي يتعرض بالجدول.</p>;
  const now = rowAt(rows, nowMinute);
  const gapAt = (i: number) => gaps.some((g) => rows[i].from >= g.from && rows[i].to <= g.to);
  return (
    <>
      {peopleNoteAr && <p className="zre-v-note" data-people-note>{peopleNoteAr}</p>}
      {gaps.length > 0 && (
        <p className="zre-v-gap-note" role="status" data-gap-note>
          ما في ولا موظفة تسحب: {gaps.map((g) => rangeLabel(g)).join('، ')}
        </p>
      )}
      {/*
        A MATRIX, NOT A LIST — AND IT STAYS A TABLE.

        Time rows against the girls on the desk, read DOWN a girl's column and ACROSS a time: what the resolver answers for each of them at each stretch of the day. A card per
        row would put every girl's answer in a different place and destroy the only thing the screen is for (seeing who pulls what, when, and where nobody covers). It scrolls
        sideways inside its own container on a phone — the honest behaviour for a matrix that does not fit — and the page itself never does.
      */}
      <div className="zre-v-scroll" tabIndex={0} role="region" aria-label="جدول اليوم، بيتحرك أفقياً">
        <table className="zre-v-table">
          <thead>
            <tr>
              <th scope="col" className="zre-v-time">الوقت</th>
              {seats.map((s) => (
                <th scope="col" key={s.id} data-seat={s.id}>{seatLabel(s)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.from} data-row={row.from} data-gap={gapAt(i) ? '' : undefined} data-now={i === now ? '' : undefined}>
                <th scope="row" className="zre-v-time" dir="ltr">{rangeLabel(row)}</th>
                {seats.map((s) => {
                  const v = cellView(s.cells[i]);
                  return (
                    <td key={s.id} data-cell={v.kind} title={v.title}>
                      <span className="zre-v-cell-text">{v.text}</span>
                      {v.note && <span className="zre-v-cell-note" data-oneoff={v.kind === 'oneoff' ? '' : undefined}>{v.note}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
