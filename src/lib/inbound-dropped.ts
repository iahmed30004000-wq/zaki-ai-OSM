/**
 * A MESSAGE THE DATABASE REFUSED FOR GOOD LEAVES A TRACE THE OWNER CAN SEE (AU-F31-1, after F-31 · A-088).
 *
 * `storeVerdict` (inbound-store-failure.ts) answers a PERMANENT refusal with 200, so the sender stops sending a message that
 * would be refused the same way for ever. Until now the only trace of it was a log line on the server. The doors now hand
 * back what they dropped (`dropped`), and the webhook route writes it AFTER its answer (`after()`), here: audit rows on the
 * company and on the record that received the message (the Telegram source, the WhatsApp connection), with the action
 * `INBOUND_MESSAGE_DROPPED` — the audit screen reads it in Arabic.
 *
 * What a row carries is a fixed list of facts that are not the customer's: the channel, the database's error CODE, the
 * provider's own update/message number and the time. Never the text, a name, a phone, an address or a chat/user id.
 * WhatsApp's message id (`wamid…`) is base64 that carries the sender's phone number, so it is kept only as a short one-way
 * fingerprint (`messageRef`): enough to match a known id, never to read a phone out of it.
 *
 * Cost: ONE `createMany` per delivery, at most `DROPS_PER_DELIVERY_CAP` rows per company; when more were dropped, the last row
 * says how many more (`moreDropped`, a count only). It never throws: a write that fails leaves the log line the door already
 * wrote, and the sender's answer — already sent — does not change.
 */
import { createHash } from 'node:crypto';
import { db } from './db';

export const INBOUND_MESSAGE_DROPPED = 'INBOUND_MESSAGE_DROPPED';

/** A technical bound on the rows one delivery can write (per company), not a business number. */
export const DROPS_PER_DELIVERY_CAP = 20;

export interface DroppedInbound {
  companyId: string;
  channel: 'TELEGRAM' | 'WHATSAPP';
  /** The record that received the message: `TelegramSource` / `WhatsAppConnection`, and its id. */
  entity: 'TelegramSource' | 'WhatsAppConnection';
  entityId: string;
  storeId?: string | null;
  /** The database's error code (`codeOf`), never its message. */
  code: string;
  /** Telegram: the update's number and the message's number inside its group — the seller's group, not a customer. */
  updateId?: number | null;
  messageId?: string | null;
  /** WhatsApp: the message id, stored ONLY as a fingerprint (it carries the sender's phone). */
  wamid?: string | null;
  /** When the door dropped it (the row's own time is the write's, after the answer). */
  at: Date;
}

const fingerprint = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 16);
const short = (v: string, max: number) => v.slice(0, max);

/** The row's details. Every field is written out on purpose: nothing is spread from the message, so nothing of the customer rides along. */
function detailsOf(d: DroppedInbound, moreDropped: number): Record<string, string | number> {
  return {
    channel: d.channel,
    errorCode: short(d.code, 40),
    ...(d.messageId ? { messageId: short(d.messageId, 40) } : {}),
    ...(d.wamid ? { messageRef: fingerprint(d.wamid) } : {}),
    at: d.at.toISOString(),
    ...(d.storeId ? { storeId: d.storeId } : {}),
    ...(typeof d.updateId === 'number' && Number.isFinite(d.updateId) ? { updateId: d.updateId } : {}),
    ...(moreDropped > 0 ? { moreDropped } : {}),
  };
}

/** The rows to write: per company, the first `cap` drops; the last kept row counts the ones cut. Pure. */
export function droppedAuditRows(drops: readonly DroppedInbound[], cap = DROPS_PER_DELIVERY_CAP) {
  const byCompany = new Map<string, DroppedInbound[]>();
  for (const d of drops) {
    const list = byCompany.get(d.companyId);
    if (list) list.push(d);
    else byCompany.set(d.companyId, [d]);
  }
  const rows: Array<{ companyId: string; userId: null; action: string; entity: string; entityId: string; newData: string }> = [];
  for (const list of byCompany.values()) {
    const kept = list.slice(0, cap);
    const cut = list.length - kept.length;
    kept.forEach((d, i) => {
      rows.push({
        companyId: d.companyId,
        userId: null,
        action: INBOUND_MESSAGE_DROPPED,
        entity: d.entity,
        entityId: d.entityId,
        newData: JSON.stringify(detailsOf(d, i === kept.length - 1 ? cut : 0)),
      });
    });
  }
  return rows;
}

export async function recordDroppedInbounds(drops: readonly DroppedInbound[] | undefined): Promise<void> {
  try {
    if (!drops || drops.length === 0) return;
    const data = droppedAuditRows(drops);
    if (data.length > 0) await db.auditLog.createMany({ data });
  } catch (e) {
    // The log line the door already wrote is the trace; the answer to the sender has gone and does not change.
    console.error('[inbound] the audit rows of dropped messages could not be written:', (e as { code?: unknown } | null)?.code ?? (e as Error)?.name ?? 'unknown');
  }
}

/**
 * Write the drops after the route has answered. Outside a request scope (a script, a test without one) `after` throws, and the
 * drops are written in place instead — still never throwing.
 */
export async function recordDroppedAfterAnswer(drops: readonly DroppedInbound[] | undefined, after: (task: () => Promise<void>) => void): Promise<void> {
  if (!drops || drops.length === 0) return;
  try {
    after(() => recordDroppedInbounds(drops));
  } catch {
    await recordDroppedInbounds(drops);
  }
}
