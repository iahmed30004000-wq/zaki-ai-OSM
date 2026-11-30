import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * THE AGENTS STRIP'S DOOR, THROUGH THE REAL PERMISSION ENGINE. Every person is built the way a session is; only the database and the desk reads are stubbed.
 * The agent's keys are the LIVE ones (she carries `confirmation.supervise`, so that key alone must not open the door).
 */
const { state, db } = vi.hoisted(() => {
  const state = {
    user: null as unknown as SessionUser,
    desk: [] as { id: string; name: string; workFrom: number; workTo: number; takesWinback: boolean; noAnswerHour: null; winbackHour: null }[],
    marks: [] as { userId: string; kind: string; at: Date }[],
    devices: [] as { userId: string }[],
    numbersAsked: 0,
    modeOn: false,
  };
  const db = {
    attendanceMark: { findMany: vi.fn(async () => state.marks) },
    callHelperDevice: { findMany: vi.fn(async () => state.devices) },
  };
  return { state, db };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({
    user: state.user,
    companyId: 'c1',
    storeId: 's1',
    countryId: 'co1',
    country: { id: 'co1', code: 'JO', name: 'x', currencyCode: 'JOD', minorUnit: 3, timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [] },
  }),
}));
vi.mock('@/lib/auth', () => ({ requireAuth: async () => state.user }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: async () => state.desk }));
vi.mock('@/lib/confirmation-center/store-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-center/store-settings')>()),
  readStoreCenter: async () => ({ doc: null }),
}));
vi.mock('@/lib/confirmation-queue', () => ({
  CLAIM_CAPS: { total: 500 },
  capLoad: (c: { total: number; heldForHer?: number }) => c.total + (c.heldForHer ?? 0),
  ownedCounts: async () => ((state.numbersAsked += 1), { total: 2, heldForHer: 1, withoutAttempt: 0, untouched: null }),
  returnsModeOn: async () => state.modeOn,
  returnsLimits: async () => ({ handLimit: 5, idleBusinessMinutes: 30 }),
}));
vi.mock('@/lib/eod-report', async (orig) => ({
  ...(await orig<typeof import('@/lib/eod-report')>()),
  systemNumbers: async () => [{ userId: 'a1', name: 'x', claims: 4, confirmed: 1 }],
}));

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { GET } from './route';

const LIVE_AGENT = ['confirmation.pull', 'confirmation.work', 'confirmation.supervise', 'confirmation.winback', 'orders.view'];
const SUPERVISOR_WITH_TEAM = ['confirmation.supervise', 'team.monitor', 'orders.view'];
const SUPERVISOR_NO_TEAM = ['confirmation.supervise', 'confirmation.reassign', 'orders.view'];

async function person(id: string, role: string, keys: string[]): Promise<SessionUser> {
  const base = { id, email: `${id}@x`, name: id, role, roleId: `r-${id}`, status: 'ACTIVE', companyId: 'c1', permissions: [] } as unknown as SessionUser;
  const grants = await computeEffectiveGrants(base as never, {
    roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
    overrideRows: async () => [],
  });
  return attachGrants(base, grants);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.numbersAsked = 0;
  state.modeOn = false;
  state.desk = [{ id: 'a1', name: 'موظفة١', workFrom: 0, workTo: 1440, takesWinback: true, noAnswerHour: null, winbackHour: null }];
  state.marks = [{ userId: 'a1', kind: 'CHECK_IN', at: new Date(Date.now() - 60_000) }];
  state.devices = [{ userId: 'a1' }];
});

describe('GET /api/confirmation/distribution/agents', () => {
  it('403 without `confirmation.supervise`', async () => {
    state.user = await person('x', 'MODERATOR', ['team.monitor', 'orders.view']);
    expect((await GET()).status).toBe(403);
  });

  it('403 for the live confirmation agent: she holds `supervise` but no team key — nothing is read', async () => {
    state.user = await person('agent', 'CONFIRMATION_AGENT', LIVE_AGENT);
    const res = await GET();
    expect(res.status).toBe(403);
    expect(db.attendanceMark.findMany).not.toHaveBeenCalled();
    expect(state.numbersAsked).toBe(0);
  });

  it('with `team.monitor`: cards with the numbers, real attendance and the real pairing', async () => {
    state.user = await person('boss', 'MANAGER', SUPERVISOR_WITH_TEAM);
    state.modeOn = true;
    const body = await (await GET()).json();
    expect(body.numbersShown).toBe(true);
    expect(body.agents[0]).toMatchObject({ id: 'a1', onDuty: true, phonePaired: true });
    expect(body.agents[0].numbers).toEqual({ inHand: 3, handLimit: 5, pulled: 4, confirmed: 1, ratePercent: 25 });
  });

  it('without `team.monitor` a supervisor gets the cards and NO numbers (negative)', async () => {
    state.user = await person('sup', 'CONFIRMATION_SUPERVISOR', SUPERVISOR_NO_TEAM);
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.numbersShown).toBe(false);
    expect(body.agents[0].numbers).toBeNull();
    expect(state.numbersAsked).toBe(0);
    expect(JSON.stringify(body)).not.toMatch(/inHand|handLimit|confirmed|pulled/);
  });

  it('an agent who checked out is off duty; one with no mark is off duty', async () => {
    state.user = await person('boss', 'MANAGER', SUPERVISOR_WITH_TEAM);
    state.marks = [
      { userId: 'a1', kind: 'CHECK_IN', at: new Date(Date.now() - 120_000) },
      { userId: 'a1', kind: 'CHECK_OUT', at: new Date(Date.now() - 60_000) },
    ];
    expect((await (await GET()).json()).agents[0].status.kind).toBe('OFF_DUTY');
    state.marks = [];
    expect((await (await GET()).json()).agents[0].onDuty).toBe(false);
  });
});
