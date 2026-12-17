'use client';

import React, { useState } from 'react';
import { RiFlaskLine, RiLoader4Line } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { EXPERIMENT_DAYS } from '@/lib/confirmation-center/rules-engine/model';
import { useEngineRead } from '../state/engineRead';
import { cancelExperiment, startExperiment } from './client';
import { useExperiments } from './hooks';
import type { ExperimentAnswer, ExperimentsAnswer } from './types';
import { blurOnWheel } from '@/components/ui/Input';

/**
 * «تجربة» (RE5c) — alternate two rules on alternate days for N days and read the winner when the sample is enough. The creator (name · the two rules · the days · the first day) is drawn only for someone who can
 * edit (a supervisor sees the running list and its results, no «ابدأ تجربة»); starting makes REAL dated rules (conflict-checked, so a refusal is the engine's own Arabic sentence) and cancelling switches them
 * off. Both writes send the editor's read (`useEngineRead`, D-11) and hand the new `savedAt` back to it, so her own experiment never refuses her next «احفظ». The verdict is the door's: «لسا ما كمّلت عيّنة كافية» until the days passed and each side has 30 orders, then the winner with its formula and sample sizes. Read-only metrics; no money, no customer.
 */
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
/** The days a start may be picked from: today and the next six, by the store's own calendar date — a list, so no raw date box. */
function startDays(today: string): { date: string; labelAr: string }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const at = new Date(Date.parse(`${today}T00:00:00Z`) + i * 86_400_000);
    return { date: at.toISOString().slice(0, 10), labelAr: `${i === 0 ? 'اليوم' : i === 1 ? 'بكرة' : DAY_AR[at.getUTCDay()]} · ${at.toISOString().slice(0, 10)}` };
  });
}
const STATUS_AR = { RUNNING: 'شغّالة', ENDED: 'انتهت', CANCELLED: 'انلغت' } as const;

export function ExperimentCard({ on }: { on: boolean }) {
  const read = useExperiments(on);
  if (!on) return null;
  if (read.state === 'loading') return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" role="status" />;
  if (read.state === 'failed') return <section className="zre-v-card" data-view="experiments"><LoadFailed message={read.failure.messageAr} onRetry={read.reload} /></section>;
  const { data } = read;
  const canStart = data.canEdit && data.engineEnabled && data.rules.length >= 2;
  if (!canStart && data.experiments.length === 0) return null;
  return (
    <section className="zre-v-card" data-view="experiments" aria-label="تجربة">
      <h3 className="zre-v-title">
        <RiFlaskLine aria-hidden className="zre-v-icon" />
        تجربة
      </h3>
      {canStart && <Creator data={data} onDone={read.reload} />}
      {data.truncated && <p className="zre-v-gap-note" data-truncated>الطلبات كتيرة، فالأرقام على آخر فترة بس.</p>}
      {data.experiments.length > 0 && (
        <ul className="zre-a-list" data-experiments>
          {data.experiments.map((e) => <Running key={e.id} e={e} canEdit={data.canEdit} onDone={read.reload} />)}
        </ul>
      )}
    </section>
  );
}

