/**
 * ═══════════════════════════════════════════════════════════════════════
 * «قيد عكسي» ON MONEY THAT HAS AN OWNER — WHAT IT LEAVES BEHIND (F-27 of the audit, A-074, the owner's open decision D-20).
 *
 * The wallet screen's reversal writes the opposite movement and nothing else. For most movements that is the whole story, but four
 * kinds of movement are the money of a row in another ledger, and the reversal does NOT undo that row:
 *
 *   referenceType       written by                                    what stays as it was after the reversal
 *   ─────────────────   ───────────────────────────────────────────   ─────────────────────────────────────────────────────────
 *   MANUAL_COLLECTION   «استلمت منه» (`ops/tracking/collect`)          the orders stay «مسوّاة», their commission payable, and no
 *                                                                     door collects them again (both skip a SETTLED order)
 *   STATEMENT           the approval of a courier statement            the statement stays approved (its orders settled once its
 *                       (`finance/statements/[id]`, one per receipt)   matching is closed), and it is never approved again
 *   PAYSLIP             «اصرف الراتب» (`lib/payroll.ts`)               the payslip stays paid, its deductions taken; the period
 *                                                                     cannot be paid again (`ALREADY_PAID`)
 *   COMMISSION_PERIOD   «صرف» of the commission (`commission-payout`)  the entries stay PAID and are never paid again
 *
 * The other kinds have an owner too, but their reversal already carries it, so they are not in this list:
 *   EXPENSE → the expense is cancelled with it (`markExpenseVoided`); TRANSFER → every leg is reversed together; PARTNER_DRAW → the
 *   reversal stays the partner's at the same value and his statement counts the pair as nothing. A movement with NO reference (a hand
 *   «تسوية» / «أخرى», and every older hand row) belongs to no ledger: its reversal undoes all there is. `ORDER` is named in the schema
 *   but no code writes it; an unknown kind is not refused (it is not known to have an owner that stays).
 *
 * D-20 is not answered. So (option «ج») the reversal stays exactly what it was, and the dialog says, before the press, what the
 * movement belongs to and what will not be undone. And (option «أ») a company switch, OFF by default (`reversal-owner-switch.ts`),
 * makes `reverseMovement` refuse these four kinds with the sentence below. Neither changes a figure: no arithmetic is touched.
 *
 * Pure: no database. The screen and the server read the same words.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const OWNED_REFERENCE_TYPES = ['MANUAL_COLLECTION', 'STATEMENT', 'PAYSLIP', 'COMMISSION_PERIOD'] as const;
export type OwnedKind = (typeof OWNED_REFERENCE_TYPES)[number];

/** The owner's kind of a movement whose reversal leaves that owner as it was — or null for every other movement. */
export function ownedKindOf(referenceType: string | null | undefined): OwnedKind | null {
  return (OWNED_REFERENCE_TYPES as readonly string[]).includes(referenceType ?? '') ? (referenceType as OwnedKind) : null;
}

/** What the owner is, read from its own row (`movement-owner.ts`). Order numbers and counts only: never a customer. */
export type MovementOwner =
  /** `maybeMore`: the press's audit row was missing, so only the first order is known and the sentence says there may be others. */
  | { kind: 'MANUAL_COLLECTION'; orderNumbers: string[]; maybeMore?: boolean }
  | { kind: 'STATEMENT'; reference: string | null; matchingClosed: boolean }
  | { kind: 'PAYSLIP'; periodStart: string | null; periodEnd: string | null }
  | { kind: 'COMMISSION_PERIOD'; entries: number | null };

/** At most this many order numbers are written in the sentence; the rest are counted. */
export const OWNER_ORDERS_SHOWN = 5;

function ordersPhrase(numbers: string[], maybeMore = false): string {
  if (numbers.length === 0) return 'لطلبات';
  if (maybeMore) return `للطلب #${numbers[0]} (وممكن غيره بنفس التحصيل)`;
  const shown = numbers.slice(0, OWNER_ORDERS_SHOWN).map((n) => `#${n}`).join(' · ');
  const rest = numbers.length - OWNER_ORDERS_SHOWN;
  const count = numbers.length === 1 ? 'طلب واحد' : `${numbers.length} طلبات`;
  return `${count} (${shown}${rest > 0 ? ` و${rest} غيرهم` : ''})`;
}

