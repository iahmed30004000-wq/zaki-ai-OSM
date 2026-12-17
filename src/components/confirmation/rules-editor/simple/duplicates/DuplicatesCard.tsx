'use client';

import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Switch';
import { Chip } from '../builder/Chip';
import { describeRule } from '../model';
import type { EngineEditor } from '../state';
import { LIST_POLICY_BOUNDS, listPolicyNumbers, listPolicyRuleFor, listPolicyRuleOf, readListPolicy, emptyDuplicatesForm, formOfDuplicates, isDuplicatesRule, readHours, togglePicked, twinOffers, validateDuplicates, verdictOffers, windowHours, windowRuleFor, WINDOW_LIMITS, type DuplicatesForm } from './model';
import { LIST_POLICY_EXPIRE_AR, LIST_POLICY_IDLE_AR, LIST_POLICY_SAID_AR, LIST_POLICY_SAVE_AR, LIST_POLICY_TITLE_AR, ALERT_AR, DUP_LEAD_AR, DUP_TITLE_AR, EDIT_AR, FORM_TITLE_AR, NAME_AR, NEW_AR, NO_RULES_AR, NO_VERDICT_AR, SAVED_AR, SAVE_AR, VERDICT_AR, WHEN_AR, WINDOW_HINT_AR, WINDOW_SAID_AR, WINDOW_SAVE_AR, WINDOW_TITLE_AR } from './words';
import { blurOnWheel } from '@/components/ui/Input';

/** What the card needs of the editor: the draft, whether she may edit, and the one door that changes the rules. */
export type DuplicatesEditor = Pick<EngineEditor, 'apply' | 'draft' | 'canEdit' | 'snapshot'>;

