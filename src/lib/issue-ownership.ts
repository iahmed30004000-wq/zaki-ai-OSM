import type { SessionUser } from '@/types/auth';
import { can } from './authorization';
import { db } from './db';
import { deriveCoreState, getZone, type StateSource } from './order-state';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ONE ORDER SHE DOES NOT HOLD AND MAY STILL CORRECT (the owner, 28/11; the issues screen is gone, 9/12).
 *
 * «لما الموظفة ترفع إشكال، الطلب بيضل ظاهر عندها، ومعه الهاتف والعنوان وإمكانية التصحيح». Marking «رقم غلط» takes the order out of her hand, so without
 * this the edit door would not reach it again. The mark itself is closed by the save that changes the phone (`entry-issue.ts › closeMarksAfterCorrection`).
 * ═══════════════════════════════════════════════════════════════════════
 */

/** What the correction saves, with the version it read and the reason the door may ask for. Anything else is the ordinary door's business. */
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
  if (!can(user, 'orders.edit')) return null;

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
