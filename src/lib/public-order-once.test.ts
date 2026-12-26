import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ONE PRESS OF «اطلب» IS ONE ORDER, ALSO WHEN ITS ANSWER WAS LOST (A-104, F-32; the owner's ruling D-26 أ, 26/12).
 *
 * The ledger is the real one in shape: a unique `(companyId, key)`, so a second claim of the same key is refused by the "database", not
 * by a read. `createPublicOrder` is a counter — what these tests hold is that a repeat of the same press reaches it ONCE and is
 * answered with the first answer, and that every other case is today's door.
 */

type Row = { companyId: string; key: string; requestHash: string; status: number; response: string };

const { ledger, db, createPublicOrder } = vi.hoisted(() => {
  const ledger: Row[] = [];
  const db = {
    idempotencyRecord: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        if (ledger.some((r) => r.companyId === data.companyId && r.key === data.key)) {
          const { Prisma } = await import('@prisma/client');
          throw new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' });
        }
        ledger.push({ ...data });
        return data;
      }),
      findUnique: vi.fn(async ({ where }: { where: { companyId_key: { companyId: string; key: string } } }) =>
        ledger.find((r) => r.companyId === where.companyId_key.companyId && r.key === where.companyId_key.key) ?? null
      ),
      update: vi.fn(async ({ where, data }: { where: { companyId_key: { companyId: string; key: string } }; data: Partial<Row> }) => {
        const row = ledger.find((r) => r.companyId === where.companyId_key.companyId && r.key === where.companyId_key.key)!;
        Object.assign(row, data);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: { where: { companyId: string; key: string; status: number } }) => {
        for (let i = ledger.length - 1; i >= 0; i--) {
          const r = ledger[i];
          if (r.companyId === where.companyId && r.key === where.key && r.status === where.status) ledger.splice(i, 1);
        }
        return { count: 0 };
      }),
    },
  };
  return { ledger, db, createPublicOrder: vi.fn() };
});

vi.mock('./db', () => ({ db, default: db }));
vi.mock('./public-order', () => ({ createPublicOrder: (...a: unknown[]) => createPublicOrder(...a) }));

import { createPublicOrderOnce, publicOrderKeyOf } from './public-order-once';
import type { SellingSurface } from './public-order';

const surface = (scope = 'lp:lp1') => ({ companyId: 'c1', dedupeScope: scope }) as unknown as SellingSurface;
const FORM = { full_name: 'زبون تجريبي', phone: '0790000001', address: 'شارع تجريبي', city: 'عمّان' };
const KEY = '5b1c1d0e-6a8f-4f7b-9d3e-0c2a7e6f1a11';
const SAVED = { success: true, orderNumber: 'JO1-2026-0001', total: 12, currency: 'JOD' };

beforeEach(() => {
  vi.clearAllMocks();
  ledger.length = 0;
  createPublicOrder.mockResolvedValue({ ok: true, body: { ...SAVED } });
});

describe('the same press, sent twice', () => {
  it('makes ONE order and answers the repeat with the first answer — the same order number and amount', async () => {
    const first = await createPublicOrderOnce(surface(), FORM, KEY);
    const second = await createPublicOrderOnce(surface(), FORM, KEY);
    expect(createPublicOrder).toHaveBeenCalledTimes(1);
    expect(first).toEqual({ ok: true, body: SAVED });
    expect(second).toEqual({ ok: true, body: SAVED });
    expect(ledger).toHaveLength(1);
    expect(ledger[0].key).toBe(`pub:lp:lp1:${KEY}`);
  });

  it('the repeat does not meet the five-minute guard of the order engine — it never reaches it', async () => {
    await createPublicOrderOnce(surface(), FORM, KEY);
    createPublicOrder.mockResolvedValue({ ok: false, status: 429, body: { error: 'تم استلام طلبك بالفعل' } });
    const again = await createPublicOrderOnce(surface(), FORM, KEY);
    expect(again.ok).toBe(true);
    expect(createPublicOrder).toHaveBeenCalledTimes(1);
  });
});

