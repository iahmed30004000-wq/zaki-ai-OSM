import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE DOOR THAT MOVES FREE PIECES BETWEEN TWO PRODUCTS (the owner, 13/12; PR-7)
 *
 *  1. WHO: BOTH `inventory.adjust` AND `products.piece_correction`. A person with one is told no BEFORE anything is read, claimed or
 *     written — on the preview and on the move.
 *  2. A REAL MOVE NEEDS AN `Idempotency-Key`: the same key and body is ONE move (the first answer comes back, marked a replay), a
 *     different body under the key is refused, a refused or crashed move keeps no claim. A REHEARSAL (`dryRun`) writes nothing and
 *     needs no key.
 *  3. EVERY REFUSAL IS ITS OWN SENTENCE AND STATUS (the move's and the warehouse's), never a crash; nothing else is disguised.
 *  4. THE COST of the pieces is told only to who may see cost, and ABSENT for the rest (a zero would claim «this cost nothing»).
 *  5. THE AUDIT ROW (`PRODUCT_PIECES_MOVED`) is written only for a move that happened, with ids, units, the reason and the order
 *     number — never money, never a name, a phone or an address.
 *  6. THE PREVIEW writes nothing and tells no cost; it answers with what the page would print as free, the counterpart the move
 *     would use, and — for a placed store — asks for a warehouse the person reaches.
 *
 * Blockers: no price, wallet or order is touched · no customer data · no migration.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  ledger: new Map<string, { requestHash: string; status: number; response: string }>(),
  db: { product: { findMany: vi.fn() }, idempotencyRecord: {} as Record<string, unknown> },
  requireContext: vi.fn(),
  requireCompanyTenant: vi.fn(),
  can: vi.fn(),
  maySeeCost: vi.fn(),
  logAudit: vi.fn(),
  runMove: vi.fn(),
  readMovePreview: vi.fn(),
  storeIsPlaced: vi.fn(),
  warehousesOfStore: vi.fn(),
  warehousesReachedBy: vi.fn(),
  reachesWarehouse: vi.fn(),
}));

