import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE PARTNERS CARD LEAVES THE ORDER SYSTEM (S31) — for a country whose money mode is ON, every WRITE on the partners doors answers 409 `MOVED_TO_ERP` (a sentence, the banner words, the ERP link
 * when one is saved), BEFORE the body is read and with nothing written; every READ keeps answering what it answered and only adds `movedToErp`, so the profit screen's figures do not break.
 * OFF and SHADOW are today's doors (pinned by `the-partners-doors-are-todays-while-the-money-mode-is-off.golden.test.ts` and the older tests of each door).
 * ═════════════════════════════════════════════════════════════════
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const settings = new Map<string, string>();
  const db = {
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (settings.has(where.key) ? { value: settings.get(where.key) } : null)) },
    partner: { findMany: vi.fn(async () => [{ id: 'p1', companyId: 'c1', name: 'شريك أ', sharePercent: 100, isActive: true, sortOrder: 0 }]), update: vi.fn(), create: vi.fn() },
    wallet: { findFirst: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return {
    settings, db, site: { value: null as string | null }, logAudit: vi.fn(), requireContext: vi.fn(),
    partnerStatement: vi.fn(), applyBackfill: vi.fn(), editBackfilled: vi.fn(), planBackfill: vi.fn(), saveStanding: vi.fn(), withdrawalsBook: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined, hasFullAccess: () => true }));
vi.mock('@/lib/integration-settings', () => ({ getSiteSetting: async (key: string) => (key === 'ERP_BASE_URL' ? h.site.value : null) }));
vi.mock('@/lib/partner-statement', () => ({ partnerStatement: (...a: unknown[]) => h.partnerStatement(...a) }));
vi.mock('@/lib/draw-backfill', () => ({
  BACKFILL_SOURCE: 'x', planBackfill: (...a: unknown[]) => h.planBackfill(...a), applyBackfill: (...a: unknown[]) => h.applyBackfill(...a), editBackfilled: (...a: unknown[]) => h.editBackfilled(...a),
}));
vi.mock('@/lib/partner-withdrawals', async (orig) => ({
  ...(await orig<typeof import('@/lib/partner-withdrawals')>()),
  saveStanding: (...a: unknown[]) => h.saveStanding(...a),
  withdrawalsBook: (...a: unknown[]) => h.withdrawalsBook(...a),
}));

import { GET as listGet, PUT as listPut } from './route';
import { GET as statementGet } from './statement/route';
import { POST as drawPost } from './draws/route';
import { GET as backfillGet, PATCH as backfillPatch, POST as backfillPost } from './draws/backfill/route';
import { GET as withdrawalsGet, PUT as withdrawalsPut } from './withdrawals/route';

const unread = () => ({ json: vi.fn(), url: 'http://x.test/api' }) as unknown as Request;
const answer = async (r: Response) => ({ status: r.status, body: (await r.json()) as Row });

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.clear();
  h.site.value = null;
  h.requireContext.mockResolvedValue({
    user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' },
  });
  h.partnerStatement.mockResolvedValue({ currency: 'JOD', lines: [] });
  h.planBackfill.mockResolvedValue({ rows: [] });
  h.withdrawalsBook.mockResolvedValue({ rows: [] });
});

