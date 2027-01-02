'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiFetch, apiJson } from '@/lib/api-client';
import { arDate, arDateTime } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { useMayOpen } from '@/hooks/useMayOpen';
import { userCan } from '@/lib/can';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { blurOnWheel } from '@/lib/blur-on-wheel';
import { useIsPhone } from '@/hooks/useIsPhone';
import { PageShell } from '@/components/ui/PageShell';
import { Card } from '@/components/ui/Card';
import { routeLabel } from '@/lib/route-registry';
import {
  RiAlertLine,
  RiCheckboxCircleLine,
  RiFileExcel2Line,
  RiLoader4Line,
  RiAttachmentLine,
  RiUpload2Line,
} from '@remixicon/react';
import { Rows } from '@/components/ui/Rows';
import { Pager } from '@/components/ui/Pager';
import { ListToolbar, type ToolbarFilter } from '@/components/ui/ListToolbar';
import { DateRange, type Range } from '@/components/ui/DateRange';
import { usePagedList, type PagedRead } from '@/hooks/usePagedList';
import { EmptyState } from '@/components/ui/EmptyState';
import { NextStepButton } from '@/components/ui/NextStep';
import { Money } from '@/components/ui/Money';
import { importedSentence, type ImportedStatement } from '@/lib/statement-import-message';
import {
  STATEMENT_CLOSED_SENTENCE, approvalRefusal, closeRefusal, isApproved, isMatchingClosed, rematchRefusal,
} from '@/lib/settlement-gates';
import { useConfirm } from '@/components/ui/Confirm';
import { AssembleStatementDialog } from '@/components/screens/finance/AssembleStatementDialog';
import {
  ShortfallPeopleDialog,
  type ShortfallPerson,
  type UnnamedShortfall,
} from '@/components/screens/finance/ShortfallPeopleDialog';
import { receiptsInStatementCurrency } from '@/lib/receipt-conversion';
import { minorUnitFor } from '@/lib/currencies';

/**
 * /finance/collection — the three sequential steps, in order and visible as
 * such: import the courier statement, record what actually arrived, then
 * approve. The money moves on approval and nowhere earlier, so the approve
 * button stays disabled until receipts exist, matching has run and any gap
 * between claimed and received carries a written explanation.
 */

interface Gap {
  claimed: number;
  received: number;
  gap: number;
  /**
   * Receipts taken in another currency with no rate stored. Their money is in
   * neither `received` nor `gap`, so the row has to say so rather than let the
   * shortfall be read as the courier's.
   */
  unconvertible: number;
  needsExplanation: boolean;
  explained: boolean;
}

interface StatementRow {
  id: string;
  /** S30b: present only when the country's money mode is SHADOW or ON — the receipt form then offers the ERP wallets. */
  erpMode?: 'SHADOW' | 'ON';
  /** 2/1/2027: the ERP's address, only on an APPROVED statement that carries no receipt of ours — its money is recorded there. */
  erpUrl?: string;
  reference: string;
  fileName: string;
  status: string;
  /** Set when the money moved: no receipt, proof, gap or removal after it. */
  approvedAt: string | null;
  /**
   * Set when the matching closed and the orders were settled. The approval closes it in the same press when no line
   * is a question; otherwise it stays open after the money, for «إغلاق المطابقة».
   */
  matchingClosedAt?: string | null;
  /** A statement a person gathered by hand, and whether it is still the open draft (no reference, no receipt yet). */
  manual?: boolean;
  draft?: boolean;
  currencyCode: string;
  totalAmount: number;
  createdAt: string;
  /** The period the courier's file says it covers: both null when the file named none. */
  periodFrom?: string | null;
  periodTo?: string | null;
  /** `openLines`: the lines still a question nobody answered — the same count the approval waits for. */
  counts: { lines: number; receipts: number; matches: number; openLines?: number; cleanWaiting?: number };
  receipts: ReceiptRow[];
  gap: Gap;
}

/**
 * «تسوية السطور النظيفة عند الاعتماد» — the sentences the server sends ONLY while the owner's switch is on (`per-line-settlement-words`).
 * Absent otherwise, and the screen says what it always said.
 */
interface Settling {
  button: string;
  confirmTitle: string;
  confirmBody: string;
  closeTitle: string;
}

interface ReceiptRow {
  id: string;
  amount: number;
  currencyCode: string;
  receivedAt: string;
  note: string | null;
  wallet: string;
  /** Null when the collection was recorded with no paper behind it. */
  proof: { name: string; mime: string | null; size: number | null } | null;
}

/**
 * THE SAME CEILING THE SERVER HOLDS, AND IT IS WRITTEN TWICE ON PURPOSE.
 *
 * `MAX_PROOF_BYTES` in `settlement-proof.ts` is the real rule, and importing
 * it here is what I tried first. It cannot be done: that module opens with
 * `import fs from 'fs'` because it writes the file, and this is a `'use
 * client'` screen — pulling a node builtin into the browser bundle is a trap
 * even on the days a bundler happens to shake it out.
 *
 * So the number is written again, and `the-paper-behind-a-collection`
 * reads BOTH files and fails the moment they disagree. That is the same
 * answer this repository already gives for the shared field's height, which
 * `touch-targets` pins across `Button.tsx` and `Input.tsx` for the same
 * reason: a constant that cannot cross a boundary is held equal by a test
 * rather than by hope.
 *
 * Why it matters that they agree: a browser refusing at 4 while the server
 * refuses at 2 is a form that lies; the other way round is a 4 MB upload
 * that travels over a phone connection before being refused.
 */
const MAX_PROOF_MB = 4;

/** A hand-entered movement that looks like the same money as a receipt — what the server lists before approving. */
interface HandRow {
  id: string;
  wallet: string;
  currencyCode: string;
  date: string;
  amount: number;
  party: string;
  note: string;
  by: string | null;
}

/**
 * The file as base64, in chunks: `String.fromCharCode(...bytes)` on a four-megabyte array blows the argument
 * limit and throws. One reader for the receipt dialog and for a proof changed later.
 */
