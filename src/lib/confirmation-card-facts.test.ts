import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { NO_ANSWER_RESULTS } from './confirmation-workflow';
import {
  CALLBACK_WORDS,
  LAST_ATTEMPT_WORDS,
  callbackFacts,
  daysAgoWords,
  deferredFacts,
  lostOrderFacts,
  noAnswerFacts,
  whenWords,
  withDuplicate,
  type AttemptFact,
} from './confirmation-card-facts';
import { typeBadgeOf } from './type-badge';

/**
 * THE CASE LINES OF A CARD (card v2, Part 4) — each case says exactly the lines of `docs/design/confirmation-card-v2.md`, on the store's clock, and prints nothing it does not know.
 * No customer name or phone is in this file: the names below are agents'.
 */

// Wednesday 2026-12-09 13:00 in Amman (UTC+3 all year since 2022; Damascus too).
const NOW = new Date('2026-12-09T10:00:00Z');
const TZ = 'Asia/Amman';
const at = (iso: string) => new Date(iso);
const ctx = { now: NOW, timeZone: TZ };

describe('the times — اليوم / أمس / the weekday under seven days, d/m after, 24-hour', () => {
  it('says today, yesterday, tomorrow, a weekday and a date', () => {
    expect(whenWords(at('2026-12-09T07:05:00Z'), NOW, TZ)).toBe('اليوم 10:05');
    expect(whenWords(at('2026-12-08T18:30:00Z'), NOW, TZ)).toBe('أمس 21:30');
    expect(whenWords(at('2026-12-10T08:00:00Z'), NOW, TZ)).toBe('بكرا 11:00');
    expect(whenWords(at('2026-12-05T08:00:00Z'), NOW, TZ)).toBe('السبت 11:00');
    expect(whenWords(at('2026-11-20T08:00:00Z'), NOW, TZ)).toBe('20/11 11:00');
  });
  it('reads the STORE’s day, not UTC’s (23:30 UTC is already tomorrow in Amman and Damascus)', () => {
    expect(whenWords(at('2026-12-08T23:30:00Z'), NOW, TZ)).toBe('اليوم 02:30');
  });
  it('a broken zone reads as UTC and never throws', () => {
    expect(whenWords(at('2026-12-09T07:05:00Z'), NOW, 'Not/AZone')).toBe('اليوم 07:05');
  });
  it('says the days a person says them', () => {
    expect([1, 2, 3, 11].map(daysAgoWords)).toEqual(['يوم', 'يومين', '3 أيام', '11 يوم']);
  });
});

describe('«لا رد» — who rang last, and the one before, at most two lines', () => {
  const a = (agent: string, iso: string, result: string, method = 'PHONE'): AttemptFact => ({ agent, at: at(iso), result, method });
  const ATTEMPTS = [a('رنا', '2026-12-08T10:00:00Z', 'NO_ANSWER'), a('سلمى', '2026-12-09T07:05:00Z', 'BUSY'), a('هبة', '2026-12-07T10:00:00Z', 'UNREACHABLE')];

  it('prints the newest first, then «قبلها» — never a third line', () => {
    const f = noAnswerFacts(ATTEMPTS, { ...ctx, lastAttempt: false });
    expect(f.lines).toEqual([
      { label: 'آخر مين سحبه', value: 'سلمى — اليوم 10:05 · مشغول' },
      { label: 'قبلها', value: 'رنا — أمس 13:00 · لا يرد' },
    ]);
    expect(f.lastAttempt).toBeUndefined();
  });
  it('says a WhatsApp sent after the no-answer', () => {
    const f = noAnswerFacts([...ATTEMPTS, a('سلمى', '2026-12-09T07:10:00Z', 'MESSAGE_SENT', 'WHATSAPP')], { ...ctx, lastAttempt: false });
    expect(f.lines[0].value).toBe('سلمى — اليوم 10:05 · مشغول · انبعتله واتساب');
  });
  it('NEGATIVE: a WhatsApp BEFORE the last no-answer is not «after no answer»', () => {
    const f = noAnswerFacts([...ATTEMPTS, a('سلمى', '2026-12-09T06:00:00Z', 'MESSAGE_SENT', 'WHATSAPP')], { ...ctx, lastAttempt: false });
    expect(f.lines[0].value).not.toContain('واتساب');
  });
  it('the last attempt says what happens next — under the buttons, on that attempt only', () => {
    expect(noAnswerFacts(ATTEMPTS, { ...ctx, lastAttempt: true }).lastAttempt).toBe(LAST_ATTEMPT_WORDS);
    expect(LAST_ATTEMPT_WORDS).toBe('آخر محاولة: إذا ما رد بيتسكّر تلقائي حسب القواعد');
  });
  it('an unnamed agent is left out, never «null»', () => {
    const f = noAnswerFacts([{ agent: null, at: at('2026-12-09T07:05:00Z'), result: 'NO_ANSWER', method: 'PHONE' }], { ...ctx, lastAttempt: false });
    expect(f.lines[0].value).toBe('اليوم 10:05 · لا يرد');
    expect(JSON.stringify(f)).not.toMatch(/null|undefined/);
  });
  it('the «nobody reached» words are the very codes the plan counts', () => {
    // every code the plan counts as «nobody reached» has its own word on the card
    for (const result of NO_ANSWER_RESULTS) {
      const f = noAnswerFacts([{ agent: 'سلمى', at: at('2026-12-09T07:05:00Z'), result, method: 'PHONE' }], { ...ctx, lastAttempt: false });
      expect(f.lines[0]?.value, result).toBeTruthy();
      expect(f.lines[0].value, result).not.toMatch(new RegExp(result));
    }
  });
  it('no attempt at all: no line', () => {
    expect(noAnswerFacts([], { ...ctx, lastAttempt: false }).lines).toEqual([]);
  });
});