vi.mock('@/lib/db', async () => {
  const { Prisma } = await import('@prisma/client');
  const key = (c: string, k: string) => `${c}|${k}`;
  Object.assign(h.db.idempotencyRecord, {
    create: vi.fn(async ({ data }: { data: { companyId: string; key: string; requestHash: string } }) => {
      if (h.ledger.has(key(data.companyId, data.key))) throw new Prisma.PrismaClientKnownRequestError('taken', { code: 'P2002', clientVersion: 'x' });
      h.ledger.set(key(data.companyId, data.key), { requestHash: data.requestHash, status: 0, response: '' });
    }),
    findUnique: vi.fn(async ({ where }: { where: { companyId_key: { companyId: string; key: string } } }) => h.ledger.get(key(where.companyId_key.companyId, where.companyId_key.key)) ?? null),
    update: vi.fn(async ({ where, data }: { where: { companyId_key: { companyId: string; key: string } }; data: { status: number; response: string } }) => {
      Object.assign(h.ledger.get(key(where.companyId_key.companyId, where.companyId_key.key))!, data);
    }),
    deleteMany: vi.fn(async ({ where }: { where: { companyId: string; key: string } }) => {
      const k = key(where.companyId, where.key);
      if (h.ledger.get(k)?.status === 0) h.ledger.delete(k);
      return { count: 1 };
    }),
  });
  return { db: h.db };
});
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: (...a: unknown[]) => h.requireCompanyTenant(...a) }));
vi.mock('@/lib/authorization', async (orig) => ({ ...(await orig<typeof import('@/lib/authorization')>()), can: (...a: unknown[]) => h.can(...a) }));
vi.mock('@/lib/cost-visibility', () => ({ maySeeCost: (...a: unknown[]) => h.maySeeCost(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/api-error', async (orig) => ({
  ...(await orig<typeof import('@/lib/api-error')>()),
  apiErrorResponse: (e: unknown) => Response.json({ error: `UNEXPECTED: ${(e as Error)?.message}` }, { status: 500 }),
}));
vi.mock('@/lib/warehouses', async (orig) => ({
  ...(await orig<typeof import('@/lib/warehouses')>()),
  warehousesOfStore: (...a: unknown[]) => h.warehousesOfStore(...a),
  warehousesReachedBy: (...a: unknown[]) => h.warehousesReachedBy(...a),
  reachesWarehouse: (...a: unknown[]) => h.reachesWarehouse(...a),
}));
vi.mock('@/lib/warehouse-intake', async (orig) => ({ ...(await orig<typeof import('@/lib/warehouse-intake')>()), storeIsPlaced: (...a: unknown[]) => h.storeIsPlaced(...a) }));
vi.mock('@/lib/piece-correction/product-move', async (orig) => ({
  ...(await orig<typeof import('@/lib/piece-correction/product-move')>()),
  runMove: (...a: unknown[]) => h.runMove(...a),
  readMovePreview: (...a: unknown[]) => h.readMovePreview(...a),
}));

import { GET, POST } from './route';
import { MoveRefused, type MoveResult } from '@/lib/piece-correction/product-move';
import { IntakePlaceRefused } from '@/lib/warehouse-intake';
import { REPLAY_HEADER } from '@/lib/app-idempotency';

const USER = { id: 'u1', role: 'COMPANY_ADMIN' };
const CTX = { user: USER, companyId: 'c1', storeId: 's1', country: { minorUnit: 2 } };
const URL_BASE = 'http://localhost/api/products/p-old/move-pieces';
const params = { params: Promise.resolve({ id: 'p-old' }) };

const opts = (labels: Record<string, string>) => JSON.stringify([{ id: 'colour', name: 'اللون', values: Object.entries(labels).map(([id, label]) => ({ id, label })) }]);
const OLD_OPTIONS = opts({ burgundy: 'خمري', navy: 'كحلي' });
const NEW_OPTIONS = opts({ burgundy: 'عنابي', navy: 'كحلي' });
const PRODUCTS = [
  { id: 'p-old', name: 'هودي قديم', status: 'ACTIVE', variantOptions: OLD_OPTIONS },
  { id: 'p-new', name: 'هودي جديد', status: 'ACTIVE', variantOptions: NEW_OPTIONS },
  { id: 'p-plain', name: 'كوب', status: 'ACTIVE', variantOptions: null },
  { id: 'p-gone', name: 'مؤرشف', status: 'ARCHIVED', variantOptions: null },
];
const row = (id: string, productId: string, value: string, label: string, onHand: number) => ({ id, productId, label, optionValues: JSON.stringify([value]), status: 'ACTIVE', onHand, sortOrder: 0 });
const STATE = {
  from: PRODUCTS[0],
  to: PRODUCTS[1],
  fromVariants: [row('o-bur', 'p-old', 'burgundy', 'خمري', 10), row('o-nav', 'p-old', 'navy', 'كحلي', 40)],
  toVariants: [row('n-bur', 'p-new', 'burgundy', 'عنابي', 0), row('n-nav', 'p-new', 'navy', 'كحلي', 0)],
  frees: {
    productStore: 50,
    productPlace: null as number | null,
    variants: new Map([
      ['o-bur', { onHand: 10, freeStore: 10, placeOnHand: null, freePlace: null }],
      ['o-nav', { onHand: 40, freeStore: 40, placeOnHand: null, freePlace: null }],
    ]),
  },
  placed: false,
};

const RESULT: MoveResult = {
  moveId: 'mv-1',
  dryRun: false,
  units: 7,
  costOut: 70,
  costIn: 70,
  unitCost: 10,
  roundingGap: 0,
  fromReturnBatch: 2,
  warehouseId: null,
  from: { id: 'p-old', name: 'هودي قديم' },
  to: { id: 'p-new', name: 'هودي جديد' },
  lines: [{ fromVariantId: 'o-nav', toVariantId: 'n-nav', fromLabel: 'كحلي', toLabel: 'كحلي', quantity: 7 }],
};

const BODY = { toProductId: 'p-new', reason: 'الطلبات الجديدة كلها على YUVA 2', orderNumber: '10042', lines: [{ fromVariantId: 'o-nav', quantity: 7 }] };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request(URL_BASE, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), params);
const key = (k = 'k1') => ({ 'idempotency-key': k });
const get = (qs = '') => GET(new Request(`${URL_BASE}${qs}`), params);

const keys = (set: string[]) => (_user: unknown, k: string) => set.includes(k);

