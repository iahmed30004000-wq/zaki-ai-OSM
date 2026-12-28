import { db } from '../db';
import { updateCompanySettings } from '../company-settings';

/**
 * THE RUN'S OWN RECORD — `Company.settings.lateReturnsState = { v: 1, states: { "<providerId>:<storeId>": LateReturnsState } }`.
 *
 * Kept apart from the setting a person saves (`config.ts`): the job writes here several times a run (the courier's answers come
 * in batches) and must never rewrite what was typed on the screen. Every write is under the company row's lock.
 *
 * What it holds, and why each piece is here:
 *   · scan — the courier's answer about each parcel of the day's check, by list. Asked in batches across the job's wakes so the
 *            two-minute status sweep is never held up, and kept until the send reads it;
 *   · send — what went to whom on its day. A person is CLAIMED (PENDING) before the call to Meta and marked after it, so a second
 *            run, a second press or a restart in the middle sends that person nothing a second time the same day;
 *   · counts / alerted — how many sheets each parcel has been on, for the bell after N (`alertAfter`).
 *
 * Nothing here is a customer's: order ids, barcodes are read from the orders when needed, and the names and numbers of the
 * courier's people the owner typed.
 */

export const LATE_RETURNS_STATE_KEY = 'lateReturnsState';

export const BUCKETS = ['AT_COURIER', 'WAREHOUSE_CHECK', 'NEEDS_PERSON', 'REVIEW', 'NO_ANSWER'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_AR: Record<Bucket, string> = {
  AT_COURIER: 'لسا عند الشركة — بالكشف',
  WAREHOUSE_CHECK: 'الشركة بتقول سلّمتنا ياه — المخزن يتأكد',
  NEEDS_PERSON: 'الشركة بتقول تسلّم للزبون — بدّه شخص',
  REVIEW: 'ملغي أو ما طلع أو كلمة مش واضحة — بدّه مراجعة',
  NO_ANSWER: 'الشركة ما جاوبت عنه',
};

export type SentStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface SentTo {
  name: string;
  phone: string;
  status: SentStatus;
  kind?: 'DOCUMENT' | 'TEMPLATE';
  wamid?: string;
  /** A code, never a message body. */
  error?: string;
}

export interface Scan {
  /** The local day (YYYY-MM-DD, the store's country) the check belongs to. */
  day: string;
  /** Started by «افحص هلق», not by the day's turn: it shows, and sends only if the day's turn is due anyway. */
  manual: boolean;
  startedAt: string;
  doneAt: string | null;
  answers: Partial<Record<Bucket, string[]>>;
  /** Late parcels with no barcode (the old system's): counted, never asked, never sent. */
  noBarcode: number;
  /** The courier did not answer at all: when, and why. The next try waits `OUTAGE_RETRY_MS`. */
  outageAt: string | null;
  outage: string | null;
}

export interface SendRecord {
  day: string;
  at: string;
  /** Who pressed «ابعت هلق»; null for the job. */
  byUserId: string | null;
  count: number;
  recipients: SentTo[];
}

export interface LateReturnsState {
  scan: Scan | null;
  scanRequested: boolean;
  /** The local day the last turn finished (sent, shown in a trial, or found nothing to send). */
  lastRunDay: string | null;
  /** The day the sheets were last counted: a second send the same day (a press after the job) counts nothing again. */
  countedDay: string | null;
  send: SendRecord | null;
  counts: Record<string, number>;
  alerted: string[];
}

export const EMPTY_STATE: LateReturnsState = { scan: null, scanRequested: false, lastRunDay: null, countedDay: null, send: null, counts: {}, alerted: [] };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 64).slice(0, 1000) : []);

function parseScan(raw: unknown): Scan | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.day !== 'string' || !DAY_RE.test(o.day) || !iso(o.startedAt)) return null;
  const a = (o.answers && typeof o.answers === 'object' ? o.answers : {}) as Record<string, unknown>;
  const answers: Partial<Record<Bucket, string[]>> = {};
  for (const b of BUCKETS) if (Array.isArray(a[b])) answers[b] = ids(a[b]);
  return {
    day: o.day,
    manual: o.manual === true,
    startedAt: iso(o.startedAt)!,
    doneAt: iso(o.doneAt),
    answers,
    noBarcode: typeof o.noBarcode === 'number' && Number.isInteger(o.noBarcode) && o.noBarcode >= 0 ? o.noBarcode : 0,
    outageAt: iso(o.outageAt),
    outage: typeof o.outage === 'string' ? o.outage.slice(0, 200) : null,
  };
}

