import { z } from 'zod';
import { requireSystemToken, type SystemCaller } from '@/lib/v1/system-token';
import { V1_CODE, V1Fault, requestIdOf, v1ErrorResponse, v1Ok } from '@/lib/v1/door';
import { claimIdempotency, idempotencyKeyOf, releaseIdempotency, rememberIdempotency, requestFingerprint } from '@/lib/v1/idempotency';

/**
 * THE ONE SHAPE OF EVERY WRITE DOOR OF `oms-erp.v1` (step S25, 02-architecture §10.2).
 *
 * Scope `erp.write`, header `Idempotency-Key` required, the body is JSON that must fit the door's schema. The door:
 *
 *   1. proves the key (scope, rate, country/store binding — `requireSystemToken` refuses a key bound to a country or a store);
 *   2. reads the body once, bounded, and parses it — a body that is not JSON or does not fit is `422 VALIDATION_FAILED` naming the fields, never the values;
 *   3. CLAIMS the idempotency key (`erp:<key>`, per company) with the fingerprint of method + path + body: the same request again answers what the first
 *      one answered and writes nothing; the same key with another body is `409 IDEMPOTENCY_CONFLICT`;
 *   4. runs the door's work, which either answers (and the answer is stored, so a replay is byte for byte the first one) or throws a `V1Fault` (the claim is
 *      given back: a refused call has changed nothing, so the caller may correct it and send it again under the same key).
 *
 * A work function may also answer with `remember: false`: a refusal that is only true for now (the 409 «not enough available» of `stock/apply`) must not be
 * replayed for ever — the ERP sends the same document again when the goods have come, under the same key.
 *
 * Nothing here ever echoes a body value into an error: the answers carry codes, field names and the ids the ERP itself sent.
 */

/** A body is never bigger than this; the biggest door (product links) is far below it. */
export const MAX_BODY_BYTES = 1_000_000;
/** The caller's key, as the stock counters will prefix it (`erp:` + key + `:` + step) inside their own 200-character key. */
export const MAX_ERP_KEY = 120;

export interface WriteAnswer {
  status: number;
  body: Record<string, unknown>;
  /** false = answer it, but do not keep it: the claim is given back (default true). */
  remember?: boolean;
}

export interface WriteContext<T> {
  caller: SystemCaller;
  data: T;
  /** The caller's own Idempotency-Key (not prefixed). */
  key: string;
  requestId: string;
}

export async function erpWriteDoor<T>(
  req: Request,
  door: { method: 'POST' | 'PUT'; schema: z.ZodType<T>; run: (c: WriteContext<T>) => Promise<WriteAnswer> }
): Promise<Response> {
  const requestId = requestIdOf(req);
  let claimed: { companyId: string; slot: string } | null = null;
  try {
    const caller = await requireSystemToken(req, 'erp.write');
    const key = idempotencyKeyOf(req);
    if (key.length > MAX_ERP_KEY) {
      throw new V1Fault(400, V1_CODE.VALIDATION_FAILED, 'Idempotency-Key is too long', { field: 'Idempotency-Key', max_length: MAX_ERP_KEY });
    }

    // Refused before the body is read when the sender says it is too big; counted in bytes (not characters) after.
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'The body is too big', { max_bytes: MAX_BODY_BYTES });
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'The body is too big', { max_bytes: MAX_BODY_BYTES });
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'The body is not JSON');
    }
    const parsed = door.schema.safeParse(json);
    if (!parsed.success) {
      throw new V1Fault(422, V1_CODE.VALIDATION_FAILED, 'The body does not fit the schema', {
        fields: [...new Set(parsed.error.issues.slice(0, 50).map((i) => i.path.join('.')))],
      });
    }

    const slot = `erp:${key}`;
    const replay = await claimIdempotency(caller.companyId, slot, requestFingerprint(door.method, new URL(req.url).pathname, raw));
    if (replay) return v1Ok(requestId, (replay.body ?? {}) as Record<string, unknown>, replay.status);
    claimed = { companyId: caller.companyId, slot };

    const answer = await door.run({ caller, data: parsed.data, key, requestId });
    if (answer.remember === false) {
      await releaseIdempotency(caller.companyId, slot);
    } else {
      await rememberIdempotency(caller.companyId, slot, answer.status, answer.body);
    }
    claimed = null;
    return v1Ok(requestId, answer.body, answer.status);
  } catch (error) {
    if (claimed) await releaseIdempotency(claimed.companyId, claimed.slot);
    return v1ErrorResponse(requestId, error);
  }
}

/** The ids a refusal names: the ERP's own, never more than a handful, never a value it typed as free text. */
export function idsOf(ids: Iterable<string>, max = 20): string[] {
  return [...new Set(ids)].slice(0, max);
}
