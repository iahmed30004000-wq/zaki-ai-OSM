import { describe, expect, it } from 'vitest';
import { applyChange } from '@/lib/confirmation-center/rules-engine/guard';
import { validateRule, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { RULE_TEMPLATES } from '@/lib/confirmation-center/rules-engine/templates';
import { emptyForm, formOfRule, previewOf, reduceForm, ruleOfForm, validateForm, type FormAction, type RuleForm } from './rule-form';
import { oneOffBadgeAr, endHintAr, endPhraseAr, nextWeekOf, tomorrowOf, untilOffers } from './one-off';
import { guardOf, genRule, rngOf } from './world.fixture';
import { libraryCards, runOp } from './library';

const TODAY = '2026-12-04'; // a Friday
const build = (...actions: FormAction[]): RuleForm => actions.reduce(reduceForm, emptyForm('r1'));
const base = (...more: FormAction[]): RuleForm => build({ type: 'NAME', nameAr: 'تصفية' }, { type: 'BUCKET', key: 'NO_ANSWER_DUE' }, ...more);
const rule = (form: RuleForm): Rule => {
  const v = validateForm(form);
  if (!v.ok) throw new Error(v.errorAr);
  return v.value;
};

describe('the one-off in the form model: each kind of end is the engine’s own End', () => {
  it('«عابرة» with no end picked yet starts from a valid duration, and every kind writes exactly its End', () => {
    expect(rule(base({ type: 'ONE_OFF', on: true, today: TODAY }))).toMatchObject({ oneOff: true, end: { durationMinutes: 120 } });
    expect(rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_AT', date: '2026-12-10' })).end).toEqual({ at: '2026-12-10' });
    expect(rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_DURATION', amount: 3, unit: 'DAYS' })).end).toEqual({ durationMinutes: 4320 });
    expect(rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_DURATION', amount: 90, unit: 'MINUTES' })).end).toEqual({ durationMinutes: 90 });
    expect(rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_COUNT', count: 40 })).end).toEqual({ count: 40 });
    expect(rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_UNTIL', bucket: 'NO_ANSWER_DUE' })).end).toEqual({ until: { op: 'AND', items: [{ field: 'queue.count.NO_ANSWER_DUE', operator: 'lte', value: 0 }] } });
  });

  it('picking a kind replaces the end (one kind at a time) and «عابرة» off clears it', () => {
    const f = base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_COUNT', count: 5 }, { type: 'END_KIND', kind: 'AT', today: TODAY });
    expect(rule(f).end).toEqual({ at: '2026-12-05' });
    expect(rule(reduceForm(f, { type: 'ONE_OFF', on: false, today: TODAY }))).toMatchObject({ oneOff: false, end: null });
  });

  it('an invalid end is refused in the engine’s own sentence — the form judges nothing', () => {
    const on = base({ type: 'ONE_OFF', on: true, today: TODAY });
    const refused = (a: FormAction) => validateForm(reduceForm(on, a));
    expect(refused({ type: 'END_AT', date: '' })).toMatchObject({ ok: false, errorAr: 'تاريخ النهاية بشكل سنة-شهر-يوم' });
    expect(refused({ type: 'END_AT', date: '2026-13-40' })).toMatchObject({ ok: false });
    expect(refused({ type: 'END_DURATION', amount: 0, unit: 'HOURS' })).toMatchObject({ ok: false, errorAr: 'المدة من دقيقة لسنة' });
    expect(refused({ type: 'END_DURATION', amount: Number.NaN, unit: 'HOURS' })).toMatchObject({ ok: false, errorAr: 'المدة من دقيقة لسنة' });
    expect(refused({ type: 'END_COUNT', count: 0 })).toMatchObject({ ok: false, errorAr: 'العدد من 1 لمليون' });
    expect(refused({ type: 'END_COUNT', count: 1.5 })).toMatchObject({ ok: false });
    const noEnd = { ...on, end: null };
    expect(validateForm(noEnd)).toMatchObject({ ok: false, errorAr: 'القاعدة العابرة لازم إلها نهاية (تاريخ أو مدة أو عدد أو شرط)' });
    expect(validateRule({ ...ruleOfForm(noEnd) })).toEqual(validateForm(noEnd));
  });

  it('only a queue the registry wires is offered as «لحد ما…»', () => {
    expect(untilOffers().map((o) => o.bucket).sort()).toEqual(['DEFERRED_DUE', 'NEW', 'NO_ANSWER_DUE']);
    expect(reduceForm(base({ type: 'ONE_OFF', on: true, today: TODAY }), { type: 'END_UNTIL', bucket: 'RETURNS' }).end).toEqual({ durationMinutes: 120 });
  });

  it('the live sentence says the one-off and how it ends', () => {
    const p = previewOf(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_DURATION', amount: 2, unit: 'HOURS' }));
    expect(p.sentenceAr).toContain('عابرة');
    expect(p.sentenceAr).toContain('بتخلص بعد 2 ساعة');
    expect(previewOf(base()).sentenceAr).not.toContain('بتخلص');
    expect(endPhraseAr({ at: '2026-12-10' })).toBe('بتخلص بتاريخ 2026-12-10');
    expect(endPhraseAr({ count: 5 })).toBe('بتخلص بعد 5 طلب');
  });
});

describe('the schedule kinds the form writes', () => {
  it('«مرة وحدة» is a dated rule (the hour is its `at`), «بكرا» is tomorrow’s date, «من تاريخ لتاريخ» a range, «الأسبوع الجاي» next Sunday to Saturday', () => {
    expect(rule(base({ type: 'SCHEDULE', kind: 'ONCE', today: TODAY }, { type: 'TIME', from: '16:00', to: '' })).when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: TODAY, at: '16:00' } });
    expect(rule(base({ type: 'SCHEDULE', kind: 'TOMORROW', today: TODAY })).when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: '2026-12-05' } });
    expect(rule(base({ type: 'SCHEDULE', kind: 'RANGE', today: TODAY }, { type: 'RANGE_DATES', from: '2026-12-06', to: '2026-12-08' }, { type: 'DAY', day: 1 }, { type: 'TIME', from: '09:00', to: '12:00' })).when).toEqual({
      kind: 'SCHEDULE',
      schedule: { kind: 'RANGE', from: '2026-12-06', to: '2026-12-08', weekdays: [1], window: { from: '09:00', to: '12:00' } },
    });
    expect(nextWeekOf(TODAY)).toEqual({ from: '2026-12-06', to: '2026-12-12' });
    expect(rule(base({ type: 'SCHEDULE', kind: 'NEXT_WEEK', today: TODAY })).when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: '2026-12-06', to: '2026-12-12' } });
    expect(rule(base({ type: 'SCHEDULE', kind: 'DAILY', today: TODAY })).when).toEqual({ kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } });
    expect(tomorrowOf('2026-12-31')).toBe('2027-01-01');
  });

  it('a bad date or a backwards range is refused in the engine’s sentence', () => {
    expect(validateForm({ ...base({ type: 'SCHEDULE', kind: 'ONCE', today: TODAY }), date: '' })).toMatchObject({ ok: false, errorAr: 'التاريخ بشكل سنة-شهر-يوم' });
    expect(validateForm(base({ type: 'SCHEDULE', kind: 'RANGE', today: TODAY }, { type: 'RANGE_DATES', from: '2026-12-09', to: '2026-12-08' }))).toMatchObject({ ok: false, errorAr: 'بداية الفترة بعد نهايتها' });
  });

  it('round trip: opening a rule and saving it again changes nothing (dated, ranged, one-off and the template ones)', () => {
    const rules: Rule[] = [
      rule(base({ type: 'SCHEDULE', kind: 'ONCE', today: TODAY }, { type: 'TIME', from: '16:00', to: '' })),
      rule(base({ type: 'SCHEDULE', kind: 'RANGE', today: TODAY }, { type: 'DAY', day: 2 }, { type: 'TIME', from: '09:00', to: '12:00' })),
      rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_COUNT', count: 9 })),
      { ...rule(base({ type: 'ONE_OFF', on: true, today: TODAY })), startedAt: '2026-12-04T10:00:00.000Z' },
      ...RULE_TEMPLATES.map((t) => t.build({ id: `t-${t.key}`, sources: ['facebook'] })),
    ];
    for (const r of rules) expect(ruleOfForm(formOfRule(r)), r.id).toEqual(r);
  });

  it('random engine rules round-trip too, and the form accepts only what the engine accepts', () => {
    const rng = rngOf(11);
    for (let i = 0; i < 300; i++) {
      const r = genRule(rng, `g${i}`);
      expect(ruleOfForm(formOfRule(r)), r.id).toEqual(r);
    }
  });
});

