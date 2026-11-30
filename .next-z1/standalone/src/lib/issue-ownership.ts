import type { Prisma } from '@prisma/client';
import type { SessionUser } from '@/types/auth';
import { can } from './authorization';
import { mustHoldToWork } from './confirmation-queue';
import { db } from './db';
import { mayWatchDesks } from './desk-watch';
import { deriveCoreState, getZone, type StateSource } from './order-state';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHOSE ENTRY ISSUES SHE SEES, AND WHAT SHE MAY STILL CORRECT (the owner, 28/11).
 *
 * «الموظفة بتشوف إشكالات طلباتها بس، والمشرفة والمالك بيشوفوا الكل»، و«لما الموظفة ترفع إشكال، الطلب بيضل ظاهر عندها، ومعه الهاتف والعنوان وإمكانية
 * التصحيح، لحد ما ينسكر الإشكال». Raising an issue takes the order out of her hand, so without this neither the list nor the edit door would reach it again.
 *
 * NO ROLE AND NO NAME IS ASKED. «The agent» is whoever the desk already binds to «اسحبي الطلب أول» and who does not watch the desks (`mayWatchDesks`): a
 * supervisor who watches, a manager, the owner and a moderator keep the list they had.
 * ═══════════════════════════════════════════════════════════════════════
 */
export function seesOnlyHerIssues(user: SessionUser): boolean {
  return mustHoldToWork((permission) => can(user, permission)) && !mayWatchDesks(user);
}

/** Hers: she raised it, or the order is in her hand, or she entered it. */
export function hersAmongIssues(userId: string): Prisma.OrderIssueWhereInput {
  return { OR: [{ raisedById: userId }, { order: { claimedById: userId } }, { order: { moderatorId: userId } }] };
}

/** THE ONE NARROWING of «an open issue» for the person asking: nothing for whoever reads the whole list. The list, its close door and both counts spread it. */
export function ownIssuesFilter(user: SessionUser): Prisma.OrderIssueWhereInput {
  return seesOnlyHerIssues(user) ? hersAmongIssues(user.id) : {};
}

/** What «صحّح البيانات» saves, with the version it read and the reason the door may ask for. Anything else is the ordinary door's business. */
const CORRECTION_FIELDS: readonly string[] = ['customerName', 'customerPhone', 'customerAddress', 'regionId'];
const BESIDE_THEM: readonly string[] = ['expectedVersion', 'reason'];

/**
 * THE ONE ORDER SHE DOES NOT HOLD AND MAY STILL SAVE: an issue SHE raised is open on it, it is still at the confirmation stage, and the request carries
 * nothing but the correction. The caller asks this only after the ordinary rules have refused her, so nobody's reach is decided here twice.
 * Returns the order, or null — and null keeps the door's own refusal.
 */
export async function orderSheMayStillCorrect(
  user: SessionUser,
  scope: { companyId: string; storeId: string },
  orderId: string,
  body: Record<string, unknown>
) {
  const sent = Object.keys(body).filter((key) => body[key] !== undefined);
  if (!sent.some((key) => CORRECTION_FIELDS.includes(key))) return null;
  if (sent.some((key) => !CORRECTION_FIELDS.includes(key) && !BESIDE_THEM.includes(key))) return null;
  if (!can(user, 'confirmation.issues_correct') || !can(user, 'orders.edit')) return null;

  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order || order.companyId !== scope.companyId || order.storeId !== scope.storeId) return null;
  const zone = getZone(deriveCoreState(order as StateSource));
  if (zone !== 'INTAKE' && zone !== 'CONFIRMATION') return null;

  const hers = await db.orderIssue.findFirst({
    where: { companyId: scope.companyId, orderId, status: 'OPEN', raisedById: user.id },
    select: { id: true },
  });
  return hers ? order : null;
}
