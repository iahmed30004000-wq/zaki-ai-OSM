'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * «أرقام واتساب حسب البلد» — ONE CLOUD API NUMBER PER COUNTRY (the owner, 02/12: «سوريا والأردن منفصلين»).
 *
 * Where the owner adds Jordan's number (its Phone Number ID, WABA ID and a permanent token — checked with Meta, sealed, never
 * shown again), binds each number to its country (the site's own number included; «كل البلدان» = the company default that
 * serves every country without a number of its own), and switches the order bot per number with a few words of its own.
 *
 * Changing anything is the owner's: `settings.manage` (the server asks it again). Others see the list read-only.
 */
interface NumberRow {
  id: string;
  phoneNumber: string | null;
  displayName: string | null;
  phoneNumberId: string;
  wabaId: string;
  status: 'CONNECTED' | 'NEEDS_SETUP';
  lastError: string | null;
  countryId: string | null;
  ownToken: boolean;
  botEnabled: boolean | null;
  botPersona: string;
}
interface CountryRow {
  id: string;
  name: string;
  code: string;
}

const BOT_CHOICES = [
  { value: 'inherit', label: 'متل إعداد البوت العام' },
  { value: 'on', label: 'شغّال على هالرقم' },
  { value: 'off', label: 'موقوف على هالرقم' },
];
const botValue = (b: boolean | null) => (b === true ? 'on' : b === false ? 'off' : 'inherit');
const botFrom = (v: string): boolean | null => (v === 'on' ? true : v === 'off' ? false : null);