beforeEach(() => {
  vi.clearAllMocks();
  h.ledger.clear();
  h.requireContext.mockResolvedValue(CTX);
  h.requireCompanyTenant.mockResolvedValue({ user: USER, companyId: 'c1' });
  h.can.mockImplementation(keys(['inventory.adjust', 'products.piece_correction']));
  h.maySeeCost.mockReturnValue(true);
  h.logAudit.mockResolvedValue(undefined);
  h.runMove.mockImplementation(async (_db: unknown, _input: unknown, opts?: { dryRun?: boolean }) => ({ ...RESULT, dryRun: opts?.dryRun === true }));
  h.readMovePreview.mockResolvedValue(STATE);
  h.db.product.findMany.mockResolvedValue(PRODUCTS);
  h.storeIsPlaced.mockResolvedValue(false);
  h.warehousesOfStore.mockResolvedValue([{ id: 'w1', name: 'عين ترما' }, { id: 'w2', name: 'مخزن تاني' }]);
  h.warehousesReachedBy.mockImplementation(async (_u: unknown, _c: string, list: { id: string }[]) => list.filter((w) => w.id === 'w1'));
  h.reachesWarehouse.mockResolvedValue(true);
});

const nothingHappened = () => {
  expect(h.runMove).not.toHaveBeenCalled();
  expect(h.logAudit).not.toHaveBeenCalled();
  expect(h.ledger.size).toBe(0);
};

describe('who may move pieces: BOTH keys, checked before anything is read or claimed', () => {
  it.each([
    ['only «تعديل المخزون»', ['inventory.adjust']],
    ['only «تصحيح الألوان بالقطعة»', ['products.piece_correction']],
    ['neither', []],
  ])('%s → 403 on the move, no key claimed, nothing written', async (_name, granted) => {
    h.can.mockImplementation(keys(granted));
    const res = await post(BODY, key());
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'MOVE_FORBIDDEN' });
    nothingHappened();
    expect(h.requireCompanyTenant).not.toHaveBeenCalled();
  });

  it.each([['inventory.adjust'], ['products.piece_correction']])('a rehearsal is refused to who lacks %s too (it runs the very writes)', async (missing) => {
    h.can.mockImplementation((_u: unknown, k: string) => k !== missing);
    expect((await post({ ...BODY, dryRun: true })).status).toBe(403);
    nothingHappened();
  });

  it('the preview is refused to them too, and reads nothing', async () => {
    h.can.mockImplementation(keys(['inventory.adjust']));
    const res = await get('?to=p-new');
    expect(res.status).toBe(403);
    expect(h.db.product.findMany).not.toHaveBeenCalled();
    expect(h.readMovePreview).not.toHaveBeenCalled();
  });

  it('a person with both keys is let in', async () => {
    expect((await post(BODY, key())).status).toBe(201);
    expect(h.can).toHaveBeenCalledWith(USER, 'inventory.adjust');
    expect(h.can).toHaveBeenCalledWith(USER, 'products.piece_correction');
  });
});

