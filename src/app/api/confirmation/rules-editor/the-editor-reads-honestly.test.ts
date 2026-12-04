import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RE3b — THE EDITOR'S TWO READ DOORS (`/api/confirmation/rules-editor/library` and `/options`), through the real routes, the real storage and the real registry; the database,
 * the session, the desk and the rate limiter are stand-ins.
 *
 * DEFINITION OF DONE it pins:
 *  1. each door asks `confirmation.rules_view` and nothing more (a supervisor without `users.view` or `rules_edit` is answered, honestly read-only — never refused), is rate
 *     limited, needs a store, and answers ONLY for a store whose `editor.enabled` is ON (404 `EDITOR_OFF` otherwise, nothing else read);
 *  2. an unreadable engine document is an honest 409 in Arabic — no data, no throw, no write;
 *  3. the library holds the rules, plans and assignments of THIS store's document in force — no person's name: a person is an opaque id and a seat number;
 *  4. the options door lists the live values of the `wiredOnly` fields only — a PLANNED field (the cancel reason) never appears — scoped to the company and the store, reading ids
 *     and names and nothing else; one list that cannot be read is said so, the others still come;
 *  5. nothing is written, no customer field is read, no audit row.
 */
const { row, granted, orderGroupBy, productFindMany, offerFindMany, regionFindMany, roleFindMany, deskAgents, limiter, ctx } = vi.hoisted(() => ({
  row: { settings: null as string | null },
  granted: new Set<string>(),
  orderGroupBy: vi.fn(),
  productFindMany: vi.fn(),
  offerFindMany: vi.fn(),
  regionFindMany: vi.fn(),
  roleFindMany: vi.fn(),
  deskAgents: vi.fn(),
  limiter: { allowed: true },
  ctx: { storeId: 's1' as string },
}));

const companyUpdate = vi.fn();
vi.mock('@/lib/db', () => ({
  db: {
    company: { findUnique: async () => ({ settings: row.settings }), update: (...a: unknown[]) => companyUpdate(...a) },
    order: { groupBy: (...a: unknown[]) => orderGroupBy(...a), findMany: vi.fn(() => { throw new Error('orders must not be read'); }) },
    product: { findMany: (...a: unknown[]) => productFindMany(...a) },
    offer: { findMany: (...a: unknown[]) => offerFindMany(...a) },
    region: { findMany: (...a: unknown[]) => regionFindMany(...a) },
    confirmationJobRole: { findMany: (...a: unknown[]) => roleFindMany(...a) },
    user: { findMany: vi.fn(() => { throw new Error('users must not be read'); }) },
  },
}));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'viewer' }, companyId: 'c1', storeId: ctx.storeId, countryId: 'k1', country: { id: 'k1', timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5, 6] } }),
}));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'viewer' };
  },
  can: (_u: unknown, k: string) => granted.has(k),
}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: limiter.allowed, retryAfterSec: 7 }) }));
vi.mock('@/lib/audit', () => ({ logAudit: () => { throw new Error('a read door writes no audit row'); } }));
vi.mock('@/lib/confirmation-center/desk-context', () => ({ readDeskAgents: (...a: unknown[]) => deskAgents(...a) }));

import { GET as library } from './library/route';
import { GET as options } from './options/route';
import { EMPTY_ENGINE_DOCUMENT, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { FIELDS, wiredOnly, BUCKETS, OPERATORS, SORT_PIECES, ACTIONS, EVENTS } from '@/lib/confirmation-center/rules-engine/registry';

const SAVED = '2026-12-01T00:00:00.000Z';
const FUTURE = '2099-01-01T00:00:00.000Z';
const rule = (id: string, nameAr: string) => ({ id, nameAr, enabled: true, locked: false, blend: 'REPLACE', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '12:00' } } }, filters: null, then: [{ action: 'PULL', buckets: ['NEW'] }], limits: { perDay: 5 }, end: null, oneOff: false });
const docWith = (over: Partial<EngineDocument> = {}): EngineDocument => ({ ...EMPTY_ENGINE_DOCUMENT, editor: { enabled: true }, ...over });
const plant = (current: EngineDocument, extra: { pending?: EngineDocument; store?: string } = {}) => {
  const store = extra.store ?? 's1';
  const entry = extra.pending
    ? { v: 1, current: extra.pending, effectiveAt: FUTURE, savedAt: SAVED, byUserId: 'someone', previous: [{ rule: current, replacedAt: SAVED, byUserId: null }] }
    : { v: 1, current, effectiveAt: SAVED, savedAt: SAVED, byUserId: 'someone', previous: [] };
  row.settings = JSON.stringify({ rulesEngine: { v: 1, stores: { [store]: entry } } });
};
const json = async (res: Response): Promise<ReturnType<typeof JSON.parse>> => res.json();

