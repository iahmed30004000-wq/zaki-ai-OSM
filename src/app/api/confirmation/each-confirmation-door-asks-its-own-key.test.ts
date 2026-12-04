import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EACH CONFIRMATION DOOR ASKS ITS OWN KEY (perm-plan PR-7).
 *
 *   winback POST          confirmation.supervise → confirmation.winback      (the list keeps supervise; it says `canOffer`)
 *   postponed POST        a COLLEAGUE'S order: supervise → confirmation.reassign   (her own needs nothing more; `mayHandBack`)
 *   issues POST           confirmation.issues → confirmation.raise_issue     (the list keeps issues)
 *   issues/[id] PATCH     "correct": confirmation.issues → confirmation.issues_correct   (the void keeps orders.cancel)
 *   rules-editor (RE3p1)  the two read doors (library, options): rules_view and nothing more — no users.view, no rules_edit
 *   rules-engine (RE3f)   the read-side doors (day-table, check, performance (RE5b), world (RE4f)): rules_view and nothing more — no users.view (names only), no rules_edit
 *   rules-engine (RE5a1)  the day table's draft POST and the dry run: the same key, writing nothing
 *   rules-engine (RE5c)   experiments: reads rules_view · start/cancel rules_view + rules_edit
 *   rules-engine (RE2a1)  reads: rules_view · every write: rules_view + rules_edit · its switch: rules_view + mode_switch (the girls' flow switch's key; none new)
 *
 * Through the REAL engine. The same questions at each door: the new key → past the gate; the OLD key alone → 403 and nothing
 * touched; the new key alone → past the gate (it asks only itself — the catalog says what it sits behind, not the door);
 * a «منع» on the new key beats a role that carries it.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db, requireContext, current } = vi.hoisted(() => ({
  db: {
    order: { findFirst: vi.fn(), updateMany: vi.fn() },
    orderIssue: { findFirst: vi.fn(), findMany: vi.fn(async () => []), update: vi.fn(), create: vi.fn() },
    orderStatusLog: { findFirst: vi.fn(async () => null) },
    // the win-back list reads the store's own win-back rules (confirmation centre, stage 6): none saved here
    company: { findUnique: vi.fn(async () => null) },
    $transaction: vi.fn(),
  },
  requireContext: vi.fn(),
  current: { user: null as unknown as SessionUser },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/notification', () => ({ createNotification: vi.fn() }));
vi.mock('@/lib/order-ref', () => ({ orderRefFields: vi.fn() }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/rbac', () => ({ assertOrderAccess: vi.fn(async () => ({ allowed: false })) }));
vi.mock('@/lib/confirmation-center/rules-engine/door-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-center/rules-engine/door-context')>()),
  readDoorContext: async () => ({ desk: { timezone: 'UTC', agents: [] }, base: { buckets: ['NEW'], filters: {}, caps: {}, stack: {} } }),
}));
vi.mock('@/lib/winback-rule', async (orig) => ({
  ...(await orig<typeof import('@/lib/winback-rule')>()),
  winbackRule: vi.fn(async () => (await import('@/lib/winback')).DEFAULT_WINBACK_RULE),
}));
vi.mock('@/lib/winback-list', async (orig) => ({
  ...(await orig<typeof import('@/lib/winback-list')>()),
  readWinbackPage: vi.fn(async () => ({ rows: [], total: 0, page: 1, limit: 25, totalPages: 1 })),
  winbackFacts: vi.fn(async () => ({})),
}));
vi.mock('@/lib/postponed-list', async (orig) => ({
  ...(await orig<typeof import('@/lib/postponed-list')>()),
  readPostponedPage: vi.fn(async () => ({
    rows: [
      { id: 'mine', claimedById: 'u1', postponedUntil: new Date('2026-11-01'), nextFollowUpAt: null, customer: null },
      { id: 'hers', claimedById: 'someone-else', postponedUntil: new Date('2026-11-01'), nextFollowUpAt: null, customer: null },
    ],
    total: 2, page: 1, limit: 25, totalPages: 1,
  })),
  postponedFacts: vi.fn(async () => ({})),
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

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { GET as winbackGET, POST as winbackPOST } from './winback/route';
import { GET as postponedGET, POST as postponedPOST } from './postponed/route';
import { GET as issuesGET, POST as issuesPOST } from './issues/route';
import { PATCH as issuePATCH } from './issues/[id]/route';
import { GET as engineGET, POST as enginePOST, PUT as enginePUT } from '../settings/confirmation-center/rules-engine/route';
import { GET as engineSwitchGET, PUT as engineSwitchPUT } from '../settings/confirmation-center/rules-engine/switch/route';
import { GET as engineDayTableGET, POST as engineDayTableDraftPOST } from '../settings/confirmation-center/rules-engine/day-table/route';
import { POST as engineDryRunPOST } from '../settings/confirmation-center/rules-engine/dry-run/route';
import { GET as enginePerformanceGET } from '../settings/confirmation-center/rules-engine/performance/route';
import { GET as engineWorldGET } from '../settings/confirmation-center/rules-engine/world/route';
import { GET as engineHeatmapGET } from '../settings/confirmation-center/rules-engine/analysis/heatmap/route';
import { GET as engineCompareGET } from '../settings/confirmation-center/rules-engine/analysis/compare/route';
import { GET as experimentsGET, POST as experimentsPOST } from '../settings/confirmation-center/rules-engine/experiments/route';
import { GET as engineCheckGET } from '../settings/confirmation-center/rules-engine/check/route';
import { GET as editorLibraryGET } from './rules-editor/library/route';
import { GET as editorOptionsGET } from './rules-editor/options/route';

async function person(roleKeys: string[], deny: string[] = []): Promise<SessionUser> {
  const base = { id: 'u1', email: 'u@x', name: 'سارة', role: 'CUSTOM', roleId: 'r1', status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  return attachGrants(
    base,
    await computeEffectiveGrants(base as never, {
      roleRows: async () => roleKeys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
      overrideRows: async () => deny.map((k) => ({ permission: k, effect: 'DENY', scope: null, scopeIds: null })),
    })
  );
}

async function as(roleKeys: string[], deny: string[] = []) {
  current.user = await person(roleKeys, deny);
  requireContext.mockResolvedValue({ user: current.user, companyId: 'c1', storeId: 's1', country: { minorUnit: 2 } });
}

const body = (b: unknown, method = 'POST') => new Request('http://x/api', { method, body: JSON.stringify(b), headers: { 'Content-Type': 'application/json' } });
const ID = '11111111-2222-4333-8444-555555555555';
const params = { params: Promise.resolve({ id: ID }) };
const forbidden = (res: Response) => res.status === 403;

beforeEach(() => {
  vi.clearAllMocks();
  db.order.findFirst.mockResolvedValue(null);
  db.orderIssue.findFirst.mockResolvedValue(null);
});

describe('the win-back offer', () => {
  // an empty body is refused with a 400 AFTER the gate — so 400 means "past the gate", 403 means "stopped at it"
  const offer = () => winbackPOST(body({}));

  it('lets in who holds the offer’s box (and the list it sits behind)', async () => {
    await as(['confirmation.supervise', 'confirmation.winback']);
    expect((await offer()).status).toBe(400);
  });

  it('NEGATIVE: refuses who only SEES the list — the old key no longer opens the offer, and nothing is read', async () => {
    await as(['confirmation.supervise']);
    expect(forbidden(await offer())).toBe(true);
    expect(db.order.findFirst).not.toHaveBeenCalled();
  });

  it('the door asks ONLY its own key: the box without the list is past the gate (the catalog says it requires the list, the roles door refuses to SAVE it)', async () => {
    await as(['confirmation.winback']);
    expect((await offer()).status).toBe(400);
    const { catalogItem } = await import('@/lib/permission-catalog');
    expect(catalogItem('confirmation.winback')!.requires).toBe('confirmation.supervise');
  });

  it('NEGATIVE: a «منع» on the box beats a role that carries it', async () => {
    await as(['confirmation.supervise', 'confirmation.winback'], ['confirmation.winback']);
    expect(forbidden(await offer())).toBe(true);
  });

  it('the LIST keeps its own key, and says whether the reader may press the offer', async () => {
    await as(['confirmation.supervise']);
    const seeOnly = await winbackGET(new Request('http://x/api/confirmation/winback'));
    expect(seeOnly.status).toBe(200);
    expect((await seeOnly.json()).canOffer).toBe(false);
    await as(['confirmation.supervise', 'confirmation.winback']);
    expect((await (await winbackGET(new Request('http://x/api/confirmation/winback'))).json()).canOffer).toBe(true);
    // NEGATIVE: the box without the list reads nothing
    await as(['confirmation.winback']);
    expect(forbidden(await winbackGET(new Request('http://x/api/confirmation/winback')))).toBe(true);
  });
});

describe('handing a postponed order back to the pool', () => {
  const order = (over: Record<string, unknown> = {}) => ({
    id: ID, orderNumber: 'JO-1', confirmationStatus: 'NEW', claimedById: 'u1', postponedUntil: null, nextFollowUpAt: null, version: 1, ...over,
  });
  // NEW is "not postponed": a 409 AFTER the ownership check — so 409 means "past it", 403 means "stopped at it"
  const hand = () => postponedPOST(body({ orderId: ID }));

  it('lets a person hand back HER OWN order with only the desk key', async () => {
    await as(['confirmation.work']);
    db.order.findFirst.mockResolvedValue(order({ claimedById: 'u1' }));
    expect((await hand()).status).toBe(409);
  });

  it('lets who holds the reassign box hand back a COLLEAGUE’S', async () => {
    await as(['confirmation.work', 'confirmation.reassign']);
    db.order.findFirst.mockResolvedValue(order({ claimedById: 'someone-else' }));
    expect((await hand()).status).toBe(409);
  });

  it('NEGATIVE: refuses a COLLEAGUE’S order to who only supervises the list — the old key no longer reaches it', async () => {
    await as(['confirmation.work', 'confirmation.supervise']);
    db.order.findFirst.mockResolvedValue(order({ claimedById: 'someone-else' }));
    const res = await hand();
    expect(forbidden(res)).toBe(true);
    expect((await res.json()).error).toContain('ليس بين يديك');
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a «منع» on the reassign box beats a role that carries it — and her own order is still hers', async () => {
    await as(['confirmation.work', 'confirmation.reassign'], ['confirmation.reassign']);
    db.order.findFirst.mockResolvedValue(order({ claimedById: 'someone-else' }));
    expect(forbidden(await hand())).toBe(true);
    db.order.findFirst.mockResolvedValue(order({ claimedById: 'u1' }));
    expect((await hand()).status).toBe(409);
  });

  it('the list says, row by row, which it may be handed back from', async () => {
    await as(['confirmation.work', 'confirmation.supervise']);
    let rows = (await (await postponedGET(new Request('http://x/api/confirmation/postponed'))).json()).orders as Array<{ id: string; mayHandBack: boolean }>;
    expect(rows.map((r) => [r.id, r.mayHandBack])).toEqual([['mine', true], ['hers', false]]);
    await as(['confirmation.work', 'confirmation.supervise', 'confirmation.reassign']);
    rows = (await (await postponedGET(new Request('http://x/api/confirmation/postponed'))).json()).orders;
    expect(rows.map((r) => [r.id, r.mayHandBack])).toEqual([['mine', true], ['hers', true]]);
  });
});

describe('raising an entry issue', () => {
  // an empty body is a 400 AFTER the gate
  const raise = () => issuesPOST(body({}));

  it('lets in who holds the raise box — WITHOUT the issues list (the agent was never given it)', async () => {
    await as(['confirmation.raise_issue']);
    expect((await raise()).status).toBe(400);
  });

  it('NEGATIVE: refuses who only SEES the issues list — the old key no longer opens the raising, and nothing is written', async () => {
    await as(['confirmation.issues']);
    expect(forbidden(await raise())).toBe(true);
    expect(db.orderIssue.create).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a «منع» on the raise box beats a role that carries it', async () => {
    await as(['confirmation.issues', 'confirmation.raise_issue'], ['confirmation.raise_issue']);
    expect(forbidden(await raise())).toBe(true);
  });

  it('and the LIST keeps the old key: the raise box alone reads nothing', async () => {
    await as(['confirmation.issues']);
    expect((await issuesGET(new Request('http://x/api/confirmation/issues'))).status).toBe(200);
    await as(['confirmation.raise_issue']);
    expect(forbidden(await issuesGET(new Request('http://x/api/confirmation/issues')))).toBe(true);
  });
});

describe('correcting an entry issue', () => {
  const correct = () => issuePATCH(body({ action: 'correct' }, 'PATCH'), params);
  const voidIt = () => issuePATCH(body({ action: 'void', note: 'خطأ إدخال' }, 'PATCH'), params);

  it('lets in who holds the correction’s box (and the list it sits behind)', async () => {
    await as(['confirmation.issues', 'confirmation.issues_correct']);
    expect((await correct()).status).toBe(404); // past the gate: the issue is not there
  });

  it('NEGATIVE: refuses who only SEES the list — the old key no longer closes an issue, and nothing is read or written', async () => {
    await as(['confirmation.issues']);
    const res = await correct();
    expect(forbidden(res)).toBe(true);
    expect((await res.json()).code).toBe('ISSUE_CORRECT_FORBIDDEN');
    expect(db.orderIssue.findFirst).not.toHaveBeenCalled();
    expect(db.orderIssue.update).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the entry gate is still the list — the correction box alone reaches nothing', async () => {
    await as(['confirmation.issues_correct']);
    expect(forbidden(await correct())).toBe(true);
  });

  it('NEGATIVE: a «منع» on the correction box beats a role that carries it', async () => {
    await as(['confirmation.issues', 'confirmation.issues_correct'], ['confirmation.issues_correct']);
    expect(forbidden(await correct())).toBe(true);
  });

  it('the VOID is untouched: it asks the cancel box, not the correction box', async () => {
    await as(['confirmation.issues', 'orders.cancel']); // no issues_correct
    db.orderIssue.findFirst.mockResolvedValue({ id: ID, status: 'OPEN', orderId: 'o1', note: null, order: { id: 'o1', confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null } });
    db.$transaction.mockImplementation(async () => ({ id: ID }));
    expect((await voidIt()).status).toBe(200);
    // and the correction box without the cancel box does not void
    await as(['confirmation.issues', 'confirmation.issues_correct']);
    db.$transaction.mockClear();
    const res = await voidIt();
    expect(forbidden(res)).toBe(true);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe('the rules engine door (RE2a1)', () => {
  // The calls that reach the body check: 400 means «past the gate», 403 «stopped at it». The reads need a country with a clock.
  const country = { timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5] };
  const asWith = async (keys: string[], deny: string[] = []) => {
    await as(keys, deny);
    requireContext.mockResolvedValue({ user: current.user, companyId: 'c1', storeId: 's1', country });
  };
  const view = 'confirmation.rules_view';
  const calls: [string, () => Promise<Response>, number][] = [
    ['PUT', () => enginePUT(body({}, 'PUT')), 400],
    ['POST', () => enginePOST(body({})), 400],
    ['switch PUT', () => engineSwitchPUT(body({}, 'PUT')), 400],
    ['experiments POST (RE5c)', () => experimentsPOST(body({})), 400],
  ];

  it('the reads ask rules_view and nothing else', async () => {
    await asWith([view]);
    expect((await engineGET()).status).toBe(200);
    expect((await engineSwitchGET()).status).toBe(200);
    expect((await experimentsGET()).status).toBe(200);
    await asWith(['confirmation.rules_edit', 'confirmation.mode_switch']);
    expect(forbidden(await engineGET())).toBe(true);
    expect(forbidden(await engineSwitchGET())).toBe(true);
    expect(forbidden(await experimentsGET())).toBe(true);
  });

  it.each(calls)('%s: view + its write key is past the gate; view alone, the write key alone and an agent are stopped', async (name, call, past) => {
    const write = name === 'switch PUT' ? 'confirmation.mode_switch' : 'confirmation.rules_edit';
    await asWith([view, write]);
    expect((await call()).status).toBe(past);
    await asWith([view]);
    expect(forbidden(await call())).toBe(true);
    await asWith([write]);
    expect(forbidden(await call())).toBe(true);
    await asWith(['confirmation.pull', 'confirmation.work']);
    expect(forbidden(await call())).toBe(true);
  });

  it('the switch does not ask the edit key, and the edit does not ask the switch key', async () => {
    await asWith([view, 'confirmation.mode_switch']);
    expect(forbidden(await enginePUT(body({}, 'PUT')))).toBe(true);
    await asWith([view, 'confirmation.rules_edit']);
    expect(forbidden(await engineSwitchPUT(body({}, 'PUT')))).toBe(true);
  });

  it('NEGATIVE: a «منع» on the switch key beats a role that carries it', async () => {
    await asWith([view, 'confirmation.mode_switch'], ['confirmation.mode_switch']);
    expect(forbidden(await engineSwitchPUT(body({ enabled: true }, 'PUT')))).toBe(true);
  });
});

describe('the rules editor read doors (RE3p1)', () => {
  const country = { timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5] };
  const asWith = async (keys: string[], deny: string[] = []) => {
    await as(keys, deny);
    requireContext.mockResolvedValue({ user: current.user, companyId: 'c1', storeId: 's1', countryId: 'k1', country });
  };
  const doors: [string, () => Promise<Response>][] = [
    ['library', () => editorLibraryGET()],
    ['options', () => editorOptionsGET()],
  ];

  it.each(doors)('%s: rules_view alone is past the gate (the switch is OFF here, so 404 — not 403)', async (_n, call) => {
    await asWith(['confirmation.rules_view']);
    expect((await call()).status).toBe(404);
  });

  it.each(doors)('%s NEGATIVE: the edit key, the switch key and an agent are stopped; a «منع» on the view key beats a role that carries it', async (_n, call) => {
    await asWith(['confirmation.rules_edit', 'confirmation.mode_switch']);
    expect(forbidden(await call())).toBe(true);
    await asWith(['confirmation.pull', 'confirmation.work']);
    expect(forbidden(await call())).toBe(true);
    await asWith(['confirmation.rules_view'], ['confirmation.rules_view']);
    expect(forbidden(await call())).toBe(true);
  });
});

describe('the engine read-side doors (RE3f)', () => {
  const country = { timezone: 'UTC', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5] };
  const asWith = async (keys: string[], deny: string[] = []) => {
    await as(keys, deny);
    requireContext.mockResolvedValue({ user: current.user, companyId: 'c1', storeId: 's1', countryId: 'k1', country });
  };
  // A bad day / no agent is refused 400 AFTER the gate and before anything is read — so 400 means «past the gate», 403 means «stopped at it».
  // The third entry is what «past the gate» looks like for that door: 400 for a door that refuses a bad question first; the world door asks no question, so past the gate it reaches its read, which this stand-in database cannot serve (500) — never 403.
  const doors: [string, () => Promise<Response>, number?][] = [
    ['day-table', () => engineDayTableGET(new Request('http://x/api?day=nope'))],
    ['check', () => engineCheckGET(new Request('http://x/api'))],
    ['performance (RE5b)', () => enginePerformanceGET(new Request('http://x/api?ruleId=a%20b'))],
    ['world (RE4f)', () => engineWorldGET(), 500],
    ['analysis heatmap (RE5c)', () => engineHeatmapGET(new Request('http://x/api?from=nope'))],
    ['analysis compare (RE5c)', () => engineCompareGET(new Request('http://x/api?a=r1&b=r1'))],
    ['day-table (draft)', () => engineDayTableDraftPOST(new Request('http://x/api', { method: 'POST', body: '{}' }))],
    ['dry-run', () => engineDryRunPOST(new Request('http://x/api', { method: 'POST', body: JSON.stringify({ day: 'TODAY' }) }))],
  ];

  it.each(doors)('%s: rules_view alone is past the gate', async (_n, call, past = 400) => {
    await asWith(['confirmation.rules_view']);
    expect((await call()).status).toBe(past);
  });

  it.each(doors)('%s NEGATIVE: the edit key, the switch key and an agent are stopped; a «منع» on the view key beats a role that carries it', async (_n, call) => {
    await asWith(['confirmation.rules_edit', 'confirmation.mode_switch']);
    expect(forbidden(await call())).toBe(true);
    await asWith(['confirmation.pull', 'confirmation.work']);
    expect(forbidden(await call())).toBe(true);
    await asWith(['confirmation.rules_view'], ['confirmation.rules_view']);
    expect(forbidden(await call())).toBe(true);
  });
});
