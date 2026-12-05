'use client';

import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { presentOf } from '@/components/confirmation/rules-editor/pro/history';
import { choiceBlocked } from '@/lib/confirmation-center/rules-engine/guard';
import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { OptionsAnswer } from '../../data/types';
import { WEEKDAYS_AR, bucketChips, emptyForm, formOfRule, previewOf, templateOffers } from '../model';
import type { EngineEditor } from '../state';
import { Chip } from './Chip';
import { MoveRow } from '../../shared/MoveRow';
import { chainAr, documentMoves } from '@/lib/confirmation-center/rules-engine/move-chains';
import { FilterRow } from './FilterRow';
import { FallbackRow } from './FallbackRow';
import { NO_CONFLICT_AR, NEW_RULE_AR, SAVE_RULE_AR, SAVED_TO_DRAFT_AR } from './words';
import { filterOffers, reduceBuilder, type BuilderAction } from './model';
import { OneOffRow } from './OneOffRow';
import { storeToday } from '../../data/today';
import { QuotaRow } from './QuotaRow';
import { ScheduleRow } from './ScheduleRow';
import { SOURCES_AR, SourcePills } from './SourcePills';
import { StackRows } from './StackRows';

/** What the card needs of `useEngineEditor()`: it reads the draft and the guard's state, and changes the rules only through `apply`. */
export type BuilderEditor = Pick<EngineEditor, 'apply' | 'history' | 'draft' | 'canEdit'>;

