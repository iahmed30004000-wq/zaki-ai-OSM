import { describe, expect, it, vi, beforeEach } from 'vitest';

const mark = vi.fn(async (input: unknown) => ({ at: new Date(), ...(input as object) }));
vi.mock('./attendance', () => ({ markAttendance: (input: unknown) => mark(input) }));
vi.mock('./authorization', () => ({
  can: (u: { perms: string[] }, k: string) => u.perms.includes(k),
  hasFullAccess: (u: { owner?: boolean }) => u.owner === true,
}));

import { AUTO_CHECK_IN_NOTE, autoCheckInIfDue, autoCheckInOf, insideWindow, setAutoCheckIn } from './attendance-auto';
import type { SessionUser } from '@/types/auth';

const girl = { id: 'u1', perms: ['confirmation.pull'] } as unknown as SessionUser;
const country = { timezone: 'UTC', workHoursStart: '10:00', workHoursEnd: '23:59', weekendDays: [5] };
// 2026-12-11 is a Friday — the girl's rest day by the country's own calendar must NOT stop her from being recorded.
const at = (hhmm: string) => new Date(`2026-12-11T${hhmm}:00Z`);

function client(opts: { recent?: boolean; settings?: string | null; shift?: { shiftStart: string | null; shiftEnd: string | null; restDays: string | null } } = {}) {
  return {
    company: { findUnique: vi.fn(async () => ({ settings: opts.settings ?? null })) },
    user: { findUnique: vi.fn(async () => opts.shift ?? { shiftStart: null, shiftEnd: null, restDays: null }) },
    attendanceMark: { findFirst: vi.fn(async () => (opts.recent ? { id: 'm0' } : null)) },
  } as never;
}
const ask = (over: Record<string, unknown> = {}) => ({ client: client(), user: girl, companyId: 'c1', storeId: 's1', country, marks: [], now: at('11:00'), ...over }) as Parameters<typeof autoCheckInIfDue>[0];

beforeEach(() => mark.mockClear());

