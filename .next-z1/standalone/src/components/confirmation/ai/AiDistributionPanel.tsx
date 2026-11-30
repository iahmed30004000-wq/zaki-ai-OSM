'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { useConfirm } from '@/components/ui/Confirm';
import { OrderRef } from '@/components/orders/OrderRef';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { apiJson } from '@/lib/api-client';
import { arDateShort } from '@/lib/format';
import type { AiView, AiViewRow } from '@/lib/confirmation-center/ai-view';

/**
 * «التوزيع» · THE AI CARD (stage 7). Self-contained: «التوزيع» mounts `<AiDistributionPanel />` and nothing else; it reads and acts on the current store through
 * its own two doors.
 *
 *   · whether the mode is on, in the server's words;
 *   · «اسأل الذكاء» → suggestions: order, agent, bucket, time, discount, reason;
 *   · «نفّذ الاقتراح» on each, and «خلّي الذكاء يوزّع» for the ready ones ON THIS SCREEN, after a confirm — it sends their ids and nothing else;
 *   · folded: what the AI reads and may never break, and the decision log.
 *
 * The screen decides nothing: what may be pressed and why come from the server, and a door that refuses (403) leaves the card out.
 */

export interface AiDistributionAnswer {
  ai: AiView;
  canAsk: boolean;
  canApply: boolean;
}

const DOOR = '/api/confirmation/ai-distribution';
const APPLY_DOOR = '/api/confirmation/ai-distribution/apply';
/** The model has 25 seconds; the screen waits longer than the server does. */
const ASK_WAIT_MS = 45_000;
/** «خلّي الذكاء يوزّع» hands the orders over one by one. */
const APPLY_WAIT_MS = 60_000;

const muted = 'text-note text-[var(--sys-muted-foreground)]';

function facts(row: AiViewRow): string {
  return [row.bucketAr, row.atAr ? `الساعة ${row.atAr}` : null, row.discountAr].filter(Boolean).join(' · ');
}

function Title({ row }: { row: AiViewRow }) {
  return (
    <p className="text-sm font-semibold text-[var(--sys-heading)] break-words">
      {row.orderId && row.orderNumber ? <OrderRef id={row.orderId} number={row.orderNumber} /> : 'بلا طلب'}
      {row.agentName ? <> ← {row.agentName}</> : null}
    </p>
  );
}

export function AiDistributionPanel() {
  const confirm = useConfirm();
  const [state, setState] = useState<AiDistributionAnswer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await apiJson<AiDistributionAnswer>(DOOR));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'تعذّر تحميل الوضع الذكي');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!state) return loadError ? <LoadFailed message={loadError} onRetry={() => void load()} /> : null;

  const { ai, canAsk, canApply } = state;
  const ready = ai.suggestions.filter((s) => s.ready);

  const act = async (url: string, init: RequestInit & { timeoutMs: number }) => {
    setBusy(true);
    setMessage(null);
    try {
      const answer = await apiJson<{ messageAr: string; ai: AiView }>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, ...init });
      setState((was) => (was ? { ...was, ai: answer.ai } : was));
      setMessage(answer.messageAr);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'ما زبطت العملية');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const ask = () => act(DOOR, { timeoutMs: ASK_WAIT_MS });
  const apply = (ids: string[]) => act(APPLY_DOOR, { timeoutMs: APPLY_WAIT_MS, body: JSON.stringify({ ids }) });
  const applyAll = async () => {
    const ids = ready.map((s) => s.id);
    const yes = await confirm({
      title: 'خلّي الذكاء يوزّع؟',
      body: `رح تتنفّذ ${ids.length} اقتراحات من اللي قدامك. كل واحد بينفحص على الحدود قبل ما يتحرّك طلبه.`,
      confirmLabel: 'وزّع',
    });
    if (yes) await apply(ids);
  };

  return (
    <Card>
      <CardHeader title="الوضع الذكي" subtitle={ai.lineAr} />
      <CardContent className="space-y-3">
        {ai.aiOn && canAsk && (
          <div className="flex flex-col sm:flex-row gap-2">
            <Button size="lg" variant="primary" disabled={busy} onClick={ask}>
              اسأل الذكاء
            </Button>
            {canApply && ready.length > 1 && (
              <Button size="lg" variant="secondary" disabled={busy} onClick={applyAll}>
                خلّي الذكاء يوزّع ({ready.length})
              </Button>
            )}
          </div>
        )}
        {message && (
          <p role="status" className="text-sm text-[var(--sys-foreground)]">
            {message}
          </p>
        )}

        {ai.suggestions.length > 0 && (
          <ul className="space-y-2">
            {ai.suggestions.map((row) => (
              <li key={row.id} className="rounded-lg border border-[var(--sys-border)] p-3 space-y-2">
                <Title row={row} />
                <p className={muted}>{facts(row)}</p>
                {row.reason && <p className="text-sm text-[var(--sys-foreground)] break-words">ليش: {row.reason}</p>}
                {canApply &&
                  (row.ready ? (
                    <Button size="lg" variant="secondary" disabled={busy} onClick={() => apply([row.id])}>
                      نفّذ الاقتراح
                    </Button>
                  ) : (
                    <p className={muted}>بينفتح التنفيذ الساعة {row.atAr}</p>
                  ))}
              </li>
            ))}
          </ul>
        )}

        <details>
          <summary className="cursor-pointer min-h-11 flex items-center text-sm text-[var(--sys-foreground)]">شو بيقرا الذكاء وشو ما بيقدر يكسر</summary>
          <p className={`${muted} mt-1 font-semibold`}>بيقرا:</p>
          <ul className={`${muted} space-y-1`}>
            {ai.reads.map((line) => (
              <li key={line}>• {line}</li>
            ))}
          </ul>
          <p className={`${muted} mt-2 font-semibold`}>ما بيقدر يكسر:</p>
          <ul className={`${muted} space-y-1`}>
            {ai.neverBreaks.map((line) => (
              <li key={line}>• {line}</li>
            ))}
          </ul>
        </details>

        <details>
          <summary className="cursor-pointer min-h-11 flex items-center text-sm text-[var(--sys-foreground)]">سجل قرارات الذكاء ({ai.log.length})</summary>
          {ai.log.length === 0 ? (
            <p className={muted}>ولا قرار لسا.</p>
          ) : (
            <ul className="space-y-2 mt-1">
              {ai.log.map((row) => (
                <li key={row.id} className="border-b border-[var(--sys-border)] pb-2 space-y-1">
                  <Title row={row} />
                  <p className={muted}>
                    <bdi>{arDateShort(row.createdAt)}</bdi>
                    {' · '}
                    {row.statusAr}
                    {row.whyAr ? `: ${row.whyAr}` : ''}
                    {row.decidedByName && row.status === 'APPLIED' ? ` · كبسها ${row.decidedByName}` : ''}
                  </p>
                  {facts(row) && <p className={muted}>{facts(row)}</p>}
                  {row.reason && <p className={`${muted} break-words`}>ليش: {row.reason}</p>}
                </li>
              ))}
            </ul>
          )}
        </details>
      </CardContent>
    </Card>
  );
}
