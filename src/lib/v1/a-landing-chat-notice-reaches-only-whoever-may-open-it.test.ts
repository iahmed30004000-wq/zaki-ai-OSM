import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-12 · A-124 — THE BELL OF «رسائل اللاندينج» KEEPS THE SAME WALL AS THE INBOX.
 *
 * A customer writing in a landing chat tells the holders of `whatsapp.view`. Before the wall it told every one of them,
 * in every store: a moderator of the Jordanian store heard about a Syrian customer whose thread she can no longer open.
 * Now the notice carries the thread's store, so only the holders who enter that store are told; a thread of NO store
 * tells only those who enter every store (`seesAllCountries`) — exactly who may open it (D-06 أ, the safest option, built under the owner's standing order of 15/12 to answer open questions with the safest option and continue).
 *
 * The real relay (`relayChatLines`) and the real audience resolver (`resolveAudience`, the permission engine, the
 * store-reach rule) run; Prisma is a small in-memory company and `notify` hands its argument to the test. Fake values only.
 */

type Row = Record<string, any>;

const { db, state, told } = vi.hoisted(() => {
  const state = {
    thread: null as Row | null,
    orders: [] as Row[],
    users: [] as Row[],
    roleRows: {} as Record<string, { permission: string; scope: string; scopeIds: null }[]>,
    stores: [] as Row[],
    countryAccess: [] as { userId: string; countryId: string }[],
    storeAccess: [] as { userId: string; storeId: string }[],
  };
  const told = [] as Row[];
  const db: Row = {
    landingChatThread: {
      findUnique: vi.fn(async () => (state.thread ? { ...state.thread } : null)),
      create: vi.fn(),
      update: vi.fn(async () => ({})),
    },
    landingChatMessage: {
      findMany: vi.fn(async () => []),
      createMany: vi.fn(async ({ data }: Row) => ({ count: data.length })),
      count: vi.fn(async () => 1),
    },
    order: {
      findFirst: vi.fn(async ({ where }: Row) => {
        const o = state.orders.find((x) => x.companyId === where.companyId && (where.id ? x.id === where.id : x.orderNumber === where.orderNumber));
        return o ? { id: o.id, storeId: o.storeId } : null;
      }),
    },
    user: {
      findMany: vi.fn(async ({ where }: Row) => state.users.filter((u) => u.companyId === where.companyId && u.status === 'ACTIVE')),
    },
    userPermission: { findMany: vi.fn(async () => []) },
    rolePermission: { findMany: vi.fn(async ({ where }: Row) => state.roleRows[where.roleId ?? where.role.name] ?? []) },
    store: {
      findFirst: vi.fn(async ({ where }: Row) => {
        const s = state.stores.find((x) => x.id === where.id && x.companyId === where.companyId);
        return s ? { id: s.id, countryId: s.countryId, country: { isActive: true, companyId: s.companyId } } : null;
      }),
    },
    userCountryAccess: {
      findMany: vi.fn(async ({ where }: Row) => state.countryAccess.filter((a) => where.userId.in.includes(a.userId) && a.countryId === where.countryId)),
    },
    userStoreAccess: {
      findMany: vi.fn(async ({ where }: Row) =>
        state.storeAccess
          .filter((a) => where.userId.in.includes(a.userId))
          .map((a) => ({ ...a, store: { countryId: state.stores.find((s) => s.id === a.storeId)?.countryId } }))
      ),
    },
  };
  return { db, state, told };
});

vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/auth', () => ({ requireAuth: vi.fn(), requireCompanyTenant: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock('@/lib/notify', () => ({ notify: (o: Row) => told.push(o) }));

import { relayChatLines } from './landing-chat-inbox';
import { resolveAudience } from '@/lib/notification-audience';

const C = 'c1';
const grants = (...keys: string[]) => keys.map((permission) => ({ permission, scope: 'ALL_COMPANY', scopeIds: null }));
const person = (id: string, role: string) => ({ id, name: id, email: `${id}@x.test`, role, roleId: null, status: 'ACTIVE', companyId: C });

beforeEach(() => {
  vi.clearAllMocks();
  told.length = 0;
  state.orders = [{ id: 'ord-sy', companyId: C, orderNumber: 'SY1-2026-0001', storeId: 'store-sy' }];
  state.roleRows = {
    MANAGER: grants('whatsapp.view', 'geo.manage'),
    MODERATOR: grants('whatsapp.view'),
  };
  // The manager enters every store; one moderator is named the Jordanian store, the other the Syrian one.
  state.users = [person('mgr', 'MANAGER'), person('modJo', 'MODERATOR'), person('modSy', 'MODERATOR')];
  state.stores = [
    { id: 'store-jo', companyId: C, countryId: 'jo' },
    { id: 'store-sy', companyId: C, countryId: 'sy' },
  ];
  state.countryAccess = [
    { userId: 'modJo', countryId: 'jo' },
    { userId: 'modSy', countryId: 'sy' },
  ];
  state.storeAccess = [
    { userId: 'modJo', storeId: 'store-jo' },
    { userId: 'modSy', storeId: 'store-sy' },
  ];
});

const known = (storeId: string | null, orderId: string | null = null) => ({
  id: 'th1', botPaused: false, unreadCount: 0, orderNumber: null, orderId, pageName: 'صفحة تجريبية', productName: 'منتج تجريبي', storeId,
});
const customerWrites = () =>
  relayChatLines(C, { sessionId: 'session-0001', messages: [{ id: 'l1', role: 'customer', text: 'مرحبا', at: null }] } as never);

async function whoIsTold() {
  expect(told).toHaveLength(1);
  const n = told[0];
  return (await resolveAudience({ companyId: C, storeId: n.storeId ?? null, audience: n.audience })).map((u) => u.id).sort();
}

describe('a customer writes in a landing chat', () => {
  it('a thread of the Syrian store tells who enters the Syrian store — not the Jordanian moderator', async () => {
    state.thread = known('store-sy');
    await customerWrites();
    expect(told[0]).toMatchObject({ storeId: 'store-sy', type: 'LANDING_CHAT' });
    expect(await whoIsTold()).toEqual(['mgr', 'modSy']);
  });

  it('a thread of no store whose order is the Syrian store’s tells who enters the Syrian store', async () => {
    state.thread = known(null, 'ord-sy');
    await customerWrites();
    expect(told[0]).toMatchObject({ storeId: 'store-sy' });
    expect(await whoIsTold()).toEqual(['mgr', 'modSy']);
  });

  it('a thread of no store and no order tells only who enters every store', async () => {
    state.thread = known(null);
    await customerWrites();
    expect(told[0].storeId ?? null).toBeNull();
    expect(await whoIsTold()).toEqual(['mgr']);
  });
});
