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
  if (rule.gateMinRate < 0 || rule.gateMinRate > 100) return 'نسبة الحاجز من 0 إلى 100';
  if (rule.gateMinSample != null && (!Number.isInteger(rule.gateMinSample) || rule.gateMinSample < 1)) return 'أقل عدد طلبات للحاجز رقم صحيح من 1';
  if (rule.gateBelowSample != null && !(GATE_BELOW_SAMPLE as readonly string[]).includes(rule.gateBelowSample)) return 'خيار العيّنة الصغيرة غير معروف';
  // The gate reads a whole span; a rule paid with each order has none to read.
  if ((rule.period ?? 'PER_ORDER') === 'PER_ORDER') return 'الحاجز يحتاج فترة (يومي أو أسبوعي أو شهري أو كل N يوم) — القاعدة مع كل طلب لا تعرف النسبة قبل نهاية الفترة';
  return null;
}
