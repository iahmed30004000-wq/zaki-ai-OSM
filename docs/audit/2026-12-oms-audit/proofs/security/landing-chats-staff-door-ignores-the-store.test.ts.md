# landing-chats-staff-door-ignores-the-store.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-124** — «رسائل اللاندينج»: the staff doors list and answer the conversations of every store and country of the company; the store she stands in is never asked

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * security-01 — «رسائل اللاندينج»: THE STAFF DOORS READ AND ANSWER EVERY STORE'S THREADS.
 *
 * A thread carries the store and the country of the landing key that opened it
 * (`LandingChatThread.storeId` / `countryId`, schema.prisma:5417-5421) and the KEY side keeps to them
 * (`a-landing-key-sees-one-store.test.ts`). The STAFF side (`src/lib/inbox/landing-threads.ts`) filters by
 * `companyId` alone, and its five doors never ask which store the person stands in.
 *
 * The person below is limited to the Jordanian store (her signed context says so). The assertions say what a
 * store-limited person must get; today the first block fails on all three.
 *
 * Fake values only.
 */

type Row = Record<string, unknown>;

/** A where-clause reader big enough for these doors: equality, null, in, gt, not, OR, AND. */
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
      return true; // a text search and anything else this test does not send
    }
    return have === want;
  });
}

const { db, seed, written } = vi.hoisted(() => {
  const seed = { threads: [] as Record<string, unknown>[] };
  const written = { messages: [] as Record<string, unknown>[] };
  const db: Record<string, any> = {
    landingChatThread: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    landingChatMessage: {
      findMany: vi.fn(async () => []),
      create: vi.fn(),
    },
    notification: { updateMany: vi.fn(async () => ({ count: 0 })) },
    $transaction: vi.fn(),
  };
  return { db, seed, written };
});

const HER = { id: 'u-jo', name: 'موظفة الأردن', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1' };

vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn(async () => {}) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn(), afterResponse: vi.fn() }));
// The doors import these two from '@/lib/auth' today.
vi.mock('@/lib/auth', () => ({
  requirePermission: async () => HER,
  requireAuth: async () => HER,
  requireCompanyTenant: async () => ({ user: HER, companyId: 'c1' }),
  tenantOf: async () => ({ user: HER, companyId: 'c1' }),
}));
// …and a door that asks where she stands gets her signed selection: the Jordanian store.
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({
    user: HER,
    companyId: 'c1',
    storeId: 'store-jo',
    countryId: 'country-jo',
    country: { code: 'JO', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' },
  }),
  seesAllCountries: () => false,
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: async () => HER,
  can: (_u: unknown, key: string) => key === 'whatsapp.view' || key === 'whatsapp.send',
}));

import { GET as listThreads } from '@/app/api/landing-chats/route';
import { GET as openThread } from '@/app/api/landing-chats/[id]/route';
import { POST as replyToThread } from '@/app/api/landing-chats/[id]/messages/route';

const thread = (id: string, storeId: string, countryId: string, phone: string) => ({
  id,
  companyId: 'c1',
  externalId: `sess-${id}`,
  mode: 'confirm',
  pageName: 'صفحة تجريبية',
  pageSlug: 'demo',
  pageUrl: null,
  productName: 'منتج تجريبي',
  orderNumber: null,
  orderId: null,
  customerName: 'زبون تجريبي',
  customerPhone: phone,
  botPaused: false,
  botPausedAt: null,
  unreadCount: 1,
  lastMessageAt: new Date('2026-12-01T10:00:00Z'),
  lastMessagePreview: 'مرحبا',
  createdAt: new Date('2026-12-01T09:00:00Z'),
  storeId,
  countryId,
});

beforeEach(() => {
  vi.clearAllMocks();
  seed.threads = [
    thread('t-jo', 'store-jo', 'country-jo', '0790000001'),
    thread('t-sy', 'store-sy', 'country-sy', '0990000002'),
  ];
  written.messages = [];
  db.landingChatThread.findMany.mockImplementation(async (a: { where?: Row }) => seed.threads.filter((t) => matches(t, a?.where)));
  db.landingChatThread.findFirst.mockImplementation(async (a: { where?: Row }) => seed.threads.find((t) => matches(t, a?.where)) ?? null);
  db.landingChatThread.count.mockImplementation(async (a: { where?: Row }) => seed.threads.filter((t) => matches(t, a?.where)).length);
  db.landingChatMessage.findMany.mockResolvedValue([]);
  db.landingChatMessage.create.mockImplementation(async (a: { data: Row }) => {
    written.messages.push(a.data);
    return { id: `m-${written.messages.length}`, seq: BigInt(written.messages.length), direction: a.data.direction, text: a.data.text ?? null, event: a.data.event ?? null, authorName: a.data.authorName ?? null, sentAt: new Date() };
  });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('a person limited to the Jordanian store, on «رسائل اللاندينج»', () => {
  it('lists the threads of her store — not the Syrian store’s customers', async () => {
    const res = await listThreads(new Request('http://x/api/landing-chats'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.threads.map((t: { id: string }) => t.id)).toEqual(['t-jo']);
    expect(body.unreadThreads).toBe(1);
  });

  it('does not open the Syrian store’s thread by its id', async () => {
    const res = await openThread(new Request('http://x/api/landing-chats/t-sy'), params('t-sy'));
    expect(res.status).toBe(404);
  });

  it('cannot answer the Syrian store’s customer (and pause that store’s bot) by the thread’s id', async () => {
    const res = await replyToThread(
      new Request('http://x/api/landing-chats/t-sy/messages', { method: 'POST', body: JSON.stringify({ text: 'رسالة تجريبية' }) }),
      params('t-sy'),
    );
    expect(res.status).toBe(404);
    expect(written.messages).toEqual([]);
  });
});

describe('the control: her own store’s thread still works', () => {
  it('opens', async () => {
    const res = await openThread(new Request('http://x/api/landing-chats/t-jo'), params('t-jo'));
    expect(res.status).toBe(200);
    expect((await res.json()).thread.id).toBe('t-jo');
  });
});
```
