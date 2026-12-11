import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { createNotification } from '../../notification';
import { sequenceErpOutbox } from '../../erp/sequencer';
import { stuckStaged, WATCH_WORDS } from '../../erp/stock-watch';

/** A staged event waits at most this long before somebody is told (the events page and every poke number it at once; this is the safety net when nobody asks). */
export const STUCK_AFTER_MS = 10 * 60_000;
const TELL_ONCE_PER_MS = 6 * 3_600_000;

/**
 * «ترقيم أحداث المخزون»: يرقّم كل دقيقتين الأحداث المنتظرة (`erp_outbox_pending`) لكل شركة عندها أحداث، ويبلّغ مدير الشركة لو حدث انتظر أكتر من عشر دقائق (S26c).
 *
 * The numbering is `sequenceErpOutbox` as the events page calls it — one short transaction per company, never waiting for a writer. With the link off nothing is ever staged and
 * the whole job is one read. It writes the outbox and, when something is stuck, a notification (once per six hours per company); no order, no counter, no stock.
 */
export const erpSequenceJob: JobDefinition = {
  name: 'erp-sequence',
  everySeconds: 120,
  description: 'ترقيم أحداث المخزون المنتظرة وتنبيه لو علقت',
  async run({ now }): Promise<JobResult> {
    const waiting = await db.$queryRaw<{ company_id: string }[]>`SELECT DISTINCT "company_id" FROM "erp_outbox_pending" ORDER BY "company_id" LIMIT 200`;
    let numbered = 0;
    for (const w of waiting) numbered += await sequenceErpOutbox(w.company_id);
    let told = 0;
    for (const s of await stuckStaged(db, STUCK_AFTER_MS, now)) {
      const link = '/settings';
      const already = await db.notification.findFirst({
        where: { companyId: s.companyId, type: 'SYSTEM_ALERT', title: WATCH_WORDS.stuckTitle, createdAt: { gte: new Date(now.getTime() - TELL_ONCE_PER_MS) } },
        select: { id: true },
      });
      if (already) continue;
      told += await createNotification({
        companyId: s.companyId,
        audience: { roles: ['COMPANY_ADMIN'] },
        title: WATCH_WORDS.stuckTitle,
        message: WATCH_WORDS.stuckMessage(s.waiting, Math.round(s.oldestMs / 60_000)),
        type: 'SYSTEM_ALERT',
        link,
      });
    }
    return { processed: numbered, detail: numbered || told ? `رُقّم ${numbered} حدث، ونُبّه ${told} شخص` : 'ما في أحداث منتظرة' };
  },
};