function NumberEditor({ row, countries, canManage, onChanged }: { row: NumberRow; countries: CountryRow[]; canManage: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [countryId, setCountryId] = useState(row.countryId ?? '');
  const [bot, setBot] = useState(botValue(row.botEnabled));
  const [persona, setPersona] = useState(row.botPersona ?? '');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | 'off' | null>(null);

  const send = async (kind: 'save' | 'test' | 'off', url: string, method: string, body?: unknown, done = 'انحفظ') => {
    setBusy(kind);
    try {
      await apiJson(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      toast.done(done);
      setToken('');
      onChanged();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'ما زبط');
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    void send('save', `/api/whatsapp/numbers/${row.id}`, 'PATCH', {
      countryId: countryId || null,
      botEnabled: botFrom(bot),
      botPersona: persona,
      ...(token.trim() ? { accessToken: token.trim() } : {}),
    });

  return (
    <fieldset className="space-y-3 rounded-lg border border-[var(--sys-border)] p-3">
      <legend className="px-1 text-sm font-semibold text-[var(--sys-heading)]">
        <span dir="ltr">{row.phoneNumber || row.phoneNumberId}</span>
        {row.displayName ? ` — ${row.displayName}` : ''}
      </legend>
      <p className="text-note text-[var(--sys-muted-foreground)]">
        {row.status === 'CONNECTED' ? 'متصل' : 'يحتاج إعداد'} · {row.ownToken ? 'رمزه محفوظ مشفّر هون' : 'رقم «الربط» — رمزه من بطاقة «القيم المطلوبة»'}
        {row.lastError ? ` · آخر خطأ: ${row.lastError}` : ''}
      </p>
      <Select
        label="البلد اللي بيخدمه"
        value={countryId}
        disabled={!canManage || busy !== null}
        options={[{ value: '', label: 'كل البلدان (الرقم الافتراضي)' }, ...countries.map((c) => ({ value: c.id, label: c.name }))]}
        onChange={(e) => setCountryId(e.target.value)}
      />
      <Select
        label="بوت الطلبات على هالرقم"
        value={bot}
        disabled={!canManage || busy !== null}
        options={BOT_CHOICES}
        onChange={(e) => setBot(e.target.value)}
      />
      <Textarea
        label="كلام إضافي للبوت على هالرقم (اختياري)"
        value={persona}
        rows={3}
        maxLength={1500}
        disabled={!canManage || busy !== null}
        helperText="مثلاً التوصيل والأسعار وطريقة الحكي بهالبلد — بينضاف لشخصية البوت العامة."
        onChange={(e) => setPersona(e.target.value)}
      />
      {row.ownToken && canManage && (
        <Input
          label="رمز وصول جديد (اختياري)"
          type="password"
          dir="ltr"
          autoComplete="off"
          value={token}
          disabled={busy !== null}
          helperText="بيتجرّب مع ميتا قبل ما ينحفظ، وما بينعرض بعد الحفظ."
          onChange={(e) => setToken(e.target.value)}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {canManage && (
          <Button type="button" size="sm" onClick={save} loading={busy === 'save'} disabled={busy !== null}>
            احفظ
          </Button>
        )}
        <Button type="button" size="sm" variant="secondary" onClick={() => void send('test', `/api/whatsapp/numbers/${row.id}/test`, 'POST', {}, 'الاتصال شغّال')} loading={busy === 'test'} disabled={busy !== null}>
          اختبار
        </Button>
        {canManage && row.ownToken && (
          <Button type="button" size="sm" variant="danger" onClick={() => void send('off', `/api/whatsapp/numbers/${row.id}`, 'PATCH', { disconnect: true }, 'انفصل الرقم')} loading={busy === 'off'} disabled={busy !== null}>
            افصل الرقم
          </Button>
        )}
      </div>
    </fieldset>
  );
}

export function WhatsAppNumbersCard() {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [data, setData] = useState<{ numbers: NumberRow[]; countries: CountryRow[] } | null>(null);
  const [add, setAdd] = useState({ countryId: '', phoneNumberId: '', wabaId: '', accessToken: '' });
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiJson<{ numbers?: NumberRow[]; countries?: CountryRow[] }>('/api/whatsapp/numbers');
      // An answer of another shape (an older server) draws an empty list, never a broken settings page.
      setData({ numbers: Array.isArray(d?.numbers) ? d.numbers : [], countries: Array.isArray(d?.countries) ? d.countries : [] });
    } catch {
      setData(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return null;

  const submit = async () => {
    setAdding(true);
    try {
      await apiJson('/api/whatsapp/numbers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...add, countryId: add.countryId || null }),
      });
      toast.done('انضاف الرقم');
      setAdd({ countryId: '', phoneNumberId: '', wabaId: '', accessToken: '' });
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'ما زبط');
    } finally {
      setAdding(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="أرقام واتساب حسب البلد"
        subtitle="لكل بلد رقمه: الطلب بالأردن بينبعت من رقم الأردن، وردّ الزبون بيوصل لمحادثة الأردن. رقم «كل البلدان» بيخدم أي بلد ما إله رقم."
      />
      <CardContent className="space-y-4">
        <p className="text-note text-[var(--sys-muted-foreground)]">
          ميتا ما بتوصّل رسائل الشركات لأرقام سوريا (+963) — خلّي سوريا على واتساب الموظفة بإعداد «بعد لا يرد» لحد ما توصل رسالة تجربة.
        </p>
        <p className="text-note text-[var(--sys-muted-foreground)]">
          الموظفة بتشوف بالصندوق بس محادثات أرقام بلدانها، ومحادثات رقم «كل البلدان». الرقم بيضل يستقبل على نفس رابط الويبهوك
          <code className="mx-1 px-1.5 py-0.5 rounded-lg bg-[var(--sys-surface-strong)]" dir="ltr">/api/webhooks/whatsapp</code>
          — سجّله بتطبيق ميتا نفسه.
        </p>

        {data.numbers.length === 0 ? (
          <p className="text-note text-[var(--sys-muted)]">ما في أرقام موصولة بعد.</p>
        ) : (
          data.numbers.map((n) => <NumberEditor key={n.id} row={n} countries={data.countries} canManage={canManage} onChanged={() => void load()} />)
        )}

        {canManage ? (
          <fieldset className="space-y-3 rounded-lg border border-dashed border-[var(--sys-border)] p-3">
            <legend className="px-1 text-sm font-semibold text-[var(--sys-heading)]">أضف رقم لبلد</legend>
            <Select
              label="البلد"
              value={add.countryId}
              disabled={adding}
              options={[{ value: '', label: 'كل البلدان (الرقم الافتراضي)' }, ...data.countries.map((c) => ({ value: c.id, label: c.name }))]}
              onChange={(e) => setAdd({ ...add, countryId: e.target.value })}
            />
            <Input label="Phone Number ID" dir="ltr" inputMode="numeric" value={add.phoneNumberId} disabled={adding} onChange={(e) => setAdd({ ...add, phoneNumberId: e.target.value })} />
            <Input label="WhatsApp Business Account ID" dir="ltr" inputMode="numeric" value={add.wabaId} disabled={adding} onChange={(e) => setAdd({ ...add, wabaId: e.target.value })} />
            <Input
              label="رمز الوصول الدائم"
              type="password"
              dir="ltr"
              autoComplete="off"
              value={add.accessToken}
              disabled={adding}
              helperText="بيتجرّب مع ميتا، بينحفظ مشفّر، وما بينعرض مرة تانية."
              onChange={(e) => setAdd({ ...add, accessToken: e.target.value })}
            />
            <Button type="button" onClick={() => void submit()} loading={adding} disabled={adding || !add.phoneNumberId.trim() || !add.wabaId.trim() || !add.accessToken.trim()}>
              أضف الرقم
            </Button>
          </fieldset>
        ) : (
          <p className="text-note text-[var(--sys-muted)]">بيضيف الأرقام ويغيّرها بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>
        )}
      </CardContent>
    </Card>
  );
}
