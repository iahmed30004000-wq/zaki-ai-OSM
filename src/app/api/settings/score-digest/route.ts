import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { cleanUsername, isZone, patchConfig, readConfig, USERNAME_RE } from '@/lib/score-digest/config';
import { botConfigured, getMe } from '@/lib/score-digest/bot';
import { findRecipientChat } from '@/lib/score-digest/link';
import { sendDigest } from '@/lib/score-digest/run';

/**
 * /api/settings/score-digest — «سكور التأكيد اليومي»: the daily message of the girls' score to a person on Telegram.
 *
 * GET   the settings and where the bot stands (never the token, never the chat id — only «linked»).
 * PUT   enabled · recipientUsername · hour · timezone. Changing the recipient forgets the old chat.
 * POST  { action: 'link' } — the bot looks for the recipient's «Start» · { action: 'test' } — sends today's message now (marks nothing).
 *
 * The key is the connection's own, `telegram.connect` (the card sits in «الإعدادات ← الربط»). The message holds the girls' names and
 * counts per store — no customer field (`score-digest/format.ts`). The bot's token is a sealed setting of its own.
 */

const putSchema = z
  .object({
    enabled: z.boolean().optional(),
    recipientUsername: z.string().max(40).optional(),
    hour: z.number().int().min(0).max(23).optional(),
    timezone: z.string().min(3).max(60).optional(),
  })
  .strict();
const postSchema = z.object({ action: z.enum(['link', 'test']) }).strict();

/** A test goes to a real person: one every 20 seconds per company is plenty. */
const TEST_GAP_MS = 20_000;
const lastTest = new Map<string, number>();

async function view(companyId: string) {
  const cfg = await readConfig(companyId);
  const hasBot = await botConfigured();
  let botUsername: string | null = null;
  if (hasBot) {
    const me = await getMe();
    botUsername = me.ok ? me.result?.username ?? null : null;
  }
  return {
    enabled: cfg.enabled,
    recipientUsername: cfg.recipientUsername,
    hour: cfg.hour,
    timezone: cfg.timezone,
    linked: cfg.chatId !== null,
    lastSentDay: cfg.lastSentDay,
    botConfigured: hasBot,
    botUsername,
  };
}

export async function GET() {
  try {
    const { companyId } = await requireContext();
    await requirePermission('telegram.connect');
    return NextResponse.json(await view(companyId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId } = await requireContext();
    await requirePermission('telegram.connect');
    const parsed = putSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'الطلب مش بالشكل المطلوب', code: 'INVALID_BODY' }, { status: 400 });
    const { enabled, recipientUsername, hour, timezone } = parsed.data;

    const patch: Parameters<typeof patchConfig>[1] = {};
    if (recipientUsername !== undefined) {
      const name = cleanUsername(recipientUsername);
      if (name !== '' && !USERNAME_RE.test(name)) {
        return NextResponse.json({ error: 'اسم المستخدم لازم يكون 5 حروف أو أكتر (حروف إنجليزية وأرقام و _)', code: 'BAD_USERNAME' }, { status: 400 });
      }
      patch.recipientUsername = name;
    }
    if (timezone !== undefined) {
      if (!isZone(timezone)) return NextResponse.json({ error: 'المنطقة الزمنية مش معروفة', code: 'BAD_TIMEZONE' }, { status: 400 });
      patch.timezone = timezone;
    }
    if (hour !== undefined) patch.hour = hour;
    if (enabled !== undefined) patch.enabled = enabled;

    const before = await readConfig(companyId);
    if (patch.enabled === true && !(patch.recipientUsername ?? before.recipientUsername)) {
      return NextResponse.json({ error: 'اكتب اسم مستخدم المستلم قبل التشغيل', code: 'NO_RECIPIENT' }, { status: 400 });
    }
    await patchConfig(companyId, patch);
    // Names, hour and the switch — never a token or a chat id.
    await logAudit({ companyId, userId: user.id, action: 'SCORE_DIGEST_SETTINGS_SAVED', entity: 'Company', entityId: companyId, newData: { ...patch } });
    return NextResponse.json(await view(companyId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { companyId } = await requireContext();
    await requirePermission('telegram.connect');
    const parsed = postSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'الطلب مش بالشكل المطلوب', code: 'INVALID_BODY' }, { status: 400 });

    const cfg = await readConfig(companyId);
    if (!cfg.recipientUsername) return NextResponse.json({ error: 'اكتب اسم مستخدم المستلم أول', code: 'NO_RECIPIENT' }, { status: 400 });

    if (parsed.data.action === 'link') {
      const out = await findRecipientChat(cfg.recipientUsername);
      if (out.ok) {
        await patchConfig(companyId, { chatId: out.chatId });
        return NextResponse.json({ ok: true, linked: true });
      }
      const message =
        out.reason === 'NO_TOKEN' ? 'احفظ رمز البوت أول' : out.reason === 'NOT_STARTED' ? 'ما لقيت رسالة من المستلم — لازم يفتح البوت ويضغط «Start» وبعدين جرّب' : 'ما قدرت أقرا من تيليجرام — جرّب كمان شوي';
      return NextResponse.json({ ok: false, linked: false, reason: out.reason, error: message }, { status: out.reason === 'BOT_ERROR' ? 502 : 409 });
    }

    const now = Date.now();
    if (now - (lastTest.get(companyId) ?? 0) < TEST_GAP_MS) {
      return NextResponse.json({ error: 'استنى شوي قبل تجربة تانية', code: 'TOO_SOON' }, { status: 429 });
    }
    lastTest.set(companyId, now);
    const out = await sendDigest(companyId, cfg, new Date(now), false);
    if (out.sent) return NextResponse.json({ ok: true, parts: out.parts });
    const message =
      out.reason === 'NO_TOKEN' ? 'احفظ رمز البوت أول' : out.reason === 'NOT_STARTED' ? 'المستلم لسا ما ضغط «Start» على البوت' : out.reason === 'NO_RECIPIENT' ? 'اكتب اسم المستلم أول' : 'تيليجرام رفض الإرسال — تأكد من الرمز وإنو المستلم ما حظر البوت';
    return NextResponse.json({ ok: false, reason: out.reason, error: message }, { status: out.reason === 'BOT_ERROR' ? 502 : 409 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
