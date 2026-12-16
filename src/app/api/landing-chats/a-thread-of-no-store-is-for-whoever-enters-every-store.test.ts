import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-12 · A-124 — THE WALL OF «رسائل اللاندينج», ON EVERY STAFF DOOR, FOR A THREAD OF NO STORE TOO.
 *
 * D-06 أ — the safest option, built under the owner's standing order of 15/12 to answer open questions with the safest option and continue: an employee sees and answers only the
 * threads of the store she stands in; a thread that belongs to NO store (a landing key bound to no store opened it) is
 * reachable only by somebody who enters every store (`seesAllCountries` — SUPER_ADMIN or «إدارة البلدان والمتاجر», which
 * the owner and the managers hold). The same rule as the wallets' (`store-filter.ts › inStoreOrSharedForAll`).
 *
 * The real doors and the real `landing-threads.ts` run; the database, the session and the signed context are replaced.
 * The companion proof `landing-chats-staff-door-ignores-the-store.test.ts` (the audit's) covers the list, the thread and
 * the reply for another store; this file adds the bot and the read doors, the search, the storeless thread for both
 * kinds of person, a thread of no store whose linked order places it in a store (that order's store's thread, read at
 * read time), and the number of unplaced threads the list tells a person who cannot see them. Fake values only.
 */

type Row = Record<string, unknown>;

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, want]) => {
    if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
    if (key === 'AND') return ([] as Row[]).concat(want as Row[] | Row).every((w) => matches(row, w));
    if (key === 'NOT') return !matches(row, want as Row);
    const have = row[key];
    if (want !== null && typeof want === 'object' && !(want instanceof Date)) {
      const w = want as Row;
      if ('in' in w) return (w.in as unknown[]).includes(have);
      if ('gt' in w) return (have as number) > (w.gt as number);
      if ('not' in w) return have !== w.not;
      if ('equals' in w) return have === w.equals;
      if ('contains' in w) return typeof have === 'string' && have.includes(String(w.contains));
      return true;
    }
    return have === want;
  });
}

const { db, seed, who } = vi.hoisted(() => {
  const seed = { threads: [] as Record<string, unknown>[], messages: [] as Record<string, unknown>[], orders: [] as Record<string, unknown>[] };
  const who = { seesAll: false };
  const db: Record<string, any> = {
    // The wall's one join (`landing-threads.ts › storelessIdsOf`): a thread of no store counts as its linked order's store.
    $queryRaw: vi.fn(async (_sql: unknown, companyId: string, storeId: string, seesAll: boolean, one: { values?: unknown[] }) =>
      seed.threads
        .filter((t) => t.companyId === companyId && t.storeId === null && t.orderId && (!one?.values?.length || t.id === one.values[0]))
        .filter((t) => {
          const os = (seed.orders.find((o) => o.id === t.orderId && o.companyId === t.companyId)?.storeId as string | null | undefined) ?? null;
          return os === storeId || (seesAll && os === null);
        })
        .map((t) => ({ id: t.id }))
    ),
    landingChatThread: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    landingChatMessage: { findMany: vi.fn(async () => []), create: vi.fn() },
    notification: { updateMany: vi.fn(async () => ({ count: 0 })) },
    $transaction: vi.fn(),
  };
  return { db, seed, who };
});

const HER = { id: 'u-jo', name: 'موظفة', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1' };

vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn(async () => {}) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn(), afterResponse: vi.fn() }));
vi.mock('@/lib/auth', () => ({
  requirePermission: async () => HER,
  requireAuth: async () => HER,
  requireCompanyTenant: async () => ({ user: HER, companyId: 'c1' }),
  tenantOf: async () => ({ user: HER, companyId: 'c1' }),
}));
// She stands in the Jordanian store either way; what changes is whether she enters every store.
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({
    user: HER,
    companyId: 'c1',
    storeId: 'store-jo',
    countryId: 'country-jo',
    country: { code: 'JO', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' },
    // `seesAllCountries(user)`, as the real requireContext reads it once for every door.
    seesAllStores: who.seesAll,
  }),
}));

import { GET as listThreads } from '@/app/api/landing-chats/route';
import { GET as openThread } from '@/app/api/landing-chats/[id]/route';
import { POST as replyToThread } from '@/app/api/landing-chats/[id]/messages/route';
import { POST as setBot } from '@/app/api/landing-chats/[id]/bot/route';
import { POST as markRead } from '@/app/api/landing-chats/[id]/read/route';

const thread = (id: string, storeId: string | null, name: string, orderId: string | null = null) => ({
  id,
  companyId: 'c1',
  externalId: `sess-${id}`,
  mode: 'confirm',
  pageName: 'صفحة تجريبية',
  pageSlug: 'demo',
  pageUrl: null,
  productName: 'منتج تجريبي',
  orderNumber: null,
  orderId,
  customerName: name,
  customerPhone: '0790000000',
  botPaused: false,
  botPausedAt: null,
  unreadCount: 1,
  lastMessageAt: new Date('2026-12-01T10:00:00Z'),
  lastMessagePreview: 'مرحبا',
  createdAt: new Date('2026-12-01T09:00:00Z'),
  storeId,
  countryId: storeId ? `country-of-${storeId}` : null,
});

