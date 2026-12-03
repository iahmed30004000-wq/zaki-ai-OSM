/**
 * GET /api/telegram/store-bots — EVERY STORE, AND WHICH BOT READS ITS ORDERS (the owner, 2/12; `store-bots.ts`).
 *
 * For each store of the company: its own bot when it has one (the bot's @name and the token's last four characters — never
 * the token, never the webhook secret), else «the shared bot, as before»; and the chats and topics that feed it
 * (`telegram_sources`, unchanged). Behind `telegram.view`, the key that already shows the bot's status and the chats.
 */
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireCompanyTenant } from '@/lib/auth';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { botConfigured } from '@/lib/telegram/config';

export async function GET() {
  try {
    const { companyId } = await requireCompanyTenant();
    await requirePermission('telegram.view');

    const [stores, bots, sources, sharedConfigured] = await Promise.all([
      db.store.findMany({
        where: { companyId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, country: { select: { name: true } } },
      }),
      db.storeTelegramBot.findMany({
        where: { companyId },
        // Never the token or the secret: the four characters and the name only.
        select: { storeId: true, botUsername: true, botTokenHint: true, webhookSetAt: true },
      }),
      db.telegramSource.findMany({
        where: { companyId, storeId: { not: null } },
        select: { storeId: true, chatTitle: true, chatId: true, topicId: true, topicName: true, isActive: true },
      }),
      botConfigured(),
    ]);

    const botOf = new Map(bots.map((b) => [b.storeId, b]));
    return NextResponse.json({
      shared: { configured: sharedConfigured },
      stores: stores.map((s) => {
        const own = botOf.get(s.id);
        return {
          id: s.id,
          name: s.name,
          country: s.country?.name ?? null,
          ownBot: own ? { username: own.botUsername, hint: own.botTokenHint, webhookSetAt: own.webhookSetAt } : null,
          sources: sources
            .filter((x) => x.storeId === s.id)
            .map(({ storeId: _s, ...x }) => { void _s; return x; }),
        };
      }),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
