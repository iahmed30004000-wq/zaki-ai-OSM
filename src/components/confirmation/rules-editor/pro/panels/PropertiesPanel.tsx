'use client';

import React, { useState } from 'react';
import { RiCloseLine, RiEqualizerLine } from '@remixicon/react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { PendingChange } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineChange, GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import { bucketByKey, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { EngineDocument, Limits, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { OneOffEdit } from '@/lib/confirmation-center/rules-engine/oneoff';
import type { OptionsAnswer } from '../../data/types';
import { ScheduleRow } from '../../simple/builder/ScheduleRow';
import { FilterRow } from '../../simple/builder/FilterRow';
import { QuotaRow } from '../../simple/builder/QuotaRow';
import { StackRows } from '../../simple/builder/StackRows';
import { QUOTA_PERIODS_AR, filterOffers, filterSaid, quotaOf, type BuilderAction, type QuotaKey } from '../../simple/builder/model';
import { pieceLabelOf } from '../../simple/model/stack';
import { chainAr, documentMoves } from '@/lib/confirmation-center/rules-engine/move-chains';
import { MoveRow } from '../../shared/MoveRow';
import { DURATION_UNITS, END_KINDS, END_KIND_AR, UNIT_AR, WEEKDAYS_AR, bucketChips, describeRule, durationParts, endHintAr, endKindOf, formOfRule, templateOffers, untilBucketOf, untilOffers, type DurationUnit } from '../../simple/model';
import { localToday } from '../../data/today';
import type { DayTable } from '../../simple/views/day-table';
import { BUCKET_SHORT_AR, clock, quotaWord, rowAt } from '../../simple/views/words';
import type { SelectionItem } from '../model';
import { NO_PEOPLE, focusOf, formChange, removeWhoChange, roleLabel, rulesOfSeat, templateChange, userLabel, validityChange, validityOf, type People, type Who } from './model';

export const LOCKED_AR = 'القاعدة مقفولة — فكّي القفل من «الطبقات» لتعدّليها.';
export const NOTHING_SELECTED_AR = 'ما في شي محدّد';
export const NOTHING_SELECTED_WHY_AR = 'اختاري قاعدة من «الطبقات» أو موظفة من اللوحة لتشوفي خصائصها.';
export const HALF_WINDOW_AR = 'حددي ساعة البداية وساعة النهاية مع بعض، أو اتركيهم فاضيين';
export const NO_ONE_AR = 'ما حدا معيّن عليها';
export const ONE_OFF_ENDED_AR = 'انتهت — استعمليها من جديد من مكتبة القواعد.';
export const ONE_OFF_DIRTY_AR = 'في تعديلات لسا ما انحفظت — احفظيها الأول، لأن الأزرار هاي بتشتغل على المحفوظ.';
export const SEAT_UNKNOWN_AR = 'ما في بيانات لهالموظفة بجدول اليوم';

/** What a rule's quotas say, for a viewer who may not edit them. */
function quotasSaid(buckets: readonly BucketKey[], limits: Limits): string {
  const rows: { id: QuotaKey; labelAr: string }[] = [...buckets.map((b) => ({ id: `bucket:${b}` as const, labelAr: `«${bucketByKey(b)?.labelAr ?? b}»` })), ...QUOTA_PERIODS_AR.map((p) => ({ id: p.key, labelAr: p.labelAr }))];
  const said = rows.flatMap((r) => {
    const q = quotaOf(limits, r.id);
    return q === undefined ? [] : [`${r.labelAr}: ${q === 'UNLIMITED' ? 'بلا حد' : q}`];
  });
  return said.length === 0 ? 'بلا حصة' : said.join(' · ');
}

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

/** The one-off's buttons (RE2f door verbs): `press` answers `null` when it went through, or the door's own sentence. `dirty` = an unsaved draft: the buttons act on what is stored, so they wait. */
export interface OneOffDoor {
  dirty: boolean;
  press: (edit: OneOffEdit) => Promise<string | null>;
  /** The store's today and the instant «now» — parameters, so nothing here reads a clock but the default. */
  today?: string;
  nowMs?: number;
}

interface Common {
  /** The editor's lists (live sources, roles, …): what the filter row offers. Absent = the filters that need no list (age, value). */
  options?: OptionsAnswer | null;
  doc: EngineDocument;
  canEdit: boolean;
  act: (c: EngineChange) => void;
  onSelect: (item: SelectionItem) => void;
  people?: People;
}