function parseSend(raw: unknown): SendRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.day !== 'string' || !DAY_RE.test(o.day) || !iso(o.at)) return null;
  const recipients: SentTo[] = [];
  for (const r of Array.isArray(o.recipients) ? o.recipients : []) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    if (typeof x.phone !== 'string' || typeof x.name !== 'string') continue;
    const status: SentStatus = x.status === 'SENT' || x.status === 'FAILED' ? x.status : 'PENDING';
    recipients.push({
      name: x.name.slice(0, 60),
      phone: x.phone.slice(0, 20),
      status,
      ...(x.kind === 'DOCUMENT' || x.kind === 'TEMPLATE' ? { kind: x.kind } : {}),
      ...(typeof x.wamid === 'string' ? { wamid: x.wamid.slice(0, 200) } : {}),
      ...(typeof x.error === 'string' ? { error: x.error.slice(0, 60) } : {}),
    });
  }
  return {
    day: o.day,
    at: iso(o.at)!,
    byUserId: typeof o.byUserId === 'string' ? o.byUserId : null,
    count: typeof o.count === 'number' && Number.isInteger(o.count) && o.count >= 0 ? o.count : 0,
    recipients,
  };
}

export function parseState(raw: unknown): LateReturnsState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const counts: Record<string, number> = {};
  if (o.counts && typeof o.counts === 'object') {
    for (const [k, v] of Object.entries(o.counts as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isInteger(v) && v > 0 && k.length <= 64) counts[k] = v;
    }
  }
  return {
    scan: parseScan(o.scan),
    scanRequested: o.scanRequested === true,
    lastRunDay: typeof o.lastRunDay === 'string' && DAY_RE.test(o.lastRunDay) ? o.lastRunDay : null,
    countedDay: typeof o.countedDay === 'string' && DAY_RE.test(o.countedDay) ? o.countedDay : null,
    send: parseSend(o.send),
    counts,
    alerted: ids(o.alerted),
  };
}

function parseStates(raw: unknown): Record<string, LateReturnsState> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const states = (o.states && typeof o.states === 'object' ? o.states : {}) as Record<string, unknown>;
  const out: Record<string, LateReturnsState> = {};
  for (const [k, v] of Object.entries(states)) if (/^[^:]+:[^:]+$/.test(k)) out[k] = parseState(v);
  return out;
}

/** Every state of the company, read fresh (never cached: the send's claims depend on it). Empty on any failure. */
export async function readStates(companyId: string): Promise<Record<string, LateReturnsState>> {
  try {
    const row = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    return parseStates((row?.settings ? JSON.parse(row.settings) : {})[LATE_RETURNS_STATE_KEY]);
  } catch {
    return {};
  }
}

export async function readState(companyId: string, key: string): Promise<LateReturnsState> {
  return (await readStates(companyId))[key] ?? EMPTY_STATE;
}

/**
 * Change one key's state under the row lock. `change` sees the state as stored NOW and returns the next one — or `null` to
 * write nothing. What it returns beside the state (`out`) is handed back, so a claim knows whether it won.
 */
export async function patchState<T = void>(
  companyId: string,
  key: string,
  change: (current: LateReturnsState) => { next: LateReturnsState | null; out?: T }
): Promise<{ state: LateReturnsState; out: T | undefined }> {
  let result: { state: LateReturnsState; out: T | undefined } = { state: EMPTY_STATE, out: undefined };
  await updateCompanySettings<{ v: 1; states: Record<string, LateReturnsState> }>(companyId, LATE_RETURNS_STATE_KEY, (current) => {
    const states = parseStates(current);
    const now = states[key] ?? EMPTY_STATE;
    const { next, out } = change(now);
    result = { state: next ?? now, out };
    if (next) states[key] = next;
    return { v: 1, states };
  });
  return result;
}

/**
 * CLAIM ONE PERSON FOR TODAY'S SHEET — true when this caller may send to them, false when they were already claimed or sent
 * today (by the job, a press, or a run a restart cut short). The claim is written before Meta is called: a run that dies after
 * the call and before the mark leaves «PENDING», which is never sent again that day. One message a person a day, at most.
 */
export async function claimRecipient(
  companyId: string,
  key: string,
  p: { day: string; now: Date; byUserId: string | null; count: number; name: string; phone: string }
): Promise<boolean> {
  const { out } = await patchState<boolean>(companyId, key, (s) => {
    const send: SendRecord =
      s.send && s.send.day === p.day ? { ...s.send, recipients: [...s.send.recipients] } : { day: p.day, at: p.now.toISOString(), byUserId: p.byUserId, count: p.count, recipients: [] };
    const already = send.recipients.find((r) => r.phone === p.phone);
    if (already && already.status !== 'FAILED') return { next: null, out: false };
    send.recipients = send.recipients.filter((r) => r.phone !== p.phone);
    send.recipients.push({ name: p.name, phone: p.phone, status: 'PENDING' });
    send.at = p.now.toISOString();
    send.byUserId = p.byUserId;
    send.count = p.count;
    return { next: { ...s, send }, out: true };
  });
  return out === true;
}

/** Mark a claimed person sent or failed. */
export async function markRecipient(companyId: string, key: string, day: string, phone: string, mark: Omit<SentTo, 'name' | 'phone'>): Promise<void> {
  await patchState(companyId, key, (s) => {
    if (!s.send || s.send.day !== day) return { next: null };
    return {
      next: { ...s, send: { ...s.send, recipients: s.send.recipients.map((r) => (r.phone === phone ? { name: r.name, phone: r.phone, ...mark } : r)) } },
    };
  });
}
