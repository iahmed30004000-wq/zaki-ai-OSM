import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { APP_KEY_PREFIX, PUBLIC_KEY_PREFIX } from '../../v1/idempotency';

/**
 * HOW LONG A KEPT ANSWER OF THE ORDER DOORS IS KEPT: 7 DAYS (F-04 review · AU-F04-1).
 *
 * A technical constant, not a business number. It has to outlive the longest wait before a retry: the browser's forms
 * retry within minutes, and the «Zaki Orders» phone app sends a queued order once it has network again. Nothing in this
 * repository or its docs names how long that queue may hold an order, so a week is taken — longer than any phone stays
 * offline and still sells. A retry later than this is a new order (the duplicates rules see it), exactly as it was for
 * every order before the key existed.
 */
export const APP_KEY_KEEP_DAYS = 7;

/**
 * «مفاتيح الطلب» — THE LEDGER'S `app:` ROWS GO AFTER `APP_KEY_KEEP_DAYS`.
 *
 * Each row keeps the first answer of `POST /api/orders` or `POST /api/orders/ai-intake` (the created order as its maker may
 * read it, with the delivery address), so it is not kept for ever. Only the rows of the app doors (`app:<user>:<key>`) go;
 * the system API's keys (`/api/v1`), the notices' (`notify:`) and the ERP door's (`erp:`) are never touched. Company by
 * company, through the table's `[companyId, createdAt]` index. A claim left unanswered (status 0) older than that goes with
 * them, so a key a crashed request held is free again after a week. Idempotent: a second run the same day finds nothing.
 */
export const pruneAppKeys: JobDefinition = {
  name: 'prune-app-keys',
  everySeconds: 86_400,
  description: `حذف مفاتيح تكرار الطلب (من الشاشة وتطبيق الجوال) الأقدم من ${APP_KEY_KEEP_DAYS} أيام`,
  async run({ now }): Promise<JobResult> {
    const before = new Date(now.getTime() - APP_KEY_KEEP_DAYS * 24 * 60 * 60 * 1000);
    const companies = await db.company.findMany({ select: { id: true } });
    let removed = 0;
    for (const { id: companyId } of companies) {
      const { count } = await db.idempotencyRecord.deleteMany({
        where: { companyId, createdAt: { lt: before }, OR: [{ key: { startsWith: APP_KEY_PREFIX } }, { key: { startsWith: PUBLIC_KEY_PREFIX } }] },
      });
      removed += count;
    }
    return { processed: removed, detail: removed ? `حُذف ${removed} مفتاح طلب قديم` : 'لا مفاتيح طلب قديمة' };
  },
};
