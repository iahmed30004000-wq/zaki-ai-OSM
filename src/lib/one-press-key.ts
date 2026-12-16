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
 * The form keeps, for its life, which key each body it sent went under: A, then B, then A again is A's key again (the
 * door answers it with A's order, if A was made). Opening or resetting the form forgets all of it.
 *
 * The key is a random id and nothing else: no customer value is in it, and the ledger never keeps the body (it is hashed
 * there — `v1/idempotency.ts › requestFingerprint`). The page does not keep the body either: only a short digest of it
 * (its length and a 53-bit hash), enough to tell «the same body» from «another one». Two different bodies with one
 * digest would share a key, and the door would then refuse the second with 409 — never make it as the first.
 */

export interface PressKey {
  /** The key taken when the form opened: the first body sent goes under it. */
  opening: string;
  /** digest of a body sent → the key it went under. */
  byBody: Map<string, string>;
}

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

function newKey(): string {
  // `randomUUID` needs a secure page (https or localhost); a page served any other way still gets a key that is unique enough
  // for one person's retry ledger, never no key.
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** The body's length and a 53-bit hash of it (cyrb53): what the page keeps instead of the body. */
export function bodyDigest(body: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < body.length; i++) {
    const c = body.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${body.length}:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/** The keys of a form that has just opened or been reset: nothing sent yet. */
export function freshPressKey(): PressKey {
  return { opening: newKey(), byBody: new Map() };
}

/**
 * The key to send THIS body with, remembered on `held`: the key it went under before if it was sent before; the opening
 * key for the first body; a new key for any other body.
 */
export function pressKeyFor(held: PressKey, body: string): string {
  const digest = bodyDigest(body);
  const known = held.byBody.get(digest);
  if (known) return known;
  const key = held.byBody.size === 0 ? held.opening : newKey();
  held.byBody.set(digest, key);
  return key;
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
