'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';

/**
 * «سكور التأكيد اليومي» — the day's score of the confirmation girls, sent to one person on Telegram (a card of «الإعدادات ← الربط»).
 *
 * The bot's own token is a row of «القيم المطلوبة» under it (`TELEGRAM_SCORE_BOT_TOKEN`, write-only). Here: who gets it (a username), at what
 * hour (default 22:00, Amman), the switch (OFF until pressed), «اربط المستلم» (the bot looks for his «Start») and «ابعت تجربة». The server
 * decides who may (`telegram.connect`); the card shows no token and no chat id.
 */
interface View {
  enabled: boolean;
  recipientUsername: string;
  hour: number;
  timezone: string;
  linked: boolean;
  lastSentDay: string | null;
  botConfigured: boolean;
  botUsername: string | null;
}

const ZONES = [
  { value: 'Asia/Amman', label: 'عمّان' },
  { value: 'Asia/Damascus', label: 'دمشق' },
  { value: 'Asia/Riyadh', label: 'الرياض' },
  { value: 'Asia/Dubai', label: 'دبي' },
  { value: 'Africa/Cairo', label: 'القاهرة' },
];
// 06:00–23:00: the message is the local day so far, so an hour after midnight would report a day just begun.
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6).map((h) => ({ value: h, label: `${String(h).padStart(2, '0')}:00` }));

export function ScoreDigestCard() {
  const toast = useToast();
  const [view, setView] = useState<View | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const v = await apiJson<View>('/api/settings/score-digest');
      // An answer that is not the card's own shape draws no card, rather than a broken one.
      if (typeof v?.enabled !== 'boolean') return setView(null);
      setView(v);
      setUsername(v.recipientUsername);
    } catch {
      setView(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!view) return null;

  const put = async (body: Record<string, unknown>, done = 'انحفظ') => {
    setBusy('put');
    try {
      const v = await apiJson<View>('/api/settings/score-digest', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setView(v);
      setUsername(v.recipientUsername);
      toast.done(done);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      throw e;
    } finally {
      setBusy(null);
    }
  };

  const act = async (action: 'link' | 'test') => {
    setBusy(action);
    setVerdict(null);
    try {
      await apiJson('/api/settings/score-digest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      setVerdict(action === 'link' ? 'انربط المستلم ✓' : 'انبعتت التجربة ✓');
      await load();
    } catch (e) {
      setVerdict(e instanceof Error ? e.message : 'تعذّر');
    } finally {
      setBusy(null);
    }
  };

  const changed = username.trim().replace(/^@/, '').toLowerCase() !== view.recipientUsername;

  return (
    <Card>
      <CardHeader
        title="سكور التأكيد اليومي"
        subtitle="ملخص بنات التأكيد لكل متجر (سحبت · أكّدت · ملغي · النسبة) بيوصل المستلم على تيليجرام كل يوم — أسماء البنات وأرقامهن بس، ولا بيانات زبائن"
      />
      <CardContent className="space-y-3">
        <Switch
          label="إرسال الملخص كل يوم"
          checked={view.enabled}
          disabled={busy !== null}
          onChange={(next) => put({ enabled: next }, next ? 'اشتغل الإرسال اليومي' : 'وقف الإرسال اليومي')}
        />
        {!view.botConfigured && <p className="text-note text-[var(--sys-destructive)]">ناقص رمز البوت — احفظه بخانة «رمز بوت سكور التأكيد» تحت.</p>}
        {view.botUsername && (
          <p className="text-note text-[var(--sys-muted-foreground)]">
            البوت: <span dir="ltr">@{view.botUsername}</span> — المستلم لازم يفتحه ويضغط «Start» مرة وحدة.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <Input label="اسم مستخدم المستلم على تيليجرام" dir="ltr" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <Button type="button" size="sm" disabled={busy !== null || !changed} onClick={() => { void put({ recipientUsername: username }).catch(() => undefined); }}>
            حفظ الاسم
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select label="ساعة الإرسال" value={view.hour} options={HOURS} disabled={busy !== null} onChange={(e) => { void put({ hour: Number(e.target.value) }).catch(() => undefined); }} />
          <Select label="المنطقة الزمنية" value={view.timezone} options={ZONES.some((z) => z.value === view.timezone) ? ZONES : [...ZONES, { value: view.timezone, label: view.timezone }]} disabled={busy !== null} onChange={(e) => { void put({ timezone: e.target.value }).catch(() => undefined); }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-note text-[var(--sys-muted-foreground)]">
            {verdict ?? (view.linked ? 'المستلم مربوط ✓' : 'المستلم لسا مش مربوط')}
            {view.lastSentDay ? ` · آخر إرسال: ${view.lastSentDay}` : ''}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={busy !== null || !view.recipientUsername || changed} onClick={() => { void act('link'); }}>
              {busy === 'link' ? 'جارٍ الربط...' : 'اربط المستلم'}
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy !== null || !view.recipientUsername || changed} onClick={() => { void act('test'); }}>
              {busy === 'test' ? 'جارٍ الإرسال...' : 'ابعت تجربة'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
