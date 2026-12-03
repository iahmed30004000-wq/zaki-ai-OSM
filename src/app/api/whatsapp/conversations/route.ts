/**
 * GET /api/whatsapp/conversations — shared inbox list (permission-scoped,
 * tenant-scoped). Filters: status (OPEN/CLOSED), q (phone/name search),
 * assigned (me/all/unassigned/userId), connection (one number — so one country, 02/12). No fake data ever.
 *
 * A person who does not see every country sees only the conversations of her countries' numbers and of the company default
 * (`inboxCountryWhere`). Each row names its number and its country, for the list's badge and the filter.
 */
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requirePermission, tenantOf } from '@/lib/auth';
import { normalizePhoneNumber } from '@/lib/phone';
import { apiErrorResponse } from '@/lib/api-error';
import { noteCustomersHandedOut } from '@/lib/pii-alert';
import { typed } from '@/lib/text-search';
import { inboxWhere } from '@/lib/whatsapp/inbox-scope';
import { can } from '@/lib/authorization';
import { conversationBotView } from '@/lib/whatsapp/bot/state';
import { botAgent } from '@/lib/whatsapp/bot/settings';

export async function GET(req: Request) {
  try {
    // ONE read of who is asking: this door is polled every few seconds, and every read of the session
    // re-reads the user, the role and the grants (7 to 10 queries). `requirePermission` already returns the
    // user, so the company comes from it and not from a second `requireCompanyTenant` (RV182/RV183).
    const user = await requirePermission('whatsapp.view');
    const { companyId } = await tenantOf(user);
    const { searchParams } = new URL(req.url);

    const status = searchParams.get('status') === 'CLOSED' ? 'CLOSED' : 'OPEN';
    const assigned = searchParams.get('assigned')?.trim() || '';
    const q = searchParams.get('q')?.trim() || '';
    const cursor = searchParams.get('cursor')?.trim() || '';
    const connectionId = searchParams.get('connection')?.trim() || '';
    const where: any = { companyId, status, ...(connectionId ? { connectionId } : {}) };
    // A person limited to «المسندة إليه» sees hers and the unassigned ones (PR-13) — inside AND, beside the search's own OR.
    // And to her countries' numbers (one number per country, 02/12).
    const scope = await inboxWhere(user, companyId);
    if (scope.length) where.AND = scope;
    if (assigned === 'me') where.assignedUserId = user.id;
    else if (assigned === 'unassigned') where.assignedUserId = null;
    else if (assigned && assigned !== 'all') where.assignedUserId = assigned;
    if (q) {
      const norm = normalizePhoneNumber(q);
      where.OR = [
        { customerPhone: typed(norm || q) },
        { customerName: typed(q) },
      ];
    }

    const take = 50;
    const conversations = await db.whatsAppConversation.findMany({
      where,
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        assignedTo: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, phone: true } },
        // The number it lives on and that number's country: the list's badge and the filter (02/12).
        connection: { select: { id: true, phoneNumber: true, countryId: true, country: { select: { name: true } } } },
      },
    });
    const hasMore = conversations.length > take;
    const mayCustomer = can(user, 'customers.view_basic') || can(user, 'customers.view');
    // Contact details left the building; the tally is the person's, not
    // this screen's. See noteCustomersHandedOut.
    await noteCustomersHandedOut({ companyId, storeId: null, user, where: 'محادثات واتساب', rows: conversations });

    return NextResponse.json({
      // The linked customer's card needs the customer tier, as on the single conversation (PR-13, WA-2); the answer keeps its shape.
      // `bot`: the order bot's state per conversation, for the list's badge (paused, handed to staff, typing).
      conversations: conversations.slice(0, take).map((c) => ({ ...(mayCustomer ? c : { ...c, customer: null }), bot: conversationBotView(c) })),
      nextCursor: hasMore ? conversations[take - 1].id : null,
      botAgent: await botAgent(companyId),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
