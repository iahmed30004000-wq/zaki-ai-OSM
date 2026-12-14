import { NextResponse } from 'next/server';
import { isSafeStorageKey, readStoredFile, writeStoredVariant } from '@/lib/storage';
import { etagMatches, etagOf, mayRender } from '@/lib/public-media-variants';
import { verifyPreviewToken } from '@/lib/landing-pages';
import { PUBLIC_MEDIA_FILE } from '@/lib/public-media';
import { publicMediaCompany } from '@/lib/public-media-server';
import { IMAGE_WIDTHS, variantKeyOf } from '@/lib/responsive-image';

interface Ctx {
  params: Promise<{ parts: string[] }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Renders in flight, by stored key: concurrent first requests for one width wait for ONE resize, not one each. */
const inflight = new Map<string, Promise<Buffer>>();
const NOT_FOUND = () => new NextResponse('Not found', { status: 404 });

/**
 * GET /api/public/media/<owner>/<file>
 * GET /api/public/media/<page>/<owner>/<file>
 *
 * Public (no sign-in): the images of the public pages — product photos on a
 * storefront, and whatever a landing page shows. /api/media needs a session
 * a shopper does not have. Which images are public, and when, is
 * publicMediaCompany's rule; everything else is a 404 that does not say
 * whether the file exists.
 *
 * The storage key is built on the server from the owner's row — the URL
 * never carries a company id — like the store-logo route.
 */
export async function GET(req: Request, ctx: Ctx) {
  const { parts } = await ctx.params;
  if (parts.length !== 2 && parts.length !== 3) return NOT_FOUND();
  const via = parts.length === 3 ? parts[0] : null;
  const [owner, file] = parts.slice(-2);
  if ((via !== null && !UUID.test(via)) || !UUID.test(owner) || !PUBLIC_MEDIA_FILE.test(file)) return NOT_FOUND();

  const token = new URL(req.url).searchParams.get('p');
  const preview = token ? await verifyPreviewToken(token) : null;

  const companyId = await publicMediaCompany({
    owner: owner.toLowerCase(),
    file,
    via: via?.toLowerCase() ?? null,
    previewPageId: preview?.lpId ?? null,
  });
  if (!companyId) return NOT_FOUND();

  const storageKey = `companies/${companyId}/products/${owner.toLowerCase()}/${file}`;
  if (!isSafeStorageKey(storageKey)) return NOT_FOUND();

  const stored = await readStoredFile(storageKey);
  if (!stored) return NOT_FOUND();

  /**
   * A NARROWER RENDER, WHEN ONE WAS ASKED FOR.
   *
   * Every stored photograph is a WebP capped at 1200px, and a shelf on a
   * 360px phone draws twelve of them at about 165px each. Without this the
   * browser downloads the full picture twelve times and throws away nine
   * tenths of every one.
   *
   * THE WIDTH MUST BE ON THE LIST. `?w=` on a public route that runs a
   * resizer is otherwise a way to ask one server for a thousand renders of
   * one file. An unknown width is not refused — it falls through to the
   * original, so a stale link still shows the picture.
   *
   * A FAILED RESIZE SERVES THE ORIGINAL. sharp is an optional native
   * dependency; if it cannot load, a shop shows heavier images, not none.
   * The same decision the upload pipeline already makes.
   */
  const asked = Number(new URL(req.url).searchParams.get('w'));
  const width = (IMAGE_WIDTHS as readonly number[]).includes(asked) ? asked : null;
  // The headers every answer for a public image shares. A preview is never validated or kept by a cache.
  const cacheHeaders = (etag: string | null): Record<string, string> => ({
    // The same day as the original, and for the same reason: a public image may stop being public.
    'Cache-Control': preview ? 'private, no-store' : 'public, max-age=86400',
    ...(etag && !preview ? { ETag: etag } : {}),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  // The original's validator. A stored file that does not say when it was written (mtimeMs) has none.
  const originalTag = typeof stored.mtimeMs === 'number' ? etagOf(stored.size, stored.mtimeMs) : null;
  const ifNoneMatch = req.headers.get('if-none-match');
  const notModified = (etag: string | null, extra: Record<string, string> = {}) =>
    etag && !preview && etagMatches(ifNoneMatch, etag) ? new NextResponse(null, { status: 304, headers: { ...cacheHeaders(etag), ...extra } }) : null;

  // The original served under a `?w=` address (over the render limit, or the resizer failed) is NOT kept for a day by a
  // shared cache: that would store the heavy picture under the light one's address.
  let degraded = false;
  if (width) {
    try {
      /**
       * A RENDER IS MADE ONCE. It is kept beside the original (`<file>.w<width>.webp`), and a stored render is read
       * first — never limited, never resized again. One older than the original (the original was replaced) is not
       * trusted. Only a MISS pays for a resize, and only while `mayRender` allows it; over the limit, or with the
       * resizer unavailable, the original is served below.
       */
      const variantKey = variantKeyOf(storageKey, width);
      const kept = typeof stored.mtimeMs === 'number' ? await readStoredFile(variantKey) : null;
      if (kept && typeof kept.mtimeMs === 'number' && kept.mtimeMs >= (stored.mtimeMs as number)) {
        stored.stream.destroy();
        const etag = etagOf(kept.size, kept.mtimeMs, `w${width}`);
        const same = notModified(etag, { Vary: 'Accept' });
        if (same) {
          kept.stream.destroy();
          return same;
        }
        return new NextResponse(streamOf(kept.stream), {
          headers: { 'Content-Type': 'image/webp', 'Content-Length': String(kept.size), Vary: 'Accept', ...cacheHeaders(etag) },
        });
      }
      kept?.stream.destroy();

      let job = inflight.get(variantKey);
      let leader = false;
      if (!job && mayRender(req, file)) {
        leader = true;
        const source = stored.stream;
        job = (async () => {
          const chunks: Buffer[] = [];
          for await (const chunk of source) chunks.push(chunk as Buffer);
          const sharpModule = await import('sharp').then((m) => m.default ?? m);
          const out = await sharpModule(Buffer.concat(chunks))
            .resize(width, null, { withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer();
          // Kept for the next request. A disk that refuses (full, read-only) costs nothing: this answer is served unstored.
          await writeStoredVariant(variantKey, out);
          return out;
        })();
        inflight.set(variantKey, job);
        const forget = () => { inflight.delete(variantKey); };
        job.then(forget, forget);
      }
      if (job) {
        // A request that joined a render in flight never opens the original.
        if (!leader) stored.stream.destroy();
        const out = await job;
        // No validator on this first answer: the next one is read from the stored file and carries its own.
        return new NextResponse(new Uint8Array(out), {
          headers: { 'Content-Type': 'image/webp', 'Content-Length': String(out.length), Vary: 'Accept', ...cacheHeaders(null) },
        });
      }
      // Over the render limit: the original, below — and a stored render was already served to everybody above.
      degraded = true;
      stored.stream.destroy();
      const again = await readStoredFile(storageKey);
      if (!again) return NOT_FOUND();
      stored.stream = again.stream;
    } catch (e) {
      console.warn('resize skipped, serving the original:', e);
      degraded = true;
      const again = await readStoredFile(storageKey);
      if (!again) return NOT_FOUND();
      stored.stream = again.stream;
    }
  }

  const same = degraded ? null : notModified(originalTag);
  if (same) {
    stored.stream.destroy();
    return same;
  }

  return new NextResponse(streamOf(stored.stream), {
    headers: {
      'Content-Type': stored.mimeType,
      'Content-Length': String(stored.size),
      // A draft's images must not outlive the preview in a shared cache; a
      // public one may stop being public (a page unpublished), so a day.
      // The policy that reaches the browser is next.config's
      // PUBLIC_MEDIA_HEADERS — Next drops a route's same-named header in
      // favour of the config's. Repeated in `cacheHeaders` so the two cannot drift.
      ...cacheHeaders(degraded ? null : originalTag),
      ...(degraded && !preview ? { 'Cache-Control': 'public, max-age=60', Vary: 'Accept' } : {}),
    },
  });
}

function streamOf(stream: NodeJS.ReadableStream): ReadableStream {
  return new ReadableStream({
    start(controller) {
      stream.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
      stream.on('end', () => controller.close());
      stream.on('error', () => controller.error());
    },
    // A client that goes away mid-download releases the file now, not when it has been read to the end.
    cancel() {
      (stream as { destroy?: () => void }).destroy?.();
    },
  });
}
