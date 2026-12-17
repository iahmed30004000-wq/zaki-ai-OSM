import { classifyHost } from '../ai-endpoint';

/**
 * AN APP'S WEBHOOK IS POSTED ONLY TO A PUBLIC ADDRESS (A-129, F-47 — D-42 «أ»).
 *
 * The registration checked «starts with https://» and nothing else, so a holder of `apps.manage` could point an app at
 * `https://127.0.0.1:8443/…`, `https://10.0.0.5/…`, `https://169.254.169.254/…` or a one-word Docker name, and the
 * worker posted every signed order event there from inside the server's own network — then told him the answer's code.
 *
 * One rule, read by the two places that matter: the registration (`POST /api/apps`) and the send itself
 * (`deliverOne`), so an address written by any other door, or registered before this rule, is still never dialled.
 *
 * It refuses the INSIDE of the network only — D-42 «أ»; an allow-list of the owner's own addresses is D-42 «ب» and is
 * not built. It does not refuse what is merely unusual: `.test` / `.example` names and a public IP literal pass, so an
 * app that works today keeps working unless it sits inside the network.
 *
 * `classifyHost` (ai-endpoint.ts) is the house rule for loopback, private and link-local (metadata) addresses. Three
 * shapes it reads as «public» are caught here first, because for an outgoing POST they are the inside:
 *   · a one-word name (`db`, `redis`, `worker`) — no public name has no dot; it is a container on the same network;
 *   · a trailing dot (`localhost.`) — the same name, spelled to slip past an equality test;
 *   · an IP literal outside the public unicast space — `0.0.0.0/8` (this host), `224.0.0.0` and up, and every IPv6
 *     literal outside `2000::/3` (`::`, `::7f00:1`, `2::1`, …), plus the 6to4 and Teredo tunnels inside it.
 *
 * THE CHECK IS ON THE NAME AS WRITTEN. A public name that resolves to a private address is not caught here: no helper
 * of the house resolves a name before a call (BACKLOG AU-F47-1). `redirect: 'manual'` at the send still keeps a
 * public name from bouncing the POST inside.
 */

/** Names that exist only inside a private network (beyond the ones `classifyHost` knows). */
const INTERNAL_SUFFIXES = ['lan', 'intranet', 'localdomain', 'corp', 'home', 'private'];

export type WebhookAddressRefusal = { code: 'MALFORMED' | 'NOT_HTTPS' | 'INSIDE'; message: string };

const INSIDE_AR = 'هذا عنوان داخل شبكة الخادم نفسه (محلي أو خاص أو عنوان بيانات الخادم) — الويبهوك يُرسل إلى عنوان عام على الإنترنت فقط.';

function insideIpLiteral(host: string): boolean {
  if (host.startsWith('[')) {
    const v6 = host.slice(1, -1);
    // Only global unicast (2000::/3, a full first group) is a public destination; `::`, `::1`, `::7f00:1`, `2::1`,
    // fc00::/7, fe80::/10, ff00::/8 are not. Two global prefixes are tunnels that carry an IPv4 address inside —
    // 6to4 (2002::/16, `2002:7f00:1::` is 127.0.0.1) and Teredo (2001:0::/32) — and are refused with them.
    if (!/^[23][0-9a-f]{3}:/.test(v6)) return true;
    if (/^2002:/.test(v6) || /^2001:(?:0{1,4})?:/.test(v6)) return true;
    return classifyHost(v6) !== 'public';
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!v4) return false;
  const a = Number(v4[1]);
  // 0.0.0.0/8 is «this host»; 224.0.0.0 and up is multicast and reserved.
  if (a === 0 || a >= 224) return true;
  return classifyHost(host) !== 'public';
}

/**
 * Why this address may not be posted to — or null when it may. The URL parser normalises every spelling of an IPv4
 * address (`0x7f000001`, `2130706433`, `127.1`) to the dotted form first, so they are judged as what they dial.
 */
export function webhookAddressRefusal(raw: string | null | undefined): WebhookAddressRefusal | null {
  const text = (raw ?? '').trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { code: 'MALFORMED', message: 'عنوان الويبهوك غير صالح — اكتبه كاملاً، يبدأ بـ https://' };
  }
  if (url.protocol !== 'https:') {
    return { code: 'NOT_HTTPS', message: 'عنوان الويبهوك يجب أن يبدأ بـ https://' };
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return { code: 'MALFORMED', message: 'عنوان الويبهوك غير صالح — اكتبه كاملاً، يبدأ بـ https://' };

  const literal = host.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(host);
  if (literal) return insideIpLiteral(host) ? { code: 'INSIDE', message: INSIDE_AR } : null;

  if (!host.includes('.')) return { code: 'INSIDE', message: INSIDE_AR };
  if (classifyHost(host) !== 'public') return { code: 'INSIDE', message: INSIDE_AR };
  if (INTERNAL_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return { code: 'INSIDE', message: INSIDE_AR };
  return null;
}
