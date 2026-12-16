'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { apiFetch } from '@/lib/api-client';
import { RiMoneyDollarCircleLine, RiPlugLine, RiStockLine } from '@remixicon/react';

/**
 * «الربط مع الإدارة العامة» AND «وضع المخزون لكل بلد» — THE OWNER'S TWO SWITCHES, SET FROM THE SITE (S26c-5).
 *
 * The owner's standing rule: no link and no switch is ever set by a server command. Both live here, on «إعدادات النظام»; the scripts stay only for an emergency.
 * The card draws nothing for anybody but the owner: the door (`/api/settings/erp-link`) answers 403 and the card stays away.
 *
 * Every change asks first, in plain words, what the state does; «شغّال» for a country is shut — greyed, with the reason written under it — until the country's opening count is done,
 * and the door refuses it on its own too. A change is audited by the door.
 */

type Mode = 'OFF' | 'SHADOW' | 'ON';
interface Country {
  id: string; name: string; mode: Mode; onAllowed: boolean; onReason: string | null;
  /** وضع الفلوس (S29) — an older server that does not know it answers without these, and the section simply does not draw */
  moneyMode?: Mode; moneyOnAllowed?: boolean; moneyOnReason?: string | null;
}
interface View { link: boolean; countries: Country[] }
type Pending = { kind: 'link'; on: boolean } | { kind: 'country'; country: Country; mode: Mode } | { kind: 'money'; country: Country; mode: Mode };

const MODES: { mode: Mode; label: string; what: string }[] = [
  { mode: 'OFF', label: 'مطفي', what: 'المخزون بيمشي بالنظام القديم متل ما هو. العدّادات بتوقف تتحدّث، فإذا رجّعتها بعدين لازم تنقارن من جديد.' },
  { mode: 'SHADOW', label: 'مراقبة', what: 'النظام القديم بيضل هو اللي بيقرّر ويجاوب كل شي، والعدّادات بتتكتب بجنبه عشان نقارن. بيتسجّل المخزن على بنود الطلب، وأي فرق بيتسجّل بسجل التدقيق. ما بيتغيّر شي بالطلبات، وكل عملية بتاخد وقت زيادة صغير. شغّل الربط أول.' },
  { mode: 'ON', label: 'شغّال', what: 'العدّاد هو اللي بيقرّر المخزون. مقفول لحد ما يخلص الجرد الافتتاحي للبلد.' },
];

const MONEY_MODES: { mode: Mode; label: string; what: string }[] = [
  { mode: 'OFF', label: 'مطفي', what: 'المصاريف بتمشي بالمحافظ القديمة متل ما هي، وما بنبعت شي للإدارة العامة.' },
  { mode: 'SHADOW', label: 'مراقبة', what: 'المصروف بيتسجّل بالمحفظة القديمة متل ما هو، وبنفس اللحظة بينكتب خبره للإدارة العامة عشان نقارن. فورم المصروف بيطلب كمان نوع المصروف من الإدارة العامة ومحفظتها. وصرف العمولة والراتب بيمشي نفس الشي: بيصرف بالمحفظة القديمة وبيطلع طلب صرف للإدارة العامة (بالدور مش بالاسم). شغّل الربط أول.' },
  { mode: 'ON', label: 'شغّال', what: 'محفظة الإدارة العامة هي الوحيدة: المصروف بيتحفظ وبينكتب خبره للإدارة العامة بنفس اللحظة، وما بينسحب شي من المحافظ القديمة. وصرف العمولة والراتب بيصير طلب صرف للإدارة العامة بس (بالدور مش بالاسم)، وبطاقة الشركاء بتنتقل للإدارة العامة وبتبقى هون للقراءة. مقفول لحد ما يشتغل الربط.' },
];

const LINK_WHAT = {
  on: 'النظام بيكتب أخبار المنتجات والمتاجر وشركات الشحن وحركة المخزون للبلدان اللي بوضع «مراقبة»، وتطبيق «الإدارة العامة» بيقراها. ما بيكتب أحداث الطلبات، وما بيغيّر أي طلب ولا مخزون ولا مبلغ عندك.',
  off: 'النظام بيوقف الكتابة للإدارة العامة. اللي انكتب قبل بيضل محفوظ، بس اللي بيصير وهو مطفي ما بينعاد لاحقاً.',
};