async function fileToBase64(picked: File): Promise<string> {
  const bytes = new Uint8Array(await picked.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

const STATUS_AR: Record<string, string> = {
  IMPORTED: 'مستورد',
  RECEIPTED: 'سُجِّل الاستلام',
  MATCHED: 'مطابَق',
  APPROVED: 'معتمد',
};

const STATUS_STYLE: Record<string, string> = {
  IMPORTED: 'bg-[var(--sys-surface)] text-[var(--sys-muted-foreground)] border-[var(--sys-border)]',
  RECEIPTED: 'bg-[var(--sys-warning-soft)] text-[var(--sys-warning)] border-[var(--sys-warning)]/40',
  MATCHED: 'bg-[var(--sys-surface)] text-[var(--sys-foreground)] border-[var(--sys-border)]',
  APPROVED: 'bg-[var(--sys-success-soft)] text-[var(--sys-success)] border-[var(--sys-success)]/40',
};

/**
 * The list is read in pages (`usePagedList`), by what the reader chose: the statement's NUMBER (or its file name), its state and
 * the day it was imported. A route that does not send `pagination` (an older server, a test) is one page of what it sent.
 * Module-level, so the hook's loader keeps one identity.
 */
const readStatements = (body: unknown): PagedRead<StatementRow, Settling | null> => {
  const b = body as { statements?: StatementRow[]; pagination?: { total: number; page: number; limit: number; totalPages: number }; settling?: Settling };
  const rows = b.statements ?? [];
  return {
    rows,
    pagination: b.pagination ?? { total: rows.length, page: 1, limit: rows.length || 25, totalPages: 1 },
    extra: b.settling ?? null,
  };
};
const NO_DAYS: Range = { from: '', to: '' };
const STATUS_CHOICES = [{ value: 'all', label: 'كل الحالات' }, ...Object.entries(STATUS_AR).map(([value, label]) => ({ value, label }))];

export function CollectionScreen() {
  const { currentUser } = useApp();
  const mayOpen = useMayOpen();
  const confirm = useConfirm();
  /*
   * A COMPANY THAT SENDS NO STATEMENT HAS NOTHING TO IMPORT HERE — AND THE PAGE SAID NOTHING ABOUT IT.
   * The way in is «يدوي — بلا كشف» on the matching screen, which needs two things the link must ask for
   * before it is drawn: that screen, and the permission to follow a parcel it works from.
   */
  const mayOpenMatching = mayOpen('/finance/matching');
  const pointsToManual = userCan(currentUser, 'ops.track') && mayOpenMatching;
  // The press that moves the courier's money into a wallet has a key of its own (PR-9): the button is drawn only for
  // whoever the door would let through, so no one is offered a press that ends in a refusal.
  const mayApprove = userCan(currentUser, 'settlement.approve');
  const phone = useIsPhone();
  const [term, setTerm] = useState('');
  const [statusChoice, setStatusChoice] = useState('all');
  const [days, setDays] = useState<Range>(NO_DAYS);
  const list = usePagedList<StatementRow, Settling | null>({
    url: '/api/finance/statements',
    params: { q: term.trim() || undefined, status: statusChoice, from: days.from || undefined, to: days.to || undefined },
    limit: 25,
    read: readStatements,
  });
  const chosenCount = (term.trim() ? 1 : 0) + (statusChoice !== 'all' ? 1 : 0) + (days.from || days.to ? 1 : 0);
  // Null only until the first answer: a spinner, not «no statements».
  // A first load that failed is the error banner alone — not «no statements yet».
  const rows = list.loading && list.rows.length === 0 && !list.error ? null : list.error && list.rows.length === 0 ? null : list.rows;
  const settling = list.extra ?? null;
  const [providers, setProviders] = useState<{ id: string; name: string }[]>([]);
  const [wallets, setWallets] = useState<{ id: string; name: string; currencyCode: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [receiptFor, setReceiptFor] = useState<StatementRow | null>(null);
  const [explainFor, setExplainFor] = useState<StatementRow | null>(null);
  // The draft whose «تجميع» dialog is open.
  const [assembleFor, setAssembleFor] = useState<StatementRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The hand rows the server found when asked to approve: shown with «اعتمد هيك» / «رجوع», never auto-confirmed.
  const [doubleFor, setDoubleFor] = useState<{ statement: StatementRow; sentence: string; rows: HandRow[]; people?: Record<string, string> } | null>(null);
  // The short lines the door could not name, shown with «من يتحمّل الفرق؟» until the approver answers for each — at
  // the approval, or at «إغلاق المطابقة» (`mode`), whichever press settles the orders.
  const [namingFor, setNamingFor] = useState<{ statement: StatementRow; sentence: string; lines: UnnamedShortfall[]; candidates: ShortfallPerson[]; confirmed: boolean | string[]; mode: 'approve' | 'close' } | null>(null);

  // The page the reader is on, again — after a press changed a statement on it.
  const reload = list.reload;
  const load = useCallback(async () => {
    await reload();
  }, [reload]);
  useEffect(() => {
    // The banner follows the list: a good load after a failed turn takes it away.
    setError(list.error);
  }, [list.error]);

  useEffect(() => {
    void apiJson<{ providers: { id: string; name: string }[] }>('/api/ops/references')
      .then((d) => setProviders(d.providers))
      .catch(() => undefined);
    void apiJson<{ wallets: { id: string; name: string; currencyCode: string }[] }>('/api/finance/wallets')
      .then((d) => setWallets(d.wallets))
      .catch(() => undefined);
  }, []);

  async function act(id: string, label: string | ((answer: unknown) => string), run: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    setDone(null);
    try {
      const answer = await run();
      setDone(typeof label === 'function' ? label(answer) : label);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التنفيذ');
    } finally {
      setBusy(null);
    }
  }

  /**
   * APPROVAL — and the one answer that is not a plain refusal.
   * When a hand entry of the same money is already in the wallet the server answers POSSIBLE_DOUBLE with the
   * rows. They are shown here; only «اعتمد هيك» sends the approval again with the confirmation.
   *
   * «إغلاق المطابقة» (`mode: 'close'`) goes through the same press: it settles the orders the approval left open,
   * moves no money, and may ask «من يتحمّل الفرق؟» exactly as the approval does.
   */
  async function approve(
    s: StatementRow,
    confirmed: boolean | string[] = false,
    people?: Record<string, string>,
    mode: 'approve' | 'close' = 'approve'
  ) {
    setBusy(s.id);
    setError(null);
    setDone(null);
    try {
      const res =
        mode === 'close'
          ? await apiFetch(`/api/finance/statements/${s.id}/close`, {
              method: 'POST',
              body: JSON.stringify(people ? { shortfallPeople: people } : {}),
            })
          : await apiFetch(`/api/finance/statements/${s.id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                approve: true,
                ...(Array.isArray(confirmed) ? { reverseHandRowIds: confirmed } : confirmed ? { confirmPossibleDouble: true } : {}),
                // «من يتحمّل الفرق؟»: the approver's answer for the short lines the door could not name.
                ...(people ? { shortfallPeople: people } : {}),
              }),
            });
      const data = (await res.json().catch(() => ({}))) as {
        code?: string; error?: string; errorAr?: string; rows?: HandRow[];
        lines?: UnnamedShortfall[]; candidates?: ShortfallPerson[];
        matchingClosed?: boolean; openLines?: number; earlySettlement?: { message?: string };
      };
      if (res.status === 409 && data.code === 'POSSIBLE_DOUBLE') {
        setNamingFor(null);
        setDoubleFor({ statement: s, sentence: data.error ?? '', rows: data.rows ?? [], people });
        return;
      }
      if (res.status === 409 && data.code === 'SHORTFALL_UNNAMED') {
        // `confirmed` is kept: someone who already said the hand rows are not the same money is not asked again.
        setDoubleFor(null);
        setNamingFor({ statement: s, sentence: data.error ?? '', lines: data.lines ?? [], candidates: data.candidates ?? [], confirmed, mode });
        return;
      }
      if (!res.ok) throw new Error(data.errorAr || data.error || `HTTP ${res.status}`);
      setDoubleFor(null);
      setNamingFor(null);
      setDone(
        mode === 'close'
          ? 'تسكّرت المطابقة وتسوّت الطلبات — بلا أي حركة جديدة بالمحفظة'
          : data.matchingClosed === false
            ? `${data.earlySettlement?.message ? `${data.earlySettlement.message} — ` : ''}دخلت المصاري المحفظة، والمطابقة بقيت مفتوحة: ${data.openLines ?? 0} سطر بلا بتّ — ابتّ فيها ثم اضغط «إغلاق المطابقة»`
            : 'اعتُمد الكشف وسُجِّلت حركة المحفظة'
      );
      await load();
    } catch (e) {
      setDoubleFor(null);
      setNamingFor(null);
      setError(e instanceof Error ? e.message : 'تعذر التنفيذ');
    } finally {
      setBusy(null);
    }
  }

  /**
   * THE MONEY IS IN, THE MATCHING IS OPEN — «افصل المطابقة عن التحصيل».
   *
   * Two presses are left, and nothing about the money: match again, and close the matching once every line is answered.
   * Whether the close is ALLOWED is asked of `settlement-gates` (`closeRefusal`), exactly as the server asks it, so the
   * greyed button carries the server's own sentence.
   */
  function openMatchingActions(s: StatementRow) {
    const refusal = closeRefusal({
      status: s.status,
      approvedAt: s.approvedAt,
      matchingClosedAt: s.matchingClosedAt ?? null,
      matches: s.counts.matches,
      openLines: s.counts.openLines ?? 0,
    });
    const rematch = () =>
      act(s.id, 'تمت المطابقة', () => apiJson(`/api/finance/statements/${s.id}/match`, { method: 'POST' }));
    // Offered only while the owner's switch is on (the server sends the words and the count) and a clean line is waiting.
    const waiting = settling && mayApprove ? s.counts.cleanWaiting ?? 0 : 0;
    if (phone) {
      return (
        <div className="flex w-full flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={busy === s.id} onClick={() => void rematch()}>
              مطابقة
            </Button>
            {waiting > 0 && settling && (
              <Button size="sm" variant="secondary" disabled={busy === s.id} onClick={() => void settleClean(s)}>
                {settling.button} ({waiting})
              </Button>
            )}
            {mayApprove && (
              <Button size="sm" variant="primary" disabled={!!refusal || busy === s.id} onClick={() => void approve(s, false, undefined, 'close')}>
                إغلاق المطابقة
              </Button>
            )}
          </div>
          {refusal && busy !== s.id && <p className="text-note text-[var(--sys-muted-foreground)]">{refusal.error}</p>}
        </div>
      );
    }
    return (
      <span className="flex flex-wrap gap-3 justify-end">
        <Button
          variant="quiet"
          size="sm"
          disabled={busy === s.id}
          title="شغّل المطابقة"
          onClick={() => void rematch()}
          className="text-[var(--sys-primary)]"
        >
          مطابقة
        </Button>
        {waiting > 0 && settling && (
          <Button
            variant="quiet"
            size="sm"
            disabled={busy === s.id}
            title={settling.confirmBody}
            onClick={() => void settleClean(s)}
            className="text-[var(--sys-success)]"
          >
            {settling.button} ({waiting})
          </Button>
        )}
        {mayApprove && (
          <Button
            variant="quiet"
            size="sm"
            disabled={!!refusal || busy === s.id}
            title={refusal?.error ?? settling?.closeTitle ?? 'إغلاق المطابقة — عندها تتسوّى الطلبات، بلا أي حركة جديدة بالمحفظة'}
            onClick={() => void approve(s, false, undefined, 'close')}
            className="text-[var(--sys-success)]"
          >
            إغلاق المطابقة
          </Button>
        )}
      </span>
    );
  }

  /**
   * «سوّي الطلبات النظيفة هلّق» — the press for a statement ALREADY approved and stuck open (the owner's switch is on). It settles only the
   * lines that matched, moves no money, and says so before it does anything; the server answers with how many it settled.
   */
  async function settleClean(s: StatementRow) {
    if (!settling) return;
    const ok = await confirm({ title: settling.confirmTitle, body: settling.confirmBody });
    if (!ok) return;
    await act(s.id, (answer) => (answer as { message?: string }).message ?? settling.button, () =>
      apiJson(`/api/finance/statements/${s.id}/settle-clean`, { method: 'POST' })
    );
  }

  /** A receipt's proof, changed until the statement is approved. A real file, judged by the server like the first one. */
  async function changeProof(s: StatementRow, r: ReceiptRow, picked: File | undefined) {
    if (!picked) return;
    if (picked.size > MAX_PROOF_MB * 1024 * 1024) {
      setError(`حجم الملف ${Math.round(picked.size / 1024 / 1024)} ميجابايت — الحد ${MAX_PROOF_MB}`);
      return;
    }
    const content = await fileToBase64(picked);
    await act(s.id, 'تغيّر الإثبات', () =>
      apiJson(`/api/finance/statements/${s.id}/receipts/${r.id}/proof`, {
        method: 'PUT',
        body: JSON.stringify({ fileName: picked.name, content }),
      })
    );
  }

  /** A wrong receipt, taken back until the statement is approved. Asks first; the wallet was never touched. */
  async function removeReceipt(s: StatementRow, r: ReceiptRow) {
    const ok = await confirm({
      title: `حذف إيصال ${r.amount} ${r.currencyCode} — ${r.wallet}؟`,
      body: 'يُحذف هذا الإيصال وحده. لم تتحرك المحفظة لأن الكشف لم يُعتمد، وتضيف الإيصال الصحيح بعده.',
      tone: 'danger',
    });
    if (!ok) return;
    await act(s.id, 'حُذف الإيصال', () =>
      apiJson(`/api/finance/statements/${s.id}/receipts/${r.id}`, { method: 'DELETE' })
    );
  }

  /**
   * TAKING BACK A WRONG UPLOAD.
   * Offered until the statement is APPROVED (the row itself stops offering it, and `undoImportRefusal` is the rule the server enforces): before it nothing
   * financial exists, so the statement goes with its receipts and matches; after it a correction is a reversing entry.
   */
  async function undoImport(s: StatementRow) {
    const ok = await confirm({
      title: s.draft ? 'حذف مسوّدة الكشف اليدوي؟' : `إلغاء استيراد الكشف «${s.reference}»؟`,
      body: s.draft
        ? 'تُحذف المسوّدة وأسطرها، وتعود طلباتها إلى المطابقة اليدوية. لم يتحرك أي مبلغ ولم يُسجَّل شيء بالمحافظ.'
        : (s.counts.receipts > 0 ? `سيُحذف معه ${s.counts.receipts} إيصال استلام (ومرفقاته) ونتيجة المطابقة. ` : 'يُحذف الكشف وسطوره. ') +
          'لم يتحرك أي مبلغ ولم يُسجَّل شيء بالمحافظ لأنه لم يُعتمد بعد، ويمكن رفع الملف نفسه من جديد. يزول هذا الخيار عند الاعتماد.',
      tone: 'danger',
    });
    if (!ok) return;
    await act(s.id, s.draft ? 'حُذفت المسوّدة' : `أُلغي استيراد الكشف «${s.reference}»`, () =>
      apiJson(`/api/finance/statements/${s.id}`, { method: 'DELETE' })
    );
  }

  /**
   * A STATEMENT'S PRESSES ON A PHONE: THE NEXT ONE FIRST, THE ONE THAT UNDOES LAST, AND WHY A GREY ONE IS GREY.
   *
   * The desk draws five words in a row, which a mouse can aim at. On a phone they were five text links 16px tall,
   * twelve apart, with the destructive «إلغاء الاستيراد» first and looking the same as «اعتماد»; and the sentence that
   * says why «مطابقة» or «اعتماد» is grey lived in `title`, which a phone never shows.
   *
   * Which step is next is read from the counts the row already carries (no paper yet → the receipt; paper but no
   * match → the match; a gap nobody explained → the explanation; otherwise the approval) and only decides which
   * button is drawn as the main one. Whether a press is ALLOWED is still asked of `settlement-gates`, exactly as the
   * desk asks it — the greyed button carries the server's own sentence, printed under the row.
   */
  function actionsOnPhone(
    s: StatementRow,
    refusal: { error: string } | null,
    noRematch: { error: string } | null
  ) {
    const needsWhy = s.gap.needsExplanation && !s.gap.explained;
    const next = s.draft
      ? 'assemble'
      : s.counts.receipts === 0
        ? 'receipt'
        : s.counts.matches === 0
          ? 'match'
          : needsWhy
            ? 'explain'
            : 'approve';
    const kind = (k: string) => (k === next ? 'primary' : 'outline');
    const matchOff = s.counts.receipts === 0 || !!noRematch || busy === s.id;
    const approveOff = !!refusal || busy === s.id;
    // The first reason that applies, printed under the buttons — the owner's rule is «اللي مطفي عن قصد بيضل مطفي، بس
    // بيكتب السبب جنبه», and a `title` is not beside anything on a phone.
    const why =
      s.draft || busy === s.id
        ? null
        : s.counts.receipts === 0
          ? 'سجّل إيصال الاستلام أولاً'
          : noRematch
            ? noRematch.error
            : next === 'approve' && approveOff
              ? refusal?.error ?? null
              : null;
    return (
      <div className="flex w-full flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {s.draft ? (
            <Button size="sm" variant={kind('assemble')} disabled={busy === s.id} onClick={() => setAssembleFor(s)}>
              تجميع
            </Button>
          ) : (
            <>
              <Button size="sm" variant={kind('receipt')} onClick={() => setReceiptFor(s)}>
                إيصال استلام
              </Button>
              <Button
                size="sm"
                variant={kind('match')}
                disabled={matchOff}
                onClick={() =>
                  act(s.id, 'تمت المطابقة', () => apiJson(`/api/finance/statements/${s.id}/match`, { method: 'POST' }))
                }
              >
                مطابقة
              </Button>
              {needsWhy && (
                <Button size="sm" variant={kind('explain')} onClick={() => setExplainFor(s)}>
                  تفسير الفرق
                </Button>
              )}
              {mayApprove && (
                <Button size="sm" variant={kind('approve')} disabled={approveOff} onClick={() => void approve(s)}>
                  اعتماد
                </Button>
              )}
            </>
          )}
          {/* The one that takes a thing back: last, and quiet until it is looked for. */}
          <Button
            size="sm"
            variant="quiet"
            disabled={busy === s.id}
            onClick={() => void undoImport(s)}
            className="ms-auto text-[var(--sys-destructive)]"
          >
            {s.draft ? 'حذف المسوّدة' : 'إلغاء الاستيراد'}
          </Button>
        </div>
        {why && <p className="text-note text-[var(--sys-muted-foreground)]">{why}</p>}
      </div>
    );
  }

  return (
    <PageShell title={routeLabel('/finance/collection')} width="wide">
      {pointsToManual && (
        <Card plain padding="sm" className="text-note text-[var(--sys-muted-foreground)]">
          <p>
          لا كشف عند الشركة أو المندوب؟ لا حاجة لاستيراد شيء: سجّل التسليم والتحصيل يدوياً من{' '}
          <Link href="/finance/matching?mode=manual" className="font-medium text-[var(--sys-primary)] hover:underline">
            المطابقة ← يدوي — بلا كشف
          </Link>
          . وللطلبات التي سلّمها المندوب وتريد اعتمادها في كشف واحد: «مطابق يدوي» هناك، ثم «تجميع» هنا.
          </p>
        </Card>
      )}

      <ImportCard
        providers={providers}
        busy={importing}
        error={error}
        onImport={async (payload) => {
          setImporting(true);
          setError(null);
          setDone(null);
          try {
            const res = await apiJson<ImportedStatement>('/api/finance/statements', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            setDone(importedSentence(res));
            // The new statement is the newest: page one (it shows there unless the reader's choices leave it out).
            list.goTo(1);
            return true;
          } catch (e) {
            setError(e instanceof Error ? e.message : 'تعذر الاستيراد');
            return false;
          } finally {
            setImporting(false);
          }
        }}
      />

      {error && <p className="text-sm text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg p-3">{error}</p>}
      {done && <p className="text-sm text-[var(--sys-success)] bg-[var(--sys-success-soft)] border border-[var(--sys-success)]/30 rounded-lg p-3">{done}</p>}

      {/*
        FIND A STATEMENT BY ITS NUMBER, ITS STATE OR THE DAY IT CAME.
        The list used to be the newest hundred and nothing else: an older statement could not be reached and a clerk holding
        «SH-2026-0412» had nowhere to type it. The box is drawn once the store has any statement at all (or a choice is made),
        so a store that has imported nothing sees the same empty screen as before.
      */}
      {(chosenCount > 0 || (rows?.length ?? 0) > 0 || list.pagination.total > 0) && (
        <div className="space-y-3">
          <ListToolbar
            search={term}
            onSearch={setTerm}
            placeholder="ابحث برقم الكشف أو اسم الملف…"
            searchDir="ltr"
            filters={[
              {
                key: 'status',
                label: 'الحالة',
                value: statusChoice,
                options: STATUS_CHOICES,
                onChange: setStatusChoice,
              } satisfies ToolbarFilter,
            ]}
            activeCount={chosenCount}
            onReset={() => {
              setTerm('');
              setStatusChoice('all');
              setDays(NO_DAYS);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-note font-medium text-[var(--sys-foreground)]">تاريخ الاستيراد</span>
            <DateRange value={days} onChange={setDays} label="كل المدة" />
          </div>
        </div>
      )}

      {!rows ? (
        <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
          <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
        </div>
      ) : rows.length === 0 && chosenCount > 0 ? (
        <EmptyState
          icon={RiFileExcel2Line}
          title="لا كشف بهذا الاختيار."
          why="غيّر كلمة البحث أو الحالة أو المدة، أو اضغط «إعادة تعيين» لترى كل الكشوف."
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={RiFileExcel2Line}
          title="لا توجد كشوف مستوردة بعد."
          why="لم تُستورد أوراق التحصيل بعد. استورد كشف شركة الشحن ليبدأ مطابقة ما حُصّل بما استُحق."
        />
      ) : (
        <Card plain className="overflow-hidden">
          {/* Seven columns of money on a 375px screen. The same
              definition draws the table a finance clerk reads at a desk
              and the card somebody checks on the way to the courier —
              led by the statement's reference and its state. */}
          <Rows
            rows={rows}
            keyOf={(s) => s.id}
            alert={(s) => (s.gap.needsExplanation && !s.gap.explained) || s.gap.unconvertible > 0}
            columns={[
              {
                key: 'ref',
                label: 'الكشف',
                primary: true,
                render: (s) => (
                  <>
                    <span className="font-medium text-[var(--sys-heading)]" dir="ltr">{s.reference}</span>
                    <span className="block text-note text-[var(--sys-muted)]" dir="ltr">{s.fileName}</span>
                  </>
                ),
              },
              {
                key: 'date',
                label: 'التاريخ',
                render: (s) => (
                  <>
                    <span className="tabular-nums" title={arDateTime(s.createdAt)}>{arDate(s.createdAt)}</span>
                    <span className="block text-note text-[var(--sys-muted)]">استُورد</span>
                    {(s.periodFrom || s.periodTo) && (
                      <span className="block text-note text-[var(--sys-muted)] tabular-nums">
                        عن {s.periodFrom ? arDate(s.periodFrom) : '…'} ← {s.periodTo ? arDate(s.periodTo) : '…'}
                      </span>
                    )}
                  </>
                ),
              },
              {
                key: 'state',
                label: 'الحالة',
                primary: true,
                render: (s) => (
                  <span className={`text-note px-2 py-1 rounded-sm border ${STATUS_STYLE[s.status] ?? ''}`}>
                    {s.draft ? 'مسوّدة' : STATUS_AR[s.status] ?? s.status}
                  </span>
                ),
              },
              {
                key: 'claimed',
                label: 'أقرّت الشركة',
                align: 'end',
                render: (s) => <Money value={s.gap.claimed} currency={s.currencyCode} />,
              },
              {
                key: 'received',
                label: 'وصل فعلاً',
                align: 'end',
                render: (s) => (
                  <>
                    <Money value={s.gap.received} currency={s.currencyCode} />
                    {s.gap.unconvertible > 0 && (
                      <span className="block text-note text-[var(--sys-warning)]">
                        عدا <span className="tabular-nums">{s.gap.unconvertible}</span> إيصالاً بعملة أخرى بلا سعر صرف
                      </span>
                    )}
                  </>
                ),
              },
              {
                key: 'gap',
                label: 'الفرق',
                align: 'end',
                render: (s) => (
                  <span className={s.gap.gap === 0 ? '' : 'font-medium'}>
                    <Money
                      value={s.gap.gap}
                      currency={s.currencyCode}
                      tone={s.gap.gap === 0 ? undefined : 'lost'}
                    />
                    {s.gap.needsExplanation && !s.gap.explained && (
                      <RiAlertLine className="w-4 h-4 inline mr-1 align-[-2px]" />
                    )}
                  </span>
                ),
              },
              {
                key: 'counts',
                label: 'الأسطر',
                render: (s) => (
                  <span className="text-note text-[var(--sys-muted-foreground)] tabular-nums">
                    {s.counts.lines} سطر · {s.counts.receipts} إيصال · {s.counts.matches} مطابقة
                    {!isMatchingClosed(s) && (s.counts.openLines ?? 0) > 0 && ` · ${s.counts.openLines} بلا بتّ`}
                  </span>
                ),
              },
              {
                key: 'collected',
                label: 'ما وصل، ومن أين',
                wide: true,
                render: (s) =>
                  s.receipts.length === 0 ? (
                    isApproved(s) && s.erpMode ? (
                      /* 2/1/2027: approved with no receipt — the ERP says how it was received; here is only where to look (no figure, no wallet). */
                      <span className="text-note text-[var(--sys-muted-foreground)]">
                        الاستلام بيتسجّل بالإدارة العامة
                        {s.erpUrl && (
                          <>
                            {' — '}
                            <a href={s.erpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[var(--sys-primary)] hover:underline md:min-h-0">افتحها</a>
                          </>
                        )}
                      </span>
                    ) : (
                      <span className="text-note text-[var(--sys-muted)]">—</span>
                    )
                  ) : (
                    /*
                      WHAT WAS COLLECTED, ONE LINE EACH, AND ITS PAPER.
                      The column used to be a count. «٣ إيصال» cannot be
                      checked by anybody, and a proof uploaded against one of
                      the three had nowhere to be opened — which would have
                      made the upload a write-only feature.
                    */
                    <>
                    <ul className="space-y-1">
                      {s.receipts.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center gap-1.5 text-note">
                          <Money value={r.amount} currency={r.currencyCode} />
                          <span className="text-[var(--sys-muted-foreground)]">{r.wallet}</span>
                          {r.proof ? (
                            <a
                              href={`/api/finance/statements/${s.id}/receipts/${r.id}/proof`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={r.proof.name}
                              className="inline-flex min-h-11 items-center gap-1 text-[var(--sys-primary)] hover:underline md:min-h-0"
                            >
                              <RiAttachmentLine className="h-4 w-4 shrink-0" aria-hidden />
                              إثبات
                            </a>
                          ) : (
                            /* Said out loud: a collection with no paper is
                               the thing this feature exists to make visible,
                               so it is not left as an absence. */
                            <span className="text-[var(--sys-warning)]">بلا إثبات</span>
                          )}
                          {/* Until «اعتماد» the paper can be changed and a wrong receipt taken back; after it, neither. */}
                          {!isApproved(s) && (
                            <>
                              <label className="inline-flex min-h-11 items-center text-[var(--sys-primary)] hover:underline md:min-h-0">
                                غيّر الإثبات
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,application/pdf"
                                  className="sr-only"
                                  onChange={(e) => {
                                    const picked = e.target.files?.[0];
                                    e.target.value = '';
                                    void changeProof(s, r, picked);
                                  }}
                                />
                              </label>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                disabled={busy === s.id}
                                onClick={() => void removeReceipt(s, r)}
                              >
                                احذف الإيصال
                              </Button>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                    {isApproved(s) && (
                      <p className="mt-1 text-note text-[var(--sys-muted-foreground)]">
                        {isMatchingClosed(s) ? STATEMENT_CLOSED_SENTENCE : 'المصاري دخلت المحفظة — المطابقة لسا مفتوحة'}
                      </p>
                    )}
                    </>
                  ),
              },
            ]}
            actions={(s) => {
              /**
               * The one thing this row decides: may it be approved yet — asked
               * of lib/settlement-gates, the same function the server answers
               * with, so the greyed button carries the server's own sentence
               * instead of a second copy of the rule that can drift from it.
               */
              const refusal = approvalRefusal({
                status: s.status,
                approvedAt: s.approvedAt,
                receipts: s.counts.receipts,
                matches: s.counts.matches,
                gap: s.gap,
                explanation: s.gap.explained ? 'explained' : null,
              });
              const noRematch = rematchRefusal(s);
              // The money is in and a line is still a question: the matching is open, and «إغلاق المطابقة» settles it.
              if (isApproved(s) && !isMatchingClosed(s)) return openMatchingActions(s);
              return isApproved(s) ? (
                <span className="text-note text-[var(--sys-success)] inline-flex items-center gap-1" title={STATEMENT_CLOSED_SENTENCE}>
                  <RiCheckboxCircleLine className="w-4 h-4" /> معتمد
                </span>
              ) : phone ? (
                actionsOnPhone(s, refusal, noRematch)
              ) : (
                <span className="flex flex-wrap gap-3 justify-end">
                  {/* This branch is the unapproved one — an approved row draws «معتمد» above and has no button. */}
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busy === s.id}
                    onClick={() => void undoImport(s)}
                  >
                    {s.draft ? 'حذف المسوّدة' : 'إلغاء الاستيراد'}
                  </Button>
                  {s.draft && (
                    <Button
                      variant="quiet"
                      size="sm"
                      disabled={busy === s.id}
                      onClick={() => setAssembleFor(s)}
                      className="text-[var(--sys-success)]"
                    >
                      تجميع
                    </Button>
                  )}
                  {!s.draft && (
                    <>
                      <Button variant="quiet" size="sm" onClick={() => setReceiptFor(s)} className="text-[var(--sys-primary)]">
                        إيصال استلام
                      </Button>
                      <Button
                        variant="quiet"
                        size="sm"
                        disabled={s.counts.receipts === 0 || !!noRematch || busy === s.id}
                        title={noRematch?.error ?? (s.counts.receipts === 0 ? 'سجّل إيصال الاستلام أولاً' : 'شغّل المطابقة')}
                        onClick={() => void
                          act(s.id, 'تمت المطابقة', () =>
                            apiJson(`/api/finance/statements/${s.id}/match`, { method: 'POST' })
                          )
                        }
                        className="text-[var(--sys-primary)]"
                      >
                        مطابقة
                      </Button>
                      {/* The same statement, opened in the matching screen — its lines and queues — without searching for it there. */}
                      {mayOpenMatching && (
                        <Link
                          href={`/finance/matching?statement=${encodeURIComponent(s.id)}`}
                          className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-[var(--sys-primary)] hover:underline md:min-h-0"
                        >
                          افتح بالمطابقة
                        </Link>
                      )}
                      {s.gap.needsExplanation && !s.gap.explained && (
                        <Button variant="quiet" size="sm" onClick={() => setExplainFor(s)} className="text-[var(--sys-warning)]">
                          تفسير الفرق
                        </Button>
                      )}
                      {mayApprove && (
                        <Button
                          variant="quiet"
                          size="sm"
                          disabled={!!refusal || busy === s.id}
                          title={refusal?.error ?? 'اعتماد الكشف — عندها تُسجَّل حركة المحفظة'}
                          onClick={() => void approve(s)}
                          className="text-[var(--sys-success)]"
                        >
                          اعتماد
                        </Button>
                      )}
                    </>
                  )}
                </span>
              );
            }}
            empty={
              <EmptyState
                title="لا كشوفَ في هذه الفترة"
                why="الكشف يصل من شركة الشحن ويُرفع من الزرّ أعلاه. بلا كشفٍ لا مطابقةَ ولا اعتماد، والمال المحصَّل يبقى خارج المحافظ."
              />
            }
          />
          {list.pagination.totalPages > 1 && (
            <div className="border-t border-[var(--sys-border)] p-3">
              <Pager
                page={list.pagination.page}
                totalPages={list.pagination.totalPages}
                total={list.pagination.total}
                shown={rows.length}
                noun="كشف"
                loading={list.loading}
                onPage={list.goTo}
              />
            </div>
          )}
        </Card>
      )}

      {receiptFor && (
        <ReceiptDialog
          statement={receiptFor}
          wallets={wallets}
          onClose={() => setReceiptFor(null)}
          onSaved={async (message) => {
            setReceiptFor(null);
            setDone(message);
            await load();
          }}
        />
      )}

      {assembleFor && (
        <AssembleStatementDialog
          statement={assembleFor}
          onClose={() => setAssembleFor(null)}
          onSaved={async (message) => {
            setAssembleFor(null);
            setDone(message);
            await load();
          }}
        />
      )}

      {/* The money road goes on from here: «المطابقة». */}
      <NextStepButton />

      {doubleFor && (
        <PossibleDoubleDialog
          statement={doubleFor.statement}
          sentence={doubleFor.sentence}
          rows={doubleFor.rows}
          busy={busy === doubleFor.statement.id}
          onClose={() => setDoubleFor(null)}
          onConfirm={() => void approve(doubleFor.statement, true, doubleFor.people)}
          // The reversal is a cash-box act: the button is drawn only for who holds that key as well.
          onReverse={userCan(currentUser, 'finance.cashbox') ? () => void approve(doubleFor.statement, doubleFor.rows.map((r) => r.id), doubleFor.people) : undefined}
        />
      )}

      {namingFor && (
        <ShortfallPeopleDialog
          sentence={namingFor.sentence}
          lines={namingFor.lines}
          candidates={namingFor.candidates}
          busy={busy === namingFor.statement.id}
          onClose={() => setNamingFor(null)}
          onConfirm={(people) => void approve(namingFor.statement, namingFor.confirmed, people, namingFor.mode)}
        />
      )}

      {explainFor && (
        <ExplainDialog
          statement={explainFor}
          onClose={() => setExplainFor(null)}
          onSaved={async () => {
            setExplainFor(null);
            setDone('سُجِّل تفسير الفرق');
            await load();
          }}
        />
      )}
    </PageShell>
  );
}

function ImportCard({
  providers,
  busy,
  error,
  onImport,
}: {
  providers: { id: string; name: string }[];
  busy: boolean;
  /** The screen's last error: on a phone the sheet shows it too, because the page copy is behind the scrim. */
  error: string | null;
  onImport: (payload: {
    deliveryProviderId: string;
    reference: string;
    fileName: string;
    content: string;
    encoding: 'text' | 'base64';
  }) => Promise<boolean>;
}) {
  const [providerId, setProviderId] = useState('');
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<{ name: string; content: string; encoding: 'text' | 'base64' } | null>(null);
  // On a phone the four fields are a sheet that opens from one button: most visits to this screen are to look at the
  // statements and press the next step on one, not to upload, and the form stood in front of the first statement.
  const phone = useIsPhone();
  const [sheet, setSheet] = useState(false);
  // Whether the LAST press inside the sheet was refused: the refusal (a rejected file, a statement already imported)
  // is printed inside the sheet, where the person is looking, not only in the page behind the scrim.
  const [refused, setRefused] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerId || !file) return;
    const ok = await onImport({
      deliveryProviderId: providerId,
      reference,
      fileName: file.name,
      content: file.content,
      encoding: file.encoding,
    });
    setRefused(!ok);
    if (ok) {
      setReference('');
      setFile(null);
      setSheet(false);
    }
  };

  const pickFile = async (picked: File | undefined) => {
    if (!picked) return setFile(null);
    // A spreadsheet is binary: send its bytes, not a text reading of
    // them, or the hash and the parse both see something else.
    if (/\.xlsx?$/i.test(picked.name)) {
      const bytes = new Uint8Array(await picked.arrayBuffer());
      let binary = '';
      for (const b of bytes) binary += String.fromCharCode(b);
      setFile({ name: picked.name, content: btoa(binary), encoding: 'base64' });
    } else {
      setFile({ name: picked.name, content: await picked.text(), encoding: 'text' });
    }
  };

  const FILE_TYPES = '.csv,.xlsx,.xls,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  const form = (
    <form
      onSubmit={submit}
      className={
        phone
          ? 'grid gap-3'
          : 'grid gap-3 md:grid-cols-4 items-end'
      }
    >
      <label>
        <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">شركة الشحن</span>
        <select
          value={providerId}
          onChange={(e) => setProviderId(e.target.value)}
          required
          className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm bg-[var(--sys-card)]"
        >
          <option value="">اختر…</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      <label>
        <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">مرجع الكشف</span>
        <input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          required
          minLength={2}
          placeholder="ST-2026-09"
          className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
        />
      </label>

      {phone ? (
        /* The browser's own file button is 32px tall and cannot be restyled without a rule of its own; a label around a
           hidden input is the same picker with a 44px face, and the chosen file's name is printed under it. */
        <div>
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">ملف الكشف (Excel أو CSV)</span>
          <label className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 text-note font-medium text-[var(--sys-foreground)]">
            {file ? 'غيّر الملف' : 'اختر الملف'}
            <input
              type="file"
              accept={FILE_TYPES}
              className="sr-only"
              onChange={(e) => void pickFile(e.target.files?.[0])}
            />
          </label>
          <span className="mt-1 block break-words text-note text-[var(--sys-muted-foreground)]" dir="ltr">
            {file ? file.name : ''}
          </span>
        </div>
      ) : (
        <label>
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">ملف الكشف (Excel أو CSV)</span>
          <input
            type="file"
            accept={FILE_TYPES}
            onChange={(e) => void pickFile(e.target.files?.[0])}
            className="w-full text-note file:h-8 file:px-3 file:rounded-md file:border-0 file:bg-[var(--sys-surface)] file:text-[var(--sys-foreground)] file:ml-2"
          />
        </label>
      )}

      <Button
        type="submit"
        variant="primary"
        disabled={busy || !file || !providerId}
      >
        {busy ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiUpload2Line className="w-4 h-4" />}
        استيراد
      </Button>
      {phone && refused && error && (
        <p role="alert" className="text-sm text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg p-3">
          {error}
        </p>
      )}
    </form>
  );

  if (!phone) return <Card padding="md">{form}</Card>;
  return (
    <>
      <Button
        className="w-full"
        onClick={() => {
          setRefused(false);
          setSheet(true);
        }}
      >
        <RiUpload2Line className="w-4 h-4" aria-hidden /> استيراد كشف
      </Button>
      <Modal isOpen={sheet} onClose={() => setSheet(false)} title="استيراد كشف" side="bottom">
        {form}
      </Modal>
    </>
  );
}

function ReceiptDialog({
  statement,
  wallets,
  onClose,
  onSaved,
}: {
  statement: StatementRow;
  wallets: { id: string; name: string; currencyCode: string }[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [walletId, setWalletId] = useState('');
  // S30b: the ERP wallets of the store, asked for only when the statement says its country is SHADOW or ON (OFF sends no extra request).
  const [erp, setErp] = useState<{ mode: 'SHADOW' | 'ON'; wallets: { id: string; name: string; currency: string }[] } | null>(null);
  const [erpWalletId, setErpWalletId] = useState('');
  useEffect(() => {
    if (!statement.erpMode) return;
    apiJson<{ mode?: string; wallets?: { id: string; name: string; currency: string }[] }>(`/api/finance/statements/${statement.id}/receipts`)
      .then((d) => {
        if (d.mode === 'SHADOW' || d.mode === 'ON') {
          setErp({ mode: d.mode, wallets: d.wallets ?? [] });
          if (d.mode === 'ON' && (d.wallets ?? []).length === 1) setErpWalletId((d.wallets ?? [])[0].id);
        }
      })
      .catch(() => undefined);
  }, [statement.id, statement.erpMode]);
  const onErp = erp?.mode === 'ON';
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * THE PAPER BEHIND THE COLLECTION — «حط رفع ملف صورة او ملف عشان اتحقق
   * من التحصيل».
   *
   * Held as base64 in state because that is how it is sent: in the same
   * body as the receipt, so the row and its paper are one transaction. A
   * separate upload call would allow a receipt saved with a proof that then
   * failed to arrive, which is the state this feature exists to prevent.
   *
   * `proofName` is the owner's own name for it. Empty means «keep the
   * file's own name», which the server decides — the browser does not
   * invent a fallback, or there would be two answers to one question.
   */
  const [proof, setProof] = useState<{ fileName: string; content: string; size: number } | null>(null);
  const [proofName, setProofName] = useState('');

  /**
   * ONE ID PER ATTEMPT, KEPT ACROSS RETRIES.
   *
   * Many receipts on one statement are normal — a courier pays part in
   * cash and part by transfer — so the server cannot tell a genuine second
   * payment from this form being submitted twice. This id is what tells
   * it: it survives a failed submit and a second press, so the retry lands
   * on the row the first attempt may already have written, and it is
   * renewed only after a receipt is actually saved.
   */
  const attemptId = useRef(crypto.randomUUID());

  const wallet = onErp ? undefined : wallets.find((w) => w.id === walletId);
  const needsRate = !!wallet && wallet.currencyCode !== statement.currencyCode;
  /*
   * WHAT THE RECEIPT IS WORTH IN THE STATEMENT'S CURRENCY, shown while it is typed.
   *
   * The same function the gap is worked out with (`receiptsInStatementCurrency`): the amount is in the wallet's
   * currency and the rate says how many of it one unit of the statement's currency buys, so going back divides.
   * Said before saving, because a rate typed upside down is the one mistake that looks right until the gap appears.
   */
  const converted =
    needsRate && wallet && Number(amount) > 0 && Number(rate) > 0
      ? receiptsInStatementCurrency(
          [{ amount: Number(amount), currencyCode: wallet.currencyCode, exchangeRate: Number(rate) }],
          statement.currencyCode,
          minorUnitFor(statement.currencyCode) ?? 2
        ).received
      : null;

  return (
    <Modal isOpen onClose={onClose} title={`إيصال استلام — ${statement.reference}`}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError(null);
          try {
            await apiJson(`/api/finance/statements/${statement.id}/receipts`, {
              method: 'POST',
              body: JSON.stringify({
                receiptId: attemptId.current,
                ...(onErp ? {} : { walletId }),
                ...(erp && erpWalletId ? { erpWalletId } : {}),
                amount: Number(amount),
                ...(needsRate && rate ? { exchangeRate: Number(rate) } : {}),
                ...(note.trim() ? { note: note.trim() } : {}),
                ...(proof
                  ? {
                      proof: {
                        fileName: proof.fileName,
                        content: proof.content,
                        ...(proofName.trim() ? { name: proofName.trim() } : {}),
                      },
                    }
                  : {}),
              }),
            });
            onSaved('سُجِّل إيصال الاستلام — لم تتحرك المحفظة بعد، الحركة تُكتب عند الاعتماد');
          } catch (err) {
            setError(err instanceof Error ? err.message : 'تعذر الحفظ');
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-3"
      >
        <Card plain padding="sm" className="text-note text-[var(--sys-muted-foreground)]">
          أقرّت الشركة <Money value={statement.gap.claimed} currency={statement.currencyCode} /> ووصل حتى الآن <Money value={statement.gap.received} currency={statement.currencyCode} />.
          يمكن تسجيل أكثر من إيصال لنفس الكشف (نقد + حوالة).
        </Card>

        {!onErp && (
        <label className="block">
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">المحفظة التي وصل إليها المبلغ</span>
          <select
            value={walletId}
            onChange={(e) => setWalletId(e.target.value)}
            required
            className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm bg-[var(--sys-card)]"
          >
            <option value="">اختر…</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>{w.name} — {w.currencyCode}</option>
            ))}
          </select>
        </label>
        )}
        {erp && (
          <Select
            label={onErp ? 'محفظة الإدارة العامة التي وصل إليها المبلغ' : 'محفظة الإدارة العامة (اختياري — ليوصل الاعتماد للإدارة العامة)'}
            value={erpWalletId}
            onChange={(e) => setErpWalletId(e.target.value)}
            required={onErp}
          >
            <option value="">اختر…</option>
            {erp.wallets.map((w) => (
              <option key={w.id} value={w.id}>{w.name} — {w.currency}</option>
            ))}
          </Select>
        )}

        <label className="block">
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">المبلغ الواصل</span>
          <input
            onWheel={blurOnWheel}
            type="number"
            step="0.001"
            min="0.001"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
            dir="ltr"
          />
        </label>

        {needsRate && (
          <label className="block">
            <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">
              سعر الصرف ({statement.currencyCode} → {wallet?.currencyCode})
            </span>
            <input
              onWheel={blurOnWheel}
              type="number"
              step="0.000001"
              min="0.000001"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              required
              className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
              dir="ltr"
            />
            {converted !== null && (
              <span className="mt-1 block text-note text-[var(--sys-muted-foreground)]">
                يساوي <Money value={converted} currency={statement.currencyCode} /> بعملة الكشف
              </span>
            )}
          </label>
        )}

        <label className="block">
          <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">ملاحظة (اختيارية)</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
          />
        </label>

        {/*
          THE PROOF. Offered, not demanded — a cash handover in a doorway has
          no paper, and a required field here would stand between somebody
          and recording money that has already arrived.

          The size is checked in the browser as well as on the server, and
          not because the server's check is in doubt: a 9 MB phone photo
          refused after a 12 MB upload is a refusal that cost the person
          their time, on a connection that is often a phone's.
        */}
        <Card plain padding="sm" className="space-y-2">
          <label className="block">
            <span className="mb-1 block text-note font-medium text-[var(--sys-foreground)]">
              إثبات التحصيل (اختياري) — صورة الإيصال أو ملف PDF للحوالة
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={async (e) => {
                const picked = e.target.files?.[0];
                setError(null);
                if (!picked) return setProof(null);
                if (picked.size > MAX_PROOF_MB * 1024 * 1024) {
                  setProof(null);
                  e.target.value = '';
                  setError(`حجم الملف ${Math.round(picked.size / 1024 / 1024)} ميجابايت — الحد ${MAX_PROOF_MB}`);
                  return;
                }
                // Chunked (see `fileToBase64`) — the same trap the statement importer walked into.
                setProof({ fileName: picked.name, content: await fileToBase64(picked), size: picked.size });
              }}
              className="w-full text-note file:h-8 file:px-3 file:rounded-md file:border-0 file:bg-[var(--sys-surface)] file:text-[var(--sys-foreground)] file:ml-2"
            />
          </label>

          {proof && (
            <label className="block">
              <span className="mb-1 block text-note font-medium text-[var(--sys-foreground)]">
                سمِّ الإثبات (اختياري)
              </span>
              <input
                value={proofName}
                onChange={(e) => setProofName(e.target.value)}
                placeholder={proof.fileName}
                maxLength={120}
                className="w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] text-sm"
              />
              <span className="mt-1 block text-note text-[var(--sys-muted-foreground)]">
                اتركه فارغاً ليبقى باسم الملف. الامتداد يُضبط من محتوى الملف نفسه.
              </span>
            </label>
          )}
        </Card>

        {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}

        <div className="flex gap-2 justify-end pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={saving}
          >
            {saving ? 'جارٍ الحفظ…' : 'حفظ الإيصال'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * THE SAME MONEY MAY ALREADY BE IN THE WALLET.
 * The server found hand-entered rows with the same amount in the receipt's wallet. They are listed with who
 * wrote them and when. «اعكس اليدوي واعتمد» says they are the same money — the approval reverses them itself and
 * writes the statement's movement in one go; «اعتمد هيك» says they are other money and keeps both. Nothing here
 * answers by itself.
 */
function PossibleDoubleDialog({
  statement,
  sentence,
  rows,
  busy,
  onClose,
  onConfirm,
  onReverse,
}: {
  statement: StatementRow;
  sentence: string;
  rows: HandRow[];
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Absent when the person does not hold the cash-box key the reversal asks for. */
  onReverse?: () => void;
}) {
  return (
    <Modal isOpen onClose={onClose} title={`حركة يدوية بنفس المبلغ — ${statement.reference}`}>
      <div className="space-y-3">
        <p className="text-sm text-[var(--sys-foreground)]">{sentence}</p>
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Card plain padding="sm" className="text-note space-y-1">
              <p className="text-[var(--sys-foreground)]">
                <Money value={r.amount} currency={r.currencyCode} /> — {r.wallet}
              </p>
              <p className="text-[var(--sys-muted-foreground)]">
                {arDateTime(r.date)} · {r.party} · {r.note}
                {r.by ? ` · ${r.by}` : ''}
              </p>
              </Card>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            رجوع
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            variant={onReverse ? 'secondary' : 'primary'}
          >
            اعتمد هيك
          </Button>
          {onReverse && (
            <Button
              type="button"
              variant="primary"
              disabled={busy}
              onClick={onReverse}
            >
              اعكس اليدوي واعتمد
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function ExplainDialog({
  statement,
  onClose,
  onSaved,
}: {
  statement: StatementRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <Modal isOpen onClose={onClose} title={`تفسير الفرق — ${statement.reference}`}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError(null);
          try {
            await apiJson(`/api/finance/statements/${statement.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ gapExplanation: text.trim() }),
            });
            onSaved();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'تعذر الحفظ');
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-3"
      >
        <p className="text-sm text-[var(--sys-foreground)]">
          الفرق بين ما أقرّته الشركة وما وصل: <b className="tabular-nums text-[var(--sys-destructive)]">{statement.gap.gap}</b>{' '}
          {statement.currencyCode}. اكتب سبب الفرق — بدونه لا يُعتمد الكشف.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
          minLength={5}
          rows={3}
          className="w-full p-3 rounded-lg border border-[var(--sys-border-input)] text-sm"
          placeholder="مثال: خصمت الشركة رسوم إرجاع شحنتين"
        />
        {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={saving}
          >
            حفظ التفسير
          </Button>
        </div>
      </form>
    </Modal>
  );
}