beforeEach(() => {
  vi.clearAllMocks();
  row.settings = null;
  ctx.storeId = 's1';
  limiter.allowed = true;
  granted.clear();
  for (const k of ['confirmation.rules_view', 'confirmation.rules_edit', 'users.view']) granted.add(k);
  deskAgents.mockResolvedValue([{ id: 'u-sara', name: 'سارة الاختبار' }, { id: 'u-lina', name: 'لينا الاختبار' }]);
  orderGroupBy.mockResolvedValue([{ source: 'فيسبوك', _count: { _all: 5 } }, { source: '', _count: { _all: 9 } }, { source: null, _count: { _all: 2 } }, { source: 'تيكتوك', _count: { _all: 12 } }]);
  productFindMany.mockResolvedValue([{ id: 'p1', name: 'كريم' }]);
  offerFindMany.mockResolvedValue([{ id: 'o1', name: 'عرض ٢+١', product: { name: 'كريم' } }]);
  regionFindMany.mockResolvedValue([{ id: 'r1', name: 'عمّان' }]);
  roleFindMany.mockResolvedValue([{ id: 'role1', name: 'دور الصباح' }]);
});

describe.each([
  ['library', library],
  ['options', options],
] as const)('the guards of %s', (_name, GET) => {
  it('NEGATIVE: without `confirmation.rules_view` → 403, nothing read', async () => {
    plant(docWith());
    granted.delete('confirmation.rules_view');
    expect((await GET()).status).toBe(403);
    expect(orderGroupBy).not.toHaveBeenCalled();
    expect(deskAgents).not.toHaveBeenCalled();
  });

  it('NEGATIVE: «edit» without «view» is not a way in either → 403', async () => {
    plant(docWith());
    granted.delete('confirmation.rules_view');
    granted.add('confirmation.rules_edit');
    expect((await GET()).status).toBe(403);
  });

  it('NEGATIVE: rate limited → 429 with Retry-After, in Arabic', async () => {
    plant(docWith());
    limiter.allowed = false;
    const res = await GET();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('7');
    expect((await json(res)).errorAr).toMatch(/[؀-ۿ]/);
  });

  it('NEGATIVE: no store selected → 400 STORE_REQUIRED', async () => {
    plant(docWith());
    ctx.storeId = '';
    const res = await GET();
    expect(res.status).toBe(400);
    expect((await json(res)).code).toBe('STORE_REQUIRED');
  });

  it.each([
    ['nothing stored', () => { row.settings = null; }],
    ['a document from before the switches', () => plant({ ...EMPTY_ENGINE_DOCUMENT })],
    ['the switch is explicitly OFF', () => plant(docWith({ editor: { enabled: false } }))],
    ['the switch is ON for ANOTHER store only', () => plant(docWith(), { store: 's2' })],
    ['the switch sits in a PENDING document, not the one in force', () => plant({ ...EMPTY_ENGINE_DOCUMENT }, { pending: docWith() })],
  ])('NEGATIVE: %s → 404 EDITOR_OFF in Arabic, and nothing else is read', async (_why, set) => {
    set();
    const res = await GET();
    expect(res.status).toBe(404);
    const body = await json(res);
    expect(body.code).toBe('EDITOR_OFF');
    expect(body.errorAr).toMatch(/[؀-ۿ]/);
    expect(orderGroupBy).not.toHaveBeenCalled();
    expect(deskAgents).not.toHaveBeenCalled();
    expect(productFindMany).not.toHaveBeenCalled();
  });

  it('answers when `editor.enabled` is ON — and needs no other switch (engine OFF, no win-back)', async () => {
    plant(docWith({ editor: { enabled: true }, enabled: false }));
    expect((await GET()).status).toBe(200);
  });

  it('NEGATIVE: an unreadable engine document → 409 ENGINE_UNREADABLE in Arabic, no data, nothing written', async () => {
    for (const text of [JSON.stringify({ rulesEngine: { v: 9 } }), JSON.stringify({ rulesEngine: { v: 1, stores: { s1: { v: 1, current: { version: 7 } } } } }), '{not json']) {
      row.settings = text;
      const res = await GET();
      expect(res.status).toBe(409);
      const body = await json(res);
      expect(body.code).toBe('ENGINE_UNREADABLE');
      expect(body.errorAr).toMatch(/[؀-ۿ]/);
      expect(body.rules).toBeUndefined();
      expect(body.fields).toBeUndefined();
    }
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(orderGroupBy).not.toHaveBeenCalled();
  });
});

