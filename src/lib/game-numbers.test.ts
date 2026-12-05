import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GAME_NUMBER_DEFAULTS,
  GAME_NUMBER_DEFS,
  GAME_NUMBER_KEYS,
  gameNumbersFrom,
  validateGameNumbers,
} from './game-numbers';
import { forgetGameNumbers, readGameNumbers } from './game-numbers-store';
import { AUTO_RELEASE_BUSINESS_MINUTES, CLAIM_CAPS, capRefusal, pullRefusal, releaseStaleClaims } from './confirmation-queue';
import { PULL_PACE } from './confirmation-rules';
import { employeeNumbersOf } from './employee-numbers';
import { CONFIRMATION_RULE_DEFAULT } from './confirmation-rule-settings';
import { ROUNDS_OFF } from './no-answer-rounds';
import { QUEUE_HEALTH, healthAlerts, healthRuleAr, type QueueHealth } from './queue-health-words';
import { findConfirmedTwins } from './confirmed-twin';
import { carryNotices } from './confirmation-center/rules-engine/effects';
import type { Effect } from './confirmation-center/rules-engine/resolve';

vi.mock('./notification', () => ({ createNotification: vi.fn(async () => 1) }));

/**
 * «أرقام اللعبة» — the foundation and the first four numbers (hand caps, untouched-claim release, pace). Two kinds of proof, as the brief asks:
 * changing the setting changes the real behaviour, and unset is the old behaviour to the byte.
 */

describe('the defaults are the numbers the code held before', () => {
  it('40 · 500 · 90 · 40, and the old constants are built from them', () => {
    expect(GAME_NUMBER_DEFAULTS).toMatchObject({ claimWithoutAttempt: 40, claimTotal: 500, autoReleaseMinutes: 90, pullPerHour: 40 });
    expect(CLAIM_CAPS).toEqual({ withoutAttempt: 40, total: 500 });
    expect(AUTO_RELEASE_BUSINESS_MINUTES).toBe(90);
    expect(PULL_PACE.perHour).toBe(GAME_NUMBER_DEFAULTS.pullPerHour);
  });

  it('every default sits inside its own range', () => {
    for (const k of GAME_NUMBER_KEYS) expect(GAME_NUMBER_DEFAULTS[k]).toBeGreaterThanOrEqual(GAME_NUMBER_DEFS[k].min);
    for (const k of GAME_NUMBER_KEYS) expect(GAME_NUMBER_DEFAULTS[k]).toBeLessThanOrEqual(GAME_NUMBER_DEFS[k].max);
  });

  it('the pace keeps its range of 10..80', () => {
    expect(GAME_NUMBER_DEFS.pullPerHour).toMatchObject({ min: 10, max: 80 });
  });

  it('nothing stored (or junk stored) answers the defaults, key by key', () => {
    expect(gameNumbersFrom(undefined)).toEqual(GAME_NUMBER_DEFAULTS);
    expect(gameNumbersFrom('x')).toEqual(GAME_NUMBER_DEFAULTS);
    expect(gameNumbersFrom({ claimTotal: 0, claimWithoutAttempt: 25, extra: 1 })).toEqual({ ...GAME_NUMBER_DEFAULTS, claimWithoutAttempt: 25 });
  });
});

describe('the validator', () => {
  it('accepts a number in range and drops one equal to its default', () => {
    expect(validateGameNumbers({ claimTotal: 300, claimWithoutAttempt: 40 })).toEqual({ ok: true, changed: { claimTotal: 300 } });
  });

  it('refuses a number out of range, a fraction, a string, with the field and an Arabic sentence', () => {
    for (const bad of [0, 9, 2001, 12.5, '50', null]) {
      const out = validateGameNumbers({ claimTotal: bad });
      expect(out).toMatchObject({ ok: false, field: 'claimTotal' });
      expect(out.ok === false && out.error).toMatch(/سقف اليد الكلي.*10.*2000/);
    }
  });

  it('refuses a key that is not one of the numbers, and a body that is not a block', () => {
    expect(validateGameNumbers({ nothing: 1 })).toMatchObject({ ok: false, field: 'nothing' });
    expect(validateGameNumbers([1])).toMatchObject({ ok: false });
  });
});