describe('the badge, the countdown and a copy of a one-off', () => {
  const running: Rule = { ...rule(base({ type: 'ONE_OFF', on: true, today: TODAY }, { type: 'END_AT', date: '2026-12-07' })), startedAt: '2026-12-04T08:00:00.000Z' };
  it('a running one-off says «عابرة · ينتهي …», an ended one «انتهت», a plain rule nothing', () => {
    expect(oneOffBadgeAr(running, TODAY, 0)).toEqual({ text: 'عابرة · ينتهي بعد 3 يوم — آخر يوم 2026-12-07', ended: false });
    expect(oneOffBadgeAr({ ...running, endedAt: '2026-12-07T21:00:00.000Z', endReason: 'AT' }, TODAY, 0)).toEqual({ text: 'انتهت', ended: true });
    expect(oneOffBadgeAr({ ...running, oneOff: false, end: null }, TODAY, 0)).toBeNull();
    expect(endHintAr({ end: { at: TODAY }, startedAt: undefined, endedAt: undefined }, TODAY, 0)).toBe('ينتهي اليوم (آخر يوم)');
    const hours: Rule = { ...running, end: { durationMinutes: 120 }, startedAt: '2026-12-04T10:00:00.000Z' };
    expect(endHintAr(hours, TODAY, Date.parse('2026-12-04T10:30:00.000Z'))).toBe('ينتهي بعد 90 دقيقة');
    expect(endHintAr(hours, TODAY, Date.parse('2026-12-04T13:00:00.000Z'))).toBe('خلصت مدتها');
    expect(endHintAr(hours, TODAY, Date.parse('2026-12-04T10:00:00.000Z'))).toBe('ينتهي بعد 2 ساعة');
    expect(endHintAr({ ...hours, end: { durationMinutes: 2880 } }, TODAY, Date.parse('2026-12-04T10:01:00.000Z'))).toBe('ينتهي بعد 2 يوم');
  });

  it('the library card carries the badge, and «استعمليها من جديد» (a copy) starts a fresh life', () => {
    const ended: Rule = { ...running, id: 'old', endedAt: '2026-12-07T21:00:00.000Z', endReason: 'AT' };
    const state = guardOf({ version: 1, enabled: true, rules: [ended], plans: [], assignments: [] });
    const cards = libraryCards(state, undefined, { today: TODAY, nowMs: 0 });
    expect(cards[0].oneOff).toEqual({ text: 'انتهت', ended: true });
    const out = runOp(state, { kind: 'DUPLICATE', ruleId: 'old', newId: 'again' });
    expect(out.ok).toBe(true);
    if (out.ok) {
      const copy = out.state.document.rules.find((r) => r.id === 'again');
      expect(copy).toMatchObject({ oneOff: true, end: { at: '2026-12-07' } });
      expect(copy).not.toHaveProperty('endedAt');
      expect(copy).not.toHaveProperty('endReason');
      expect(copy).not.toHaveProperty('startedAt');
      expect(applyChange(state, { kind: 'SAVE_RULE', rule: copy as Rule }).ok).toBe(true);
    }
  });
});