describe('«مؤجل» — the date, who put it off and why, how many times', () => {
  const o = { postponedUntil: at('2026-12-09T11:00:00Z'), preferredTime: 'بعد العصر', postponeCount: 2 };
  it('prints the three lines', () => {
    const f = deferredFacts(o, { agent: 'رنا', at: at('2026-12-08T10:00:00Z'), note: 'بدو يسافر' }, ctx);
    expect(f.lines).toEqual([
      { label: 'الموعد', value: 'اليوم 14:00 — الوقت المفضّل بعد العصر' },
      { label: 'مين أجّله', value: 'رنا — أمس 13:00 · «بدو يسافر»' },
      { label: 'مرات التأجيل', value: '2' },
    ]);
  });
  it('a missing note, window or count is not printed', () => {
    const f = deferredFacts({ postponedUntil: at('2026-12-09T11:00:00Z'), preferredTime: null, postponeCount: 0 }, { agent: 'رنا', at: at('2026-12-08T10:00:00Z'), note: '  ' }, ctx);
    expect(f.lines).toEqual([
      { label: 'الموعد', value: 'اليوم 14:00' },
      { label: 'مين أجّله', value: 'رنا — أمس 13:00' },
    ]);
  });
});

describe('«استرجاع» — the cancelled order, why and who closed it', () => {
  const old = { number: 'JO-1001', lostAt: at('2026-12-06T10:00:00Z'), reasonAr: 'السعر عالي', lostBy: 'هبة', returned: false, courier: null, courierSaid: null, backOnShelf: false };
  it('prints «الطلب القديم» and «السبب · ألغاه»', () => {
    expect(lostOrderFacts(old, ctx).lines).toEqual([
      { label: 'الطلب القديم', value: 'JO-1001 — انلغى من 3 أيام' },
      { label: 'السبب', value: 'السعر عالي · ألغاه: هبة' },
    ]);
  });
  it('without a closer, the reason stands alone', () => {
    expect(lostOrderFacts({ ...old, lostBy: null }, ctx).lines[1]).toEqual({ label: 'السبب', value: 'السعر عالي' });
  });
  it('no old order: nothing', () => {
    expect(lostOrderFacts(null, ctx).lines).toEqual([]);
  });
});

describe('«مرتجع» — the parcel that came back, what the courier says, and the shelf', () => {
  const back = { number: 'SY-2002', lostAt: at('2026-12-07T10:00:00Z'), reasonAr: 'x', lostBy: null, returned: true, courier: 'باشا', courierSaid: 'الزبون رفض الاستلام', backOnShelf: true };
  it('prints «الطرد القديم» and «الشركة بتقول» with the shelf', () => {
    expect(lostOrderFacts(back, ctx).lines).toEqual([
      { label: 'الطرد القديم', value: 'SY-2002 — رجع من باشا قبل يومين' },
      { label: 'الشركة بتقول', value: 'الزبون رفض الاستلام · القطع رجعت عالرف' },
    ]);
  });
  it('NEGATIVE: the pieces not back on the shelf are not claimed', () => {
    expect(lostOrderFacts({ ...back, backOnShelf: false }, ctx).lines[1].value).toBe('الزبون رفض الاستلام');
  });
  it('no courier name: «رجع» alone — never «null»', () => {
    const f = lostOrderFacts({ ...back, courier: null, courierSaid: null, backOnShelf: false }, ctx);
    expect(f.lines).toEqual([{ label: 'الطرد القديم', value: 'SY-2002 — رجع قبل يومين' }]);
  });
});