describe('the reader: one function, the defaults on any failure', () => {
  const clientOf = (settings: unknown) => ({ company: { findUnique: vi.fn(async () => ({ settings: JSON.stringify(settings) })) } }) as never;

  it('reads the stored numbers, and the cache answers the second ask with no statement', async () => {
    forgetGameNumbers('r1');
    const c = clientOf({ gameNumbers: { autoReleaseMinutes: 45 } });
    expect((await readGameNumbers(c, 'r1')).autoReleaseMinutes).toBe(45);
    await readGameNumbers(c, 'r1');
    expect((c as { company: { findUnique: ReturnType<typeof vi.fn> } }).company.findUnique).toHaveBeenCalledTimes(1);
  });

  it('a company with no key, a broken document and a failing read all answer the defaults', async () => {
    forgetGameNumbers('r2');
    expect(await readGameNumbers(clientOf({}), 'r2')).toEqual(GAME_NUMBER_DEFAULTS);
    forgetGameNumbers('r3');
    expect(await readGameNumbers({ company: { findUnique: async () => ({ settings: '{broken' }) } } as never, 'r3')).toEqual(GAME_NUMBER_DEFAULTS);
    forgetGameNumbers('r4');
    expect(await readGameNumbers({ company: { findUnique: async () => { throw new Error('down'); } } } as never, 'r4')).toEqual(GAME_NUMBER_DEFAULTS);
  });
});

describe('the two caps of the hand', () => {
  const counts = (total: number, withoutAttempt: number) => ({ total, withoutAttempt, untouched: null, heldForHer: 0 }) as never;

  it('unset: 40 and 500, with today’s sentences', () => {
    expect(pullRefusal(counts(10, 40))).toMatchObject({ code: 'CAP_WITHOUT_ATTEMPT', message: 'لديك 40 طلباً بلا محاولة اتصال — الحد 40.' });
    expect(pullRefusal(counts(500, 0))).toMatchObject({ code: 'CAP_TOTAL', message: 'بلغت الحد الأقصى (500 طلب لديك).' });
    expect(pullRefusal(counts(499, 39))?.code).not.toMatch(/^CAP_/);
  });

  it('set: the same pull refuses at the owner’s numbers and says them', () => {
    expect(pullRefusal(counts(10, 25), undefined, undefined, { withoutAttempt: 25 })).toMatchObject({ code: 'CAP_WITHOUT_ATTEMPT', message: 'لديك 25 طلباً بلا محاولة اتصال — الحد 25.' });
    expect(pullRefusal(counts(300, 0), undefined, undefined, { total: 300 })).toMatchObject({ code: 'CAP_TOTAL', message: 'بلغت الحد الأقصى (300 طلب لديك).' });
    expect(capRefusal(counts(300, 0), false, undefined, 300)?.code).toBe('CAP_TOTAL');
    // The returns mode's hand limit still wins over the total (its own sentence): the two are separate numbers.
    expect(pullRefusal(counts(5, 0), undefined, 5, { total: 300 })?.message).not.toMatch(/300/);
  });
});

describe('the release of an untouched claim', () => {
  const NOW = new Date('2026-11-02T12:00:00.000Z');
  const CAL = { workHoursStart: '00:00', workHoursEnd: '23:59', weekendDays: [] as number[], timezone: 'UTC' };
  const world = (settings: unknown) => {
    const claimedAt = new Date(NOW.getTime() - 60 * 60_000); // 60 working minutes ago
    const updated: string[] = [];
    const tx = {
      company: { findUnique: async () => ({ settings: JSON.stringify(settings) }) },
      order: {
        findMany: vi.fn(async () => [{ id: 'o1', claimedAt, claimedById: 'a1', companyId: 'cr', orderNumber: '1' }]),
        updateMany: vi.fn(async ({ where }: { where: { id: string } }) => (updated.push(where.id), { count: 1 })),
      },
      orderClaimHistory: { create: vi.fn(async () => undefined) },
      notification: { createMany: vi.fn(async () => ({ count: 1 })) },
    };
    return { tx: tx as never, updated, history: tx.orderClaimHistory.create };
  };

  it('unset: sixty minutes is not yet ninety — nothing goes back', async () => {
    forgetGameNumbers('cr');
    const w = world({});
    expect(await releaseStaleClaims(w.tx, { companyId: 'cr', storeId: 's' }, CAL, NOW, { rounds: ROUNDS_OFF })).toBe(0);
    expect(w.updated).toEqual([]);
  });

  it('set to 45: the same claim goes back, and the history line names the owner’s number', async () => {
    forgetGameNumbers('cr');
    const w = world({ gameNumbers: { autoReleaseMinutes: 45 } });
    expect(await releaseStaleClaims(w.tx, { companyId: 'cr', storeId: 's' }, CAL, NOW, { rounds: ROUNDS_OFF })).toBe(1);
    expect(w.updated).toEqual(['o1']);
    expect(w.history).toHaveBeenCalledWith({ data: expect.objectContaining({ reason: 'AUTO_RELEASE_45_BUSINESS_MINUTES' }) });
  });
});