function Creator({ data, onDone }: { data: ExperimentsAnswer; onDone: () => void }) {
  const [form, setForm] = useState({ nameAr: '', ruleAId: data.rules[0].ruleId, ruleBId: data.rules[1].ruleId, startDate: data.today, days: 14 });
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const engine = useEngineRead();
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setState({ busy: true, error: null });
    const done = await startExperiment({ ...form, nameAr: form.nameAr.trim() }, undefined, engine?.savedAt);
    if (done.ok) {
      if (engine && done.data.savedAt) engine.adopt(done.data.savedAt);
      setForm({ ...form, nameAr: '' });
      setState({ busy: false, error: null });
      onDone();
    } else setState({ busy: false, error: done.failure.messageAr });
  };
  return (
    <form className="zre-a-form" onSubmit={(e) => void submit(e)} data-creator>
      <p className="zre-v-note">القاعدتين بتتناوبوا يوم بيوم: اليوم الأول للأولى، الثاني للثانية… وبتوقفوا لحالهم بآخر يوم. لازم القاعدتين لنفس الموظفات.</p>
      <div className="zre-v-ask">
        <label className="zre-v-label" htmlFor="zre-x-name">اسم التجربة</label>
        <input id="zre-x-name" className="zre-v-select" value={form.nameAr} maxLength={60} required onChange={(e) => setForm({ ...form, nameAr: e.target.value })} data-x-name />
        <label className="zre-v-label" htmlFor="zre-x-a">الأولى</label>
        <select id="zre-x-a" className="zre-v-select" value={form.ruleAId} onChange={(e) => setForm({ ...form, ruleAId: e.target.value })} data-x-a>
          {data.rules.map((r) => <option key={r.ruleId} value={r.ruleId}>{r.nameAr}</option>)}
        </select>
        <label className="zre-v-label" htmlFor="zre-x-b">الثانية</label>
        <select id="zre-x-b" className="zre-v-select" value={form.ruleBId} onChange={(e) => setForm({ ...form, ruleBId: e.target.value })} data-x-b>
          {data.rules.map((r) => <option key={r.ruleId} value={r.ruleId}>{r.nameAr}</option>)}
        </select>
        <label className="zre-v-label" htmlFor="zre-x-days">عدد الأيام</label>
        <input onWheel={blurOnWheel} id="zre-x-days" type="number" className="zre-v-select" min={EXPERIMENT_DAYS.min} max={EXPERIMENT_DAYS.max} value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })} data-x-days />
        <label className="zre-v-label" htmlFor="zre-x-start">أول يوم</label>
        <select id="zre-x-start" className="zre-v-select" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} data-x-start>
          {startDays(data.today).map((d) => <option key={d.date} value={d.date}>{d.labelAr}</option>)}
        </select>
        <Button type="submit" disabled={state.busy || form.ruleAId === form.ruleBId || form.nameAr.trim() === ''} data-x-start-button>
          {state.busy ? 'جارٍ البدء…' : 'ابدأ تجربة'}
        </Button>
      </div>
      {form.ruleAId === form.ruleBId && <p className="zre-v-empty" data-empty>اختاري قاعدتين مختلفتين.</p>}
      {state.error && <p className="zre-v-error" role="alert" data-x-error>{state.error}</p>}
    </form>
  );
}

function Running({ e, canEdit, onDone }: { e: ExperimentAnswer; canEdit: boolean; onDone: () => void }) {
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const v = e.verdict;
  const engine = useEngineRead();
  const cancel = async () => {
    setState({ busy: true, error: null });
    const done = await cancelExperiment(e.id, undefined, engine?.savedAt);
    if (done.ok) {
      if (engine && done.data.savedAt) engine.adopt(done.data.savedAt);
      onDone();
    }
    else setState({ busy: false, error: done.failure.messageAr });
  };
  return (
    <li className="zre-a-item" data-experiment={e.id} data-status={e.status}>
      <strong>{e.nameAr}</strong> <span className="zre-p-small" data-status-label>{STATUS_AR[e.status]}</span>
      <p className="zre-v-note">{e.ruleANameAr} و{e.ruleBNameAr} · {e.days} يوم، من {e.startDate} لـ {e.lastDay}</p>
      <p className="zre-a-verdict" data-verdict data-state={v.state} data-winner={v.winner ?? 'none'}>{v.verdictAr}</p>
      <p className="zre-v-note" data-sizes>{e.ruleANameAr}: {v.a.orders} طلب · {e.ruleBNameAr}: {v.b.orders} طلب</p>
      {v.state === 'DONE' && <small className="zre-p-formula" data-formula>{v.ruleAr}</small>}
      {canEdit && e.status === 'RUNNING' && <Button type="button" variant="secondary" disabled={state.busy} onClick={() => cancel()} data-x-cancel>{state.busy ? 'جارٍ الإلغاء…' : 'الغي التجربة'}</Button>}
      {state.error && <p className="zre-v-error" role="alert">{state.error}</p>}
    </li>
  );
}