/** The warning, ⚠: what the movement belongs to and what the reversal will NOT undo. */
export function ownerWarningAr(owner: MovementOwner): string {
  switch (owner.kind) {
    case 'MANUAL_COLLECTION':
      return (
        `هالحركة تحصيل يدوي («استلمت منه») ${ordersPhrase(owner.orderNumbers, owner.maybeMore)}: العكس بيطلّع المبلغ من المحفظة، ` +
        'بس الطلبات بتضل «مسوّاة» وعمولتها بتضل مستحقة، وما في باب بيحصّلها مرة تانية.'
      );
    case 'STATEMENT':
      return (
        `هالحركة إيصال الكشف${owner.reference ? ` «${owner.reference}»` : ''}: العكس بيطلّع المبلغ من المحفظة، ` +
        `بس الكشف بيضل «معتمد»${owner.matchingClosed ? ' وطلباته بتضل «مسوّاة»' : ''}، وما بينعتمد مرة تانية.`
      );
    case 'PAYSLIP':
      return (
        `هالحركة راتب${owner.periodStart && owner.periodEnd ? ` الفترة ${owner.periodStart} – ${owner.periodEnd}` : ''}: ` +
        'العكس بيرجّع المبلغ للمحفظة، بس القسيمة بتضل «مدفوعة» وخصوماتها محسوبة عليها، وما بينصرف راتب هالفترة مرة تانية.'
      );
    case 'COMMISSION_PERIOD':
      return (
        `هالحركة صرف عمولة${owner.entries ? ` (${owner.entries} قيد)` : ''}: العكس بيرجّع المبلغ للمحفظة، ` +
        'بس القيود بتضل «مصروفة» وما بتنصرف مرة تانية.'
      );
  }
}

/** The fix, 🔧: the right way back for each kind. None of the four has an undo of its own yet; each says so and says what to do. */
export const OWNER_FIX_AR: Record<OwnedKind, string> = {
  MANUAL_COLLECTION:
    'التراجع الصح: لسا ما في باب بيرجّع هالطلبات «بانتظار التحصيل». إذا الغلط بالمبلغ بس، سجّل الفرق بحركة «تسوية» من «حركة جديدة» بدل العكس.',
  STATEMENT: 'التراجع الصح: الكشف المعتمد بيتصحّح بكشف تسوية من «التحصيل والكشوف»، مش بعكس إيصاله.',
  PAYSLIP: 'التراجع الصح: لسا ما في باب بيلغي القسيمة. إذا انصرف زيادة ورجع المبلغ، سجّله «تسوية» واردة من «حركة جديدة».',
  COMMISSION_PERIOD:
    'التراجع الصح: لسا ما في باب بيرجّع القيود «مستحقة». عمولة رجعت؟ سجّلها «تسوية» واردة من «حركة جديدة».',
};

/** What a person is told when the company switch is ON and the reversal is refused (409 `REVERSAL_HAS_OWNER`). */
export const REVERSAL_HAS_OWNER_AR: Record<OwnedKind, string> = {
  MANUAL_COLLECTION: `هالحركة تحصيل يدوي لطلبات، وعكسها من هون بيخلّي الطلبات «مسوّاة» بلا مصاري، فما بينعكس من المحفظة. ${OWNER_FIX_AR.MANUAL_COLLECTION}`,
  STATEMENT: `هالحركة إيصال كشف معتمد، وعكسها من هون بيخلّي الكشف «معتمد» بلا مصاري، فما بينعكس من المحفظة. ${OWNER_FIX_AR.STATEMENT}`,
  PAYSLIP: `هالحركة راتب مصروف، وعكسها من هون بيخلّي القسيمة «مدفوعة»، فما بينعكس من المحفظة. ${OWNER_FIX_AR.PAYSLIP}`,
  COMMISSION_PERIOD: `هالحركة صرف عمولة، وعكسها من هون بيخلّي القيود «مصروفة»، فما بينعكس من المحفظة. ${OWNER_FIX_AR.COMMISSION_PERIOD}`,
};

/** The switch's own words, for the dialog when it is ON: why the button is not there. */
export const SWITCH_ON_NOTE_AR = 'مفتاح «قيد عكسي ما بيقبل حركة إلها صاحب» شغّال من «قواعد المال»، فهالحركة ما بتنعكس من هون.';

export const REVERSAL_HAS_OWNER = 'REVERSAL_HAS_OWNER';

/** Thrown inside the reversal's transaction, before anything is written, when the switch is ON and the movement has an owner. */
export class ReversalHasOwner extends Error {
  readonly code = REVERSAL_HAS_OWNER;
  constructor(public readonly kind: OwnedKind) {
    super(REVERSAL_HAS_OWNER_AR[kind]);
    this.name = 'ReversalHasOwner';
  }
}
