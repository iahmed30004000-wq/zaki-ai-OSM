import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { createNotification } from '../../notification';
import { activeStores } from './shared';
import { differencesSettings } from '../../differences-box-settings';
import { listDifferences, rememberDifferencesCount } from '../../differences-box';

/**
 * «تنبيه يومي لحد ما يصير صفر» — the daily alert of «الفروقات» (item د).
 *
 * Once a day, store by store, behind the owner's switch: how many differences still wait for a person, to whoever reviews the matching
 * (`settlement.review`), with a link to the box. A count and a link only — no order, no customer — and nothing at all for a store whose
 * box reads zero, so the alert stops by itself the day the box is empty. Once per store per day, whatever the job is asked.
 */
export const differencesDigest: JobDefinition = {
  name: 'differences-digest',
  everySeconds: 86_400,
  description: 'تنبيه يومي بعدد «الفروقات» اللي بتستنى شخص، لحد ما يصير صفر',
  async run({ now }): Promise<JobResult> {
    let told = 0;
    let waiting = 0;
    for (const store of await activeStores()) {
      const settings = await differencesSettings(db, store.companyId);
      if (!settings.enabled) continue;
      // A bench store is nobody's work.
      if (store.isTest) continue;
      // Told today already: the box is not read again for nothing.
      const today = now.toISOString().slice(0, 10);
      const already = await db.notification.findFirst({
        where: { companyId: store.companyId, storeId: store.id, type: 'DIFFERENCES_WAITING', createdAt: { gte: new Date(`${today}T00:00:00.000Z`) } },
        select: { id: true },
      });
      if (already) continue;
      const { count } = await listDifferences(db, { companyId: store.companyId, storeId: store.id, minorUnit: store.country?.minorUnit ?? 2, settings, now });
      rememberDifferencesCount(store.companyId, store.id, count);
      if (count === 0) continue;
      waiting += count;
      await createNotification({
        companyId: store.companyId,
        storeId: store.id,
        audience: { permission: 'settlement.review' },
        title: `الفروقات: ${count} بتستنى`,
        message: 'افتح صندوق «الفروقات» بالمطابقة: كل نوع إله زر واحد. التنبيه بيوقف لحاله لما يصير الصندوق صفر.',
        type: 'DIFFERENCES_WAITING',
        link: '/finance/matching?mode=differences',
      });
      told++;
    }
    return { processed: told, detail: told ? `${waiting} فرق بيستنى، انبعت لـ${told} متجر` : 'ما في فروقات بتستنى' };
  },
};
