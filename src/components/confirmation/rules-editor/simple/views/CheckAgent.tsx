'use client';

import React, { useRef, useState } from 'react';
import { RiLoader4Line, RiSearchEyeLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import type { Failure } from '../../data/errors';
import { readCheck } from './client';
import type { CheckDoorAnswer, DaySeat } from './types';
import { UNLIMITED_AR, filterWords, quotaWord, seatLabel } from './words';

/**
 * «افحص موظفة (بالمحرك)» (RE3f) — «لو ضغطت اسحب هلّق»: pick a girl, press «افحص», and read what the pull would do for her right now under the engine: the buckets in order with the quota left
 * and the filter in words, the rule that decides, and what stops her in one sentence each. Asking writes nothing (the door is a GET). Nothing is asked until she presses.
 */
type Result = { state: 'idle' } | { state: 'loading' } | { state: 'ready'; data: CheckDoorAnswer } | { state: 'failed'; failure: Failure };

export function CheckAgent({ seats, read = readCheck, peopleNoteAr }: { seats: readonly DaySeat[]; read?: typeof readCheck; peopleNoteAr?: string | null }) {
  const [agentId, setAgentId] = useState('');
  const [result, setResult] = useState<Result>({ state: 'idle' });
  // The newest press wins: a late answer of an older one is dropped.
  const ticket = useRef(0);

  const ask = async () => {
    if (agentId === '') return;
    const mine = ++ticket.current;
    setResult({ state: 'loading' });
    const loaded = await read(agentId);
    if (mine !== ticket.current) return;
    setResult(loaded.ok ? { state: 'ready', data: loaded.data } : { state: 'failed', failure: loaded.failure });
  };

  return (
    <section className="zre-v-card" data-view="check-agent" aria-label="افحص موظفة بالمحرك">
      <h3 className="zre-v-title">
        <RiSearchEyeLine aria-hidden className="zre-v-icon" />
        افحص موظفة (بالمحرك)
      </h3>
      {peopleNoteAr && <p className="zre-v-note" data-people-note>{peopleNoteAr}</p>}
      {seats.length === 0 ? (
        <p className="zre-v-empty" data-empty>ما في موظفات على طاولة هالمتجر تفحصها.</p>
      ) : (
        <div className="zre-v-ask">
          <label className="zre-v-label" htmlFor="zre-check-agent">الموظفة</label>
          <select id="zre-check-agent" className="zre-v-select" value={agentId} onChange={(e) => { setAgentId(e.target.value); setResult({ state: 'idle' }); }}>
            <option value="">اختاري موظفة…</option>
            {seats.map((s) => (
              <option key={s.id} value={s.id}>{seatLabel(s)}</option>
            ))}
          </select>
          <Button variant="secondary" size="md" disabled={agentId === '' || result.state === 'loading'} onClick={ask}>افحص</Button>
        </div>
      )}
      <Answer result={result} />
    </section>
  );
}

function Answer({ result }: { result: Result }) {
  if (result.state === 'idle') return null;
  if (result.state === 'loading') return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ الفحص…" role="status" />;
  if (result.state === 'failed') return <p className="zre-v-error" role="alert" data-check-error>{result.failure.messageAr}</p>;
  const a = result.data;
  return (
    <div className="zre-v-answer" data-check-answer aria-live="polite">
      <p className="zre-v-sentence" data-sentence>{a.sentenceAr}</p>
      {/* One stop is already the headline sentence — it is listed only when there is more to say. */}
      {(a.stops.length > 1 || (a.stops.length === 1 && a.stops[0] !== a.sentenceAr)) && (
        <ul className="zre-v-list" data-stops>
          {a.stops.map((s) => (
            <li key={s} className="zre-v-stop">{s}</li>
          ))}
        </ul>
      )}
      {a.buckets.length > 0 && (
        <ol className="zre-v-list" data-buckets>
          {a.buckets.map((b) => (
            <li key={b.bucket} data-bucket={b.bucket} data-spent={b.spent ? '' : undefined}>
              <strong>{b.labelAr}</strong>
              {' — '}
              {b.spent ? 'حصتها خلصت' : b.quotaLeft === null ? UNLIMITED_AR : quotaWord(b.quotaLeft)}
              {b.waiting !== null ? ` · بالانتظار ${b.waiting}` : ''}
              {b.filter && filterWords(b.filter) !== '' ? ` · بس: ${filterWords(b.filter)}` : ''}
            </li>
          ))}
        </ol>
      )}
      {(a.moves ?? []).length > 0 && (
        <ul className="zre-v-list" data-moves>
          {(a.moves ?? []).map((m) => (
            <li key={m} data-move>{m}</li>
          ))}
        </ul>
      )}
      {a.decidedBy.length > 0 && <p className="zre-v-note" data-decided>اللي بتقرر: {a.decidedBy.map((w) => `«${w.nameAr}»`).join('، ')}</p>}
      {a.notes.map((n) => (
        <p key={n} className="zre-v-note">{n}</p>
      ))}
    </div>
  );
}
