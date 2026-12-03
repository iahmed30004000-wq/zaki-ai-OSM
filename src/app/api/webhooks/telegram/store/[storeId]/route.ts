/**
 * A STORE'S OWN TELEGRAM BOT'S WEBHOOK — `/api/webhooks/telegram/store/:storeId` (the owner, 2/12; `store-bots.ts`).
 *
 * The same door as the shared bot's (`/api/webhooks/telegram`), for one store's own bot: the secret is checked FIRST,
 * timing-safe, against THIS store's own secret (made by the server when the bot was saved, sealed, never shown), before the
 * body is read; a wrong or missing secret, or a store with no bot, is 403 with no detail. Then the update is read as the
 * shared door reads it, told which bot delivered it — so it becomes an order only in this store, and a chat of any other
 * store is ignored. Duplicates are absorbed by the same unique row (company + chat + message).
 */
import { NextResponse } from 'next/server';
import { verifyStoreBotSecret } from '@/lib/telegram/store-bots';
import { processTelegramUpdate } from '@/lib/telegram/inbound';
import { rateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 256 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const rl = rateLimit(`tg-webhook:${getClientIp(req)}`, 1200, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  // Secret verification FIRST (before reading/parsing the body)
  let verified = false;
  try {
    verified = /^[0-9a-f-]{36}$/i.test(storeId) && (await verifyStoreBotSecret(storeId, req.headers.get('x-telegram-bot-api-secret-token')));
  } catch {
    // Unreadable now: Telegram retries a 5xx, and nothing was read.
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
  if (!verified) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }

  try {
    await processTelegramUpdate(payload, { bot: 'store', storeId });
  } catch (e) {
    console.error('[telegram:store] webhook processing failed:', (e as Error)?.name || 'unknown');
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