describe('«بداية الدوام» by itself — the first page of her day records the SAME CHECK_IN the button records', () => {
  it('writes one CHECK_IN (source AUTO) for a confirmation girl with nothing recorded today — even on the calendar’s rest day', async () => {
    expect(await autoCheckInIfDue(ask())).toBe(true);
    expect(mark).toHaveBeenCalledTimes(1);
    expect(mark).toHaveBeenCalledWith({ companyId: 'c1', userId: 'u1', kind: 'CHECK_IN', source: 'AUTO', note: AUTO_CHECK_IN_NOTE });
  });

  it('writes nothing when she already pressed it (or was recorded) today — once per day', async () => {
    expect(await autoCheckInIfDue(ask({ marks: [{ kind: 'CHECK_IN', at: at('10:05') }] }))).toBe(false);
    expect(mark).not.toHaveBeenCalled();
  });

  it('never re-opens a day she ended', async () => {
    expect(await autoCheckInIfDue(ask({ marks: [{ kind: 'CHECK_IN', at: at('10:05') }, { kind: 'CHECK_OUT', at: at('10:30') }] }))).toBe(false);
    expect(mark).not.toHaveBeenCalled();
  });

  it('a LOGIN fingerprint alone is not a shift start: she is still recorded', async () => {
    expect(await autoCheckInIfDue(ask({ marks: [{ kind: 'LOGIN', at: at('10:59') }] }))).toBe(true);
  });

  it('yesterday’s CHECK_IN does not count for today', async () => {
    expect(await autoCheckInIfDue(ask({ marks: [{ kind: 'CHECK_IN', at: new Date('2026-12-10T10:05:00Z') }] }))).toBe(true);
  });

  it('only the desk: not somebody without confirmation.pull, not the owner, not without a store', async () => {
    expect(await autoCheckInIfDue(ask({ user: { id: 'u2', perms: [] } }))).toBe(false);
    expect(await autoCheckInIfDue(ask({ user: { id: 'u3', perms: ['confirmation.pull'], owner: true } }))).toBe(false);
    expect(await autoCheckInIfDue(ask({ storeId: null }))).toBe(false);
    expect(mark).not.toHaveBeenCalled();
  });

  it('two pages opened together record one: a CHECK_IN a few seconds ago stops the second', async () => {
    expect(await autoCheckInIfDue(ask({ client: client({ recent: true }) }))).toBe(false);
    expect(mark).not.toHaveBeenCalled();
  });

  it('the store’s switch: saved OFF records nothing; nothing saved is ON; an unreadable value is OFF', async () => {
    const off = JSON.stringify({ confirmationAutoCheckIn: { v: 1, stores: { s1: { enabled: false } } } });
    expect(await autoCheckInIfDue(ask({ client: client({ settings: off }) }))).toBe(false);
    expect(await autoCheckInIfDue(ask({ client: client({ settings: '{}' }) }))).toBe(true);
    expect(await autoCheckInIfDue(ask({ client: client({ settings: JSON.stringify({ confirmationAutoCheckIn: { stores: { s1: { enabled: 'yes' } } } }) }) }))).toBe(false);
    expect(await autoCheckInIfDue(ask({ client: client({ settings: '{not json' }) }))).toBe(false);
    expect(mark).toHaveBeenCalledTimes(1);
  });

  it('one store’s switch does not move another’s', () => {
    const doc = JSON.stringify({ confirmationAutoCheckIn: { v: 1, stores: { s1: { enabled: false } } } });
    expect(autoCheckInOf(doc, 's1')).toEqual({ enabled: false, unreadable: false });
    expect(autoCheckInOf(doc, 's2')).toEqual({ enabled: true, unreadable: false });
  });

  it('inside HER window: the country’s hours, or her own shift when she has one', async () => {
    expect(await autoCheckInIfDue(ask({ now: at('09:30') }))).toBe(false);
    const shifted = client({ shift: { shiftStart: '13:00', shiftEnd: '22:00', restDays: null } });
    expect(await autoCheckInIfDue(ask({ client: shifted, now: at('11:00') }))).toBe(false);
    expect(await autoCheckInIfDue(ask({ client: shifted, now: at('13:00') }))).toBe(true);
  });

  it('never throws: a failing write is “nothing recorded” and the page still draws', async () => {
    mark.mockRejectedValueOnce(new Error('db down'));
    await expect(autoCheckInIfDue(ask())).resolves.toBe(false);
  });

  it('a window that cannot be read has no limit', () => {
    expect(insideWindow(3 * 60, 'x', '23:59')).toBe(true);
    expect(insideWindow(3 * 60, '10:00', '23:59')).toBe(false);
    expect(insideWindow(10 * 60, '10:00', '23:59')).toBe(true);
  });
});

describe('the switch is written under the company row lock and keeps every other key', () => {
  it('turning it off keeps the other keys and other stores; saying what is stored writes nothing', async () => {
    const stored = JSON.stringify({ other: { keep: 1 }, confirmationAutoCheckIn: { v: 1, stores: { s2: { enabled: false } } } });
    const update = vi.fn(async () => ({}));
    const tx = { $queryRaw: vi.fn(async () => [{ settings: stored }]), company: { update } };
    const c = { $transaction: async (fn: (t: unknown) => unknown) => fn(tx) } as never;
    expect(await setAutoCheckIn(c, 'c1', 's1', true)).toEqual({ written: false, before: true });
    expect(update).not.toHaveBeenCalled();
    expect(await setAutoCheckIn(c, 'c1', 's1', false)).toEqual({ written: true, before: true });
    const saved = JSON.parse((update.mock.calls[0] as unknown as [{ data: { settings: string } }])[0].data.settings);
    expect(saved.other).toEqual({ keep: 1 });
    expect(saved.confirmationAutoCheckIn.stores).toEqual({ s2: { enabled: false }, s1: { enabled: false } });
  });
});
