'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { apiJson } from '@/lib/api-client';

/**
 * THE WIN-BACK BUCKET'S OWN SWITCHES, INSIDE THE «الاسترجاع» CARD OF THE RULES PAGE (the owner, 2/12). Both editors draw the card, and both read the same stored
 * values: «الاسترجاع: شغّال / موقّف» is the engine document's `winback.pull` through the engine's one switch door — there is no second pull switch. Beside it, the settings of
 * «the win-back on the same card» (a key of their own on the server): the feature's one switch — off is as before it, with no rollback —
 * and the auto-pause while many truly-new orders wait. Every press is saved at once, judged and audited by the server; `canSwitch` is the server's.
 */
const DOOR = '/api/settings/confirmation-center/rules-engine/switch';
export const WINBACK_SWITCH_NOTE_AR = 'شغّال: طلبات الاسترجاع بتنزل من نفس زر «اسحبي الطلب التالي» حسب ترتيب السحب. موقّف: ما بينزل ولا طلب استرجاع من المخزن.';
export const WINBACK_DESK_NOTE_AR = 'شغّالة (الأصل): قايمتها الخاصة بتنزل من زر السحب، والكرت بيعرض الطلب القديم والعرض، والسعر بينحسب وقت السحب. موقّفة: متل قبل الميزة، بلا رجوع نسخة. وبالحالتين: الاسترجاع ما بينزل كـ«جديد»، وللزبون طلب استرجاع مفتوح واحد. و«لا يرد» والتأجيل عليه متل أي طلب.';
const DESK_UNREADABLE_AR = 'إعدادات «الاسترجاع بنفس الكرت» المحفوظة مش مفهومة لهالنسخة، فالميزة موقّفة وما بنكتب فوقها. راجع المبرمج.';
const NOT_HERS_AR = 'بيغيّرها بس صاحب صلاحية «تبديل وضع التوزيع، وتشغيل أو إطفاء شاشة البنات الجديدة».';
const UNREADABLE_AR = 'إعدادات الاسترجاع المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';

const POOL_NOTE_AR = 'شغّال: الطلبات اللي بتنزل للاسترجاع بتستنى بمخزن مشترك والبنات بتسحبها من زر السحب، بلا قوايم شخصية. بيحتاج قواعد الاسترجاع شغّالة.';
const RULES_NOTE_AR = 'شغّالة: قواعد الاسترجاع المحفوظة لهالمتجر (المهلة والأسباب وأسعار العروض) هي اللي بتحكم. بتنرفض لو ما في قواعد محفوظة أو فيها تعارض — احفظها أول.';
const RELEASE_NOTE_AR = 'شغّال: كل يوم من الساعة المحددة بينزل من الملغى القديم لحد العدد اليومي (دفعات 200 كل ربع ساعة) على السحب التلقائي، واحد لكل زبون، ومن غير ما حدا يكبس «وزّع». بيحتاج قواعد الاسترجاع شغّالة.';
const field = 'h-11 md:h-10 rounded-md border border-[var(--sys-border-strong)] bg-[var(--sys-card)] px-2 text-sm';

interface Release {
  enabled: boolean;
  time: string | null;
  max: number | null;
  order: 'OLDEST' | 'NEWEST';
}

interface Bucket {
  winbackRules?: boolean;
  winbackPool?: boolean;
  winbackRelease?: Release;
  winbackPull: boolean;
  winbackDesk: boolean;
  winbackDeskUnreadable: boolean;
  winbackPause: { enabled: boolean; newWaiting: number | null };
  canSwitch: boolean;
  unreadable: boolean;
}

