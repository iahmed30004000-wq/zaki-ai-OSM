import { getSiteSetting } from '../integration-settings';
import { erpBaseOf } from './erp-base';

/**
 * THE ORDER SYSTEM READING THE ERP — `erp-oms.v1` (`contracts/erp-oms.v1`, published by the ERP in its S14), server side only (S29).
 *
 * One door for now: `GET {erp}/api/v1/store-movements?store_id=&from=&to=&cursor=&limit=` — the store's own movements on the wallets linked to it, newest first. The ERP's address and its
 * read key are the two sealed settings typed on «الإعدادات ← الربط» (`ERP_BASE_URL`, `ERP_READ_KEY`, `integration-settings.ts`), read from the SITE only — never a server variable, never
 * a request's header. The key is sent as a bearer and goes nowhere else: it is not logged, not returned, not put in an error, and a redirect is never followed (it would carry the key to another host).
 *
 * NEVER THROWS. Every way it can fail is an answer with a reason word, and the caller (the «حركات المتجر» door) decides what to show: a missing setting, a refused key, a timeout, a
 * network error, an answer that is not the contract's shape. A call has a hard timeout; there is no retry loop here (the screen has a button).
 * The answer is READ, not trusted: every item is checked against the schema (`store-movements.response.json`) and one that does not fit makes the whole page «BAD_ANSWER» — no half page.
 * No customer field is read: the contract has none, and only the seven fields below are kept.
 */

export interface ErpMovement {
  number: string;
  wallet_id: string;
  direction: 'IN' | 'OUT';
  /** A decimal TEXT, as the contract writes it. Displayed, never added up here. */
  amount: string;
  currency: string;
  type: string;
  occurred_on: string;
}

export interface ErpMovementsPage {
  items: ErpMovement[];
  next_cursor: string | null;
}

export type ErpReadFailure = 'NOT_CONFIGURED' | 'DENIED' | 'UNREACHABLE' | 'BAD_ANSWER';
export type ErpMovementsAnswer = ({ ok: true } & ErpMovementsPage) | { ok: false; reason: ErpReadFailure };

export const ERP_TIMEOUT_MS = 4_000;
/** An answer bigger than this is not the contract's page (50 movements are a few kilobytes): it is refused before it is parsed. */
export const ERP_MAX_BODY_BYTES = 1_000_000;
export const ERP_PAGE_LIMIT = 50;

export interface MovementsAsk {
  storeId: string;
  from?: string | null;
  to?: string | null;
  cursor?: string | null;
  limit?: number;
}

type Reply = { ok: boolean; status: number; headers?: { get: (name: string) => string | null }; body?: ReadableStream<Uint8Array> | null; text?: () => Promise<string> };
type Fetcher = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; cache: 'no-store'; redirect: 'error' }) => Promise<Reply>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const CURRENCY = /^[A-Z]{3,5}$/;

/** The answer's JSON, read through a bounded stream: past `ERP_MAX_BODY_BYTES` it stops reading and is refused. Null = too big, unreadable or not JSON. */
async function readBoundedJson(res: Reply): Promise<unknown> {
  const declared = Number(res.headers?.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > ERP_MAX_BODY_BYTES) return null;
  let text: string;
  if (res.body) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > ERP_MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    text = new TextDecoder().decode(Buffer.concat(chunks));
  } else if (res.text) {
    text = await res.text();
    if (text.length > ERP_MAX_BODY_BYTES) return null;
  } else {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** One answer's page, checked against the contract. Null = it does not fit. */
export function readMovementsPage(raw: unknown): ErpMovementsPage | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as { items?: unknown; next_cursor?: unknown };
  if (!Array.isArray(body.items)) return null;
  if (body.next_cursor !== null && typeof body.next_cursor !== 'string') return null;
  const items: ErpMovement[] = [];
  for (const it of body.items) {
    if (!it || typeof it !== 'object') return null;
    const m = it as Record<string, unknown>;
    if (typeof m.number !== 'string' || !m.number) return null;
    if (typeof m.wallet_id !== 'string' || !m.wallet_id) return null;
    if (m.direction !== 'IN' && m.direction !== 'OUT') return null;
    if (typeof m.amount !== 'string' || !DECIMAL.test(m.amount)) return null;
    if (typeof m.currency !== 'string' || !CURRENCY.test(m.currency)) return null;
    if (typeof m.type !== 'string' || !m.type) return null;
    if (typeof m.occurred_on !== 'string' || !DAY.test(m.occurred_on)) return null;
    // only the contract's seven fields are kept, whatever else the answer carried
    items.push({ number: m.number, wallet_id: m.wallet_id, direction: m.direction, amount: m.amount, currency: m.currency, type: m.type, occurred_on: m.occurred_on });
  }
  return { items, next_cursor: body.next_cursor ?? null };
}

/** Ask the ERP for a page of the store's movements. Never throws. */
export async function fetchStoreMovements(ask: MovementsAsk, fetcher: Fetcher = fetch as unknown as Fetcher): Promise<ErpMovementsAnswer> {
  let base: string | null;
  let key: string | null;
  try {
    const [address, secret] = await Promise.all([getSiteSetting('ERP_BASE_URL'), getSiteSetting('ERP_READ_KEY')]);
    [base, key] = [erpBaseOf(address), secret];
  } catch {
    return { ok: false, reason: 'NOT_CONFIGURED' };
  }
  if (!base || !key) return { ok: false, reason: 'NOT_CONFIGURED' };

  const q = new URLSearchParams({ store_id: ask.storeId, limit: String(Math.min(Math.max(Math.trunc(ask.limit ?? ERP_PAGE_LIMIT), 1), 200)) });
  if (ask.from && DAY.test(ask.from)) q.set('from', ask.from);
  if (ask.to && DAY.test(ask.to)) q.set('to', ask.to);
  if (ask.cursor && ask.cursor.length <= 500) q.set('cursor', ask.cursor);

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ERP_TIMEOUT_MS);
  try {
    const res = await fetcher(`${base}/api/v1/store-movements?${q.toString()}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: abort.signal, cache: 'no-store', redirect: 'error' });
    if (res.status === 401 || res.status === 403) return { ok: false, reason: 'DENIED' };
    if (!res.ok) return { ok: false, reason: 'UNREACHABLE' };
    const page = readMovementsPage(await readBoundedJson(res));
    return page ? { ok: true, ...page } : { ok: false, reason: 'BAD_ANSWER' };
  } catch {
    // a timeout, a refused connection, a DNS failure: one word, never the error (it may name the address)
    return { ok: false, reason: 'UNREACHABLE' };
  } finally {
    clearTimeout(timer);
  }
}