beforeEach(() => {
  vi.clearAllMocks();
  who.seesAll = false;
  seed.threads = [
    thread('t-jo', 'store-jo', 'زبون أردني'),
    thread('t-sy', 'store-sy', 'زبون سوري'),
    thread('t-none', null, 'زبون بلا متجر'),
    // Opened by a key bound to no store, but its order is placed: it is that order's store's thread.
    thread('t-order-jo', null, 'زبون طلبه أردني', 'o-jo'),
    thread('t-order-sy', null, 'زبون طلبه سوري', 'o-sy'),
  ];
  seed.orders = [
    { id: 'o-jo', companyId: 'c1', storeId: 'store-jo' },
    { id: 'o-sy', companyId: 'c1', storeId: 'store-sy' },
  ];
  seed.messages = [];
  db.landingChatThread.findMany.mockImplementation(async (a: { where?: Row }) => seed.threads.filter((t) => matches(t, a?.where)));
  db.landingChatThread.findFirst.mockImplementation(async (a: { where?: Row }) => seed.threads.find((t) => matches(t, a?.where)) ?? null);
  db.landingChatThread.count.mockImplementation(async (a: { where?: Row }) => seed.threads.filter((t) => matches(t, a?.where)).length);
  db.landingChatThread.update.mockImplementation(async (a: { where: { id: string }; data: Row }) => {
    const t = seed.threads.find((x) => x.id === a.where.id)!;
    Object.assign(t, a.data);
    return t;
  });
  db.landingChatThread.updateMany.mockImplementation(async (a: { where?: Row; data: Row }) => {
    const hit = seed.threads.filter((t) => matches(t, a?.where));
    for (const t of hit) Object.assign(t, a.data);
    return { count: hit.length };
  });
  db.landingChatMessage.create.mockImplementation(async (a: { data: Row }) => {
    seed.messages.push(a.data);
    return { id: `m-${seed.messages.length}`, seq: BigInt(seed.messages.length), direction: a.data.direction, text: a.data.text ?? null, event: a.data.event ?? null, authorName: null, sentAt: new Date() };
  });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (path: string, body: unknown) => new Request(`http://x/api/landing-chats/${path}`, { method: 'POST', body: JSON.stringify(body) });
const byId = (id: string) => seed.threads.find((t) => t.id === id)!;
const listed = async (q = '') => {
  const res = await listThreads(new Request(`http://x/api/landing-chats${q ? `?q=${encodeURIComponent(q)}` : ''}`));
  expect(res.status).toBe(200);
  const body = await res.json();
  return { ids: body.threads.map((t: { id: string }) => t.id).sort(), unread: body.unreadThreads as number, unplaced: body.unplacedThreads as number };
};

/** Every staff door, asked about one thread: the HTTP status each answers. */
async function everyDoor(id: string) {
  return {
    open: (await openThread(new Request(`http://x/api/landing-chats/${id}`), params(id))).status,
    reply: (await replyToThread(post(`${id}/messages`, { text: 'رسالة تجريبية' }), params(id))).status,
    bot: (await setBot(post(`${id}/bot`, { paused: true }), params(id))).status,
    read: (await markRead(post(`${id}/read`, {}), params(id))).status,
  };
}

describe('somebody limited to her store (she does not enter every store)', () => {
  it('lists and counts her store’s threads — with a thread of no store whose order is hers — and says how many she does not see', async () => {
    expect(await listed()).toEqual({ ids: ['t-jo', 't-order-jo'], unread: 2, unplaced: 1 });
  });

  it('a search does not widen the wall', async () => {
    expect((await listed('زبون')).ids).toEqual(['t-jo', 't-order-jo']);
  });

  it('every door works on a thread of no store whose order is her store’s, and none on one whose order is another store’s', async () => {
    expect(await everyDoor('t-order-jo')).toEqual({ open: 200, reply: 201, bot: 200, read: 200 });
    expect(await everyDoor('t-order-sy')).toEqual({ open: 404, reply: 404, bot: 404, read: 404 });
    expect(byId('t-order-sy')).toMatchObject({ botPaused: false, unreadCount: 1 });
  });

  it('every door answers 404 for another store’s thread, and nothing is written on it', async () => {
    expect(await everyDoor('t-sy')).toEqual({ open: 404, reply: 404, bot: 404, read: 404 });
    expect(seed.messages).toEqual([]);
    expect(byId('t-sy')).toMatchObject({ botPaused: false, unreadCount: 1 });
  });

  it('every door answers 404 for a thread of no store, and nothing is written on it', async () => {
    expect(await everyDoor('t-none')).toEqual({ open: 404, reply: 404, bot: 404, read: 404 });
    expect(seed.messages).toEqual([]);
    expect(byId('t-none')).toMatchObject({ botPaused: false, unreadCount: 1 });
  });

  it('the control: every door works on her own store’s thread', async () => {
    expect(await everyDoor('t-jo')).toEqual({ open: 200, reply: 201, bot: 200, read: 200 });
  });
});

describe('somebody who enters every store (the owner, a manager), standing in the Jordanian store', () => {
  beforeEach(() => {
    who.seesAll = true;
  });

  it('lists her standing store’s threads and those of no store and no order — still not another store’s, and nothing unseen', async () => {
    expect(await listed()).toEqual({ ids: ['t-jo', 't-none', 't-order-jo'], unread: 3, unplaced: 0 });
    expect((await listed('زبون')).ids).toEqual(['t-jo', 't-none', 't-order-jo']);
  });

  it('opens, answers, pauses and reads a thread of no store', async () => {
    expect(await everyDoor('t-none')).toEqual({ open: 200, reply: 201, bot: 200, read: 200 });
    expect(byId('t-none')).toMatchObject({ botPaused: true, unreadCount: 0 });
  });

  it('another store’s thread is still answered from that store, not from this one', async () => {
    expect(await everyDoor('t-sy')).toEqual({ open: 404, reply: 404, bot: 404, read: 404 });
    expect(await everyDoor('t-order-sy')).toEqual({ open: 404, reply: 404, bot: 404, read: 404 });
  });
});
