import { describe, expect, it } from 'vitest';
import { needsContactFirst, needsRegionFirst } from '@/lib/confirmation-queue';
import { CALL_PROOF_WORDS } from '@/lib/call-proof-words';
import { PICKABLE_REJECTION_REASONS } from '@/lib/confirmation-workflow';
import { outcomeLocks } from './outcome-locks';
import { FOLLOW_UP_CHOICES } from './InlineChoices';
import { trackedCall } from './call-track';

/**
 * «شغلي» GROUPS THE BUTTONS; IT DOES NOT MOVE A GATE. Each lock is held against the SERVER'S OWN RULE, for every case: a button the screen shuts is one the
 * door would refuse, and a button it leaves open is one the door does not refuse for that reason.
 */

const OPEN = { text: null, wait: false };
const lock = (over: Partial<Parameters<typeof outcomeLocks>[0]> = {}) =>
  outcomeLocks({ attempts: 1, regionId: 'r1', proof: OPEN, contactFirstText: 'اتصل أول', ...over });

describe('against the server’s own rules', () => {
  it.each([0, 1, 3])('«تأكيد» · «تأجيل» · «متابعة» with %i attempts', (attempts) => {
    const l = lock({ attempts });
    const refused = (action: string) => needsContactFirst({ action, isHolder: true, hasAttempt: attempts > 0 });
    expect(!!l.confirm).toBe(refused('confirm'));
    expect(!!l.schedule).toBe(refused('schedule_follow_up'));
    expect(!!l.answered).toBe(refused('confirm'));
  });

  it.each([0, 1])('every rejection reason with %i attempts is shut exactly when the door refuses it', (attempts) => {
    const l = lock({ attempts });
    for (const reason of PICKABLE_REJECTION_REASONS) {
      expect(l.rejectReason(reason), reason).toBe(needsContactFirst({ action: 'reject', isHolder: true, hasAttempt: attempts > 0, rejectionReason: reason }));
    }
  });

  it.each([null, '', '  ', 'r1', undefined])('no confirmation without a governorate (%j)', (regionId) => {
    const shut = !!lock({ regionId }).confirm;
    expect(shut).toBe(regionId === undefined ? false : needsRegionFirst({ regionId }));
  });
});

describe('the call proof', () => {
  it('«لا يرد» is shut with the server’s sentence, and open without one', () => {
    expect(lock({ proof: { text: CALL_PROOF_WORDS.noOpened, wait: false } }).noAnswer).toBe(CALL_PROOF_WORDS.noOpened);
    expect(lock().noAnswer).toBeNull();
  });

  it('«رقم خاطئ» needs only the press: shut before it, open during the wait', () => {
    expect(lock({ proof: { text: CALL_PROOF_WORDS.noOpened, wait: false } }).wrongNumber).toBe(CALL_PROOF_WORDS.noOpened);
    expect(lock({ proof: { text: CALL_PROOF_WORDS.wait(12), wait: true } }).wrongNumber).toBeNull();
    expect(lock().wrongNumber).toBeNull();
  });
});

describe('«متابعة» offers the system’s reasons', () => {
  it('neither «العميل طلب التأجيل» (that is «تأجيل») nor «لا يرد» (a call result, never a date)', () => {
    expect(FOLLOW_UP_CHOICES.map((r) => r.value)).toEqual(['CUSTOMER_REQUESTED_CALLBACK', 'FAILED_CONFIRMATION', 'OTHER']);
  });
});

describe('which call the tracker is about', () => {
  const line = (createdAt: string, result = 'OPENED', contactMethod = 'PHONE') => ({ createdAt, result, contactMethod });
  const t = (iso: string) => Date.parse(iso);

  it('no press and nothing in the log: no tracker', () => {
    expect(trackedCall({ lines: [], pressedAt: null, claimedAt: null, offsetMs: 0 })).toBeNull();
  });

  it('counts the «اتصال» presses only — not messages, not outcomes', () => {
    const lines = [line('2026-11-30T08:00:00Z'), line('2026-11-30T08:01:00Z', 'NO_ANSWER'), line('2026-11-30T08:02:00Z', 'OPENED', 'WHATSAPP'), line('2026-11-30T09:00:00Z')];
    expect(trackedCall({ lines, pressedAt: null, claimedAt: null, offsetMs: 0 })).toEqual({ number: 2, startedAt: t('2026-11-30T09:00:00Z') });
  });

  it('a press still on its way is the next call; landed, it is counted once', () => {
    const lines = [line('2026-11-30T08:00:00Z')];
    const pressedAt = t('2026-11-30T09:00:00Z');
    expect(trackedCall({ lines, pressedAt, claimedAt: null, offsetMs: 0 })).toEqual({ number: 2, startedAt: pressedAt });
    expect(trackedCall({ lines: [...lines, line('2026-11-30T09:00:01Z')], pressedAt, claimedAt: null, offsetMs: 0 })).toEqual({ number: 2, startedAt: pressedAt });
  });

  it('the log’s server times are read on the phone’s clock, and a call from before she took the order is not shown', () => {
    const lines = [line('2026-11-30T08:00:10Z')];
    expect(trackedCall({ lines, pressedAt: null, claimedAt: null, offsetMs: 10_000 })!.startedAt).toBe(t('2026-11-30T08:00:00Z'));
    expect(trackedCall({ lines, pressedAt: null, claimedAt: '2026-11-30T08:30:00Z', offsetMs: 0 })).toBeNull();
  });
});
