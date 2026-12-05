import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findCompany, findMarks, readDeskAgents, flowOn } = vi.hoisted(() => ({ findCompany: vi.fn(), findMarks: vi.fn(), readDeskAgents: vi.fn(), flowOn: vi.fn() }));
vi.mock('./agent-flow', () => ({ agentFlowOn: flowOn }));
vi.mock('../db', () => ({ db: { company: { findUnique: findCompany }, attendanceMark: { findMany: findMarks } } }));
vi.mock('./desk-context', () => ({ readDeskAgents }));

import { zonedTimeToInstant } from '../business-calendar';
import { POSTPONE_LEAD_DAYS } from '../confirmation-queue';
import { versionedAfterSave } from '../versioned-settings';
import { centerPickFor } from './center-pull';
import { CENTER_SETTINGS_TODAY, type CenterSettings } from './settings-model';

/**
 * DEFINITION OF DONE (FIX-MISMATCH 3): `deferred.returnLeadDays` was stored and never read; the pull used the constant. Now the pull's «المؤجل المستحق» reads the stored
 * 0/1/2 days, and a store that saved nothing reads the constant exactly as before.
 */
const JO = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' };
const NOW = zonedTimeToInstant(JO.timezone, 2026, 11, 2, 12, 0);
const DAY = 24 * 60 * 60 * 1000;
const scope = { companyId: 'c1', storeId: 's1' };
let company = 0;

const stored = (over: Partial<CenterSettings>) => {
  const rule = { ...CENTER_SETTINGS_TODAY, mode: 'RULES' as const, pullOrder: ['NEW' as const, 'DEFERRED_DUE' as const, 'NO_ANSWER_DUE' as const, 'WINBACK' as const], ...over };
  const at = zonedTimeToInstant(JO.timezone, 2026, 11, 1, 0, 0);
  findCompany.mockResolvedValue({ settings: JSON.stringify({ confirmationCenter: { v: 1, stores: { s1: versionedAfterSave(null, { rule, effectiveAt: at, byUserId: null }, at.getTime(), CENTER_SETTINGS_TODAY) } } }) });
};

/** The latest date the first-asked bucket lets a postponed order be due, read from the very predicate the pull sent to the database. */
async function leadEndOf(): Promise<number> {

  const pick = await centerPickFor({ companyId: `co${++company}`, storeId: 's1', userId: 'a', country: JO, now: NOW });
  const asked: unknown[] = [];
  await pick!({ order: { findFirst: async ({ where }: { where: unknown }) => (JSON.stringify(where).includes('postponedUntil') ? (asked.push(where), { id: 'x' }) : null) } } as never, { scope, now: NOW });
  const dates: number[] = [];
  JSON.stringify(asked[0], (_k, v) => (v && typeof v === 'object' && 'lte' in v ? (dates.push(new Date(v.lte as string).getTime()), v) : v));
  return Math.max(...dates);
}

describe('the pull reads the stored `deferred.returnLeadDays`', () => {
  beforeEach(() => {
    findCompany.mockReset();
    findMarks.mockReset().mockResolvedValue([{ userId: 'a', kind: 'CHECK_IN', at: NOW }]);
    readDeskAgents.mockReset().mockResolvedValue([{ id: 'a', name: '', workFrom: 0, workTo: 1440, takesWinback: false, noAnswerHour: null, winbackHour: null }]);
    flowOn.mockReset().mockResolvedValue(true);
  });

  it('nothing saved: the constant (byte for byte as before)', async () => {
    stored({});
    expect(await leadEndOf()).toBe(NOW.getTime() + POSTPONE_LEAD_DAYS * DAY);
  });

  it.each([0, 1, 2].map((days) => ({ days })))('saved $days days: the due date is now + that many days', async ({ days }) => {
    stored({ deferred: { returnLeadDays: days as 0 | 1 | 2 } });
    expect(await leadEndOf()).toBe(NOW.getTime() + days * DAY);
  });
});
