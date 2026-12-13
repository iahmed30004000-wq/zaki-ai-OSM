/**
 * THE CAMPAIGN CODE A VISITOR ARRIVED WITH — remembered when it is first SEEN, not when an order is sent.
 *
 * An advert's link carries `?c=<code>`. The visitor reads the page, opens another product or the cart (no `?c=` on
 * those addresses), and orders there: if the code were put away only by the submit, that order would reach the door
 * with an empty code. So every public page calls `rememberCampaign()` once on mount, and every order form sends
 * `campaignCode()`.
 *
 * Session storage, not local: the code belongs to this visit, and a sale next month did not come from last month's
 * ad. A newer `?c=` replaces the one remembered (the rule the landing form always had). A visit with no code, or a
 * browser that refuses storage (private mode): nothing is remembered and the order goes without a campaign, as before
 * — attribution is worth nothing next to the order itself.
 *
 * Browser only. The code is checked against the store's own campaigns by the door (`resolveCampaign`); this module
 * decides nothing about money, orders or customers.
 */
export const CAMPAIGN_KEY = 'zaki_campaign';

/** The `?c=` of the address, or '' (also when the address cannot be read). */
function codeInAddress(): string {
  try {
    return new URLSearchParams(window.location.search).get('c') || '';
  } catch {
    return '';
  }
}

/** Put the address's code away for this visit. Returns the code the visit now carries ('' for none). */
export function rememberCampaign(): string {
  if (typeof window === 'undefined') return '';
  const fromUrl = codeInAddress();
  try {
    if (fromUrl) {
      sessionStorage.setItem(CAMPAIGN_KEY, fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem(CAMPAIGN_KEY) || '';
  } catch {
    return fromUrl;
  }
}

/** The code an order sent now should carry: the address's if it still has one, else the one remembered. */
export function campaignCode(): string {
  return rememberCampaign();
}