const freshId = (): string => `dup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** The region is drawn when the engine loaded and there is something to read or she may write. */
export function duplicatesShow(editor: DuplicatesEditor): boolean {
  return !!editor.snapshot && !editor.snapshot.unreadable && (editor.canEdit || !!editor.draft?.rules.some(isDuplicatesRule));
}

/**
 * «قواعد المكرر» (P4-8) — the owner's table of what to do with a twin, as rules he reads, switches and writes here. The window («آخر N ساعة»), each rule (how the new order stands against the twin → a verdict → a word to the
 * supervisors) and the sentence each one says are the engine's: the choices come from the registry, the save is the ordinary `SAVE_RULE` into the undoable draft (the engine's own sentence refuses what it refuses), and
 * the alert always goes to the store's confirmation supervisors, so a rule needs nobody assigned. Nothing here cancels an order: the writer does, only for a rule the owner has switched on.
 */
export function DuplicatesCard({ editor, makeId = freshId }: { editor: DuplicatesEditor; makeId?: () => string }) {
  const rules = useMemo(() => editor.draft?.rules ?? [], [editor.draft]);
  const mine = rules.filter(isDuplicatesRule);
  const offers = useMemo(() => twinOffers(), []);
  const verdicts = useMemo(() => verdictOffers(), []);
  const [form, setForm] = useState<DuplicatesForm>(() => emptyDuplicatesForm(makeId()));
  const [touched, setTouched] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [hoursText, setHoursText] = useState<string | null>(null);
  const [windowSaid, setWindowSaid] = useState<{ ok: boolean; text: string } | null>(null);
  // The list policy (A-038): the store's rule that holds it has no screen of its own, so its two numbers are written here, beside the duplicates.
  const policyRule = listPolicyRuleOf(rules);
  const policyNow = listPolicyNumbers(policyRule);
  const [policyText, setPolicyText] = useState<{ expireDays: string; idleShifts: string } | null>(null);
  const [policySaid, setPolicySaid] = useState<{ ok: boolean; text: string } | null>(null);
  const shownPolicy = policyText ?? policyNow;

  const checked = useMemo(() => validateDuplicates(form, offers), [form, offers]);
  const editing = rules.some((r) => r.id === form.id);
  const hours = windowHours(rules);
  const shownHours = hoursText ?? (hours === null ? '' : String(hours));

  const change = (next: DuplicatesForm) => {
    setForm(next);
    setTouched(true);
    setSaid(null);
  };
  const reset = () => {
    setForm(emptyDuplicatesForm(makeId()));
    setTouched(false);
  };
  const save = () => {
    if (!checked.ok) return setSaid({ ok: false, text: checked.errorAr });
    const out = editor.apply({ kind: 'SAVE_RULE', rule: checked.value });
    if (!out.ok) return setSaid({ ok: false, text: out.sentence });
    reset();
    setSaid({ ok: true, text: SAVED_AR });
  };
  const switchRule = (ruleId: string, enabled: boolean) => {
    const out = editor.apply({ kind: 'SWITCH_RULE', ruleId, enabled });
    if (!out.ok) setSaid({ ok: false, text: out.sentence });
  };
  const saveWindow = () => {
    const read = readHours(shownHours);
    if (!read.ok) return setWindowSaid({ ok: false, text: read.errorAr });
    const rule = windowRuleFor(rules, read.hours);
    if (!rule) return setWindowSaid({ ok: true, text: WINDOW_SAID_AR });
    const out = editor.apply({ kind: 'SAVE_RULE', rule });
    setWindowSaid(out.ok ? { ok: true, text: WINDOW_SAID_AR } : { ok: false, text: out.sentence });
    if (out.ok) setHoursText(null);
  };

  const savePolicy = () => {
    if (!policyRule || !shownPolicy) return;
    const read = readListPolicy(shownPolicy.expireDays, shownPolicy.idleShifts);
    if (!read.ok) return setPolicySaid({ ok: false, text: read.errorAr });
    const out = editor.apply({ kind: 'SAVE_RULE', rule: listPolicyRuleFor(policyRule, read.expireDays, read.idleShifts) });
    setPolicySaid(out.ok ? { ok: true, text: LIST_POLICY_SAID_AR } : { ok: false, text: out.sentence });
    if (out.ok) setPolicyText(null);
  };

  const may = editor.canEdit;
  return (
    <div className="zre-dup" data-duplicates>
      <h3 className="zre-dup-title">{DUP_TITLE_AR}</h3>
      <p className="zre-dup-lead">{DUP_LEAD_AR}</p>

      {may && (
        <div className="zre-dup-window" data-dup-window>
          <label className="zre-bld-edit">
            {WINDOW_TITLE_AR}
            <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" inputMode="numeric" min={WINDOW_LIMITS.min} max={WINDOW_LIMITS.max} aria-label={WINDOW_TITLE_AR} value={shownHours} onChange={(e) => { setHoursText(e.target.value); setWindowSaid(null); }} />
          </label>
          <Button size="sm" variant="secondary" onClick={saveWindow}>
            {WINDOW_SAVE_AR}
          </Button>
          <p className="zre-bld-hint">{WINDOW_HINT_AR}</p>
          {windowSaid && (
            <p className={windowSaid.ok ? 'zre-bld-ok' : 'zre-bld-refusal'} role={windowSaid.ok ? 'status' : 'alert'} data-window-said>
              {windowSaid.text}
            </p>
          )}
        </div>
      )}

      {may && policyRule && shownPolicy && (
        <div className="zre-dup-window" data-list-policy>
          <h4 className="zre-bld-title">{LIST_POLICY_TITLE_AR}</h4>
          <label className="zre-bld-edit">
            {LIST_POLICY_EXPIRE_AR}
            <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" inputMode="numeric" min={LIST_POLICY_BOUNDS.expireDays.min} max={LIST_POLICY_BOUNDS.expireDays.max} aria-label={LIST_POLICY_EXPIRE_AR} value={shownPolicy.expireDays} onChange={(e) => setPolicyText({ ...shownPolicy, expireDays: e.target.value })} />
          </label>
          <label className="zre-bld-edit">
            {LIST_POLICY_IDLE_AR}
            <input onWheel={blurOnWheel} className="zre-bld-input zre-bld-num" type="number" inputMode="numeric" min={LIST_POLICY_BOUNDS.idleShifts.min} max={LIST_POLICY_BOUNDS.idleShifts.max} aria-label={LIST_POLICY_IDLE_AR} value={shownPolicy.idleShifts} onChange={(e) => setPolicyText({ ...shownPolicy, idleShifts: e.target.value })} />
          </label>
          <Button size="sm" variant="secondary" onClick={savePolicy}>
            {LIST_POLICY_SAVE_AR}
          </Button>
          {policySaid && (
            <p className={policySaid.ok ? 'zre-bld-ok' : 'zre-bld-refusal'} role={policySaid.ok ? 'status' : 'alert'} data-list-policy-said>
              {policySaid.text}
            </p>
          )}
        </div>
      )}

      {mine.length === 0 ? (
        <p className="zre-bld-hint" data-dup-empty>{NO_RULES_AR}</p>
      ) : (
        <ul className="zre-dup-list" data-dup-list>
          {mine.map((r) => (
            <li key={r.id} className="zre-dup-rule" data-dup-rule={r.id}>
              <div className="zre-dup-rule-head">
                <strong>{r.nameAr}</strong>
                {may && (
                  <>
                    <Switch aria-label={`${r.nameAr} — شغّالة`} checked={r.enabled} onChange={(next) => switchRule(r.id, next)} label="شغّالة" />
                    <Button size="sm" variant="secondary" onClick={() => { setForm(formOfDuplicates(r, offers)); setTouched(false); setSaid(null); }}>
                      {EDIT_AR}
                    </Button>
                  </>
                )}
              </div>
              <p className="zre-dup-sentence">{describeRule(r)}</p>
            </li>
          ))}
        </ul>
      )}

      {may && (
        <div className="zre-dup-form" data-dup-form>
          <h4 className="zre-bld-title">{FORM_TITLE_AR}</h4>
          {editing && (
            <p className="zre-bld-hint">
              بتعدّل «{form.nameAr}»{' '}
              <Button size="sm" variant="secondary" onClick={reset}>
                {NEW_AR}
              </Button>
            </p>
          )}
          <label className="zre-bld-field">
            {NAME_AR}
            <input className="zre-bld-input" maxLength={80} value={form.nameAr} onChange={(e) => change({ ...form, nameAr: e.target.value })} />
          </label>
          <p className="zre-bld-hint">{WHEN_AR}</p>
          {offers.map((o) => (
            <div key={o.field} className="zre-dup-fact" role="group" aria-label={o.labelAr} data-dup-fact={o.field}>
              <span className="zre-bld-effect-label">{o.labelAr}</span>
              <div className="zre-bld-row">
                {o.values.map((v) => (
                  <Chip key={v.value} on={(form.picked[o.field] ?? []).includes(v.value)} label={`${o.labelAr}: ${v.labelAr}`} data-value={v.value} onClick={() => change(togglePicked(form, o.field, v.value))}>
                    {v.labelAr}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
          <label className="zre-bld-field">
            {VERDICT_AR}
            <select className="zre-bld-input" value={form.verdict} onChange={(e) => change({ ...form, verdict: e.target.value })}>
              <option value="">{NO_VERDICT_AR}</option>
              {verdicts.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.labelAr}
                </option>
              ))}
            </select>
          </label>
          <label className="zre-bld-field">
            {ALERT_AR}
            <input className="zre-bld-input" maxLength={200} value={form.alertAr} onChange={(e) => change({ ...form, alertAr: e.target.value })} />
          </label>
          <p className="zre-dup-sentence" aria-live="polite" data-dup-sentence>
            {checked.ok ? describeRule(checked.value) : ''}
          </p>
          {touched && !checked.ok && (
            <p className="zre-bld-refusal" role="status" data-dup-refusal>
              {checked.errorAr}
            </p>
          )}
          {said && (
            <p className={said.ok ? 'zre-bld-ok' : 'zre-bld-refusal'} role={said.ok ? 'status' : 'alert'} data-dup-said>
              {said.text}
            </p>
          )}
          <Button onClick={save} disabled={!checked.ok}>
            {SAVE_AR}
          </Button>
        </div>
      )}
    </div>
  );
}
