import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE PARTNERS DOORS, MONEY MODE OFF OR SHADOW — TODAY'S DOORS, PINNED (S31 golden)
 *
 * While a country's money mode is not ON (missing, OFF, SHADOW, garbage, unreadable) every partners door answers exactly what it answered before S31: the same keys, the same rows, no
 * `movedToErp` marker anywhere, no ERP address read. Written before the money-mode branch existed; it must keep passing with it. (The doors' own behaviour is pinned by their older tests.)
 * ═════════════════════════════════════════════════════════════════
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const settings = new Map<string, string>();
  const partners: Row[] = [];
  const db = {
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (settings.has(where.key) ? { value: settings.get(where.key) } : null)) },
    partner: {
      findMany: vi.fn(async () => partners.map((p) => ({ ...p }))),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => ({ ...partners.find((p) => p.id === where.id), ...data })),
      create: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return { settings, partners, db, logAudit: vi.fn(), requireContext: vi.fn(), partnerStatement: vi.fn() };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, hasFullAccess: () => true }));
vi.mock('@/lib/partner-statement', () => ({ partnerStatement: (...a: unknown[]) => h.partnerStatement(...a) }));

import { GET, PUT } from './route';
import { GET as STATEMENT } from './statement/route';

const P1 = '11111111-1111-4111-8111-111111111111';
const MODES = [
  ['no row', null],
  ['OFF', '{"mode":"OFF"}'],
  ['SHADOW', '{"mode":"SHADOW"}'],
  ['garbage', 'not json'],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.clear();
  h.partners.length = 0;
  h.partners.push({ id: P1, companyId: 'c1', name: 'شريك أ', sharePercent: 100, isActive: true, sortOrder: 0 });
  h.requireContext.mockResolvedValue({
    user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.partnerStatement.mockResolvedValue({ currency: 'JOD', rows: [] });
});

for (const [label, row] of MODES) {
  describe(`mode: ${label}`, () => {
    beforeEach(() => {
      if (row !== null) h.settings.set('erp.money.mode:k1', row);
    });

    it('GET the list: today’s two keys', async () => {
      const body = await (await GET()).json();
      expect(Object.keys(body).sort()).toEqual(['partners', 'sharesTotal']);
    });

    it('PUT the list: saved as today, one audit row', async () => {
      const res = await PUT(new Request('http://x.test/api/finance/partners', { method: 'PUT', body: JSON.stringify({ partners: [{ id: P1, name: 'شريك أ', sharePercent: 100, isActive: true }] }) }));
      expect(res.status).toBe(200);
      expect(h.db.partner.update).toHaveBeenCalledTimes(1);
      expect(h.logAudit).toHaveBeenCalledTimes(1);
      expect(Object.keys(await res.json()).sort()).toEqual(['partners', 'sharesTotal']);
    });

    it('GET the statement: what partnerStatement said, nothing added', async () => {
      expect(await (await STATEMENT()).json()).toEqual({ currency: 'JOD', rows: [] });
    });
  });
}
