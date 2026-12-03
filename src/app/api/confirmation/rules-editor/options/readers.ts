import { db } from '@/lib/db';
import type { Option, OptionReaders } from '@/lib/confirmation-center/rules-engine/registry';

/**
 * THE LIVE LISTS BEHIND THE EDITOR'S FIELDS (RE3b) — the readers the registry's `options` ask for (`OptionReaders`), over THIS company and THIS store. Each reads ids and names and
 * NOTHING else: no price, no customer, no order beyond the grouped channel names. Each fetches one row over the cap, so the door can say a list was cut.
 */
export const OPTIONS_CAP = 500;
const ASK = OPTIONS_CAP + 1;

export function liveReaders(scope: { companyId: string; storeId: string; countryId: string }): OptionReaders {
  const { companyId, storeId, countryId } = scope;
  return {
    // The channels this store's orders really came through (the same question as `/api/orders/sources`, which asks `orders.view`; this door asks `rules_view`), most used first.
    sources: async (): Promise<Option[]> => {
      const rows = await db.order.groupBy({ by: ['source'], where: { companyId, storeId }, _count: { _all: true } });
      return rows
        .filter((r) => typeof r.source === 'string' && r.source.trim() !== '')
        .sort((a, b) => b._count._all - a._count._all || String(a.source).localeCompare(String(b.source), 'ar'))
        .slice(0, ASK)
        .map((r) => ({ value: r.source as string, labelAr: r.source as string }));
    },
    products: async (): Promise<Option[]> => {
      const rows = await db.product.findMany({ where: { companyId, storeId }, orderBy: { name: 'asc' }, take: ASK, select: { id: true, name: true } });
      return rows.map((r) => ({ value: r.id, labelAr: r.name }));
    },
    // An offer belongs to a product, and a product to a store: the offer is named with its product so two «عرض ٢+١» are told apart. Its price is never read.
    offers: async (): Promise<Option[]> => {
      const rows = await db.offer.findMany({ where: { companyId, product: { storeId } }, orderBy: { name: 'asc' }, take: ASK, select: { id: true, name: true, product: { select: { name: true } } } });
      return rows.map((r) => ({ value: r.id, labelAr: `${r.name} — ${r.product.name}` }));
    },
    // The governorates / regions of the store's COUNTRY.
    regions: async (): Promise<Option[]> => {
      const rows = await db.region.findMany({ where: { countryId, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], take: ASK, select: { id: true, name: true } });
      return rows.map((r) => ({ value: r.id, labelAr: r.name }));
    },
    // The store's job roles (a role names no person).
    roles: async (): Promise<Option[]> => {
      const rows = await db.confirmationJobRole.findMany({ where: { companyId, storeId, isActive: true }, orderBy: { createdAt: 'asc' }, take: ASK, select: { id: true, name: true } });
      return rows.map((r) => ({ value: r.id, labelAr: r.name }));
    },
  };
}