describe('the library', () => {
  it('holds the rules, plans and assignments of the document in force — and says the editor switch is on', async () => {
    plant(docWith({
      editor: { enabled: true },
      enabled: true,
      rules: [rule('r1', 'قاعدة الصبح'), rule('r2', 'قاعدة المسا')] as never,
      plans: [{ id: 'pl1', nameAr: 'خطة', enabled: true, ruleIds: ['r1'] }],
      assignments: [{ id: 'a1', ruleId: 'r1', userIds: ['u-lina', 'u-gone'], roleIds: ['role1'] }],
    }));
    const res = await library();
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body).toMatchObject({ storeId: 's1', engine: { enabled: true, pending: null }, editor: { enabled: true } });
    expect(body.rules.map((r: { id: string; nameAr: string }) => [r.id, r.nameAr])).toEqual([['r1', 'قاعدة الصبح'], ['r2', 'قاعدة المسا']]);
    expect(body.plans).toEqual([{ id: 'pl1', nameAr: 'خطة', enabled: true, ruleIds: ['r1'] }]);
    expect(body.assignments).toEqual([{ id: 'a1', ruleId: 'r1', roleIds: ['role1'], people: [{ id: 'u-lina', seat: 2 }, { id: 'u-gone', seat: null }] }]);
  });

  it('NEGATIVE: no person\'s name is in the answer — the desk is read for ORDER only; a person is an opaque id and a seat number', async () => {
    plant(docWith({ rules: [rule('r1', 'قاعدة')] as never, assignments: [{ id: 'a1', ruleId: 'r1', userIds: ['u-sara', 'u-lina'], roleIds: [] }] }));
    const text = JSON.stringify(await json(await library()));
    expect(text).not.toContain('سارة');
    expect(text).not.toContain('لينا');
    expect(deskAgents).toHaveBeenCalledTimes(1);
  });

  it('a pending change is said (its moment only); the rules are the ones IN FORCE; a document keeping its own store apart from the others', async () => {
    plant(docWith({ rules: [rule('r1', 'الحالية')] as never }), { pending: docWith({ rules: [rule('r1', 'الحالية'), rule('r9', 'الجاية')] as never }) });
    const body = await json(await library());
    expect(body.rules.map((r: { id: string }) => r.id)).toEqual(['r1']);
    expect(body.engine.pending).toEqual({ effectiveAt: FUTURE });
    expect(JSON.stringify(body)).not.toContain('someone');
  });

  it('a store with the switch ON and no rules yet: an empty library, not an error', async () => {
    plant(docWith());
    const body = await json(await library());
    expect(body).toMatchObject({ rules: [], plans: [], assignments: [] });
  });

  it('the owner (view + edit + users) is not read-only; says so', async () => {
    plant(docWith());
    expect((await json(await library())).access).toEqual({ canEdit: true, readOnly: false, readOnlyReasonAr: null, canReadPeople: true, peopleNoteAr: null });
  });

  it('a SUPERVISOR (view only, no users.view): 200, honestly read-only, with the reason and the missing key said in Arabic — no refusal, no LoadFailed', async () => {
    plant(docWith({ rules: [rule('r1', 'قاعدة')] as never }));
    granted.delete('confirmation.rules_edit');
    granted.delete('users.view');
    const res = await library();
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.access.canEdit).toBe(false);
    expect(body.access.readOnly).toBe(true);
    expect(body.access.readOnlyReasonAr).toMatch(/[؀-ۿ]/);
    expect(body.access.canReadPeople).toBe(false);
    expect(body.access.peopleNoteAr).toMatch(/[؀-ۿ]/);
    expect(body.rules).toHaveLength(1);
  });

  it('reads nothing but the document and the desk\'s order: no order, no user row, no write, no audit', async () => {
    plant(docWith({ assignments: [] }));
    await library();
    expect(orderGroupBy).not.toHaveBeenCalled();
    expect(companyUpdate).not.toHaveBeenCalled();
  });
});

