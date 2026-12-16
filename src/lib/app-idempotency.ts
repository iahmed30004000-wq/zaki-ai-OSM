import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireCompanyTenant } from './auth';
import { apiError } from './api-error';
import { V1Fault, V1_CODE } from './v1/door';
import { APP_KEY_PREFIX, claimIdempotency, releaseIdempotency, rememberIdempotency, requestFingerprint } from './v1/idempotency';

/**
 * THE SAME ORDER, SENT TWICE BY A PHONE THAT LOST ITS SIGNAL, IS ONE ORDER (22/11, «Zaki Orders»).
 *
 * The app queues a hand-typed order when there is no network and sends it when there is; a send whose answer was lost
 * is sent again. The dashboard's order door (`POST /api/orders`) made an order per call, so that retry was a second
 * order. Now, WHEN the request carries `Idempotency-Key`, it goes through the very ledger the system API uses
 * (`v1/idempotency.ts`: a claim on a unique index, never a look-before-write): the same key and the same body get the
 * first answer back (`Idempotent-Replay: true`), a different body under the same key is refused, and one still being
 * written is «try again».
 *
 * WITHOUT THE HEADER NOTHING CHANGES — a caller that sends none is answered exactly as before.
 *
 * Since F-04 (A-010) the browser's order forms send one too: «طلب سريع جديد» and each row of «استيراد طلبات من ملف» here,
 * and «تسجيل الطلب» of the AI intake at `POST /api/orders/ai-intake` (its order-making mode only) — one key per typed order,
 * renewed when the order changes (`one-press-key.ts`), so «انتهت مهلة الطلب … وحاول مجدداً» followed by a second press is
 * answered with the first order.
 *
 * The key is kept per PERSON (`app:<userId>:<key>`) inside the company's ledger, so one person's key can never replay
 * somebody else's order, and it can never meet a system's `zk1_` key of the same spelling.
 * Only a 2xx answer is kept: a refusal (a bad phone, a blocked number) is not an order, and the corrected retry must not
 * be answered with it.
 */

const IN_PROGRESS_AR = 'نفس الطلب لسا عم ينحفظ — أعد المحاولة بعد لحظات';
const CONFLICT_AR = 'هذا المفتاح استُعمل لطلب مختلف';

export const REPLAY_HEADER = 'Idempotent-Replay';

/**
 * WHO IS ASKING, ALREADY READ (F-04 review). A door that has resolved its context (`requireContext`) hands it over, so
 * the session is not read a second time for the ledger, and the STORE the person is working in becomes part of what
 * makes two requests «the same one»: the same key and body sent after a switch to another store is a 409, never the
 * other store's order replayed. The phone app sends the same store on its retry (the same session, the same
 * selection), so its retries still match. Without a scope the door reads the tenant itself and hashes as before.
 */
export interface AppIdempotencyScope {
  user: { id: string };
  companyId: string;
  storeId?: string | null;
}

export async function withAppIdempotency(
  req: Request,
  rawKey: string,
  handler: (req: Request) => Promise<Response>,
  scope?: AppIdempotencyScope
): Promise<Response> {
  const key = rawKey.trim();
  if (key.length > 200) {
    return NextResponse.json({ error: 'مفتاح الطلب طويل أكثر من اللازم', errorAr: 'مفتاح الطلب طويل أكثر من اللازم' }, { status: 400 });
  }
  let companyId: string;
  let ledgerKey: string;
  try {
    const tenant = scope ?? (await requireCompanyTenant());
    companyId = tenant.companyId;
    ledgerKey = `${APP_KEY_PREFIX}${tenant.user.id}:${key}`;
  } catch (error) {
    const { body, status } = apiError(error);
    return NextResponse.json(body, { status });
  }

  const text = await req.text();
  const path = new URL(req.url).pathname;
  // The store is hashed with the path when the door named it; a door that did not is hashed exactly as before.
  const hash = requestFingerprint(req.method, scope?.storeId ? `${path} store:${scope.storeId}` : path, text);

  try {
    const replay = await claimIdempotency(companyId, ledgerKey, hash);
    if (replay) {
      return NextResponse.json(replay.body, { status: replay.status, headers: { [REPLAY_HEADER]: 'true' } });
    }
  } catch (e) {
    if (e instanceof V1Fault) {
      const errorAr = e.code === V1_CODE.IDEMPOTENCY_CONFLICT ? CONFLICT_AR : IN_PROGRESS_AR;
      return NextResponse.json({ error: e.message, errorAr, code: e.code }, { status: e.status });
    }
    throw e;
  }

  let res: Response;
  try {
    res = await handler(new Request(req.url, { method: req.method, headers: req.headers, body: text }));
  } catch (e) {
    await releaseIdempotency(companyId, ledgerKey);
    throw e;
  }
  if (res.status < 200 || res.status >= 300) {
    await releaseIdempotency(companyId, ledgerKey);
    return res;
  }
  /*
   * THE ORDER IS MADE: THE CLAIM IS NEVER GIVEN BACK NOW (F-04 review).
   *
   * If keeping the answer fails, releasing the claim (what this did) handed the key back, and the retry the person makes
   * was a SECOND order. So the answer is kept with one more try, and if that fails too the claim stays as it is: the
   * retry meets «still being written» (409) instead of a twin, and the person is answered with the order she made.
   * Only the error's code is logged — the answer holds the order.
   */
  const answer = await res.clone().json().catch(() => null);
  try {
    await rememberIdempotency(companyId, ledgerKey, res.status, answer);
  } catch {
    try {
      await rememberIdempotency(companyId, ledgerKey, res.status, answer);
    } catch (e) {
      console.error('app-idempotency: the answer was not kept; the claim stays', errorCodeOf(e));
    }
  }
  return res;
}

function errorCodeOf(e: unknown): string {
  if (e instanceof Prisma.PrismaClientKnownRequestError) return e.code;
  return e instanceof Error ? e.name : 'unknown';
}
