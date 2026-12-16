/**
 * ONE TYPED ORDER, ONE KEY — HOWEVER MANY TIMES IT IS SENT (F-04 · A-010).
 *
 * `apiFetch` gives up after 15 seconds by aborting the BROWSER's request; the server is not told, and a slow
 * `POST /api/orders` that finishes at second 16 has made the order. The form then says «انتهت مهلة الطلب … وحاول
 * مجدداً», keeps everything typed, and the second press was a second order.
 *
 * The order doors already know how to make that press harmless: a request carrying `Idempotency-Key` goes through the
 * ledger (`app-idempotency.ts`) and the same key with the same body is answered with the FIRST order. So a form keeps
 * one key for what it is about to send:
 *
 *   · a fresh key when the form opens or is reset (`freshPressKey`);
 *   · the SAME key on every send of the same body — the retry after a lost or slow answer;
 *   · a NEW key as soon as the body differs from the one the key was first sent with. The door refuses a different
 *     body under an old key (409 «هذا المفتاح استُعمل لطلب مختلف»), and a changed field is a different order by intent.
 *
 * The key is a random id and nothing else: no customer value is in it, and the body is never kept by the ledger (it is
 * hashed there — `v1/idempotency.ts › requestFingerprint`). The key here holds the body only in the page's memory, to
 * compare the next send with.
 */

export interface PressKey {
  /** What travels as `Idempotency-Key`. */
  key: string;
  /** The body this key was first sent with; `null` while it has not been sent yet. */
  body: string | null;
}

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

function newKey(): string {
  // `randomUUID` needs a secure page (https or localhost); a page served any other way still gets a key that is unique enough
  // for one person's retry ledger, never no key.
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** A key for a form that has just opened or been reset. */
export function freshPressKey(): PressKey {
  return { key: newKey(), body: null };
}

/**
 * The key to send THIS body with: the held one while it has not been sent or is sent with the same body again; a new one
 * as soon as the body changed. A missing key (a form that never opened) gets a new one.
 */
export function pressKeyFor(held: PressKey | null | undefined, body: string): PressKey {
  if (held && (held.body === null || held.body === body)) return { key: held.key, body };
  return { key: newKey(), body };
}

/**
 * The words to show for a refused send. The ledger's own two refusals (the first send still being written · a key met with
 * another body) carry their Arabic in `errorAr` and an English `error`; every other refusal is shown exactly as before.
 */
export function pressRefusal(data: { error?: unknown; errorAr?: unknown; code?: unknown } | null | undefined, fallback: string): string {
  if (data && (data.code === 'IDEMPOTENCY_IN_PROGRESS' || data.code === 'IDEMPOTENCY_CONFLICT') && typeof data.errorAr === 'string' && data.errorAr) {
    return data.errorAr;
  }
  return (data?.error ? String(data.error) : '') || fallback;
}
