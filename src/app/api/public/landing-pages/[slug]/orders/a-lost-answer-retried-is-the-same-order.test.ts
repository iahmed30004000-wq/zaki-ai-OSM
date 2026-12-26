import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A-104 AT THE DOORS (F-32; D-26 أ): the landing-page door hands the form's `Idempotency-Key` to the one-press ledger, and every public
 * order door of `src/app/api/public` goes through it — none calls the order engine bare.
 */

const { ledger, db, createPublicOrder } = vi.hoisted(() => {
  const ledger: { companyId: string; key: string; requestHash: string; status: number; response: string }[] = [];
  const db = {
    landingPage: { findFirst: vi.fn() },
    idempotencyRecord: {
      create: vi.fn(async ({ data }: { data: (typeof ledger)[number] }) => {
        if (ledger.some((r) => r.key === data.key)) {
          const { Prisma } = await import('@prisma/client');
          throw new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' });
        }
        ledger.push({ ...data });
      }),
      findUnique: vi.fn(async ({ where }: { where: { companyId_key: { key: string } } }) => ledger.find((r) => r.key === where.companyId_key.key) ?? null),
      update: vi.fn(async ({ where, data }: { where: { companyId_key: { key: string } }; data: object }) => Object.assign(ledger.find((r) => r.key === where.companyId_key.key)!, data)),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
  };
  return { ledger, db, createPublicOrder: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/campaigns-server', () => ({ resolveCampaign: async () => null }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true }), getClientIp: () => '10.0.0.9', releaseRateLimit: () => {}, UNKNOWN_IP: 'local' }));
vi.mock('@/lib/public-order', () => ({ createPublicOrder: (...a: unknown[]) => createPublicOrder(...a) }));

import { OPTIONS, POST } from './route';

const PAGE = {
  id: 'lp1', companyId: 'c1', storeId: 's1', productId: 'p1', name: 'صفحة تجريبية', slug: 'demo', isPublished: true,
  company: { id: 'c1' },
  product: { id: 'p1', basePrice: 12, name: 'كريم تجريبي', image: null, status: 'ACTIVE' },
  store: { id: 's1', status: 'ACTIVE', countryId: 'co1', orderPrefix: 'JO1', theme: null, country: { code: 'JO', currencyCode: 'JOD', orderPrefix: 'JO', minorUnit: 3 } },
};
const press = (headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost/api/public/landing-pages/demo/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ full_name: 'زبون تجريبي', phone: '0790000001', address: 'شارع تجريبي 5', city: 'عمّان' }),
    }),
    { params: Promise.resolve({ slug: 'demo' }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  ledger.length = 0;
  db.landingPage.findFirst.mockResolvedValue(PAGE);
  createPublicOrder.mockResolvedValue({ ok: true, body: { success: true, orderNumber: 'JO1-2026-0001', total: 12 } });
});

describe('the landing-page door', () => {
  it('a press repeated with the same key is ONE order, and the repeat is answered with its number — a 200, not a red error', async () => {
    const key = { 'Idempotency-Key': '5b1c1d0e-6a8f-4f7b-9d3e-0c2a7e6f1a11' };
    const first = await press(key);
    const second = await press(key);
    expect(createPublicOrder).toHaveBeenCalledTimes(1);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await second.json()).orderNumber).toBe('JO1-2026-0001');
  });

  it('NEGATIVE: with no key the door is today’s door — every press reaches the engine', async () => {
    await press();
    await press();
    expect(createPublicOrder).toHaveBeenCalledTimes(2);
    expect(db.idempotencyRecord.create).not.toHaveBeenCalled();
  });

  it('a browser page on another origin may send the key (the preflight allows the header)', () => {
    expect(OPTIONS().headers.get('Access-Control-Allow-Headers')).toContain('Idempotency-Key');
  });
});

describe('every public order door', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /route\.ts$/.test(n) ? [p] : [];
    });
  const doors = files(join(process.cwd(), 'src/app/api/public')).filter((p) => /createPublicOrder(Once)?\(/.test(readFileSync(p, "utf8")));

  it('finds the three doors (a sweep over nothing proves nothing)', () => {
    expect(doors.length).toBe(3);
  });

  it.each(doors.map((d) => [d.replace(process.cwd() + '/', ''), d]))('%s asks the ledger, never the engine bare', (_name, file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).toContain('createPublicOrderOnce(surface, raw, publicOrderKeyOf(req))');
    expect(src).not.toMatch(/[^e]createPublicOrder\(/);
    expect(src).toContain('Idempotency-Key');
  });
});