export function WinbackBucketControls({ onSaved }: { onSaved?: () => void }) {
  const toast = useToast();
  const [state, setState] = useState<Bucket | null>(null);
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [relTime, setRelTime] = useState('');
  const [relMax, setRelMax] = useState('');
  const [relOrder, setRelOrder] = useState<'OLDEST' | 'NEWEST'>('OLDEST');

  const take = useCallback((next: Bucket) => {
    setState(next);
    setLimit(next.winbackPause.newWaiting === null ? '' : String(next.winbackPause.newWaiting));
    if (next.winbackRelease?.time) setRelTime(next.winbackRelease.time);
    if (next.winbackRelease?.max) setRelMax(String(next.winbackRelease.max));
    if (next.winbackRelease) setRelOrder(next.winbackRelease.order);
  }, []);

  useEffect(() => {
    let live = true;
    apiJson<{ rulesEngineSwitch?: Partial<Bucket> }>(DOOR)
      .then((a) => {
        const s = a?.rulesEngineSwitch;
        if (live && s?.winbackPause) take(s as Bucket);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [take]);

  if (!state) return null;
  if (state.unreadable) return <p className="text-note text-[var(--sys-destructive)]">{UNREADABLE_AR}</p>;

  const put = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      take((await apiJson<{ rulesEngineSwitch: Bucket }>(DOOR, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).rulesEngineSwitch);
      toast.done('انحفظ');
      onSaved?.();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  const shut = busy || !state.canSwitch;
  const release = () => ({ enabled: true, time: relTime, max: Number(relMax), order: relOrder });
  const pause = (enabled: boolean) => put({ winbackPause: enabled ? { enabled: true, newWaiting: Number(limit) } : { enabled: false } });
  const pullSwitch = <Checkbox label={`الاسترجاع: ${state.winbackPull ? 'شغّال' : 'موقّف'}`} hint={WINBACK_SWITCH_NOTE_AR} checked={state.winbackPull} disabled={shut} onChange={(winbackPull) => void put({ winbackPull })} />;
  if (state.winbackDeskUnreadable)
    return (
      <div className="space-y-3 border-b border-[var(--sys-border)] pb-3" data-winback-bucket>
        {pullSwitch}
        <p className="text-note text-[var(--sys-destructive)]">{DESK_UNREADABLE_AR}</p>
      </div>
    );

  return (
    <div className="space-y-3 border-b border-[var(--sys-border)] pb-3" data-winback-bucket>
      {pullSwitch}
      <Checkbox label={`ميزة «الاسترجاع بنفس الكرت»: ${state.winbackDesk ? 'شغّالة' : 'موقّفة'}`} hint={WINBACK_DESK_NOTE_AR} checked={state.winbackDesk} disabled={shut} onChange={(winbackDesk) => void put({ winbackDesk })} />

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-[var(--sys-heading)]">الإيقاف التلقائي</legend>
        <Checkbox label="وقّف الاسترجاع لما الجديد المستني فوق العدد" checked={state.winbackPause.enabled} disabled={shut} onChange={(on) => void pause(on)} />
        <div className="flex flex-wrap items-end gap-2">
          <Input label="العدد (1 لـ 500)" type="number" inputMode="numeric" min={1} max={500} value={limit} disabled={shut} onChange={(e) => setLimit(e.target.value)} />
          {state.winbackPause.enabled && (
            <Button type="button" variant="secondary" disabled={shut || !limit || Number(limit) === state.winbackPause.newWaiting} onClick={() => void pause(true)}>
              احفظ العدد
            </Button>
          )}
        </div>
        <p className="text-note text-[var(--sys-muted-foreground)]">وهو شغّال: ما بينزل استرجاع طالما الجديد المستني أكتر من العدد، وبيرجع لحاله لما ينزل.</p>
      </fieldset>

      <fieldset className="space-y-2" data-winback-continuous>
        <legend className="text-sm font-semibold text-[var(--sys-heading)]">الاسترجاع التلقائي المستمر</legend>
        <Checkbox label={`قواعد الاسترجاع الجديدة: ${state.winbackRules ? 'شغّالة' : 'موقّفة'}`} hint={RULES_NOTE_AR} checked={state.winbackRules === true} disabled={shut} onChange={(winbackRules) => void put({ winbackRules })} />
        <Checkbox label={`المخزن المشترك (بلا قوايم شخصية): ${state.winbackPool ? 'شغّال' : 'موقّف'}`} hint={POOL_NOTE_AR} checked={state.winbackPool === true} disabled={shut} onChange={(winbackPool) => void put({ winbackPool })} />
        <Checkbox label={`نزول المتراكم تلقائياً: ${state.winbackRelease?.enabled ? 'شغّال' : 'موقّف'}`} hint={RELEASE_NOTE_AR} checked={state.winbackRelease?.enabled === true} disabled={shut} onChange={(on) => void put({ winbackRelease: on ? release() : { enabled: false } })} />
        <div className="flex flex-wrap items-end gap-2">
          <Input label="ساعة النزول" type="time" value={relTime} disabled={shut} onChange={(e) => setRelTime(e.target.value)} />
          <Input label="العدد اليومي (1 لـ 500)" type="number" inputMode="numeric" min={1} max={500} value={relMax} disabled={shut} onChange={(e) => setRelMax(e.target.value)} />
          <label className="flex flex-col gap-1 text-sm">
            ترتيب النزول
            <select aria-label="ترتيب النزول" className={field} disabled={shut} value={relOrder} onChange={(e) => setRelOrder(e.target.value === 'NEWEST' ? 'NEWEST' : 'OLDEST')}>
              <option value="OLDEST">الأقدم أول</option>
              <option value="NEWEST">الأحدث أول</option>
            </select>
          </label>
          <Button type="button" variant="secondary" disabled={shut || !relTime || !relMax} onClick={() => void put({ winbackRelease: release() })}>
            احفظ النزول
          </Button>
        </div>
      </fieldset>

      {!state.canSwitch && <p className="text-note text-[var(--sys-muted)]">{NOT_HERS_AR}</p>}
    </div>
  );
}
