import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIRMATION_RULE_DEFAULT } from '../confirmation-rule-settings';
import { CENTER_SETTINGS_TODAY, PLAN_CLOSES_INTO_AR, validateCenterSettings, validateNoAnswerPlan, type CenterSettings } from './settings-model';

const full = (): CenterSettings => ({
  mode: 'MANUAL',
  manualSubMode: 'AGENTS_PICK',
  pullOrder: ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK'],
  noAnswerPlan: { minGapMinutes: 60, attempts: [{ day: 1, when: { kind: 'HANDLER_HOUR' }, who: 'SAME' }, { day: 2, when: { kind: 'AT', time: '11:00' }, who: 'ANY' }] },
  forced: { noAnswer: { start: '18:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false }, winback: null },
  winback: { afterDays: 3, reasons: [{ code: 'PRICE_TOO_HIGH', pricing: 'DISCOUNT' }], discounts: [{ offerId: 'o1', kind: 'PERCENT', value: 10 }] },
  numbers: structuredClone(CONFIRMATION_RULE_DEFAULT),
});

const refused = (value: unknown) => {
  const checked = validateCenterSettings(value);
  expect(checked.ok).toBe(false);
  if (checked.ok) return '';
  expect(checked.errorAr).toMatch(/[؀-ۿ]/);
  return checked.field;
};
const changed = (change: (s: Record<string, any>) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = full() as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  change(s);
  return s;
};

describe('the shape of a store’s settings', () => {
  it('today and a full value are read back exactly', () => {
    expect(validateCenterSettings(structuredClone(CENTER_SETTINGS_TODAY))).toEqual({ ok: true, settings: CENTER_SETTINGS_TODAY });
    expect(validateCenterSettings(full())).toEqual({ ok: true, settings: full() });
  });

  it('every empty value of today means «as today»', () => {
    expect(CENTER_SETTINGS_TODAY).toEqual({
      mode: 'RULES', manualSubMode: 'SUPERVISOR_ASSIGNS', pullOrder: null, noAnswerPlan: null, forced: { noAnswer: null, winback: null }, winback: null, numbers: null,
    });
  });

  it.each(['mode', 'manualSubMode', 'pullOrder', 'noAnswerPlan', 'forced', 'winback', 'numbers'])('a value without «%s» is refused: leaving a field out never resets it', (key) => {
    expect(refused(changed((s) => { delete s[key]; }))).toBe(key);
  });

  it('an unknown key is refused', () => {
    expect(refused(changed((s) => { s.extra = 1; }))).toBe('settings');
  });

  it('«الجديد» is locked first, and the order holds the four buckets once each', () => {
    expect(refused(changed((s) => { s.pullOrder = ['DEFERRED_DUE', 'NEW', 'NO_ANSWER_DUE', 'WINBACK']; }))).toBe('pullOrder');
    expect(refused(changed((s) => { s.pullOrder = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE']; }))).toBe('pullOrder');
    expect(refused(changed((s) => { s.pullOrder = ['NEW', 'NEW', 'NO_ANSWER_DUE', 'WINBACK']; }))).toBe('pullOrder');
  });

  it('a plan is 2 to 7 attempts with the first', () => {
    const one = { day: 1, when: { kind: 'AFTER', minutes: 60 }, who: 'ANY' };
    expect(refused(changed((s) => { s.noAnswerPlan.attempts = []; }))).toBe('noAnswerPlan.attempts');
    expect(refused(changed((s) => { s.noAnswerPlan.attempts = Array(7).fill(one); }))).toBe('noAnswerPlan.attempts');
    expect(validateCenterSettings(changed((s) => { s.noAnswerPlan.attempts = Array(6).fill(one); })).ok).toBe(true);
  });

  it('nothing in a store’s settings names a person: «مين بيتصل» is a turn, never a name or an id', () => {
    expect(refused(changed((s) => { s.noAnswerPlan.attempts[0].who = 'user_123'; }))).toBe('noAnswerPlan.attempts.0.who');
    expect(refused(changed((s) => { s.noAnswerPlan.attempts[0].userId = 'user_123'; }))).toBe('noAnswerPlan.attempts.0');
    expect(refused(changed((s) => { s.forced.noAnswer.agentIds = ['user_123']; }))).toBe('forced.noAnswer');
    expect(refused(changed((s) => { s.agents = ['user_123']; }))).toBe('settings');
  });

  it('«returnsAfterDays» (RET) is optional, validated like «afterDays», read back exactly, and never a null in the stored value', () => {
    const withReturns = changed((s) => { s.winback.returnsAfterDays = 5; });
    expect(validateCenterSettings(withReturns)).toEqual({ ok: true, settings: withReturns });
    expect(validateCenterSettings(full())).toEqual({ ok: true, settings: full() });
    const nulled = validateCenterSettings(changed((s) => { s.winback.returnsAfterDays = null; }));
    expect(nulled.ok && 'returnsAfterDays' in (nulled.settings.winback ?? {})).toBe(false);
    // Zero = the same day (the owner’s option, 11/12/2026); below it is still refused.
    const sameDay = changed((s) => { s.winback.returnsAfterDays = 0; s.winback.afterDays = 0; });
    expect(validateCenterSettings(sameDay)).toEqual({ ok: true, settings: sameDay });
    expect(refused(changed((s) => { s.winback.returnsAfterDays = -1; }))).toBe('winback.returnsAfterDays');
    expect(refused(changed((s) => { s.winback.afterDays = -1; }))).toBe('winback.afterDays');
    expect(refused(changed((s) => { s.winback.returnsAfterDays = 91; }))).toBe('winback.returnsAfterDays');
    expect(refused(changed((s) => { s.winback.returnsAfterDays = 2.5; }))).toBe('winback.returnsAfterDays');
    expect(refused(changed((s) => { s.winback.returnsAfterDays = '5'; }))).toBe('winback.returnsAfterDays');
  });

  it('a discount carries no price: the server computes it', () => {
    expect(refused(changed((s) => { s.winback.discounts[0].price = 5; }))).toBe('winback.discounts.0');
    expect(refused(changed((s) => { s.winback.discounts[0].value = 0; }))).toBe('winback.discounts.0.value');
    expect(refused(changed((s) => { s.winback.discounts[0] = { offerId: 'o1', kind: 'PERCENT', value: 101 }; }))).toBe('winback.discounts.0.value');
  });

  it('bad hours, counts and repeats name their field', () => {
    expect(refused(changed((s) => { s.forced.noAnswer.start = '25:00'; }))).toBe('forced.noAnswer.start');
    expect(refused(changed((s) => { s.forced.noAnswer.agentsAtOnce = 0; }))).toBe('forced.noAnswer.agentsAtOnce');
    expect(refused(changed((s) => { s.noAnswerPlan.attempts[0].day = 8; }))).toBe('noAnswerPlan.attempts.0.day');
    expect(refused(changed((s) => { s.winback.reasons.push({ code: 'PRICE_TOO_HIGH', pricing: 'NORMAL' }); }))).toBe('winback.reasons');
    expect(refused(changed((s) => { s.winback.discounts.push({ offerId: 'o1', kind: 'AMOUNT', value: 1 }); }))).toBe('winback.discounts');
  });

  it("a store's own numbers are judged by the base rule's own validator", () => {
    expect(refused(changed((s) => { s.numbers.hand = 99; }))).toBe('numbers.hand');
  });
});

/**
 * WHO ACTS ON THE SETTINGS. Stage 1 was inert: only the centre's own files and its settings door named them. Stage 2 wired the pull, so exactly one thing outside
 * acts on them — the pull's door — and only through `center-pull`, which answers null for a store that saved neither a pull order nor a forced hour.
 */
describe('who acts on these settings', () => {
  it('only the pull’s door, beside the centre’s own files and its settings door', () => {
    const root = join(process.cwd(), 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(path);
      }
    };
    walk(root);
    const own = ['lib/confirmation-center/', 'app/api/settings/confirmation-center/', 'app/api/confirmation/distribution/', 'components/confirmation/distribution/', 'components/confirmation/rules/'];
    const outside = files
      .map((f) => ({ path: relative(root, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))
      .filter((f) => !own.some((o) => f.path.startsWith(o)))
      .filter((f) => /from ['"][^'"]*confirmation-center\/(settings-model|store-settings|conflicts|desk-context|pull-decision|center-pull)['"]/.test(f.text))
      .map((f) => f.path);
    // Stage 6 (win-back): the win-back's own files read a store's saved win-back rules (`CenterSettings.winback`) — the one policy question
    // `winback-policy.ts` answers for every win-back door. They sit under the `winback-*` names and the win-back component folder, nowhere else.
    const winbackOwn = outside.filter((p) => /^(lib\/winback-[a-z-]+\.ts|components\/confirmation\/winback\/[A-Za-z]+\.tsx)$/.test(p));
    // ADDED 2026-11-30 (S3 «شغلي»): the agent's own day reads the store's centre settings (read only) to say what the pull bar may do.
    // ADDED (RE3p1): the editor's library door reads the desk's ORDER (`readDeskAgents`: id → seat number, never a name) to say which seat a person holds; it reads no setting.
    // ADDED (FIX-SUM): «القاعدة بالمختصر» reads the store's saved no-answer plan (read only) to say the plan the door closes by.
    expect(outside.filter((p) => !winbackOwn.includes(p))).toEqual(['app/api/confirmation/pull/route.ts', 'app/api/confirmation/rules-editor/library/route.ts', 'app/api/orders/[id]/contact-attempts/route.ts', 'lib/confirmation-rule-summary.ts', 'lib/shughli/my-day.ts']);
  }, 60_000);
});

describe('the plan contract R5-plan and E1 import', () => {
  const ok = { minGapMinutes: 30, attempts: [{ day: 1, when: { kind: 'HANDLER_HOUR' }, who: 'SAME' }, { day: 2, when: { kind: 'AT', time: '18:00' }, who: 'NEXT' }] };

  it('accepts 2 to 7 attempts with the first (1 to 6 sent), and says where the first wrong field is', () => {
    expect(validateNoAnswerPlan(ok)).toMatchObject({ ok: true });
    expect(validateNoAnswerPlan({ ...ok, attempts: [] })).toMatchObject({ ok: false, field: 'attempts' });
    expect(validateNoAnswerPlan({ ...ok, attempts: Array.from({ length: 7 }, () => ok.attempts[0]) })).toMatchObject({ ok: false, field: 'attempts' });
    expect(validateNoAnswerPlan({ ...ok, attempts: Array.from({ length: 6 }, () => ok.attempts[0]) })).toMatchObject({ ok: true });
  });

  it('NEGATIVE: a day of 0 or 8, a gap above its range, an unknown «who» or «when», a bad hour, an extra key — each refused with its field', () => {
    const bad = (attempt: object, field: string) => expect(validateNoAnswerPlan({ ...ok, attempts: [{ ...ok.attempts[0], ...attempt }] })).toMatchObject({ ok: false, field: `attempts.0.${field}`.replace(/\.$/, '') });
    bad({ day: 0 }, 'day');
    bad({ day: 8 }, 'day');
    bad({ who: 'EVERYONE' }, 'who');
    bad({ when: { kind: 'AT', time: '25:00' } }, 'when.time');
    expect(validateNoAnswerPlan({ ...ok, minGapMinutes: 721 })).toMatchObject({ ok: false, field: 'minGapMinutes' });
    expect(validateNoAnswerPlan({ ...ok, extra: 1 })).toMatchObject({ ok: false });
    expect(validateNoAnswerPlan(null)).toMatchObject({ ok: false, field: 'noAnswerPlan' });
  });

  it('closes into «ملاغاة سابقاً»', () => {
    expect(PLAN_CLOSES_INTO_AR).toBe('ملغاة سابقاً');
  });
});