describe('a real move', () => {
  it('needs an Idempotency-Key: without one it is refused before the move runs', async () => {
    const res = await post(BODY);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    nothingHappened();
    expect((await post(BODY, { 'idempotency-key': '   ' })).status).toBe(400);
    nothingHappened();
  });

  it('runs the move once with the caller’s own company, store, person, country unit, product and lines — 201', async () => {
    const res = await post(BODY, key());
    expect(res.status).toBe(201);
    expect(h.runMove).toHaveBeenCalledTimes(1);
    const [client, input, opts] = h.runMove.mock.calls[0];
    expect(client).toBe(h.db);
    expect(opts).toEqual({ dryRun: false });
    expect(input).toMatchObject({
      companyId: 'c1',
      storeId: 's1',
      userId: 'u1',
      minorUnit: 2,
      fromProductId: 'p-old',
      toProductId: 'p-new',
      warehouseId: null,
      reason: 'الطلبات الجديدة كلها على YUVA 2',
      orderNumber: '10042',
      lines: [{ fromVariantId: 'o-nav', toVariantId: null, quantity: 7 }],
    });
    expect(Object.keys(input).sort()).toEqual(
      ['companyId', 'storeId', 'userId', 'minorUnit', 'fromProductId', 'toProductId', 'warehouseId', 'reason', 'orderNumber', 'lines', 'mayUse'].sort()
    );
  });

  it('a body can never name the company, the store or the person: they come from the session (extra keys are dropped)', async () => {
    await post({ ...BODY, companyId: 'other', storeId: 'other', userId: 'other', minorUnit: 9 }, key());
    expect(h.runMove.mock.calls[0][1]).toMatchObject({ companyId: 'c1', storeId: 's1', userId: 'u1', minorUnit: 2 });
  });

  it('`mayUse` is the session’s own reach on warehouses', async () => {
    await post({ ...BODY, warehouseId: 'w1' }, key());
    const { mayUse, warehouseId } = h.runMove.mock.calls[0][1];
    expect(warehouseId).toBe('w1');
    h.reachesWarehouse.mockResolvedValueOnce(false);
    expect(await mayUse({ id: 'w9' })).toBe(false);
    expect(h.reachesWarehouse).toHaveBeenCalledWith(USER, 'c1', { id: 'w9' });
  });

  it('the answer: the move’s id, units, lines, and the cost — with the audit row written AFTER the move', async () => {
    const res = await post(BODY, key());
    expect(await res.json()).toEqual({
      moveId: 'mv-1',
      dryRun: false,
      units: 7,
      fromReturnBatch: 2,
      warehouseId: null,
      from: RESULT.from,
      to: RESULT.to,
      lines: RESULT.lines,
      costOut: 70,
      costIn: 70,
      unitCost: 10,
      roundingGap: 0,
    });
    expect(h.logAudit).toHaveBeenCalledTimes(1);
    expect(h.logAudit.mock.invocationCallOrder[0]).toBeGreaterThan(h.runMove.mock.invocationCallOrder[0]);
    expect(h.logAudit.mock.calls[0][0]).toMatchObject({
      companyId: 'c1',
      userId: 'u1',
      action: 'PRODUCT_PIECES_MOVED',
      entity: 'Product',
      entityId: 'p-old',
      newData: { moveId: 'mv-1', toProductId: 'p-new', warehouseId: null, orderNumber: '10042', reason: 'الطلبات الجديدة كلها على YUVA 2', units: 7, lines: [{ fromVariantId: 'o-nav', toVariantId: 'n-nav', quantity: 7 }] },
    });
  });

  it('the audit row holds NO money (and no names): only ids, numbers and the owner’s reason', async () => {
    await post(BODY, key());
    const text = JSON.stringify(h.logAudit.mock.calls[0][0]);
    for (const word of ['cost', 'Cost', 'price', 'Price', 'تكلفة', 'phone', 'address', 'هودي']) expect(text).not.toContain(word);
  });

  it('cost figures reach only who may see cost — and are ABSENT, not zero, for the rest', async () => {
    h.maySeeCost.mockReturnValue(false);
    const body = await (await post(BODY, key('k2'))).json();
    for (const field of ['costOut', 'costIn', 'unitCost', 'roundingGap']) expect(body).not.toHaveProperty(field);
    expect(body).toMatchObject({ units: 7, moveId: 'mv-1' });
    h.maySeeCost.mockReturnValue(true);
    expect(await (await post({ ...BODY, reason: 'سبب تاني للنقل' }, key('k3'))).json()).toMatchObject({ costOut: 70, unitCost: 10 });
  });

  describe('the same press twice is ONE move', () => {
    it('same key, same body: the first answer comes back marked as a replay — the move, the audit row and the claim happen once', async () => {
      const first = await post(BODY, key('same'));
      const again = await post(BODY, key('same'));
      expect(h.runMove).toHaveBeenCalledTimes(1);
      expect(h.logAudit).toHaveBeenCalledTimes(1);
      expect(first.status).toBe(201); // «I made it»…
      expect(again.status).toBe(200); // …and «it was already made» (the ledger turns a replayed 201 into a 200 on purpose)
      expect(await again.json()).toEqual(await first.json());
      expect(again.headers.get(REPLAY_HEADER)).toBe('true');
      expect(first.headers.get(REPLAY_HEADER)).toBeNull();
      expect([...h.ledger.keys()]).toEqual(['c1|app:u1:same']); // per person inside the company
    });

    it('same key, a different body: refused, never answered with the first move', async () => {
      await post(BODY, key('same'));
      const res = await post({ ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: 8 }] }, key('same'));
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
      expect(h.runMove).toHaveBeenCalledTimes(1);
    });

    it('a different key is a different move', async () => {
      await post(BODY, key('a'));
      await post(BODY, key('b'));
      expect(h.runMove).toHaveBeenCalledTimes(2);
    });
  });

  describe('a refused move is not a move: no claim is kept, no audit row, and the sentence is the refusal’s own', () => {
    it('the move’s refusal — status, sentence, code and the numbers', async () => {
      h.runMove.mockRejectedValueOnce(new MoveRefused('NOT_ENOUGH_FREE', 'المتاح من «كحلي» 3 بس', 409, { available: 3, wanted: 7 }));
      const res = await post(BODY, key('r1'));
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ available: 3, wanted: 7, error: 'المتاح من «كحلي» 3 بس', errorAr: 'المتاح من «كحلي» 3 بس', code: 'NOT_ENOUGH_FREE' });
      expect(h.logAudit).not.toHaveBeenCalled();
      expect(h.ledger.size).toBe(0);
      // the corrected retry under the same key is a new attempt and goes through
      expect((await post({ ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: 3 }] }, key('r1'))).status).toBe(201);
      expect(h.runMove).toHaveBeenCalledTimes(2);
    });

    it('the warehouse’s refusal comes out as itself', async () => {
      h.runMove.mockRejectedValueOnce(new IntakePlaceRefused('WAREHOUSE_COUNTING', 'المخزن عليه جرد مفتوح', 409));
      const res = await post({ ...BODY, warehouseId: 'w1' }, key('r2'));
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: 'WAREHOUSE_COUNTING' });
      expect(h.logAudit).not.toHaveBeenCalled();
    });

    it('anything else is NOT disguised: it crashes into the generic error (500), and the claim is released', async () => {
      h.runMove.mockRejectedValueOnce(new Error('connection lost'));
      const res = await post(BODY, key('r3'));
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'UNEXPECTED: connection lost' });
      expect(h.ledger.size).toBe(0);
      expect(h.logAudit).not.toHaveBeenCalled();
    });
  });
});

