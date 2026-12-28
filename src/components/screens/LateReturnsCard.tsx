'use client';

import React, { useCallback, useState } from 'react';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { OrderRef } from '@/components/orders/OrderRef';
import { useConfirm } from '@/components/ui/Confirm';
import { useToast } from '@/components/ui/Toast';
import { apiFetch, apiJson } from '@/lib/api-client';
import { arDate } from '@/lib/format';

/**
 * «المتأخر عند الشركات» — THE RETURNS SCREEN'S CARD (board task 2, `lib/late-returns/view.ts`). One block per courier of this store
 * whose setting is not «مطفي»: how many parcels the sheet holds, the three lists that stay inside (the warehouse checks, a person
 * decides, a review), what the courier did not answer about, the old ones with no barcode, and the last send — when, to whom, and
 * whether WhatsApp says it arrived. «نزّل الكشف», «افحص هلق», and «ابعت هلق» after a confirm (that one needs `whatsapp.send`
 * too, and the server asks it again). Nothing at all is drawn while every courier is «مطفي».
 */
type List = { count: number; orders: { id: string; number: string }[] };
interface Block {
  providerId: string;
  name: string;
  mode: 'OFF' | 'TRIAL' | 'ON';
  acting: 'OFF' | 'TRIAL' | 'ON';
  days: number;
  alertAfter: number;
  sheetCount: number;
  lists: { WAREHOUSE_CHECK: List; NEEDS_PERSON: List; REVIEW: List };
  noAnswer: number;
  noBarcode: number;
  scan: { day: string; startedAt: string; doneAt: string | null; manual: boolean; outage: string | null } | null;
  scanRequested: boolean;
  lastSend: { day: string; at: string; count: number; byMe: boolean; recipients: { name: string; status: string; kind: string | null; delivery: string | null }[] } | null;
  repeated: number;
}

const LISTS: { key: keyof Block['lists']; title: string; red?: boolean }[] = [
  { key: 'WAREHOUSE_CHECK', title: 'الشركة بتقول سلّمتنا ياهم — المخزن يتأكد' },
  { key: 'NEEDS_PERSON', title: 'الشركة بتقول تسلّموا للزبون — بدّهم شخص', red: true },
  { key: 'REVIEW', title: 'ملغي أو ما طلع أو كلمة مش واضحة — بدّهم مراجعة' },
];

const MODE_AR = { OFF: 'مطفي', TRIAL: 'تجربة', ON: 'شغّال' } as const;

/** What reached the person, in one word: WhatsApp's own mark when there is one. */
function reached(r: { status: string; delivery: string | null }): string {
  if (r.status === 'PENDING') return 'عم ينبعت أو ما انعرف';
  if (r.status === 'FAILED') return 'ما انبعت';
  if (r.delivery === 'READ') return 'انقرأ';
  if (r.delivery === 'DELIVERED') return 'وصل';
  if (r.delivery === 'FAILED') return 'ما وصل';
  return 'انبعت';
}

