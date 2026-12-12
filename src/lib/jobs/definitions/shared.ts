import { db } from '../../db';

/** Why an order earned nobody anything, in words. */
export const SKIP_AR: Record<string, string> = {
  NO_RULE: 'بلا قاعدة عمولة تغطّيها',
  RETURNED: 'مرتجعة',
  NOT_DELIVERED: 'غير مسلَّمة',
  ALREADY_ACCRUED: 'محتسَبة مسبقاً',
  BELOW_MINIMUM: 'دون الحد الأدنى لعدد الطلبات',
  NO_TIER: 'خارج شرائح القاعدة',
  NOTHING_EARNED: 'لم تستحق شيئاً',
  GATE_BELOW: 'لم تتجاوز حاجز نسبة التسليم',
  GATE_SAMPLE_SMALL: 'عيّنة الحاجز أصغر من الحد',
  RULE_NOT_IN_FORCE_ALL_SPAN: 'قاعدة لم تغطِّ الفترة كاملة',
  TEAM_SHARE_REVERSED: 'حصّة مشرف عُكست مع عمولة عضو الفريق',
};

/** Every active store, with the country facts its rules depend on. */
export async function activeStores() {
  return db.store.findMany({
    where: { status: 'ACTIVE' },
    select: {
      id: true,
      companyId: true,
      countryId: true,
      // The bench mark (`test-store.ts`): a job that must not count a bench store asks it here (B2: period commission).
      isTest: true,
      country: {
        select: {
          id: true, name: true, code: true, minorUnit: true, currencyCode: true,
          workHoursStart: true, workHoursEnd: true, weekendDays: true, timezone: true,
        },
      },
    },
  });
}
