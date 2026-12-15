import { classifyHost } from '../ai-endpoint';

/**
 * WHERE THE SERVER MAY DIAL FOR THE ERP (S29) — one rule, used by the setting's shape check AND by the client that dials.
 *
 * The address is typed on a settings screen, and the server — with its own network position — makes the request. So the rule is the opposite of a blocklist: https, a real DNS NAME that
 * `classifyHost` (`ai-endpoint.ts`) calls public, no credentials, no path, no query. An IP literal of any kind is refused (the loopback, a private or link-local range, the cloud metadata
 * address — and a public one too: the ERP has a name). `http://localhost[:port]` is allowed only outside production, for a developer's own machine.
 * It judges the spelling; a name that RESOLVES to a private address is a network-level matter (an egress rule), said in docs/ops/ERP-MONEY-MODE.md.
 */
export function erpBaseOf(raw: string | null | undefined, production: boolean = process.env.NODE_ENV === 'production'): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  const host = url.hostname.toLowerCase();
  if (!host) return null;
  const origin = `${url.protocol}//${url.host}`;
  if (url.protocol === 'http:') return host === 'localhost' && !production ? origin : null;
  if (url.protocol !== 'https:') return null;
  if (host.startsWith('[') || /^[\d.]+$/.test(host) || host.includes(':')) return null; // an IP literal, whatever its spelling
  if (!host.includes('.')) return null; // a single label is an internal name
  return classifyHost(host) === 'public' ? origin : null;
}
