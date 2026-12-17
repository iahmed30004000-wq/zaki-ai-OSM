'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { DateRange } from '@/components/ui/DateRange';
import { Rows } from '@/components/ui/Rows';
import { DEFAULT_TEAM_PERCENT, TEAM_PERCENT_BOUNDS } from '@/lib/commission-team-shared';
import { blurOnWheel } from '@/components/ui/Input';
import { useStoreDayZone } from '@/context/StoreDay';
import { todayKey } from '@/lib/store-day';

/**
 * «نسبة المشرف» (ج٤ of the commission plan) — who is under whom, and the percent the supervisor earns of what they earn.
 *
 * Two things written here, both dated and neither edited afterwards: the TEAM (who is under which supervisor, from which day — ended, never deleted) and the
 * PERCENT (a rule of its own type, written in this card and ended from the rules list like any other). The percent is a second entry in HER name on top of
 * what her people earn: nothing is taken from them.
 */

interface Supervision {
  id: string;
  supervisorId: string;
  supervisorName: string | null;
  memberId: string;
  memberName: string | null;
  validFrom: string;
  validTo: string | null;
  open: boolean;
}
interface Person { id: string; name: string; role: string }

const fieldClass = 'w-full h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm';

export function TeamShareCard({ canManage, onChanged }: { canManage: boolean; onChanged: () => void }) {
  const [rows, setRows] = useState<Supervision[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [supervisorId, setSupervisorId] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  // The store's own today (from the server), so the editor and the door agree on the day.
  // «اليوم» is the store's when «يوم التقارير بتوقيت المتجر» is on (F-33 · A-115); off, the old UTC date, exactly.
  const zone = useStoreDayZone();
  const [today, setToday] = useState(() => todayKey(Date.now(), zone));
  const [from, setFrom] = useState(today);
  const [percent, setPercent] = useState(String(DEFAULT_TEAM_PERCENT));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiJson<{ supervisions: Supervision[]; people: Person[]; today: string }>('/api/settings/commission/team');
      setRows(d.supervisions);
      setToday(d.today);
      setFrom((cur) => (cur < d.today ? d.today : cur));
      setPeople(d.people ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(work: () => Promise<unknown>, said: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await work();
      setDone(said);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  }

  const assign = () =>
    run(
      () => apiJson('/api/settings/commission/team', { method: 'POST', body: JSON.stringify({ supervisorId, memberIds, from }) }),
      'أُضيف الفريق'
    ).then(() => setMemberIds([]));
  const writePercent = () =>
    run(
      () => apiJson('/api/settings/commission/team/rule', { method: 'POST', body: JSON.stringify({ supervisorId, percent: Number(percent), effectiveFrom: from }) }),
      'كُتبت نسبة المشرفة'
    );
  const end = (r: Supervision) =>
    run(() => apiJson('/api/settings/commission/team', { method: 'PATCH', body: JSON.stringify({ supervisionId: r.id, endsOn: today }) }), 'انتهى الإشراف');

  const candidates = people.filter((p) => p.id !== supervisorId);

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--sys-border)]">
        <h2 className="text-sm font-medium text-[var(--sys-heading)]">نسبة المشرف</h2>
        <p className="text-note text-[var(--sys-muted-foreground)] mt-1">
          المشرفة تأخذ نسبة مما حصّلته بناتها، قيداً باسمها فوق عمولتهن — ما بينقص منهن شيء. الجائزة اليومية خارج هذه النسبة. من انتقلت لمشرفة أخرى
          تُنهى عند الأولى قبل أن تُضاف للثانية.
        </p>
      </div>
      <div className="p-4 space-y-4">
        {error && <p className="text-sm text-[var(--sys-destructive)]">{error}</p>}
        {done && <p className="text-sm text-[var(--sys-success)]">{done}</p>}

        {rows && rows.length > 0 ? (
          <Rows
            rows={rows}
            keyOf={(r) => r.id}
            columns={[
              { key: 'sup', label: 'المشرفة', primary: true, render: (r) => r.supervisorName ?? '—' },
              { key: 'mem', label: 'عضو الفريق', primary: true, render: (r) => r.memberName ?? '—' },
              { key: 'from', label: 'من', render: (r) => <span className="text-note tabular-nums" dir="ltr">{String(r.validFrom).slice(0, 10)}</span> },
              {
                key: 'to',
                label: 'إلى',
                render: (r) => <span className="text-note tabular-nums" dir="ltr">{r.validTo ? String(r.validTo).slice(0, 10) : '—'}</span>,
              },
            ]}
            actions={(r) =>
              r.validTo || !canManage ? null : (
                <Button variant="quiet" size="sm" disabled={busy} onClick={() => end(r)}>
                  إنهاء الإشراف
                </Button>
              )
            }
          />
        ) : (
          <p className="text-sm text-[var(--sys-muted-foreground)]">{rows ? 'لا فريق مسجَّل بعد — بدون فريق لا تُحتسب نسبة مشرف.' : 'جارٍ التحميل…'}</p>
        )}

        {canManage && (
          <div className="space-y-3 border-t border-[var(--sys-border)] pt-4">
            <label className="block">
              <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">المشرفة</span>
              <select value={supervisorId} onChange={(e) => { setSupervisorId(e.target.value); setMemberIds([]); }} className={fieldClass}>
                <option value="">اختر…</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DateRange
                label="من يوم"
                options={['custom']}
                clearable={false}
                value={{ from, to: from }}
                onChange={(r) => setFrom(r.from)}
              />
              <label className="block">
                <span className="block text-note font-medium text-[var(--sys-foreground)] mb-1">نسبة المشرفة %</span>
                <input
                  onWheel={blurOnWheel}
                  type="number"
                  min={TEAM_PERCENT_BOUNDS.min}
                  max={TEAM_PERCENT_BOUNDS.max}
                  step="0.5"
                  value={percent}
                  onChange={(e) => setPercent(e.target.value)}
                  className={fieldClass}
                  dir="ltr"
                />
              </label>
            </div>
            {supervisorId && (
              <fieldset className="space-y-1 max-h-56 overflow-auto">
                <legend className="text-note font-medium text-[var(--sys-foreground)] mb-1">بنات الفريق</legend>
                {candidates.map((p) => (
                  <Checkbox
                    key={p.id}
                    checked={memberIds.includes(p.id)}
                    onChange={(on) => setMemberIds((cur) => (on ? [...cur, p.id] : cur.filter((x) => x !== p.id)))}
                    label={p.name}
                  />
                ))}
              </fieldset>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !supervisorId || memberIds.length === 0} onClick={assign}>
                أضف للفريق
              </Button>
              <Button variant="secondary" disabled={busy || !supervisorId} onClick={writePercent}>
                اكتب نسبة المشرفة
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
