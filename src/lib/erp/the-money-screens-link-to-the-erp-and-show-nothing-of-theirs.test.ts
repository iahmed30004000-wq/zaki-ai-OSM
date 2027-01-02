import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * «شاشة الفلوس بالنظام للقراءة بس، مع رابط للإدارة العامة» (the owner's order of 2/1/2027).
 * The link is the ERP's ORIGIN the order system already dials (`ERP_BASE_URL`, judged by `erpBaseOf`), never the read key and never a path; a missing, refused or unreadable address is no link;
 * and the screens that draw it add nothing to the money: no sum, no balance, no write.
 */
const h = vi.hoisted(() => ({ site: new Map<string, string>(), boom: false }));
vi.mock('../integration-settings', () => ({
  getSiteSetting: async (k: string) => {
    if (h.boom) throw new Error('db down');
    return h.site.get(k) ?? null;
  },
}));

import { erpOpenLink } from './erp-open-link';

beforeEach(() => { h.site.clear(); h.boom = false; });

describe('erpOpenLink', () => {
  it('gives the origin of a valid address — with no path, and never the read key', async () => {
    h.site.set('ERP_BASE_URL', 'https://erp.example.test/');
    h.site.set('ERP_READ_KEY', 'read-key-123456');
    const link = await erpOpenLink();
    expect(link).toBe('https://erp.example.test');
    expect(link).not.toContain('read-key');
  });

  it('no address, an IP literal, a path, credentials or a store that fails: no link, never a throw', async () => {
    expect(await erpOpenLink()).toBeNull();
    for (const bad of ['https://10.0.0.5/', 'https://erp.example.test/admin', 'https://u:p@erp.example.test/', 'http://erp.example.test/']) {
      h.site.set('ERP_BASE_URL', bad);
      expect(await erpOpenLink(), bad).toBeNull();
    }
    h.site.set('ERP_BASE_URL', 'https://erp.example.test');
    h.boom = true;
    expect(await erpOpenLink()).toBeNull();
  });
});

describe('the screens that carry it only show', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  it('the movements door answers the link and still no balance or sum', () => {
    const route = read('src/app/api/finance/store-movements/route.ts');
    expect(route).toContain('erpOpenLink');
    for (const word of ['walletBalance', 'aggregate', '_sum', 'reduce(']) expect(route, word).not.toContain(word);
  });
  it('every link that leaves for the ERP opens in a new tab without the opener', () => {
    for (const p of ['src/components/screens/finance/StoreMovementsScreen.tsx', 'src/components/screens/finance/CollectionScreen.tsx']) {
      const src = read(p);
      const erpAnchors = [...src.matchAll(/<a\s[^>]*href=\{[^}]*erpUrl[^}]*\}[^>]*>/g)].map((m) => m[0]);
      expect(erpAnchors.length, p).toBeGreaterThan(0);
      for (const a of erpAnchors) expect(a, p).toMatch(/target="_blank"[\s\S]*rel="noopener noreferrer"/);
    }
  });
});
