/**
 * THE DELIVERY-RATE GATE OF A COMMISSION RULE (ج٣ of the commission plan).
 *
 * «شرط نسبة التسليم أكثر من ٧٠٪»: a rule that pays only when the person's delivered share of what SHE confirmed in the span clears a line. The rule's own
 * numbers, none fixed here: the line (`gateMinRate`), whether the line itself passes (`gateInclusive`, default off = strictly more than), the smallest number
 * of confirmed orders the gate is read on (`gateMinSample`), and what a smaller sample means (`gateBelowSample`: HOLD = nothing is paid, PAY = the gate is not
 * applied). Pure: it is given counts and says yes or no.
 *
 * The rate is NOT the rounded whole-number one the tiers read: 70.4% rounds to 70 and would fail «more than 70». It is delivered ÷ confirmed, compared exactly.
 */
export const GATE_BELOW_SAMPLE = ['HOLD', 'PAY'] as const;
export type GateBelowSample = (typeof GATE_BELOW_SAMPLE)[number];

export interface GateRule {
  gateMinRate: number | null;
  gateInclusive?: boolean | null;
  gateMinSample?: number | null;
  gateBelowSample?: string | null;
}

export type GateVerdict =
  | { open: true; reason: null }
  | { open: false; reason: 'GATE_BELOW' | 'GATE_SAMPLE_SMALL' };

export function gateVerdict(rule: GateRule, counts: { confirmed: number; delivered: number }): GateVerdict {
  if (rule.gateMinRate == null) return { open: true, reason: null };
  const { confirmed, delivered } = counts;
  const tooSmall = confirmed <= 0 || (rule.gateMinSample != null && confirmed < rule.gateMinSample);
  if (tooSmall) {
    // Nobody confirmed anything: there is no rate to clear, so «PAY» (no gate) would pay on a gate nobody met — a rule that wants the gate ignored
    // below a floor says so with a floor, and an empty span is never one.
    if (confirmed > 0 && rule.gateBelowSample === 'PAY') return { open: true, reason: null };
    return { open: false, reason: 'GATE_SAMPLE_SMALL' };
  }
  // Whole hundredths on both sides, so 70 vs 70.00 and 70.5 never meet a float.
  const left = delivered * 10_000;
  const right = Math.round(rule.gateMinRate * 100) * confirmed;
  const clears = rule.gateInclusive ? left >= right : left > right;
  return clears ? { open: true, reason: null } : { open: false, reason: 'GATE_BELOW' };
}

/** Why a gate's numbers are not acceptable at the door — null when they are (or when the rule has no gate). */
export function gateProblem(rule: {
  period?: string | null;
  gateMinRate?: number | null;
  gateInclusive?: boolean | null;
  gateMinSample?: number | null;
  gateBelowSample?: string | null;
}): string | null {
  const any = rule.gateMinRate != null || rule.gateInclusive != null || rule.gateMinSample != null || rule.gateBelowSample != null;
  if (!any) return null;
  if (rule.gateMinRate == null) return 'حدّد نسبة التسليم الدنيا للحاجز';
  if (!Number.isFinite(rule.gateMinRate) || rule.gateMinRate < 0 || rule.gateMinRate > 100) return 'نسبة الحاجز من 0 إلى 100';
  // The column keeps hundredths: what is audited must be what is stored.
  if (Math.abs(rule.gateMinRate * 100 - Math.round(rule.gateMinRate * 100)) > 1e-9) return 'نسبة الحاجز بخانتين عشريتين على الأكثر';
  // «more than 100%» can never be met.
  if (rule.gateMinRate >= 100 && !rule.gateInclusive) return 'حاجز 100٪ لا يُتجاوز — فعّل «أو تساويها» أو خفّض النسبة';
  if (rule.gateMinSample != null && (!Number.isInteger(rule.gateMinSample) || rule.gateMinSample < 1 || rule.gateMinSample > 1_000_000)) return 'أقل عدد طلبات للحاجز رقم صحيح من 1 إلى 1,000,000';
  if (rule.gateBelowSample != null && !(GATE_BELOW_SAMPLE as readonly string[]).includes(rule.gateBelowSample)) return 'خيار العيّنة الصغيرة غير معروف';
  // The gate reads a whole span of DELIVERED orders, and an order is not delivered the hour its span closes: only «كل N يوم» waits (`settleLagDays`) before it
  // is read, so the rate is the settled one and the verdict does not depend on which hour the job happened to look.
  if (rule.period !== 'EVERY_N_DAYS') return 'الحاجز يحتاج فترة «كل N يوم» — لها أيام انتظار تستقر بعدها نسبة التسليم؛ مع كل طلب أو يومي أو أسبوعي أو شهري تُقاس قبل أن تُسلَّم الطلبات';
  return null;
}
