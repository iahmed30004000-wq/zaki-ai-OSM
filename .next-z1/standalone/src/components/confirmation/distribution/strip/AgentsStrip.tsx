'use client';

import React, { useCallback, useState } from 'react';
import clsx from 'clsx';
import { RiPhoneLine, RiSmartphoneLine } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { Button } from '@/components/ui/Button';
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
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={onPick}
      aria-pressed={selected}
      aria-label={`${agent.name} — ${statusText(agent.status.kind, agent.status.until)}`}
      className={clsx(
        'shrink-0 min-h-11 text-start flex-col gap-2',
        selected && 'ring-2 ring-[var(--sys-primary)]'
      )}
      // Inline, not utilities: the stylesheet has a byte ceiling that only falls (quality-gates.test.ts), and one-off values would be new rules in it.
      style={{
        scrollSnapAlign: 'center',
        flexBasis: 'min(82%, 16rem)',
        height: 'auto',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        whiteSpace: 'normal',
        padding: '0.75rem',
        opacity: agent.onDuty ? 1 : 0.7,
      }}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-medium truncate">{agent.name}</span>
        <span
          className={clsx('inline-flex items-center gap-1 text-note', agent.phonePaired ? 'text-[var(--sys-success)]' : 'text-[var(--sys-muted)]')}
          title={agent.phonePaired ? 'تلفونها مربوط بمساعد الاتصال' : 'تلفونها مش مربوط'}
        >
          {agent.phonePaired ? <RiSmartphoneLine size={16} aria-hidden /> : <RiPhoneLine size={16} aria-hidden />}
          {agent.phonePaired ? 'مربوط' : 'غير مربوط'}
        </span>
      </span>
      <span className={clsx('text-sm font-medium', TONE[agent.status.kind])}>{statusText(agent.status.kind, agent.status.until)}</span>
      {numbersShown && n && (
        <dl className="grid grid-cols-3 gap-2 text-note">
          <div>
            <dt className="text-[var(--sys-muted)]">بإيدها</dt>
            <dd className="font-medium">{`${n.inHand} من ${n.handLimit}`}</dd>
          </div>
          <div>
            <dt className="text-[var(--sys-muted)]">أكّدت</dt>
            <dd className="font-medium">{n.confirmed}</dd>
          </div>
          <div>
            <dt className="text-[var(--sys-muted)]">نسبة التأكيد</dt>
            <dd className="font-medium">{n.ratePercent === null ? '—' : `${n.ratePercent}%`}</dd>
          </div>
          <div className="col-span-3 text-[var(--sys-muted)]">{`النسبة = المؤكَّد ${n.confirmed} ÷ المسحوب ${n.pulled}`}</div>
        </dl>
      )}
      <span className="text-note text-[var(--sys-muted)]">
        {agent.next
          ? `السحب الجاي: ${agent.next.bucket ? BUCKET_AR[agent.next.bucket] : 'حسب الترتيب المعتاد'} — ${REASON_AR[agent.next.reason]}`
          : agent.onDuty
            ? 'السحب الجاي: بإيد المشرف'
            : 'ما في سحب — خارج الدوام'}
      </span>
    </Button>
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
  if (data.agents.length === 0) return <Card padding="md"><p className="text-note text-[var(--sys-muted)]">ما في موظفات تأكيد بهالمتجر.</p></Card>;

  return (
    <section aria-label="الموظفات" dir="rtl">
      <ul className="flex gap-3 overflow-x-auto pb-2 list-none m-0" style={{ scrollSnapType: 'x mandatory' }}>
        {data.agents.map((agent) => (
          <li key={agent.id} className="contents">
            <Card1
              agent={agent}
              numbersShown={data.numbersShown}
              selected={selectedAgentId === agent.id}
              onPick={() => onSelectAgent(selectedAgentId === agent.id ? null : agent.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
