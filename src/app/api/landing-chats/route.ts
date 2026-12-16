/**
 * GET /api/landing-chats — «رسائل اللاندينج»: the landing chat threads Zaki pages relayed (contract oms-lp.v1 §11),
 * newest first. Filters: filter (all / unread / staff = the bot is paused), q (phone, name, order, page, product).
 * `whatsapp.view`, the conversations' own permission. Polled every few seconds, so the user is read once. Only the
 * threads of the store she stands in, and those of no store when she enters every store (F-12, A-124 — D-06 option أ).
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { requireContext } from '@/lib/geo-context';
import { apiErrorResponse } from '@/lib/api-error';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { listLandingThreads, unreadLandingThreads, type ThreadFilter } from '@/lib/inbox/landing-threads';

const FILTERS: ThreadFilter[] = ['all', 'unread', 'staff'];

export async function GET(req: Request) {
  try {
    const user = await requirePermission('whatsapp.view');
    // The store she stands in is the wall (F-12, A-124): her store's threads, and a thread of no store only if she enters every store.
    const { companyId, storeId, seesAllStores } = await requireContext();
    const wall = { companyId, storeId, seesAll: seesAllStores === true };
    const { searchParams } = new URL(req.url);
    const f = searchParams.get('filter') as ThreadFilter | null;
    const filter = f && FILTERS.includes(f) ? f : 'all';
    const [list, unread] = await Promise.all([
      listLandingThreads(wall, {
        filter,
        q: searchParams.get('q')?.slice(0, 100) ?? '',
        cursor: searchParams.get('cursor')?.trim() || undefined,
      }),
      unreadLandingThreads(wall),
    ]);
    // A phone the customer gave in the chat is a contact detail handed out: it adds to the reader's tally, as every list does.
    await noteCustomersHandedOut({
      companyId,
      storeId: null,
      user,
      where: 'رسائل اللاندينج',
      rows: list.threads.filter((t) => t.customerPhone).map((t) => ({ phone: t.customerPhone })),
    });
    return NextResponse.json({ ...list, unreadThreads: unread }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
