'use client';

import { movementTypeLabel } from '@/lib/erp/movement-type';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { PageShell } from '@/components/ui/PageShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { Rows } from '@/components/ui/Rows';
import { EmptyState } from '@/components/ui/EmptyState';
import { Money } from '@/components/ui/Money';
import { routeLabel } from '@/lib/route-registry';
import { arDate, arDateTime } from '@/lib/format';
import { SkeletonRows } from '@/components/ui/Skeleton';

/**
 * «حركات المتجر» — what moved on THIS store's wallets in the ERP, instead of the wallets list, for a country whose money mode is ON (S29).
 *
 * The movements come from the ERP through `GET /api/finance/store-movements` (read key from «الربط», store of the session): number, day, kind, direction, amount, wallet. A filter by wallet
 * (only the wallets linked to the store). NO balance of a whole wallet is drawn here, for anybody: the ERP's door has none and this screen adds none — a store sees its own lines, not what
 * the wallet holds. When the ERP does not answer the page last seen is shown, marked «آخر تحديث …», with the reason in plain words.
 */

interface Item { number: string; wallet_id: string; direction: 'IN' | 'OUT'; amount: string; currency: string; type: string; occurred_on: string }
interface Answer {
  items: Item[];
  nextCursor: string | null;
  stale: boolean;
  asOf: string | null;
  reason: 'NOT_CONFIGURED' | 'DENIED' | 'UNREACHABLE' | 'BAD_ANSWER' | null;
  currency: string;
  /** The ERP's own address (origin only) when the link is set up — the screen only shows; the money is recorded there. */
  erpUrl?: string | null;
  wallets: { id: string; name: string; currency: string }[];
}

const REASON_AR: Record<NonNullable<Answer['reason']>, string> = {
  NOT_CONFIGURED: 'الربط مع الإدارة العامة مو مكتمل (العنوان أو المفتاح ناقص بإعدادات الربط).',
  DENIED: 'الإدارة العامة رفضت المفتاح — اطلب من المالك يعيد إدخاله.',
  UNREACHABLE: 'الإدارة العامة ما ردّت هسا.',
  BAD_ANSWER: 'جواب الإدارة العامة مو بالشكل المتفق عليه.',
};

export function StoreMovementsScreen() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [rows, setRows] = useState<Item[]>([]);
  const [wallet, setWallet] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  // a newer request supersedes an older one: an answer that is no longer the latest is dropped (a wallet changed, or «حركات أقدم» pressed, while it was on its way)
  const latest = useRef(0);

  const load = useCallback(async (walletId: string, cursor: string | null) => {
    const mine = ++latest.current;
    setBusy(true);
    setFailed(null);
    try {
      const q = new URLSearchParams();
      if (walletId) q.set('wallet', walletId);
      if (cursor) q.set('cursor', cursor);
      const qs = q.toString();
      const a = await apiJson<Answer>(`/api/finance/store-movements${qs ? `?${qs}` : ''}`);
      if (mine !== latest.current) return;
      setAnswer(a);
      setRows((old) => (cursor ? [...old, ...a.items] : a.items));
    } catch (e) {
      if (mine === latest.current) setFailed(e instanceof Error ? e.message : 'تعذّر تحميل الحركات');
    } finally {
      if (mine === latest.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load(wallet, null);
  }, [load, wallet]);

  const nameOf = (id: string) => answer?.wallets.find((w) => w.id === id)?.name ?? '—';

  return (
    <PageShell title={routeLabel('/finance/wallets')} width="wide">
      <Card plain padding="md">
        <h2 className="mb-1 text-sm font-bold text-[var(--sys-heading)]">حركات المتجر</h2>
        <p className="mb-3 text-note leading-relaxed text-[var(--sys-muted-foreground)]">
          اللي تحرّك على محافظ هالمتجر بالإدارة العامة. ما بنعرض رصيد المحفظة كله — بس حركات المتجر نفسه.
        </p>
        {answer?.erpUrl && (
          <p className="mb-3 text-note">
            <a href={answer.erpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-[var(--sys-primary)] hover:underline md:min-h-0">
              افتح الإدارة العامة
            </a>
            <span className="text-[var(--sys-muted-foreground)]"> — هناك بتسجّل كيف انستلمت الفلوس.</span>
          </p>
        )}
        {answer && answer.wallets.length > 0 && (
          <div className="max-w-xs">
            <Select label="المحفظة" value={wallet} onChange={(e) => setWallet(e.target.value)} disabled={busy}>
              <option value="">كل محافظ المتجر</option>
              {answer.wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </div>
        )}
      </Card>

      {answer?.stale && (
        <p role="status" className="rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning-soft)]/40 p-3 text-note leading-relaxed text-[var(--sys-foreground)]">
          آخر تحديث {arDateTime(answer.asOf)} — هاي آخر صفحة شفناها. {answer.reason ? REASON_AR[answer.reason] : ''}
        </p>
      )}
      {answer && !answer.stale && answer.reason && (
        <p role="alert" className="rounded-lg border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] p-3 text-note leading-relaxed text-[var(--sys-destructive)]">
          {REASON_AR[answer.reason]}
        </p>
      )}
      {failed && (
        <p role="alert" className="rounded-lg border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] p-3 text-note text-[var(--sys-destructive)]">{failed}</p>
      )}

      <Card plain className="overflow-hidden">
        {!answer && !failed ? (
          <SkeletonRows rows={5} />
        ) : rows.length === 0 ? (
          answer && !answer.reason ? <EmptyState title="ما في حركات بعد" why="لما تتحرّك محفظة من محافظ المتجر بتظهر حركتها هون." /> : null
        ) : (
          <Rows
            rows={rows}
            keyOf={(m) => `${m.number}:${m.wallet_id}`}
            columns={[
              { key: 'day', label: 'التاريخ', primary: true, render: (m) => arDate(m.occurred_on) },
              { key: 'type', label: 'النوع', primary: true, render: (m) => movementTypeLabel(m.type) },
              { key: 'number', label: 'الرقم', hideOnPhone: true, render: (m) => <span dir="ltr">{m.number}</span> },
              { key: 'wallet', label: 'المحفظة', render: (m) => nameOf(m.wallet_id) },
              { key: 'in', label: 'داخل', align: 'end', render: (m) => (m.direction === 'IN' ? <Money value={m.amount} currency={m.currency} tone="collected" /> : '—') },
              { key: 'out', label: 'خارج', align: 'end', render: (m) => (m.direction === 'OUT' ? <Money value={m.amount} currency={m.currency} tone="lost" /> : '—') },
            ]}
          />
        )}
        {answer?.nextCursor && (
          <div className="border-t border-[var(--sys-border)] p-3 text-center">
            <Button type="button" variant="secondary" size="sm" loading={busy} onClick={() => { void load(wallet, answer.nextCursor); }}>
              حركات أقدم
            </Button>
          </div>
        )}
      </Card>
    </PageShell>
  );
}
