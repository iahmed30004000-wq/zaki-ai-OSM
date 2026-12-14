import { getSetting } from '../integration-settings';
import { getApiBaseUrl } from '../telegram/config';

/**
 * THE SCORE BOT'S OWN TELEGRAM CALLS — a bot of its own, with its own token (`TELEGRAM_SCORE_BOT_TOKEN`, sealed, entered on the site).
 *
 * Not the order bot of `telegram/cloud-api.ts` (that one takes the orders in through a webhook and must not be disturbed): this one only
 * SENDS, and learns its one reader through `getUpdates` (no webhook is ever set on it). The token is never logged, never returned and
 * never in an error — a failure is a short code.
 */

export const SCORE_BOT_TOKEN_KEY = 'TELEGRAM_SCORE_BOT_TOKEN';

const API_TIMEOUT_MS = 10_000;

export interface BotResult<T = unknown> {
  ok: boolean;
  result?: T;
  errorCode?: 'NO_TOKEN' | 'TIMEOUT' | 'NETWORK' | 'API_ERROR';
  description?: string;
}

async function call<T>(method: string, payload: Record<string, unknown>, timeoutMs = API_TIMEOUT_MS): Promise<BotResult<T>> {
  const token = await getSetting(SCORE_BOT_TOKEN_KEY);
  if (!token) return { ok: false, errorCode: 'NO_TOKEN' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getApiBaseUrl()}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: 'no-store',
    });
    const data: { ok?: boolean; result?: T; description?: unknown } | null = await res.json().catch(() => null);
    if (res.ok && data?.ok) return { ok: true, result: data.result };
    return { ok: false, errorCode: 'API_ERROR', description: typeof data?.description === 'string' ? data.description.slice(0, 120) : 'unknown' };
  } catch (e) {
    return { ok: false, errorCode: (e as { name?: string })?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK' };
  } finally {
    clearTimeout(timer);
  }
}

export const botConfigured = async (): Promise<boolean> => Boolean(await getSetting(SCORE_BOT_TOKEN_KEY));

export const getMe = () => call<{ id: number; username?: string }>('getMe', {}, 3_000);

export const sendText = (chatId: string, text: string) => call<{ message_id: number }>('sendMessage', { chat_id: chatId, text: text.slice(0, 4096), disable_web_page_preview: true });

export interface BotUpdate {
  update_id: number;
  message?: { text?: string; chat?: { id: number; type?: string }; from?: { username?: string } };
}

/** The messages people sent the bot (private chats only matter). `offset` confirms what was already read. */
export const getUpdates = (offset?: number) =>
  call<BotUpdate[]>('getUpdates', { timeout: 0, limit: 100, allowed_updates: ['message'], ...(offset !== undefined ? { offset } : {}) });
