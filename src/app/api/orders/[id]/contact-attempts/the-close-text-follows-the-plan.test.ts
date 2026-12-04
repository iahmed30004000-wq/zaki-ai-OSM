import { describe, expect, it } from 'vitest';
import { NO_ANSWER_CLOSE, planCloseText } from '@/lib/confirmation-workflow';
import { WINBACK_RIDERS, winbackCodes } from '@/lib/winback';

/**
 * DEFINITION OF DONE — FIX-9: the close text follows the store's plan count.
 * Must work: the plan-close text says the plan's N (2/3/4/7), never «خمس»; no plan = today's text.
 * Edge: the stored code and log note stay the five-attempt ones, so loss-analysis and winback read them as before.
 * Blockers: none touched — no money, no order creation, no migration.
 */
describe('planCloseText', () => {
  it.each([2, 3, 4, 7])('a plan of %i says %i and never «خمس»', (n) => {
    const t = planCloseText(n);
    expect(t).toBe(`أُغلق بعد ${n} محاولات «لا رد» حسب الخطة`);
    expect(t).not.toContain('خمس');
  });
  it('the codes the readers depend on are unchanged', () => {
    expect(NO_ANSWER_CLOSE.five).toEqual({ reason: 'NO_ANSWER_5_ATTEMPTS', note: 'AUTO_CLOSE_NO_ANSWER_5_ATTEMPTS' });
    expect(WINBACK_RIDERS).toEqual({ NO_ANSWER_5_ATTEMPTS: 'NO_ANSWER_3_ATTEMPTS' });
  });
});

describe('winback eligibility of a plan-closed order', () => {
  it('a rule that ticks three still reads the plan close (five) exactly as before', () => {
    expect(winbackCodes(['NO_ANSWER_3_ATTEMPTS']).sort()).toEqual(['NO_ANSWER_3_ATTEMPTS', 'NO_ANSWER_5_ATTEMPTS']);
    expect(winbackCodes(['PRICE_TOO_HIGH'])).toEqual(['PRICE_TOO_HIGH']);
  });
});
