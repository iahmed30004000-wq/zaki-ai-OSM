/**
 * PUT    /api/telegram/store-bots/:storeId  `{ token }` — give a store a Telegram orders bot of its own.
 * DELETE /api/telegram/store-bots/:storeId              — take it away: the store goes back to the shared bot.
 *
 * The owner's rule (2/12): «كل بلد إله لحاله … وما في أي إشي مشترك». See `store-bots.ts` for what a store's own bot means at
 * the door. Behind `telegram.connect` — the connection's own key (T-09), the one that registers the shared webhook.
 *
 * ── WRITE-ONLY, AND TRIED BEFORE IT IS KEPT ──
 *
 * The token is entered here, on the site, never in the server's environment (the owner's rule of 17/11). Before anything is
 * stored: its shape is checked, Telegram is asked who the bot is (`getMe` with THAT token), the bot must be neither the shared
 * bot nor another store's (one bot has one webhook — a second store would silently take it), and Telegram must accept this
 * store's webhook address with a fresh secret. Only then is the row written: the token and the secret sealed with the
 * application's key, the last four characters kept to show. The token, the secret and the address's secret never appear in
 * an answer or an audit row.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireCompanyTenant } from '@/lib/auth';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { decryptSecret, encryptSecret, encryptionAvailable } from '@/lib/secrets';
import { getAppUrl, getBotToken } from '@/lib/telegram/config';
import { deleteWebhookAs, getMeAs, setWebhookAs } from '@/lib/telegram/cloud-api';
import { botIdOf, newWebhookSecret, storeWebhookPath } from '@/lib/telegram/store-bots';

const schema = z.object({ token: z.string().trim().min(20).max(120) });

const refuse = (status: number, ar: string, code?: string) => NextResponse.json({ error: ar, errorAr: ar, ...(code ? { code } : {}) }, { status });

async function storeOf(companyId: string, storeId: string) {
  return db.store.findFirst({ where: { id: storeId, companyId }, select: { id: true, name: true } });
}

export async function PUT(req: Request, { params }: { params: Promise<{ storeId: string }> }) {
  try {
    const { storeId } = await params;
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('telegram.connect');

    const store = await storeOf(companyId, storeId);
    if (!store) return refuse(404, 'المتجر غير موجود.');

    const parsed = schema.safeParse(await req.json().catch(() => null));
    const token = parsed.success ? parsed.data.token : '';
    const botId = botIdOf(token);
    // The refusal names no part of what was typed.
    if (!botId) return refuse(400, 'هذا مش رمز بوت — انسخه كامل من BotFather (رقم، ثم «:»، ثم الرمز).', 'BAD_TOKEN');

    if (!encryptionAvailable()) {
      return refuse(500, 'مفتاح التشفير غير مُهيّأ على الخادم — ما بنحفظ رمز بلا تشفير.', 'NO_ENCRYPTION_KEY');
    }
    const appUrl = getAppUrl();
    if (!appUrl) return refuse(409, 'لم يتم ضبط APP_URL — لا يمكن بناء رابط الويبهوك.', 'NO_APP_URL');

    // Not the shared bot: it already reads every store without one, and its webhook is the shared door's.
    if (botIdOf(await getBotToken()) === botId) {
      return refuse(409, 'هذا هو البوت المشترك نفسه — اعمل بوت جديد من BotFather لهالمتجر.', 'SHARED_BOT');
    }
    // Not another store's: one bot has one webhook, so a second store would take it from the first without a word.
    const taken = await db.storeTelegramBot.findFirst({ where: { botId, storeId: { not: storeId } }, select: { storeId: true } });
    if (taken) return refuse(409, 'هذا البوت مربوط بمتجر تاني — كل متجر إله بوته.', 'BOT_TAKEN');

    const me = await getMeAs(token);
    if (!me.ok || !me.result) return refuse(400, 'تيليجرام ما قبل الرمز — تأكد إنه صحيح وما انلغى.', 'TELEGRAM_REFUSED');

    const secret = newWebhookSecret();
    const hooked = await setWebhookAs(token, `${appUrl}${storeWebhookPath(storeId)}`, secret);
    if (!hooked.ok) return refuse(502, 'تيليجرام ما سجّل رابط الويبهوك — ما انحفظ شي، جرّب كمان مرة.', 'WEBHOOK_FAILED');

    const data = {
      botId,
      botUsername: me.result.username ?? null,
      botTokenEncrypted: encryptSecret(token),
      // The last four characters, as «الربط» keeps them for the shared bot (`hintOf`) — the screen puts the dots in front.
      botTokenHint: token.slice(-4),
      webhookSecretEncrypted: encryptSecret(secret),
      webhookSetAt: new Date(),
      updatedById: user.id,
    };
    const before = await db.storeTelegramBot.findUnique({ where: { storeId }, select: { botUsername: true } });
    await db.storeTelegramBot.upsert({
      where: { storeId },
      create: { companyId, storeId, ...data },
      update: data,
    });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'TELEGRAM_STORE_BOT_SET',
      entity: 'Store',
      entityId: storeId,
      // Who and which bot by name — never the token, its hint, or the secret.
      previousData: before ? { botUsername: before.botUsername } : null,
      newData: { store: store.name, botUsername: data.botUsername, by: user.name },
    });

    return NextResponse.json({ success: true, botUsername: data.botUsername, hint: data.botTokenHint });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ storeId: string }> }) {
  try {
    const { storeId } = await params;
    const { user, companyId } = await requireCompanyTenant();
    await requirePermission('telegram.connect');

    const store = await storeOf(companyId, storeId);
    if (!store) return refuse(404, 'المتجر غير موجود.');
    const row = await db.storeTelegramBot.findFirst({
      where: { storeId, companyId },
      select: { id: true, botUsername: true, botTokenEncrypted: true },
    });
    if (!row) return NextResponse.json({ success: true, removed: false });

    // The bot stops posting here (best effort: a token revoked at BotFather cannot be asked, and the row goes anyway —
    // without it the door refuses that bot's posts, so nothing it still sends can become an order).
    try {
      await deleteWebhookAs(decryptSecret(row.botTokenEncrypted));
    } catch {
      /* unreadable or unreachable — the row's removal is what closes the door */
    }
    await db.storeTelegramBot.delete({ where: { id: row.id } });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'TELEGRAM_STORE_BOT_REMOVED',
      entity: 'Store',
      entityId: storeId,
      previousData: { store: store.name, botUsername: row.botUsername, by: user.name },
    });
    return NextResponse.json({ success: true, removed: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
