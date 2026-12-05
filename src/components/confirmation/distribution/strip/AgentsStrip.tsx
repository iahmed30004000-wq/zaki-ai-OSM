'use client';

import React, { useCallback, useState } from 'react';
import clsx from 'clsx';
import { RiPhoneLine, RiSmartphoneLine } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { Card } from '@/components/ui/Card';
import { LoadFailed } from '@/components/ui/LoadFailed';
import type { PullBucket } from '@/lib/confirmation-center/settings-model';
import type { AgentStatusKind, NextPullReason, StripAgent, StripResponse } from './types';

/**
 * «الموظفات» — THE AGENTS STRIP OF THE DISTRIBUTION SCREEN: one card per agent, swiped sideways on the phone (scroll-snap, one card in view, the next peeking),
 * a row on the desk. It draws what `/api/confirmation/distribution/agents` answers and decides nothing: the status, the next pull and the figures are the server's.
 * A press on a card calls `onSelectAgent(id)` — the list filters by her; a second press on the same card calls it with null.
 *
 * The rate is confirmed ÷ pulled and the card says so. Without `team.monitor` the server sends no figures and the card has none.
 */

export interface AgentsStripProps {
  onSelectAgent: (agentId: string | null) => void;
  selectedAgentId?: string | null;
}

const BUCKET_AR: Record<PullBucket, string> = {
  NEW: 'الجديد',
  DEFERRED_DUE: 'المؤجل المستحق',
  NO_ANSWER_DUE: 'لا رد المستحق',
  WINBACK: 'الاسترجاع',
  NO_ANSWER_EARLY: 'لا رد قبل موعده',
};

const REASON_AR: Record<NextPullReason, string> = {
  FORCED_HOUR: 'ساعتها الإجبارية',
  PULL_ORDER: 'بترتيب السحب',
  ALONE: 'هي لحالها',
  EVERYBODY_FORCED: 'كل الموظفات بساعة إجبارية',
  NEW_INTERRUPTS: 'الجديد بيقطع ساعتها',
  TODAYS_ORDER: 'بالترتيب المعتاد',
};

export function statusText(kind: AgentStatusKind, until: string | null): string {
  switch (kind) {
    case 'FORCED_NO_ANSWER':
      return until ? `إجباري «لا رد» لحد ${until}` : 'إجباري «لا رد»';
    case 'FORCED_WINBACK':
      return until ? `إجباري استرجاع لحد ${until}` : 'إجباري استرجاع';
    case 'ON_NEW':
      return 'على الجديد';
    case 'ALONE_NEW_FIRST':
      return 'لحالها: الجديد أول';
    case 'OFF_DUTY':
      return 'خارج الدوام';
    default:
      return 'بالترتيب';
  }
}

const TONE: Record<AgentStatusKind, string> = {
  FORCED_NO_ANSWER: 'text-[var(--sys-warning)]',
  FORCED_WINBACK: 'text-[var(--sys-warning)]',
  ON_NEW: 'text-[var(--sys-primary)]',
  ALONE_NEW_FIRST: 'text-[var(--sys-primary)]',
  BY_ORDER: 'text-[var(--sys-foreground)]',
  OFF_DUTY: 'text-[var(--sys-muted)]',
};

