import { getSiteSetting } from '../integration-settings';
import { erpBaseOf } from './erp-base';

/**
 * THE ERP'S OWN ADDRESS, TO LINK TO (the owner's order of 2/1/2027: the OMS money screens become read-only, with a link to the ERP, where he says how the money was received).
 *
 * Only the ORIGIN the order system already dials to read the ERP (`ERP_BASE_URL`, judged by `erpBaseOf`: https, a real name, no path) — never the read key, never a path into the ERP
 * (its screens' addresses are its own to say). Never throws: no address set, an unreadable store or a shape `erpBaseOf` refuses is `null`, and the screens then draw no link.
 * Read only for someone who may already read the ERP's movements here (`finance.cashbox_view`) or the statements (`settlement.review`): the address of a site the same people work in.
 */
export async function erpOpenLink(): Promise<string | null> {
  try {
    return erpBaseOf(await getSiteSetting('ERP_BASE_URL'));
  } catch {
    return null;
  }
}
