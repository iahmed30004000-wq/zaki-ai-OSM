import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AUDIT PROOF (A-114 · `confirmation-09`), copied into src/ with F-33 — two clocks for «اليوم» on the same screen («شغلي»).
 *
 *   · «أكّدتها اليوم» and «أُغلقت اليوم» — `GET /api/confirmation/mine`: the day of the SERVER PROCESS (`local-day.ts`, UTC in the image).
 *   · «أرقامي اليوم» — `GET /api/confirmation/shughli` (`my-day.ts › storeDayOf`): the day of the STORE's country.
 *
 * The audit's file asked `local-day.ts` directly; that helper is the server's clock on purpose and stays so (other readers keep it).
 * The fix is in the DOOR, behind «يوم التقارير بتوقيت المتجر» (`store-day-switch.ts`, D-27 unanswered): so this file asks the real
 * route and reads the window it hands the database for «أكّدتها». Mocks added for that: the database (the desk's reads answer empty;
 * `company.findUnique` answers the company's settings with the switch on or off), the context (a store in Asia/Amman), the keys, and
 * the four side switches the desk reads (all off) — the same set as `the-desk-without-order-rules-equals-main.test.ts`.
 *
 * ON: the two start the day together. OFF: the desk's day is exactly main's (the server's midnight).
 */

const { db, world, COUNTRY } = vi.hoisted(() => {
  const world = { storeDay: false, confirmedWindows: [] as Array<{ gte: Date; lte: Date }>, closedFloors: [] as Date[] };
  type Where = { confirmedAt?: { gte: Date; lte: Date }; statusLogs?: { some?: { createdAt?: { gte?: Date } } } };
  const note = (where: Where | undefined) => {
    if (where?.confirmedAt) world.confirmedWindows.push(where.confirmedAt);
    const floor = where?.statusLogs?.some?.createdAt?.gte;
    if (floor) world.closedFloors.push(floor);
  };
  const db = {
    order: {
      findMany: vi.fn(async ({ where }: { where: Where }) => {
        note(where);
        return [];
      }),
      count: vi.fn(async ({ where }: { where: Where }) => {
        note(where);
        return 0;
      }),
    },
    orderItem: { findMany: async () => [] },
    orderContactAttempt: { groupBy: vi.fn(async () => []), findMany: vi.fn(async () => []) },
    company: {
      findUnique: vi.fn(async () => ({
        settings: JSON.stringify(world.storeDay ? { storeDayReports: { enabled: true, enabledAt: '2026-12-01T00:00:00.000Z' } } : {}),
      })),
    },
    callHelperDevice: { findFirst: vi.fn(async () => null) },
    confirmationRule: { findMany: vi.fn(async () => []) },
  };
  const COUNTRY = { id: 'co1', code: 'JO', timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] };
  return { db, world, COUNTRY };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'u1', name: 'Sara', role: 'CONFIRMATION_AGENT', companyId: 'c1', status: 'ACTIVE', permissions: [] }, companyId: 'c1', storeId: 's1', countryId: 'co1', country: COUNTRY }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, can: (_u: unknown, k: string) => k === 'confirmation.work' || k === 'orders.decide_without_call' }));
