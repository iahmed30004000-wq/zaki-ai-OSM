import { NextResponse } from 'next/server';
import { answerConfirmLink, CHANGE_NOTE_MAX, type LinkPress } from '@/lib/confirm-link';
import { readConfirmLinkToken } from '@/lib/confirm-link-token';
import { getClientIp, rateLimit, rateLimitByIp, UNKNOWN_IP } from '@/lib/rate-limit';

/**
 * POST /api/public/confirm-link/[token] — the customer's tap on «رابط التأكيد» (`/c/<token>`, `confirm-link.ts`).
 *
 * No login: the signed token is the credential. The page posts a plain HTML form (no script needed on an old phone), and
 * this door answers with a 303 back to the page, which reads the recorded answer and says it. A `fetch` that asks for JSON
 * (`Accept: application/json`) gets the outcome as JSON instead.
 *
 * ── THE ORDER OF THE GATES (`the-token-comes-before-the-counter.test.ts`) ──
 *
 *   1. a coarse counter per address — only for an address we can tell apart (with none, a stranger could use the shared
 *      bucket as a switch that shuts every customer out);
 *   2. the token — a guess is refused here, and spends nothing of the real customer's allowance;
 *   3. a counter on the ORDER the token proves — ten taps in ten minutes, more than any person presses;
 *   4. then the answer, which is written once (`confirmLinkAnswer: null` in the WHERE): a second tap reads it back.
 *
 * Nothing is sent to anybody from here. Errors are Arabic, in `error` and `errorAr`.
 */

// 500 Arabic letters arrive form-encoded as about six bytes each.
const MAX_BODY_BYTES = 8_000;
const PRESSES: readonly LinkPress[] = ['CONFIRM', 'CHANGE', 'NOT_MINE'];

function wantsJson(req: Request): boolean {
  return (req.headers.get('accept') ?? '').includes('application/json');
}

/** Back to the page, relative (the host is whatever the customer is on), with a short reason when there is one. */
function backToPage(token: string, e?: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: `/c/${encodeURIComponent(token)}${e ? `?e=${e}` : ''}` },
  });
}

function refuse(req: Request, token: string, status: number, words: string, e: string, extra: Record<string, string> = {}): NextResponse {
  if (wantsJson(req)) return NextResponse.json({ error: words, errorAr: words, code: e }, { status, headers: extra });
  return backToPage(token, e);
}

async function readPress(req: Request): Promise<{ answer: string; note: string }> {
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    const body = (await req.json().catch(() => null)) as { answer?: unknown; note?: unknown } | null;
    return { answer: typeof body?.answer === 'string' ? body.answer : '', note: typeof body?.note === 'string' ? body.note : '' };
  }
  const form = await req.formData().catch(() => null);
  const answer = form?.get('answer');
  const note = form?.get('note');
  return { answer: typeof answer === 'string' ? answer : '', note: typeof note === 'string' ? note : '' };
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > MAX_BODY_BYTES) return refuse(req, token, 413, 'الرسالة طويلة كتير — اختصرها شوي.', 'long');

    const ip = getClientIp(req);
    if (ip !== UNKNOWN_IP) {
      const byIp = rateLimitByIp('confirm_link', ip, 30, 10 * 60_000);
      if (!byIp.allowed) {
        return refuse(req, token, 429, `كبست كتير. جرّب بعد ${byIp.retryAfterSec} ثانية.`, 'busy', { 'Retry-After': String(byIp.retryAfterSec) });
      }
    }

    const t = readConfirmLinkToken(token);
    if (!t.ok) {
      return refuse(req, token, t.reason === 'EXPIRED' ? 410 : 404, t.reason === 'EXPIRED' ? 'هالرابط خلصت مدّته.' : 'هالرابط مش صحيح.', t.reason === 'EXPIRED' ? 'expired' : 'bad');
    }
    const byOrder = rateLimit(`confirm_link:order:${t.orderId}`, 10, 10 * 60_000);
    if (!byOrder.allowed) {
      return refuse(req, token, 429, `كبست كتير. جرّب بعد ${byOrder.retryAfterSec} ثانية.`, 'busy', { 'Retry-After': String(byOrder.retryAfterSec) });
    }

    const press = await readPress(req);
    if (!(PRESSES as readonly string[]).includes(press.answer)) return refuse(req, token, 400, 'اختار واحد من الأزرار.', 'pick');
    const note = press.note.trim();
    if (press.answer === 'CHANGE' && !note) return refuse(req, token, 400, 'اكتب شو بدك تعدّل (العنوان، الكمية…).', 'note');
    if (note.length > CHANGE_NOTE_MAX) return refuse(req, token, 400, `اختصر شوي — ${CHANGE_NOTE_MAX} حرف بالكتير.`, 'long');

    const done = await answerConfirmLink(token, { answer: press.answer as LinkPress, note });
    if (!done.ok) {
      return refuse(req, token, done.reason === 'EXPIRED' ? 410 : 404, done.reason === 'EXPIRED' ? 'هالرابط خلصت مدّته.' : 'هالرابط مش صحيح.', done.reason.toLowerCase());
    }
    if (wantsJson(req)) return NextResponse.json({ ok: true, outcome: done.outcome });
    return backToPage(token);
  } catch (e) {
    console.error('POST /api/public/confirm-link', e);
    return refuse(req, token, 500, 'صار خطأ عنا. جرّب كمان شوي.', 'error');
  }
}
