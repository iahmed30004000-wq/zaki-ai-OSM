import { db } from '../db';
import { recordAndPoke } from './outbox';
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
    const data = await productFact(db, companyId, productId);
    if (data) await recordAndPoke(db, { companyId, type: 'product.changed', data });
  } catch (e) {
    console.error('announceProduct failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}

export async function announceStore(companyId: string, storeId: string): Promise<void> {
  try {
    if (!(await erpLinkSwitch(db, companyId))) return;
    const data = await storeFact(db, companyId, storeId);
    if (data) await recordAndPoke(db, { companyId, type: 'store.changed', data });
  } catch (e) {
    console.error('announceStore failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}

/** A courier with no store works in every country, so one event per country. */
export async function announceCourier(companyId: string, courierId: string): Promise<void> {
  try {
    if (!(await erpLinkSwitch(db, companyId))) return;
    for (const data of await courierFacts(db, companyId, courierId)) {
      await recordAndPoke(db, { companyId, type: 'courier.changed', data });
    }
  } catch (e) {
    console.error('announceCourier failed (non-fatal):', (e as Error)?.name || 'unknown');
  }
}
