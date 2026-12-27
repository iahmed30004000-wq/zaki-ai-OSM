import type { JobDefinition } from '../runner';
import { watchdog } from './watchdog';
import { dailyBackup } from './daily-backup';
import { syncCourierStatus, POLL_BATCH } from './sync-courier-status';
import { releaseClaims } from './release-stale-claims';
import { surfacePostponed } from './surface-postponed';
import { staleReturns } from './stale-returns';
import { differencesDigest } from './differences-digest';
import { closingReminder } from './closing-reminder';
import { accrueCommission } from './accrue-commission';
import { accruePeriodCommission } from './accrue-period-commission';
import { deliverAppEvents } from './deliver-app-events';
import { deliverConversions } from './deliver-conversions';
import { proposePenaltiesJob } from './propose-penalties';
import { escalateChangeRequests } from './escalate-change-requests';
import { pullAdSpend } from './pull-ad-spend';
import { pullAdSpendNight } from './pull-ad-spend-night';
import { reserveReturning } from './reserve-returning-customers';
import { pruneAbandonedCarts } from './prune-abandoned-carts';
import { intakeFilter } from './intake-filter';
import { queueHealthJob } from './queue-health';
import { convertWaitingCartsJob } from './convert-waiting-carts';
import { pruneDeskRefusals } from './prune-desk-refusals';
import { refreshExchangeRatesJob } from './refresh-exchange-rates';
import { winbackLists } from './winback-lists';
import { rulesEngineEnds } from './rules-engine-ends';
import { erpSequenceJob } from './erp-sequence';
import { compareCountersJob } from './compare-counters';
import { scoreDigestJob } from './score-digest';
import { pruneAppKeys } from './prune-app-keys';

export {
  pruneAppKeys,
  scoreDigestJob,
  rulesEngineEnds,
  erpSequenceJob,
  compareCountersJob,
  winbackLists,
  pruneDeskRefusals,
  pullAdSpendNight,
  convertWaitingCartsJob,
  queueHealthJob,
  intakeFilter,
  pruneAbandonedCarts,
  releaseClaims,
  accrueCommission,
  POLL_BATCH,
  syncCourierStatus,
  surfacePostponed,
  staleReturns,
  differencesDigest,
  closingReminder,
  deliverAppEvents,
  deliverConversions,
  accruePeriodCommission,
  proposePenaltiesJob,
  escalateChangeRequests,
  pullAdSpend,
  reserveReturning,
  watchdog,
};

/**
 * The scheduled jobs.
 *
 * Each one calls the service that already owns the rule — releaseStaleClaims,
 * accrueForOrder, the courier adapter — rather than restating it. The job's
 * own job is to find the work, hand it over, and count what happened. A rule
 * implemented twice is a rule that will disagree with itself.
 *
 * Every job is idempotent: running it twice does the work once.
 *
 * One file per job in this folder; this file only gathers them. The names,
 * the intervals and the ORDER of `JOBS` are the contract with the run log —
 * never rename, retime or reorder one here.
 */

export const JOBS: JobDefinition[] = [
  watchdog,
  dailyBackup,
  syncCourierStatus,
  releaseClaims,
  surfacePostponed,
  staleReturns,
  closingReminder,
  accrueCommission,
  accruePeriodCommission,
  deliverAppEvents,
  deliverConversions,
  proposePenaltiesJob,
  escalateChangeRequests,
  pullAdSpend,
  // Appended, never inserted: the order of this list is the contract with the run log.
  reserveReturning,
  // «السلات المهجورة» (contract oms-lp.v1 §9): a finished cart is deleted after the company's retention days.
  pruneAbandonedCarts,
  // «فلتر الاستقبال» (Confirmation Center v2, step C1): a flag on a repeated or oddly-shaped new order. Behind its own company switch.
  intakeFilter,
  // «صحة الطابور» (Confirmation Center v2, step D2): alerts the supervisors and the company admin. Behind the queue-priority key; writes notifications only.
  queueHealthJob,
  // «السلات المهجورة» → «الطلبات» (the owner, 17/11): the carts with a name and a phone that waited become orders, twenty a run, behind the company's switch.
  convertWaitingCartsJob,
  // «سحب الإنفاق بعد منتصف الليل» (the owner, 17/11): the 06:00 pull again at 00:10 Asia/Amman, so yesterday is whole before the media buyer's 00:35 night round.
  pullAdSpendNight,
  // «سجل الرفض» (19/11): the confirmation desk's refusal rows are kept 90 days, deleted in bounded passes.
  pruneDeskRefusals,
  // «سعر الصرف التلقائي» (23/11, F8): the fiat rates and the USDT price, once a day, from two public sources with no key.
  refreshExchangeRatesJob,
  // «قوايم الاسترجاع» (25/11, F12): the 3-day return of untouched list rows and the one-shift move to an active agent. Lists only.
  winbackLists,
  // «نهاية القواعد العابرة» (RE2f): a one-off of the rules engine that ended is written down as ended, with an audit line and a notice. Never touches an order.
  rulesEngineEnds,
  // «الإدارة العامة» (S26c, 11/12): the staged stock events are numbered every two minutes (and an alert if one is stuck), and the counters are compared with the shelves every hour for the countries in SHADOW. Neither writes stock.
  erpSequenceJob,
  compareCountersJob,
  // «سكور التأكيد اليومي» (14/12): the day's score of the girls, store by store, to the person the owner named on Telegram. OFF until switched on; no clock time (its hour is the company's setting).
  scoreDigestJob,
  // «مفاتيح الطلب» (F-04 review, 16/12): the app doors' kept answers (`app:` rows of the idempotency ledger) go after 7 days. Nothing else in the ledger is touched.
  pruneAppKeys,
  // «الفروقات» (item د of «تصليح المطابقة والحالات», 27/12): once a day, store by store, the count still waiting for a person, to whoever reviews the matching — behind the owner's switch, and silent at zero.
  differencesDigest,
];

export function jobByName(name: string): JobDefinition | undefined {
  return JOBS.find((j) => j.name === name);
}
