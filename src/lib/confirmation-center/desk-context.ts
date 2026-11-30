import { hasFullAccess } from '../authorization';
import { db } from '../db';
import { shiftCalendar } from '../employee-shift';
import { resolveAudience } from '../notification-audience';
import { cadenceWorkWindow } from '../no-answer-cadence';
import { hhmmToMinutes } from '../work-hours';
import type { CenterAgent, OfferPrice } from './conflicts';
import { readWinbackProductOffers } from '../winback-offers';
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

/**
 * WHAT EACH OFFER CHARGES, for the products these offer ids belong to — this company's only: the offer's own price (its own reduction already taken,
 * `toOfferView`), SIBLING offers of the same product included, because «the bigger offer must stay dearer» is judged against all of them. LIVE offers only,
 * through the one reader of the winback offers (`readWinbackProductOffers`): a stopped product or a finished offer never appears, so a discount named on one
 * is «unknown» and refused. An id that is not an offer of ours names nothing. The rule's discount is not applied here — the validator applies it.
 */
export async function readOfferPrices(companyId: string, offerIds: readonly string[]): Promise<OfferPrice[]> {
  const ids = [...new Set(offerIds)];
  if (ids.length === 0) return [];
  const named = await db.offer.findMany({
    where: { companyId, id: { in: ids } },
    select: { productId: true, product: { select: { id: true, name: true, storeId: true } } },
  });
  // A product is read for its own store (a company-wide product, with none, for any).
  const byStore = new Map<string, Map<string, string>>();
  for (const o of named) {
    const key = o.product.storeId ?? '';
    byStore.set(key, (byStore.get(key) ?? new Map()).set(o.product.id, o.product.name));
  }
  const out: OfferPrice[] = [];
  for (const [storeId, products] of byStore) {
    const { offers } = await readWinbackProductOffers(db, { companyId, storeId, productIds: [...products.keys()], minorUnit: WINBACK_MINOR_UNIT });
    for (const [productId, live] of offers) {
      for (const o of live) {
        out.push({ offerId: o.id, productId, productName: products.get(productId) ?? '', offerName: o.name, units: o.quantity + o.freeQuantity, price: o.price });
      }
    }
  }
  return out;
}

/** The precision `winbackSiblingConflicts` rounds to — prices are read at the same one. */
const WINBACK_MINOR_UNIT = 3;
