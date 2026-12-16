import { describe, expect, it } from 'vitest';
import { explicitYes } from './words';

/**
 * F-30 (A-087) — the edges its block names, beside the audit's proof (`a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts`):
 * «اي» alone or beside a yes word, «اي بس…», a yes word together with a question — and the two words that look like a
 * refusal or a cancel and are not («ما شاء الله», «الغالي»). Fake sentences only.
 */
describe('«اي» is a yes alone or beside another yes word, never as «which»', () => {
  it.each(['اي', 'إي', 'إي إي', 'اي تمام', 'إي اكيد'])('«%s» is a yes', (t) => {
    expect(explicitYes(t)).toBe(true);
  });
  it.each(['اي بس بدي غيّر اللون', 'أي واحد أرخص', 'أي لون عندكم'])('NEGATIVE: «%s» is not a yes', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('a yes word with a question is a question', () => {
  it.each(['تمام؟', 'اكيد؟!', 'موافق بس كم التوصيل؟', 'صح؟ 🙏'])('NEGATIVE: «%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('what only looks like a refusal stays a yes', () => {
  it.each(['ما شاء الله تمام أكدولي', 'ما شالله تمام', 'ماشالله اكيد', 'تمام يا الغالي', 'متل ما حكيتو تمام', 'ماشي'])('«%s» is a yes', (t) => {
    expect(explicitYes(t)).toBe(true);
  });
  it.each(['ما بدنا ياه تمام', 'تمام ما رح ناخدو', 'الغاء الطلب تمام', 'ok cancelled'])('NEGATIVE: «%s» is not a yes', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('a cancel written without the alef, or «بلاها / بلاش», is not a yes', () => {
  it.each(['لغوه تمام', 'لغيه اوكي', 'لغيه الطلب تمام', 'تمام بلاها', 'بلاش اوكي'])('NEGATIVE: «%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('a refusal in one word that starts with «ما» is not a yes', () => {
  it.each(['مابدنا ياه تمام', 'مارح ناخدو تمام', 'ماراح ناخدو اوكي', 'مابدو ياه تمام', 'مابدها تمام', 'مالو داعي تمام', 'ماني موافق'])('NEGATIVE: «%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('the question mark is read in one pass', () => {
  it('a long run of «?» answers at once', () => {
    const t0 = Date.now();
    expect(explicitYes(`تمام${'?'.repeat(20_000)}x`)).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
