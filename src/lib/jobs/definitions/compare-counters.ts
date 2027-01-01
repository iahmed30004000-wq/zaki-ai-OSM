import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { createNotification } from '../../notification';
import { compareShadowCountry, watchedCountries, WATCH_WORDS } from '../../erp/stock-watch';
import { recordCounterWatch } from '../../erp/counter-watch';
import { catchUpCountry } from '../../erp/counter-catchup';

const TELL_ONCE_PER_MS = 6 * 3_600_000;

/**
 * «مطابقة عدّادات المخزون»: كل ساعة، لكل بلد مفتاحه ظل أو تشغيل، بتقارن العدّادات برفوف اليوم (نفس حساب الـbackfill) وبتبلّغ مدير الشركة لو في فرق (S26c).
 *
 * قبل المقارنة بيلحّق الطلبات اللي فاتت العدّاد (`counter-catchup.ts`: كشف شحن أكبر من حصّة المراقبة، صف كان مقفول…)، وعددها بينكتب بسطر الوظيفة. An order that moved between the catch-up and the
 * comparison is not a difference, so a country that differs is caught up and compared once more before it is judged.
 *
 * The comparison is READ ONLY by the database itself (`SET TRANSACTION … READ ONLY`): it writes no counter, no order, no stock. What the job writes beside the catch-up: the country's own record of the
 * comparison (`counter-watch.ts`, read by «الإدارة العامة» to count the clean days), and one notification when a difference is found (once per six hours per company). A country whose switch is off is not looked at; so with every country OFF (today) the whole job is one read.
 */
export const compareCountersJob: JobDefinition = {
  name: 'compare-counters',
  everySeconds: 3_600,
  description: 'مطابقة عدّادات المخزون مع الرفوف لكل بلد بوضع الظل',
  async run({ now }): Promise<JobResult> {
    const countries = await watchedCountries(db);
    let rows = 0;
    let told = 0;
    let settled = 0;
    const byCompany = new Map<string, number>();
    for (const c of countries) {
      const scope = { companyId: c.companyId, countryId: c.countryId };
      settled += (await catchUpCountry(db, scope)).settled;
      let r = await compareShadowCountry(db, scope);
      if (r.differences.length > 0) {
        const again = await catchUpCountry(db, scope);
        settled += again.settled;
        if (again.settled > 0) r = await compareShadowCountry(db, scope);
      }
      rows += r.differences.length;
      await recordCounterWatch(c.countryId, { at: now, differences: r.differences.length, problems: r.problems });
      byCompany.set(c.companyId, (byCompany.get(c.companyId) ?? 0) + r.differences.length);
    }
    for (const [companyId, n] of byCompany) {
      if (n === 0) continue;
      const already = await db.notification.findFirst({
        where: { companyId, type: 'SYSTEM_ALERT', title: WATCH_WORDS.differencesTitle, createdAt: { gte: new Date(now.getTime() - TELL_ONCE_PER_MS) } },
        select: { id: true },
      });
      if (already) continue;
      told += await createNotification({
        companyId,
        audience: { roles: ['COMPANY_ADMIN'] },
        title: WATCH_WORDS.differencesTitle,
        message: WATCH_WORDS.differencesMessage(n),
        type: 'SYSTEM_ALERT',
        link: '/settings',
      });
    }
    const caught = settled > 0 ? ` (لحّقنا ${settled} طلب)` : '';
    return { processed: countries.length, detail: countries.length === 0 ? 'ما في بلد بوضع الظل' : rows === 0 ? `${countries.length} بلد: صفر فروقات${caught}` : `${rows} فرق، نُبّه ${told} شخص${caught}` };
  },
};