/** «عابرة»: the toggle and how it ends (a date · a duration · a count · a queue emptying), written through the form model → one `apply`; and for one that RUNS, the three buttons of the door. */
function OneOffSection({ rule, editable, apply, door }: { rule: Rule; editable: boolean; apply: (c: EngineChange | null) => void; door?: OneOffDoor }) {
  const [opened] = useState(Date.now);
  const nowMs = door?.nowMs ?? opened;
  const today = door?.today ?? localToday(new Date(nowMs));
  const ended = rule.endedAt !== undefined;
  const free = editable && !ended;
  const kind = endKindOf(rule.end);
  const duration = rule.end?.durationMinutes === undefined ? null : durationParts(rule.end.durationMinutes);
  const offers = untilOffers();
  const [said, setSaid] = useState<string | null>(null);
  const [by, setBy] = useState('');
  const num = (v: string) => (v === '' ? Number.NaN : Number(v));
  const press = async (edit: OneOffEdit) => setSaid(door ? await door.press(edit) : null);
  const canPress = !!door && editable && rule.oneOff && !ended;
  const extend = (): OneOffEdit => (kind === 'AT' ? { kind: 'EXTEND_ONEOFF', ruleId: rule.id, toDate: by } : kind === 'COUNT' ? { kind: 'EXTEND_ONEOFF', ruleId: rule.id, byCount: Number(by) } : { kind: 'EXTEND_ONEOFF', ruleId: rule.id, byMinutes: Number(by) });
  return (
    <Section title="القاعدة العابرة">
      <div className="zre-prop-chips" data-prop-oneoff>
        <Button variant="quiet" size="sm" className="zre-chip-toggle" aria-pressed={rule.oneOff} disabled={!free} onClick={() => apply(formChange(rule, { type: 'ONE_OFF', on: !rule.oneOff, today }))}>
          عابرة
        </Button>
      </div>
      {ended && <p className="zre-panel-note" data-one-off-ended>{ONE_OFF_ENDED_AR}</p>}
      {rule.oneOff && !ended && (
        <>
          <div className="zre-prop-chips" role="group" aria-label="متى بتخلص" data-prop-end-kinds>
            {END_KINDS.map((k) => (
              <Button variant="quiet" size="sm" key={k} className="zre-chip-toggle" aria-pressed={kind === k} disabled={!free || (k === 'UNTIL' && offers.length === 0)} onClick={() => apply(formChange(rule, { type: 'END_KIND', kind: k, today }))}>
                {END_KIND_AR[k]}
              </Button>
            ))}
          </div>
          <div className="zre-prop-row" data-prop-end>
            {kind === 'AT' && <Field label="آخر يوم" type="date" value={rule.end?.at ?? ''} disabled={!free} onCommit={(v) => apply(formChange(rule, { type: 'END_AT', date: v }))} />}
            {kind === 'DURATION' && duration && (
              <>
                <Field label="المدة" type="number" min={1} value={Number.isNaN(duration.amount) ? '' : String(duration.amount)} disabled={!free} onCommit={(v) => apply(formChange(rule, { type: 'END_DURATION', amount: num(v), unit: duration.unit }))} />
                <label className="zre-prop-field">
                  <span>الوحدة</span>
                  <select className="zre-prop-input" value={duration.unit} disabled={!free} onChange={(e) => apply(formChange(rule, { type: 'END_DURATION', amount: duration.amount, unit: e.target.value as DurationUnit }))}>
                    {DURATION_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {UNIT_AR[u]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {kind === 'COUNT' && <Field label="عدد الطلبات" type="number" min={1} value={rule.end?.count === undefined ? '' : String(rule.end.count)} disabled={!free} onCommit={(v) => apply(formChange(rule, { type: 'END_COUNT', count: num(v) }))} />}
            {kind === 'UNTIL' && (
              <label className="zre-prop-field">
                <span>لحد ما يفضى طابور</span>
                <select className="zre-prop-input" value={untilBucketOf(rule.end) ?? ''} disabled={!free} onChange={(e) => apply(formChange(rule, { type: 'END_UNTIL', bucket: e.target.value }))}>
                  {offers.map((o) => (
                    <option key={o.bucket} value={o.bucket}>
                      {o.labelAr}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p className="zre-panel-note" data-end-hint>{endHintAr(rule, today, nowMs)}</p>
        </>
      )}
      {canPress && (
        <div className="zre-prop-oneoff-buttons" data-oneoff-buttons>
          {door.dirty && <p className="zre-panel-note zre-panel-warn">{ONE_OFF_DIRTY_AR}</p>}
          {(kind === 'AT' || kind === 'DURATION' || kind === 'COUNT') && (
            <div className="zre-prop-row">
              <label className="zre-prop-field">
                <span>{kind === 'AT' ? 'لتاريخ' : kind === 'COUNT' ? 'كم طلب زيادة' : 'كم دقيقة زيادة'}</span>
                <input className="zre-prop-input" type={kind === 'AT' ? 'date' : 'number'} min={1} value={by} onChange={(e) => setBy(e.target.value)} />
              </label>
              <Button variant="secondary" size="sm" disabled={door.dirty || by === ''} onClick={() => void press(extend())}>
                مدّدها
              </Button>
            </div>
          )}
          <div className="zre-prop-row">
            <Button variant="secondary" size="sm" disabled={door.dirty} onClick={() => void press({ kind: 'END_ONEOFF', ruleId: rule.id })}>
              خلّصها هلق
            </Button>
            <Button variant="secondary" size="sm" disabled={door.dirty} onClick={() => void press({ kind: 'KEEP_ONEOFF', ruleId: rule.id })}>
              خليها دايمة
            </Button>
          </div>
          {said && <p className="zre-panel-note zre-panel-warn" role="alert" data-oneoff-said>{said}</p>}
        </div>
      )}
    </Section>
  );
}

function RuleInspector({ rule, state, pending, ...c }: Common & { rule: Rule; state: GuardState | null; pending?: PendingChange; door?: OneOffDoor }) {
  const { doc, canEdit, act, people } = c;
  const [opened] = useState(Date.now);
  // The store's own day (the world's `startDate`), never the browser's: «بكرا» is tomorrow in the store's timezone.
  const today = c.door?.today ?? localToday(new Date(c.door?.nowMs ?? opened));
  const offers = filterOffers(c.options ?? null);
  const form = formOfRule(rule);
  const editable = canEdit && !rule.locked;
  const [half, setHalf] = useState(false);
  const mine = doc.assignments.find((a) => a.ruleId === rule.id);
  const who: { label: string; who: Who }[] = [...(mine?.userIds ?? []).map((id) => ({ label: userLabel(people, id), who: { userId: id } as Who })), ...(mine?.roleIds ?? []).map((id) => ({ label: roleLabel(people, id), who: { roleId: id } as Who }))];
  const apply = (change: EngineChange | null) => change && act(change);
  const build = (a: BuilderAction) => apply(formChange(rule, a));
  const setTime = (from: string, to: string) => {
    setHalf((from === '') !== (to === ''));
    if ((from === '') === (to === '')) apply(formChange(rule, { type: 'TIME', from, to }));
  };
  const validity = validityOf(rule);
  const chains = documentMoves(doc.rules);
  const pull = rule.then.find((a) => a.action === 'PULL');
  return (
    <div className="zre-props" data-props="RULE" data-rule={rule.id}>
      <p className="zre-prop-sentence" data-rule-sentence>
        {describeRule(rule, { moves: chains, users: mine?.userIds.map((id) => userLabel(people, id)), roles: mine?.roleIds.map((id) => roleLabel(people, id)) })}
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
      <Section title="الأوقات والأيام">
        <ScheduleRow form={form} today={today} locked={!editable || rule.endedAt !== undefined} dispatch={build} rangeDates={false} />
        {form.timing === 'FIXED' && <p className="zre-panel-note">توقيت هالقاعدة محفوظ بحدث أو بتوقيت نسبي، وما بيتغيّر من هون إلا إذا اخترتي نوع توقيت فوق.</p>}
        {form.timing === 'ONCE' && (
          <div className="zre-prop-row" data-prop-once-time>
            <Field label="الساعة" type="time" value={form.from} disabled={!editable} onCommit={(v) => build({ type: 'TIME', from: v, to: '' })} />
          </div>
        )}
        {(form.timing === 'RECURRING' || form.timing === 'RANGE') && (
          <>
            <div className="zre-prop-row">
              <Field label="من" type="time" value={form.from} disabled={!editable} onCommit={(v) => setTime(v, form.to)} />
              <Field label="لـ" type="time" value={form.to} disabled={!editable} onCommit={(v) => setTime(form.from, v)} />
            </div>
            {half && <p className="zre-panel-note zre-panel-warn">{HALF_WINDOW_AR}</p>}
            <div className="zre-prop-chips" data-prop-days>
              {WEEKDAYS_AR.map((d, i) => (
                <Button variant="quiet" size="sm" key={d} className="zre-chip-toggle" aria-pressed={form.weekdays.includes(i)} disabled={!editable} onClick={() => build({ type: 'DAY', day: i })}>
                  {d}
                </Button>
              ))}
            </div>
            {form.weekdays.length === 0 && <p className="zre-panel-note">كل الأيام</p>}
          </>
        )}
      </Section>
      {validity && (
        <Section title="فترة السريان">
          <div className="zre-prop-row" data-prop-validity>
            <Field label="من" type="date" value={validity.from} disabled={!editable} onCommit={(v) => v !== '' && apply(validityChange(rule, v, validity.to))} />
            <Field label="لـ" type="date" value={validity.to} disabled={!editable} onCommit={(v) => v !== '' && apply(validityChange(rule, validity.from, v))} />
          </div>
        </Section>
      )}
      {(canEdit || rule.oneOff) && <OneOffSection rule={rule} editable={editable} apply={apply} door={c.door} />}
      {pull && (
        <Section title="بس الطلبات اللي">
          {editable ? (
            <div data-prop-filters>
              <FilterRow offers={offers} filters={form.keep.filters} onChange={(filters) => build({ type: 'FILTERS', filters })} />
            </div>
          ) : (
            <ul className="zre-prop-people" data-prop-filters>
              {offers.flatMap((o) => {
                const said = filterSaid(o, form.keep.filters);
                return said === null ? [] : [<li key={o.field} className="zre-person"><span>{said}</span></li>];
              })}
            </ul>
          )}
          {form.keep.filters === null && <p className="zre-panel-note">كل الطلبات</p>}
        </Section>
      )}
      {pull && (
        <Section title="الترتيب">
          <div data-prop-ordering>
            {editable ? (
              <StackRows form={form} dispatch={build} />
            ) : (
              <p className="zre-panel-note">{form.stack.none ? 'بلا ترتيب' : form.stack.pieces.length === 0 ? 'على ترتيب الأساس: الأقدم أول' : form.stack.pieces.map((p) => pieceLabelOf(p.piece)).join(' ← ')}</p>
            )}
          </div>
        </Section>
      )}
      {pull && (
        <Section title="حصة">
          {editable ? (
            <div data-prop-quotas>
              <QuotaRow buckets={form.buckets} limits={form.keep.limits} onChange={(limits) => build({ type: 'LIMITS', limits })} />
            </div>
          ) : (
            <p className="zre-panel-note" data-prop-quotas>{quotasSaid(form.buckets, form.keep.limits)}</p>
          )}
        </Section>
      )}
      {(canEdit || form.moves.length > 0) && (
        <Section title="نقل بين السلال">
          <MoveRow
            moves={form.moves}
            disabled={!editable}
            chainsAr={chains.chains.filter((c) => form.moves.some((m) => c.path.includes(m.from as BucketKey) || c.path.includes(m.to as BucketKey))).map((c) => chainAr(c.path))}
            onAdd={() => apply(formChange(rule, { type: 'MOVE_SET', index: form.moves.length, from: 'NO_ANSWER_DUE', to: 'NEW' }))}
            onSet={(index, from, to) => apply(formChange(rule, { type: 'MOVE_SET', index, from, to }))}
            onRemove={(index) => apply(formChange(rule, { type: 'MOVE_REMOVE', index }))}
          />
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
export function PropertiesPanel(props: Common & { oneOff?: OneOffDoor; selection: readonly SelectionItem[]; state: GuardState | null; pending?: PendingChange; day?: DayTable | null; nowMinute?: number | null; sources?: readonly string[] }) {
  const { doc, canEdit, act, selection, state, pending, day, nowMinute, sources, people = NO_PEOPLE } = props;
  const focus = focusOf(doc, selection);
  if (focus.kind === 'RULE') return <RuleInspector rule={focus.rule} doc={doc} canEdit={canEdit} act={act} onSelect={props.onSelect} people={people} state={state} pending={pending} door={props.oneOff} options={props.options} />;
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
