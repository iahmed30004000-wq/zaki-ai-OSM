import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * «مراجعة واتخاذ القرار» SAID «طلب التعديل لم يعد معروضاً لك» ON A REQUEST STILL WAITING (16/12, ORD-2026-8243).
 *
 * The window asked the queue for `status=all` and looked for its id in the answer. The queue orders by status then age
 * and stops at 200 rows, and «APPROVED» sorts before «PENDING» — so a store with more than 200 old approved requests
 * never got its waiting one back, and approve/reject stayed shut. The window now reads its ONE request by id, under the
 * same scoping as the queue.
 */

type Row = { id: string; status: string; createdAt: Date; requestedById: string; companyId: string; storeId: string; order: Record<string, unknown> };

const { db, requireContext, rows } = vi.hoisted(() => {
  const rows: Row[] = [];
  return {
    rows,
    db: {
      orderChangeRequest: {
        // A fake that answers like the database: the where (id, status, «hers»), the order, and the 200-row cut.
        findMany: vi.fn(async (args: { where: Record<string, unknown>; orderBy: Record<string, 'asc' | 'desc'>[]; take: number }) => {
          const w = args.where;
          let out = rows.filter((r) => r.companyId === w.companyId && r.storeId === (w.order as { storeId: string }).storeId);
          if ('id' in w) out = out.filter((r) => r.id === w.id);
          if (typeof w.status === 'string') out = out.filter((r) => r.status === w.status);
          if (Array.isArray(w.OR)) {
            const hers = (w.OR as { requestedById?: string }[]).find((c) => c.requestedById)?.requestedById;
            out = out.filter((r) => r.requestedById === hers);
          }
          out.sort((a, b) => (a.status < b.status ? -1 : a.status > b.status ? 1 : a.createdAt.getTime() - b.createdAt.getTime()));
          return out.slice(0, args.take);
        }),
      },
      user: { findMany: vi.fn(async () => []) },
      product: { findMany: vi.fn(async () => []) },
    },
    requireContext: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/pii-alert', () => ({ noteCustomersHandedOut: vi.fn() }));

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { GET } from './route';

async function userWith(keys: string[], id = 'sup'): Promise<SessionUser> {
  const base = { id, email: `${id}@x`, name: 'ريم', role: 'CUSTOM', roleId: 'r1', status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  return attachGrants(
    base,
    await computeEffectiveGrants(base as never, {
      roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
      overrideRows: async () => [],
    })
  );
}

const order = { id: 'o1', orderNumber: 'ORD-2026-8243', confirmationStatus: 'CONFIRMED', shippingStatus: 'READY_FOR_PICKUP', version: 1, shippedAt: null, labelPrintedAt: null, shippingBatchId: null, shippingBatch: null, customer: null };
const make = (id: string, status: string, day: number, requestedById = 'agent', storeId = 's1'): Row => ({
  id, status, createdAt: new Date(Date.UTC(2026, 9, 1) + day * 60_000), requestedById, companyId: 'c1', storeId, order,
});

/** The URL the review window asks — read from its own source, so the test follows the screen. */
const windowSource = readFileSync(join(process.cwd(), 'src/components/orders/ChangeRequestReview.tsx'), 'utf8');

async function ask(url: string) {
  const res = await GET(new Request(`http://x${url}`));
  return ((await res.json()) as { requests: { id: string; overdue: boolean }[] }).requests;
}

beforeEach(async () => {
  vi.clearAllMocks();
  rows.length = 0;
  for (let i = 0; i < 230; i++) rows.push(make(`old-${i}`, 'APPROVED', i));
  rows.push(make('waiting', 'PENDING', 500));
  rows.push(make('other-waiting', 'PENDING', 501));
  rows.push(make('elsewhere', 'PENDING', 502, 'agent', 's2'));
  requireContext.mockResolvedValue({
    user: await userWith(['control.change_requests', 'control.change_requests_view']),
    companyId: 'c1', storeId: 's1', country: { code: 'SY' },
  });
});

describe('the review window reads the request it was opened on', () => {
  it('the window asks by id, never `status=all`', () => {
    expect(windowSource).not.toMatch(/change-requests\?status=all/);
    expect(windowSource).toMatch(/\/api\/control\/change-requests\?id=\$\{encodeURIComponent\(requestId\)\}/);
  });

  it('with 230 old approved requests, the waiting one comes back by its id', async () => {
    const got = await ask('/api/control/change-requests?id=waiting');
    expect(got.map((r) => r.id)).toEqual(['waiting']);
  });

  it('the cause, pinned: the cut list of `status=all` never reaches it', async () => {
    const got = await ask('/api/control/change-requests?status=all');
    expect(got).toHaveLength(200);
    expect(got.some((r) => r.id === 'waiting')).toBe(false);
  });

  it('the same scoping as the queue: somebody who does not supervise does not read another person\'s request', async () => {
    requireContext.mockResolvedValue({ user: await userWith(['control.change_requests'], 'agent-self'), companyId: 'c1', storeId: 's1', country: { code: 'SY' } });
    expect(await ask('/api/control/change-requests?id=waiting')).toEqual([]);
    rows.push(make('hers', 'PENDING', 600, 'agent-self'));
    expect((await ask('/api/control/change-requests?id=hers')).map((r) => r.id)).toEqual(['hers']);
  });

  it('a request of another store is never read by its id', async () => {
    expect(await ask('/api/control/change-requests?id=elsewhere')).toEqual([]);
  });

  it('an id that is not an id reads as nothing — never as the whole desk', async () => {
    expect(await ask('/api/control/change-requests?id=')).toEqual([]);
    expect(await ask(`/api/control/change-requests?id=${encodeURIComponent("x' OR 1=1")}`)).toEqual([]);
    expect(await ask(`/api/control/change-requests?id=${'a'.repeat(65)}`)).toEqual([]);
  });

  it('NEGATIVE: the queue\'s own lists answer as they always did', async () => {
    const pending = await ask('/api/control/change-requests?status=PENDING');
    expect(pending.map((r) => r.id)).toEqual(['waiting', 'other-waiting']);
    expect(await ask('/api/control/change-requests')).toEqual(pending);
  });
});