function Card1({ agent, selected, numbersShown, onPick }: { agent: StripAgent; selected: boolean; numbersShown: boolean; onPick: () => void }) {
  const n = agent.numbers;
  const formula = n ? `النسبة = المؤكَّد ${n.confirmed} ÷ المسحوب ${n.pulled}` : '';
  const status = statusText(agent.status.kind, agent.status.until);
  // Not the product Button: it wraps its children in an inline-flex ROW it owns, which turned the figures into one-word columns. A div with the button role keeps the card a stack.
  return (
    <Card plain className={clsx(selected && 'ring-2 ring-[var(--sys-primary)]', !agent.onDuty && 'opacity-70')}>
      <div
        role="button"
        tabIndex={0}
        onClick={onPick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPick();
          }
        }}
        aria-pressed={selected}
        aria-label={`${agent.name} — ${status}`}
        className={clsx('min-h-11 cursor-pointer flex flex-col items-stretch p-2 text-start leading-tight text-[var(--sys-foreground)]')}
      >
        <span className="flex items-center justify-between gap-2 min-w-0">
          <span className="font-medium truncate min-w-0">{agent.name}</span>
          <span
            className={clsx('inline-flex shrink-0 items-center gap-1 text-note leading-tight', agent.phonePaired ? 'text-[var(--sys-success)]' : 'text-[var(--sys-muted)]')}
            title={agent.phonePaired ? 'تلفونها مربوط بمساعد الاتصال' : 'تلفونها مش مربوط'}
          >
            {agent.phonePaired ? <RiSmartphoneLine size={16} aria-hidden /> : <RiPhoneLine size={16} aria-hidden />}
            {agent.phonePaired ? 'مربوط' : 'غير مربوط'}
          </span>
        </span>
        <span className={clsx('text-sm font-medium truncate leading-tight', TONE[agent.status.kind])}>{status}</span>
        {numbersShown && n && (
          <dl className="grid grid-cols-3 gap-x-1 text-note leading-tight m-0" title={formula}>
            <div className="min-w-0">
              <dt className="text-[var(--sys-muted)]">بإيدها</dt>
              <dd className="font-medium m-0">{`${n.inHand} من ${n.handLimit}`}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[var(--sys-muted)]">أكّدت</dt>
              <dd className="font-medium m-0">{n.confirmed}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[var(--sys-muted)]">نسبة التأكيد</dt>
              <dd className="font-medium m-0">{n.ratePercent === null ? '—' : `${n.ratePercent}%`}</dd>
            </div>
            {/* The formula stays in the title on every screen; the phone card is kept short, so the line itself shows from the small breakpoint up. */}
            <div className="col-span-3 hidden sm:block text-[var(--sys-muted)]">{formula}</div>
          </dl>
        )}
        <span className="text-note leading-tight text-[var(--sys-muted)] truncate">
          {agent.next
            ? `السحب الجاي: ${agent.next.bucket ? BUCKET_AR[agent.next.bucket] : 'حسب الترتيب المعتاد'} — ${REASON_AR[agent.next.reason]}`
            : agent.onDuty
              ? 'السحب الجاي: بإيد المشرف'
              : 'ما في سحب — خارج الدوام'}
        </span>
      </div>
    </Card>
  );
}

export function AgentsStrip({ onSelectAgent, selectedAgentId = null }: AgentsStripProps) {
  const [data, setData] = useState<StripResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiJson<StripResponse>('/api/confirmation/distribution/agents'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'ما قدرنا نحمّل الموظفات.');
    }
  }, []);
  useLiveRefresh(load, { everyMs: 60_000 });

  if (error && !data) return <LoadFailed message={error} onRetry={() => void load()} />;
  if (!data) return <p className="text-note text-[var(--sys-muted)]">جارٍ التحميل…</p>;
  if (data.agents.length === 0)
    return (
      <Card padding="md">
        <p className="text-note text-[var(--sys-muted)]">ما في موظفات تأكيد بهالمتجر.</p>
      </Card>
    );

  return (
    <section aria-label="الموظفات" dir="rtl">
      <ul className="flex gap-3 overflow-x-auto pb-2 list-none m-0" style={{ scrollSnapType: 'x mandatory' }}>
        {data.agents.map((agent) => (
          // Inline, not utilities: the stylesheet has a byte ceiling that only falls (quality-gates.test.ts), and one-off values would be new rules in it.
          <li key={agent.id} className="shrink-0" style={{ scrollSnapAlign: 'center', flexBasis: 'min(82%, 16rem)' }}>
            <Card1 agent={agent} numbersShown={data.numbersShown} selected={selectedAgentId === agent.id} onPick={() => onSelectAgent(selectedAgentId === agent.id ? null : agent.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
