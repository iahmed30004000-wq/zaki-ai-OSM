import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «صفحات ذكي» WRITES AN APP'S ADDRESS TOO, SO IT KEEPS THE SAME PUBLIC-ADDRESS RULE (F-47, A-129).
 *
 * `POST /api/apps` refuses an address inside the server's own network; this door writes `App.webhookUrl` for Zaki
 * Pages and checked only «https://». It now refuses the same addresses with the same sentence, and stores nothing.
 * A public address saves as before (the owner's file beside this one).
 */

const h = vi.hoisted(() => ({
  db: {
    app: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
    appInstall: { findFirst: vi.fn(), upsert: vi.fn() },
    appDelivery: { groupBy: vi.fn(), findFirst: vi.fn() },
  },
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: { id: 'u1', role: 'SUPER_ADMIN', status: 'ACTIVE' }, companyId: 'c1' }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => ({ id: 'u1' }), hasFullAccess: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

import { PUT } from './route';

const SECRET = 'x'.repeat(32);
const put = (url: string) => new Request('https://x.test/api/settings/pages-link', { method: 'PUT', body: JSON.stringify({ url, secret: SECRET }) });

beforeAll(() => {
  process.env.APP_ENCRYPTION_KEY = 'd'.repeat(64);
});
beforeEach(() => {
  vi.clearAllMocks();
  h.db.app.findFirst.mockResolvedValue(null);
});

describe('the Zaki Pages address', () => {
  for (const url of ['https://127.0.0.1/hook', 'https://10.0.0.5/oms', 'https://169.254.169.254/latest', 'https://localhost:8443/oms', 'https://[::1]/oms', 'https://pages/oms']) {
    it(`NEGATIVE: ${url} is refused with the sentence, and nothing is stored`, async () => {
      const res = await PUT(put(url));
      const body = await res.json();
      expect(res.status).toBe(400);
      expect(body.error).toMatch(/داخل شبكة الخادم/);
      expect(h.db.app.create).not.toHaveBeenCalled();
      expect(h.db.app.update).not.toHaveBeenCalled();
      expect(h.db.appInstall.upsert).not.toHaveBeenCalled();
    });
  }
});