describe('ON — every WRITE is refused with MOVED_TO_ERP before the body is read, and nothing is written', () => {
  beforeEach(() => h.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));

  const writes: [string, () => Promise<Response>][] = [
    ['PUT the list', () => listPut(unread())],
    ['POST a draw', () => drawPost(unread())],
    ['POST the backfill', () => backfillPost(unread())],
    ['PATCH a backfilled equivalent', () => backfillPatch(unread())],
    ['PUT the standing amounts', () => withdrawalsPut(unread())],
  ];
  for (const [label, call] of writes) {
    it(`${label}: 409, the code, the sentence, no body read`, async () => {
      const req = unread();
      void req;
      const { status, body } = await answer(await call());
      expect(status).toBe(409);
      expect(body.code).toBe('MOVED_TO_ERP');
      expect(body.error).toContain('للإدارة العامة');
      expect(body.movedToErp).toMatchObject({ code: 'MOVED_TO_ERP', banner: 'انتقلت للإدارة العامة', linkText: expect.any(String), link: null });
      expect(h.db.partner.update).not.toHaveBeenCalled();
      expect(h.db.partner.create).not.toHaveBeenCalled();
      expect(h.db.$transaction).not.toHaveBeenCalled();
      expect(h.db.wallet.findFirst).not.toHaveBeenCalled();
      expect(h.applyBackfill).not.toHaveBeenCalled();
      expect(h.editBackfilled).not.toHaveBeenCalled();
      expect(h.saveStanding).not.toHaveBeenCalled();
      expect(h.logAudit).not.toHaveBeenCalled();
    });
  }

  it('the body of a refused write is never read', async () => {
    const req = unread();
    await listPut(req);
    await drawPost(req);
    await backfillPost(req);
    await backfillPatch(req);
    await withdrawalsPut(req);
    expect((req as unknown as { json: ReturnType<typeof vi.fn> }).json).not.toHaveBeenCalled();
  });

  it('the answer carries the ERP link when the owner saved a good address, and none when it is not a name a server may dial', async () => {
    h.site.value = 'https://erp.example.com';
    expect((await answer(await listPut(unread()))).body.movedToErp.link).toBe('https://erp.example.com');
    h.site.value = 'https://10.0.0.5';
    expect((await answer(await listPut(unread()))).body.movedToErp.link).toBeNull();
    h.site.value = 'javascript:alert(1)';
    expect((await answer(await listPut(unread()))).body.movedToErp.link).toBeNull();
  });
});

describe('ON — every READ keeps answering what it answered, and only adds `movedToErp`', () => {
  beforeEach(() => {
    h.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    h.site.value = 'https://erp.example.com';
  });

  it('the list', async () => {
    const { status, body } = await answer(await listGet());
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(['movedToErp', 'partners', 'sharesTotal']);
    expect(body.partners).toHaveLength(1);
    expect(body.movedToErp).toMatchObject({ banner: 'انتقلت للإدارة العامة', link: 'https://erp.example.com' });
  });

  it('the statement the profit screen prints: the same figures, plus the marker', async () => {
    const { body } = await answer(await statementGet());
    expect(body).toMatchObject({ currency: 'JOD', lines: [] });
    expect(body.movedToErp.link).toBe('https://erp.example.com');
  });

  it('the withdrawals dashboard and the backfill’s plan: the same answer, plus the marker', async () => {
    const w = await answer(await withdrawalsGet(new Request('http://x.test/api/finance/partners/withdrawals')));
    expect(w.status).toBe(200);
    expect(w.body).toMatchObject({ rows: [] });
    expect(w.body.movedToErp).toBeTruthy();
    const b = await answer(await backfillGet());
    expect(b.body).toMatchObject({ rows: [], source: 'x' });
    expect(b.body.movedToErp).toBeTruthy();
  });

  it('the standing-amounts read of the wallet form is today’s (no marker, nothing to break)', async () => {
    h.settings.set('erp.money.mode:k1', '{"mode":"ON"}');
    const spy = vi.spyOn(await import('@/lib/partner-withdrawals'), 'standingFor').mockResolvedValue([] as never);
    const r = await answer(await withdrawalsGet(new Request('http://x.test/api/finance/partners/withdrawals?part=standing')));
    expect(r.body).toEqual({ standing: [] });
    spy.mockRestore();
  });
});

describe('OFF and SHADOW — no marker, no ERP address read', () => {
  for (const mode of ['{"mode":"OFF"}', '{"mode":"SHADOW"}', 'not json']) {
    it(`mode ${mode}: the reads carry no marker and a write is not refused`, async () => {
      h.settings.set('erp.money.mode:k1', mode);
      h.site.value = 'https://erp.example.com';
      expect(Object.keys(await (await listGet()).json()).sort()).toEqual(['partners', 'sharesTotal']);
      expect(await (await statementGet()).json()).toEqual({ currency: 'JOD', lines: [] });
      const res = await listPut(new Request('http://x.test/api/finance/partners', { method: 'PUT', body: JSON.stringify({ partners: [] }) }));
      expect((await res.json()).code).not.toBe('MOVED_TO_ERP');
    });
  }
});
