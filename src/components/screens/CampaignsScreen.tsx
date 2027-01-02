'use client';

import { plainNumber } from '@/lib/format';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { Card } from '@/components/ui/Card';
import { StatTile } from '@/components/ui/StatTile';
import { apiJson } from '@/lib/api-client';
import { useConfirm } from '@/components/ui/Confirm';
import { CAMPAIGN_PLATFORMS, CAMPAIGN_STATUSES } from '@/lib/campaigns';
import { RiAddCircleLine, RiArrowDownCircleLine, RiArrowUpCircleLine, RiCheckLine, RiDeleteBinLine, RiDownloadLine, RiLinksLine, RiLoader4Line, RiMegaphoneLine, RiPencilLine, RiPlugLine, RiRefreshLine } from '@remixicon/react';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';
import { AdvancedGroup } from '@/components/ui/AdvancedGroup';
import { useToast } from '@/components/ui/Toast';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useCreateIntent } from '@/hooks/useCreateIntent';
import { isManualAccount } from '@/lib/ads/manual';
import { DateRange, type Range } from '@/components/ui/DateRange';
import { readReportRange, searchWithRange, writeReportRange } from '@/lib/report-range';
import { CampaignsBoard, type BoardInsights } from '@/components/growth/CampaignsBoard';
import { SpendDaysCard } from '@/components/growth/SpendDaysCard';
import { useApp } from '@/context/AppContext';
import { userCan } from '@/lib/can';
import { useStoreDayZone } from '@/context/StoreDay';
import { todayKey } from '@/lib/store-day';

/**
 * WHAT EACH AD COST, AND WHAT IT BROUGHT BACK.
 *
 * The spend is the one number the seller types. Everything beside it —
 * orders, confirmations, deliveries, money collected — is measured from
 * this system's own records, through the same engine the moderator and
 * channel reports use. So "revenue" means the same thing here as on the
 * profit screen, which is the only way two screens can be trusted about
 * one week.
 *
 * The column that decides things is ROAS, and it is coloured rather than
 * merely printed: a seller scanning nine campaigns at midnight should see
 * which one to switch off without reading a single number.
 *
 * `net` is revenue minus ad spend and nothing else — not profit. The goods
 * cost money too, and that sum belongs on the profit screen where the cost
 * of delivery and commission are also known. Printing it as profit here
 * would have somebody reading a figure too high by everything they sold.
 */

/** `spend` and `net` are null when the spend of the days being read is not known (F-34 · A-110): drawn «—», never 0. */
interface Money {
  spend: number | null; revenue: number; net: number | null;
  roas: number | null; costPerDelivered: number | null; costPerOrder: number | null;
}
/** Why «أُنفق» is «—», and «منذ …» when the pulled days begin inside the window (`campaign-period-spend.ts`). */
interface SpendNote {
  since: string | null; until?: string | null; pulledTo?: string | null;
  unknown: 'TYPED' | 'NOT_PULLED' | 'MIXED_CURRENCY' | null; currency: string | null;
}
interface Funnel {
  brought: number; confirmed: number; rejected: number; delivered: number; returned: number;
  confirmationRate: number | null; deliveryRate: number | null;
}
interface AdAccount { id: string; platform: string; accountId: string; accountName: string | null; status: string }
interface Campaign {
  id: string; name: string; platform: string; code: string; status: string;
  spendSource: 'MANUAL' | 'SYNCED';
  adAccount: { id: string; accountName: string | null; accountId: string; status: string } | null;
  externalId: string | null;
  lastSyncAt: string | null;
  startDate: string; endDate: string | null; notes: string | null;
  landingPage: { id?: string; name?: string; slug?: string } | null;
  /**
   * THE ANSWER, worked out by the server.
   *
   * `product` is what this campaign ADVERTISES — the linked page's product
   * when there is a page, the row's own otherwise. `productId` is what the
   * ROW stores, which the form needs in order to offer it back. They differ
   * exactly when a page is linked, and that difference is the whole shape
   * of the rule: see `campaignProductId`.
   *
   * The browser is handed the answer rather than the two sources, because a
   * second copy of the precedence here is a screen that prints a different
   * product from the export beside it.
   */
  product: { id: string; name: string } | null;
  productId: string | null;
  link: string; ranInWindow: boolean; funnel: Funnel; money: Money;
  spendNote?: SpendNote;
  /** The figure stored on the campaign (its whole life) — what the edit form offers back, whatever period is on screen. */
  storedSpend?: number;
  /** Where the seller dragged it; and, for a hand-typed campaign, the platform twin it duplicates. */
  sortOrder?: number;
  duplicateOf?: string | null;
}
interface Payload {
  campaigns: Campaign[];
  totals: Money & {
    brought: number; delivered: number;
    /** Campaigns whose spend for these days is not known: left out of «أُنفق», so «الفرق» is «—». */
    spendMissing?: number; since?: string | null; until?: string | null; currencies?: string[] | null;
  };
  currency: string;
  adAccounts: AdAccount[];
  definitions: Record<string, string>;
  /** ABSENT without `insights.view` (the cards are a verdict, PR-10). */
  insights?: BoardInsights;
  /** How many hand-typed campaigns have a platform twin — sent to everybody, it is what «احذف المكرر» works on. */
  duplicatesCount?: number;
}

/**
 * The server's own period keys (`campaign-window.ts`). The old ones — `this_month`, `last_30` — were unknown to it
 * and both silently became the last 90 days; «كل الوقت» was capped at 90 days too.
 */
