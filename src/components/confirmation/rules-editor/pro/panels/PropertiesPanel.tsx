'use client';

import React, { useState } from 'react';
import { RiCloseLine, RiEqualizerLine } from '@remixicon/react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { PendingChange } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineChange, GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { sortPieceByKey } from '@/lib/confirmation-center/rules-engine/registry';
import { arDateTime } from '@/lib/format';
import { WEEKDAYS_AR, bucketChips, describeRule, formOfRule, templateOffers } from '../../simple/model';
import type { DayTable } from '../../simple/views/day-table';
import { BUCKET_SHORT_AR, clock, quotaWord, rowAt } from '../../simple/views/words';
import type { SelectionItem } from '../model';
import { NO_PEOPLE, endChange, focusOf, formChange, removeWhoChange, roleLabel, rulesOfSeat, templateChange, userLabel, validityChange, validityOf, type People, type Who } from './model';

export const LOCKED_AR = 'القاعدة مقفولة — فكّي القفل من «الطبقات» لتعدّليها.';
export const NOTHING_SELECTED_AR = 'ما في شي محدّد';
export const NOTHING_SELECTED_WHY_AR = 'اختاري قاعدة من «الطبقات» أو موظفة من اللوحة لتشوفي خصائصها.';
export const HALF_WINDOW_AR = 'حددي ساعة البداية وساعة النهاية مع بعض، أو اتركيهم فاضيين';
export const NO_ONE_AR = 'ما حدا معيّن عليها';
export const SEAT_UNKNOWN_AR = 'ما في بيانات لهالموظفة بجدول اليوم';

/** One collapsible group of the inspector. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="zre-prop-section" data-prop-section={title}>
      <Button variant="quiet" size="sm" className="zre-prop-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}
      </Button>
      {open && <div className="zre-prop-body">{children}</div>}
    </section>
  );
}

/** A text-like field that keeps what is typed until it is committed (Enter or leaving), so one edit is one history step. */
function Field({ label, value, type = 'text', disabled, onCommit, min }: { label: string; value: string; type?: string; disabled: boolean; onCommit: (v: string) => void; min?: number }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // The stored value moved (an undo, another panel): what is shown follows it.
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  const commit = () => text !== value && onCommit(text);
  return (
    <label className="zre-prop-field">
      <span>{label}</span>
      <input className="zre-prop-input" type={type} min={min} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </label>
  );
}

interface Common {
  doc: EngineDocument;
  canEdit: boolean;
  act: (c: EngineChange) => void;
  onSelect: (item: SelectionItem) => void;
  people?: People;
}

