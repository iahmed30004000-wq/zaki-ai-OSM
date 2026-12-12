'use client';

import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Money } from '@/components/ui/Money';
import { apiJson } from '@/lib/api-client';
import { RANK_MEASURE_LABEL_AR } from '@/lib/commission-rank';
import { OWN_CURRENCY_NOTE, SALES_LABEL_AR, placesForWords, prizeWords, type MyPrize, type MySales, type MyTeamShare } from '@/lib/commission-standing-shared';

/**
 * HER PRIZE AND, IF SHE SUPERVISES, HER SHARE («شغلي»; ج٦ of the commission plan). Two short lines under her header and nothing at all when she has neither: a store with no
 * prize rule and nobody under her sees no card. The figures move until the day closes and become money only afterwards — the card says so in a line. It is read again when
 * `version` changes (her day's own version: a confirmation moves the number), never on a timer of its own. A read that fails leaves what was there.
 */
interface Standing {
  prizes: MyPrize[];
  team: MyTeamShare | null;
  /** أب سيل / كروس سيل so far — absent from an older answer. */
  sales?: MySales[];
}

export function MyStanding({ version }: { version: string }) {
  const [standing, setStanding] = useState<Standing | null>(null);
  useEffect(() => {
    let live = true;
    apiJson<Standing>('/api/confirmation/shughli/standing')
      .then((d) => {
        if (live && d && Array.isArray(d.prizes)) setStanding(d);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [version]);

  const sales = standing?.sales ?? [];
  if (!standing || (standing.prizes.length === 0 && !standing.team && sales.length === 0)) return null;
  const { prizes, team } = standing;
  return (
    <section aria-label="جائزتي وحصتي وأب سيل">
      <Card padding="sm" className="space-y-1.5">
        {prizes.map((p) => (
          <div key={p.ruleId} className="space-y-0.5">
            <p className="text-sm font-semibold leading-tight text-[var(--sys-heading)]">
              {p.ruleName}: <Money value={p.value} currency={p.currency ?? undefined} />{p.currency == null && OWN_CURRENCY_NOTE}
            </p>
            <p className="text-note leading-tight text-[var(--sys-muted-foreground)]">
              {placesForWords(p.top)} بـ«{RANK_MEASURE_LABEL_AR[p.measure]}» اليوم. {prizeWords(p)}
            </p>
          </div>
        ))}
        {sales.map((x) => (
          <div key={x.kind} className="space-y-0.5">
            <p className="text-sm font-semibold leading-tight text-[var(--sys-heading)]">{SALES_LABEL_AR[x.kind]}</p>
            <p className="text-note leading-tight text-[var(--sys-muted-foreground)]">
              {x.countBy === 'MIXED' ? 'بالفترة الجارية' : `${x.count} ${x.countBy === 'ORDER' ? (x.count === 1 ? 'طلب' : 'طلبات') : x.count === 1 ? 'قطعة' : 'قطع'} بالفترة الجارية`} —{' '}
              {x.byCurrency.map((c, i) => (
                <span key={c.currencyCode}>
                  {i > 0 && ' · '}
                  <Money value={c.amount} currency={c.currencyCode} />
                </span>
              ))}{' '}
              لو انتهت هلّق
            </p>
          </div>
        ))}
        {(prizes.length > 0 || sales.length > 0) && (
          <p className="text-note leading-tight text-[var(--sys-muted)]">الأرقام بتتحرّك لحد ما تنتهي الفترة، وبتصير مال بعد انتهائها. المسلَّم بس بينحسب.</p>
        )}
        {team && (
          <div className="space-y-0.5">
            <p className="text-sm font-semibold leading-tight text-[var(--sys-heading)]">حصتك كمشرفة هالشهر</p>
            <p className="text-note leading-tight text-[var(--sys-muted-foreground)]">
              {team.percent != null ? `${team.percent}٪ من عمولة ` : 'من عمولة '}
              {team.members} {team.members === 1 ? 'موظفة' : 'موظفات'} تحتك
              {team.byCurrency.length === 0 ? ' — لسا ما انحسب شي.' : ': '}
              {team.byCurrency.map((c, i) => (
                <span key={c.currencyCode}>
                  {i > 0 && ' · '}
                  <Money value={c.amount} currency={c.currencyCode} />
                </span>
              ))}
            </p>
          </div>
        )}
      </Card>
    </section>
  );
}
