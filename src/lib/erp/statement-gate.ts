/**
 * THE ONE SENTENCE THE STATEMENT'S RECEIPTS AND APPROVAL ANSWER WITH, FOR A COUNTRY WHOSE MONEY MODE IS ON (S30).
 *
 * With the ERP wallet as the only wallet the approval writes no local wallet movement and tells the ERP once — and the receipts door picks an ERP wallet of the store. Both need a place on
 * the receipt row for the ERP wallet it landed in, which the order system does not have yet (a nullable column and a wallet column that may be empty: a migration the owner decides).
 * Until then an ON country's receipts and approval are refused, before anything is written — never half done, never a local movement beside the ERP's. SHADOW and OFF are untouched.
 */
export const ERP_STATEMENT_MONEY_PENDING = 'ERP_STATEMENT_MONEY_PENDING';

export function erpStatementMoneyPending() {
  return {
    code: ERP_STATEMENT_MONEY_PENDING,
    error: 'اعتماد الكشف وإيصالاته بهالبلد لسا ما انتقلوا للإدارة العامة — رجّع وضع الفلوس للبلد «مطفي» أو «ظل» لحد ما تنتقل.',
  };
}
