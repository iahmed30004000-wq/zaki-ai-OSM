/**
 * THE SENTENCES A STATEMENT'S APPROVAL AND RECEIPTS ANSWER WITH WHEN THE ERP IS THE WALLET (S30b). Each is a refusal that writes nothing.
 *
 * In a country whose money mode is ON the ERP wallet is the only wallet: the approval writes no local wallet movement and tells the ERP once (`statement.approved`), so it must be able to — a receipt
 * that landed in no ERP wallet, a statement the ERP has not been told is matched yet, or a link that is off would each leave money in neither book. A refusal stops the approval and rolls it back whole.
 */
export const ERP_APPROVAL_REFUSALS = {
  ERP_LINK_OFF: { status: 409, error: 'الربط مع الإدارة العامة مطفي — شغّله أول، لأن اعتماد الكشف بهالبلد بيروح للإدارة العامة.' },
  ERP_RECEIPT_WITHOUT_WALLET: { status: 409, error: 'في إيصال ما إله محفظة من الإدارة العامة (انكتب قبل ما يصير وضع الفلوس بالبلد «شغّال»). امسحه وسجّله من جديد بمحفظة الإدارة العامة.' },
  ERP_STATEMENT_NOT_MATCHED: { status: 409, error: 'الكشف لسا فيه سطر ما انبتّ فيه، أو طلب ما إله ربط بالإدارة العامة، أو طلب عليه فلوس وما في ولا قطعة منه مسجّلة مسلَّمة — خلّص المطابقة (وربط الأصناف، وصحّح القطع المسلَّمة) قبل الاعتماد بهالبلد.' },
  ERP_RECEIPT_WALLET_NOT_USABLE: { status: 409, error: 'محفظة الإدارة العامة لأحد الإيصالات صارت موقوفة أو مو مربوطة بالمتجر أو بعملة ثانية — امسح الإيصال وسجّله من جديد بمحفظة شغّالة.' },
  ERP_STATEMENT_UNREADABLE: { status: 409, error: 'تعذّرت قراءة بيانات الكشف للإدارة العامة — جرّب مرة ثانية.' },
  RECEIPT_HAS_NO_LOCAL_WALLET: { status: 409, error: 'في إيصال محفظته من الإدارة العامة بس، والبلد مو «شغّال» — امسحه وسجّله من جديد بمحفظة عادية.' },
} as const;

export type ErpApprovalRefusalCode = keyof typeof ERP_APPROVAL_REFUSALS;

export function erpApprovalRefusal(code: ErpApprovalRefusalCode) {
  const r = ERP_APPROVAL_REFUSALS[code];
  return { status: r.status, body: { code, error: r.error } };
}