describe('what keeps today’s door', () => {
  it('NEGATIVE: no key, or a key of another shape, is today’s door — no ledger row, every press is the engine’s', async () => {
    await createPublicOrderOnce(surface(), FORM, null);
    await createPublicOrderOnce(surface(), FORM, null);
    expect(createPublicOrder).toHaveBeenCalledTimes(2);
    expect(db.idempotencyRecord.create).not.toHaveBeenCalled();
    const header = (v: string | null) => publicOrderKeyOf(new Request('http://x', { headers: v === null ? {} : { 'idempotency-key': v } }));
    expect([header(null), header(''), header('short'), header('has spaces in it!'), header('x'.repeat(121))]).toEqual([null, null, null, null, null]);
    expect(header(KEY)).toBe(KEY);
  });

  it('NEGATIVE: a refusal is not kept — the key is given back, and the corrected retry is a real try', async () => {
    createPublicOrder.mockResolvedValueOnce({ ok: false, status: 400, body: { error: 'رقم الهاتف غير صحيح' } });
    const refused = await createPublicOrderOnce(surface(), { ...FORM, phone: '1' }, KEY);
    expect(refused.ok).toBe(false);
    expect(ledger).toHaveLength(0);
    const retried = await createPublicOrderOnce(surface(), { ...FORM, phone: '0790000001' }, KEY);
    expect(retried.ok).toBe(true);
    expect(createPublicOrder).toHaveBeenCalledTimes(2);
  });

  it('NEGATIVE: an engine that throws gives the key back (a retry is not stuck on «لسا عم ينحفظ»)', async () => {
    createPublicOrder.mockRejectedValueOnce(new Error('db down'));
    await expect(createPublicOrderOnce(surface(), FORM, KEY)).rejects.toThrow('db down');
    expect(ledger).toHaveLength(0);
    expect((await createPublicOrderOnce(surface(), FORM, KEY)).ok).toBe(true);
  });

  it('NEGATIVE: the same key with ANOTHER form is a new press, never a refusal and never the first order’s answer', async () => {
    await createPublicOrderOnce(surface(), FORM, KEY);
    createPublicOrder.mockResolvedValueOnce({ ok: true, body: { ...SAVED, orderNumber: 'JO1-2026-0002' } });
    const other = await createPublicOrderOnce(surface(), { ...FORM, address: 'عنوان آخر' }, KEY);
    expect(other).toEqual({ ok: true, body: { ...SAVED, orderNumber: 'JO1-2026-0002' } });
    expect(createPublicOrder).toHaveBeenCalledTimes(2);
  });

  it('a press still being written answers 409 «لسا عم ينحفظ» — never a second order', async () => {
    let release!: () => void;
    createPublicOrder.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ ok: true, body: { ...SAVED } }); }));
    const firstPress = createPublicOrderOnce(surface(), FORM, KEY);
    await vi.waitFor(() => expect(ledger).toHaveLength(1));
    const second = await createPublicOrderOnce(surface(), FORM, KEY);
    expect(second).toMatchObject({ ok: false, status: 409 });
    expect(createPublicOrder).toHaveBeenCalledTimes(1);
    release();
    expect((await firstPress).ok).toBe(true);
  });

  it('a key of one door never answers another door’s order', async () => {
    await createPublicOrderOnce(surface('lp:lp1'), FORM, KEY);
    createPublicOrder.mockResolvedValueOnce({ ok: true, body: { ...SAVED, orderNumber: 'JO1-2026-0009' } });
    const other = await createPublicOrderOnce(surface('store-cart:s1'), FORM, KEY);
    expect(other).toEqual({ ok: true, body: { ...SAVED, orderNumber: 'JO1-2026-0009' } });
    expect(ledger.map((r) => r.key).sort()).toEqual([`pub:lp:lp1:${KEY}`, `pub:store-cart:s1:${KEY}`]);
  });

  it('the answer is saved for the customer even when keeping it fails — and the claim stays (the retry meets «لسا عم ينحفظ», not a twin)', async () => {
    db.idempotencyRecord.update.mockRejectedValueOnce(new Error('x')).mockRejectedValueOnce(new Error('x'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const first = await createPublicOrderOnce(surface(), FORM, KEY);
    expect(first).toEqual({ ok: true, body: SAVED });
    const retry = await createPublicOrderOnce(surface(), FORM, KEY);
    expect(retry).toMatchObject({ ok: false, status: 409 });
    expect(createPublicOrder).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