const PERIODS = [
  { key: 'today', label: 'اليوم' },
  { key: 'yesterday', label: 'أمس' },
  { key: '7d', label: '7 أيام' },
  { key: '30d', label: '30 يوماً' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'last_month', label: 'الشهر الماضي' },
  { key: 'all', label: 'كل الوقت' },
] as const;

const platformLabel = (k: string) => CAMPAIGN_PLATFORMS.find((p) => p.key === k)?.label ?? k;
const statusLabel = (k: string) => CAMPAIGN_STATUSES.find((s) => s.key === k)?.label ?? k;
const fmt = (n: number | null) =>
  n === null ? '—' : plainNumber(n, 2);

/** «—» stands alone: no currency beside a figure that is not there. */
const withUnit = (n: number | null, unit: string) => (n === null ? '—' : `${fmt(n)} ${unit}`);

/** A green or red figure only when there is one. */
const signTone = (n: number | null): 'good' | 'bad' | undefined => (n === null ? undefined : n >= 0 ? 'good' : 'bad');

/** The line under «أُنفق» saying what the figure is NOT (F-34): unknown for these days, or read only from a later day. */
function spendNoteText(note: SpendNote | undefined, storeCurrency: string): string | null {
  if (!note) return null;
  if (note.unknown === 'TYPED') return 'إنفاق مكتوب باليد: مجموعه تحت «كل الوقت»';
  if (note.unknown === 'MIXED_CURRENCY') {
    return note.currency && note.currency !== storeCurrency ? `بعملة ${note.currency}: لا فرق ولا عائد مقابل ${storeCurrency}` : 'أيامها بأكثر من عملة';
  }
  if (note.unknown === 'NOT_PULLED') return note.pulledTo ? `لسا ما انسحب بعد يوم ${note.pulledTo}` : 'لم تُسحب أيام هذه المدة';
  const parts = [note.since ? `منذ ${note.since}` : '', note.until ? `حتى ${note.until}` : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** The same for the header: what «أُنفق» leaves out. */
function totalSpendHint(t: { spendMissing?: number; since?: string | null; until?: string | null; currencies?: string[] | null }): string | undefined {
  const parts: string[] = [];
  if (t.currencies && t.currencies.length) {
    parts.push(t.currencies.length > 1 ? `بعملات مختلفة: ${t.currencies.join(' · ')}` : `بعملة ${t.currencies[0]}`);
  }
  if (t.spendMissing) parts.push(`بلا ${t.spendMissing} حملة لا يُعرف إنفاقها بهذه المدة`);
  if (t.since) parts.push(`منذ ${t.since}`);
  if (t.until) parts.push(`حتى ${t.until}`);
  return parts.length ? parts.join(' · ') : undefined;
}

export function CampaignsScreen() {
  const { currentUser } = useApp();
  // The screen opens on «عرض الحملات» (PR-11). Every press below that writes — a new campaign, an edit, a delete, the order,
  // the merge, the two pulls from the platforms — is «إدارة الحملات»; a control is drawn only for the key its door asks, so
  // nobody is offered a press that ends in a refusal.
  const mayManage = userCan(currentUser, 'campaigns.manage');
  // The landing pages a campaign may be filed under are read on `landing_pages.view` — that door's own key (A-131, F-47).
  // Without it nothing is asked, and the picker offers no page instead of firing a read that always answers 403.
  const mayReadPages = userCan(currentUser, 'landing_pages.view');
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  // Opens on TODAY (the owner, 17/11); the strip beside it still has أمس and the month.
  const [period, setPeriod] = useState<string>('today');
  // A picked range wins over the period buttons; a period button clears it.
  const [range, setRange] = useState<Range>({ from: '', to: '' });
  const windowQuery = range.from && range.to ? `startDate=${range.from}&endDate=${range.to}` : `period=${period}`;
  /*
   * THE SHARED RANGE OF THE FOUR REPORT TABS (R14b, 18/11) — read once at mount: the address, then the one stored key.
   * Nothing stored («today») leaves this screen on its own `period=today`, the very query it always sent. Nothing is
   * loaded before this is read, so the screen never asks for today and then for the stored span.
   */
  const [rangeRead, setRangeRead] = useState(false);
  useEffect(() => {
    const { range: shared, source } = readReportRange(window.location.search);
    if (source !== 'today') setRange(shared);
    setRangeRead(true);
  }, []);
  /** Every change of the window is written to the one key; an address that carried a range is kept in step with it. */
  const pickRange = useCallback((next: Range) => {
    setRange(next);
    const kept = next.from && next.to ? next : null;
    writeReportRange(kept);
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.has('from') || q.has('to')) {
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${searchWithRange(window.location.search, kept)}`);
      }
    } catch {
      /* an address that cannot be rewritten still has the stored key */
    }
  }, []);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [creating, setCreating] = useState(false);
  // «+ أنشئ» in Ctrl+K arrives as `?new=campaign` and opens the form «حملة جديدة» opens.
  useCreateIntent({ campaign: () => { if (mayManage) setCreating(true); } });
  const [copied, setCopied] = useState<string | null>(null);
  const [pages, setPages] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [linking, setLinking] = useState<Campaign | null>(null);
  /** Accounts that have a platform behind them, and the ones that are just a name. */
  const connectedAccounts = (data?.adAccounts ?? []).filter((a) => !isManualAccount(a));
  const manualAccounts = (data?.adAccounts ?? []).filter(isManualAccount);
  const confirm = useConfirm();

  /**
   * Pull what was spent, for every campaign linked to an ad account.
   *
   * Only linked ones. A campaign whose spend the seller typed keeps its
   * typed number — a figure a person entered changing overnight, with no
   * explanation, is worse than a figure that was never automatic.
   */
  async function sync() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch('/api/growth/campaigns/sync', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذر السحب');
      await load();
      const failed = (json.accounts || []).filter((a: { error: string | null }) => a.error);
      // The per-day pull beside it (what every period but «كل الوقت» reads): its failures said too.
      const dailyErrors: string[] = json.daily?.errors ?? [];
      setSyncMsg(
        [
          failed.length
            ? failed.map((a: { account: string; error: string }) => `${a.account}: ${a.error}`).join(' · ')
            : json.message || `حُدِّثت ${json.updated} حملة.`,
          ...dailyErrors.map((e) => `الإنفاق اليومي — ${e}`),
        ].join(' · ')
      );
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : 'تعذر السحب');
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setSyncing(false);
    }
  }

  /**
   * PULLING THE CAMPAIGNS THEMSELVES — «يسحب منو الداتا تبع الحملات».
   *
   * Separate from «اسحب الإنفاق» beside it because they do different
   * things: that one updates figures on rows that exist, this one brings
   * rows that do not. One button doing both would mean a seller who wanted
   * today's spend also got nine archived campaigns they had deliberately
   * not typed in.
   *
   * The message names what arrived rather than counting it. «أُضيفت ٣
   * حملات» cannot be checked by anybody; the names can.
   */
  async function importCampaigns() {
    setImporting(true);
    setSyncMsg(null);
    try {
      const json = await apiJson<{
        created: number;
        message?: string;
        accounts: { account: string; created: { name: string }[]; existing: number; skipped: number; error: string | null }[];
      }>('/api/growth/campaigns/import', { method: 'POST' });
      await load();

      const failed = json.accounts.filter((a) => a.error);
      if (failed.length) {
        setSyncMsg(failed.map((a) => `${a.account}: ${a.error}`).join(' · '));
      } else if (json.created === 0) {
        // «Nothing new» is a real and common answer — said out loud, with
        // what was looked at, so it does not read as a failure.
        const seen = json.accounts.reduce((n, a) => n + a.existing, 0);
        const skipped = json.accounts.reduce((n, a) => n + a.skipped, 0);
        setSyncMsg(
          json.message ??
            `لا حملات جديدة — ${seen} موجودة أصلاً${skipped ? ` و${skipped} منتهية أو محذوفة تُرِكت` : ''}.`
        );
      } else {
        const names = json.accounts.flatMap((a) => a.created.map((c) => c.name));
        setSyncMsg(
          `أُضيفت ${json.created}: ${names.slice(0, 4).join(' · ')}${names.length > 4 ? ' …' : ''} — حدِّد منتج كل حملة.`
        );
      }
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : 'تعذر السحب');
    } finally {
      setImporting(false);
    }
  }

  const load = useCallback(async () => {
    if (!rangeRead) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/growth/campaigns?${windowQuery}`);
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [windowQuery, rangeRead]);

  // The key carries the reading too: a caller that reloads on the key alone still asks once, after the range is read.
  useLiveRefresh(load, { key: rangeRead ? windowQuery : null, enabled: rangeRead });
  useEffect(() => {
    if (!mayReadPages) return;
    void fetch('/api/landing-pages')
      .then((r) => r.json())
      .then((j) => setPages((j.pages || j.landingPages || []).map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }))))
      .catch(() => setPages([]));
  }, [mayReadPages]);

  /*
   * THE PRODUCTS A CAMPAIGN MAY NAME — «اقدر احدد كل حملة لاي منتج».
   *
   * Only needed for a campaign with no landing page, which is the one case
   * the product cannot be derived for. Loaded anyway and unconditionally,
   * because a dropdown that populates when you pick «واجهة المتجر» is a
   * dropdown that is empty the first time somebody looks for it.
   */
  useEffect(() => {
    // `apiJson`, not a bare `fetch`: the ratchet in `bare-fetch-ratchet`
    // only lets that debt go DOWN, and the helper is what carries the
    // store context and turns a refusal into an Arabic sentence.
    void apiJson<{ products: { id: string; name: string }[] }>('/api/products?pageSize=200')
      .then((j) => setProducts((j.products ?? []).map((x) => ({ id: x.id, name: x.name }))))
      .catch(() => setProducts([]));
  }, []);

  async function copy(link: string, id: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(id);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      /* a browser that refuses the clipboard still shows the link below */
    }
  }

  async function remove(c: Campaign) {
    const hasOrders = c.funnel.brought > 0;
    const ok = await confirm({
      title: hasOrders ? `إنهاء «${c.name}»؟` : `حذف «${c.name}»؟`,
      body: hasOrders
        ? `جاءت بـ${c.funnel.brought} طلباً. ستُنهى بدل أن تُحذف، حتى تبقى تلك الطلبات تعرف من أين جاءت.`
        : 'لم تأتِ بأي طلب بعد، فلا شيء يفقد ذاكرته بحذفها.',
      confirmLabel: hasOrders ? 'أنهِ الحملة' : 'احذف',
      cancelLabel: 'إلغاء',
      tone: 'danger',
    });
    if (!ok) return;
    await fetch(`/api/growth/campaigns/${c.id}`, { method: 'DELETE' });
    await load();
  }

  /** The order the seller dragged them into — the whole list, saved for everyone who sees this screen. */
  async function reorder(ids: string[]) {
    try {
      await apiJson('/api/growth/campaigns/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر حفظ الترتيب');
      await load();
    }
  }

  /** «حذف الكل» / «احذف المحدد» — by the single delete's rule: a campaign with orders is ended, not deleted. */
  async function bulkDelete(ids: string[]) {
    const chosen = (data?.campaigns ?? []).filter((c) => ids.includes(c.id));
    const withOrders = chosen.filter((c) => c.funnel.brought > 0).length;
    const ok = await confirm({
      title: `حذف ${chosen.length} حملة؟`,
      body: withOrders
        ? `${withOrders} منها جابت طلبات — رح تنتهي بدل ما تنحذف، حتى تضل طلباتها تعرف من وين إجت. الباقي (${chosen.length - withOrders}) بينحذف.`
        : 'ولا وحدة منها جابت طلب، فبتنحذف كلها.',
      confirmLabel: 'احذف',
      cancelLabel: 'إلغاء',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const r = await apiJson<{ deleted: number; ended: number }>('/api/growth/campaigns/bulk', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', ids }),
      });
      setSyncMsg(`انحذفت ${r.deleted} حملة${r.ended ? `، وانتهت ${r.ended} لأنها جابت طلبات` : ''}.`);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر الحذف');
    }
    await load();
  }

  /** «حذف المكرر» — the hand-typed copy's orders move to the platform twin, then the copy is removed. */
  async function merge(ids?: string[]) {
    const count = ids?.length ?? data?.duplicatesCount ?? data?.insights?.duplicates ?? 0;
    const ok = await confirm({
      title: `دمج ${count} حملة مكررة؟`,
      body: 'كل حملة مدخّلة باليد إلها نسخة بنفس الاسم سحبها النظام من المنصة: طلباتها بتنتقل للنسخة اللي فيها الإنفاق، وبعدين النسخة اليدوية بتنحذف. ما في طلب بيضيع.',
      confirmLabel: 'ادمج واحذف المكرر',
      cancelLabel: 'إلغاء',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const r = await apiJson<{ merged: number; ordersMoved: number }>('/api/growth/campaigns/duplicates', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids ? { ids } : {}),
      });
      setSyncMsg(`اندمجت ${r.merged} حملة مكررة، وانتقل ${r.ordersMoved} طلب للنسخة الصحيحة.`);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر الدمج');
    }
    await load();
  }

  const totals = data?.totals;
  const currency = data?.currency ?? '';

  return (
    <div dir="rtl">
      <PageShell
          title={routeLabel('/growth/campaigns')}
          description="تكتب ما أنفقت، والباقي محسوب من طلباتك الفعلية."
          actions={
            <><div className="flex flex-wrap items-center gap-2">
          {/* Seven periods, so not a `Segmented` (the kit holds 2 to 5): a strip of kit buttons, the chosen one framed. */}
          <div className="flex flex-wrap rounded-lg border border-[var(--sys-border)] p-0.5" role="group" aria-label="المدة">
            {PERIODS.map((p) => (
              <Button
                key={p.key}
                type="button"
                size="sm"
                variant={!range.from && period === p.key ? 'secondary' : 'quiet'}
                aria-pressed={!range.from && period === p.key}
                onClick={() => { setPeriod(p.key); pickRange({ from: '', to: '' }); }}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <DateRange value={range} onChange={pickRange} label="من — إلى" />
          {/* Only an account with a platform on the other end can be pulled
              from. A manual account is a place to put campaigns, and offering
              «اسحب الإنفاق» because one exists would call nobody. */}
          {mayManage && connectedAccounts.length > 0 && (
            <>
              {/* Two buttons, not one. «اسحب الحملات» brings rows that do
                  not exist; «اسحب الإنفاق» updates figures on rows that do.
                  One button doing both would mean a seller who wanted
                  today's spend also got nine archived campaigns. */}
              <AdvancedGroup holds="اسحب الحملات · اسحب الإنفاق">
              <Button size="sm" variant="secondary" onClick={() => void importCampaigns()} disabled={importing}>
                {importing ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : <RiDownloadLine className="h-4 w-4" />}
                اسحب الحملات
              </Button>
              <Button size="sm" variant="secondary" onClick={sync} disabled={syncing}>
                {syncing ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : <RiRefreshLine className="h-4 w-4" />}
                اسحب الإنفاق
              </Button>
              </AdvancedGroup>
            </>
          )}
          {mayManage && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <RiAddCircleLine className="h-4 w-4" /> حملة جديدة
          </Button>
          )}
        </div></>
          }
        >

      {syncMsg && (
        <p className="rounded-lg bg-[var(--sys-surface)] px-3 py-2 text-sm text-[var(--sys-foreground)]">{syncMsg}</p>
      )}

      {/* «الأيام المسحوبة» (26/12): how many days of spend each ad account holds, and «اسحب آخر N يوم». Only with an account that has a platform behind it. */}
      {connectedAccounts.length > 0 && <SpendDaysCard mayManage={mayManage} onPulled={() => void load()} />}

      {/* The shop's whole picture, so nobody adds the column up by hand. */}
      {totals && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          <Stat label="أُنفق" value={withUnit(totals.spend, currency)} hint={totalSpendHint(totals)} />
          <Stat label="عاد" value={`${fmt(totals.revenue)} ${currency}`} />
          <Stat
            label="الفرق"
            value={withUnit(totals.net, currency)}
            tone={signTone(totals.net)}
            hint="قبل كلفة البضاعة والتوصيل"
          />
          <Stat label="العائد على الإنفاق" value={totals.roas === null ? '—' : `${fmt(totals.roas)}×`} tone={roasTone(totals.roas)} />
          <Stat label="طلبات · وصلت" value={`${totals.brought} · ${totals.delivered}`} />
        </div>
      )}

      {loading && !data ? (
        <div className="flex h-40 items-center justify-center text-sm text-[var(--sys-muted-foreground)]">
          <RiLoader4Line className="h-4 w-4 animate-spin" />
        </div>
      ) : data && data.campaigns.length === 0 ? (
        <Empty onCreate={mayManage ? () => setCreating(true) : undefined} />
      ) : (
        <CampaignsBoard
          mayManage={mayManage}
          campaigns={data?.campaigns ?? []}
          insights={data?.insights ?? null}
          duplicates={data?.duplicatesCount ?? data?.insights?.duplicates ?? 0}
          currency={currency}
          statuses={CAMPAIGN_STATUSES}
          platforms={CAMPAIGN_PLATFORMS}
          accounts={data?.adAccounts ?? []}
          onReorder={reorder}
          onBulkDelete={bulkDelete}
          onMerge={merge}
          onProductsLinked={() => void load()}
          renderCard={(c) => (
            <Row
              c={c}
              currency={currency}
              copied={copied === c.id}
              onCopy={() => copy(c.link, c.id)}
              onEdit={mayManage ? () => setEditing(c) : undefined}
              onRemove={mayManage ? () => remove(c) : undefined}
              onLink={mayManage && connectedAccounts.length > 0 ? () => setLinking(c) : undefined}
            />
          )}
        />
      )}

      {data && (
        <p className="text-xs leading-relaxed text-[var(--sys-muted)]">
          «الفرق» هو الإيراد ناقص الإنفاق الإعلاني فقط — ليس الربح: كلفة البضاعة والتوصيل والعمولة
          محسوبة في شاشة الأرباح. و«الإيراد» هو المحصَّل فعلاً حيث نعرفه وإجمالي الطلب حيث لا نعرفه،
          نفس التعريف في كل الشاشات.
        </p>
      )}

      {linking && data && (
        <LinkDialog
          campaign={linking}
          accounts={connectedAccounts}
          onClose={() => setLinking(null)}
          onSaved={async () => { setLinking(null); await load(); }}
        />
      )}

      {(creating || editing) && (
        <Editor
          campaign={editing}
          pages={pages}
          products={products}
          manualAccounts={manualAccounts}
          currency={currency}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={async (note) => { setCreating(false); setEditing(null); await load(); if (note) setSyncMsg(note); }}
        />
      )}
      </PageShell>
    </div>
  );
}