describe('a rehearsal (dryRun)', () => {
  it('needs no key, claims nothing, writes no audit row — and says `dryRun: true` with the cost', async () => {
    const res = await post({ ...BODY, dryRun: true });
    expect(res.status).toBe(200);
    const [, input, opts] = h.runMove.mock.calls[0];
    expect(opts).toEqual({ dryRun: true });
    expect(input).toMatchObject({ fromProductId: 'p-old', toProductId: 'p-new' });
    expect(await res.json()).toMatchObject({ dryRun: true, units: 7, costOut: 70, unitCost: 10 });
    expect(h.logAudit).not.toHaveBeenCalled();
    expect(h.ledger.size).toBe(0);
    expect(h.requireCompanyTenant).not.toHaveBeenCalled();
  });

  it('is told no cost when the person may not see cost', async () => {
    h.maySeeCost.mockReturnValue(false);
    const body = await (await post({ ...BODY, dryRun: true })).json();
    for (const field of ['costOut', 'costIn', 'unitCost', 'roundingGap']) expect(body).not.toHaveProperty(field);
  });

  it('is refused like the real move (same code, same sentence)', async () => {
    h.runMove.mockRejectedValueOnce(new MoveRefused('NO_COUNTERPART', 'ما في مقابل لـ«رمادي»', 409));
    const res = await post({ ...BODY, dryRun: true });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'NO_COUNTERPART' });
  });

  it('only a literal `true` is a rehearsal: "true", 1 or "yes" takes the REAL-move path (the key is asked first) and the schema then refuses it', async () => {
    for (const dryRun of ['true', 1, 'yes']) {
      // no key: the door took it for a real move — a rehearsal is never asked for one (loosening the peek would answer INVALID here)
      const noKey = await post({ ...BODY, dryRun });
      expect(noKey.status).toBe(400);
      expect(await noKey.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
      // with a key: the schema refuses a non-boolean outright, and nothing is claimed or run
      const keyed = await post({ ...BODY, dryRun }, key('lt'));
      expect(keyed.status).toBe(400);
      expect(await keyed.json()).toMatchObject({ code: 'INVALID' });
    }
    expect(h.runMove).not.toHaveBeenCalled();
    expect(h.ledger.size).toBe(0);
  });
});