export function LateReturnsCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<{ couriers: Block[]; maySend: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ couriers?: unknown; maySend?: unknown }>('/api/ops/returns/late');
      // An answer of another shape (an older server) is «nothing to show», never a broken returns screen.
      setData(Array.isArray(r?.couriers) ? { couriers: r.couriers as Block[], maySend: r.maySend === true } : null);
    } catch {
      setData(null);
    }
  }, []);

  // Comes back to life when the person returns to the screen: a check finished or a send went meanwhile.
  useLiveRefresh(load);

  if (!data || data.couriers.length === 0) return null;

  const act = async (b: Block, action: 'scan' | 'send') => {
    if (action === 'send') {
      const ok = await confirm({
        title: `تبعت كشف المتأخر لـ${b.name} هلق؟`,
        body: `حسب آخر فحص فيه ${b.sheetCount} طرد (اللي استلمناه من وقتها بيطلع منه). بينبعت لكل مستلم ما انبعتله اليوم، من رقم واتساب الشركة.`,
      });
      if (!ok) return;
    }
    setBusy(`${b.providerId}:${action}`);
    try {
      const r = await apiJson<{ outcome?: string; count?: number; sheetWasEmpty?: boolean }>('/api/ops/returns/late', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: b.providerId, action }),
      });
      if (action === 'scan') toast.done('رح يبلّش الفحص خلال كم دقيقة');
      else if (r.sheetWasEmpty) toast.done('ما في ولا طرد بالكشف — ما انبعت شي');
      else if (r.outcome === 'SENT') toast.done('انبعت الكشف');
      else toast.failed('ما انبعت لحدا — شوف آخر إرسال');
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر');
    } finally {
      setBusy(null);
    }
  };

  const download = async (b: Block) => {
    setBusy(`${b.providerId}:sheet`);
    try {
      const res = await apiFetch(`/api/ops/returns/late/sheet?providerId=${encodeURIComponent(b.providerId)}`, { timeoutMs: 60_000 });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'تعذّر تجهيز الكشف');
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `late-returns.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر تجهيز الكشف');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card padding="sm" className="space-y-4">
      <h2 className="text-sm font-semibold text-[var(--sys-heading)]">المتأخر عند الشركات</h2>
      {data.couriers.map((b) => {
        const scanning = b.scanRequested || (b.scan && !b.scan.doneAt);
        return (
          <section key={b.providerId} className="space-y-2 border-t border-[var(--sys-border)] pt-3 first-of-type:border-t-0 first-of-type:pt-0" aria-label={b.name}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{b.name}</span>
              <span className="text-note text-[var(--sys-muted-foreground)]">{MODE_AR[b.mode]}</span>
              {b.acting === 'OFF' && b.mode === 'ON' && <span className="text-note text-[var(--sys-destructive)]">الإعداد ناقص — واقف</span>}
            </div>
            <p className="text-sm">
              بالكشف: <span className="tabular-nums font-medium">{b.sheetCount}</span> طرد لسا عند الشركة، مرّ عليهم {b.days} يوم أو أكثر
            </p>
            {scanning && <p className="text-note text-[var(--sys-muted)]">الفحص شغّال — عم نسأل الشركة عن الطرود…</p>}
            {b.scan?.outage && <p className="text-note text-[var(--sys-destructive)]">الشركة ما ردّت: {b.scan.outage} — رح نعيد المحاولة.</p>}
            {b.scan?.doneAt && <p className="text-note text-[var(--sys-muted)]">آخر فحص خلص {arDate(b.scan.doneAt)}</p>}

            {LISTS.map((l) => {
              const list = b.lists[l.key];
              if (list.count === 0) return null;
              return (
                <div key={l.key} className="space-y-1">
                  <p className={`text-note ${l.red ? 'text-[var(--sys-destructive)] font-medium' : 'text-[var(--sys-muted-foreground)]'}`}>
                    {l.title} ({list.count})
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {list.orders.map((o) => (
                      <OrderRef key={o.id} id={o.id} number={o.number} />
                    ))}
                    {list.count > list.orders.length && <span className="text-note text-[var(--sys-muted)]">و{list.count - list.orders.length} غيرهم</span>}
                  </div>
                </div>
              );
            })}
            {(b.noAnswer > 0 || b.noBarcode > 0) && (
              <p className="text-note text-[var(--sys-muted-foreground)]">
                {b.noAnswer > 0 && `الشركة ما جاوبت عن ${b.noAnswer} طرد (ما دخلوا الكشف). `}
                {b.noBarcode > 0 && `${b.noBarcode} طرد قديم بلا باركود — بينعدّوا وما بينبعتوا.`}
              </p>
            )}
            {b.repeated > 0 && (
              <p className="text-note text-[var(--sys-destructive)]">
                {b.repeated} طرد انبعت {b.alertAfter} مرات أو أكثر وما رجع — طلع فيهم تنبيه بالجرس.
              </p>
            )}

            {b.lastSend && (
              <div className="text-note text-[var(--sys-muted-foreground)]">
                آخر إرسال {arDate(b.lastSend.at)} ({b.lastSend.count} طرد{b.lastSend.byMe ? '، منك' : ''}):{' '}
                {b.lastSend.recipients.map((r) => `${r.name} — ${reached(r)}${r.kind === 'TEMPLATE' ? ' (قالب)' : ''}`).join('، ') || '—'}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={!!busy || !b.scan?.doneAt} onClick={() => void download(b)}>
                نزّل الكشف
              </Button>
              <Button type="button" size="sm" variant="quiet" disabled={!!busy || !!scanning} onClick={() => void act(b, 'scan')}>
                افحص هلق
              </Button>
              {data.maySend && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={!!busy || !b.scan?.doneAt || b.sheetCount === 0}
                  onClick={() => void act(b, 'send')}
                >
                  ابعت هلق
                </Button>
              )}
            </div>
          </section>
        );
      })}
    </Card>
  );
}
