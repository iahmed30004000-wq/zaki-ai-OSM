import { PUBLIC_KEY_PREFIX, claimIdempotency, rememberIdempotency, releaseIdempotency, requestFingerprint } from './v1/idempotency';
import { V1Fault, V1_CODE } from './v1/door';
import { createPublicOrder, type IntakeResult, type SellingSurface } from './public-order';

/**
 * ONE PRESS OF «اطلب» IS ONE ORDER, ALSO WHEN ITS ANSWER WAS LOST (A-104; the owner's ruling D-26 أ, 26/12).
 *
 * The customer's answer is lost on a weak mobile line (or arrives after the page gave up). Pressing again used to meet one of two
 * things: inside five minutes the one-order-per-phone guard — a red «تم استلام طلبك» error with no order number, no thank-you page
 * and no purchase event, the cart still full — and after five minutes (or a restarted app) a SECOND ORDER.
 *
 * Now, WHEN the request carries `Idempotency-Key` (one per filled form), the first answer is kept in the company's idempotency
 * ledger (`IdempotencyRecord`, the very table the system API and the app doors use — no new table, no migration) and a repeat of the
 * same request is answered with it: the same order number and the same amount, no second order, no second customer write, no second
 * notice. The key is claimed on the table's unique index, never looked up before a write.
 *
 *   · WITHOUT THE HEADER NOTHING CHANGES — the door answers exactly as before (a form that sends none is today's form);
 *   · the ledger key is `pub:<the door's own scope>:<key>`, so one door's key never answers another door's order;
 *   · only a SAVED order is kept: a refusal (a bad phone, a blocked number, the duplicate guard) gives the key back, and the
 *     corrected retry is a real try;
 *   · the same key with ANOTHER body is not a retry — the customer changed the form: it is taken as a new press (the form renews its
 *     key when it changes, so this is a safety net, not the normal path), never refused;
 *   · a press still being written answers 409 «لسا عم ينحفظ» — never a second order.
 *
 * What it is NOT: it prices nothing, validates nothing and writes no order — `createPublicOrder` does, unchanged.
 */

const IN_PROGRESS_AR = 'طلبك لسا عم ينحفظ — لحظات وأعد المحاولة';
/** What a form's key may look like: a UUID or any short token. Anything else is ignored, as if none was sent. */
const KEY_SHAPE = /^[A-Za-z0-9_.:-]{16,120}$/;

/** The key of the press, or null (absent or of another shape — then the door is today's door). */
export function publicOrderKeyOf(req: Request): string | null {
  const raw = (req.headers.get('idempotency-key') ?? '').trim();
  return KEY_SHAPE.test(raw) ? raw : null;
}

export async function createPublicOrderOnce(surface: SellingSurface, raw: unknown, key: string | null): Promise<IntakeResult> {
  if (!key) return createPublicOrder(surface, raw);

  const ledgerKey = `${PUBLIC_KEY_PREFIX}${surface.dedupeScope}:${key}`;
  const hash = requestFingerprint('POST', surface.dedupeScope, JSON.stringify(raw ?? null));
  try {
    const replay = await claimIdempotency(surface.companyId, ledgerKey, hash);
    if (replay && replay.body && typeof replay.body === 'object') return { ok: true, body: replay.body as Record<string, unknown> };
    if (replay) return createPublicOrder(surface, raw);
  } catch (e) {
    if (e instanceof V1Fault && e.code === V1_CODE.IDEMPOTENCY_IN_PROGRESS) {
      return { ok: false, status: 409, body: { error: IN_PROGRESS_AR } };
    }
    // A key used for ANOTHER body (the customer changed the form): a new press, taken as today's door takes it, with no key of its own.
    if (e instanceof V1Fault && e.code === V1_CODE.IDEMPOTENCY_CONFLICT) return createPublicOrder(surface, raw);
    throw e;
  }

  let result: IntakeResult;
  try {
    result = await createPublicOrder(surface, raw);
  } catch (e) {
    await releaseIdempotency(surface.companyId, ledgerKey);
    throw e;
  }
  if (!result.ok) {
    await releaseIdempotency(surface.companyId, ledgerKey);
    return result;
  }
  /*
   * THE ORDER IS SAVED: THE CLAIM IS NEVER GIVEN BACK NOW. If keeping the answer fails, one more try; if that fails too the claim stays,
   * and the retry meets «لسا عم ينحفظ» (409) instead of a twin — and this customer is answered with the order she made.
   */
  try {
    await rememberIdempotency(surface.companyId, ledgerKey, 200, result.body);
  } catch {
    try {
      await rememberIdempotency(surface.companyId, ledgerKey, 200, result.body);
    } catch {
      console.error('public-order-once: the answer was not kept; the claim stays');
    }
  }
  return result;
}
