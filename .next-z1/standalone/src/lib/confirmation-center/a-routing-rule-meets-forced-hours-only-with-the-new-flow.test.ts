import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE OLD SPECIAL-RULES DOORS ARE AS BEFORE WITH THE NEW FLOW OFF (30/11): `forcedHourConflictsOf` judges a routing rule against the
 * saved forced hours only when `agentFlowOn` — a store with the flow off, or whose flow cannot be read, saves exactly what it always saved.
 */
const { flow, saved } = vi.hoisted(() => ({ flow: { on: false, throws: false }, saved: { forced: true } }));

vi.mock('../db', () => ({ db: {} }));
vi.mock('./agent-flow', () => ({
  agentFlowOn: async () => {
    if (flow.throws) return false; // the real one fails closed
    return flow.on;
  },
}));
vi.mock('../store-roles', () => ({ withRoleBook: async (_db: unknown, _c: string, rules: unknown[]) => rules }));
vi.mock('./desk-context', () => ({
  readDeskAgents: async () => [
    { id: 'a', name: 'ألف', workFrom: 540, workTo: 1380, takesWinback: true, noAnswerHour: null, winbackHour: null },
    { id: 'b', name: 'باء', workFrom: 540, workTo: 1380, takesWinback: true, noAnswerHour: null, winbackHour: null },
  ],
}));
vi.mock('./store-settings', async () => {
  const model = await import('./settings-model');
  const rule = () => ({ ...structuredClone(model.CENTER_SETTINGS_TODAY), forced: { noAnswer: saved.forced ? { start: '18:00', slotMinutes: 60, agentsAtOnce: 1, newInterrupts: false } : null, winback: null } });
  return { readStoreCenter: async () => ({ doc: null, unreadable: false }), centerAt: () => ({ rule: rule(), pending: null }) };
});
vi.mock('./rules-view', () => ({
  routingNames: async () => ({ store: () => null, product: () => null }),
  routingWindowsOf: () => [{ ruleName: 'منتج الكريم', scopeWordsAr: 'لمنتج كريم', from: 18 * 60, to: 19 * 60, people: ['a'], excluded: [] }],
}));

import { forcedHourConflictsOf } from './routing-check';

const ask = () => ({
  companyId: 'c1', storeId: 's1', country: { timezone: 'Asia/Amman' } as never, nowMs: Date.now(), seesNames: true,
  rule: { kind: 'ROUTING', phase: null, productId: null } as never,
});

beforeEach(() => {
  flow.on = false;
  flow.throws = false;
  saved.forced = true;
});

describe('forcedHourConflictsOf', () => {
  it('NEGATIVE: flow OFF + saved forced hours + a rule that would conflict → nothing judged (saved as today)', async () => {
    expect(await forcedHourConflictsOf(ask())).toEqual([]);
  });

  it('flow ON → the same rule is refused with ROUTING_LEAVES_NEW_UNCOVERED', async () => {
    flow.on = true;
    expect((await forcedHourConflictsOf(ask())).map((c) => c.code)).toEqual(['ROUTING_LEAVES_NEW_UNCOVERED']);
  });

  it('a flow that cannot be read counts as OFF (fails closed) → as today', async () => {
    flow.throws = true;
    expect(await forcedHourConflictsOf(ask())).toEqual([]);
  });

  it('flow ON but no forced hours saved → nothing refused', async () => {
    flow.on = true;
    saved.forced = false;
    expect(await forcedHourConflictsOf(ask())).toEqual([]);
  });
});
