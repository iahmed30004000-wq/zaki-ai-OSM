'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useConfirm } from '@/components/ui/Confirm';
import { screenApi as crmApi } from '@/lib/screen-api';

/**
 * «بوت كل متجر» — WHICH BOT READS EACH STORE'S ORDERS (the owner, 2/12: «كل بلد إله لحاله … وما في أي إشي مشترك»).
 *
 * Under «حالة البوت», which is the SHARED bot's. Every store is listed with its answer: its own bot (@name ••••1234), or the
 * shared bot as before. The owner pastes a BotFather token for a store and presses «اربط»: the server tries it with
 * Telegram, registers that store's own webhook, and from then on the store's orders come through its bot only — the shared
 * bot stands down for it. «افصل» gives the store back to the shared bot. A token is never shown again once saved: the
 * field empties, and only its last four characters come back.
 *
 * The chats and topics each store reads are the ones in «المجموعات والمواضيع المرتبطة» above, unchanged — listed here per
 * store so the owner sees the whole of one store's Telegram in one line. Its bot must be a member of those chats.
 */

interface StoreRow {
  id: string;
  name: string;
  country: string | null;
  ownBot: { username: string | null; hint: string; webhookSetAt: string | null } | null;
  sources: { chatTitle: string | null; chatId: string; topicId: number | null; topicName: string | null; isActive: boolean }[];
}

export function TelegramStoreBotsCard({ canManage }: { canManage: boolean }) {
  const ask = useConfirm();
  const [stores, setStores] = useState<StoreRow[] | null>(null);
  const [shared, setShared] = useState<boolean>(false);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ storeId: string; ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await crmApi('/api/telegram/store-bots');
      setStores(res.stores ?? []);
      setShared(!!res.shared?.configured);
    } catch {
      setStores([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function connect(s: StoreRow) {
    const token = (tokens[s.id] ?? '').trim();
    if (!token) return;
    setBusy(s.id);
    setMsg(null);
    try {
      const res = await crmApi(`/api/telegram/store-bots/${s.id}`, { method: 'PUT', body: JSON.stringify({ token }) });
      setMsg({ storeId: s.id, ok: true, text: `صار لـ«${s.name}» بوته الخاص${res?.botUsername ? ` @${res.botUsername}` : ''} — طلباته بتوصل منه بس.` });
    } catch (e: unknown) {
      setMsg({ storeId: s.id, ok: false, text: e instanceof Error ? e.message : 'تعذر الربط' });
    } finally {
      // Emptied whatever happened: a token left in a field is a token on a screen.
      setTokens((t) => ({ ...t, [s.id]: '' }));
      setBusy(null);
      await load();
    }
  }

  async function disconnect(s: StoreRow) {
    const ok = await ask({
      title: `فصل بوت «${s.name}»؟`,
      body: 'المتجر برجع للبوت المشترك متل قبل. الطلبات والرسائل والمجموعات بتضل متل ما هي.',
      confirmLabel: 'افصل',
      cancelLabel: 'إلغاء',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(s.id);
    try {
      await crmApi(`/api/telegram/store-bots/${s.id}`, { method: 'DELETE' });
      setMsg({ storeId: s.id, ok: true, text: 'انفصل — المتجر رجع للبوت المشترك.' });
    } catch (e: unknown) {
      setMsg({ storeId: s.id, ok: false, text: e instanceof Error ? e.message : 'تعذر الفصل' });
    } finally {
      setBusy(null);
      await load();
    }
  }

  return (
    <Card>
      <CardHeader
        title="بوت كل متجر"
        subtitle="كل متجر بيقدر يكون إله بوت طلبات خاص — بيقرا مجموعاته بس، والبوت المشترك بيوقف عنه. المتجر اللي ما إله بوت بيضل على المشترك متل قبل."
      />
      <CardContent>
        {stores === null ? (
          <p className="py-4 text-note text-[var(--sys-muted-foreground)]">جارٍ التحميل...</p>
        ) : stores.length === 0 ? (
          <p className="py-2 text-note text-[var(--sys-muted-foreground)]">ما في متاجر.</p>
        ) : (
          <ul className="space-y-3" dir="rtl">
            {stores.map((s) => (
              <li key={s.id} className="rounded-lg border border-[var(--sys-border)] p-3" data-testid={`tg-store-${s.id}`}>
                <p className="text-note font-semibold text-[var(--sys-heading)]">
                  {s.name}
                  {s.country ? <span className="font-normal text-[var(--sys-muted)]"> · {s.country}</span> : null}
                </p>
                <p className="mt-0.5 text-note">
                  {s.ownBot ? (
                    <span className="text-[var(--sys-success)]">
                      بوته الخاص{s.ownBot.username ? <span dir="ltr"> @{s.ownBot.username}</span> : null}
                      <span className="font-mono text-[var(--sys-muted)]" dir="ltr"> ••••{s.ownBot.hint}</span>
                    </span>
                  ) : shared ? (
                    <span className="text-[var(--sys-warning)]">على البوت المشترك (متل قبل)</span>
                  ) : (
                    <span className="text-[var(--sys-muted-foreground)]">ما في بوت — ما بيوصل منه طلبات تلجرام</span>
                  )}
                </p>
                <p className="mt-0.5 text-note text-[var(--sys-muted-foreground)]">
                  {s.sources.length === 0
                    ? 'ما في مجموعة مربوطة بهالمتجر.'
                    : `المجموعات: ${s.sources
                        .map((x) => `${x.chatTitle || x.chatId}${x.topicId ? ` ← ${x.topicName || `موضوع ${x.topicId}`}` : ''}${x.isActive ? '' : ' (موقوفة)'}`)
                        .join('، ')}`}
                </p>
                {canManage && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Input
                      type="password"
                      value={tokens[s.id] ?? ''}
                      onChange={(e) => setTokens((t) => ({ ...t, [s.id]: e.target.value }))}
                      placeholder={s.ownBot ? 'رمز جديد لتبديل البوت' : 'رمز البوت من BotFather'}
                      dir="ltr"
                      autoComplete="off"
                      aria-label={`رمز بوت ${s.name}`}
                      className="min-w-0 flex-1"
                    />
                    <Button type="button" size="sm" disabled={busy === s.id || (tokens[s.id] ?? '').trim().length < 20} onClick={() => { void connect(s); }}>
                      {busy === s.id ? 'جارٍ...' : 'اربط'}
                    </Button>
                    {s.ownBot && (
                      <Button type="button" size="sm" variant="secondary" disabled={busy === s.id} onClick={() => { void disconnect(s); }}>
                        افصل
                      </Button>
                    )}
                  </div>
                )}
                {msg?.storeId === s.id && (
                  <p className={`mt-1 text-note ${msg.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg.text}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-note leading-relaxed text-[var(--sys-muted)]">
          الرمز بيتشفّر قبل الحفظ وما بينعرض بعدها أبداً (آخر 4 خانات بس). البوت الخاص لازم يكون عضو بمجموعات متجره، ومع
          تعطيل Privacy Mode متل البوت المشترك. رسالة بتوصل من بوت متجر عن مجموعة متجر تاني بتنتجاهل — ما بتصير طلب بالغلط.
        </p>
      </CardContent>
    </Card>
  );
}
