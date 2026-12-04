'use client';

import React, { useState } from 'react';
import { RiArrowDownLine, RiArrowUpLine, RiLoader4Line, RiScalesLine } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import type { Comparison } from '@/lib/confirmation-center/rules-engine/analysis/compare';
import { useCompare } from './hooks';
import { armValueAr, rowDiffAr } from './words';

/**
 * «قارن» (RE5c) — two rules, or two plans, side by side on the same hours and weekdays. Each figure shows its difference (↑/↓ and the number) and the «قاعدة الاحتساب» under each side; a verdict sentence stands
 * only when both samples are 30 or more — otherwise «عيّنة صغيرة — ما في حكم». Read-only. Drawn only when there are two to compare.
 */
export interface Choice {
  id: string;
  nameAr: string;
}

export function CompareCard({ rules, plans }: { rules: Choice[]; plans: Choice[] }) {
  const [chosen, setChosen] = useState<'rule' | 'plan'>('rule');
  // With fewer than two rules the only thing to compare is the plans (and the other way round): the select never shows a kind the state does not hold.
  const kind: 'rule' | 'plan' = chosen === 'rule' && rules.length < 2 ? 'plan' : chosen === 'plan' && plans.length < 2 ? 'rule' : chosen;
  const list = kind === 'rule' ? rules : plans;
  const [picked, setPicked] = useState<{ a: string; b: string } | null>(null);
  const a = picked && list.some((x) => x.id === picked.a) ? picked.a : (list[0]?.id ?? '');
  const b = picked && list.some((x) => x.id === picked.b) ? picked.b : (list[1]?.id ?? '');
  const read = useCompare(kind, list.length >= 2 ? a : null, list.length >= 2 ? b : null);
  if (rules.length < 2 && plans.length < 2) return null;
  const set = (side: 'a' | 'b', id: string) => setPicked({ a, b, [side]: id });
  return (
    <section className="zre-v-card" data-view="compare" aria-label="مقارنة">
      <h3 className="zre-v-title">
        <RiScalesLine aria-hidden className="zre-v-icon" />
        قارن
      </h3>
      <div className="zre-v-ask">
        <label className="zre-v-label" htmlFor="zre-c-kind">قارن</label>
        <select id="zre-c-kind" className="zre-v-select" value={kind} onChange={(e) => { setChosen(e.target.value === 'plan' ? 'plan' : 'rule'); setPicked(null); }} data-compare-kind>
          {rules.length >= 2 && <option value="rule">قاعدتين</option>}
          {plans.length >= 2 && <option value="plan">خطتين</option>}
        </select>
        <label className="zre-v-label" htmlFor="zre-c-a">الأولى</label>
        <select id="zre-c-a" className="zre-v-select" value={a} onChange={(e) => set('a', e.target.value)} data-compare-a>
          {list.map((x) => <option key={x.id} value={x.id}>{x.nameAr}</option>)}
        </select>
        <label className="zre-v-label" htmlFor="zre-c-b">والثانية</label>
        <select id="zre-c-b" className="zre-v-select" value={b} onChange={(e) => set('b', e.target.value)} data-compare-b>
          {list.map((x) => <option key={x.id} value={x.id}>{x.nameAr}</option>)}
        </select>
      </div>
      {a === b ? (
        <p className="zre-v-empty" data-empty>اختاري قاعدتين مختلفتين.</p>
      ) : read.state === 'loading' ? (
        <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل…" role="status" />
      ) : read.state === 'failed' ? (
        <LoadFailed message={read.failure.messageAr} onRetry={read.reload} />
      ) : (
        <>
          {read.data.truncatedAr && <p className="zre-v-gap-note" data-truncated>{read.data.truncatedAr}</p>}
          <Table comparison={read.data.comparison} />
        </>
      )}
    </section>
  );
}

function Table({ comparison: c }: { comparison: Comparison }) {
  if (c.status !== 'OK') return <p className="zre-v-empty" data-empty data-status={c.status}>{c.verdictAr}</p>;
  return (
    <>
      <p className="zre-v-note" data-period>على {c.sharedCells} خانة (ساعة × يوم) اشتغلوا فيها الاتنين · {c.a.labelAr}: {c.a.orders} طلب · {c.b.labelAr}: {c.b.orders} طلب{c.bothDealt > 0 ? ` · ${c.bothDealt} طلب سحبتوه الاتنين وما انحسب لأي وحدة` : ''}</p>
      <p className="zre-a-verdict" data-verdict data-winner={c.winner ?? 'none'}>{c.verdictAr}</p>
      <div className="zre-v-scroll">
        <table className="zre-v-table" data-compare-table>
          <thead>
            <tr><th scope="col">&nbsp;</th><th scope="col">{c.a.labelAr}</th><th scope="col">{c.b.labelAr}</th><th scope="col">الفرق</th></tr>
          </thead>
          <tbody>
            {c.rows.map((r) => {
              const diff = rowDiffAr(r);
              return (
                <tr key={r.key} data-row={r.key}>
                  <th scope="row">{r.labelAr}</th>
                  <td data-better={r.better === 'A' ? 'yes' : undefined}><div className="zre-a-fig"><strong>{armValueAr(r, 'a')}</strong><small className="zre-p-formula" data-formula>{r.a.ruleAr}</small></div></td>
                  <td data-better={r.better === 'B' ? 'yes' : undefined}><div className="zre-a-fig"><strong>{armValueAr(r, 'b')}</strong><small className="zre-p-formula" data-formula>{r.b.ruleAr}</small></div></td>
                  <td>
                    {diff ? (
                      <span className="zre-p-diff" data-better={r.better === null ? 'same' : 'yes'}>
                        {r.direction === 'UP' && <RiArrowUpLine aria-hidden className="zre-p-arrow" />}
                        {r.direction === 'DOWN' && <RiArrowDownLine aria-hidden className="zre-p-arrow" />}
                        {diff}
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
