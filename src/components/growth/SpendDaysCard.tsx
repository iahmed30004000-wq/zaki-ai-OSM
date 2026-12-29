'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';

/**
 * «الأيام المسحوبة» — WHAT THE SPEND OF EVERY PERIOD IS BUILT FROM (26/12).
 *
 * Every period but «كل الوقت» adds up the per-day rows of the ad account, and an account that only holds the last week gives the same
 * figure for «٧ أيام» and «٣٠ يوم». This card says, per ad account, how many days it holds and from which day to which — and warns when it
 * holds fewer days than the number she typed — and pulls more by hand: «اسحب آخر N يوم» (N is hers: 7–90). It reads the server's
 * answer and writes nothing itself; the pull is the schedule's own (`POST …/spend-days`).
 */

interface Held {
  limits: { min: number; max: number; default: number };
  accounts: { id: string; name: string; platform: string; days: number; firstDay: string | null; lastDay: string | null; spanDays: number; pulledAt: string | null }[];
}

export function SpendDaysCard({ mayManage, onPulled }: { mayManage: boolean; onPulled: () => void }) {
  const toast = useToast();
  const [held, setHeld] = useState<Held | null>(null);
  const [n, setN] = useState('31');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const read = useCallback(async () => {
    try {
      const d = await apiJson<Held>('/api/growth/campaigns/spend-days');
      // An answer of another shape is no answer: the card is drawn only from what it understands.
      if (!d || !Array.isArray(d.accounts) || !d.limits || typeof d.limits.default !== 'number') {
        setHeld(null);
        return;
      }
      setHeld(d);
      setN((cur) => (cur === '31' ? String(d.limits.default) : cur));
    } catch {
      setHeld(null); // the card is a help: no answer, no card
    }
  }, []);
  useEffect(() => { void read(); }, [read]);

  async function pull() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiJson<{ days: number; rows: number; errors: string[]; truncated?: string[] }>('/api/growth/campaigns/spend-days', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: Number(n) }),
      });
      setMsg(
        [
          `سُحب آخر ${r.days} يوم — ${r.rows} سطر.`,
          ...(r.truncated?.length ? [`ميتا قطعت الجواب لـ${r.truncated.join('، ')} (كتير إعلانات) — الأيام الناقصة انضافت بس ولا شي انمسح، وجرّب مدة أقصر.`] : []),
          ...r.errors.map((e) => `الإنفاق اليومي — ${e}`),
        ].join(' · ')
      );
      await read();
      onPulled();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر السحب');
    } finally {
      setBusy(false);
    }
  }

  if (!held || held.accounts.length === 0) return null;
  const wanted = Number(n);
  return (
    <section aria-label="الأيام المسحوبة" className="space-y-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-3">
      <h3 className="text-sm font-semibold text-[var(--sys-heading)]">الأيام المسحوبة من الحسابات الإعلانية</h3>
      <ul className="space-y-1 text-xs">
        {held.accounts.map((a) => {
          // The oldest day it holds must reach back as far as her number says; a day with no spend has no row, so the COUNT of days is never the test.
          const reach = Number.isFinite(wanted) && wanted > 0 ? new Date(Date.now() - (wanted - 1) * 86_400_000).toISOString().slice(0, 10) : null;
          const short = reach !== null && (a.firstDay === null || a.firstDay > reach);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-2">
              <span className="font-semibold text-[var(--sys-heading)]">{a.name}</span>
              <span className="tabular-nums text-[var(--sys-muted-foreground)]" dir="ltr">
                {a.days === 0 ? 'ولا يوم' : `${a.days} يوم · ${a.firstDay} → ${a.lastDay}`}
              </span>
              {short && (
                <span className="text-[var(--sys-warning)]">
                  ما بتغطّي {wanted} يوم{a.firstDay ? ` — أقدم يوم مسحوب ${a.firstDay}` : ''} — أي فترة أطول من هيك بتعطي نفس الرقم
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {mayManage && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block text-xs text-[var(--sys-muted-foreground)]">
            عدد الأيام
            <Input
              type="number"
              inputMode="numeric"
              min={held.limits.min}
              max={held.limits.max}
              value={n}
              onChange={(e) => setN(e.target.value)}
              aria-label="عدد الأيام"
              className="mt-1 h-8 w-20 px-2 text-center text-xs tabular-nums"
              dir="ltr"
            />
          </label>
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void pull()}>
            اسحب آخر {Number.isFinite(wanted) && wanted > 0 ? wanted : held.limits.default} يوم
          </Button>
          <span className="text-xs text-[var(--sys-muted)]">من {held.limits.min} لـ{held.limits.max} يوم. بتبدّل أيام الفترة المسحوبة بآخر جواب من ميتا.</span>
        </div>
      )}
      {msg && <p className="text-xs text-[var(--sys-foreground)]">{msg}</p>}
    </section>
  );
}