describe('the pace', () => {
  const rows = [] as never[];
  const ask = { person: { id: 'u', storeId: 's' }, now: new Date('2026-11-02T12:00:00.000Z') };
  const ctx = { companyId: 'c', base: CONFIRMATION_RULE_DEFAULT, timezone: 'UTC', rules: rows };

  it('unset: forty; set: the store’s number is what a person with no rule of her own gets', () => {
    expect(employeeNumbersOf(ask, ctx).pullPerHour).toEqual({ value: 40, source: { from: 'BASE' } });
    expect(employeeNumbersOf(ask, { ...ctx, basePace: 25 }).pullPerHour).toEqual({ value: 25, source: { from: 'BASE' } });
  });
});

describe('the health thresholds', () => {
  const health: QueueHealth = {
    backlog: 100, dueNow: 3, oldestDueHours: 10, enteredToday: 0, closedToday: 0, newWaiting: 2, oldestNewMinutes: 15, noPullMinutes: 12, inShift: true,
  };

  it('unset: 150 · 24 h · 20 min · 30 min, the same alerts and the same words as before', () => {
    expect(QUEUE_HEALTH).toEqual({ backlogAlert: 150, oldestDueHours: 24, coverageMinutes: 20, unclaimedMinutes: 30 });
    expect(healthAlerts(health)).toEqual([]);
    expect(healthRuleAr()).toMatch(/أكتر من 150 بالانتظار.*24 ساعة.*20 دقيقة.*30 دقيقة/);
  });

  it('set: the same board now raises the four alerts at the owner’s numbers, and the rule sentence says them', () => {
    const n = gameNumbersFrom({ healthBacklogAlert: 50, healthOldestDueHours: 8, healthCoverageMinutes: 10, healthUnclaimedMinutes: 10 });
    expect(healthAlerts(health, n).map((a) => a.kind)).toEqual(['BACKLOG_HIGH', 'OLDEST_DUE_STALE', 'NO_PULLS', 'NEW_UNCLAIMED']);
    expect(healthRuleAr(n)).toMatch(/أكتر من 50 بالانتظار.*8 ساعة.*10 دقيقة.*10 دقيقة/);
  });
});

describe('the daily cap of the rules’ notices', () => {
  const effects = ['أ', 'ب', 'ج', 'د'].map((textAr) => ({ action: { action: 'NOTIFY', textAr } }) as unknown as Effect);
  const ask = { companyId: 'nc', storeId: 's', userId: 'u', dayStart: new Date('2026-11-02T00:00:00Z') };
  const txOf = (settings: unknown) => ({
    company: { findUnique: async () => ({ settings: JSON.stringify(settings) }) },
    notification: { findMany: vi.fn(async () => [{ message: 'x' }]) },
  });

  it('the default is the old 5', () => {
    expect(GAME_NUMBER_DEFAULTS.notifyDailyCap).toBe(5);
  });

  it('unset: a day with one notice already has room for four more; set to 2, room for one', async () => {
    forgetGameNumbers('nc');
    expect(await carryNotices(txOf({}), ask, effects)).toBe(4);
    forgetGameNumbers('nc');
    expect(await carryNotices(txOf({ gameNumbers: { notifyDailyCap: 2 } }), ask, effects)).toBe(1);
  });
});

describe('the confirmed-twin window', () => {
  const NOW = new Date('2026-11-10T12:00:00.000Z');
  const askWith = async (settings: unknown) => {
    forgetGameNumbers('tw');
    let gte = 0;
    const client = {
      company: { findUnique: async () => ({ settings: JSON.stringify(settings) }) },
      order: { findMany: vi.fn(async (a: { where: { createdAt: { gte: Date } } }) => ((gte = a.where.createdAt.gte.getTime()), [])) },
    };
    await findConfirmedTwins(client as never, { companyId: 'tw', storeId: 's', now: NOW, order: { id: 'o', customerId: 'c', replacesOrderId: null, productIds: ['p'] } as never });
    return (NOW.getTime() - gte) / 3_600_000;
  };

  it('unset: the twin must be younger than 72 hours; set to 24: than a day', async () => {
    expect(await askWith({})).toBe(72);
    expect(await askWith({ gameNumbers: { twinConfirmWindowHours: 24 } })).toBe(24);
  });
});

describe('no second copy', () => {
  it('the old constants are built from the one list, never retyped', () => {
    const queue = readFileSync(join(__dirname, 'confirmation-queue.ts'), 'utf8');
    expect(queue).toMatch(/CLAIM_CAPS = \{ withoutAttempt: GAME_NUMBER_DEFAULTS\.claimWithoutAttempt, total: GAME_NUMBER_DEFAULTS\.claimTotal \}/);
    expect(queue).toMatch(/AUTO_RELEASE_BUSINESS_MINUTES = GAME_NUMBER_DEFAULTS\.autoReleaseMinutes/);
  });
});
