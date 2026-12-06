import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * P7b — THE «زبون جملة» DOOR (`PUT /api/customers/[id]/duplicates-exempt`), through the real route; the database, the session and the guard are stand-ins.
 * Pinned: the key is `confirmation.rules_edit` (403 without it, nothing written) · the body is exactly `{ exempt: boolean }` · the customer must be this company's/store's (404) · marking writes ONLY
 * the two exemption columns and an audit row · a second mark keeps the first date and audits nothing · unmarking clears both · the answer says `already`.
 */
const h = vi.hoisted(() => ({
  granted: new Set<string>(),
  customer: null as null | { id: string; duplicatesExemptAt: Date | null },
  updates: [] as { where: Record<string, unknown>; data: Record<string, unknown> }[],
  finds: [] as Record<string, unknown>[],
  audits: [] as Record<string, unknown>[],
  count: 1,
}));
vi.mock('@/lib/db', () => ({
  db: {
    customer: {
      findFirst: async (a: { where: Record<string, unknown> }) => { h.finds.push(a.where); return h.customer; },
      updateMany: async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => { h.updates.push(a); return { count: h.count }; },
    },
  },
}));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'owner' }, companyId: 'c1', storeId: 's1' }) }));
vi.mock('@/lib/authorization', () => ({
  requirePermission: async (k: string) => {
    if (!h.granted.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return { id: 'owner' };
  },
}));
vi.mock('@/lib/audit', () => ({ logAudit: async (a: Record<string, unknown>) => { h.audits.push(a); } }));

import { GET, PUT } from './route';

const call = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'cu1' }) });

beforeEach(() => {
  h.granted.clear(); h.granted.add('confirmation.rules_edit');
  h.customer = { id: 'cu1', duplicatesExemptAt: null };
  h.updates.length = 0; h.finds.length = 0; h.audits.length = 0; h.count = 1;
});

describe('the key and the body', () => {
  it('NEGATIVE: without «confirmation.rules_edit» the door is 403 and nothing is read or written', async () => {
    h.granted.clear();
    expect((await call({ exempt: true })).status).toBe(403);
    expect(h.finds).toEqual([]);
    expect(h.updates).toEqual([]);
  });

  it.each([[null], [{}], [{ exempt: 'yes' }], [{ exempt: true, extra: 1 }], [[true]]])('NEGATIVE: the body %j is 400', async (body) => {
    expect((await call(body)).status).toBe(400);
    expect(h.updates).toEqual([]);
  });

  it('a customer of another company or store is 404', async () => {
    h.customer = null;
    expect((await call({ exempt: true })).status).toBe(404);
    expect(h.finds[0]).toMatchObject({ id: 'cu1', companyId: 'c1', storeId: 's1' });
    expect(h.updates).toEqual([]);
  });
});

describe('what it writes', () => {
  it('marks: only the two exemption columns, conditional on «not marked yet», and one audit row', async () => {
    const res = await call({ exempt: true });
    expect(await res.json()).toEqual({ ok: true, exempt: true, already: false });
    expect(h.updates).toHaveLength(1);
    expect(h.updates[0].where).toEqual({ id: 'cu1', companyId: 'c1', duplicatesExemptAt: null });
    expect(Object.keys(h.updates[0].data).sort()).toEqual(['duplicatesExemptAt', 'duplicatesExemptById']);
    expect(h.updates[0].data.duplicatesExemptById).toBe('owner');
    expect(h.audits).toHaveLength(1);
    expect(h.audits[0]).toMatchObject({ action: 'CUSTOMER_DUPLICATES_EXEMPT', entity: 'Customer', entityId: 'cu1', userId: 'owner' });
  });

  it('a second mark finds nothing to change: keeps the first date, audits nothing, says «already»', async () => {
    h.customer = { id: 'cu1', duplicatesExemptAt: new Date('2026-12-01T00:00:00Z') };
    h.count = 0;
    expect(await (await call({ exempt: true })).json()).toEqual({ ok: true, exempt: true, already: true });
    expect(h.audits).toEqual([]);
  });

  it('unmarks: both columns cleared, conditional on «marked», audited the other way', async () => {
    h.customer = { id: 'cu1', duplicatesExemptAt: new Date('2026-12-01T00:00:00Z') };
    expect(await (await call({ exempt: false })).json()).toEqual({ ok: true, exempt: false, already: false });
    expect(h.updates[0].where).toEqual({ id: 'cu1', companyId: 'c1', duplicatesExemptAt: { not: null } });
    expect(h.updates[0].data).toEqual({ duplicatesExemptAt: null, duplicatesExemptById: null });
    expect(h.audits[0]).toMatchObject({ action: 'CUSTOMER_DUPLICATES_EXEMPT_CLEARED' });
  });
});

describe('the read the switch on the card takes (GET)', () => {
  const read = () => GET(new Request('http://x'), { params: Promise.resolve({ id: 'cu1' }) });

  it('NEGATIVE: without the key it is 403 and nothing is read', async () => {
    h.granted.clear();
    expect((await read()).status).toBe(403);
    expect(h.finds).toEqual([]);
  });

  it('says marked / not marked, scoped to the company and store, writes nothing', async () => {
    expect(await (await read()).json()).toEqual({ exempt: false, since: null });
    h.customer = { id: 'cu1', duplicatesExemptAt: new Date('2026-12-01T00:00:00Z') };
    expect(await (await read()).json()).toEqual({ exempt: true, since: '2026-12-01T00:00:00.000Z' });
    expect(h.finds[0]).toMatchObject({ id: 'cu1', companyId: 'c1', storeId: 's1' });
    expect(h.updates).toEqual([]);
    expect(h.audits).toEqual([]);
  });

  it('a customer of another store is 404', async () => {
    h.customer = null;
    expect((await read()).status).toBe(404);
  });
});
