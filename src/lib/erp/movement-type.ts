/**
 * THE WORD FOR A MOVEMENT'S KIND ON «حركات المتجر» (S29). The contract (`store-movements.response.json`, copied in `fixtures/`) types `type` as any non-empty string; today the ERP writes
 * a ready Arabic word (its own `docLabel`: «مصروف», «تحويل داخل»…), but nothing in the contract promises it. The screen has no English word, so: a known document code reads as its
 * Arabic word, a text that is Arabic only is shown as it is, and anything else (Latin letters, an unknown code) is «—» — never guessed, never the raw code.
 */
const BY_CODE: Record<string, string> = {
  WALLET_IN: 'داخل آخر',
  WALLET_OPENING: 'رصيد افتتاحي',
  WALLET_TRANSFER: 'تحويل',
  EXPENSE: 'مصروف',
  PARTNER_DRAW: 'سحب شريك',
  PARTNER_INJECTION: 'إيداع شريك',
  STATEMENT: 'تحصيل طلبات',
  RECEIVABLE: 'مستحق انقبض',
  REVERSAL: 'عكس',
};

export function movementTypeLabel(type: string): string {
  const code = BY_CODE[type.trim().toUpperCase()];
  if (code) return code;
  const text = type.trim();
  return /[؀-ۿ]/.test(text) && !/[A-Za-z]/.test(text) ? text.slice(0, 40) : '—';
}
