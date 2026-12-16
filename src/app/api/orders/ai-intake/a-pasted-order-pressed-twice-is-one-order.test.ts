import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تسجيل الطلب» PRESSED TWICE IS ONE ORDER (F-04 · A-010).
 *
 * The AI-intake door learned `Idempotency-Key` through the same ledger as `POST /api/orders` (`app-idempotency.ts`):
 *
 *   · mode 2 (confirm) with a key: the first press makes the order; the same key and body again get the FIRST answer back,
 *     marked `Idempotent-Replay: true` — no second customer write, no second order, and no model call at all (mode 2 never
 *     asks one);
 *   · no key: exactly as before — two presses, two orders, the ledger never touched;
 *   · mode 1 (reading the pasted text) is never put through the ledger, key or not: it makes nothing, and the ledger keeps
 *     a 2xx answer, which here would be the parsed name, phone and address — a second copy of the pasted text.
 *
 * The ledger is an in-memory stand-in with the real table's one rule (unique company + key), as in
 * `src/lib/the-app-endpoints.test.ts`. Fake values only.
 * ═══════════════════════════════════════════════════════════════════════
 */

const {
  db, ledger, requireContext, requirePermission, activeBlock, findOrCreateCustomer, orderRefFields, productCost, resolveRegionId, aiChat, keys,
} = vi.hoisted(() => ({
  db: {
    product: { findFirst: vi.fn(), findMany: vi.fn() },
    store: { findFirst: vi.fn(async () => ({ priceIncludesDelivery: false })) },
    user: { findFirst: vi.fn() },
    order: { create: vi.fn(), findFirst: vi.fn() },
    orderItem: { create: vi.fn() },
    customer: { update: vi.fn(), findFirst: vi.fn() },
    orderActivity: { create: vi.fn() },
    productFixedCost: { findMany: async () => [] },
    idempotencyRecord: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
  ledger: new Map<string, { requestHash: string; status: number; response: string }>(),
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  activeBlock: vi.fn(),
  findOrCreateCustomer: vi.fn(),
  orderRefFields: vi.fn(),
  productCost: vi.fn(),
  resolveRegionId: vi.fn(),
  aiChat: vi.fn(),
  keys: { held: new Set<string>() },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  requireCompanyTenant: async () => ({ user: { id: 'u1-0000000001' }, companyId: 'c1' }),
}));
vi.mock('@/lib/authorization', () => ({
  can: (_u: unknown, k: string) => keys.held.has(k),
  getPermissionScope: () => null,
  requirePermission: (...a: unknown[]) => requirePermission(...a),
}));
vi.mock('@/lib/blacklist', () => ({ activeBlock: (...a: unknown[]) => activeBlock(...a) }));
vi.mock('@/lib/customer-identity', () => ({ findOrCreateCustomer: (...a: unknown[]) => findOrCreateCustomer(...a) }));
vi.mock('@/lib/order-ref', () => ({ orderRefFields: (...a: unknown[]) => orderRefFields(...a) }));
vi.mock('@/lib/product-cost', () => ({
  productCost: (...a: unknown[]) => productCost(...a),
  productCosts: async (d: unknown, c: unknown, ids: string[]) =>
    new Map(await Promise.all(ids.map(async (id) => [id, await productCost(d, c, id)] as const))),
}));
vi.mock('@/lib/regions', () => ({ resolveRegionId: (...a: unknown[]) => resolveRegionId(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));
vi.mock('@/lib/offers', () => ({ activeOffersFor: vi.fn(async () => []) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));
vi.mock('@/lib/confirmation-center/rules-engine/duplicates/intake', () => ({ handleIntakeDuplicates: vi.fn(async () => undefined) }));
vi.mock('@/lib/ai-prompts', () => ({ resolvePrompt: () => 'prompt' }));
vi.mock('@/lib/ai-provider', () => {
  class AiNotLocal extends Error {}
  class AiNotConfigured extends Error {}
  class AiEndpointMissing extends Error {}
  return { AiNotLocal, AiNotConfigured, AiEndpointMissing, aiChat: (...a: unknown[]) => aiChat(...a), aiSettings: async () => ({ prompts: {} }) };
});

import { POST } from './route';

const PRODUCT_ID = 'prod-000000001';
const GOOD = { customerName: 'زبون تجريبي', phone: '0790000001', address: 'عمّان', governorate: 'عمّان', productId: PRODUCT_ID, quantity: 2, finalPrice: 25 };

const send = (body: unknown, key?: string) =>
  POST(
    new Request('http://x/api/orders/ai-intake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
      body: JSON.stringify(body),
    })
  );
const confirm = (key?: string, over: Record<string, unknown> = {}) => send({ confirm: true, parsed: { ...GOOD, ...over } }, key);
const read = (key?: string) => send({ text: 'الاسم: زبون تجريبي — الرقم: 0790000001 — عمّان' }, key);

let made = 0;

beforeEach(async () => {
  vi.clearAllMocks();
  ledger.clear();
  made = 0;
  keys.held = new Set(['orders.create']);
  const { Prisma } = await import('@prisma/client');
  db.idempotencyRecord.create.mockImplementation(async ({ data }: { data: { companyId: string; key: string; requestHash: string } }) => {
    const k = `${data.companyId}|${data.key}`;
    if (ledger.has(k)) throw new Prisma.PrismaClientKnownRequestError('taken', { code: 'P2002', clientVersion: 'x' });
    ledger.set(k, { requestHash: data.requestHash, status: 0, response: '' });
  });
  db.idempotencyRecord.findUnique.mockImplementation(async ({ where }: { where: { companyId_key: { companyId: string; key: string } } }) =>
    ledger.get(`${where.companyId_key.companyId}|${where.companyId_key.key}`) ?? null
  );
  db.idempotencyRecord.update.mockImplementation(
    async ({ where, data }: { where: { companyId_key: { companyId: string; key: string } }; data: { status: number; response: string } }) => {
      Object.assign(ledger.get(`${where.companyId_key.companyId}|${where.companyId_key.key}`)!, data);
    }
  );
  db.idempotencyRecord.deleteMany.mockImplementation(async ({ where }: { where: { companyId: string; key: string } }) => {
    const k = `${where.companyId}|${where.key}`;
    if (ledger.get(k)?.status === 0) ledger.delete(k);
    return { count: 1 };
  });
  requireContext.mockResolvedValue({
    user: { id: 'u1-0000000001', name: 'هدى', role: 'CONFIRMATION_AGENT' },
    companyId: 'c1', storeId: 's1', countryId: 'co1',
    country: { id: 'co1', code: 'JO', minorUnit: 2, currencyCode: 'JOD', orderPrefix: 'ORD' },
  });
  requirePermission.mockResolvedValue(undefined);
  activeBlock.mockResolvedValue(null);
  findOrCreateCustomer.mockResolvedValue({ id: 'cu1', city: 'عمّان', firstOrderDate: null });
  db.product.findFirst.mockResolvedValue({ id: PRODUCT_ID, name: 'كريم', image: null, basePrice: 14, batches: [] });
  db.product.findMany.mockResolvedValue([]);
  db.customer.findFirst.mockResolvedValue(null);
  db.order.findFirst.mockResolvedValue(null);
  db.$transaction.mockImplementation(async (fn: unknown) => (typeof fn === 'function' ? (fn as (tx: unknown) => unknown)(db) : fn));
  productCost.mockResolvedValue({ average: 7 });
  resolveRegionId.mockResolvedValue('r1');
  db.order.create.mockImplementation(async (args: { data: object }) => {
    made += 1;
    return { id: `o${made}`, ...args.data, orderNumber: `ORD-2026-000${made}` };
  });
  orderRefFields.mockImplementation(async () => ({ orderNumber: `ORD-2026-000${made + 1}` }));
  db.orderItem.create.mockResolvedValue({});
  db.customer.update.mockResolvedValue({});
  db.orderActivity.create.mockResolvedValue({});
  aiChat.mockRejectedValue(new Error('no model in this test'));
});

describe('«تسجيل الطلب» with Idempotency-Key', () => {
  it('the same key twice: ONE order — the second press gets the first order back, marked as a replay, with no model call', async () => {
    const first = await confirm('press-1');
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.order.id).toBe('o1');

    const again = await confirm('press-1');
    expect(db.order.create, 'لا طلب تاني').toHaveBeenCalledTimes(1);
    expect(findOrCreateCustomer, 'ولا زبون مكتوب مرة تانية').toHaveBeenCalledTimes(1);
    expect(again.status).toBe(200);
    expect(again.headers.get('Idempotent-Replay')).toBe('true');
    expect(await again.json()).toEqual(firstBody);
    expect(aiChat, 'التأكيد ما بيسأل أي موديل').not.toHaveBeenCalled();
  });

  it('the key is kept per person inside the company, and the request is only HASHED', async () => {
    await confirm('press-2');
    expect([...ledger.keys()]).toEqual(['c1|app:u1-0000000001:press-2']);
    const row = [...ledger.values()][0];
    expect(row.requestHash).toMatch(/^[0-9a-f]{64}$/);
    // What is kept is the order door's own answer (`projectOrder`), nothing of the request: not the pasted text, not the payload.
    expect(row.response).not.toContain('الاسم:');
  });

  it('a different body under the same key is refused (409), not answered with the first order', async () => {
    await confirm('press-3');
    const res = await confirm('press-3', { quantity: 3 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('IDEMPOTENCY_CONFLICT');
    expect(db.order.create).toHaveBeenCalledTimes(1);
  });

  it('a refused press keeps no claim: the same key may be pressed again once it is fixed', async () => {
    db.product.findFirst.mockResolvedValueOnce(null);
    expect((await confirm('press-4')).status).toBe(404);
    expect(ledger.size).toBe(0);
    expect((await confirm('press-4')).status).toBe(200);
    expect(db.order.create).toHaveBeenCalledTimes(1);
  });
});

describe('after the F-04 review', () => {
  it('the same key and body from ANOTHER store is refused (409) — never the other store’s order replayed', async () => {
    expect((await confirm('press-5')).status).toBe(200);
    requireContext.mockResolvedValue({
      user: { id: 'u1-0000000001', name: 'هدى', role: 'CONFIRMATION_AGENT' },
      companyId: 'c1', storeId: 's2', countryId: 'co1',
      country: { id: 'co1', code: 'JO', minorUnit: 2, currencyCode: 'JOD', orderPrefix: 'ORD' },
    });
    const res = await confirm('press-5');
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('IDEMPOTENCY_CONFLICT');
    expect(db.order.create).toHaveBeenCalledTimes(1);
  });

  it('no session with a key: refused BEFORE the body is read and before any ledger work', async () => {
    requireContext.mockRejectedValue(new Error('Unauthorized'));
    const req = new Request('http://x/api/orders/ai-intake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'press-6' },
      body: JSON.stringify({ confirm: true, parsed: GOOD }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(req.bodyUsed, 'the body was not read').toBe(false);
    expect(db.idempotencyRecord.create).not.toHaveBeenCalled();
    expect(db.idempotencyRecord.findUnique).not.toHaveBeenCalled();
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it('the context is read once for a keyed press: the ledger and the order share it', async () => {
    await confirm('press-7');
    expect(requireContext).toHaveBeenCalledTimes(1);
  });
});

describe('NEGATIVE: without the header, exactly as before', () => {
  it('two presses are two orders, and the ledger is never touched', async () => {
    const a = await confirm();
    const b = await confirm();
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(db.order.create).toHaveBeenCalledTimes(2);
    expect(a.headers.get('Idempotent-Replay')).toBeNull();
    expect(b.headers.get('Idempotent-Replay')).toBeNull();
    expect(db.idempotencyRecord.create).not.toHaveBeenCalled();
  });
});

describe('reading the pasted text is never put through the ledger', () => {
  it('a key on the read is not honoured: nothing is claimed or kept, and each read is a read', async () => {
    keys.held.add('ai.assist');
    const a = await read('read-1');
    const b = await read('read-1');
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.headers.get('Idempotent-Replay')).toBeNull();
    expect(db.idempotencyRecord.create).not.toHaveBeenCalled();
    expect(ledger.size).toBe(0);
    // The model is asked exactly as without a key — once per read, under its local-only rule.
    expect(aiChat).toHaveBeenCalledTimes(2);
    for (const call of aiChat.mock.calls) expect((call[0] as { localOnly?: boolean }).localOnly).toBe(true);
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it('without a key, the read answers as it always has', async () => {
    const withKey = await (await read('read-2')).json();
    const without = await (await read()).json();
    expect(without).toEqual(withKey);
  });
});
