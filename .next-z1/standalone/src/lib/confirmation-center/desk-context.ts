import { hasFullAccess } from '../authorization';
import { db } from '../db';
import { shiftCalendar } from '../employee-shift';
import { resolveAudience } from '../notification-audience';
import { cadenceWorkWindow } from '../no-answer-cadence';
import { hhmmToMinutes } from '../work-hours';
import type { CenterAgent, OfferPrice } from './conflicts';
import { readSeats, seatAgents } from './turn-seats';

/**
 * WHAT THE CONFLICT CHECK NEEDS FROM THE DATABASE, AND NOTHING ELSE. Read only.
 */

export interface DeskCountry {
  timezone: string;
  workHoursStart?: string | null;
  workHoursEnd?: string | null;
  weekendDays?: number[] | null;
}

/**
 * THE DESK OF A STORE: whoever can pull in it — asked of the permission engine, so a role, a personal «سماح» and a «منع» all count. The owner (full access) holds
 * every key without being at the desk, so he is not counted.
 *
 * In name order, with nobody's special hour and everybody taking winback — as today. Rest days and attendance are not read: a save is judged on the whole desk
 * (`conflicts.ts`).
 */
export async function readDeskBase(companyId: string, storeId: string, country: DeskCountry): Promise<CenterAgent[]> {
  const people = (await resolveAudience({ companyId, storeId, audience: { permission: 'confirmation.pull' } })).filter((p) => !hasFullAccess(p));
  if (people.length === 0) return [];
  const shifts = await db.user.findMany({
    where: { id: { in: people.map((p) => p.id) }, companyId },
    select: { id: true, shiftStart: true, shiftEnd: true, restDays: true },
  });
  const shiftOf = new Map(shifts.map((s) => [s.id, s]));
  const window = cadenceWorkWindow(country.workHoursStart, country.workHoursEnd);
  const calendar = { workHoursStart: window.start, workHoursEnd: window.end, weekendDays: country.weekendDays ?? [], timezone: country.timezone };
  return people
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar') || a.id.localeCompare(b.id))
    .map((p) => {
      const own = shiftCalendar(shiftOf.get(p.id) ?? null, calendar);
      return {
        id: p.id,
        name: p.name,
        workFrom: hhmmToMinutes(own.workHoursStart) ?? hhmmToMinutes(window.start)!,
        workTo: hhmmToMinutes(own.workHoursEnd) ?? hhmmToMinutes(window.end)!,
        takesWinback: true,
        noAnswerHour: null,
        winbackHour: null,
      };
    });
}

/** The desk as it sits: turn order and each turn's own rules from the store's seats (`turn-seats.ts`); whoever has no seat comes after, as today. */
export async function readDeskAgents(companyId: string, storeId: string, country: DeskCountry): Promise<CenterAgent[]> {
  const base = await readDeskBase(companyId, storeId, country);
  return base.length === 0 ? base : seatAgents(base, await readSeats(db, companyId, storeId));
}

/** The offers these ids name, as the products price them now — this company's only. An id that is not here is not an offer of ours. */
export async function readOfferPrices(companyId: string, offerIds: readonly string[]): Promise<OfferPrice[]> {
  const ids = [...new Set(offerIds)];
  if (ids.length === 0) return [];
  const offers = await db.offer.findMany({
    where: { companyId, id: { in: ids } },
    select: { id: true, productId: true, name: true, quantity: true, freeQuantity: true, sellingPrice: true, product: { select: { name: true } } },
  });
  return offers.map((o) => ({
    offerId: o.id,
    productId: o.productId,
    productName: o.product.name,
    offerName: o.name,
    units: o.quantity + o.freeQuantity,
    price: o.sellingPrice,
  }));
}
