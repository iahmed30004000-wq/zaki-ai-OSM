/**
 * THE STORED RENDERS OF A PUBLIC IMAGE — pure helpers of `/api/public/media`.
 *
 * A public picture is resized ONCE per width on the list (`IMAGE_WIDTHS`, four of them) and the render is kept beside
 * the original as `<file>.w<width>.webp`; every later request is a file read, or a 304. Nothing here touches the disk:
 * `storage.ts` reads, writes and deletes, the route decides.
 *
 *   · `variantKeyOf`   — where the render of one width lives.
 *   · `etagOf`         — a validator made of what the file IS (its size and its last write), so a replaced file reads
 *                        as another picture without any version number being kept.
 *   · `etagMatches`    — `If-None-Match` as a browser or a cache sends it.
 *   · `mayRender`      — the limit on RENDERING (a miss only; reading a stored render is never limited). Over it the
 *                        route serves the original, as it already does when a resize fails: never an empty picture.
 */
import { UNKNOWN_IP, getClientIp, rateLimit } from '@/lib/rate-limit';

export function variantKeyOf(storageKey: string, width: number): string {
  return `${storageKey}.w${width}.webp`;
}

/** A strong validator: the bytes' size and the file's last write, plus a tag for a render (`w480`). */
export function etagOf(size: number, mtimeMs: number, tag = ''): string {
  return `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}${tag ? `-${tag}` : ''}"`;
}

/** Does an `If-None-Match` header name this validator? (`*`, a list, and the weak form all count.) */
export function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  const wanted = header.trim();
  if (wanted === '*') return true;
  return wanted.split(',').some((part) => part.trim().replace(/^W\//, '') === etag);
}

/** Renders one address may ask for in a minute, when the address is known. */
export const RENDERS_PER_ADDRESS_PER_MINUTE = 30;
/**
 * When the address is NOT known (no trusted proxy: every visitor is `UNKNOWN_IP`, finding A-093) a per-address limit
 * would blank a shop's pictures for everybody in a busy hour. There the ceiling is per FILE (a file is rendered at most
 * four times in its life, so this only stops a script) and one for the whole route (a sweep over every file at once must
 * not hold the processor) — the shape of `lp-view`'s page ceiling.
 */
export const RENDERS_PER_FILE_PER_MINUTE = 8;
export const RENDERS_PER_ROUTE_PER_MINUTE = 120;

/** May this request pay for a render now? Counted only when called — and it is called only on a miss. */
export function mayRender(req: Request, file: string): boolean {
  const ip = getClientIp(req);
  if (ip !== UNKNOWN_IP) return rateLimit(`media_render:${ip}`, RENDERS_PER_ADDRESS_PER_MINUTE, 60_000).allowed;
  if (!rateLimit(`media_render:file:${file}`, RENDERS_PER_FILE_PER_MINUTE, 60_000).allowed) return false;
  return rateLimit('media_render:route', RENDERS_PER_ROUTE_PER_MINUTE, 60_000).allowed;
}
