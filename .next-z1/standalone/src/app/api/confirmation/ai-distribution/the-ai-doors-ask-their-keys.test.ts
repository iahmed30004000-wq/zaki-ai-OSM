import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * THE DOORS OF THE AI MODE, EACH DRIVEN WITH PEOPLE BUILT BY THE REAL PERMISSION ENGINE: an agent is refused every one of them (403), seeing is «التوزيع»'s key,
 * asking adds «تحويل» and «المساعدين الأذكياء», applying adds «تحويل» — and a store whose mode is not «ذكي» answers the ask with 409.
 */

const { current, ask, apply, view } = vi.hoisted(() => ({
  current: { user: null as unknown as SessionUser },
  ask: vi.fn(),
  apply: vi.fn(),
  view: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/ai-rate', () => ({ tooManyAiCalls: () => null }));
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({ user: current.user, companyId: 'c1', storeId: 's1', countryId: 'co1', country: { timezone: 'Asia/Amman' } }),
}));
vi.mock('@/lib/authorization', async (orig) => {
  const real = await orig<typeof import('@/lib/authorization')>();
  return {
    ...real,
    requirePermission: async (k: string) => {
      if (!real.can(current.user, k)) throw new Error(`Forbidden: missing required permission ${k}`);
      return current.user;
    },
  };
});
vi.mock('@/lib/confirmation-center/ai-suggest', () => ({ askAiForSuggestions: (...a: unknown[]) => ask(...a) }));
vi.mock('@/lib/confirmation-center/ai-apply', async (orig) => ({ ...(await orig<typeof import('@/lib/confirmation-center/ai-apply')>()), applyAiDecisions: (...a: unknown[]) => apply(...a) }));
vi.mock('@/lib/confirmation-center/ai-view', () => ({ readAiView: (...a: unknown[]) => view(...a) }));

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { GET, POST } from './route';
import { POST as APPLY } from './apply/route';

async function holding(...keys: string[]): Promise<SessionUser> {
  const base = { id: 'e1', email: 'e@x', name: 'باء', role: 'CUSTOM', roleId: 'r1', status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  const grants = await computeEffectiveGrants(base as never, {
    roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
    overrideRows: async () => [],
  });
  return attachGrants(base, grants);
}

/** The confirmation agent's keys that come anywhere near these doors. */
const AGENT = ['confirmation.pull', 'confirmation.work', 'confirmation.issues', 'orders.view', 'orders.confirm', 'ai.assist', 'ai.use'];
const LEAD = ['confirmation.supervise', 'confirmation.reassign', 'ai.assist', 'orders.view'];
const ID = '11111111-1111-4111-8111-111111111111';
const send = (body: unknown) => new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) });

const DOORS = {
  see: () => GET(),
  askAi: () => POST(),
  applyOne: () => APPLY(send({ ids: [ID] })),
};

beforeEach(() => {
  vi.clearAllMocks();
  view.mockResolvedValue({ aiOn: true, suggestions: [], log: [] });
  ask.mockResolvedValue({ status: 'ANSWERED', batchId: 'b', suggested: 1, discarded: 0 });
  apply.mockResolvedValue([{ id: ID, ok: true, code: null, errorAr: null }]);
});

describe('an agent', () => {
  it.each(Object.entries(DOORS))('gets 403 on «%s», and nothing is read, asked or moved', async (_name, call) => {
    current.user = await holding(...AGENT);
    expect((await call()).status).toBe(403);
    expect(view).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('the keys of each door', () => {
  it('the supervisor with all of them passes the three', async () => {
    current.user = await holding(...LEAD);
    for (const call of Object.values(DOORS)) expect((await call()).status).toBe(200);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][1]).toEqual([ID]);
  });

  it('seeing is not moving: with «التوزيع» alone she sees, and asks and applies nothing', async () => {
    current.user = await holding('confirmation.supervise', 'ai.assist');
    const seen = await GET();
    expect(await seen.json()).toMatchObject({ canApply: false, canAsk: false });
    expect((await POST()).status).toBe(403);
    expect((await DOORS.applyOne()).status).toBe(403);
    expect(ask).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });

  it('«تحويل» without «التوزيع» opens none of them: it would show every agent’s orders', async () => {
    current.user = await holding('confirmation.reassign', 'ai.assist');
    for (const call of Object.values(DOORS)) expect((await call()).status).toBe(403);
  });

  it('without «المساعدين الأذكياء» she cannot wake the model, and may still apply what is on the screen', async () => {
    current.user = await holding('confirmation.supervise', 'confirmation.reassign', 'orders.view');
    expect((await POST()).status).toBe(403);
    expect(ask).not.toHaveBeenCalled();
    expect((await DOORS.applyOne()).status).toBe(200);
  });
});

describe('what the doors refuse', () => {
  it('409 when the store is not in AI mode', async () => {
    current.user = await holding(...LEAD);
    ask.mockResolvedValue({ status: 'OFF' });
    const res = await POST();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'AI_MODE_OFF' });
  });

  it('a failure of the model is a 200 that says the rules keep distributing', async () => {
    current.user = await holding(...LEAD);
    ask.mockResolvedValue({ status: 'FALLBACK', code: 'TIMEOUT' });
    expect((await (await POST()).json()).messageAr).toContain('بالقواعد');
  });

  it.each([[{}], [{ ids: [] }], [{ ids: 'all' }], [{ ids: [7] }], [{ ids: ['*'] }], [{ ids: Array.from({ length: 41 }, () => ID) }]])('400 and nothing applied for %j', async (body) => {
    current.user = await holding(...LEAD);
    expect((await APPLY(send(body))).status).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });
});