const freshId = (): string => `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const sourcesOf = (options: OptionsAnswer | null) => options?.fields.find((f) => f.key === 'order.source')?.options ?? [];

function Group({ title, children, id }: { title: string; children: React.ReactNode; id: string }) {
  return (
    <section className="zre-bld-group" aria-labelledby={`zre-bld-${id}`}>
      <h3 className="zre-bld-title" id={`zre-bld-${id}`}>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * THE RULE BUILDER (RE3c2) — the one card that writes a rule: name · «شو بتسحب» (WIRED buckets as chips) · «من / لـ» and the weekdays · filters · the ordering stack as drag rows · «ترتيب المصدر» as drag
 * pills · quotas · the sentence the rule says, live · «احفظ القاعدة». The rule is the form model's (`ruleOfForm`) and goes in as `apply({kind:'SAVE_RULE'})` — the draft then shows in the save
 * bar, whose job is saving it. A choice the engine refuses is greyed with the engine's own sentence (`choiceBlocked`) and the Save stays shut with that sentence: nothing conflicting can be saved.
 * `selectedRuleId` is the whole interface to a library (RE3d): a saved rule's id opens it for editing; `null` leaves the form as it is.
 */
export function RuleBuilderCard({ editor, options, selectedRuleId = null, makeId = freshId, now = Date.now }: { editor: BuilderEditor; options: OptionsAnswer | null; selectedRuleId?: string | null; makeId?: () => string; now?: () => number }) {
  const [id, setId] = useState(makeId);
  const [form, dispatch] = useReducer(reduceBuilder, id, emptyForm);
  const [touched, setTouched] = useState(false);
  const [nowMs] = useState(now);
  const today = storeToday(nowMs, options?.timezone);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const draftRef = useRef(editor.draft);
  useEffect(() => {
    draftRef.current = editor.draft;
  });

  const act = (a: BuilderAction) => {
    setTouched(true);
    setSaid(null);
    dispatch(a);
  };
  const open = (next: ReturnType<typeof emptyForm>) => {
    dispatch({ type: 'LOAD', form: next });
    setTouched(false);
    setSaid(null);
  };

  useEffect(() => {
    const rule = selectedRuleId === null ? undefined : draftRef.current?.rules.find((r) => r.id === selectedRuleId);
    if (rule) {
      dispatch({ type: 'LOAD', form: formOfRule(rule) });
      setTouched(false);
      setSaid(null);
    }
  }, [selectedRuleId]);

  const state = editor.history ? presentOf(editor.history) : undefined;
  // The chains this rule makes together with the saved ones (the one chain function, over the document with this rule in place of its saved self).
  const chains = useMemo(() => {
    const saved = (editor.draft?.rules ?? []).filter((r) => r.id !== form.id);
    return documentMoves([...saved, { id: form.id, then: form.moves.filter((m) => m.from !== '' && m.to !== '').map((m) => ({ action: 'MOVE', from: m.from, to: m.to })) }]);
  }, [editor.draft, form.id, form.moves]);
  const preview = useMemo(() => previewOf(form, { moves: chains }), [form, chains]);
  const chips = useMemo(() => bucketChips(form, state), [form, state]);
  const offers = useMemo(() => filterOffers(options), [options]);
  const live = useMemo(() => sourcesOf(options), [options]);
  // The whole rule asked of the engine's own judge: the same answer `apply` would give, before the press.
  const blockedAr = useMemo(() => (preview.rule && state ? choiceBlocked(state, { rule: preview.rule }, 'enabled', preview.rule.enabled) : null), [preview, state]);
  const refusal = blockedAr ?? (touched ? preview.errorAr : null);
  const pristine = !touched && form.buckets.length === 0 && form.nameAr === '' && !form.keep.then.some((a) => a.action === 'PULL' && a.stack);
  const templates = useMemo(() => (pristine ? templateOffers({ id, sources: live.map((o) => o.value) }) : []), [pristine, id, live]);
  const editing = !!editor.draft?.rules.some((r) => r.id === form.id);

  if (!editor.canEdit) return null;

  const save = () => {
    if (!preview.rule) return;
    const res = editor.apply({ kind: 'SAVE_RULE', rule: preview.rule });
    if (!res.ok) return setSaid({ ok: false, text: res.sentence });
    if (editing) return setSaid({ ok: true, text: SAVED_TO_DRAFT_AR });
    const next = makeId();
    setId(next);
    dispatch({ type: 'LOAD', form: emptyForm(next) });
    setTouched(false);
    setSaid({ ok: true, text: SAVED_TO_DRAFT_AR });
  };

  const hours = form.timing === 'RECURRING' || form.timing === 'RANGE';
  return (
    <div className="zre-bld" data-rule-builder>
      {editing && (
        <p className="zre-bld-hint">
          بتعدّل «{form.nameAr}»{' '}
          <Button size="sm" variant="secondary" onClick={() => { const next = makeId(); setId(next); open(emptyForm(next)); }}>
            {NEW_RULE_AR}
          </Button>
        </p>
      )}
      {templates.length > 0 && (
        <Group id="templates" title="ابدأ من قالب جاهز">
          <div className="zre-bld-row" data-templates>
            {templates.map((t) => (
              <Button key={t.key} variant="secondary" className="zre-bld-template" data-template={t.key} title={t.sentenceAr} onClick={() => open(formOfRule(t.rule))}>
                {t.titleAr}
              </Button>
            ))}
          </div>
        </Group>
      )}

      <label className="zre-bld-field">
        اسم القاعدة
        <input className="zre-bld-input" maxLength={80} value={form.nameAr} onChange={(e) => act({ type: 'NAME', nameAr: e.target.value })} />
      </label>

      <Group id="buckets" title="شو بتسحب">
        <div className="zre-bld-row" role="group" aria-label="شو بتسحب" data-buckets>
          {chips.map((c) => (
            <Chip key={c.key} on={c.on} label={c.labelAr} blockedAr={c.blockedAr} data-bucket={c.key} onClick={() => act({ type: 'BUCKET', key: c.key as BucketKey })} />
          ))}
        </div>
        {chips.filter((c) => c.blockedAr).map((c) => (
          <p key={c.key} className="zre-bld-why" data-why={c.key}>
            «{c.labelAr}»: {c.blockedAr}
          </p>
        ))}
      </Group>

      <Group id="when" title="متى">
        <ScheduleRow form={form} today={today} locked={form.keep.endedAt !== undefined} dispatch={act} />
        {!hours && form.timing === 'FIXED' && <p className="zre-bld-hint">توقيت هالقاعدة محفوظ بحدث أو بتوقيت نسبي، وما بيتغيّر من هون إلا إذا اخترتي نوع توقيت فوق.</p>}
        <div className="zre-bld-row">
          <label className="zre-bld-edit">
            {form.timing === 'ONCE' ? 'الساعة' : 'من'}
            <input className="zre-bld-input" type="time" disabled={!hours && form.timing !== 'ONCE'} aria-label="من ساعة" value={form.from} onChange={(e) => act({ type: 'TIME', from: e.target.value, to: form.to })} />
          </label>
          {form.timing !== 'ONCE' && (
            <label className="zre-bld-edit">
              لـ
              <input className="zre-bld-input" type="time" disabled={!hours} aria-label="لـ ساعة" value={form.to} onChange={(e) => act({ type: 'TIME', from: form.from, to: e.target.value })} />
            </label>
          )}
        </div>
        <div className="zre-bld-row" role="group" aria-label="الأيام" data-weekdays>
          {WEEKDAYS_AR.map((d, i) => (
            <Chip key={d} on={form.weekdays.includes(i)} label={d} data-day={i} disabled={!hours} onClick={() => act({ type: 'DAY', day: i })} />
          ))}
        </div>
      </Group>

      <Group id="oneoff" title="عابرة؟">
        <OneOffRow form={form} today={today} nowMs={nowMs} dispatch={act} />
      </Group>

      {offers.length > 0 && (
        <Group id="filters" title="بس الطلبات اللي">
          <FilterRow offers={offers} filters={form.keep.filters} onChange={(filters) => act({ type: 'FILTERS', filters })} />
        </Group>
      )}

      <Group id="stack" title="الترتيب">
        <StackRows form={form} dispatch={act} />
      </Group>

      {form.stack.pieces.some((p) => p.piece === 'SOURCE_RANK') && (
        <Group id="sources" title={SOURCES_AR}>
          <SourcePills form={form} live={live} dispatch={act} />
        </Group>
      )}

      <Group id="moves" title="نقل بين السلال">
        <MoveRow
          moves={form.moves}
          chainsAr={chains.chains.filter((c) => form.moves.some((m) => c.path.includes(m.from as BucketKey) || c.path.includes(m.to as BucketKey))).map((c) => chainAr(c.path))}
          onAdd={() => act({ type: 'MOVE_ADD' })}
          onSet={(index, from, to) => act({ type: 'MOVE_SET', index, from, to })}
          onRemove={(index) => act({ type: 'MOVE_REMOVE', index })}
        />
      </Group>

      <Group id="fallback" title="لما يخلص الجاهز">
        <FallbackRow fallback={form.fallback} onOn={(on) => act({ type: 'FALLBACK_ON', on })} onSet={(minMinutes, maxAttempts) => act({ type: 'FALLBACK_SET', minMinutes, maxAttempts })} onAdd={(source) => act({ type: 'FALLBACK_ADD', source })} onRemove={(index) => act({ type: 'FALLBACK_REMOVE', index })} onMove={(index, direction) => act({ type: 'FALLBACK_MOVE', index, direction })} onOrder={(index, order) => act({ type: 'FALLBACK_ORDER', index, order })} />
      </Group>

      <Group id="quotas" title="حصة">
        <QuotaRow buckets={form.buckets} limits={form.keep.limits} onChange={(limits) => act({ type: 'LIMITS', limits })} />
      </Group>

      <div className="zre-bld-foot">
        <p className="zre-bld-sentence" aria-live="polite" data-sentence>
          {preview.sentenceAr ?? 'اختاري شو بتسحب وسمّي القاعدة لتظهر جملتها هون.'}
        </p>
        {refusal ? (
          <p className="zre-bld-refusal" role="status" data-refusal>
            {refusal}
          </p>
        ) : (
          preview.rule && (
            <p className="zre-bld-ok" data-no-conflict>
              {NO_CONFLICT_AR}
            </p>
          )
        )}
        {said && (
          <p className={said.ok ? 'zre-bld-ok' : 'zre-bld-refusal'} role={said.ok ? 'status' : 'alert'} data-said>
            {said.text}
          </p>
        )}
        <Button onClick={save} disabled={!preview.rule || blockedAr !== null}>
          {SAVE_RULE_AR}
        </Button>
      </div>
    </div>
  );
}