describe('«الزبون رجع رن» — what it was, and why there are no call buttons', () => {
  it('says the old case and who had it, and marks the hold', () => {
    const f = callbackFacts({ caseWord: 'لا رد', agent: 'رنا' });
    expect(f.callback).toBe(true);
    expect(f.lines).toEqual([{ value: `كان «لا رد» عند رنا · ${CALLBACK_WORDS}` }]);
    expect(CALLBACK_WORDS).toBe('بينسجّل اتصال من الزبون، فبيفتح التأكيد بلا ما ترن');
  });
  it('without an agent, no «عند»', () => {
    expect(callbackFacts({ caseWord: 'جديد', agent: null }).lines[0].value).toBe(`كان «جديد» · ${CALLBACK_WORDS}`);
  });
});

describe('«مكرر؟» — another order of the same number is alive', () => {
  it('puts a red line first, linked to the other order, and flags the card', () => {
    const f = withDuplicate(noAnswerFacts([], { ...ctx, lastAttempt: false }), { id: 'o-2', orderNumber: 'JO-1002', statusAr: 'جديد' });
    expect(f.duplicate).toEqual({ orderId: 'o-2', number: 'JO-1002' });
    expect(f.lines[0]).toEqual({ value: 'في طلب تاني شغّال لنفس الرقم: JO-1002 — جديد', danger: true, href: '/orders?highlight=o-2' });
  });
  it('no twin: the facts are untouched', () => {
    const base = { lines: [{ value: 'x' }] };
    expect(withDuplicate(base, null)).toBe(base);
  });
});

describe('the badge of each case', () => {
  const ask = { winback: false, noAnswers: 0, attemptWords: 'محاولة 2 من 5', timeZone: TZ, now: NOW };
  it('NEW · NO_ANSWER with its attempt · DEFERRED once its time came · WINBACK · RETURN · CALLBACK', () => {
    expect(typeBadgeOf({ confirmationStatus: 'NEW' }, ask)).toEqual({ key: 'NEW', label: 'جديد' });
    expect(typeBadgeOf({ confirmationStatus: 'NO_ANSWER' }, { ...ask, noAnswers: 1 })).toEqual({ key: 'NO_ANSWER', label: 'لا رد', detail: 'محاولة 2 من 5' });
    expect(typeBadgeOf({ confirmationStatus: 'POSTPONED', postponedUntil: at('2026-12-09T08:00:00Z') }, ask)).toEqual({ key: 'POSTPONED', label: 'مؤجل', detail: 'حان موعده' });
    expect(typeBadgeOf({ confirmationStatus: 'POSTPONED', postponedUntil: at('2026-12-12T08:00:00Z') }, ask).detail).toBe('12/12');
    expect(typeBadgeOf({ confirmationStatus: 'NEW' }, { ...ask, winback: true })).toEqual({ key: 'WINBACK', label: 'استرجاع', detail: 'كان ملغى' });
    expect(typeBadgeOf({ confirmationStatus: 'NEW' }, { ...ask, winback: true, returned: true })).toEqual({ key: 'RETURN', label: 'مرتجع', detail: 'رجع من الشركة' });
    expect(typeBadgeOf({ confirmationStatus: 'NO_ANSWER' }, { ...ask, noAnswers: 2, callback: true })).toEqual({ key: 'CALLBACK', label: 'الزبون رجع رن' });
  });
});

describe('the module holds no customer', () => {
  it('reads no name, phone or address — only agents, numbers, codes and words', () => {
    const src = readFileSync('src/lib/confirmation-card-facts.ts', 'utf8') + readFileSync('src/lib/confirmation-card-facts-read.ts', 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/fullName|rawPhone|\bphone\b|\baddress\b|deliveryAddress/);
  });
});
