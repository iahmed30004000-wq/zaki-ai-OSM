/**
 * «الشركة صارت تقول عكس حالتنا» (item ب) — PURE, no imports, read by the sweep that keeps asking and by the tracking screen's red line.
 *
 * An order we closed — «مسلَّم» (or delivered in part) and not settled, or «مرتجع» the returns desk has not counted — is still asked
 * about. The company's newest word is AGAINST it when it says the other way round: «راجع» / «ملغاة» on a delivered order, «تم التوصيل» /
 * «جزئي» on a returned one. Any other word (a postponement, the same word) is not against it. The state never moves on this: a person
 * presses the fix that already exists («تراجع عن التسليم» or «تراجع عن المرتجع»).
 */
const DELIVERED_STATES = ['DELIVERED', 'PARTIALLY_DELIVERED'];

export type AgainstKind = 'DELIVERED_BUT_RETURNED' | 'RETURNED_BUT_DELIVERED';

export function wordAgainst(shippingStatus: string, saidStatus: string | null | undefined): AgainstKind | null {
  if (!saidStatus) return null;
  if (DELIVERED_STATES.includes(shippingStatus) && (saidStatus === 'RETURNED' || saidStatus === 'CANCELLED')) return 'DELIVERED_BUT_RETURNED';
  if (shippingStatus === 'RETURNED' && DELIVERED_STATES.includes(saidStatus)) return 'RETURNED_BUT_DELIVERED';
  return null;
}

/** The word that agrees with a closed state — kept again as a line when the newest line says otherwise, so a later change is new again. */
export function agreesWithClosed(shippingStatus: string, saidStatus: string | null | undefined): boolean {
  if (!saidStatus) return false;
  if (shippingStatus === 'RETURNED') return saidStatus === 'RETURNED';
  return DELIVERED_STATES.includes(shippingStatus) && saidStatus === shippingStatus;
}

/** What the red line and the alert say — the fix named by the button that already exists. */
export const AGAINST_AR: Record<AgainstKind, { line: string; fix: string }> = {
  DELIVERED_BUT_RETURNED: { line: 'الشركة صارت تقول إنه راجع، وعنا مسلَّم — الحالة ما تغيّرت', fix: '«تراجع عن التسليم»' },
  RETURNED_BUT_DELIVERED: { line: 'الشركة صارت تقول إنه انسلّم، وعنا مرتجع — الحالة ما تغيّرت', fix: '«تراجع عن المرتجع» وبعدين «استلم»' },
};
