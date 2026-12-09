'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * «دول رقم الشركة» — WHICH COUNTRIES THE COMPANY'S WHATSAPP NUMBER SERVES (`company-countries.ts`, the owner 08/12).
 *
 * One box per country the company works in. Every box ticked is saved as «every country» (today's behaviour, and a country
 * added later is served too); fewer is saved as that list, and every door that sends from the company's number — the call
 * sheet, «قايمة الاسترجاع», «واتساب OMS», the inbox, the bot, the shop's API button — refuses the others. Saved by whoever
 * holds `settings.manage`; the server asks it again.
 */
interface View {
  setting: { only: string[] | null };
  countries: Array<{ dialCode: string; name: string }>;
}

export function WhatsAppCountriesCard() {
  const toast = useToast();
  const canManage = useCan('settings.manage');
  const [view, setView] = useState<View | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const show = useCallback((v: View) => {
    setView(v);
    setTicked(new Set(v.setting.only ?? v.countries.map((c) => c.dialCode)));
  }, []);

  useEffect(() => {
    apiJson<View>('/api/settings/whatsapp-countries')
      .then(show)
      .catch(() => setView(null));
  }, [show]);

  if (!view) return null;

  const all = view.countries.every((c) => ticked.has(c.dialCode));

  const save = async () => {
    setBusy(true);
    try {
      const only = all ? null : view.countries.map((c) => c.dialCode).filter((d) => ticked.has(d));
      const d = await apiJson<{ setting: View['setting'] }>('/api/settings/whatsapp-countries', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ only }),
      });
      show({ ...view, setting: d.setting });
      toast.done('انحفظ');
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="دول رقم الشركة"
        subtitle="رقم واتساب الشركة لأي دول: الزبون من دولة مش معلّمة ما بينبعتله شي من رقم الشركة، والموظفة بتبعت من واتسابها."
      />
      <CardContent className="space-y-3">
        {view.countries.length === 0 ? (
          <p className="text-note text-[var(--sys-muted)]">ما في دول مسجّلة للشركة.</p>
        ) : (
          view.countries.map((c) => (
            <Checkbox
              key={c.dialCode}
              checked={ticked.has(c.dialCode)}
              disabled={!canManage || busy}
              label={
                <>
                  {c.name} <span dir="ltr">+{c.dialCode}</span>
                </>
              }
              onChange={(on) => {
                const next = new Set(ticked);
                if (on) next.add(c.dialCode);
                else next.delete(c.dialCode);
                setTicked(next);
              }}
            />
          ))
        )}
        <p className="text-note text-[var(--sys-muted-foreground)]">
          بيشمل: «ابعت من رقم الشركة» بعد لا يرد، «قايمة الاسترجاع»، «واتساب OMS»، الردود والقالب بصندوق الواتس، بوت الطلبات، وزر
          واتساب المتجر لما يكون على «واتساب بزنس API».
        </p>
        {ticked.size === 0 && view.countries.length > 0 && (
          <p className="text-note text-[var(--sys-warning)]">بلا ولا دولة، رقم الشركة ما بيبعت لحدا.</p>
        )}
        {canManage ? (
          <Button type="button" onClick={() => void save()} loading={busy} disabled={busy}>
            احفظ
          </Button>
        ) : (
          <p className="text-note text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «إعدادات النظام الحسّاسة».</p>
        )}
      </CardContent>
    </Card>
  );
}
