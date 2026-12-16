/**
 * A MESSAGE THE DATABASE REFUSED FOR GOOD LEAVES A TRACE THE OWNER CAN SEE (AU-F31-1, after F-31 · A-088).
 *
 * `storeVerdict` (inbound-store-failure.ts) answers a PERMANENT refusal with 200, so the sender stops sending a message that
 * would be refused the same way for ever. Until now the only trace of it was a log line on the server. This writes ONE row
 * through the ordinary audit writer (`logAudit`), on the company and on the record that received it (the Telegram source,
 * the WhatsApp connection), with the action `INBOUND_MESSAGE_DROPPED` — the audit screen reads it in Arabic.
 *
 * What the row carries is a fixed list of facts that are not the customer's: the channel, the database's error CODE, the
 * provider's own update/message number and the time. Never the text, a name, a phone, an address or a chat/user id.
 * WhatsApp's message id (`wamid…`) is base64 that carries the sender's phone number, so it is kept only as a short one-way
 * fingerprint (`messageRef`): enough to match a known id, never to read a phone out of it.
 *
 * It never throws: a row that cannot be written leaves today's log line, and the sender is still answered 200.
 */
import { createHash } from 'node:crypto';
import { logAudit } from './audit';

export const INBOUND_MESSAGE_DROPPED = 'INBOUND_MESSAGE_DROPPED';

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
}

const fingerprint = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 16);
const short = (v: string, max: number) => v.slice(0, max);

export async function recordDroppedInbound(d: DroppedInbound): Promise<void> {
  try {
    // Every field is written out on purpose: nothing is spread from the message, so nothing of the customer can ride along.
    const newData: Record<string, string | number | null> = {
      channel: d.channel,
      errorCode: short(d.code, 40),
      ...(d.messageId ? { messageId: short(d.messageId, 40) } : {}),
      ...(d.wamid ? { messageRef: fingerprint(d.wamid) } : {}),
      at: new Date().toISOString(),
      ...(d.storeId ? { storeId: d.storeId } : {}),
      ...(typeof d.updateId === 'number' && Number.isFinite(d.updateId) ? { updateId: d.updateId } : {}),
    };
    await logAudit({ companyId: d.companyId, userId: null, action: INBOUND_MESSAGE_DROPPED, entity: d.entity, entityId: d.entityId, newData });
  } catch {
    // The log line the caller already wrote is the trace; the answer to the sender does not change.
  }
}
