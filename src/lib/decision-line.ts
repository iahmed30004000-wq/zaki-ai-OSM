import { EXCHANGE_AR, PARKED, PARKED_AR, RESOLUTION_AR, RESOLUTIONS, isExchange, type Resolution } from './settlement-difference';

/**
 * THE WORD A MATCHING CARD CARRIES ONCE IT HAS BEEN ANSWERED — in the words the card itself uses, and nothing new.
 *
 * `null` while nobody has answered: the card stays whole. The same four sayings `DifferenceActions` draws on its answered cell
 * («اعتُمد رقم الشركة» · «رقمنا هو المعتمد» · «طلب تبديل» · «قيد المراجعة»), so a folded line and the open card never disagree.
 * Anything else a row was answered with is shown as it was written.
 */
export function decisionWord(m: { resolution?: string | null; resolutionKind?: string | null }): string | null {
  if (!m.resolution) return null;
  if (isExchange(m)) return EXCHANGE_AR;
  if ((RESOLUTIONS as readonly string[]).includes(m.resolution)) return RESOLUTION_AR[m.resolution as Resolution];
  return m.resolution === PARKED ? PARKED_AR : m.resolution;
}