/** Green above 2×, amber from 1 to 2, red below — losing money. */
function roasTone(roas: number | null): 'good' | 'warn' | 'bad' | undefined {
  if (roas === null) return undefined;
  if (roas >= 2) return 'good';
  if (roas >= 1) return 'warn';
  return 'bad';
}

/** A figure of the whole shop: the kit's `StatTile`, the tone carried by the figure's own colour. */
function Stat({ label, value, tone, hint }: { label: string; value: string; tone?: 'good' | 'warn' | 'bad'; hint?: string }) {
  const colour =
    tone === 'good' ? 'text-[var(--sys-success)]' : tone === 'bad' ? 'text-[var(--sys-destructive)]' : tone === 'warn' ? 'text-[var(--sys-warning)]' : 'text-[var(--sys-heading)]';
  return <StatTile label={label} value={<span className={colour}>{value}</span>} caption={hint} />;
}

function Row({
  c, currency, copied, onCopy, onEdit, onRemove, onLink,
}: {
  c: Campaign; currency: string; copied: boolean;
  onCopy: () => void; onEdit?: () => void; onRemove?: () => void; onLink?: () => void;
}) {
  const tone = roasTone(c.money.roas);
  return (
    <Card plain padding="sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-[var(--sys-heading)]">{c.name}</span>
            <span className="rounded-lg bg-[var(--sys-surface-strong)] px-1.5 py-0.5 text-xs font-semibold text-[var(--sys-muted-foreground)]">
              {platformLabel(c.platform)}
            </span>
            <span
              className={`rounded-lg px-1.5 py-0.5 text-xs font-semibold ${
                c.status === 'ACTIVE' ? 'bg-[var(--sys-success-soft)] text-[var(--sys-success)]'
                : c.status === 'PAUSED' ? 'bg-[var(--sys-warning-soft)] text-[var(--sys-warning)]'
                : 'bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]'
              }`}
            >
              {statusLabel(c.status)}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--sys-muted-foreground)]">
            {c.landingPage?.name ?? 'واجهة المتجر'}
            {c.product ? ` · ${c.product.name}` : ''} · الرمز {c.code}
            {c.adAccount ? ` · الحساب ${c.adAccount.accountName ?? c.adAccount.accountId}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1">
          {onLink && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onLink}
              title={c.adAccount ? 'غيّر الربط بميتا' : 'اربطها بحملة في ميتا'}
            >
              {/* «تلقائي» keeps its green: the one sign that the spend is no longer typed by hand. */}
              <span className={`inline-flex items-center gap-1 ${c.spendSource === 'SYNCED' ? 'text-[var(--sys-success)]' : ''}`}>
                <RiPlugLine className="h-4 w-4" />
                {c.spendSource === 'SYNCED' ? 'تلقائي' : 'اربط'}
              </span>
            </Button>
          )}
          <Button type="button" size="sm" variant="secondary" onClick={() => { onCopy(); }} title="انسخ رابط الإعلان">
            {copied ? <RiCheckLine className="h-4 w-4 text-[var(--sys-success)]" /> : <RiLinksLine className="h-4 w-4" />}
            {copied ? 'نُسخ' : 'رابط الإعلان'}
          </Button>
          {onEdit && (
          <IconButton type="button" size="sm" label="تعديل" onClick={onEdit}>
            <RiPencilLine className="h-4 w-4" />
          </IconButton>
          )}
          {onRemove && (
          <IconButton type="button" size="sm" label="حذف" onClick={() => { onRemove(); }}>
            <RiDeleteBinLine className="h-4 w-4" />
          </IconButton>
          )}
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[var(--sys-surface-strong)] pt-2.5 sm:grid-cols-6">
        <Cell
          label={c.spendSource === 'SYNCED' ? 'أُنفق · من ميتا' : 'أُنفق · يدوي'}
          value={`${fmt(c.money.spend)}`}
          // The pulled days' own currency when it is not the store's — never the store's code on another currency's figure.
          unit={c.spendNote?.currency ?? currency}
          note={spendNoteText(c.spendNote, currency) ?? undefined}
        />
        <Cell label="عاد" value={`${fmt(c.money.revenue)}`} unit={currency} />
        <Cell label="الفرق" value={`${fmt(c.money.net)}`} unit={currency} tone={signTone(c.money.net)} />
        <Cell
          label="العائد"
          value={c.money.roas === null ? '—' : `${fmt(c.money.roas)}×`}
          tone={tone}
          icon={tone === 'good' ? 'up' : tone === 'bad' ? 'down' : undefined}
        />
        <Cell label="كلفة الطلب" value={fmt(c.money.costPerOrder)} unit={currency} />
        <Cell label="كلفة الواصل" value={fmt(c.money.costPerDelivered)} unit={currency} />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--sys-muted-foreground)]">
        <span>طلبات <b className="text-[var(--sys-heading)]">{c.funnel.brought}</b></span>
        <span>مؤكدة <b className="text-[var(--sys-heading)]">{c.funnel.confirmed}</b>{c.funnel.confirmationRate !== null && ` (${c.funnel.confirmationRate}%)`}</span>
        <span>وصلت <b className="text-[var(--sys-heading)]">{c.funnel.delivered}</b>{c.funnel.deliveryRate !== null && ` (${c.funnel.deliveryRate}%)`}</span>
        {c.funnel.returned > 0 && <span className="text-[var(--sys-warning)]">مرتجعة {c.funnel.returned}</span>}
        {/* A zero that says why it is zero. */}
        {c.funnel.brought === 0 && !c.ranInWindow && (
          <span className="text-[var(--sys-muted)]">لم تكن تعمل في هذه المدة</span>
        )}
      </div>

      <p className="mt-1.5 truncate font-mono text-xs text-[var(--sys-muted)]" dir="ltr" title={c.link}>
        {c.link}
      </p>
    </Card>
  );
}

function Cell({ label, value, unit, tone, icon, note }: { label: string; value: string; unit?: string; tone?: 'good' | 'warn' | 'bad'; icon?: 'up' | 'down'; note?: string }) {
  const colour =
    tone === 'good' ? 'text-[var(--sys-success)]' : tone === 'bad' ? 'text-[var(--sys-destructive)]' : tone === 'warn' ? 'text-[var(--sys-warning)]' : 'text-[var(--sys-heading)]';
  return (
    <div>
      <p className="text-xs text-[var(--sys-muted)]">{label}</p>
      <p className={`flex items-center gap-0.5 text-xs font-bold tabular-nums ${colour}`} dir="ltr">
        {icon === 'up' && <RiArrowUpCircleLine className="h-4 w-4" />}
        {icon === 'down' && <RiArrowDownCircleLine className="h-4 w-4" />}
        {value}
        {unit && value !== '—' && <span className="text-xs font-normal text-[var(--sys-muted)]">{unit}</span>}
      </p>
      {note && <p className="text-note text-[var(--sys-muted)]">{note}</p>}
    </div>
  );
}

/** Nothing yet: the kit's `EmptyState` (R19b, 19/11 — it was a local copy: a dashed box, an icon, two lines and a button). */
function Empty({ onCreate }: { onCreate?: () => void }) {
  return (
    <EmptyState
      icon={RiMegaphoneLine}
      title="لا حملات بعد"
      why="أنشئ حملة، انسخ رابطها، والصقه في إعلانك. كل طلب يأتي من ذلك الرابط يُحسب عليها — وأنت تكتب ما أنفقت، فترى العائد الحقيقي بدل التخمين."
      action={onCreate ? { label: 'حملة جديدة', onClick: onCreate } : undefined}
    />
  );
}

function Editor({
  campaign, pages, products, manualAccounts, currency, onClose, onSaved,
}: {
  campaign: Campaign | null;
  pages: { id: string; name: string }[];
  /** Only reachable when no page is linked — see the field below. */
  products: { id: string; name: string }[];
  /** The seller's hand-kept ad accounts — a campaign may be filed under one. */
  manualAccounts: AdAccount[];
  currency: string;
  onClose: () => void;
  /** `note` is a thing to tell the seller after the editor closes. */
  onSaved: (note?: string) => void;
}) {
  // «اليوم» is the store's when «يوم التقارير بتوقيت المتجر» is on (F-33 · A-115); off, the old UTC date, exactly.
  const zone = useStoreDayZone();
  const today = useMemo(() => todayKey(new Date(), zone), [zone]);
  // What the editor OPENED with, fixed for its lifetime. It is compared with the
  // form on save to decide whether the campaign was re-filed — computed from the
  // form it would always equal it, and the filing would never be sent.
  const startedWithAccount = campaign?.adAccount && isManualAccount(campaign.adAccount) ? campaign.adAccount.id : '';
  const [form, setForm] = useState({
    name: campaign?.name ?? '',
    platform: campaign?.platform ?? 'META',
    landingPageId: campaign?.landingPage?.id ?? '',
    // The ROW's product, not the derived one: with a page linked the row
    // holds null, and offering the page's product back here would make the
    // form look as though the campaign stores something it does not.
    productId: campaign?.productId ?? '',
    status: campaign?.status ?? 'ACTIVE',
    startDate: campaign?.startDate?.slice(0, 10) ?? today,
    endDate: campaign?.endDate?.slice(0, 10) ?? '',
    // The campaign's STORED total, never the period's figure on screen (F-34): saving must not write «اليوم» over it.
    spend: String(campaign?.storedSpend ?? 0),
    notes: campaign?.notes ?? '',
    // Only a MANUAL account is chosen here. A campaign filed under a connected
    // one is moved with «اربط» in the list, which also picks the remote
    // campaign — a select could not.
    adAccountId: startedWithAccount,
  });
  const filedUnderConnected = !!campaign?.adAccount && !isManualAccount(campaign.adAccount);
  const accountsHere = manualAccounts.filter((a) => a.platform === form.platform);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: form.name,
        platform: form.platform,
        landingPageId: form.landingPageId || null,
        productId: form.productId || null,
        status: form.status,
        startDate: form.startDate,
        endDate: form.endDate || null,
        spend: form.spend,
        notes: form.notes || null,
      };
      const res = await fetch(campaign ? `/api/growth/campaigns/${campaign.id}` : '/api/growth/campaigns', {
        method: campaign ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذر الحفظ');

      /*
       * FILING UNDER A MANUAL ACCOUNT IS ITS OWN EDIT, AFTER THE SAVE.
       *
       * The link has always been a separate request on the server (it must be
       * checked against an account this store owns, and it decides where the
       * spend comes from), so it stays one here rather than being folded into
       * the body. Sent only when it CHANGED: a rename must not re-file.
       *
       * And a failure here does not leave the editor open on a saved campaign:
       * in «new» mode a second press would create it twice. It closes and says
       * what did not happen.
       */
      if (!filedUnderConnected && form.adAccountId !== startedWithAccount) {
        const id: string | undefined = campaign?.id ?? json.campaign?.id;
        try {
          if (!id) throw new Error('');
          await apiJson(`/api/growth/campaigns/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adAccountId: form.adAccountId || null, externalId: null }),
          });
        } catch (e) {
          const why = e instanceof Error ? e.message : '';
          onSaved(`حُفظت الحملة، لكن تعذّر نسبتها إلى الحساب${why ? `: ${why}` : '.'}`);
          return;
        }
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
      throw e; // the button says what the door said (AU-F05-1)
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={campaign ? 'تعديل الحملة' : 'حملة جديدة'}
      footer={
        <div className="flex gap-2">
          <Button onClick={save} disabled={busy || !form.name.trim()} className="flex-1">
            {busy ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : null}
            {campaign ? 'احفظ' : 'أنشئ الحملة'}
          </Button>
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
        </div>
      }
    >
        <div className="space-y-3">
          <Field label="اسم الحملة">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="مثلاً: عرض رمضان — فيديو 1"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="المنصّة">
              <Select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
                {CAMPAIGN_PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="الحالة">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {CAMPAIGN_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </Select>
            </Field>
          </div>

          {/* Shown only when there is something to choose: this platform has a
              hand-kept account, or the campaign is already filed under one. A
              select with one option reading «بلا حساب» is clutter. */}
          {!filedUnderConnected && (accountsHere.length > 0 || form.adAccountId) && (
            <Field label="الحساب الإعلاني" hint="حساباتك اليدوية على هذه المنصة. للربط التلقائي استعمل «اربط» في القائمة.">
              <Select
                value={form.adAccountId}
                onChange={(e) => setForm({ ...form, adAccountId: e.target.value })}
              >
                <option value="">بلا حساب</option>
                {accountsHere.map((a) => (
                  <option key={a.id} value={a.id}>{a.accountName ?? a.accountId}</option>
                ))}
                {/* A campaign filed under an account of ANOTHER platform (it was
                    changed after filing) must still show where it is, or the
                    select would read «بلا حساب» about a campaign that has one. */}
                {form.adAccountId && !accountsHere.some((a) => a.id === form.adAccountId) && (
                  <option value={form.adAccountId}>
                    {manualAccounts.find((a) => a.id === form.adAccountId)?.accountName ?? 'حساب على منصة أخرى'}
                  </option>
                )}
              </Select>
            </Field>
          )}

          <Field label="تذهب إلى" hint="اتركها فارغة لتذهب إلى واجهة المتجر">
            <Select
              value={form.landingPageId}
              onChange={(e) =>
                // Linking a page CLEARS the chosen product, because the page
                // answers the question from then on. Leaving it set would
                // let somebody save a contradiction the door then refuses —
                // a form that collects a refusal is a form that wastes a
                // person's time to teach them a rule.
                setForm({ ...form, landingPageId: e.target.value, productId: e.target.value ? '' : form.productId })
              }
            >
              <option value="">واجهة المتجر</option>
              {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>

          {/*
            THE PRODUCT — asked only when it cannot be derived.
            With a page linked, the page NAMES the product and this field
            would be a second answer. So the field is replaced by the
            sentence saying where the answer comes from.
          */}
          {form.landingPageId ? (
            <Field label="المنتج" hint="مأخوذ من صفحة الهبوط المرتبطة">
              <p className="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2 text-xs text-[var(--sys-muted-foreground)]">
                {products.find((x) => x.id === campaign?.product?.id)?.name ??
                  campaign?.product?.name ??
                  'يُقرأ من الصفحة بعد الحفظ'}
              </p>
            </Field>
          ) : (
            <Field label="المنتج" hint="للإعلانات التي لا تذهب إلى صفحة هبوط — اتركه فارغاً إن كان الإعلان للمتجر كلّه">
              <Select
                value={form.productId}
                onChange={(e) => setForm({ ...form, productId: e.target.value })}
              >
                <option value="">غير محدَّد</option>
                {products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="تبدأ">
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="تنتهي" hint="اتركها فارغة إن كانت مستمرة">
              <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
          </div>

          <Field label={`ما أنفقته (${currency})`} hint="الرقم من مدير إعلاناتك. حدّثه كلما أنفقت أكثر.">
            <Input
              type="number"
              min={0}
              step="0.001"
              value={form.spend}
              onChange={(e) => setForm({ ...form, spend: e.target.value })}
              dir="ltr"
            />
          </Field>

          <Field label="ملاحظات">
            <Textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={2}
              placeholder="الجمهور، الفيديو المستخدم، أي شيء تريد تذكّره"
            />
          </Field>

          {campaign && (
            <p className="rounded-lg bg-[var(--sys-surface)] p-2 text-xs leading-relaxed text-[var(--sys-muted-foreground)]">
              الرمز <b className="font-mono">{campaign.code}</b> لا يتغيّر — فهو مطبوع على كل طلب جاءت به
              هذه الحملة. حملة تحتاج رمزاً جديداً هي حملة جديدة.
            </p>
          )}

          {error && <p className="text-xs font-medium text-[var(--sys-destructive)]">{error}</p>}
        </div>

    </Modal>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-[var(--sys-foreground)]">{label}</label>
      {children}
      {hint && <p className="mt-0.5 text-xs text-[var(--sys-muted)]">{hint}</p>}
    </div>
  );
}


/**
 * SAYING WHICH OF OURS IS WHICH OF THEIRS.
 *
 * Done once, by hand, and by id forever after. Matching by NAME would break
 * the first time somebody renamed a campaign in Ads Manager — which people
 * do constantly — and it would break silently: the spend would simply stop
 * attaching to anything, and the campaign would read as free.
 */
function LinkDialog({
  campaign, accounts, onClose, onSaved,
}: {
  campaign: Campaign;
  accounts: AdAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [accountId, setAccountId] = useState(campaign.adAccount?.id ?? accounts[0]?.id ?? '');
  const [remote, setRemote] = useState<{ id: string; name: string; status: string }[] | null>(null);
  const [chosen, setChosen] = useState(campaign.externalId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accountId) return;
    setRemote(null);
    setError(null);
    void fetch(`/api/settings/ad-accounts/${accountId}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'تعذر جلب الحملات');
        setRemote(j.campaigns || []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'تعذر جلب الحملات'));
  }, [accountId]);

  async function save(unlink = false) {
    setBusy(true);
    try {
      const res = await fetch(`/api/growth/campaigns/${campaign.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          unlink ? { adAccountId: null, externalId: null } : { adAccountId: accountId, externalId: chosen }
        ),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'تعذر الحفظ');
      onSaved();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      throw e; // the button says what the door said (AU-F05-1)
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`اربط «${campaign.name}» بحملة في ميتا`}
      subtitle="بعدها يأتي الإنفاق تلقائياً. الربط بالمعرّف لا بالاسم — فتغيير اسم الحملة في ميتا لن يقطعه."
      footer={
        <div className="flex gap-2">
          <Button onClick={() => save(false)} disabled={busy || !chosen} className="flex-1">
            {busy ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : <RiCheckLine className="h-4 w-4" />}
            اربط
          </Button>
          {campaign.spendSource === 'SYNCED' && (
            <Button variant="secondary" onClick={() => save(true)} disabled={busy}>
              فكّ الربط
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>إلغاء</Button>
        </div>
      }
    >
        {accounts.length > 1 && (
          <div className="mb-3">
            <label className="mb-1 block text-xs font-semibold text-[var(--sys-foreground)]">الحساب الإعلاني</label>
            <Select value={accountId} onChange={(e) => { setAccountId(e.target.value); setChosen(''); }}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.accountName ?? a.accountId}</option>
              ))}
            </Select>
          </div>
        )}

        {error && <p className="mb-2 rounded-lg bg-[var(--sys-destructive-soft)] p-2 text-xs text-[var(--sys-destructive)]">{error}</p>}

        {remote === null && !error ? (
          <div className="flex h-24 items-center justify-center text-[var(--sys-muted-foreground)]">
            <RiLoader4Line className="h-4 w-4 animate-spin" />
          </div>
        ) : remote && remote.length === 0 ? (
          <p className="rounded-lg bg-[var(--sys-surface)] p-3 text-xs text-[var(--sys-muted-foreground)]">
            لا حملات في هذا الحساب.
          </p>
        ) : (
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {(remote ?? []).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setChosen(r.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-start transition ${
                  chosen === r.id ? 'border-[var(--sys-primary)] bg-[var(--sys-primary-soft)]' : 'border-[var(--sys-border)] hover:border-[var(--sys-primary)]/40'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-[var(--sys-foreground)]">{r.name}</span>
                  <span className="block font-mono text-xs text-[var(--sys-muted)]" dir="ltr">{r.id}</span>
                </span>
                <span className={`shrink-0 rounded-lg px-1.5 py-0.5 text-xs font-semibold ${
                  r.status === 'ACTIVE' ? 'bg-[var(--sys-success-soft)] text-[var(--sys-success)]' : 'bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]'
                }`}>
                  {r.status === 'ACTIVE' ? 'تعمل' : 'متوقفة'}
                </span>
              </button>
            ))}
          </div>
        )}

        {campaign.spendSource === 'SYNCED' && (
          <p className="mt-2 text-xs leading-relaxed text-[var(--sys-muted)]">
            فكّ الربط يعيد الإنفاق للإدخال اليدوي، ولا يمسح الرقم المسحوب — هو مصروف حقيقي حدث.
          </p>
        )}
    </Modal>
  );
}
