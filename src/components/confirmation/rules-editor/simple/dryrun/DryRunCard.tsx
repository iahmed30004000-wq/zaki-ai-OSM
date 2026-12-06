'use client';

import React from 'react';
import { RiHistoryLine, RiLoader4Line, RiPlayLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { LoadFailed } from '@/components/ui/LoadFailed';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import type { EngineSnapshot } from '../state';
import { useDryRun } from './useDryRun';
import type { DryRunReady } from './types';
import { ARROW, COMPARED_AR, DRY_BUCKETS, IDLE_AR, NO_DIFFERENCE_AR, bucketAr, hourLabel, minutesWord, moveOf } from './words';

/**
 * «جرّب على أمس» (RE5a2) — the rules as edited (the draft, or the waiting change) replayed over YESTERDAY's real orders and shifts, next to the rules in force. It is drawn only when the editor's switch is ON
 * (the shell is) AND the engine's switch is ON, and only when there is something to compare: a draft that differs from what is saved, or a waiting change. Every number is the dry-run door's — computed by
 * the resolver itself — and the limits of the method are said under them in words. Read only: nothing here saves.
 */
/** Something to compare AND the engine on: a draft that differs from what is saved, or a waiting change. The mount asks this before it hands the shell a node, so no empty region is ever drawn. */
export const dryRunShows = (dirty: boolean, snapshot: EngineSnapshot | null): boolean => !!snapshot && snapshot.enabled && (dirty || !!snapshot.pending);

export function DryRunCard({ draft, dirty, snapshot }: { draft: EngineDocument | null; dirty: boolean; snapshot: EngineSnapshot | null }) {
  const comparing = dirty && draft ? draft : null;
  // What is compared changes → an old answer is dropped.
  const key = comparing ? JSON.stringify(comparing) : snapshot?.pending ? `pending:${snapshot.pending.effectiveAt}` : '';
  const { value, run } = useDryRun(comparing, key);
  if (!dryRunShows(dirty, snapshot)) return null;
  return (
    <section className="zre-dr" data-view="dry-run" aria-label="جرّب على أمس">
      <h3 className="zre-dr-title">
        <RiHistoryLine aria-hidden className="zre-dr-icon" />
        جرّب على أمس
      </h3>
      <Body value={value} run={run} what={comparing ? 'DRAFT' : 'PENDING'} />
    </section>
  );
}

function Body({ value, run, what }: { value: ReturnType<typeof useDryRun>['value']; run: () => void; what: 'DRAFT' | 'PENDING' }) {
  if (value.state === 'loading') return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التجربة…" role="status" />;
  if (value.state === 'failed') return <LoadFailed message={value.failure.messageAr} onRetry={run} />;
  if (value.state === 'idle')
    return (
      <>
        <p className="zre-dr-note">{IDLE_AR}</p>
        <Button size="sm" onClick={run} data-dry-run-press>
          <RiPlayLine aria-hidden className="h-4 w-4" />
          جرّب
        </Button>
        <p className="zre-dr-note" data-compared>بنقارن {COMPARED_AR[what]} بالقواعد الحالية.</p>
      </>
    );
  if (value.data.empty) return <Empty message={value.data.emptyAr} limits={value.data.limitsAr} run={run} />;
  return <Result r={value.data} run={run} />;
}

function Empty({ message, limits, run }: { message: string; limits: string[]; run: () => void }) {
  return (
    <>
      <p className="zre-dr-note" data-empty>{message}</p>
      <Limits limits={limits} />
      <Button size="sm" variant="secondary" onClick={run}>جرّب كمان مرة</Button>
    </>
  );
}

function Limits({ limits }: { limits: string[] }) {
  return (
    <ul className="zre-dr-limits" data-limits aria-label="حدود الطريقة">
      {limits.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function Delta({ a, b }: { a: number; b: number }) {
  const m = moveOf(a, b);
  return (
    <span className="zre-dr-delta" data-move={m}>
      {a} → {b} {ARROW[m]}
    </span>
  );
}

function Result({ r, run }: { r: DryRunReady; run: () => void }) {
  return (
    <>
      <p className="zre-dr-note" data-summary>
        {r.day} · {r.orders} طلب · {r.pulls} سحبة
      </p>
      {r.smallSampleAr && <p className="zre-dr-warn" role="status" data-small-sample>{r.smallSampleAr}</p>}
      {r.truncatedAr && <p className="zre-dr-warn" role="status" data-truncated>{r.truncatedAr}</p>}
      {r.differs ? (
        <ul className="zre-dr-heads" data-headlines>
          {r.sentencesAr.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="zre-dr-ok" data-no-difference>{NO_DIFFERENCE_AR}</p>
      )}
      {r.duplicates && (
        <p className="zre-dr-note" data-duplicates title={r.duplicates.limitsAr}>
          {r.duplicates.sentenceAr}
        </p>
      )}
      {/*
        A MATRIX, NOT A LIST.

        Hours against buckets, each cell «now → as edited»: read DOWN a column to see where a bucket gains or loses, ACROSS an hour to see what moved in it. A card per hour would scatter the same bucket over
        a dozen places and destroy the comparison. It scrolls sideways inside its own container on a phone; the page itself never does.
      */}
      <div className="zre-dr-scroll" tabIndex={0} role="region" aria-label="الجدول ساعة بساعة، بيتحرك أفقياً">
        <table className="zre-dr-table">
          <caption className="zre-dr-cap">القواعد الحالية → المعدّلة (عدد السحبات بالساعة، والانتظار فوق {r.thresholdMin} دقيقة)</caption>
          <thead>
            <tr>
              <th scope="col">الساعة</th>
              {DRY_BUCKETS.map((b) => (
                <th scope="col" key={b}>{bucketAr(b)}</th>
              ))}
              <th scope="col">انتظروا كتير</th>
              <th scope="col">سلة فاضية</th>
            </tr>
          </thead>
          <tbody>
            {r.hours.map((h) => (
              <tr key={h.hour} data-hour={h.hour}>
                <th scope="row" dir="ltr">{hourLabel(h.hour)}</th>
                {DRY_BUCKETS.map((b) => (
                  <td key={b}><Delta a={h.a.pulled[b]} b={h.b.pulled[b]} /></td>
                ))}
                <td><Delta a={h.a.waitedOver} b={h.b.waitedOver} /></td>
                <td><Delta a={DRY_BUCKETS.reduce((n, b) => n + h.a.dry[b], 0)} b={DRY_BUCKETS.reduce((n, b) => n + h.b.dry[b], 0)} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-total>
              <th scope="row">المجموع</th>
              {DRY_BUCKETS.map((b) => (
                <td key={b}><Delta a={r.a.pulled[b]} b={r.b.pulled[b]} /></td>
              ))}
              <td><Delta a={r.a.wait.over} b={r.b.wait.over} /></td>
              <td><Delta a={DRY_BUCKETS.reduce((n, b) => n + r.a.dry[b], 0)} b={DRY_BUCKETS.reduce((n, b) => n + r.b.dry[b], 0)} /></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="zre-dr-note" data-waits>
        الانتظار الوسيط {minutesWord(r.a.wait.medianMin)} → {minutesWord(r.b.wait.medianMin)} · أبطأ 10% {minutesWord(r.a.wait.p90Min)} → {minutesWord(r.b.wait.p90Min)}
      </p>
      <Limits limits={r.limitsAr} />
      <Button size="sm" variant="secondary" onClick={run}>جرّب كمان مرة</Button>
    </>
  );
}
