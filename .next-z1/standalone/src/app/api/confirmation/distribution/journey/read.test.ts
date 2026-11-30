import { describe, expect, it } from 'vitest';
import { upcomingOf, whenWords, whyOf } from './read';

const at = (iso: string) => new Date(iso);
const names = new Map([['u1', 'Agent A'], ['u2', 'Agent B'], ['boss', 'Supervisor']]);
const line = (action: string, reason: string | null, metadata: unknown, userId = 'u1', when = '2026-11-30T10:00:00Z') => ({
  action, reason, userId, createdAt: at(when), metadata: metadata === null ? null : JSON.stringify(metadata),
});

describe('«ليش هون»', () => {
  it('a pull names the step of the pull engine, and the forced hour', () => {
    const held = { claimedById: 'u1', confirmationStatus: 'IN_PROGRESS' };
    expect(whyOf(held, [line('CLAIMED', 'PULL_NEXT', { why: 'NEW' })], names)).toMatchObject({ kind: 'RULE', words: 'سحبته من الجديد حسب الترتيب', by: null });
    expect(whyOf(held, [line('CLAIMED', 'PULL_NEXT', { why: 'RETRY_DUE', forced: true })], names).words).toBe('حان موعد إعادة «لا رد» · ساعة إجبارية');
  });
  it('a hand-over names who did it; an admin override is an override', () => {
    const held = { claimedById: 'u2', confirmationStatus: 'IN_PROGRESS' };
    expect(whyOf(held, [line('TRANSFERRED', null, { performedBy: 'boss' })], names)).toMatchObject({ kind: 'MANUAL', by: 'Supervisor' });
    expect(whyOf(held, [line('OVERRIDDEN', 'ADMIN_OVERRIDE', null, 'boss')], names)).toMatchObject({ kind: 'OVERRIDE', by: 'Supervisor' });
  });
  it('the newest line that GAVE the order wins; an order nobody holds is waiting', () => {
    const lines = [line('CLAIMED', 'PULL_NEXT', { why: 'NEW' }, 'u1', '2026-11-30T09:00:00Z'), line('TRANSFERRED', null, { performedBy: 'boss' }, 'boss', '2026-11-30T10:00:00Z')];
    expect(whyOf({ claimedById: 'u2', confirmationStatus: 'NO_ANSWER' }, lines, names).kind).toBe('MANUAL');
    expect(whyOf({ claimedById: null, confirmationStatus: 'NEW' }, [...lines, line('RELEASED', 'AUTO_RELEASE', null)], names).kind).toBe('WAITING');
    expect(whyOf({ claimedById: null, confirmationStatus: 'NEW' }, [], names).words).toContain('بالطابور');
  });
  it('a word that is not a step is never repeated (it may be anything)', () => {
    const w = whyOf({ claimedById: 'u1', confirmationStatus: 'NEW' }, [line('CLAIMED', 'PULL_NEXT', { why: 'زبون فلان 0790000000' })], names);
    expect(w.kind).toBe('NONE');
    expect(JSON.stringify(w)).not.toContain('0790000000');
  });
});

describe('the next step', () => {
  const now = at('2026-11-30T12:00:00Z');
  const base = { claimedById: 'u1', nextFollowUpAt: at('2026-11-30T15:00:00Z'), postponedUntil: null };
  const ctx = { holderName: 'Agent A', counted: 1, limit: 3, timeZone: 'UTC', now, openIssue: null };

  it('a no-answer order says the attempt, when and with whom — the desk’s own counter', () => {
    expect(upcomingOf({ ...base, confirmationStatus: 'NO_ANSWER' }, ctx)).toMatchObject({ words: 'محاولة 2 من 3 · اليوم 15:00 · عند Agent A', attempt: { n: 2, of: 3 } });
  });
  it('a queue order has no holder to name', () => {
    expect(upcomingOf({ ...base, claimedById: null, confirmationStatus: 'NO_ANSWER' }, { ...ctx, holderName: null })!.words).toContain('بالطابور');
  });
  it('the last attempt done: it closes into «ملغاة سابقاً», no new attempt', () => {
    expect(upcomingOf({ ...base, confirmationStatus: 'NO_ANSWER' }, { ...ctx, counted: 3 })).toMatchObject({ attempt: null, words: expect.stringContaining('ملغاة سابقاً') });
  });
  it('postponed says its date; a decided order has no next step; an open issue says what waits', () => {
    expect(upcomingOf({ ...base, nextFollowUpAt: null, postponedUntil: at('2026-12-01T09:30:00Z'), confirmationStatus: 'POSTPONED' }, ctx)!.words).toBe('مؤجل · موعده بكرة 09:30 · عند Agent A');
    expect(upcomingOf({ ...base, confirmationStatus: 'CONFIRMED' }, ctx)).toBeNull();
    expect(upcomingOf({ ...base, confirmationStatus: 'NEW' }, { ...ctx, openIssue: 'عنوان خاطئ' })!.words).toBe('بانتظار تصحيح البيانات · عنوان خاطئ');
  });
  it('the day is the country’s, not the server’s', () => {
    // 22:30 UTC is already tomorrow 01:30 in Damascus (UTC+3).
    expect(whenWords(at('2026-11-30T22:30:00Z'), now, 'Asia/Damascus')).toBe('بكرة 01:30');
  });
});