describe('the body is checked before anything runs', () => {
  const bad: [string, unknown][] = [
    ['no target product', { ...BODY, toProductId: '' }],
    ['no reason', { ...BODY, reason: '' }],
    ['a reason of two characters', { ...BODY, reason: 'ab' }],
    ['a reason over 300 characters', { ...BODY, reason: 'x'.repeat(301) }],
    ['no lines', { ...BODY, lines: [] }],
    ['61 lines', { ...BODY, lines: Array.from({ length: 61 }, () => ({ fromVariantId: 'o-nav', quantity: 1 })) }],
    ['a quantity of zero', { ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: 0 }] }],
    ['a negative quantity', { ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: -2 }] }],
    ['a fractional quantity', { ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: 1.5 }] }],
    ['a quantity as text', { ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: '7' }] }],
    ['a quantity over the ceiling', { ...BODY, lines: [{ fromVariantId: 'o-nav', quantity: 100_001 }] }],
    ['a body that is not an object', [1, 2, 3]],
  ];
  it.each(bad)('%s → 400 INVALID, nothing claimed or run (real move and rehearsal alike)', async (_name, body) => {
    const real = await post(body, key('bad'));
    expect(real.status).toBe(400);
    expect(await real.json()).toMatchObject({ code: 'INVALID' });
    expect(h.runMove).not.toHaveBeenCalled();
    expect(h.ledger.size).toBe(0); // a refused body keeps no claim
    // the rehearsal asks for no key — except an array, which is no object to carry `dryRun`: it takes the real path, so it brings one
    const dry = Array.isArray(body) ? await post(body, key('bad-arr')) : await post({ ...(body as object), dryRun: true });
    expect(dry.status).toBe(400);
    expect(await dry.json()).toMatchObject({ code: 'INVALID' });
    expect(h.runMove).not.toHaveBeenCalled();
  });

  it('a body that is not JSON at all is refused the same way (the key is released)', async () => {
    const res = await post('not json', key('nj'));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'INVALID' });
    expect(h.ledger.size).toBe(0);
  });

  it('a reason with spaces around it is trimmed, one that is only spaces is refused', async () => {
    expect((await post({ ...BODY, reason: '   ab   ' }, key('t1'))).status).toBe(400);
    await post({ ...BODY, reason: '   السبب كامل   ' }, key('t2'));
    expect(h.runMove.mock.calls[0][1].reason).toBe('السبب كامل');
  });
});

