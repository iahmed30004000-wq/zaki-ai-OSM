/**
 * WHAT A FAILED INSERT OF AN INBOUND MESSAGE MEANS (F-31 · A-088).
 *
 * The senders (Telegram, Meta) redeliver a message until they are answered 2xx. The door's own rule is that a repeat is absorbed
 * by the unique key — so a unique-key collision, and only that, is «a duplicate: nothing more to do». Anything else the database
 * answered is not:
 *
 *   DUPLICATE  the unique key already holds this message (P2002)                       → 200, nothing more to do
 *   PERMANENT  the database refuses THIS message's values (too long, null, bad shape)  → 200 after logging the code: sending it
 *              again would be refused the same way for ever
 *   RETRY      anything else (a pool timeout, a dropped connection, a restart…)       → throw: the route answers 5xx and the
 *              sender tries again
 *
 * Only the error's CODE is read and logged — never the message's text, which carries a customer's name, phone and address.
 */
export type StoreVerdict = 'DUPLICATE' | 'PERMANENT' | 'RETRY';

/** Prisma codes that say «these values can never be stored» (value too long · null where not allowed · wrong type · FK that does not exist). */
const PERMANENT_CODES = new Set(['P2000', 'P2003', 'P2005', 'P2006', 'P2007', 'P2011', 'P2012', 'P2013']);

export function codeOf(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  const name = (e as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? name : 'UNKNOWN';
}

export function storeVerdict(e: unknown): StoreVerdict {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'P2002') return 'DUPLICATE';
  if (typeof code === 'string' && PERMANENT_CODES.has(code)) return 'PERMANENT';
  if ((e as { name?: unknown } | null)?.name === 'PrismaClientValidationError') return 'PERMANENT';
  return 'RETRY';
}

/**
 * WHAT POSTGRES CAN NEVER STORE, TAKEN OUT BEFORE THE INSERT.
 *
 * A NUL character (`\u0000`) and a lone surrogate cannot live in a text/JSON column. The database refuses them with an error that
 * carries no Prisma code — which `storeVerdict` rightly reads as «try again» — so one such message from a sender would be redelivered
 * for ever. They are removed from every string of the message (deeply, for `meta`) before it is stored; nothing else is touched.
 */
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function storable<T>(value: T): T {
  if (typeof value === 'string') return value.replace(UNSTORABLE, '') as unknown as T;
  if (Array.isArray(value)) return value.map((v) => storable(v)) as unknown as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k.replace(UNSTORABLE, ''), storable(v)])) as T;
  }
  return value;
}
