import { db } from '../db';
import { updateSystemSetting } from '../system-settings';
import { isOn, erpLinkSwitch, type SwitchClient } from './switch';
import { moneyModeOf } from './money-mode';

/**
 * «اعتماد الكشف بلا إيصال» — THE COMPANY'S SWITCH, OFF UNLESS THE OWNER TURNS IT ON (the owner's order of 2/1/2027: one money screen, in the ERP).
 *
 * The OMS only MATCHES a statement; once it is matched and approved the ERP is told (`statement.approved`), and THERE the owner says how the money
 * was received (which wallet, how much, when). So, with this switch on, a statement is approved WITHOUT a receipt and without choosing a wallet: the
 * event carries `receipt: "pending"`, the statement's number, store, courier, currency and the amount due, and the local wallet gets no IN (no wallet
 * arithmetic is added anywhere: the money is what the ERP records). The screens stop asking for a receipt while it is on.
 *
 * `erp.approval.noReceipt:<companyId>` holds `{"on":true}`; anything else is OFF (no row, not JSON, a table not there, a read that fails) — the safe direction:
 * today's way, which asks for the receipts, keeps working until the ERP side is live. It is ALSO off in effect unless the company's link is on AND the
 * statement's country is in SHADOW or ON money mode (`receiptsOptional`): a statement approved with no receipt in a country the ERP is not told about
 * would leave its money in neither book.
 */
export const APPROVAL_NO_RECEIPT_PREFIX = 'erp.approval.noReceipt:';
export const approvalNoReceiptKey = (companyId: string) => `${APPROVAL_NO_RECEIPT_PREFIX}${companyId}`;

export const APPROVAL_NO_RECEIPT_NEEDS_LINK = 'شغّل ربط الإدارة العامة أولاً — الاعتماد بلا إيصال بيروح للإدارة العامة وهي اللي بتسجّل الاستلام.';

/** Is the switch on for this company? Never throws; anything unreadable is off. */
export async function approvalWithoutReceiptSwitch(client: SwitchClient, companyId: string): Promise<boolean> {
  if (!companyId) return false;
  try {
    const row = await client.systemSetting.findUnique({ where: { key: approvalNoReceiptKey(companyId) }, select: { value: true } });
    return isOn(row?.value);
  } catch {
    return false;
  }
}

/** Turn it on or off under the settings lock; answers what it was. The only writer. */
export async function setApprovalWithoutReceipt(companyId: string, on: boolean, actorId?: string | null): Promise<boolean> {
  let was = false;
  await updateSystemSetting<{ on: boolean }>(
    approvalNoReceiptKey(companyId),
    (current) => {
      was = isOn(current ? JSON.stringify(current) : null);
      return was === on ? current : { on };
    },
    actorId ?? null
  );
  return was;
}

/**
 * MAY A STATEMENT OF THIS COUNTRY BE MATCHED AND APPROVED WITH NO RECEIPT? The switch is on, the company's link is on, and the country's money mode is
 * SHADOW or ON (the ERP is told of the approval). Every other case keeps asking for receipts, as today. Never throws.
 */
export async function receiptsOptional(companyId: string, countryId: string | null | undefined, client: SwitchClient = db): Promise<boolean> {
  try {
    if (!(await approvalWithoutReceiptSwitch(client, companyId))) return false;
    if (!(await erpLinkSwitch(client, companyId))) return false;
    return (await moneyModeOf(client, countryId)) !== 'OFF';
  } catch {
    return false;
  }
}
