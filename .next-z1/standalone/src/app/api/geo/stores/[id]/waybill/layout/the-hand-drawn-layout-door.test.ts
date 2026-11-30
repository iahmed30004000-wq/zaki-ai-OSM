import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * «صمّم بإيدك» — THE DOOR OF «تصميمي». Who may read and save (the card's own keys, built by the real permission engine);
 * that only the structure is taken and every guard refuses with nothing written; that a save writes one orientation of
 * one store and clobbers nothing — not the card's choices, not the logo, not another store, not another settings key; and
 * that saving selects no design. The settings document here is the whole one, changed under the real writer.
 */

const { db, current, company, logAudit, tx } = vi.hoisted(() => {
  const company = { settings: null as string | null };
  const tx = {
    $queryRaw: vi.fn(async () => [{ settings: company.settings }]),
    company: { update: vi.fn(async ({ data }: { data: { settings: string } }) => { company.settings = data.settings; }) },
  };
  return {
    company,
    tx,
    current: { user: null as unknown as SessionUser },
    logAudit: vi.fn(),
    db: {
      store: { findFirst: vi.fn() },
      company: { findUnique: vi.fn(async () => ({ settings: company.settings })) },
      order: { findMany: vi.fn() },
      customer: { findMany: vi.fn() },
      $transaction: vi.fn(async (run: (t: unknown) => unknown) => run(tx)),
    },
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/auth', () => ({ requireCompanyTenant: async () => ({ user: current.user, companyId: 'c1' }) }));
vi.mock('@/lib/storage', async (orig) => ({
  ...(await orig<typeof import('@/lib/storage')>()),
  saveProductImage: async () => ({ url: '/api/media/companies/c1/products/11111111-1111-4111-8111-111111111111/bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp' }),
}));
vi.mock('@/lib/authorization', async (orig) => {
  const real = await orig<typeof import('@/lib/authorization')>();
  return {
    ...real,
    requirePermission: async (k: string) => {
      if (!real.can(current.user, k)) throw new Error(`Forbidden: missing required permission ${k}`);
      return current.user;
    },
  };
});

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { templateLayout } from '@/lib/waybill-templates';
import { GET, PUT } from './route';
import { GET as CARD, PUT as CARD_SAVE } from '../route';
import { POST as UPLOAD, DELETE as REMOVE } from '../logo/route';
import { POST as PREVIEW } from '../preview/route';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const FILE = `/api/media/companies/c1/products/${A}/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp`;
const STORE = { id: A, name: 'متجر', logo: null, supportPhone: '0911111111' };
const tall = () => templateLayout('a', { width: 100, height: 150 }, { name: 'متجر', supportPhone: '0911111111', logoUrl: null });
const wide = () => templateLayout('b', { width: 150, height: 100 }, { name: 'متجر', supportPhone: '0911111111', logoUrl: null });

let n = 0;
async function as(keys: string[]) {
  const base = { id: `u${++n}`, email: 'u@x', name: 'موظف', role: 'CUSTOM', roleId: 'r1', status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  current.user = attachGrants(
    base,
    await computeEffectiveGrants(base as never, {
      roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
      overrideRows: async () => [],
    })
  );
}
const ctx = (id = A) => ({ params: Promise.resolve({ id }) });
const json = (method: string, body: unknown) =>
  new Request('http://x', { method, body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const save = (body: unknown, id = A) => PUT(json('PUT', body), ctx(id));
const read = () => GET(new Request('http://x'), ctx());
const document = () => JSON.parse(company.settings ?? '{}');
const entry = (id = A) => document().waybillPrint.stores[id];

const OTHERS = {
  ai: { provider: 'LOCAL', key: 'enc:1' },
  productShapes: { p1: 'jar' },
  waybillPrint: { v: 1, stores: { [B]: { hide: ['qr'], logo: 'none', design: 'b' } } },
};

beforeEach(async () => {
  vi.clearAllMocks();
  company.settings = JSON.stringify(OTHERS);
  db.store.findFirst.mockImplementation(async ({ where }: { where: { id: string; companyId: string } }) =>
    where.id === A && where.companyId === 'c1' ? STORE : null);
  await as(['geo.view', 'geo.manage']);
});

describe('who', () => {
  it('NEGATIVE: without `geo.view` nothing is read; without `geo.manage` nothing is written', async () => {
    await as([]);
    expect((await read()).status).toBe(403);
    expect((await save({ layout: tall() })).status).toBe(403);
    await as(['geo.view']);
    expect((await read()).status).toBe(200);
    const res = await save({ layout: tall() });
    expect(res.status).toBe(403);
    expect(document()).toEqual(OTHERS);
    expect(tx.company.update).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('NEGATIVE: another company’s store, or one that is not there: 404 both ways, nothing written', async () => {
    for (const res of [await save({ layout: tall() }, B), await GET(new Request('http://x'), ctx(B))]) expect(res.status).toBe(404);
    expect(db.store.findFirst.mock.calls.every((c) => c[0].where.companyId === 'c1')).toBe(true);
    expect(document()).toEqual(OTHERS);
  });
});

describe('what is refused, with nothing written', () => {
  const broken = (patch: (l: ReturnType<typeof tall>) => unknown) => ({ layout: patch(tall()) });
  it.each([
    ['no layout', {}, 'INVALID_LAYOUT'],
    ['a field beside it', { layout: tall(), html: '<script>' }, 'INVALID_LAYOUT'],
    ['not JSON', '{', 'INVALID_LAYOUT'],
    ['markup instead of a layout', { layout: '<div></div>' }, 'INVALID_LAYOUT'],
    ['a stylesheet inside', broken((l) => ({ ...l, css: '*{display:none}' })), 'INVALID_LAYOUT'],
    ['a courier part deleted', broken((l) => ({ ...l, blocks: l.blocks.filter((b) => b.type !== 'barcode') })), 'MISSING_REQUIRED'],
    ['a courier part hidden', broken((l) => ({ ...l, blocks: l.blocks.map((b) => (b.type === 'cod' ? { ...b, hidden: true } : b)) })), 'REQUIRED_LOCKED'],
    ['a courier part twice', broken((l) => ({ ...l, blocks: [...l.blocks, l.blocks.find((b) => b.type === 'name')!] })), 'DUPLICATE_BLOCK'],
    ['a box over the address', broken((l) => { const at = l.blocks.find((b) => b.type === 'address')!; return { ...l, blocks: [...l.blocks, { type: 'line', x: at.x, y: at.y, w: at.w, h: 6 }] }; }), 'OVERLAP'],
    ['a type size under the floor', broken((l) => ({ ...l, blocks: l.blocks.map((b) => (b.type === 'name' ? { ...b, size: 8 } : b)) })), 'BAD_SIZE'],
    ['a barcode narrower than today’s', broken((l) => ({ ...l, blocks: l.blocks.map((b) => (b.type === 'barcode' ? { ...b, x: 500, w: 500 } : b)) })), 'LAYOUT_TOO_SMALL'],
    ['an address box too small at 9 pt', broken((l) => ({ ...l, blocks: l.blocks.map((b) => (b.type === 'address' ? { ...b, h: 10 } : b)) })), 'LAYOUT_TOO_SMALL'],
    ['a paper under 70 mm', broken((l) => ({ ...l, paper: { width: 60, height: 150 } })), 'BAD_PAPER'],
  ])('%s', async (_n, body, code) => {
    const res = await save(body);
    expect(res.status).toBe(400);
    const got = await res.json();
    expect(got.code).toBe(code);
    expect(got.errorAr).toMatch(/[؀-ۿ]/);
    expect(document()).toEqual(OTHERS);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('a save', () => {
  it('writes that orientation of that store and nothing else; a store that never chose stays on the current waybill', async () => {
    const res = await save({ layout: tall() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ layouts: { tall: tall(), wide: null } });
    expect(entry()).toEqual({ hide: [], logo: 'store', custom: { tall: tall() } });
    expect(entry(B)).toEqual(OTHERS.waybillPrint.stores[B]);
    expect(document().ai).toEqual(OTHERS.ai);
    expect(document().productShapes).toEqual(OTHERS.productShapes);
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'WAYBILL_LAYOUT_SAVED', entityId: A }));
    // Under the writer's row lock.
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.order.findMany).not.toHaveBeenCalled();
    expect(db.customer.findMany).not.toHaveBeenCalled();
  });

  it('keeps the choice, the switches, the logo and the other orientation', async () => {
    company.settings = JSON.stringify({ ...OTHERS, waybillPrint: { v: 1, stores: { [A]: { hide: ['note'], logo: 'own', ownLogo: FILE, design: 'a' } } } });
    await save({ layout: tall() });
    await save({ layout: wide() });
    expect(entry()).toEqual({ hide: ['note'], logo: 'own', ownLogo: FILE, design: 'a', custom: { tall: tall(), wide: wide() } });
  });

  it('the card then offers «تصميمي», chooses it only when asked, and no card or logo save drops a layout', async () => {
    const card = async () => (await CARD(new Request('http://x'), ctx())).json();
    expect((await card()).designs.map((d: { value: string }) => d.value)).toEqual(['classic', 'a', 'b']);
    const refused = await CARD_SAVE(json('PUT', { hide: [], logo: 'store', design: 'custom' }), ctx());
    expect(refused.status).toBe(400);
    expect((await refused.json()).code).toBe('NO_CUSTOM_LAYOUT');

    await save({ layout: tall() });
    const offered = await card();
    expect(offered.designs.at(-1)).toEqual({ value: 'custom', ar: 'تصميمي' });
    expect(offered.settings).toEqual({ hide: [], logo: 'store' });

    expect((await CARD_SAVE(json('PUT', { hide: ['qr'], logo: 'store', design: 'custom' }), ctx())).status).toBe(200);
    expect(entry()).toEqual({ hide: ['qr'], logo: 'store', design: 'custom', custom: { tall: tall() } });

    const form = new FormData();
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
    form.append('file', new File([new Uint8Array(png)], 'logo.png', { type: 'image/png' }));
    expect((await UPLOAD(new Request('http://x', { method: 'POST', body: form }), ctx())).status).toBe(200);
    expect(entry().custom).toEqual({ tall: tall() });
    expect((await REMOVE(new Request('http://x'), ctx())).status).toBe(200);
    expect(entry()).toEqual({ hide: ['qr'], logo: 'store', design: 'custom', custom: { tall: tall() } });

    await CARD_SAVE(json('PUT', { hide: [], logo: 'store' }), ctx());
    expect(entry()).toEqual({ hide: [], logo: 'store', custom: { tall: tall() } });
  });

  it('a layout this build cannot read is kept by a card save, never handed to the screen or the printer', async () => {
    const odd = { v: 9, blocks: [] };
    company.settings = JSON.stringify({ waybillPrint: { v: 1, stores: { [A]: { hide: [], logo: 'store', custom: { tall: odd } } } } });
    expect((await (await read()).json()).layouts).toEqual({ tall: null, wide: null });
    await CARD_SAVE(json('PUT', { hide: ['qr'], logo: 'store' }), ctx());
    expect(entry().custom).toEqual({ tall: odd });
  });
});

describe('the preview of a draft', () => {
  const preview = (over: Record<string, unknown>) =>
    PREVIEW(json('POST', { hide: [], logo: 'store', design: 'custom', width: 100, height: 150, ...over }), ctx());

  it('is drawn on three made-up orders and writes nothing', async () => {
    const res = await preview({ layout: tall() });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Waybill-Note')).toBeNull();
    const html = await res.text();
    // The page holds each order as «أ», and beside it the draft, for the screen to measure in the frame.
    const ids = (part: string) => [...part.matchAll(/data-order="([^"]+)"/g)].map((m) => m[1]);
    const three = ['preview-1', 'preview-2', 'preview-3'];
    expect(ids(html.slice(0, html.indexOf('<template')))).toEqual(three);
    expect(ids(html.slice(html.indexOf('<template')))).toEqual(three);
    expect(html).toContain('wb-custom');
    expect(html).toContain('المنتج رقم 10');
    expect(document()).toEqual(OTHERS);
    expect(db.order.findMany).not.toHaveBeenCalled();
  });

  it('where it does not print, the page is «التصميم الأساسي» and the header says why', async () => {
    const res = await preview({ layout: tall(), width: 150, height: 100 });
    expect(res.status).toBe(200);
    expect(decodeURIComponent(res.headers.get('X-Waybill-Note')!)).toMatch(/ما في «تصميمي» محفوظ للورق العرضي/);
    expect(await res.text()).not.toContain('wb-');
  });

  it('NEGATIVE: a draft the schema refuses is refused; «تصميمي» with no layout at all is refused', async () => {
    const bad = await preview({ layout: { ...tall(), css: 'x' } });
    expect(bad.status).toBe(400);
    const none = await preview({});
    expect((await none.json()).code).toBe('NO_CUSTOM_LAYOUT');
  });

  it('NEGATIVE: without `geo.view` there is no preview', async () => {
    await as([]);
    expect((await preview({ layout: tall() })).status).toBe(403);
  });
});