describe('the preview (GET) — what can move, written nowhere, no cost told', () => {
  it('without a target: the other products of the store (never itself, never an archived one) and the store’s shape', async () => {
    const body = await (await get()).json();
    expect(body).toMatchObject({ placed: false, warehouses: [], from: { id: 'p-old', name: 'هودي قديم', hasOptions: true }, preview: null });
    expect(body.candidates).toEqual([
      { id: 'p-new', name: 'هودي جديد', hasOptions: true },
      { id: 'p-plain', name: 'كوب', hasOptions: false },
    ]);
    expect(h.readMovePreview).not.toHaveBeenCalled();
    // the store's products minus the archived ones — asked of the database, not filtered after reading every product of the store
    expect(h.db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 'c1', storeId: 's1', OR: [{ id: 'p-old' }, { status: { not: 'ARCHIVED' } }] } }));
  });

  it('with a target: each colour’s FREE pieces, the counterpart the move would use (by ids), and the product’s free pieces', async () => {
    const res = await get('?to=p-new');
    expect(res.status).toBe(200);
    const { preview, ...rest } = await res.json();
    // only the two products it names are read, and the list of candidates is not sent again (the dialog keeps the first call's)
    expect(h.db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 'c1', storeId: 's1', id: { in: ['p-old', 'p-new'] } } }));
    expect(rest).not.toHaveProperty('candidates');
    expect(rest).toMatchObject({ placed: false, from: { id: 'p-old' } });
    expect(h.readMovePreview).toHaveBeenCalledWith(h.db, { companyId: 'c1', storeId: 's1', fromProductId: 'p-old', toProductId: 'p-new', placeId: null });
    expect(preview).toMatchObject({ to: { id: 'p-new', hasOptions: true }, compatible: true, warehouseId: null, free: 50 });
    expect(preview.variants).toEqual([
      { id: 'o-bur', label: 'خمري', status: 'ACTIVE', onHand: 10, free: 10, suggestedToVariantId: 'n-bur' },
      { id: 'o-nav', label: 'كحلي', status: 'ACTIVE', onHand: 40, free: 40, suggestedToVariantId: 'n-nav' },
    ]);
    expect(preview.toVariants.map((v: { id: string }) => v.id)).toEqual(['n-bur', 'n-nav']);
  });

  it('a negative free figure is shown as 0, never negative', async () => {
    h.readMovePreview.mockResolvedValueOnce({ ...STATE, frees: { ...STATE.frees, productStore: -4, variants: new Map([['o-bur', { onHand: 10, freeStore: -3, placeOnHand: null, freePlace: null }]]) } });
    const { preview } = await (await get('?to=p-new')).json();
    expect(preview.free).toBe(0);
    expect(preview.variants.find((v: { id: string }) => v.id === 'o-bur').free).toBe(0);
    expect(preview.variants.find((v: { id: string }) => v.id === 'o-nav').free).toBe(0); // no answer = nothing free
  });

  it('says so when the two products cannot exchange pieces (options on one side only)', async () => {
    h.readMovePreview.mockResolvedValueOnce({ ...STATE, to: PRODUCTS[2], toVariants: [] });
    const { preview } = await (await get('?to=p-plain')).json();
    expect(preview).toMatchObject({ compatible: false });
  });

  it('tells no cost, no price and no money of any kind', async () => {
    const text = JSON.stringify(await (await get('?to=p-new')).json());
    for (const word of ['cost', 'Cost', 'price', 'Price']) expect(text).not.toContain(word);
  });

  it('writes nothing: no move, no audit row, no claim — and it reads through the snapshot reader, never the move’s locks', async () => {
    await get('?to=p-new');
    nothingHappened();
    expect(h.readMovePreview).toHaveBeenCalledTimes(1);
    expect(h.runMove).not.toHaveBeenCalled();
  });

  it('an unknown source is 404; an archived one is 409; an unknown, archived or same-as-source target is 404', async () => {
    h.db.product.findMany.mockResolvedValueOnce(PRODUCTS.slice(1));
    expect((await get()).status).toBe(404);
    h.db.product.findMany.mockResolvedValueOnce([{ ...PRODUCTS[0], status: 'ARCHIVED' }, ...PRODUCTS.slice(1)]);
    expect((await get()).status).toBe(409);
    expect((await get('?to=nope')).status).toBe(404);
    expect((await get('?to=p-gone')).status).toBe(404);
    expect((await get('?to=p-old')).status).toBe(404);
    expect(h.readMovePreview).not.toHaveBeenCalled();
  });

  describe('a store placed in warehouses', () => {
    beforeEach(() => h.storeIsPlaced.mockResolvedValue(true));

    it('lists only the warehouses the person reaches, and asks for one before reading any figure', async () => {
      const body = await (await get('?to=p-new')).json();
      expect(body).toMatchObject({ placed: true, warehouses: [{ id: 'w1', name: 'عين ترما' }], preview: null, needsWarehouse: true });
      expect(h.readMovePreview).not.toHaveBeenCalled();
    });

    it('a warehouse the person does not reach is refused (403), and nothing is read', async () => {
      const res = await get('?to=p-new&warehouse=w2');
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'WAREHOUSE_NOT_REACHED' });
      expect(h.readMovePreview).not.toHaveBeenCalled();
    });

    it('a warehouse she reaches: the figures are read for THAT warehouse, and the answer says which', async () => {
      h.readMovePreview.mockResolvedValueOnce({ ...STATE, placed: true, frees: { ...STATE.frees, productStore: 50, productPlace: 12 } });
      const { preview } = await (await get('?to=p-new&warehouse=w1')).json();
      expect(h.readMovePreview).toHaveBeenCalledWith(h.db, expect.objectContaining({ placeId: 'w1' }));
      expect(preview).toMatchObject({ warehouseId: 'w1', free: 12 }); // the least of the store's and the warehouse's
    });
  });

  it('a refusal of the reads comes out as its own sentence; anything else is the generic error', async () => {
    h.readMovePreview.mockRejectedValueOnce(new MoveRefused('PRODUCT_NOT_FOUND', 'المنتج غير موجود بهالمتجر.', 404));
    expect((await get('?to=p-new')).status).toBe(404);
    h.readMovePreview.mockRejectedValueOnce(new Error('boom'));
    expect((await get('?to=p-new')).status).toBe(500);
  });
});