vi.mock('@/lib/desk-watch', () => ({ DESK_NOT_FOUND: 'x', DESK_WATCH_REFUSAL: 'x', mayWatchDesks: () => true, watchedAgent: async () => ({ id: 'u2', name: 'Lina' }) }));
vi.mock('@/lib/insights-key', () => ({ mayReadInsights: () => false }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: async () => undefined }));
vi.mock('@/lib/response-clock', () => ({ firstActionTimes: async () => new Map() }));
vi.mock('@/lib/no-answer-rounds-switch', () => ({ roundsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/no-answer-returns-switch', () => ({ returnsSwitch: async () => ({ enabled: false, enabledAt: null }) }));
vi.mock('@/lib/call-proof-switch', () => ({ callProofOn: async () => false, callProofSwitch: async () => ({ enabled: false, enabledAt: null }) }));

import { GET } from './route';
import { storeDayOf } from '@/lib/shughli/my-day';
import { endOfLocalDay, localDayKey, startOfLocalDay } from '@/lib/local-day';
import { forgetStoreDayReports } from '@/lib/store-day-switch';

async function deskWindow(now: Date, day?: string): Promise<{ from: Date; to: Date; closedFloor: Date }> {
  vi.setSystemTime(now);
  world.confirmedWindows.length = 0;
  world.closedFloors.length = 0;
  const res = await GET(new Request(`http://localhost/api/confirmation/mine${day ? `?day=${day}` : ''}`));
  expect(res.status).toBe(200);
  expect(world.confirmedWindows.length, 'the desk asked the database for «أكّدتها»').toBeGreaterThan(0);
  return { from: world.confirmedWindows[0].gte, to: world.confirmedWindows[0].lte, closedFloor: world.closedFloors[0] };
}

// The OFF assertions are the server's midnight in the image, which is UTC: pinned here, so a machine in another zone reads the same.
let tzBefore: string | undefined;
beforeAll(() => {
  tzBefore = process.env.TZ;
  process.env.TZ = 'UTC';
});
afterAll(() => {
  if (tzBefore === undefined) delete process.env.TZ;
  else process.env.TZ = tzBefore;
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  forgetStoreDayReports();
});
afterEach(() => vi.useRealTimers());

describe('«أكّدتها اليوم» and «أرقامي اليوم» are the same day — «يوم التقارير بتوقيت المتجر» on', () => {
  beforeEach(() => {
    world.storeDay = true;
  });

  it('precondition: the server process is not in the store’s timezone', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).not.toBe('Asia/Amman');
  });

  it('at 01:30 in Amman (a late shift after midnight) both read the same calendar day', async () => {
    const now = new Date('2026-12-10T22:30:00.000Z'); // 2026-12-11 01:30 in Amman
    const store = storeDayOf(now, 'Asia/Amman');
    const desk = await deskWindow(now);
    expect(desk.from.toISOString()).toBe(store.from.toISOString());
    expect(desk.to.getTime()).toBe(store.to.getTime() - 1);
    // today's closed no-answers start there too
    expect(desk.closedFloor.toISOString()).toBe(store.from.toISOString());
  });

  it('an order confirmed at 02:00 in Amman belongs to the day it was confirmed on, on both', async () => {
    const confirmedAt = new Date('2026-12-10T23:00:00.000Z'); // 2026-12-11 02:00 in Amman
    const store = storeDayOf(confirmedAt, 'Asia/Amman');
    const desk = await deskWindow(new Date('2026-12-11T09:00:00.000Z'), '2026-12-11');
    const inDeskDay = confirmedAt.getTime() >= desk.from.getTime() && confirmedAt.getTime() <= desk.to.getTime();
    const inStoreDay = confirmedAt.getTime() >= store.from.getTime() && confirmedAt.getTime() < store.to.getTime();
    expect(inStoreDay).toBe(true);
    expect(inDeskDay).toBe(true);
  });

  it('the first and the last day of a month are the store’s too', async () => {
    const first = await deskWindow(new Date('2026-11-30T21:30:00.000Z')); // 2026-12-01 00:30 in Amman
    expect(first.from.toISOString()).toBe('2026-11-30T21:00:00.000Z');
    const last = await deskWindow(new Date('2026-12-10T09:00:00.000Z'), '2026-11-30');
    expect(last.from.toISOString()).toBe('2026-11-29T21:00:00.000Z');
    expect(last.to.toISOString()).toBe('2026-11-30T20:59:59.999Z');
  });

  it('a mistyped day falls back to the store’s today, as before it fell back to today', async () => {
    const now = new Date('2026-12-10T22:30:00.000Z');
    const desk = await deskWindow(now, '2026-13-40');
    expect(desk.from.toISOString()).toBe(storeDayOf(now, 'Asia/Amman').from.toISOString());
  });
});

describe('«يوم التقارير بتوقيت المتجر» off — the desk’s day is main’s, exactly', () => {
  beforeEach(() => {
    world.storeDay = false;
  });

  it('at 01:30 in Amman «أكّدتها اليوم» is still the server’s day, as on main', async () => {
    const now = new Date('2026-12-10T22:30:00.000Z');
    const desk = await deskWindow(now);
    expect(desk.from.getTime()).toBe(startOfLocalDay(localDayKey(now))!.getTime());
    expect(desk.to.getTime()).toBe(endOfLocalDay(localDayKey(now))!.getTime());
    expect(desk.closedFloor.getTime()).toBe(startOfLocalDay(localDayKey(now))!.getTime());
    expect(desk.from.toISOString()).toBe('2026-12-10T00:00:00.000Z');
  });

  it('a picked day is the server’s day, as on main', async () => {
    const desk = await deskWindow(new Date('2026-12-11T09:00:00.000Z'), '2026-12-11');
    expect(desk.from.getTime()).toBe(startOfLocalDay('2026-12-11')!.getTime());
    expect(desk.to.getTime()).toBe(endOfLocalDay('2026-12-11')!.getTime());
  });
});