export function ErpLinkCard() {
  const [view, setView] = useState<View | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/settings/erp-link');
      const json = res.ok ? ((await res.json().catch(() => null)) as Partial<View> | null) : null;
      // anything that is not the door's own answer (an older server, a stand-in that answers `{}`) draws nothing
      setView(json && typeof json.link === 'boolean' && Array.isArray(json.countries) ? (json as View) : null);
    } catch {
      setView(null);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // the question opens right under the control that was pressed: bring it into view and onto the keyboard
  useEffect(() => {
    if (pending && panelRef.current) {
      panelRef.current.focus?.();
      panelRef.current.scrollIntoView?.({ block: 'nearest' });
    }
  }, [pending]);

  if (!view) return null;

  async function confirm() {
    if (!pending) return;
    setBusy(true);
    setMsg(null);
    try {
      const body = pending.kind === 'link' ? { kind: 'link', on: pending.on } : { kind: pending.kind, countryId: pending.country.id, mode: pending.mode };
      const res = await apiFetch('/api/settings/erp-link', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذّر تغيير الوضع');
      setView(json as View);
      setPending(null);
      setMsg({ ok: true, text: 'انحفظ التغيير.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر تغيير الوضع' });
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(false);
    }
  }

  const modeLabel = (m: Mode) => MODES.find((x) => x.mode === m)?.label;
  const pendingText = pending
    ? pending.kind === 'link'
      ? (pending.on ? LINK_WHAT.on : LINK_WHAT.off)
      : (pending.kind === 'money' ? MONEY_MODES : MODES).find((m) => m.mode === pending.mode)?.what
    : null;
  const pendingWarn = !pending
    ? null
    : pending.kind === 'link'
      ? (!pending.on && view.countries.some((c) => c.mode !== 'OFF' || (c.moneyMode ?? 'OFF') !== 'OFF') ? 'تنبيه: في بلد مو مطفي. إذا أطفيت الربط والعدّاد أو الفلوس بيضلوا يكتبوا، بس الإدارة العامة ما رح تعرف عنه.' : null)
      : (pending.mode === 'SHADOW' && !view.link ? 'تنبيه: الربط مطفي هسا. شغّله أول عشان الإدارة العامة تشوف اللي بينكتب.' : null);
  const pendingTitle = pending
    ? pending.kind === 'link'
      ? (pending.on ? 'تشغيل الربط مع الإدارة العامة؟' : 'إطفاء الربط مع الإدارة العامة؟')
      : `${pending.kind === 'money' ? 'وضع الفلوس' : 'وضع المخزون'} لـ«${pending.country.name}»: ${modeLabel(pending.mode)}؟`
    : '';

  const panel = (
    <div ref={panelRef} tabIndex={-1} role="alertdialog" aria-label={pendingTitle} className="mt-3">
      <Card plain padding="md">
      <p className="mb-1 text-sm font-bold text-[var(--sys-heading)]">{pendingTitle}</p>
      <p className="mb-2 text-note leading-relaxed text-[var(--sys-foreground)]">{pendingText}</p>
      {pendingWarn && <p className="mb-3 text-note font-medium leading-relaxed text-[var(--sys-warning)]">{pendingWarn}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={() => confirm()} loading={busy}>أكّد التغيير</Button>
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setPending(null)}>تراجع</Button>
      </div>
      </Card>
    </div>
  );

  return (
    <Card padding="md">
      <div dir="rtl" className="space-y-5">
        <section aria-label="الربط مع الإدارة العامة">
          <div className="mb-1 flex items-center gap-2">
            <RiPlugLine className="h-4 w-4 text-[var(--sys-primary)]" />
            <h2 className="text-sm font-bold text-[var(--sys-heading)]">الربط مع الإدارة العامة</h2>
          </div>
          <p className="mb-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]">{view.link ? LINK_WHAT.on : LINK_WHAT.off}</p>
          <div className="flex items-center gap-2">
            <span className={`text-note font-semibold ${view.link ? 'text-[var(--sys-success)]' : 'text-[var(--sys-muted-foreground)]'}`}>{view.link ? 'الربط شغّال' : 'الربط مطفي'}</span>
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { setMsg(null); setPending({ kind: 'link', on: !view.link }); }}>
              {view.link ? 'أطفئ الربط' : 'شغّل الربط'}
            </Button>
          </div>
          {pending?.kind === 'link' && panel}
        </section>

        <section aria-label="وضع المخزون لكل بلد">
          <div className="mb-1 flex items-center gap-2">
            <RiStockLine className="h-4 w-4 text-[var(--sys-primary)]" />
            <h2 className="text-sm font-bold text-[var(--sys-heading)]">وضع المخزون لكل بلد</h2>
          </div>
          <p className="mb-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]">البلد بيتحوّل كله مرة وحدة، لأن العدّاد مشترك بين كل المتاجر اللي بتسحب من مخازنه. التغيير بينطبق من الطلب الجاي، وممكن ياخد لحد 5 ثواني عشان يوصل لكل أجزاء النظام.</p>
          {view.countries.length === 0 && <p className="text-note text-[var(--sys-muted-foreground)]">ما في بلدان بعد.</p>}
          <ul className="space-y-3">
            {view.countries.map((c) => (
              <li key={c.id} className="rounded-lg bg-[var(--sys-surface)] p-3">
                <p className="mb-2 text-note font-semibold text-[var(--sys-foreground)]">{c.name}</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label={`وضع المخزون لـ${c.name}`}>
                  {MODES.map((m) => {
                    const isNow = c.mode === m.mode;
                    const shut = m.mode === 'ON' && !c.onAllowed;
                    return (
                      <Button key={m.mode} type="button" size="sm" variant="secondary" aria-pressed={isNow} disabled={busy || isNow || shut}
                        className={isNow ? 'ring-2 ring-[var(--sys-primary)]' : undefined}
                        onClick={() => { setMsg(null); setPending({ kind: 'country', country: c, mode: m.mode }); }}>
                        {m.label}
                      </Button>
                    );
                  })}
                </div>
                <p className="mt-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]">{MODES.find((m) => m.mode === c.mode)?.what}</p>
                {c.mode !== 'ON' && !c.onAllowed && <p className="mt-1 text-note leading-relaxed text-[var(--sys-warning)]">«شغّال» {c.onReason}</p>}
                {pending?.kind === 'country' && pending.country.id === c.id && panel}
              </li>
            ))}
          </ul>
        </section>

        {view.countries.some((c) => c.moneyMode !== undefined) && (
          <section aria-label="وضع الفلوس لكل بلد">
            <div className="mb-1 flex items-center gap-2">
              <RiMoneyDollarCircleLine className="h-4 w-4 text-[var(--sys-primary)]" />
              <h2 className="text-sm font-bold text-[var(--sys-heading)]">وضع الفلوس لكل بلد</h2>
            </div>
            <p className="mb-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]">بيحدّد وين بيروح مصروف المتجر: المحافظ القديمة، ولا محفظة الإدارة العامة. البلد بيتحوّل كله مرة وحدة، والتغيير بينطبق من المصروف الجاي. كل البلدان مطفية لحد ما تغيّرها.</p>
            <ul className="space-y-3">
              {view.countries.map((c) => {
                const now = c.moneyMode ?? 'OFF';
                return (
                  <li key={c.id} className="rounded-lg bg-[var(--sys-surface)] p-3">
                    <p className="mb-2 text-note font-semibold text-[var(--sys-foreground)]">{c.name}</p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={`وضع الفلوس لـ${c.name}`}>
                      {MONEY_MODES.map((m) => {
                        const isNow = now === m.mode;
                        const shut = m.mode === 'ON' && c.moneyOnAllowed === false;
                        return (
                          <Button key={m.mode} type="button" size="sm" variant="secondary" aria-pressed={isNow} disabled={busy || isNow || shut}
                            className={isNow ? 'ring-2 ring-[var(--sys-primary)]' : undefined}
                            onClick={() => { setMsg(null); setPending({ kind: 'money', country: c, mode: m.mode }); }}>
                            {m.label}
                          </Button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]">{MONEY_MODES.find((m) => m.mode === now)?.what}</p>
                    {now !== 'ON' && c.moneyOnAllowed === false && <p className="mt-1 text-note leading-relaxed text-[var(--sys-warning)]">«شغّال» {c.moneyOnReason}</p>}
                    {pending?.kind === 'money' && pending.country.id === c.id && panel}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {msg && <p className={`text-note font-medium leading-relaxed ${msg.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg.text}</p>}
      </div>
    </Card>
  );
}
