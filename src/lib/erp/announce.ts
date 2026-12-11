import { db } from '../db';
import { pokeErp, recordAndPoke, recordErpEvent } from './outbox';
import { courierFacts, productFact, storeFact } from './registry';
import { erpLinkSwitch } from './switch';

/**
 * «TELL THE ERP» — the one line the three save doors call after they saved.
 *
 * Each helper reads the thing back as the registry would show it, writes it to the outbox and pokes the ERP. Never throws, and with the
 * link off it costs one read of one settings row and writes nothing. The save has already committed by the time these run: an announcement
 * lost to a crash is healed by the ERP's own registry pull (`pull-oms-registry`), so these do not hold the save hostage.
 */
export async function announceProduct(companyId: string, productId: string): Promise<void> {
  try {
    if (!(await erpLinkSwitch(db, companyId))) return;
    await recordAndPoke(db, { companyId, type: 'product.changed', build: (tx) => productFact(tx, companyId, productId) });
  } catch (e) {
    console.error('announceProduct failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}

export async function announceStore(companyId: string, storeId: string): Promise<void> {
  try {
    if (!(await erpLinkSwitch(db, companyId))) return;
    await recordAndPoke(db, { companyId, type: 'store.changed', build: (tx) => storeFact(tx, companyId, storeId) });
  } catch (e) {
    console.error('announceStore failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}

/** A courier with no store works in every country, so one event per country. */
export async function announceCourier(companyId: string, courierId: string): Promise<void> {
  try {
    if (!(await erpLinkSwitch(db, companyId))) return;
    const first = await courierFacts(db, companyId, courierId);
    if (first.length === 0) return;
    // One transaction for every country's event (one lock on the counter row, not N), then one poke. Each event is built under the lock.
    const wrote = await db.$transaction(async (tx) => {
      let n = 0;
      for (let i = 0; i < first.length; i++) {
        const seq = await recordErpEvent(tx, { companyId, type: 'courier.changed', build: async (t) => (await courierFacts(t, companyId, courierId))[i] ?? null });
        if (seq !== null) n += 1;
      }
      return n;
    });
    if (wrote > 0) await pokeErp(companyId);
  } catch (e) {
    console.error('announceCourier failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}
