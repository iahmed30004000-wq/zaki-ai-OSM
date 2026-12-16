import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE APP DOORS' LEDGER, AFTER THE F-04 REVIEW (app-idempotency.ts).
 *
 *   · A door that already read its context hands it over: the session is not read again for the ledger.
 *   · The store is part of «the same request»: the same key and body sent after a switch to another store is a 409, never
 *     the other store's order replayed; the same store replays as before.
 *   · Once the order is made the claim is never given back: keeping the answer is tried twice, and if both fail the claim
 *     stays, so the retry meets «still being written» (409) instead of making a second order.
 *
 * The ledger is the in-memory stand-in of `the-app-endpoints.test.ts` (the real table's one rule: unique company + key).
 */

const { ledger, tenant, remember } = vi.hoisted(() => ({
  ledger: new Map<string, { requestHash: string; status: number; response: string }>(),
  tenant: vi.fn(),
  remember: { failures: 0 },
}));

vi.mock('./db', async () => {
  const { Prisma } = await import('@prisma/client');
  return {
    db: {
      idempotencyRecord: {
        create: vi.fn(async ({ data }: { data: { companyId: string; key: string; requestHash: string } }) => {
          const k = `${data.companyId}|${data.key}`;
          if (ledger.has(k)) throw new Prisma.PrismaClientKnownRequestError('taken', { code: 'P2002', clientVersion: 'x' });
          ledger.set(k, { requestHash: data.requestHash, status: 0, response: '' });
        }),
        findUnique: vi.fn(async ({ where }: { where: { companyId_key: { companyId: string; key: string } } }) =>
          ledger.get(`${where.companyId_key.companyId}|${where.companyId_key.key}`) ?? null
        ),
        update: vi.fn(async ({ where, data }: { where: { companyId_key: { companyId: string; key: string } }; data: { status: number; response: string } }) => {
          if (remember.failures > 0) {
            remember.failures -= 1;
            throw new Prisma.PrismaClientKnownRequestError('connection lost', { code: 'P1017', clientVersion: 'x' });
          }
          Object.assign(ledger.get(`${where.companyId_key.companyId}|${where.companyId_key.key}`)!, data);
        }),
        deleteMany: vi.fn(async ({ where }: { where: { companyId: string; key: string } }) => {
          const k = `${where.companyId}|${where.key}`;
          if (ledger.get(k)?.status === 0) ledger.delete(k);
          return { count: 1 };
        }),
      },
    },
  };
});
vi.mock('./auth', () => ({ requireCompanyTenant: (...a: unknown[]) => tenant(...a) }));

import { withAppIdempotency, REPLAY_HEADER } from './app-idempotency';

let made = 0;
const handler = vi.fn(async () => {
  made += 1;
  return Response.json({ success: true, order: { id: `ord${made}` } });
});
const req = (body: unknown = { phone: '0790000001' }) =>
  new Request('https://crm.test/api/orders', { method: 'POST', body: JSON.stringify(body) });
const inStore = (storeId: string) => ({ user: { id: 'u1' }, companyId: 'c1', storeId });

beforeEach(() => {
  vi.clearAllMocks();
  ledger.clear();
  made = 0;
  remember.failures = 0;
  tenant.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1' });
});

describe('a door that read its context hands it over', () => {
  it('the session is not read again for the ledger, and the key is the person’s', async () => {
    const res = await withAppIdempotency(req(), 'k1', handler, inStore('s1'));
    expect(res.status).toBe(200);
    expect(tenant).not.toHaveBeenCalled();
    expect([...ledger.keys()]).toEqual(['c1|app:u1:k1']);
  });

  it('NEGATIVE: without one it reads the tenant itself, as before', async () => {
    await withAppIdempotency(req(), 'k1', handler);
    expect(tenant).toHaveBeenCalledTimes(1);
  });
});

describe('the store is part of «the same request»', () => {
  it('the same key and body after a switch to another store: 409, and no order', async () => {
    await withAppIdempotency(req(), 'k2', handler, inStore('s1'));
    const res = await withAppIdempotency(req(), 'k2', handler, inStore('s2'));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('IDEMPOTENCY_CONFLICT');
    expect(made).toBe(1);
  });

  it('the same store: the first order back, marked as a replay (the phone app’s retry)', async () => {
    const first = await withAppIdempotency(req(), 'k3', handler, inStore('s1'));
    const again = await withAppIdempotency(req(), 'k3', handler, inStore('s1'));
    expect(made).toBe(1);
    expect(again.headers.get(REPLAY_HEADER)).toBe('true');
    expect(await again.json()).toEqual(await first.json());
  });
});

describe('once the order is made, the claim is never given back', () => {
  it('keeping the answer fails once: it is tried again and kept — the retry is a replay', async () => {
    remember.failures = 1;
    const first = await withAppIdempotency(req(), 'k4', handler, inStore('s1'));
    expect(first.status).toBe(200);
    const again = await withAppIdempotency(req(), 'k4', handler, inStore('s1'));
    expect(made).toBe(1);
    expect(again.headers.get(REPLAY_HEADER)).toBe('true');
  });

  it('keeping the answer fails twice: she still gets her order, the claim stays, and the retry makes NO second order', async () => {
    remember.failures = 2;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const first = await withAppIdempotency(req(), 'k5', handler, inStore('s1'));
    expect(first.status).toBe(200);
    expect((await first.json()).order.id).toBe('ord1');
    expect(ledger.get('c1|app:u1:k5')?.status, 'the claim stays').toBe(0);

    const again = await withAppIdempotency(req(), 'k5', handler, inStore('s1'));
    expect(made, 'لا طلب تاني').toBe(1);
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe('IDEMPOTENCY_IN_PROGRESS');
    // Only the error's code is logged, never the answer.
    expect(errors).toHaveBeenCalledWith(expect.any(String), 'P1017');
    expect(JSON.stringify(errors.mock.calls)).not.toContain('ord1');
    errors.mockRestore();
  });

  it('NEGATIVE: a refusal still gives the claim back — the corrected retry is a new attempt', async () => {
    const refusing = vi.fn(async () => Response.json({ error: 'bad phone' }, { status: 400 }));
    await withAppIdempotency(req(), 'k6', refusing, inStore('s1'));
    expect(ledger.size).toBe(0);
  });
});
