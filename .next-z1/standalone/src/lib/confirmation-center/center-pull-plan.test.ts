import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findCompany, findMarks, readDeskAgents, flowOn } = vi.hoisted(() => ({ findCompany: vi.fn(), findMarks: vi.fn(), readDeskAgents: vi.fn(), flowOn: vi.fn() }));
vi.mock('../db', () => ({ db: { company: { findUnique: findCompany }, attendanceMark: { findMany: findMarks } } }));
vi.mock('./desk-context', () => ({ readDeskAgents }));
vi.mock('./agent-flow', () => ({ agentFlowOn: flowOn }));

import { zonedTimeToInstant } from '../business-calendar';
import { versionedAfterSave } from '../versioned-settings';
import { centerPickFor } from './center-pull';
import type { CenterAgent } from './conflicts';
import { CENTER_SETTINGS_TODAY, type CenterSettings } from './settings-model';

const JO = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6], timezone: 'Asia/Amman' };
const t = (day: number, h: number) => zonedTimeToInstant(JO.timezone, 2026, 11, day, h, 0);
const NOW = t(2, 15);
const agent = (id: string): CenterAgent => ({ id, name: id, workFrom: 9 * 60, workTo: 17 * 60, takesWinback: true, noAnswerHour: 14 * 60, winbackHour: null });
const plan = { minGapMinutes: 30, attempts: [{ day: 1, when: { kind: 'HANDLER_HOUR' as const }, who: 'SAME' as const }] };
let company = 0;

function save(settings: Partial<CenterSettings>) {
  const doc = JSON.stringify({ confirmationCenter: { v: 1, stores: { s1: versionedAfterSave(null, { rule: { ...CENTER_SETTINGS_TODAY, ...settings }, effectiveAt: t(1, 0), byUserId: null }, t(1, 0).getTime(), CENTER_SETTINGS_TODAY) } } });
  findCompany.mockResolvedValue({ settings: doc });
}
const ask = (userId = 'a') => centerPickFor({ companyId: `co${++company}`, storeId: 's1', userId, country: JO, now: NOW });

beforeEach(() => {
  findCompany.mockReset();
  findMarks.mockReset();
  flowOn.mockReset();
  readDeskAgents.mockResolvedValue([agent('a'), agent('b')]);
  findMarks.mockResolvedValue([
    { userId: 'a', kind: 'CHECK_IN', at: t(2, 9) },
    { userId: 'b', kind: 'CHECK_IN', at: t(2, 9) },
  ]);
});

const fakeTx = (findFirst: ReturnType<typeof vi.fn>, findMany: ReturnType<typeof vi.fn>) => ({ order: { findFirst, findMany } }) as never;
const askOf = { scope: { companyId: 'c', storeId: 's1' }, now: NOW } as never;

describe('the saved no-answer plan at the pull', () => {
  it('FLOW OFF = unchanged: a store with only a plan saved is dealt today’s pull (null), and the flow is the only gate', async () => {
    save({ noAnswerPlan: plan });
    flowOn.mockResolvedValue(false);
    expect(await ask()).toBeNull();
    expect(flowOn).toHaveBeenCalledTimes(1);
  });

  it('flow OFF with a pull order too: today’s pull (null), the desk is never read', async () => {
    save({ noAnswerPlan: plan, pullOrder: ['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK'] });
    flowOn.mockResolvedValue(false);
    expect(await ask()).toBeNull();
    expect(readDeskAgents).not.toHaveBeenCalled();
  });

  it('a store with nothing saved never even asks the flow', async () => {
    save({});
    expect(await ask()).toBeNull();
    expect(flowOn).not.toHaveBeenCalled();
  });

  it('flow ON: the no-answer bucket deals the order the plan hands to this puller, and not another’s', async () => {
    save({ noAnswerPlan: plan, pullOrder: ['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK'] });
    flowOn.mockResolvedValue(true);
    const rows = [{ id: 'o1', contactAttempts: [{ createdAt: t(2, 10), result: 'NO_ANSWER', employeeId: 'a' }] }];
    const mine = (await ask('a'))!;
    expect(await mine(fakeTx(vi.fn(), vi.fn().mockResolvedValue(rows)), askOf)).toMatchObject({ id: 'o1', step: 'RETRY_DUE' });
    const hers = (await ask('b'))!;
    expect(await hers(fakeTx(vi.fn(), vi.fn().mockResolvedValue(rows)), askOf)).toBeNull();
  });
});
