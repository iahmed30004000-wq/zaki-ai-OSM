import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { parseCompanySettings } from '../../score-digest/config';
import { isDue, sendDigest } from '../../score-digest/run';

/**
 * «سكور التأكيد اليومي» — the day's score of the confirmation girls, sent to the person the owner named on Telegram (`src/lib/score-digest/`).
 *
 * OFF until the owner switches it on in «الإعدادات ← الربط». The hour and the zone are the company's own settings (default 22:00, Asia/Amman),
 * so the job wakes every 15 minutes and sends once per local day, from that hour on — a failed send is tried again on the next wake until
 * the day ends, and a day that went out is marked and never sent twice. No clock time on the job itself: a job has ONE (`schedule.ts`), and
 * this hour is not the scheduler's.
 */
export const scoreDigestJob: JobDefinition = {
  name: 'score-digest',
  everySeconds: 900,
  description: 'ملخص سكور التأكيد اليومي لتيليجرام (لكل متجر بنات المتجر، بالساعة اللي بتختارها)',
  async run({ now }): Promise<JobResult> {
    const companies = await db.company.findMany({ select: { id: true, settings: true } });
    let sent = 0;
    let waiting = 0;
    for (const c of companies) {
      const cfg = parseCompanySettings(c.settings);
      if (!isDue(cfg, now)) continue;
      const out = await sendDigest(c.id, cfg, now, true);
      if (out.sent) sent++;
      else waiting++;
    }
    return { processed: sent, detail: sent || waiting ? `${sent} أُرسل · ${waiting} بانتظار الربط أو البوت` : 'لا شي مستحق' };
  },
};