describe('the options', () => {
  const fieldsOf = async () => (await json(await options())).fields as { key: string; labelAr: string; source: string; options: { value: string; labelAr: string }[]; failed?: boolean; messageAr?: string }[];

  it('lists the values of the WIRED fields that have a list — and no PLANNED field, ever (REQUIREMENTS §10b)', async () => {
    plant(docWith());
    const fields = await fieldsOf();
    const wired = wiredOnly({ fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS }).fields;
    const wantedKeys = wired.filter((f) => f.values || f.options).map((f) => f.key);
    expect(fields.map((f) => f.key).sort()).toEqual([...wantedKeys].sort());
    expect(wantedKeys).toEqual(expect.arrayContaining(['order.source', 'order.product', 'order.offer', 'order.region', 'agent.role', 'order.status']));
    const planned = FIELDS.filter((f) => f.status === 'PLANNED').map((f) => f.key);
    expect(planned).toContain('order.cancelReason');
    for (const key of planned) expect(fields.map((f) => f.key)).not.toContain(key);
  });

  it('A0c: NO PLANNED key (bucket, piece, action, field, event) appears anywhere in the door\'s JSON — walked whole', async () => {
    plant(docWith());
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { strings.push(k); walk(x); }
    };
    walk(await json(await options()));
    const planned = [...FIELDS, ...BUCKETS, ...SORT_PIECES, ...ACTIONS, ...EVENTS].filter((e) => e.status === 'PLANNED').map((e) => e.key);
    expect(planned).toEqual(expect.arrayContaining(['RETURNS', 'ISSUES', 'order.cancelReason']));
    for (const key of planned) expect(strings, key).not.toContain(key);
    const bucketField = (await fieldsOf()).find((f) => f.key === 'order.bucket');
    expect(bucketField?.options.map((o) => o.value)).toEqual(wiredOnly({ fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS }).buckets.map((b) => b.key));
  });

  it('the live lists: sources (named only, most used first), products, offers, governorates, roles', async () => {
    plant(docWith());
    const by = Object.fromEntries((await fieldsOf()).map((f) => [f.key, f]));
    expect(by['order.source'].source).toBe('LIVE');
    expect(by['order.source'].options).toEqual([{ value: 'تيكتوك', labelAr: 'تيكتوك' }, { value: 'فيسبوك', labelAr: 'فيسبوك' }]);
    expect(by['order.product'].options).toEqual([{ value: 'p1', labelAr: 'كريم' }]);
    expect(by['order.offer'].options).toEqual([{ value: 'o1', labelAr: 'عرض ٢+١ — كريم' }]);
    expect(by['order.region'].options).toEqual([{ value: 'r1', labelAr: 'عمّان' }]);
    expect(by['agent.role'].options).toEqual([{ value: 'role1', labelAr: 'دور الصباح' }]);
    expect(by['order.status'].source).toBe('FIXED');
    expect(by['order.status'].options.map((o) => o.value)).toContain('NEW');
  });

  it('every live read is scoped to the company and the store (the governorates to the store\'s country) and reads ids and names ONLY', async () => {
    plant(docWith());
    await options();
    expect(orderGroupBy.mock.calls[0][0]).toMatchObject({ by: ['source'], where: { companyId: 'c1', storeId: 's1' } });
    expect(productFindMany.mock.calls[0][0]).toMatchObject({ where: { companyId: 'c1', storeId: 's1' }, select: { id: true, name: true } });
    expect(Object.keys(productFindMany.mock.calls[0][0].select).sort()).toEqual(['id', 'name']);
    expect(offerFindMany.mock.calls[0][0].where).toMatchObject({ companyId: 'c1', product: { storeId: 's1' } });
    expect(Object.keys(offerFindMany.mock.calls[0][0].select).sort()).toEqual(['id', 'name', 'product']);
    expect(offerFindMany.mock.calls[0][0].select.product).toEqual({ select: { name: true } });
    expect(regionFindMany.mock.calls[0][0]).toMatchObject({ where: { countryId: 'k1', isActive: true }, select: { id: true, name: true } });
    expect(roleFindMany.mock.calls[0][0]).toMatchObject({ where: { companyId: 'c1', storeId: 's1', isActive: true }, select: { id: true, name: true } });
  });

  it('one list that cannot be read is said so for that field (honest, in Arabic) — the others still come, the door is 200', async () => {
    plant(docWith());
    productFindMany.mockRejectedValue(new Error('secret db detail'));
    const res = await options();
    expect(res.status).toBe(200);
    const body = await json(res);
    const by = Object.fromEntries(body.fields.map((f: { key: string }) => [f.key, f]));
    expect(by['order.product']).toMatchObject({ failed: true, options: [] });
    expect(by['order.product'].messageAr).toMatch(/[؀-ۿ]/);
    expect(JSON.stringify(body)).not.toContain('secret db detail');
    expect(by['order.region'].failed).toBeUndefined();
    expect(by['order.region'].options).toHaveLength(1);
  });

  it('a supervisor (view only) gets the same lists — no key beyond `rules_view`', async () => {
    plant(docWith());
    granted.delete('confirmation.rules_edit');
    granted.delete('users.view');
    expect((await options()).status).toBe(200);
  });

  it('nothing is written, and no customer field exists in the answer', async () => {
    plant(docWith());
    const text = JSON.stringify(await json(await options()));
    expect(companyUpdate).not.toHaveBeenCalled();
    for (const word of ['phone', 'address', 'customerName', 'email', 'price', 'totalAmount']) expect(text).not.toContain(word);
  });
});
