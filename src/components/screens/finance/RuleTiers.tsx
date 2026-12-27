'use client';

import React, { useState } from 'react';
import { RiLoader4Line } from '@remixicon/react';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/Confirm';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Money } from '@/components/ui/Money';

/**
 * «مجموع كل درجة بيبيّن فوق الكشف وما بيضيع» (item ج) — the courier's rule in this store, and what each tier holds, above the
 * statement's queues. And «أقرّ»: one press for every shortfall in the middle tier still waiting, for whoever holds «اعتماد الكشف».
 * The server decides each row again (`/acknowledge`); the screen only counts what the server sent.
 */
interface TierSum {
  count: number;
  sum: number;
}
export interface Tiers {
  allowed: TierSum;
  acknowledged: TierSum;
  waiting: TierSum & { ids: string[] };
  aboveAck: TierSum;
  returnFees: TierSum;
  parked: number;
}

export function RuleTiers({
  statementId,
  tiers,
  currency,
  mayAck,
  onDone,
}: {
  statementId: string;
  tiers: Tiers;
  currency: string;
  mayAck: boolean;
  onDone: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);

  const cell = (label: string, s: TierSum, tone?: string) => (
    <div className="min-w-[8rem] flex-1">
      <p className="text-note text-[var(--sys-muted-foreground)]">{label}</p>
      <p className={`text-sm font-semibold ${tone ?? ''}`} dir="ltr">
        {s.count} · <Money value={s.sum} currency={currency} />
      </p>
    </div>
  );

  const acknowledge = async () => {
    const yes = await confirm({
      title: `أقرّ ${tiers.waiting.count} سطراً؟`,
      body: `كلهن بيصيروا «اعتُمد رقم الشركة»، ومجموع النقص ${tiers.waiting.sum} ${currency} على الشركة — ما حدا بيتحمّله. ما بتتحرّك مصاري هلق.`,
      confirmLabel: 'أقرّ',
      cancelLabel: 'تراجع',
    });
    if (!yes) return;
    setBusy(true);
    try {
      const res = await apiJson<{ message: string }>(`/api/finance/statements/${statementId}/acknowledge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchIds: tiers.waiting.ids }),
      });
      toast.done(res.message);
      onDone();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذّر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding="md" aria-label="درجات النقص">
      <div className="flex flex-wrap gap-3">
        {cell('ضمن السماح (انحلّ لحاله)', tiers.allowed)}
        {cell('بيستنى «أقرّ»', tiers.waiting, tiers.waiting.count > 0 ? 'text-[var(--sys-warning)]' : '')}
        {cell('انقرّ', tiers.acknowledged)}
        {cell('فوق حد الإقرار (بتفسير)', tiers.aboveAck, tiers.aboveAck.count > 0 ? 'text-[var(--sys-destructive)]' : '')}
        {cell('رسوم رجوع لحالها', tiers.returnFees)}
        <div className="min-w-[8rem] flex-1">
          <p className="text-note text-[var(--sys-muted-foreground)]">سطور قديمة تركّنت لحالها</p>
          <p className="text-sm font-semibold" dir="ltr">{tiers.parked}</p>
        </div>
      </div>
      {mayAck && tiers.waiting.count > 0 && (
        <div className="mt-3">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void acknowledge()}>
            {busy ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : null}
            أقرّ ({tiers.waiting.count})
          </Button>
        </div>
      )}
    </Card>
  );
}
