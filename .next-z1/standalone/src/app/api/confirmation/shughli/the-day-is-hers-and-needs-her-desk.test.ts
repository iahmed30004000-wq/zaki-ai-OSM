import { beforeEach, describe, expect, it, vi } from 'vitest';

/** THE DOOR OF «شغلي»'S HEADER AND NUMBERS: the desk's key, and only the session's own person — a request cannot name another. */

const { permission, read, canPull } = vi.hoisted(() => ({ permission: vi.fn(), read: vi.fn(), canPull: { value: true } }));

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/geo-context', () => ({
  requireContext: async () => ({ user: { id: 'me' }, companyId: 'co', storeId: 'st', country: { timezone: 'Asia/Damascus' } }),
}));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => permission(...a), can: () => canPull.value }));
vi.mock('@/lib/api-error', () => ({
  apiErrorResponse: (e: Error) => new Response(JSON.stringify({ error: e.message }), { status: e.message.startsWith('Forbidden') ? 403 : 500 }),
}));
vi.mock('@/lib/shughli/my-day', () => ({ readMyDay: (...a: unknown[]) => read(...a) }));

import { GET } from './route';

beforeEach(() => {
  permission.mockReset().mockResolvedValue(undefined);
  read.mockReset().mockResolvedValue({ today: {} });
  canPull.value = true;
});

describe('GET /api/confirmation/shughli', () => {
  it('asks `confirmation.work`, and answers the session’s own day', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(permission).toHaveBeenCalledWith('confirmation.work');
    expect(read.mock.calls[0][1]).toMatchObject({ companyId: 'co', storeId: 'st', userId: 'me', mayPull: true });
  });

  it('refused without the key: 403, and nothing is read', async () => {
    permission.mockRejectedValue(new Error('Forbidden: missing permission confirmation.work'));
    const res = await GET();
    expect(res.status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });

  it('takes no request at all — there is no query string that could name a colleague', () => {
    expect(GET.length).toBe(0);
  });

  it('no pace for somebody who does not pull', async () => {
    canPull.value = false;
    await GET();
    expect(read.mock.calls[0][1]).toMatchObject({ mayPull: false });
  });
});