function RuleInspector({ rule, state, pending, ...c }: Common & { rule: Rule; state: GuardState | null; pending?: PendingChange }) {
  const { doc, canEdit, act, people } = c;
  const form = formOfRule(rule);
  const editable = canEdit && !rule.locked;
  const [half, setHalf] = useState(false);
  const mine = doc.assignments.find((a) => a.ruleId === rule.id);
  const who: { label: string; who: Who }[] = [...(mine?.userIds ?? []).map((id) => ({ label: userLabel(people, id), who: { userId: id } as Who })), ...(mine?.roleIds ?? []).map((id) => ({ label: roleLabel(people, id), who: { roleId: id } as Who }))];
  const apply = (change: EngineChange | null) => change && act(change);
  const setTime = (from: string, to: string) => {
    setHalf((from === '') !== (to === ''));
    if ((from === '') === (to === '')) apply(formChange(rule, { type: 'TIME', from, to }));
  };
  const validity = validityOf(rule);
  const pull = rule.then.find((a) => a.action === 'PULL');
  return (
    <div className="zre-props" data-props="RULE" data-rule={rule.id}>
      <p className="zre-prop-sentence" data-rule-sentence>
        {describeRule(rule, { users: mine?.userIds.map((id) => userLabel(people, id)), roles: mine?.roleIds.map((id) => roleLabel(people, id)) })}
      </p>
      {rule.locked && <p className="zre-panel-note" data-locked-note>{LOCKED_AR}</p>}
      <Section title="الاسم">
        <Field label="اسم القاعدة" value={rule.nameAr} disabled={!editable} onCommit={(v) => apply(formChange(rule, { type: 'NAME', nameAr: v }))} />
      </Section>
      {form.buckets.length > 0 && (
        <Section title="شو بتسحب">
          <div className="zre-prop-chips" data-prop-buckets>
            {bucketChips(form, state ?? undefined).map((chip) => (
              <Button variant="quiet" size="sm" key={chip.key} className="zre-chip-toggle" aria-pressed={chip.on} disabled={!editable || chip.blockedAr !== null} title={chip.blockedAr ?? undefined} onClick={() => apply(formChange(rule, { type: 'BUCKET', key: chip.key }))}>
                {chip.labelAr}
              </Button>
            ))}
          </div>
        </Section>
      )}
      {form.timing === 'RECURRING' ? (
        <Section title="الأوقات والأيام">
          <div className="zre-prop-row">
            <Field label="من" type="time" value={form.from} disabled={!editable} onCommit={(v) => setTime(v, form.to)} />
            <Field label="لـ" type="time" value={form.to} disabled={!editable} onCommit={(v) => setTime(form.from, v)} />
          </div>
          {half && <p className="zre-panel-note zre-panel-warn">{HALF_WINDOW_AR}</p>}
          <div className="zre-prop-chips" data-prop-days>
            {WEEKDAYS_AR.map((d, i) => (
              <Button variant="quiet" size="sm" key={d} className="zre-chip-toggle" aria-pressed={form.weekdays.includes(i)} disabled={!editable} onClick={() => apply(formChange(rule, { type: 'DAY', day: i }))}>
                {d}
              </Button>
            ))}
          </div>
          {form.weekdays.length === 0 && <p className="zre-panel-note">كل الأيام</p>}
        </Section>
      ) : null}
      {validity && (
        <Section title="فترة السريان">
          <div className="zre-prop-row" data-prop-validity>
            <Field label="من" type="date" value={validity.from} disabled={!editable} onCommit={(v) => v !== '' && apply(validityChange(rule, v, validity.to))} />
            <Field label="لـ" type="date" value={validity.to} disabled={!editable} onCommit={(v) => v !== '' && apply(validityChange(rule, validity.from, v))} />
          </div>
        </Section>
      )}
      {rule.oneOff && (
        <Section title="متى بتخلص">
          <div className="zre-prop-row" data-prop-end>
            <Field label="بعد كم دقيقة" type="number" min={1} value={rule.end?.durationMinutes === undefined ? '' : String(rule.end.durationMinutes)} disabled={!editable} onCommit={(v) => act(endChange(rule, 'durationMinutes', v === '' ? undefined : Number(v)))} />
            <Field label="بعد كم طلب" type="number" min={1} value={rule.end?.count === undefined ? '' : String(rule.end.count)} disabled={!editable} onCommit={(v) => act(endChange(rule, 'count', v === '' ? undefined : Number(v)))} />
          </div>
          {rule.end?.at && <p className="zre-panel-note">{`أو بتاريخ ${arDateTime(rule.end.at)}`}</p>}
        </Section>
      )}
      {pull && (
        <Section title="الترتيب">
          <div className="zre-prop-chips" data-prop-ordering>
            <Button variant="quiet" size="sm" className="zre-chip-toggle" aria-pressed={form.stack.none} disabled={!editable} onClick={() => apply(formChange(rule, { type: 'NONE', none: !form.stack.none }))}>
              بلا
            </Button>
            {form.stack.pieces.map((p) => (
              <Button variant="quiet" size="sm" key={p.piece} className="zre-chip-toggle" aria-pressed={p.on} disabled={!editable} onClick={() => apply(formChange(rule, { type: 'PIECE_ON', piece: p.piece, on: !p.on }))}>
                {sortPieceByKey(p.piece)?.labelAr ?? p.piece}
              </Button>
            ))}
          </div>
          {!form.stack.none && form.stack.pieces.length === 0 && <p className="zre-panel-note">على ترتيب الأساس</p>}
        </Section>
      )}
      <Section title="المعيّنين">
        {who.length === 0 ? (
          <p className="zre-panel-note">{NO_ONE_AR}</p>
        ) : (
          <ul className="zre-prop-people" data-prop-people>
            {who.map((w) => (
              <li key={w.who.userId ?? w.who.roleId} className="zre-person">
                <span>{w.label}</span>
                {editable && (
                  <IconButton variant="quiet" size="sm" label={`شيلي ${w.label} من القاعدة`} onClick={() => apply(removeWhoChange(doc, pending, rule.id, w.who))}>
                    <RiCloseLine aria-hidden />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

const shiftOf = (table: DayTable, seatId: string): string | null => {
  const seat = table.seats.find((s) => s.id === seatId);
  const rows = (seat?.cells ?? []).flatMap((cell, i) => (cell.working ? [table.rows[i]] : []));
  return rows.length === 0 ? null : `من ${clock(Math.min(...rows.map((r) => r.from)))} لـ${clock(Math.max(...rows.map((r) => r.to)) % 1440)}`;
};

function SeatInspector({ seatId, day, nowMinute, ...c }: Common & { seatId: string; day?: DayTable | null; nowMinute?: number | null }) {
  const seat = day?.seats.find((s) => s.id === seatId);
  const label = c.people?.canReadNames && seat?.nameAr ? seat.nameAr : seat ? `الموظفة رقم ${seat.turn}` : userLabel(c.people, seatId);
  if (!day || !seat) return <p className="zre-panel-note" data-props="SEAT">{`${label} — ${SEAT_UNKNOWN_AR}`}</p>;
  const at = rowAt(day.rows, nowMinute ?? null);
  const cell = seat.cells[at] ?? seat.cells.find((x) => x.working) ?? seat.cells[0];
  const shift = shiftOf(day, seatId);
  const rules = rulesOfSeat(c.doc, seatId);
  return (
    <div className="zre-props" data-props="SEAT" data-seat={seatId}>
      <p className="zre-prop-sentence">{label}</p>
      <Section title="دوامها">
        <p className="zre-panel-note" data-seat-shift>{shift ?? 'ما عندها دوام اليوم'}</p>
      </Section>
      <Section title="باقي لها">
        {cell && cell.working && cell.buckets.length > 0 ? (
          <ul className="zre-prop-people" data-seat-quota>
            {cell.buckets.map((b) => (
              <li key={b} className="zre-person">
                <span>{`${BUCKET_SHORT_AR[b]} — ${quotaWord(cell.quotaLeft[b])}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="zre-panel-note">ما بتسحب هلق</p>
        )}
      </Section>
      <Section title="قواعدها">
        {rules.length === 0 ? (
          <p className="zre-panel-note">ما في قاعدة معيّنة إلها بالاسم</p>
        ) : (
          <ul className="zre-prop-people" data-seat-rules>
            {rules.map((r) => (
              <li key={r.id} className="zre-person">
                <Button variant="quiet" size="sm" className="zre-person-link" onClick={() => c.onSelect({ kind: 'RULE', id: r.id })}>
                  {r.nameAr}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

/**
 * «الخصائص» (RE4d), CONTEXTUAL: it draws only what the selection has. A rule → its name, buckets, times and days, validity window, one-off end, ordering and people (each in a collapsible group; a group the
 * rule has nothing for is not drawn). A seat → her shift, what is left of her quotas now (the resolver's answer, from today's table) and her rules. Nothing selected → the ready templates. Every edit is the
 * builder's own form model → one `apply`; a locked rule, or a viewer who may not edit, gets the same fields disabled.
 */
export function PropertiesPanel(props: Common & { selection: readonly SelectionItem[]; state: GuardState | null; pending?: PendingChange; day?: DayTable | null; nowMinute?: number | null; sources?: readonly string[] }) {
  const { doc, canEdit, act, selection, state, pending, day, nowMinute, sources, people = NO_PEOPLE } = props;
  const focus = focusOf(doc, selection);
  if (focus.kind === 'RULE') return <RuleInspector rule={focus.rule} doc={doc} canEdit={canEdit} act={act} onSelect={props.onSelect} people={people} state={state} pending={pending} />;
  if (focus.kind === 'SEAT') return <SeatInspector seatId={focus.seatId} doc={doc} canEdit={canEdit} act={act} onSelect={props.onSelect} people={people} day={day} nowMinute={nowMinute} />;
  const offers = canEdit ? templateOffers({ id: 'tpl', sources }) : [];
  return (
    <div className="zre-props" data-props="NONE">
      <EmptyState icon={RiEqualizerLine} title={NOTHING_SELECTED_AR} why={NOTHING_SELECTED_WHY_AR} />
      {offers.length > 0 && (
        <ul className="zre-prop-templates" data-templates>
          {offers.map((o) => (
            <li key={o.key}>
              <Button variant="quiet" size="sm" className="zre-template" onClick={() => act(templateChange(doc, o))}>
                <span className="zre-template-title">{o.titleAr}</span>
                <span className="zre-template-line">{o.sentenceAr}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
